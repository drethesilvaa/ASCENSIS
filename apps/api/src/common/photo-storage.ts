import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AwsClient } from 'aws4fetch';
import type { Env } from '../config/env.js';

export interface R2Settings {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Override for EU-jurisdiction buckets (https://<account>.eu.r2.cloudflarestorage.com). */
  endpoint?: string;
}

/**
 * Photos (event, profile and guild) in a private Cloudflare R2 bucket (S3 API).
 *
 * The bucket is never public: photos are friends-only, so the API checks who
 * is asking and hands out a short-lived signed link. Objects live under
 * `activity-photos/<userId>/`, so deleting an account clears one prefix.
 *
 * Without R2 settings the service is disabled and photos stay in Postgres,
 * as before (local development, tests).
 */
export class PhotoStore {
  private readonly client: AwsClient | null;
  private readonly base: string | null;

  constructor(settings: R2Settings | null) {
    this.client = settings ? new AwsClient({ accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey, service: 's3', region: 'auto' }) : null;
    this.base = settings ? `${(settings.endpoint ?? `https://${settings.accountId}.r2.cloudflarestorage.com`).replace(/\/+$/, '')}/${settings.bucket}` : null;
  }

  get enabled(): boolean {
    return !!this.client;
  }

  /** Event photo: activity-photos/<userId>/<photoId>.jpg. */
  static keyFor(userId: string, photoId: string): string {
    return `activity-photos/${userId}/${photoId}.jpg`;
  }

  /** Profile picture: profile-photos/<userId>/<photoId>.jpg. */
  static profileKey(userId: string, photoId: string): string {
    return `profile-photos/${userId}/${photoId}.jpg`;
  }

  /** Guild photo: guild-photos/<guildId>/<photoId>.jpg. */
  static guildKey(guildId: string, photoId: string): string {
    return `guild-photos/${guildId}/${photoId}.jpg`;
  }

  /** Organisation (club) photo: organisation-photos/<organisationId>/<photoId>.jpg. */
  static organisationKey(organisationId: string, photoId: string): string {
    return `organisation-photos/${organisationId}/${photoId}.jpg`;
  }

  static progressKey(userId: string, photoId: string): string {
    return `progress-photos/${userId}/${photoId}.jpg`;
  }

  /**
   * The columns for a new photo row: the bytes go to R2 under `key` when it is
   * set up, otherwise they stay in the row as before.
   */
  async stash(key: string, bytes: Uint8Array): Promise<{ data: Uint8Array<ArrayBuffer> | null; storageKey: string | null }> {
    if (!this.enabled) return { data: new Uint8Array(bytes), storageKey: null };
    await this.put(key, bytes);
    return { data: null, storageKey: key };
  }

  /** A photo's bytes, wherever they are kept. */
  async load(row: { data: Uint8Array | null; storageKey: string | null }): Promise<Buffer | null> {
    if (row.storageKey && this.enabled) return this.get(row.storageKey);
    return row.data ? Buffer.from(row.data) : null;
  }

  /** Remove an object no row points to any more. A failure only leaves an orphan, so it is logged, not thrown. */
  async discard(key: string | null | undefined): Promise<void> {
    if (!key || !this.enabled) return;
    await this.delete(key).catch((error: unknown) => console.warn(`R2: could not delete ${key}: ${String(error)}`));
  }

  /** Best-effort removal of everything under a prefix (a deleted account or guild). */
  async discardPrefix(prefix: string): Promise<void> {
    if (!this.enabled) return;
    await this.deletePrefix(prefix).catch((error: unknown) => console.error(`R2: could not clear ${prefix}`, error));
  }

  async put(key: string, bytes: Uint8Array, contentType = 'image/jpeg'): Promise<void> {
    const res = await this.request(key, { method: 'PUT', body: new Uint8Array(bytes), headers: { 'Content-Type': contentType, 'Content-Length': String(bytes.length) } });
    if (!res.ok) throw new Error(`R2 upload failed (${res.status}): ${await res.text()}`);
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.request(key, { method: 'GET' });
    if (!res.ok) throw new Error(`R2 download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  /** Size of the stored object, or null when it is missing. */
  async size(key: string): Promise<number | null> {
    const res = await this.request(key, { method: 'HEAD' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`R2 check failed (${res.status})`);
    return Number(res.headers.get('content-length') ?? -1);
  }

  async delete(key: string): Promise<void> {
    const res = await this.request(key, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`R2 delete failed (${res.status})`);
  }

  /** Delete every object under a prefix (an account's photos). */
  async deletePrefix(prefix: string): Promise<number> {
    if (!this.client || !this.base) return 0;
    let removed = 0;
    let token: string | null = null;
    do {
      const url = new URL(this.base);
      url.searchParams.set('list-type', '2');
      url.searchParams.set('prefix', prefix);
      if (token) url.searchParams.set('continuation-token', token);
      const res = await this.client.fetch(url.toString(), { method: 'GET' });
      if (!res.ok) throw new Error(`R2 list failed (${res.status})`);
      const xml = await res.text();
      const keys = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => decodeXml(m[1]!));
      for (const key of keys) { await this.delete(key); removed += 1; }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? decodeXml(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '') || null : null;
    } while (token);
    return removed;
  }

  /** A link the app can load the photo from directly, valid for `seconds`. */
  async signedUrl(key: string, seconds = 3600): Promise<string> {
    if (!this.client || !this.base) throw new Error('R2 is not configured.');
    const url = new URL(`${this.base}/${encodeKey(key)}`);
    url.searchParams.set('X-Amz-Expires', String(seconds));
    const signed = await this.client.sign(url.toString(), { method: 'GET', aws: { signQuery: true } });
    return signed.url;
  }

  private request(key: string, init: RequestInit): Promise<Response> {
    if (!this.client || !this.base) throw new Error('R2 is not configured.');
    return this.client.fetch(`${this.base}/${encodeKey(key)}`, init);
  }
}

const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');
const decodeXml = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** R2 settings from the environment, or null when photos stay in Postgres. */
export function r2SettingsFrom(get: (key: 'R2_ACCOUNT_ID' | 'R2_ACCESS_KEY_ID' | 'R2_SECRET_ACCESS_KEY' | 'R2_BUCKET' | 'R2_ENDPOINT') => string | undefined): R2Settings | null {
  const accountId = get('R2_ACCOUNT_ID');
  const accessKeyId = get('R2_ACCESS_KEY_ID');
  const secretAccessKey = get('R2_SECRET_ACCESS_KEY');
  const bucket = get('R2_BUCKET');
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint: get('R2_ENDPOINT') };
}

@Injectable()
export class PhotoStorage extends PhotoStore {
  readonly logger = new Logger('PhotoStorage');
  constructor(config: ConfigService<Env, true>) {
    super(r2SettingsFrom((key) => config.get(key, { infer: true }) ?? undefined));
  }
}

@Global()
@Module({ providers: [PhotoStorage], exports: [PhotoStorage] })
export class PhotoStorageModule {}

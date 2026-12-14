import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Screens an email link can open. Each one is a route of the mobile app. */
export type LinkAction = 'verify-email' | 'reset-password' | 'coach-invite';
export const LINK_ACTIONS: readonly LinkAction[] = ['verify-email', 'reset-password', 'coach-invite'];

/**
 * Links sent by email.
 *
 * Mail clients strip app-scheme links (ascensis://…), so emails carry an https
 * link to a small page on this API (`/api/v1/links/…`). That page opens the app
 * on the matching screen and explains what to do if it does not open.
 */
@Injectable()
export class AppLinks {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** The name people see in emails and on web pages. Every edition is just "Ascensis". */
  get product(): string {
    return 'Ascensis';
  }

  get scheme(): string {
    return this.config.get('APP_SCHEME', { infer: true }) ?? (this.config.get('EDITION', { infer: true }) === 'reality' ? 'ascensisreality' : 'ascensis');
  }

  /** PUBLIC_API_URL without a trailing slash or a stray /api/v1 (the paths below add it). */
  private get apiBase(): string {
    return this.config.get('PUBLIC_API_URL', { infer: true }).replace(/\/+$/, '').replace(/\/api\/v1$/, '');
  }

  /** The https link put in an email. */
  emailLink(action: LinkAction, token: string, lang: 'en' | 'pt' = 'en'): string {
    const base = this.apiBase;
    return `${base}/api/v1/links/${action}?token=${encodeURIComponent(token)}${lang === 'pt' ? '&lang=pt' : ''}`;
  }

  /** A link of the email-change flow. These stay in the browser and never open the app. */
  emailChangeLink(action: 'confirm' | 'undo', token: string, lang: 'en' | 'pt' = 'en'): string {
    return `${this.apiBase}/api/v1/links/email-change/${action}?token=${encodeURIComponent(token)}${lang === 'pt' ? '&lang=pt' : ''}`;
  }

  /** The emblem at the top of every email (BrandController). */
  get emailLogoUrl(): string {
    return `${this.apiBase}/api/v1/brand/email-logo.png`;
  }

  /** A creator's private report page. The token is the only key to it. */
  creatorReportLink(token: string): string {
    const base = this.apiBase;
    return `${base}/api/v1/creators/report/${encodeURIComponent(token)}`;
  }

  /** A creator's store link: opens the right store with the creator's campaign tag. */
  creatorStoreLink(code: string): string {
    const base = this.apiBase;
    return `${base}/api/v1/r/${encodeURIComponent(code.toLowerCase())}`;
  }

  /** A creator club's join link: a page that opens the club in the app, or offers the stores. */
  creatorClubLink(code: string): string {
    const base = this.apiBase;
    return `${base}/api/v1/c/${encodeURIComponent(code.toLowerCase())}`;
  }

  /** An athlete's personal invite link: a page that welcomes the friend by name and offers the stores. */
  friendInviteLink(slug: string): string {
    return `${this.apiBase}/api/v1/i/${encodeURIComponent(slug)}`;
  }

  /** A guild's share link: a page that names the guild and offers the stores. */
  guildLink(tag: string): string {
    return `${this.apiBase}/api/v1/g/${encodeURIComponent(tag.toLowerCase())}`;
  }

  /** The in-app link that opens a creator's club and offers to join it. */
  clubAppLink(code: string): string {
    return `${this.scheme}://join?code=${encodeURIComponent(code)}`;
  }

  /** App Store page for a creator, tagged so App Store Connect reports it per creator. Null until APP_STORE_ID is set. */
  appStoreUrl(code?: string): string | null {
    const id = this.config.get('APP_STORE_ID', { infer: true });
    if (!id) return null;
    const pt = this.config.get('APP_STORE_PROVIDER_TOKEN', { infer: true });
    const params = new URLSearchParams({ mt: '8' });
    if (code && pt) { params.set('pt', pt); params.set('ct', `creator-${code}`); }
    return `https://apps.apple.com/app/apple-store/id${id}?${params.toString()}`;
  }

  /** Google Play page for a creator, with a referrer Play Console reports per campaign. */
  playStoreUrl(code?: string): string {
    const params = new URLSearchParams({ id: this.config.get('ANDROID_PACKAGE', { infer: true }) });
    if (code) params.set('referrer', new URLSearchParams({ utm_source: 'creator', utm_medium: 'influencer', utm_campaign: code }).toString());
    return `https://play.google.com/store/apps/details?${params.toString()}`;
  }

  /** The in-app link the page opens, e.g. ascensis://reset-password?token=… */
  appLink(action: LinkAction, token: string): string {
    return `${this.scheme}://${action}?token=${encodeURIComponent(token)}`;
  }
}

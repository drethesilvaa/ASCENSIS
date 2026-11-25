import { describe, expect, it } from 'vitest';
import { PhotoStore } from '../../common/photo-storage.js';
import { migratePhotosToR2 } from './photo-migration.js';

type Row = { id: string; userId: string; data: Uint8Array | null; storageKey: string | null; createdAt: number };

/** A bucket in memory, with an optional fault on upload. */
class MemoryStore extends PhotoStore {
  objects = new Map<string, Uint8Array>();
  constructor(private readonly truncate = false) { super(null); }
  override get enabled() { return true; }
  override async put(key: string, bytes: Uint8Array) { this.objects.set(key, this.truncate ? bytes.slice(1) : bytes); }
  override async size(key: string) { return this.objects.get(key)?.length ?? null; }
  override async delete(key: string) { this.objects.delete(key); }
}

/** Just enough of Prisma's activityPhoto delegate for the move. */
function fakePrisma(rows: Row[]) {
  const pending = (r: Row, notIn: string[] = []) => r.storageKey === null && r.data !== null && !notIn.includes(r.id);
  return {
    rows,
    activityPhoto: {
      findMany: async ({ where, take }: { where: { id: { notIn: string[] } }; take: number }) =>
        rows.filter((r) => pending(r, where.id.notIn)).sort((a, b) => a.createdAt - b.createdAt).slice(0, take).map(({ id, userId, data }) => ({ id, userId, guildId: userId, data })),
      updateMany: async ({ where, data }: { where: { id: string }; data: { storageKey: string; data: null } }) => {
        const row = rows.find((r) => r.id === where.id && r.storageKey === null);
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      count: async () => rows.filter((r) => pending(r)).length,
    },
  };
}

const row = (id: string, n: number): Row => ({ id, userId: 'u1', data: new Uint8Array(n).fill(7), storageKey: null, createdAt: n });

describe('migratePhotosToR2', () => {
  it('moves every photo, switches the row to the key and drops the bytes', async () => {
    const db = fakePrisma([row('a', 3), row('b', 5), row('c', 8)]);
    const store = new MemoryStore();
    const report = await migratePhotosToR2(db as never, store, { batch: 2, kinds: ['activity'] });
    expect(report).toEqual({ moved: 3, failed: 0, remaining: 0 });
    expect(db.rows.every((r) => r.data === null && r.storageKey === `activity-photos/u1/${r.id}.jpg`)).toBe(true);
    expect(store.objects.get('activity-photos/u1/b.jpg')?.length).toBe(5);
  });

  it('keeps the bytes in Postgres when the stored size does not match', async () => {
    const db = fakePrisma([row('a', 4)]);
    const report = await migratePhotosToR2(db as never, new MemoryStore(true), { kinds: ['activity'] });
    expect(report).toEqual({ moved: 0, failed: 1, remaining: 1 });
    expect(db.rows[0]!.data?.length).toBe(4);
    expect(db.rows[0]!.storageKey).toBeNull();
  });

  it('changes nothing on a dry run', async () => {
    const db = fakePrisma([row('a', 2), row('b', 2)]);
    const store = new MemoryStore();
    const report = await migratePhotosToR2(db as never, store, { dryRun: true, kinds: ['activity'] });
    expect(report.moved).toBe(2);
    expect(store.objects.size).toBe(0);
    expect(db.rows.every((r) => r.data !== null)).toBe(true);
  });

  it('moves profile and guild photos under their own prefixes', async () => {
    const profiles = fakePrisma([row('p1', 3)]);
    const guilds = fakePrisma([{ ...row('g1', 4), userId: 'guild-9' }]);
    const store = new MemoryStore();
    const report = await migratePhotosToR2({ profilePhoto: profiles.activityPhoto, guildPhoto: guilds.activityPhoto } as never, store);
    expect(report).toEqual({ moved: 2, failed: 0, remaining: 0 });
    expect([...store.objects.keys()].sort()).toEqual(['guild-photos/guild-9/g1.jpg', 'profile-photos/u1/p1.jpg']);
  });

  it('signs a private link that expires', async () => {
    const store = new PhotoStore({ accountId: 'acc', accessKeyId: 'key', secretAccessKey: 'secret', bucket: 'photos' });
    const url = new URL(await store.signedUrl('activity-photos/u1/a.jpg', 600));
    expect(url.host).toBe('acc.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/photos/activity-photos/u1/a.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });
});

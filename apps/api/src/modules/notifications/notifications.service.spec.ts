import { describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service.js';

/** A fake transaction: only `existing` users are real, so a notification for anyone else would break the foreign key. */
function fakeTx(existing: string[]) {
  const created: string[] = [];
  const tx = {
    user: { findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.filter((id) => existing.includes(id)).map((id) => ({ id }))) },
    notificationPreference: { findMany: vi.fn(async () => []) },
    notification: {
      create: vi.fn(async ({ data }: { data: { userId: string } }) => {
        if (!existing.includes(data.userId)) throw new Error('Foreign key constraint violated: Notification_userId_fkey');
        created.push(data.userId);
        return { id: `n-${created.length}` };
      }),
    },
  };
  return { tx, created };
}

describe('NotificationsService.create', () => {
  const service = new NotificationsService({} as never, {} as never);
  const item = (userId: string) => ({ userId, category: 'guild' as const, title: 'Guild', body: 'Someone joined.' });

  it('skips a recipient whose account no longer exists', async () => {
    const { tx, created } = fakeTx(['alive']);
    await expect(service.create([item('gone')], tx as never)).resolves.toEqual([]);
    expect(created).toEqual([]);
  });

  it('still notifies the recipients that exist', async () => {
    const { tx, created } = fakeTx(['alive']);
    await service.create([item('gone'), item('alive')], tx as never);
    expect(created).toEqual(['alive']);
  });
});

import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import type { PhotoStorage } from '../../common/photo-storage.js';
import type { PrismaService } from '../../common/prisma.service.js';
import type { EntitlementsService } from '../billing/entitlements.service.js';
import { subscriptionRequired } from '../billing/requires-feature.js';
import type { NewNotification, NotificationsService } from '../notifications/notifications.service.js';

/** The caller's membership, or 404: an organisation you are not in does not exist for you. */
export async function orgMember(prisma: PrismaService, organisationId: string, userId: string) {
  const row = await prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId, userId } } });
  if (!row) throw new NotFoundException('Organisation not found.');
  return row;
}

/**
 * The caller organises this organisation, and (unless `plan` is false) its owner's
 * Organisations subscription is active (once billing is enforced). The owner pays for the organisation:
 * co-organisers and members never need their own subscription.
 */
export async function assertOrgOrganiser(prisma: PrismaService, entitlements: EntitlementsService, userId: string, organisationId: string, { plan = true }: { plan?: boolean } = {}): Promise<void> {
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true, owner: { select: { role: true } } } });
  if (!organisation) throw new NotFoundException('Organisation not found.');
  if (organisation.ownerId !== userId) {
    const member = await orgMember(prisma, organisationId, userId);
    if (member.role !== 'organiser') throw new ForbiddenException('Only organisation organisers can manage this organisation.');
  }
  // Before the plans are on sale, organisations that already exist keep working.
  if (plan && entitlements.enforced && !(await entitlements.has({ id: organisation.ownerId, role: organisation.owner.role }, 'organisations'))) {
    throw subscriptionRequired('organisations', organisation.ownerId === userId
      ? 'Running an organisation needs the Organisations subscription.'
      : 'This organisation’s plan is not active. Its owner needs to renew the Organisations subscription.');
  }
}

const logger = new Logger('OrganisationNews');
const CHUNK = 200;

/**
 * Tell every member of an organisation (except `exceptUserId`) about something
 * new: a launched challenge or an organiser's post. Runs in chunks so a club of
 * thousands neither holds one huge transaction nor fails the request: callers
 * do not await it, and a failure is only logged.
 */
export async function notifyMembers(
  prisma: PrismaService,
  notifications: NotificationsService,
  organisationId: string,
  exceptUserId: string,
  item: Omit<NewNotification, 'userId'>,
): Promise<number> {
  let sent = 0;
  try {
    let cursor: string | undefined;
    for (;;) {
      const rows = await prisma.organisationMember.findMany({
        where: { organisationId, userId: { not: exceptUserId } },
        orderBy: { userId: 'asc' },
        take: CHUNK,
        ...(cursor ? { cursor: { organisationId_userId: { organisationId, userId: cursor } }, skip: 1 } : {}),
        select: { userId: true },
      });
      if (rows.length === 0) break;
      const pending = await notifications.create(rows.map((r) => ({ ...item, userId: r.userId })));
      await notifications.push(pending);
      sent += rows.length;
      cursor = rows[rows.length - 1]!.userId;
      if (rows.length < CHUNK) break;
    }
  } catch (error) {
    logger.error(`Could not notify the members of ${organisationId}: ${(error as Error).message}`);
  }
  return sent;
}

/**
 * Delete an organisation for good. Members, invitations, templates, posts, photo
 * and coach plans and workouts sent to it go with it (cascade); challenges and guilds it
 * launched or hosted stay, detached from it. Returns false if it did not exist.
 */
export async function deleteOrganisation(prisma: PrismaService, storage: PhotoStorage, organisationId: string): Promise<boolean> {
  const photo = await prisma.organisationPhoto.findUnique({ where: { organisationId }, select: { storageKey: true } });
  const { count } = await prisma.organisation.deleteMany({ where: { id: organisationId } });
  if (count === 0) return false;
  await storage.discard(photo?.storageKey);
  return true;
}

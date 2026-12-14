import type { PrismaService } from '../../common/prisma.service.js';

/** How long the new address has to confirm. */
export const CONFIRM_MS = 60 * 60_000;
/** How long the old address can undo a change (and cancel a request). */
export const REVERT_MS = 72 * 60 * 60_000;

/** A password change or reset voids any change that is still waiting for confirmation. */
export async function cancelPendingEmailChanges(prisma: PrismaService, userId: string): Promise<void> {
  await prisma.emailChange.updateMany({ where: { userId, confirmedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } });
}

/**
 * True while someone else may still take this address back after changing away from it.
 * Nobody else can register it or move to it meanwhile, or the undo link would stop working.
 */
export async function emailReserved(prisma: PrismaService, email: string, exceptUserId?: string): Promise<boolean> {
  const held = await prisma.emailChange.findFirst({
    where: {
      oldEmail: email,
      confirmedAt: { gt: new Date(Date.now() - REVERT_MS) },
      revertedAt: null,
      revertTokenHash: { not: null },
      ...(exceptUserId ? { userId: { not: exceptUserId } } : {}),
    },
    select: { id: true },
  });
  return !!held;
}

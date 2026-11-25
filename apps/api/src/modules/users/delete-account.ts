import { reportServerError } from '../../common/monitoring.js';
import type { PhotoStore } from '../../common/photo-storage.js';
import type { PrismaService } from '../../common/prisma.service.js';

/**
 * Permanently deletes an account and every record attached to it. Used by the
 * in-app "Delete account" and by the public web page for people without the app.
 */
export async function deleteAccount(prisma: PrismaService, userId: string, storage?: PhotoStore): Promise<void> {
  const dissolvedGuilds: string[] = [];
  await prisma.$transaction(async (tx) => {
    // A guild cannot outlive its leader without one: hand it on or dissolve it.
    const led = await tx.guild.findMany({ where: { leaderId: userId }, include: { members: { where: { userId: { not: userId } }, orderBy: { joinedAt: 'asc' }, take: 1 } } });
    for (const guild of led) {
      const heir = guild.members[0];
      if (heir) {
        await tx.guild.update({ where: { id: guild.id }, data: { leaderId: heir.userId } });
        await tx.guildMember.update({ where: { userId_guildId: { userId: heir.userId, guildId: guild.id } }, data: { role: 'leader' } });
      } else {
        await tx.guild.delete({ where: { id: guild.id } });
        dissolvedGuilds.push(guild.id);
      }
    }
    // Guild feed moments about them go too (memberships, RSVPs, cheers and requests cascade with the account).
    await tx.guildLog.deleteMany({ where: { actorId: userId } });
    // The creator keeps the credit for this sign-up: the Referral row stays, without the account.
    await tx.referral.updateMany({ where: { userId }, data: { accountDeletedAt: new Date() } });
    await tx.user.delete({ where: { id: userId } }); // cascades to every owned row; Referral.userId becomes null
  });
  // Photos kept in R2 sit under the account's (or the dissolved guild's) own prefix.
  if (storage?.enabled) {
    const prefixes = [`activity-photos/${userId}/`, `profile-photos/${userId}/`, ...dissolvedGuilds.map((id) => `guild-photos/${id}/`)];
    for (const prefix of prefixes) {
      await storage.deletePrefix(prefix).catch((error: unknown) => {
        console.error(`R2: could not delete ${prefix} of deleted account ${userId}`, error);
        reportServerError(error, { method: 'DELETE', path: 'r2:account-photos' });
      });
    }
  }
}

import { verifyPassword } from '../../common/argon.js';
import { leaveClubsClosedToMinors } from '../orgs/creator-club-rules.js';
import { DISCIPLINES, getDiscipline } from '@ascensis/engine';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Patch, Post, Put, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { AllowUnverified, type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { AuthService } from '../auth/auth.service.js';
import { deleteAccount } from './delete-account.js';
import { photoPath } from './photo.js';
import { ActivitiesRederiveService } from './rederive.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { markReferral } from '../referrals/codes.js';
import { photoCapable } from '../activities/photo-types.js';
import { PhotoStorage } from '../../common/photo-storage.js';

const disciplineKeys = DISCIPLINES.map((d) => d.key) as [string, ...string[]];

const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(40).optional(),
  sex: z.enum(['male', 'female', 'unspecified']).optional(),
  birthYear: z.number().int().min(1920).max(new Date().getUTCFullYear() - 13, 'You must be at least 13 to use Ascensis.').nullish(),
  heightCm: z.number().min(90).max(250).nullish(),
  bodyweightKg: z.number().min(30).max(300).nullish(),
  utcOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  timezone: z.string().max(64).optional(),
  language: z.enum(['en', 'pt']).optional(),
  units: z.enum(['metric', 'imperial']).optional(),
  leaderboardVisible: z.boolean().optional(),
  publicActivitySummary: z.boolean().optional(),
  publicRecognition: z.boolean().optional(),
  publicRecords: z.boolean().optional(),
  publicActivityPhotos: z.boolean().optional(),
  publicActivityRoutes: z.boolean().optional(),
  publicMatchResults: z.boolean().optional(),
  publicSessionDetails: z.boolean().optional(),
  sharingPromptPending: z.boolean().optional(),
  publicRecentActivities: z.boolean().optional(),
  publicTestResults: z.boolean().optional(),
  discoverable: z.boolean().optional(),
  hideFromMinors: z.boolean().optional(),
  ageBracketVisible: z.boolean().optional(),
  guildFeedVisible: z.boolean().optional(),
  guildCheers: z.boolean().optional(),
});

const disciplinesSchema = z.object({
  disciplines: z
    .array(z.object({ key: z.enum(disciplineKeys), isPrimary: z.boolean().default(false), declaredYears: z.number().min(0).max(70).nullish() }))
    .max(disciplineKeys.length)
    .refine((list) => new Set(list.map((d) => d.key)).size === list.length, 'Each discipline can be listed once.')
    .refine((list) => list.filter((d) => d.isPrimary).length <= 1, 'Only one discipline can be the main one.'),
});

/** `remove` names disciplines to drop even if logging enrolled them. Optional: older apps never send it. */
const updateDisciplinesSchema = disciplinesSchema.extend({ remove: z.array(z.enum(disciplineKeys)).max(disciplineKeys.length).optional() });

const onboardingSchema = profileSchema.extend(disciplinesSchema.shape);
const deleteSchema = z.object({ password: z.string().min(1).max(128) });

@Controller('me')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly progression: ProgressionService,
    private readonly rederive: ActivitiesRederiveService,
    private readonly storage: PhotoStorage,
  ) {}

  @Get()
  async me(@CurrentUser() user: AuthUser) {
    const [session, profile, disciplines, photo] = await Promise.all([
      this.auth.sessionUser(user.id),
      this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] }),
      this.prisma.profilePhoto.findUnique({ where: { userId: user.id }, select: { id: true } }),
    ]);
    return { ...session, profile, photoUrl: photoPath(photo?.id), disciplines: disciplines.map((d) => ({ ...d, name: getDiscipline(d.disciplineKey)?.name ?? d.disciplineKey })) };
  }

  @Patch('profile')
  async updateProfile(@CurrentUser() user: AuthUser, @Body(new ZodPipe(profileSchema)) body: z.infer<typeof profileSchema>) {
    const before = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    await this.prisma.profile.update({ where: { userId: user.id }, data: body });
    await leaveClubsClosedToMinors(this.prisma, user.id);
    await this.afterProfileChange(user.id, before.bodyweightKg, body.bodyweightKg);
    return this.me(user);
  }

  /** First-run setup: profile basics and the disciplines the athlete practises. */
  @Post('onboarding')
  async onboarding(@CurrentUser() user: AuthUser, @Body(new ZodPipe(onboardingSchema)) body: z.infer<typeof onboardingSchema>) {
    const { disciplines, ...profile } = body;
    const before = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    await this.prisma.profile.update({ where: { userId: user.id }, data: { ...profile, onboardedAt: before.onboardedAt ?? new Date() } });
    if (!before.onboardedAt) {
      await markReferral(this.prisma, user.id, 'setUpAt');
      await this.creditInviter(user.id);
    }
    await leaveClubsClosedToMinors(this.prisma, user.id);
    await this.setDisciplines(user.id, disciplines);
    await this.afterProfileChange(user.id, before.bodyweightKg, profile.bodyweightKg);
    return this.me(user);
  }

  /** A friend finished setup: the friend who invited them may have earned a recruiting trophy. Never blocks the athlete's own setup. */
  private async creditInviter(inviteeId: string): Promise<void> {
    const invite = await this.prisma.friendInvite.findUnique({ where: { inviteeId }, select: { inviterId: true } });
    if (!invite) return;
    await this.progression.recalculate(invite.inviterId, { type: 'friend_setup', ref: inviteeId }).catch(() => undefined);
  }

  @Put('disciplines')
  async updateDisciplines(@CurrentUser() user: AuthUser, @Body(new ZodPipe(updateDisciplinesSchema)) body: z.infer<typeof updateDisciplinesSchema>) {
    await this.setDisciplines(user.id, body.disciplines, body.remove);
    await this.recalcIfReady(user.id, 'disciplines_updated');
    return this.me(user);
  }

  /** Everything Ascensis stores about the athlete, as JSON (data portability). */
  @Get('export')
  async export(@CurrentUser() user: AuthUser) {
    const where = { userId: user.id };
    const [account, profile, photo, character, disciplines, activities, assessments, milestones, xp, quests, achievements, attributes, power, runs] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, role: true, createdAt: true } }),
      this.prisma.profile.findUnique({ where }),
      this.prisma.profilePhoto.findUnique({ where, select: { mimeType: true, byteSize: true, createdAt: true, data: true, storageKey: true } }),
      this.prisma.character.findUnique({ where, include: { evolutions: true, ranks: true, classes: true } }),
      this.prisma.userDiscipline.findMany({ where }),
      this.prisma.activity.findMany({ where, include: { sets: true } }),
      this.prisma.assessment.findMany({ where }),
      this.prisma.milestone.findMany({ where }),
      this.prisma.xpEntry.findMany({ where }),
      this.prisma.userQuest.findMany({ where }),
      this.prisma.userAchievement.findMany({ where }),
      this.prisma.attributeState.findMany({ where }),
      this.prisma.powerSnapshot.findMany({ where }),
      this.prisma.calculationRun.findMany({ where }),
    ]);
    const coachWorkouts = await this.prisma.coachWorkout.findMany({ where: { athleteId: user.id }, omit: { athleteId: true }, orderBy: { createdAt: 'asc' } });
    const coachClientProfiles = await this.prisma.coachClient.findMany({ where: { OR: [{ coachId: user.id }, { athleteId: user.id }] }, orderBy: { updatedAt: 'asc' } });
    const [coachCheckIns, coachMealPlans, coachComments] = await Promise.all([
      this.prisma.coachCheckIn.findMany({ where: { athleteId: user.id }, orderBy: { weekStart: 'asc' }, include: { comments: { orderBy: { createdAt: 'asc' } } } }),
      this.prisma.coachMealPlan.findMany({ where: { OR: [{ athleteId: user.id }, { coachId: user.id }] }, orderBy: { createdAt: 'asc' }, include: { meals: { orderBy: [{ dayType: 'asc' }, { order: 'asc' }] } } }),
      this.prisma.coachComment.findMany({ where: { authorId: user.id }, orderBy: { createdAt: 'asc' } }),
    ]);
    const progressPhotos = await this.prisma.progressPhoto.findMany({ where: { athleteId: user.id }, orderBy: { createdAt: 'asc' }, include: { shares: true } });
    // Cycle tracking: exported whether the feature is on or off (the owner's data either way).
    const [cycleSettings, cycleDays, cycleEntries] = await Promise.all([
      this.prisma.cycleSettings.findUnique({ where, omit: { userId: true } }),
      this.prisma.cycleDay.findMany({ where, orderBy: { date: 'asc' }, select: { date: true, flow: true, symptoms: true, note: true, checkIn: true, mood: true, createdAt: true } }),
      this.prisma.cycleEntry.findMany({ where, orderBy: [{ date: 'asc' }, { time: 'asc' }], select: { date: true, time: true, flow: true, mood: true, symptoms: true, note: true, createdAt: true } }),
    ]);
    const leaderboardSnapshots = await this.prisma.leaderboardSnapshot.findMany({ where: { userId: user.id }, orderBy: [{ weekStart: 'asc' }, { boardKey: 'asc' }], omit: { userId: true } });
    const [guildMemberships, guildJoinRequests, guildRsvps, guildCheersSent, guildCheersReceived, guildInvitesReceived, guildInvitesSent] = await Promise.all([
      this.prisma.guildMember.findMany({ where, include: { guild: { select: { name: true, tag: true } } } }),
      this.prisma.guildJoinRequest.findMany({ where, include: { guild: { select: { name: true } } } }),
      this.prisma.guildEventRsvp.findMany({ where, include: { event: { select: { title: true, startsAt: true } } } }),
      this.prisma.guildCheer.findMany({ where: { fromId: user.id }, select: { guildId: true, weekStart: true, createdAt: true } }),
      this.prisma.guildCheer.findMany({ where: { toId: user.id }, select: { guildId: true, weekStart: true, createdAt: true } }),
      this.prisma.guildInvite.findMany({ where: { inviteeId: user.id }, select: { createdAt: true, guild: { select: { name: true, tag: true } } } }),
      this.prisma.guildInvite.findMany({ where: { inviterId: user.id }, select: { createdAt: true, guild: { select: { name: true, tag: true } } } }),
    ]);
    // Everything else the athlete owns. Secrets (OAuth tokens, push tokens) are left out on purpose.
    const [bodyweight, customExercises, workoutTemplates, activityPhotoRows, activityRoutes, savedRoutes, records, gameResults, progressionEvents, attributeHistory, specializationRatings, detectedActivities, notificationPreferences, notifications, externalConnections, healthConnections, importJobs, challenges, friendQuests, organisations, reactionsGiven, entitlements] = await Promise.all([
      this.prisma.bodyweightEntry.findMany({ where, orderBy: { measuredAt: 'asc' }, omit: { userId: true } }),
      this.prisma.customExercise.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.workoutTemplate.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.activityPhoto.findMany({ where, orderBy: { createdAt: 'asc' } }),
      this.prisma.activityRoute.findMany({ where, omit: { userId: true } }),
      this.prisma.savedRoute.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.recordEntry.findMany({ where, orderBy: { achievedAt: 'asc' }, omit: { userId: true } }),
      this.prisma.gameResult.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.progressionEvent.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.attributeSnapshot.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.specializationRating.findMany({ where, omit: { userId: true } }),
      this.prisma.detectedActivity.findMany({ where, orderBy: { startedAt: 'asc' }, omit: { userId: true } }),
      this.prisma.notificationPreference.findMany({ where, omit: { userId: true } }),
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.externalConnection.findMany({ where, select: { provider: true, scopes: true, status: true, lastSyncAt: true, lastError: true, createdAt: true, updatedAt: true } }),
      this.prisma.healthConnection.findMany({ where, omit: { userId: true } }),
      this.prisma.importJob.findMany({ where, orderBy: { createdAt: 'asc' }, omit: { userId: true } }),
      this.prisma.challengeParticipant.findMany({ where, include: { challenge: { select: { title: true } } } }),
      this.prisma.friendQuestMember.findMany({ where, include: { pair: { select: { questKey: true, createdAt: true } } } }),
      this.prisma.organisationMember.findMany({ where, include: { organisation: { select: { name: true } } } }),
      this.prisma.activityReaction.findMany({ where, omit: { userId: true } }),
      this.prisma.entitlement.findMany({ where, orderBy: { createdAt: 'asc' }, select: { feature: true, source: true, reference: true, expiresAt: true, createdAt: true } }),
    ]);
    const activityPhotos = await Promise.all(activityPhotoRows.map(async (row) => ({ id: row.id, activityId: row.activityId, caption: row.caption, mimeType: row.mimeType, byteSize: row.byteSize, createdAt: row.createdAt, base64: (await this.storage.load(row))?.toString('base64') ?? null })));
    return {
      exportedAt: new Date().toISOString(),
      account,
      profile,
      photo: photo ? { mimeType: photo.mimeType, byteSize: photo.byteSize, createdAt: photo.createdAt, base64: (await this.storage.load(photo))?.toString('base64') ?? null } : null,
      character, disciplines, activities, assessments, milestones, xp, quests, achievements, attributes, power, calculationRuns: runs,
      guilds: { memberships: guildMemberships, joinRequests: guildJoinRequests, sessions: guildRsvps, cheersSent: guildCheersSent, cheersReceived: guildCheersReceived, invitesReceived: guildInvitesReceived, invitesSent: guildInvitesSent },
      leaderboardPositions: leaderboardSnapshots,
      bodyweight, customExercises, workoutTemplates, activityPhotos, activityRoutes, savedRoutes, records, gameResults, progressionEvents, attributeHistory, specializationRatings, detectedActivities,
      notifications: { preferences: notificationPreferences, items: notifications },
      connections: { external: externalConnections, health: healthConnections }, importJobs, challenges, friendQuests, organisations, reactionsGiven, entitlements,
      coachWorkouts,
      coaching: coachClientProfiles.map((row) => row.coachId === user.id ? row : { coachId: row.coachId, athleteId: row.athleteId, status: row.status, goals: row.goals, tags: row.tags, startedOn: row.startedOn, createdAt: row.createdAt, updatedAt: row.updatedAt }),
      coachCheckIns,
      coachMealPlans,
      coachComments,
      cycle: { settings: cycleSettings, days: cycleDays.map((d) => ({ ...d, date: d.date.toISOString().slice(0, 10) })), entries: cycleEntries.map((e) => ({ ...e, date: e.date.toISOString().slice(0, 10) })) },
      progressPhotos: await Promise.all(progressPhotos.map(async (row) => ({ id: row.id, takenOn: row.takenOn, label: row.label, mimeType: row.mimeType, byteSize: row.byteSize, createdAt: row.createdAt, shares: row.shares.map((share) => share.coachId), base64: (await this.storage.load(row))?.toString('base64') ?? null }))),
    };
  }

  @Get('event-photos')
  async eventPhotos(@CurrentUser() user: AuthUser) {
    const photos = await this.prisma.activityPhoto.findMany({
      where: { userId: user.id, activity: { deletedAt: null, status: 'accepted', ...photoCapable } },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, caption: true, createdAt: true, activity: { select: { typeKey: true, startedAt: true, localDate: true } } },
    });
    return photos.map((photo) => ({ ...photo, photoId: photo.id }));
  }

  /** Permanently delete the account and every record attached to it. Requires the password. Open to unverified accounts too. */
  @AllowUnverified()
  @HttpCode(204)
  @Delete()
  async remove(@CurrentUser() user: AuthUser, @Body(new ZodPipe(deleteSchema)) body: z.infer<typeof deleteSchema>): Promise<void> {
    const account = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await verifyPassword(account.passwordHash, body.password))) throw new UnauthorizedException('Your password is incorrect.');
    await deleteAccount(this.prisma, user.id, this.storage);
  }

  private async setDisciplines(userId: string, list: z.infer<typeof disciplinesSchema>['disciplines'], remove: readonly string[] = []): Promise<void> {
    if (list.length > 0 && !list.some((d) => d.isPrimary)) list[0]!.isPrimary = true;
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.userDiscipline.findMany({ where: { userId } });
      const keep = new Set(list.map((d) => d.key));
      const dropped = new Set(remove.filter((key) => !keep.has(key)));
      // Leaving a practised discipline off the list keeps it; only naming it in `remove` drops it.
      const removable = existing.filter((e) => !keep.has(e.disciplineKey) && (e.origin === 'declared' || dropped.has(e.disciplineKey))).map((e) => e.id);
      // Remember when each was removed, so past sessions do not enrol it again (progression.service).
      const { removedDisciplines } = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { removedDisciplines: true } });
      const removed = { ...(removedDisciplines as Record<string, string>) };
      for (const key of keep) delete removed[key];
      for (const key of dropped) removed[key] = new Date().toISOString();
      await tx.profile.update({ where: { userId }, data: { removedDisciplines: removed } });
      if (removable.length) await tx.userDiscipline.deleteMany({ where: { id: { in: removable } } });
      if (list.some((d) => d.isPrimary)) await tx.userDiscipline.updateMany({ where: { userId }, data: { isPrimary: false } });
      for (const d of list) {
        await tx.userDiscipline.upsert({
          where: { userId_disciplineKey: { userId, disciplineKey: d.key } },
          create: { userId, disciplineKey: d.key, isPrimary: d.isPrimary, declaredYears: d.declaredYears ?? null },
          // Saving a main sport is a choice: it stops the main sport following what they log most (progression.service).
          update: { isPrimary: d.isPrimary, declaredYears: d.declaredYears ?? null, ...(d.isPrimary ? { origin: 'declared' } : {}) },
        });
      }
    });
  }

  private async afterProfileChange(userId: string, bodyweightBefore: number | null, bodyweightAfter: number | null | undefined): Promise<void> {
    if (bodyweightAfter !== undefined && bodyweightAfter !== null && bodyweightBefore === null) {
      // Lifts logged before a bodyweight was on file could not be scored; score them now.
      await this.rederive.rederiveRecent(userId);
    }
    await this.recalcIfReady(userId, 'profile_updated');
  }

  private async recalcIfReady(userId: string, type: string): Promise<void> {
    const character = await this.prisma.character.findUnique({ where: { userId }, select: { id: true } });
    if (!character) return;
    try {
      await this.progression.recalculate(userId, { type });
    } catch (error) {
      throw new BadRequestException(`Saved, but progression could not be refreshed: ${(error as Error).message}`);
    }
  }
}

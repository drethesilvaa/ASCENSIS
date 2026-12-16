import { addDays } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { randomUUID } from 'node:crypto';
import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Put, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { utcToday, weekOf } from '../social/guild-rules.js';
import { cardsFor } from '../social/players.js';
import { decodePhoto, organisationPhotoPath, photoUploadSchema } from '../users/photo.js';
import { wodBoards } from './wod-board.js';
import { cleanLinks, clubProfileSchema, clubWeekXp, postSchema, rankClub } from './club.js';
import { assertOrgOrganiser, notifyMembers, orgMember } from './org-access.js';

const leaderboardSchema = z.object({ show: z.boolean() });
const pinSchema = z.object({ pinned: z.boolean() });
const postsQuery = z.object({ before: z.iso.datetime().optional() });

const LEADERBOARD_SIZE = 25;
const PAGE = 20;

/**
 * The club home: its profile and photo, the organisers' posts, the weekly
 * leaderboard members opt into, and the organisers' insights. Works for any
 * organisation; creator clubs are where the app shows it off.
 *
 * Privacy stays as promised: members appear to each other only on the
 * leaderboard, by character name and XP, and only after turning it on.
 */
@Feature('organisations')
@Controller('organisations')
export class ClubsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly entitlements: EntitlementsService,
    private readonly storage: PhotoStorage,
  ) {}

  // ───────────── Profile ─────────────

  @Patch(':id/profile')
  async updateProfile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(clubProfileSchema)) body: z.infer<typeof clubProfileSchema>) {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id);
    const data: Prisma.OrganisationUpdateInput = {};
    if (body.bio !== undefined) data.bio = body.bio;
    if (body.links !== undefined) data.links = cleanLinks(body.links);
    if (body.accentColor !== undefined) data.accentColor = body.accentColor;
    const org = await this.prisma.organisation.update({ where: { id }, data, select: { bio: true, links: true, accentColor: true, photoId: true } });
    return { bio: org.bio, links: org.links ?? {}, accentColor: org.accentColor, photoUrl: organisationPhotoPath(org.photoId) };
  }

  /** Set or replace the club photo. The old URL stops working. */
  @Put(':id/photo')
  async uploadPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(photoUploadSchema)) body: z.infer<typeof photoUploadSchema>) {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id);
    const { bytes } = decodePhoto(body.data);
    const photoId = randomUUID();
    const columns = await this.storage.stash(PhotoStore.organisationKey(id, photoId), new Uint8Array(bytes));
    let oldKey: string | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        oldKey = (await tx.organisationPhoto.findUnique({ where: { organisationId: id }, select: { storageKey: true } }))?.storageKey ?? null;
        await tx.organisationPhoto.deleteMany({ where: { organisationId: id } });
        await tx.organisationPhoto.create({ data: { id: photoId, organisationId: id, ...columns, mimeType: 'image/jpeg', byteSize: bytes.length, uploadedById: user.id } });
        await tx.organisation.update({ where: { id }, data: { photoId } });
      });
      await this.storage.discard(oldKey);
      return { photoUrl: organisationPhotoPath(photoId) };
    } catch (error) {
      await this.storage.discard(columns.storageKey);
      throw error;
    }
  }

  @HttpCode(204)
  @Delete(':id/photo')
  async removePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id, { plan: false });
    const photo = await this.prisma.organisationPhoto.findUnique({ where: { organisationId: id }, select: { storageKey: true } });
    await this.prisma.$transaction([
      this.prisma.organisationPhoto.deleteMany({ where: { organisationId: id } }),
      this.prisma.organisation.update({ where: { id }, data: { photoId: null } }),
    ]);
    await this.storage.discard(photo?.storageKey);
  }

  // ───────────── Leaderboard ─────────────

  /**
   * This week's XP table (UTC week, as guild leagues). Only members who turned
   * it on are listed; the caller also sees where they would be if they did.
   */
  @Get(':id/leaderboard')
  async leaderboard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const me = await orgMember(this.prisma, id, user.id);
    const week = weekOf(utcToday());
    const [xp, shownRows] = await Promise.all([
      clubWeekXp(this.prisma, id, week),
      this.prisma.organisationMember.findMany({ where: { organisationId: id, showOnLeaderboard: true }, select: { userId: true } }),
    ]);
    const shown = new Set(shownRows.map((r) => r.userId));
    const { ranked, me: mine } = rankClub(xp, shown, user.id);
    const top = ranked.slice(0, LEADERBOARD_SIZE);
    const cards = await cardsFor(this.prisma, [...new Set([...top.map((r) => r.userId), user.id])]);
    return {
      week,
      shown: me.showOnLeaderboard,
      ranked: ranked.length,
      entries: top.map((r) => ({ position: r.position, xp: r.xp, isMe: r.userId === user.id, player: cards.get(r.userId) ?? null })).filter((e) => e.player),
      me: { position: mine?.position ?? null, xp: xp.get(user.id) ?? 0, shown: me.showOnLeaderboard, player: cards.get(user.id) ?? null },
    };
  }

  /** Show or hide yourself on the club leaderboard. */
  @Put(':id/leaderboard')
  async setLeaderboard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(leaderboardSchema)) body: z.infer<typeof leaderboardSchema>) {
    await orgMember(this.prisma, id, user.id);
    await this.prisma.organisationMember.update({ where: { organisationId_userId: { organisationId: id, userId: user.id } }, data: { showOnLeaderboard: body.show } });
    return { shown: body.show };
  }

  // ───────────── WOD board ─────────────

  /**
   * Each member's best on each benchmark WOD (per format and Rx/scaled), for
   * those who chose to share it. The caller always sees their own.
   */
  @Get(':id/wod-board')
  async wodBoard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const me = await orgMember(this.prisma, id, user.id);
    const shown = await this.prisma.organisationMember.findMany({ where: { organisationId: id, showOnWodBoard: true }, select: { userId: true } });
    const userIds = [...new Set([...shown.map((r) => r.userId), user.id])];
    const entries = await this.prisma.recordEntry.findMany({
      where: { userId: { in: userIds }, key: { startsWith: 'wod:' }, activity: { deletedAt: null, status: 'accepted' } },
      select: { userId: true, key: true, label: true, value: true, unit: true, better: true },
    });
    const profiles = await this.prisma.profile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, sex: true } });
    const boards = wodBoards(entries, new Set(shown.map((r) => r.userId)), user.id, LEADERBOARD_SIZE, new Map(profiles.map((p) => [p.userId, p.sex])));
    const cards = await cardsFor(this.prisma, [...new Set(boards.flatMap((b) => b.entries.map((e) => e.userId)))]);
    return {
      shown: me.showOnWodBoard,
      boards: boards.map(({ entries: rows, ...b }) => ({ ...b, entries: rows.map(({ userId, ...e }) => ({ ...e, isMe: userId === user.id, player: cards.get(userId) ?? null })).filter((e) => e.player) })).filter((b) => b.entries.length),
    };
  }

  /** Share or stop sharing your benchmark bests with this organisation. */
  @Put(':id/wod-board')
  async setWodBoard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(leaderboardSchema)) body: z.infer<typeof leaderboardSchema>) {
    await orgMember(this.prisma, id, user.id);
    await this.prisma.organisationMember.update({ where: { organisationId_userId: { organisationId: id, userId: user.id } }, data: { showOnWodBoard: body.show } });
    return { shown: body.show };
  }

  // ───────────── Posts ─────────────

  /** Organisers' posts, pinned first on the first page, then newest first. */
  @Get(':id/posts')
  async posts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(postsQuery)) q: z.infer<typeof postsQuery>) {
    const me = await orgMember(this.prisma, id, user.id);
    const organiser = await this.isOrganiser(id, user.id, me.role);
    // Later pages go by date and leave the pinned post out: the first page already showed it.
    const where: Prisma.OrganisationPostWhereInput = { organisationId: id, ...(q.before ? { createdAt: { lt: new Date(q.before) }, pinned: false } : {}) };
    const rows = await this.prisma.organisationPost.findMany({
      where,
      orderBy: q.before ? [{ createdAt: 'desc' }] : [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take: PAGE + 1,
      include: { _count: { select: { reactions: true } }, reactions: { where: { userId: user.id }, select: { userId: true } } },
    });
    const page = rows.slice(0, PAGE);
    const cards = await cardsFor(this.prisma, [...new Set(page.map((p) => p.authorId).filter((a): a is string => !!a))]);
    const unpinned = page.filter((p) => !p.pinned);
    return {
      posts: page.map((p) => this.postView(p, cards)),
      canPost: organiser,
      next: rows.length > PAGE && unpinned.length ? unpinned[unpinned.length - 1]!.createdAt.toISOString() : null,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @Post(':id/posts')
  async createPost(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(postSchema)) body: z.infer<typeof postSchema>) {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id);
    const post = await this.prisma.$transaction(async (tx) => {
      if (body.pinned) await tx.organisationPost.updateMany({ where: { organisationId: id, pinned: true }, data: { pinned: false } });
      return tx.organisationPost.create({ data: { organisationId: id, authorId: user.id, body: body.body, pinned: body.pinned }, include: { _count: { select: { reactions: true } }, reactions: { where: { userId: user.id }, select: { userId: true } } } });
    });
    if (body.notify) {
      const org = await this.prisma.organisation.findUniqueOrThrow({ where: { id }, select: { name: true } });
      const preview = body.body.length > 140 ? `${body.body.slice(0, 137).trimEnd()}…` : body.body;
      void notifyMembers(this.prisma, this.notifications, id, user.id, { category: 'organisation', title: org.name, body: preview, data: { screen: 'organisation', organisationId: id, postId: post.id }, actorId: user.id, group: `club-post:${id}` });
    }
    const cards = await cardsFor(this.prisma, [user.id]);
    return this.postView(post, cards);
  }

  /** Pin or unpin a post. One post is pinned at a time. */
  @Patch(':id/posts/:postId')
  async pin(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('postId', ParseUUIDPipe) postId: string, @Body(new ZodPipe(pinSchema)) body: z.infer<typeof pinSchema>) {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id, { plan: false });
    await this.prisma.$transaction(async (tx) => {
      const post = await tx.organisationPost.findFirst({ where: { id: postId, organisationId: id }, select: { id: true } });
      if (!post) throw new NotFoundException('Post not found.');
      if (body.pinned) await tx.organisationPost.updateMany({ where: { organisationId: id, pinned: true }, data: { pinned: false } });
      await tx.organisationPost.update({ where: { id: postId }, data: { pinned: body.pinned } });
    });
    return { pinned: body.pinned };
  }

  @HttpCode(204)
  @Delete(':id/posts/:postId')
  async deletePost(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('postId', ParseUUIDPipe) postId: string): Promise<void> {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id, { plan: false });
    const result = await this.prisma.organisationPost.deleteMany({ where: { id: postId, organisationId: id } });
    if (result.count === 0) throw new NotFoundException('Post not found.');
  }

  @Put(':id/posts/:postId/reaction')
  async react(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('postId', ParseUUIDPipe) postId: string) {
    await this.postFor(id, postId, user.id);
    await this.prisma.organisationPostReaction.upsert({ where: { postId_userId: { postId, userId: user.id } }, create: { postId, userId: user.id }, update: {} });
    return { reacted: true, reactions: await this.prisma.organisationPostReaction.count({ where: { postId } }) };
  }

  @Delete(':id/posts/:postId/reaction')
  async unreact(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('postId', ParseUUIDPipe) postId: string) {
    await this.postFor(id, postId, user.id);
    await this.prisma.organisationPostReaction.deleteMany({ where: { postId, userId: user.id } });
    return { reacted: false, reactions: await this.prisma.organisationPostReaction.count({ where: { postId } }) };
  }

  // ───────────── Insights ─────────────

  /**
   * Organisers: how the club is doing, in counts only. Who trained is never
   * listed, only how many did. Weeks are UTC weeks, Monday first.
   */
  @Get(':id/insights')
  async insights(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await assertOrgOrganiser(this.prisma, this.entitlements, user.id, id, { plan: false });
    const today = utcToday();
    const thisWeek = weekOf(today);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek.start, -7 * (7 - i)));
    const from = new Date(`${weeks[0]}T00:00:00.000Z`);
    const [members, before, recent, shown, active, sessions, challenges, posts] = await Promise.all([
      this.prisma.organisationMember.count({ where: { organisationId: id } }),
      this.prisma.organisationMember.count({ where: { organisationId: id, joinedAt: { lt: from } } }),
      this.prisma.organisationMember.findMany({ where: { organisationId: id, joinedAt: { gte: from } }, select: { joinedAt: true } }),
      this.prisma.organisationMember.count({ where: { organisationId: id, showOnLeaderboard: true } }),
      this.trainedSince(id, addDays(today, -6)),
      this.prisma.activity.count({ where: { deletedAt: null, status: 'accepted', category: { in: ['fitness', 'sport'] }, localDate: { gte: addDays(today, -29) }, user: { organisationMemberships: { some: { organisationId: id } } } } }),
      this.prisma.challenge.findMany({ where: { organisationId: id }, orderBy: { startsOn: 'desc' }, take: 10, select: { id: true, title: true, startsOn: true, endsOn: true, _count: { select: { participants: true } } } }),
      this.prisma.organisationPost.findMany({ where: { organisationId: id }, orderBy: { createdAt: 'desc' }, take: 10, select: { _count: { select: { reactions: true } } } }),
    ]);
    const completed = challenges.length
      ? await this.prisma.challengeParticipant.groupBy({ by: ['challengeId'], where: { challengeId: { in: challenges.map((c) => c.id) }, status: 'completed' }, _count: { _all: true } })
      : [];
    const doneBy = new Map(completed.map((c) => [c.challengeId, c._count._all]));
    let total = before;
    const growth = weeks.map((start) => {
      const end = addDays(start, 6);
      const joined = recent.filter((r) => { const d = r.joinedAt.toISOString().slice(0, 10); return d >= start && d <= end; }).length;
      total += joined;
      return { weekStart: start, joined, members: total };
    });
    const challengeRows = challenges.map((c) => {
      const participants = c._count.participants;
      const done = doneBy.get(c.id) ?? 0;
      return { id: c.id, title: c.title, startsOn: c.startsOn, endsOn: c.endsOn, participants, completed: done, completionRate: participants ? Math.round((done / participants) * 100) : 0 };
    });
    const best = [...challengeRows].sort((a, b) => b.participants - a.participants || b.completionRate - a.completionRate)[0] ?? null;
    return {
      members,
      newThisWeek: growth[growth.length - 1]!.joined,
      activeThisWeek: active,
      activeRate: members ? Math.round((active / members) * 100) : 0,
      sessionsLast30Days: sessions,
      leaderboardOptIns: shown,
      growth,
      challenges: challengeRows,
      bestChallenge: best,
      averageReactions: posts.length ? Math.round((posts.reduce((s, p) => s + p._count.reactions, 0) / posts.length) * 10) / 10 : null,
    };
  }

  // ───────────── Helpers ─────────────

  private async isOrganiser(organisationId: string, userId: string, role: string): Promise<boolean> {
    if (role === 'organiser') return true;
    const org = await this.prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true } });
    return org?.ownerId === userId;
  }

  private async postFor(organisationId: string, postId: string, userId: string) {
    await orgMember(this.prisma, organisationId, userId);
    const post = await this.prisma.organisationPost.findFirst({ where: { id: postId, organisationId }, select: { id: true } });
    if (!post) throw new NotFoundException('Post not found.');
    return post;
  }

  /** How many members logged a workout or sport since `from` (a local date). */
  private async trainedSince(organisationId: string, from: string): Promise<number> {
    const rows = await this.prisma.activity.groupBy({
      by: ['userId'],
      where: { deletedAt: null, status: 'accepted', category: { in: ['fitness', 'sport'] }, localDate: { gte: from }, user: { organisationMemberships: { some: { organisationId } } } },
    });
    return rows.length;
  }

  private postView(
    p: { id: string; body: string; pinned: boolean; createdAt: Date; authorId: string | null; _count: { reactions: number }; reactions: { userId: string }[] },
    cards: Map<string, unknown>,
  ) {
    return { id: p.id, body: p.body, pinned: p.pinned, createdAt: p.createdAt, author: p.authorId ? cards.get(p.authorId) ?? null : null, reactions: p._count.reactions, reacted: p.reactions.length > 0 };
  }
}

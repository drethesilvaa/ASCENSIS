import { Injectable, Logger } from '@nestjs/common';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { NotificationsService, type PendingPush } from '../notifications/notifications.service.js';

/** The things staff act on. Each maps to one queue in the app. */
export const STAFF_KINDS = ['coach', 'review', 'milestone', 'assessment', 'activity', 'report'] as const;
export type StaffKind = (typeof STAFF_KINDS)[number];

/** The app screen each kind of item is handled on (see the app's notificationTarget). */
export const STAFF_SCREEN: Record<StaffKind | 'flagged', 'staff-reviews' | 'staff-verification' | 'staff-reports'> = {
  coach: 'staff-reviews',
  review: 'staff-reviews',
  milestone: 'staff-verification',
  assessment: 'staff-verification',
  activity: 'staff-verification',
  flagged: 'staff-verification',
  report: 'staff-reports',
};

export interface StaffNotice {
  kind: StaffKind | 'flagged';
  /** The item it is about; the flag summary has none. */
  itemId?: string;
  title: string;
  body: string;
}

/** One line describing a waiting item, for the snoozed list and the "back from snooze" notification. */
export interface StaffItemSummary {
  kind: StaffKind;
  itemId: string;
  title: string;
  detail: string;
  /** False once it was decided elsewhere: nothing left to do. */
  open: boolean;
}

const FLAG_SUMMARY = 'flagged:summary';
/** The first flag summary looks back this far. */
const FIRST_SUMMARY_LOOKBACK_MS = 24 * 3600 * 1000;

/**
 * Tells staff (every ADMIN) what needs them, keeps their inbox in step with the
 * queues, and puts items off for later.
 */
@Injectable()
export class StaffService {
  private readonly logger = new Logger('Staff');

  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  private admins(tx: Tx = this.prisma): Promise<string[]> {
    return tx.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } }).then((rows) => rows.map((r) => r.id));
  }

  /**
   * Store a staff notification for every admin. Returns the pushes, to send
   * with `notifications.push()` after the surrounding transaction commits.
   */
  async notify(notice: StaffNotice, tx: Tx = this.prisma): Promise<PendingPush[]> {
    const admins = await this.admins(tx);
    const staffItem = notice.itemId ? `${notice.kind}:${notice.itemId}` : FLAG_SUMMARY;
    return this.notifications.create(admins.map((userId) => ({
      userId,
      category: 'staff' as const,
      title: notice.title,
      body: notice.body,
      data: { screen: STAFF_SCREEN[notice.kind], staffItem },
      group: `staff:${notice.kind}`,
    })), tx);
  }

  /** Notify and push straight away. Never throws: telling staff must not fail the athlete's request. */
  async tell(notice: StaffNotice): Promise<void> {
    try { await this.notifications.push(await this.notify(notice)); }
    catch (error) { this.logger.error(`Staff notification failed: ${(error as Error).message}`); }
  }

  /**
   * The item was decided or snoozed: every admin's unread notification about it
   * is marked read, so a second admin does not act on it again.
   */
  async clear(kind: StaffKind, itemId: string, tx: Tx = this.prisma): Promise<void> {
    const admins = await this.admins(tx);
    if (admins.length === 0) return;
    await tx.notification.updateMany({
      where: { userId: { in: admins }, readAt: null, category: 'staff', data: { path: ['staffItem'], equals: `${kind}:${itemId}` } },
      data: { readAt: new Date() },
    });
  }

  /** Ids of this kind that are snoozed right now, to leave out of a queue. */
  async snoozed(kind: StaffKind, now: Date = new Date()): Promise<string[]> {
    const rows = await this.prisma.staffSnooze.findMany({ where: { kind, until: { gt: now } }, select: { itemId: true } });
    return rows.map((r) => r.itemId);
  }

  async snooze(kind: StaffKind, itemId: string, days: number, staffId: string, now: Date = new Date()) {
    const until = new Date(now.getTime() + days * 24 * 3600 * 1000);
    const row = await this.prisma.staffSnooze.upsert({
      where: { kind_itemId: { kind, itemId } },
      create: { kind, itemId, until, snoozedById: staffId },
      update: { until, snoozedById: staffId },
    });
    await this.clear(kind, itemId);
    return row;
  }

  async unsnooze(kind: StaffKind, itemId: string): Promise<void> {
    await this.prisma.staffSnooze.deleteMany({ where: { kind, itemId } });
  }

  /** What each snoozed item is, and whether it is still waiting. */
  async describe(items: { kind: StaffKind; itemId: string }[]): Promise<Map<string, StaffItemSummary>> {
    const ids = (kind: StaffKind) => items.filter((i) => i.kind === kind).map((i) => i.itemId);
    const name = (u: { email: string; profile: { displayName: string } | null } | null | undefined) => u?.profile?.displayName ?? u?.email ?? 'An athlete';
    const person = { select: { email: true, profile: { select: { displayName: true } } } } as const;
    const [coaches, reviews, milestones, assessments, activities, reports] = await Promise.all([
      this.prisma.coachAttestation.findMany({ where: { id: { in: ids('coach') } }, select: { id: true, status: true, disciplineKey: true, coach: person, athlete: person } }),
      this.prisma.reviewItem.findMany({ where: { id: { in: ids('review') } }, select: { id: true, status: true, reason: true, user: person } }),
      this.prisma.milestone.findMany({ where: { id: { in: ids('milestone') } }, select: { id: true, verification: true, deletedAt: true, label: true, user: person } }),
      this.prisma.assessment.findMany({ where: { id: { in: ids('assessment') } }, select: { id: true, status: true, deletedAt: true, typeKey: true, rawValue: true, unit: true, user: person } }),
      this.prisma.activity.findMany({ where: { id: { in: ids('activity') } }, select: { id: true, status: true, deletedAt: true, typeKey: true, user: person } }),
      this.prisma.report.findMany({ where: { id: { in: ids('report') } }, select: { id: true, status: true, category: true, reported: person } }),
    ]);
    const out = new Map<string, StaffItemSummary>();
    const put = (s: StaffItemSummary) => out.set(`${s.kind}:${s.itemId}`, s);
    for (const r of coaches) put({ kind: 'coach', itemId: r.id, title: `${name(r.coach)} coaches ${name(r.athlete)}`, detail: r.disciplineKey, open: r.status === 'accepted' });
    for (const r of reviews) put({ kind: 'review', itemId: r.id, title: r.reason, detail: name(r.user), open: r.status === 'pending' });
    for (const r of milestones) put({ kind: 'milestone', itemId: r.id, title: r.label, detail: name(r.user), open: !r.deletedAt && (r.verification === 'pending' || r.verification === 'self_reported') });
    for (const r of assessments) put({ kind: 'assessment', itemId: r.id, title: `${r.typeKey}: ${r.rawValue} ${r.unit}`, detail: name(r.user), open: !r.deletedAt && r.status === 'flagged' });
    for (const r of activities) put({ kind: 'activity', itemId: r.id, title: r.typeKey, detail: name(r.user), open: !r.deletedAt && r.status === 'flagged' });
    for (const r of reports) put({ kind: 'report', itemId: r.id, title: `Report: ${r.category}`, detail: name(r.reported), open: r.status === 'open' || r.status === 'triaged' });
    return out;
  }

  /** Pending work per queue, leaving out what is snoozed. Feeds the badges in Settings. */
  async counts(now: Date = new Date()) {
    const [coach, review, milestone, assessment, activity, report] = await Promise.all(STAFF_KINDS.map((k) => this.snoozed(k, now)));
    const not = (ids: string[]) => (ids.length ? { notIn: ids } : undefined);
    const [coaches, reviews, milestones, assessments, activities, reports, snoozedCount] = await Promise.all([
      this.prisma.coachAttestation.count({ where: { status: 'accepted', id: not(coach!) } }),
      this.prisma.reviewItem.count({ where: { status: 'pending', id: not(review!) } }),
      this.prisma.milestone.count({ where: { deletedAt: null, verification: { in: ['self_reported', 'pending'] }, id: not(milestone!) } }),
      this.prisma.assessment.count({ where: { deletedAt: null, status: 'flagged', id: not(assessment!) } }),
      this.prisma.activity.count({ where: { deletedAt: null, status: 'flagged', id: not(activity!) } }),
      this.prisma.report.count({ where: { status: { in: ['open', 'triaged'] }, id: not(report!) } }),
      this.prisma.staffSnooze.count({ where: { until: { gt: now } } }),
    ]);
    return { reviews: reviews + coaches, coach: coaches, verification: milestones + assessments + activities, reports, snoozed: snoozedCount };
  }

  /**
   * Scheduler tick: snoozes that ran out bring their item back with a fresh
   * notification (if it is still waiting), and results flagged since the last
   * summary are announced once, as a count.
   */
  async runOnce(now: Date = new Date()): Promise<{ staffWoken: number; staffFlagged: number }> {
    const due = await this.prisma.staffSnooze.findMany({ where: { until: { lte: now } }, take: 500 });
    let staffWoken = 0;
    if (due.length > 0) {
      const items = await this.describe(due.map((d) => ({ kind: d.kind as StaffKind, itemId: d.itemId })));
      await this.prisma.staffSnooze.deleteMany({ where: { OR: due.map((d) => ({ kind: d.kind, itemId: d.itemId })) } });
      const pending: PendingPush[] = [];
      for (const d of due) {
        const item = items.get(`${d.kind}:${d.itemId}`);
        if (!item?.open) continue;
        pending.push(...(await this.notify({ kind: item.kind, itemId: item.itemId, title: 'Snoozed item is back', body: item.title })));
        staffWoken++;
      }
      await this.notifications.push(pending, now);
    }

    const last = await this.prisma.notification.findFirst({ where: { category: 'staff', data: { path: ['staffItem'], equals: FLAG_SUMMARY } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const since = last?.createdAt ?? new Date(now.getTime() - FIRST_SUMMARY_LOOKBACK_MS);
    const [assessments, activities] = await Promise.all([
      this.prisma.assessment.count({ where: { deletedAt: null, status: 'flagged', createdAt: { gt: since, lte: now } } }),
      this.prisma.activity.count({ where: { deletedAt: null, status: 'flagged', createdAt: { gt: since, lte: now } } }),
    ]);
    const staffFlagged = assessments + activities;
    if (staffFlagged > 0) {
      await this.notifications.push(await this.notify({
        kind: 'flagged',
        title: 'Results to check',
        body: staffFlagged === 1 ? '1 new result was flagged by validation.' : `${staffFlagged} new results were flagged by validation.`,
      }), now);
    }
    return { staffWoken, staffFlagged };
  }
}

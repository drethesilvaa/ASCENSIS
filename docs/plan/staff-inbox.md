# Staff inbox: admins are told what needs them, and can reject or snooze

Status: **built, uncommitted** (written and built 2026-11-26). Migration `20261127090000_staff_inbox`. Not yet deployed.
Why: today no notification ever reaches an `ADMIN`. Staff find work only by opening Settings › Staff. Coach checks cannot be rejected, user reports have no staff screen at all, and nothing can be put off for later.

## Before starting

The working tree has uncommitted coach-invite changes in `coach.controller.ts`, `notificationTarget.ts` and `pt.ts`, the same files this plan edits. Commit them first, or build this in its own worktree off that commit.

## Decisions (defaults; change before building if needed)

| Question | Default |
|---|---|
| Who receives staff notifications | Every user with `role = ADMIN` |
| Push or inbox only | Both. Category `staff`, push on, user can turn it off. Quiet hours still apply |
| Snooze lengths | 1 day, 3 days, 1 week |
| When a snooze ends | The item returns to its queue and the admins get one new notification |
| Flagged results (automatic validation) | Not one per result: one summary notification per scheduler tick at most, "N new flagged results" (grouped push) |
| Second admin | When one admin decides or snoozes an item, its staff notification is marked read for every admin |
| What reject does to a coach check | Status becomes `rejected` (with an optional note); the coach and athlete are told; the coach can invite again |
| What staff can do with a user report | Resolve (action taken) or Dismiss, with an optional note. Block or suspend tools are out of scope here |

## Phase 1: API (about 1 day)

### 1.1 Category and helper
- `notifications/delivery.ts`: add `'staff'` to `NOTIFICATION_CATEGORIES`. `ANDROID_CHANNEL.staff = 'people'` (reuses an existing channel, so no new app build is needed). Put it in `PRIORITY` after `organisation`. Leave it out of `DIRECT` so it never uses the last daily slot.
- `notifications.service.ts`: `DEFAULT_PREFERENCES.staff = { inApp: true, push: true }`.
- `notifications.controller.ts` `preferences()`: return the `staff` row only to admins.
- New module `apps/api/src/modules/staff/` (`staff.module.ts`, `staff.service.ts`, `staff.controller.ts`), registered in `app.module.ts`, importing `NotificationsModule`.
  - `notifyStaff(item: { kind: StaffKind; itemId: string; title; body; screen }, tx?)` looks up every `ADMIN` and calls `notifications.create` with `category: 'staff'`, `group: 'staff:<kind>'` and `data: { screen, staffItem: '<kind>:<itemId>' }`. It returns the pending pushes, which the caller pushes after the commit, as elsewhere.
  - `clearStaffItem(kind, itemId, tx?)` marks every admin's unread notification with `data.staffItem = '<kind>:<id>'` as read. Call it from every decide, verify, reject and snooze path.
  - `StaffKind = 'coach' | 'review' | 'milestone' | 'assessment' | 'activity' | 'report'`.

### 1.2 Triggers (who tells staff)
| Event | File | Notification |
|---|---|---|
| Athlete accepts a coach | `coach.controller.ts` `respond()` (accept branch), plus the emailed-link accept path | "Coach to verify: X coaches Y" → `staff/reviews` |
| Coach records a result or promotion (`verification: 'pending'`) | `coach.controller.ts:~160` and the belt-promotion path | "Coach result to verify" → `staff/verification` |
| Athlete asks for a review | `moderation.controller.ts` `submitReview()` | "Review requested" → `staff/reviews` |
| Proof added to an open review | `addProof()` | "New proof on a review" (same group, so one push) |
| User report filed | `moderation.controller.ts` `report()` | "User reported: <category>" → `staff/reports` |
| Results flagged by validation | scheduler tick (below), not at write time | "N new flagged results" → `staff/verification` |

Flag summary: in `scheduler.service.ts` `runOnce`, count `assessment` and `activity` rows that are `flagged` with `createdAt` after the last summary (store the time in the existing scheduler state, or as the newest `staff` notification with `staffItem = 'flagged:summary'`). Notify only if the count is above 0.

### 1.3 Reject a coach check
- `POST attestations/:id/reject` (`@Roles('ADMIN')`), body `{ note?: string (max 500) }`. Only from `accepted`. Sets `status = 'rejected'`, `decisionNote` and `decidedAt`. Calls `clearStaffItem('coach', id)` and notifies the coach and the athlete (category `social`, screen `coaching`).
- `attest()` also calls `clearStaffItem` and notifies both: "X is now a verified coach".
- Check that the coaching screen and `invite()` treat `rejected` like `declined`, so a new invite is allowed.

### 1.4 Reports
- `GET staff/reports?status=open|all` (`ADMIN`) lists reports with reporter and reported cards (`cardsFor`) and the reported user's count of earlier reports.
- `POST staff/reports/:id/decision` with `{ status: 'resolved' | 'dismissed', note? }`. Sets `resolvedAt`, `resolvedById` and `resolutionNote`, then calls `clearStaffItem`. The reporter gets "Thanks, we looked into your report" (category `social`, no details).

### 1.5 Snooze
- `POST staff/snooze` with `{ kind, itemId, days: 1 | 3 | 7 }`. Upserts a `StaffSnooze` row and calls `clearStaffItem`.
- `DELETE staff/snooze/:kind/:itemId` brings an item back early.
- `GET staff/snoozed` lists active snoozes with enough to show a card.
- Every queue filters out items with an active snooze: `assessments.controller.ts` `verificationQueue`, `coach.controller.ts` `reviewQueue`, `moderation.controller.ts` `queue` and the new reports list. Use one helper, `snoozedIds(kind)`, that returns a `Set`.
- Scheduler tick: for each snooze with `until <= now` and `wokeAt IS NULL`, if the item is still undecided, call `notifyStaff` ("Snoozed item is back"). Then delete the row.

### 1.6 Users hear the outcome
Each decision notifies the athlete (category `milestone` for results, `social` for coach checks and reviews):
- `staff/reviews/:id/decision`: "Your review was approved / rejected", with the note.
- `admin/milestones/:id/verify` and `/reject`: "Your <label> was verified / not verified".
- `admin/assessments/:id/review` and `admin/activities/:id/review`: only for a reject, so accepts stay quiet.

### 1.7 Counts
`GET staff/counts` returns `{ reviews, coach, verification, reports, snoozed }`, leaving snoozed items out of the other numbers. It feeds the badges in Settings.

## Phase 2: Schema (one migration, `20261127xxxxxx_staff_inbox`)

```prisma
model StaffSnooze {
  kind        String
  itemId      String   @db.Uuid
  until       DateTime
  snoozedById String   @db.Uuid
  createdAt   DateTime @default(now())
  @@id([kind, itemId])
  @@index([until])
}
```
- `CoachAttestation`: add `decisionNote String?` and `decidedAt DateTime?`. `status` is a string already, so no enum change is needed for `rejected`.
- `Report`: add `resolvedById String? @db.Uuid` and `resolutionNote String?`.
- `Notification`: add an expression index on `(data->>'staffItem')` in raw SQL in the migration, so `clearStaffItem` stays fast.

## Phase 3: Mobile (about 1 day)

- `api/staff.ts`: add `useStaffCounts`, `useSnooze`, `useUnsnooze`, `useSnoozed`, `useStaffReports`, `useReportDecision`, `useRejectCoach`. Each mutation invalidates `staff-*` queries and `notifications`.
- New `components/staff/SnoozeButton.tsx`: a small secondary button that opens an action sheet (1 day / 3 days / 1 week).
- `staff/reviews.tsx`:
  - Coach card buttons become **Reject · Snooze · Verify**. Reject opens a confirmation with an optional note (`Alert.prompt` on iOS, a small modal on Android).
  - Review cards get **Reject · Snooze · Approve**.
  - Add a "Snoozed" section at the bottom with "Bring back".
- `staff/verification.tsx`: add Snooze to flagged results, flagged activities and milestone cards.
- New `staff/reports.tsx`: reporter → reported, category, details, earlier reports count, and **Dismiss · Snooze · Resolve**.
- `settings/index.tsx`: add a Reports entry (search index and list), and show counts from `useStaffCounts` as the badge or detail on Review queue, Result verification and Reports.
- `notifications.tsx`:
  - `ICON.staff = 'warning'`.
  - Staff rows whose `data.staffItem` is a `coach`, `review` or `report` item show inline **Snooze** and **Reject** (Dismiss for reports) under the text. Reject asks for confirmation first. Approve stays on the queue screen, where the proof is visible.
- `lib/notificationTarget.ts`: add `staff-reviews`, `staff-verification` and `staff-reports` screens.
- `settings/notifications.tsx`: add a "Staff" row (label "Staff tasks"), shown to admins only.
- All copy goes in `packages/engine/src/i18n/pt.ts` for pt-PT, including the API notification titles and bodies, which `trFor` translates for push.

## Phase 4: Tests

- `test/staff-inbox.e2e-spec.ts`:
  - Accepting a coach invite notifies only admins.
  - A report notifies admins.
  - Reject moves the attestation to `rejected`, tells the coach and athlete, and clears the admin notification for every admin.
  - A snooze hides the item from its queue and from counts, and the scheduler tick brings it back with a notification.
  - A non-admin gets 403 on every `staff/*` route.
  - Flag summary sends one notification for several flags.
- Extend `routes.e2e-spec.ts` / `authorization.e2e-spec.ts` with the new routes.
- `delivery.spec.ts`: `staff` is in the categories and leaves the last daily slot free.
- Update `coach.e2e-spec.ts` and `moderation.e2e-spec.ts` for the new decision notifications.

## Order and size

1. Phase 2 migration → 1.1 → 1.3 + 1.4, the launch-relevant part: reports reach staff and fake coaches can be rejected.
2. 1.2 triggers → 1.5 snooze → 1.6 → 1.7.
3. Phase 3 mobile, in the same order.
4. Phase 4 tests run alongside each step.

About 2–3 days in total. Steps 1 and the reports screen alone take about half a day and are worth shipping first, because the stores expect user reports to be acted on.

## Out of scope
- Suspending or banning a reported user, and hiding their content.
- An email digest to staff.
- Per-admin assignment ("claimed by").

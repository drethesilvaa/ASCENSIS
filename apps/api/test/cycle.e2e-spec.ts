import { localDateFor } from '@ascensis/engine';
import { CYCLE_CONSENT } from '../src/modules/cycle/consent.js';
import { createAthlete as createAnyAthlete, createTestApp, localDay, registerAthlete, resetData, type Athlete, type TestApp } from './helpers.js';

const CONSENT = { consent: true, consentVersion: CYCLE_CONSENT.current };

describe('cycle tracking', () => {
  let t: TestApp;
  // Test athletes onboard as male, and cycle tracking is not offered to a male profile.
  const createAthlete = async (app: TestApp, name: string) => {
    const a = await createAnyAthlete(app, name);
    await app.prisma.profile.update({ where: { userId: a.id }, data: { sex: 'female' } });
    return a;
  };
  const turnOn = (a: Athlete) => t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true, ...CONSENT }).expect(200);
  const put = (a: Athlete, date: string, body: Record<string, unknown>, expected = 200) => t.api().put('/api/v1/cycle/day').set(a.auth).send({ date, ...body }).expect(expected);
  const days = async (a: Athlete, from = localDay(60), to = localDay(0)) => (await t.api().post('/api/v1/cycle/days/search').set(a.auth).send({ from, to }).expect(200)).body.days as { date: string; flow: string | null; symptoms: string[] }[];

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  it('is off by default: settings answer, data routes are refused', async () => {
    const a = await createAthlete(t, 'Off');
    const s = (await t.api().get('/api/v1/cycle/settings').set(a.auth).expect(200)).body;
    expect(s).toMatchObject({ enabled: false, context: 'none', consent: { status: 'none', currentVersion: CYCLE_CONSENT.current } });
    const refused = await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(403);
    expect(refused.body.code).toBe('cycle_disabled');
    await t.api().post('/api/v1/cycle/days/search').set(a.auth).send({ from: localDay(5), to: localDay(0) }).expect(403);
    await put(a, localDay(0), { flow: 'light' }, 403);
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: localDay(0) }).expect(403);
    await t.api().post('/api/v1/cycle/gap-dismiss').set(a.auth).expect(403);
    await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'rest' }).expect(403);
    // The wipe is always allowed.
    await t.api().delete('/api/v1/cycle').set(a.auth).expect(200);
  });

  it('needs explicit consent with the current version to turn on', async () => {
    const a = await createAthlete(t, 'Consent');
    expect((await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true }).expect(400)).body.code).toBe('consent_required');
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true, consent: true, consentVersion: 'old' }).expect(400);
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true, consent: false }).expect(400);
    const on = (await turnOn(a)).body;
    expect(on).toMatchObject({ enabled: true, consentVersion: CYCLE_CONSENT.current, consent: { status: 'current' } });
    expect(on.consentAt).toBeTruthy();
  });

  it('cannot be turned on by a profile set to male, but can always be turned off or wiped', async () => {
    const a = await createAthlete(t, 'Male');
    await t.prisma.profile.update({ where: { userId: a.id }, data: { sex: 'male' } });
    const refused = await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true, ...CONSENT }).expect(403);
    expect(refused.body.code).toBe('cycle_not_offered');
    expect((await t.api().get('/api/v1/cycle/settings').set(a.auth).expect(200)).body.enabled).toBe(false);
    // Already on before the profile changed: turning off and deleting still work.
    await t.prisma.profile.update({ where: { userId: a.id }, data: { sex: 'unspecified' } });
    await turnOn(a);
    await t.prisma.profile.update({ where: { userId: a.id }, data: { sex: 'male' } });
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: false, keepData: true }).expect(200);
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true }).expect(403);
    await t.api().delete('/api/v1/cycle').set(a.auth).expect(200);
  });

  it('logs days, validates them strictly, and deletes a day emptied to nothing', async () => {
    const a = await createAthlete(t, 'Logger');
    await turnOn(a);
    const day = localDay(2);
    const saved = (await put(a, day, { flow: 'medium', symptoms: ['cramps', 'cramps', 'fatigue'], note: '  tired  ' })).body;
    expect(saved).toEqual({ date: day, day: { date: day, flow: 'medium', symptoms: ['cramps', 'fatigue'], note: 'tired', checkIn: null, mood: null, entries: [] } });
    // Symptoms with no flow are fine (a PMS day).
    await put(a, localDay(1), { symptoms: ['bloating'] });
    expect((await days(a)).map((d) => d.date)).toEqual([day, localDay(1)]);

    // Strict values and dates.
    await put(a, day, { flow: 'gushing' }, 400);
    await put(a, day, { symptoms: ['sadness'] }, 400);
    await put(a, day, { note: 'x'.repeat(281) }, 400);
    await put(a, day, { flow: 'light', extra: true }, 400);
    await put(a, '2026-13-01', { flow: 'light' }, 400);
    await put(a, '2026-02-30', { flow: 'light' }, 400);
    await put(a, 'yesterday', { flow: 'light' }, 400);
    expect((await put(a, localDay(-1), { flow: 'light' }, 400)).body.code).toBe('future_date');
    const old = `${Number(localDay(0).slice(0, 4)) - 3}-06-01`;
    expect((await put(a, old, { flow: 'light' }, 400)).body.code).toBe('too_old');
    // An old row can always be deleted, whatever its age.
    await t.prisma.cycleDay.create({ data: { userId: a.id, date: new Date(`${old}T00:00:00Z`), flow: 'light' } });
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: old }).expect(200);
    expect(await t.prisma.cycleDay.count({ where: { userId: a.id, date: new Date(`${old}T00:00:00Z`) } })).toBe(0);

    // Emptying a day removes the row: no empty shells.
    await put(a, localDay(1), { flow: 'none', symptoms: [], note: '' });
    expect(await t.prisma.cycleDay.count({ where: { userId: a.id } })).toBe(1);
    await t.api().post('/api/v1/cycle/days/search').set(a.auth).send({ from: localDay(0), to: localDay(5) }).expect(400);
  });

  it('keeps the date out of the URL, and still answers the old URL routes for old app builds', async () => {
    const a = await createAthlete(t, 'Body');
    await turnOn(a);
    const day = localDay(1);
    await t.api().put(`/api/v1/cycle/days/${day}`).set(a.auth).send({ flow: 'light' }).expect(200);
    expect((await days(a)).map((d) => d.date)).toEqual([day]);
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: day }).expect(200);
    expect(await days(a)).toEqual([]);
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: 'soon' }).expect(400);
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: day, extra: 1 }).expect(400);
    await t.api().put('/api/v1/cycle/day').set(a.auth).send({ flow: 'light' }).expect(400);
    await t.api().delete(`/api/v1/cycle/days/${day}`).set(a.auth).expect(200);
  });

  it('logs a whole period at once, keeping what the days already hold', async () => {
    const a = await createAthlete(t, 'Range');
    await turnOn(a);
    const period = (body: Record<string, unknown>, expected = 200) => t.api().put('/api/v1/cycle/period').set(a.auth).send(body).expect(expected);
    await put(a, localDay(18), { flow: 'heavy', symptoms: ['cramps'], note: 'rough' });
    const res = (await period({ start: localDay(20), end: localDay(16) })).body.days as { date: string; flow: string; symptoms: string[]; note: string | null }[];
    expect(res.map((d) => d.date)).toEqual([localDay(20), localDay(19), localDay(18), localDay(17), localDay(16)]);
    expect(res.map((d) => d.flow)).toEqual(['medium', 'medium', 'heavy', 'medium', 'medium']);
    expect(res[2]).toMatchObject({ symptoms: ['cramps'], note: 'rough' });
    // A start with no end logs that one day; the estimate and rest protection follow the data.
    await period({ start: localDay(1), flow: 'light' });
    expect((await days(a)).filter((d) => d.flow === 'light').map((d) => d.date)).toEqual([localDay(1)]);
    const summary = (await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body;
    expect(summary.currentPeriod).toMatchObject({ start: localDay(1) });
    await period({ start: localDay(5), end: localDay(8) }, 400);
    await period({ start: localDay(0), end: localDay(-1) }, 400);
    await period({ start: localDay(40), end: localDay(20) }, 400);
    await period({ start: localDay(5), end: '2026-02-30' }, 400);
    await period({ start: localDay(5), flow: 'none' }, 400);
    await period({ start: localDay(5), extra: 1 }, 400);
  });

  it('stores an optional mood, keeps it when a day is saved without one, and rejects unknown moods', async () => {
    const a = await createAthlete(t, 'Mood');
    await turnOn(a);
    const day = localDay(1);
    expect((await put(a, day, { mood: 'tired', symptoms: ['fatigue'] })).body.day).toMatchObject({ mood: 'tired', symptoms: ['fatigue'] });
    // An older app build saves the day without a mood: the mood stays.
    expect((await put(a, day, { symptoms: ['fatigue', 'cramps'] })).body.day).toMatchObject({ mood: 'tired', symptoms: ['fatigue', 'cramps'] });
    // A mood alone is a logged day, but not a symptom day: it offers no check-in.
    await put(a, localDay(0), { mood: 'happy' });
    expect((await days(a)).map((d) => d.date)).toEqual([day, localDay(0)]);
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: false });
    await put(a, localDay(0), { mood: 'sparkly' }, 400);
    // Clearing the mood on an otherwise empty day removes the row.
    await put(a, localDay(0), { mood: null });
    expect((await days(a)).map((d) => d.date)).toEqual([day]);
    const exported = (await t.api().get('/api/v1/me/export').set(a.auth)).body;
    expect(exported.cycle.days[0]).toMatchObject({ mood: 'tired' });
  });

  it('keeps timed entries inside a day: validated, symptoms make a symptom day, gone with the day or the wipe', async () => {
    const a = await createAthlete(t, 'Agenda');
    const b = await createAthlete(t, 'Agenda2');
    await turnOn(a);
    await turnOn(b);
    const entry = (who: Athlete, body: Record<string, unknown>, expected = 200) => t.api().put('/api/v1/cycle/entry').set(who.auth).send(body).expect(expected);
    const today = localDay(0);

    // A mood-only entry is a logged day but not a symptom day.
    const first = (await entry(a, { date: today, time: '00:01', mood: 'tired' })).body.day;
    expect(first).toMatchObject({ date: today, flow: null, symptoms: [], entries: [{ time: '00:01', mood: 'tired', symptoms: [], note: null }] });
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: false });

    // Symptoms in an entry make today a symptom day, so the check-in is offered and can be answered with no day row.
    await entry(a, { date: today, time: '00:02', symptoms: ['cramps', 'cramps'], note: ' after lunch ' });
    const day = (await days(a)).find((d) => d.date === today) as unknown as { entries: { id: string; time: string; symptoms: string[]; note: string | null }[] };
    expect(day.entries.map((e) => e.time)).toEqual(['00:01', '00:02']);
    expect(day.entries[1]).toMatchObject({ symptoms: ['cramps'], note: 'after lunch' });
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: true, choice: null });
    expect((await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'rest' }).expect(200)).body.checkIn).toEqual({ ask: true, choice: 'rest' });
    // Saving the Day tab with nothing on it must not throw away the answer (the day has entries).
    await t.api().put('/api/v1/cycle/day').set(a.auth).send({ date: today }).expect(200);
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: true, choice: 'rest' });

    // Edit and delete one entry.
    const id = day.entries[1]!.id;
    await entry(a, { id, date: today, time: '00:03', symptoms: ['headache'] });
    expect(((await days(a)).find((d) => d.date === today) as unknown as { entries: { time: string; symptoms: string[] }[] }).entries[1]).toMatchObject({ time: '00:03', symptoms: ['headache'] });
    await t.api().post('/api/v1/cycle/entry/delete').set(a.auth).send({ id }).expect(200);
    expect(((await days(a)).find((d) => d.date === today) as unknown as { entries: unknown[] }).entries).toHaveLength(1);

    // Strict values; an empty entry; a future day; someone else's entry.
    await entry(a, { date: today, time: '8:30', mood: 'happy' }, 400);
    await entry(a, { date: today, time: '24:00', mood: 'happy' }, 400);
    await entry(a, { date: today, time: '09:00', mood: 'sparkly' }, 400);
    await entry(a, { date: today, time: '09:00', symptoms: ['sadness'] }, 400);
    await entry(a, { date: today, time: '09:00', extra: 1 }, 400);
    expect((await entry(a, { date: today, time: '09:00' }, 400)).body.code).toBe('entry_empty');
    // A time later today has not happened yet.
    expect((await entry(a, { date: today, time: '23:59', mood: 'calm' }, 400)).body.code).toBe('future_time');
    expect((await entry(a, { date: localDay(-1), time: '09:00', mood: 'calm' }, 400)).body.code).toBe('future_date');
    await entry(b, { id: day.entries[0]!.id, date: today, time: '00:04', mood: 'calm' }, 404);
    await t.api().post('/api/v1/cycle/entry/delete').set(b.auth).send({ id: day.entries[0]!.id }).expect(404);

    // Clearing the day removes its entries; the export lists entries; the wipe removes everything.
    await entry(a, { date: localDay(3), time: '07:00', mood: 'happy' });
    expect((await t.api().get('/api/v1/me/export').set(a.auth).expect(200)).body.cycle.entries).toHaveLength(2);
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: today }).expect(200);
    expect(await t.prisma.cycleEntry.count({ where: { userId: a.id } })).toBe(1);
    await t.api().delete('/api/v1/cycle').set(a.auth).expect(200);
    expect(await t.prisma.cycleEntry.count({ where: { userId: a.id } })).toBe(0);
  });

  it('counts a flow logged on a timed entry as the day\'s flow (the heaviest wins)', async () => {
    const a = await createAthlete(t, 'AgendaFlow');
    await turnOn(a);
    const day = localDay(2);
    const entry = (body: Record<string, unknown>, expected = 200) => t.api().put('/api/v1/cycle/entry').set(a.auth).send({ date: day, ...body }).expect(expected);
    const periods = async () => (await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.periodsLogged as number;
    expect(await periods()).toBe(0);
    // Spotting alone starts no period; a heavier entry on the same day does, and the entry keeps its own flow.
    await entry({ time: '07:00', flow: 'spotting' });
    const heavy = (await entry({ time: '19:30', flow: 'heavy' })).body.day;
    expect(heavy.entries.map((e: { flow: string }) => e.flow)).toEqual(['spotting', 'heavy']);
    expect(await periods()).toBe(1);
    await entry({ time: '08:00', flow: 'dripping' }, 400);
  });

  it('keeps every athlete to their own data', async () => {
    const a = await createAthlete(t, 'Owner');
    const b = await createAthlete(t, 'Other');
    await turnOn(a);
    await turnOn(b);
    await put(a, localDay(3), { flow: 'heavy', note: 'private' });
    expect(await days(b)).toEqual([]);
    // B deleting the same date touches only B's (non-existent) row.
    await t.api().post('/api/v1/cycle/day/delete').set(b.auth).send({ date: localDay(3) }).expect(200);
    expect(await days(a)).toHaveLength(1);
    expect((await t.api().get('/api/v1/cycle/summary').set(b.auth).expect(200)).body.currentPeriod).toBeNull();
  });

  it('turns off keeping the history (no use, consent kept) or deleting everything', async () => {
    const a = await createAthlete(t, 'Withdraw');
    await turnOn(a);
    await put(a, localDay(1), { flow: 'light' });
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: false }).expect(400);

    const kept = (await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: false, keepData: true }).expect(200)).body;
    expect(kept).toMatchObject({ enabled: false, consent: { status: 'current' } });
    expect(await t.prisma.cycleDay.count({ where: { userId: a.id } })).toBe(1);
    await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(403);
    // Back on: the kept consent still holds, and the history is there.
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: true }).expect(200);
    expect(await days(a)).toHaveLength(1);

    const wiped = (await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: false, keepData: false }).expect(200)).body;
    expect(wiped).toMatchObject({ enabled: false, consentAt: null, consentVersion: null, consent: { status: 'none' } });
    expect(await t.prisma.cycleDay.count({ where: { userId: a.id } })).toBe(0);
  });

  it('wipes everything on DELETE /cycle, and the export includes the data', async () => {
    const a = await createAthlete(t, 'Export');
    await turnOn(a);
    await put(a, localDay(4), { flow: 'medium', symptoms: ['headache'], note: 'n' });
    const exported = (await t.api().get('/api/v1/me/export').set(a.auth).expect(200)).body;
    expect(exported.cycle.settings).toMatchObject({ enabled: true, consentVersion: CYCLE_CONSENT.current });
    expect(exported.cycle.days).toEqual([expect.objectContaining({ date: localDay(4), flow: 'medium', symptoms: ['headache'], note: 'n' })]);

    await t.api().delete('/api/v1/cycle').set(a.auth).expect(200);
    expect(await t.prisma.cycleDay.count({ where: { userId: a.id } })).toBe(0);
    expect(await t.prisma.cycleSettings.findUnique({ where: { userId: a.id } })).toBeNull();
  });

  it('asks for consent again when the version is outdated, keeping the data', async () => {
    const a = await createAthlete(t, 'Outdated');
    await turnOn(a);
    await put(a, localDay(1), { flow: 'light' });
    await t.prisma.cycleSettings.update({ where: { userId: a.id }, data: { consentVersion: '2020-01-v0' } });
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(403)).body.code).toBe('consent_outdated');
    expect((await t.api().get('/api/v1/cycle/settings').set(a.auth).expect(200)).body.consent.status).toBe('outdated');
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send(CONSENT).expect(200);
    expect(await days(a)).toHaveLength(1);
  });

  it('stores calendar days: the athlete\'s local day decides "today", and changing timezone moves nothing', async () => {
    const a = await createAthlete(t, 'Traveller');
    await turnOn(a);
    const utcMinutes = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
    const offsetFor = (localMinutes: number) => {
      let o = localMinutes - utcMinutes;
      while (o > 14 * 60) o -= 1440;
      while (o < -12 * 60) o += 1440;
      return o;
    };
    for (const local of [23 * 60 + 30, 30]) {
      const offset = offsetFor(local);
      await t.prisma.profile.update({ where: { userId: a.id }, data: { utcOffsetMinutes: offset } });
      const today = localDateFor(new Date(), offset);
      // Allow a minute either side of the boundary while the test runs.
      await put(a, today, { symptoms: ['fatigue'] });
      const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      await put(a, tomorrow, { symptoms: ['fatigue'] }, 400);
      expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.today).toBe(today);
    }
    const before = (await days(a, localDay(5), localDay(-2))).map((d) => d.date);
    await t.prisma.profile.update({ where: { userId: a.id }, data: { timezone: 'Europe/Lisbon', utcOffsetMinutes: 0 } });
    await t.prisma.profile.update({ where: { userId: a.id }, data: { timezone: 'Asia/Tokyo', utcOffsetMinutes: 540 } });
    expect((await days(a, localDay(5), localDay(-2))).map((d) => d.date)).toEqual(before);
  });

  it('derives periods and the estimate from the days, and recomputes after edits and deletes', async () => {
    const a = await createAthlete(t, 'Estimate');
    await turnOn(a);
    for (const start of [90, 62, 34, 6]) for (let i = 0; i < 4; i++) await t.prisma.cycleDay.create({ data: { userId: a.id, date: new Date(`${localDay(start - i)}T00:00:00Z`), flow: 'medium' } });
    const summary = async () => (await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body;
    let s = await summary();
    expect(s.cycleLengths).toEqual([28, 28, 28]);
    expect(s.estimate).toMatchObject({ confidence: 'preliminary', basedOn: 3, date: localDay(6 - 28) });
    expect(s.gapNote).toBeNull(); // behind a flag that defaults off

    // Delete the last period's first day: the start moves one day later.
    await t.api().post('/api/v1/cycle/day/delete').set(a.auth).send({ date: localDay(6) }).expect(200);
    s = await summary();
    expect(s.cycleLengths).toEqual([28, 28, 29]);

    // A context other than none turns the estimate off.
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ context: 'hormonal_contraception' }).expect(200);
    expect((await summary()).estimate).toBeNull();
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ context: 'irregular' }).expect(400);
  });

  it('offers one gentle quest only after "Gentle movement" on a symptom day, privately', async () => {
    const a = await createAthlete(t, 'Gentle');
    await turnOn(a);
    expect((await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'gentle' }).expect(409)).body.code).toBe('not_a_symptom_day');
    await put(a, localDay(0), { symptoms: ['cramps'] });
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: true, choice: null });

    await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'rest' }).expect(200);
    const gentleKeys = async () => ((await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body.gentle as { key: string; reward: { xp: number } }[]).filter((q) => q.key.startsWith('gentle_'));
    expect(await gentleKeys()).toEqual([]);

    const after = (await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'gentle' }).expect(200)).body;
    expect(after.checkIn).toEqual({ ask: true, choice: 'gentle' });
    const gentle = await gentleKeys();
    expect(gentle).toHaveLength(1);
    expect(gentle[0]!.reward.xp).toBe(0);
    // Not part of the daily set.
    const board = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body as { daily: { key: string }[] };
    expect(board.daily.some((q) => q.key.startsWith('gentle_'))).toBe(false);

    // Changing the answer to rest takes the unfinished gentle quest away.
    await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'rest' }).expect(200);
    expect(await gentleKeys()).toEqual([]);

    // "No suggestions" hides the card.
    await t.api().put('/api/v1/cycle/check-in').set(a.auth).send({ choice: 'none' }).expect(200);
    expect((await t.api().get('/api/v1/cycle/summary').set(a.auth).expect(200)).body.checkIn).toEqual({ ask: false });

    // Turned off with data kept: protection and gentle quests stop (no new gentle quest tomorrow is
    // not testable here; the progression run reads nothing while off).
    await t.api().put('/api/v1/cycle/settings').set(a.auth).send({ enabled: false, keepData: true }).expect(200);
  });

  it('labels its recalculations neutrally and never leaks to a friend', async () => {
    const a = await createAthlete(t, 'Private');
    const friend = await registerAthlete(t, 'Friend');
    await turnOn(a);
    await put(a, localDay(0), { flow: 'heavy', symptoms: ['cramps'], note: 'secret note' });
    const runs = await t.prisma.calculationRun.findMany({ where: { userId: a.id }, select: { trigger: true } });
    expect(runs.every((r) => !r.trigger.includes('cycle'))).toBe(true);
    // Nothing about the cycle appears on the public player card or profile.
    const card = await t.api().get(`/api/v1/players/${a.id}`).set(friend.auth);
    expect(JSON.stringify(card.body)).not.toMatch(/cycle|cramps|secret note|heavy/);
  });
});

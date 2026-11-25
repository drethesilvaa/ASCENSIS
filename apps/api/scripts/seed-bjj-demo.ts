/**
 * Fill a store-review demo account with eight weeks of Brazilian Jiu-Jitsu:
 * classes with rolls (partners, subs, taps), open mats, no-gi, a competition
 * with a medal, and one quick log with no rolls so "Add your rolls?" shows.
 * Goes through the public API, so every session is validated like a real one.
 *
 *   API_URL=https://… DEMO_EMAIL=… DEMO_PASSWORD=… pnpm --filter @ascensis/api exec tsx scripts/seed-bjj-demo.ts
 *
 * Refuses to run twice: it stops when the account already has 5+ BJJ sessions.
 * Partners are made-up names, never real accounts.
 */

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '') + '/api/v1';
const EMAIL = process.env.DEMO_EMAIL;
const PASSWORD = process.env.DEMO_PASSWORD;
if (!EMAIL || !PASSWORD) throw new Error('Set DEMO_EMAIL and DEMO_PASSWORD.');

let token = '';
async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type Roll = { partnerName?: string; partnerBelt?: string; subs?: string[]; taps?: string[]; points?: boolean };
const P = {
  rui: { partnerName: 'Rui', partnerBelt: 'purple' },
  ines: { partnerName: 'Inês', partnerBelt: 'blue' },
  tiago: { partnerName: 'Tiago', partnerBelt: 'white' },
  coach: { partnerName: 'Coach Marco', partnerBelt: 'black' },
  joao: { partnerName: 'João', partnerBelt: 'brown' },
  sofia: { partnerName: 'Sofia', partnerBelt: 'blue' },
} satisfies Record<string, Roll>;
const r = (p: Roll, subs: string[] = [], taps: string[] = [], points = false): Roll => ({ ...p, subs, taps, ...(points ? { points } : {}) });

interface Session { daysAgo: number; hour: number; minutes: number; rpe: number; bjj: Record<string, unknown>; notes?: string }

/** Oldest first. Tue/Thu evening classes, Saturday open mats, a competition three weeks ago. */
const SESSIONS: Session[] = [
  { daysAgo: 54, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'gi', kind: 'class', technique: 'Closed guard armbar', rolls: [r(P.rui, [], ['kimura']), r(P.tiago, ['armbar']), r(P.ines, [], [], true), r(P.coach, [], ['bow_and_arrow'])] } },
  { daysAgo: 51, hour: 19, minutes: 90, rpe: 6, bjj: { gi: 'gi', kind: 'class', technique: 'Scissor sweep', rolls: [r(P.sofia, ['triangle']), r(P.joao, [], ['cross_collar']), r(P.tiago, ['armbar', 'americana'])] } },
  { daysAgo: 47, hour: 11, minutes: 75, rpe: 8, bjj: { gi: 'nogi', kind: 'open_mat', rolls: [r(P.rui, ['guillotine']), r(P.joao, [], ['heel_hook']), r(P.ines, ['rear_naked_choke']), r(P.rui, [], ['darce']), r(P.tiago, ['arm_triangle'])] } },
  { daysAgo: 44, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'gi', kind: 'class', technique: 'Knee cut pass', rolls: [r(P.ines, ['armbar']), r(P.coach, [], ['armbar']), r(P.sofia, [], [], true), r(P.tiago, ['kimura'])] } },
  { daysAgo: 40, hour: 19, minutes: 60, rpe: 5, bjj: { gi: 'gi', kind: 'drilling', technique: 'Back takes from turtle', rolls: [r(P.rui, ['rear_naked_choke'])] } },
  { daysAgo: 37, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'nogi', kind: 'class', technique: 'Front headlock series', rolls: [r(P.joao, [], ['anaconda']), r(P.sofia, ['guillotine']), r(P.tiago, ['darce', 'rear_naked_choke']), r(P.ines, [], [], true)] } },
  { daysAgo: 33, hour: 11, minutes: 90, rpe: 8, bjj: { gi: 'gi', kind: 'open_mat', rolls: [r(P.coach, [], ['loop_choke']), r(P.rui, ['triangle']), r(P.ines, ['armbar']), r(P.joao, [], ['ezekiel']), r(P.sofia, ['omoplata'])] } },
  { daysAgo: 30, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'gi', kind: 'class', technique: 'Competition prep: guard pulls', rolls: [r(P.rui, [], [], true), r(P.joao, [], ['armbar']), r(P.tiago, ['triangle']), r(P.ines, ['bow_and_arrow'])] } },
  {
    daysAgo: 23, hour: 10, minutes: 180, rpe: 9,
    bjj: { gi: 'gi', kind: 'competition', competition: { event: 'Porto Winter Open', division: 'Adult blue · Middle', medal: 'gold', matches: [{ result: 'win', method: 'submission', technique: 'armbar' }, { result: 'win', method: 'points' }, { result: 'win', method: 'advantage' }] } },
    notes: 'First gold. Pulled guard every match and it worked.',
  },
  { daysAgo: 19, hour: 19, minutes: 90, rpe: 6, bjj: { gi: 'gi', kind: 'class', technique: 'Spider guard sweeps', rolls: [r(P.sofia, ['triangle']), r(P.rui, [], ['kimura']), r(P.tiago, ['armbar', 'kimura'])] } },
  { daysAgo: 16, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'nogi', kind: 'class', technique: 'Leg entanglements', rolls: [r(P.joao, [], ['heel_hook']), r(P.ines, ['straight_ankle_lock']), r(P.rui, ['guillotine']), r(P.tiago, ['rear_naked_choke'])] } },
  { daysAgo: 12, hour: 11, minutes: 90, rpe: 8, bjj: { gi: 'gi', kind: 'open_mat', rolls: [r(P.coach, [], ['armbar']), r(P.ines, ['triangle', 'armbar']), r(P.joao, [], [], true), r(P.sofia, ['rear_naked_choke']), r(P.rui, [], ['cross_collar'])] } },
  { daysAgo: 9, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'gi', kind: 'class', technique: 'Triangle from closed guard', rolls: [r(P.tiago, ['triangle']), r(P.sofia, ['triangle']), r(P.rui, [], [], true), r(P.joao, [], ['loop_choke'])] } },
  // A quick log with no rolls: shows "Add your rolls?".
  { daysAgo: 6, hour: 19, minutes: 75, rpe: 6, bjj: { gi: 'gi', kind: 'class', rolls: [] } },
  { daysAgo: 4, hour: 19, minutes: 90, rpe: 7, bjj: { gi: 'nogi', kind: 'class', technique: 'Body lock passing', rolls: [r(P.ines, ['arm_triangle']), r(P.rui, ['rear_naked_choke']), r(P.joao, [], ['kneebar']), r(P.tiago, ['guillotine'])] } },
  { daysAgo: 1, hour: 19, minutes: 90, rpe: 8, bjj: { gi: 'gi', kind: 'class', technique: 'Collar drag to back take', rolls: [r(P.rui, ['rear_naked_choke']), r(P.coach, [], ['bow_and_arrow']), r(P.sofia, ['armbar']), r(P.tiago, ['triangle', 'rear_naked_choke']), r(P.ines, [], [], true)] }, notes: 'Finally hit the collar drag live.' },
];

function startedAt(daysAgo: number, hour: number, offsetMinutes: number): string {
  // The athlete's local wall-clock hour, `daysAgo` local days back.
  const localNow = new Date(Date.now() + offsetMinutes * 60_000);
  const local = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate() - daysAgo, hour, 0, 0);
  return new Date(local - offsetMinutes * 60_000).toISOString();
}

async function main() {
  const login = await call<{ accessToken: string; user: { id: string } }>('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  token = login.accessToken;
  const me = await call<{ profile?: { utcOffsetMinutes?: number } } & Record<string, unknown>>('GET', '/me');
  const offset = (me.profile?.utcOffsetMinutes as number | undefined) ?? 0;

  const existing = await call<{ items: unknown[] }>('GET', '/activities?typeKey=bjj&limit=100');
  if (existing.items.length >= 5) {
    console.log(`Already has ${existing.items.length} BJJ sessions. Nothing done.`);
    return;
  }

  // A blue belt with two stripes, unless one is recorded already.
  const belts = await call<{ items: { disciplineKey: string; current: unknown }[] }>('GET', '/belts');
  if (!belts.items.find((b) => b.disciplineKey === 'bjj')?.current) {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    await call('POST', '/milestones', { kind: 'belt', disciplineKey: 'bjj', key: 'white', stripes: 0, achievedAt: day(900) });
    await call('POST', '/milestones', { kind: 'belt', disciplineKey: 'bjj', key: 'blue', stripes: 0, achievedAt: day(330) });
    await call('POST', '/milestones', { kind: 'belt', disciplineKey: 'bjj', key: 'blue', stripes: 1, achievedAt: day(180) });
    await call('POST', '/milestones', { kind: 'belt', disciplineKey: 'bjj', key: 'blue', stripes: 2, achievedAt: day(60) });
    console.log('Recorded white → blue belt, 2 stripes.');
  }

  // Keep clear of anything already logged: no session within two hours of another workout.
  const recent = await call<{ items: { startedAt: string; durationSec: number; category: string }[] }>('GET', `/activities?from=${new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10)}&limit=100`);
  const busy = recent.items.filter((a) => a.category !== 'lifestyle').map((a) => new Date(a.startedAt).getTime());
  let n = 0;
  let skipped = 0;
  for (const s of SESSIONS) {
    const rolls = (s.bjj.rolls as Roll[] | undefined) ?? [];
    const at = startedAt(s.daysAgo, s.hour, offset);
    if (busy.some((t) => Math.abs(t - new Date(at).getTime()) < 2 * 3600_000)) { skipped++; continue; }
    await call('POST', '/activities', {
      typeKey: 'bjj',
      startedAt: at,
      durationSec: s.minutes * 60,
      utcOffsetMinutes: offset,
      metrics: { rpe: s.rpe, ...(rolls.length ? { rounds: rolls.length } : {}), bjj: s.bjj },
      notes: s.notes ?? null,
      force: true,
    });
    n++;
  }
  console.log(`Logged ${n} BJJ sessions${skipped ? `, skipped ${skipped} that would overlap existing workouts` : ''}.`);
  const s = await call<{ sessions: number; matHours: number; rolls: number; subs: number; taps: number; subOfTheMonth: { name: string } | null; waitingForRolls: unknown[] }>('GET', '/bjj/summary');
  console.log(`Your game: ${s.sessions} sessions, ${s.matHours} h, ${s.rolls} rolls, ${s.subs} subs, ${s.taps} taps, sub of the month ${s.subOfTheMonth?.name ?? '–'}, ${s.waitingForRolls.length} waiting for rolls.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

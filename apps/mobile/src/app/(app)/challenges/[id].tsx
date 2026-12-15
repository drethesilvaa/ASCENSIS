import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { useApiMutation, useChallenge } from '@/api/hooks';
import type { ChallengeDetail as Detail } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { ChallengeRecap } from '@/components/game/ChallengeRecap';
import { MetricGrid, sessionKicker, SessionCard, SessionPage, SessionSection, type HeaderPill, type MetricItem } from '@/components/session/SessionKit';
import { Async, Button, Icon, Notice, Row, T, Text } from '@/components/ui';
import { challengeLook, type ChallengeLook } from '@/lib/challengeKinds';
import { amount, challengePace, challengeState, daysBetween, localToday, objectiveUnit, scopeInfo, timingLabel, type ChallengeState } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const MEDALS = [colors.gold, '#C0C6CF', '#C58B5A'];
const round1 = (n: number) => Math.round(n * 10) / 10;
/** Standings shown before "and N more"; your own row is always added. */
const TOP = 10;

/** Where an even pace would be by the start of today, 0–1. Null outside the window. */
function paceShare(startsOn: string, endsOn: string, today = localToday()): number | null {
  if (today < startsOn || today > endsOn) return null;
  const total = daysBetween(startsOn, endsOn) + 1;
  return daysBetween(startsOn, today) / total;
}

type Status = { state: ChallengeState; inIt: boolean; done: boolean; invited: boolean };

function pillFor(d: Detail, v: Status, behind: boolean | null): HeaderPill {
  const c = d.challenge;
  if (v.state === 'ended') return v.done ? { label: tr('COMPLETE'), tone: colors.gold } : { label: tr('ENDED'), tone: colors.textMuted };
  if (v.done) return { label: tr('COMPLETE'), tone: colors.gold };
  if (v.invited) return { label: tr('INVITED'), tone: colors.lume };
  if (!v.inIt) return { label: tr('OPEN'), tone: colors.lume };
  if (v.state === 'upcoming') return { label: trMaybe(timingLabel(v.state, c.startsOn, c.endsOn)).toUpperCase(), tone: colors.lume };
  if (behind === true) return { label: tr('BEHIND PACE'), tone: colors.warning };
  if (behind === false) return { label: tr('ON TRACK'), tone: colors.success };
  return { label: trMaybe(timingLabel(v.state, c.startsOn, c.endsOn)).toUpperCase(), tone: colors.lume };
}

/**
 * One challenge, in the session screens' look. Challenges differ by goal (distance, sessions,
 * minutes, days trained, rest days, sleep, water, meals), by who is in it (just you, friends, a
 * guild, an organisation, everyone) and by state, so the art, the ring, the buttons and the
 * standings all follow the challenge in hand (see lib/challengeKinds).
 */
export default function ChallengeDetail() {
  // `share=1`: opened from a Share button (the log result, the challenge popup): the share sheet opens on its own.
  const { id, share } = useLocalSearchParams<{ id: string; share?: string }>();
  const challenge = useChallenge(id);
  const join = useApiMutation<void>(() => ({ path: `/challenges/${id}/join`, method: 'POST' }));
  const leave = useApiMutation<void>(() => ({ path: `/challenges/${id}/leave`, method: 'POST' }));
  const d = challenge.data;

  const confirmLeave = (invited: boolean) =>
    dialog.alert(
      tr(invited ? 'Decline this invitation?' : 'Leave this challenge?'),
      tr(invited ? 'You can only join again if you are invited again.' : 'You drop out of the standings. Your activities stay logged.'),
      [{ text: tr('Cancel'), style: 'cancel' }, { text: tr(invited ? 'Decline' : 'Leave'), style: 'destructive', onPress: () => leave.mutate(undefined, { onSuccess: () => router.back() }) }],
    );

  let header: Parameters<typeof SessionPage>[0]['header'] = { typeKey: 'other_sport', leading: 'back', title: tr('Challenge'), kicker: tr('CHALLENGE') };
  let footer: ReactNode = null;
  let look: ChallengeLook | null = null;
  let view: Status | null = null;

  if (d) {
    const c = d.challenge;
    look = challengeLook(c.objective, c.target);
    const state = d.state ?? challengeState(c.startsOn, c.endsOn);
    view = { state, inIt: !!d.myStatus && d.myStatus !== 'invited', done: d.myStatus === 'completed', invited: d.myStatus === 'invited' };
    const pace = view.inIt && state === 'running' ? challengePace(c, d.myProgress) : null;
    header = {
      typeKey: look.typeKey ?? 'other_sport',
      art: look.art,
      leading: 'back',
      title: trMaybe(c.title),
      kicker: sessionKicker([trMaybe(scopeInfo(c.scope).title), state === 'ended' ? tr('Ended {date}', { date: formatDate(c.endsOn, false) }) : `${formatDate(c.startsOn, false)} – ${formatDate(c.endsOn, false)}`]),
      pill: pillFor(d, view, pace ? !pace.onTrack : null),
    };

    const ended = state === 'ended';
    if (!ended && view.invited) {
      footer = (
        <Row>
          <Button label={tr('Decline')} variant="ghost" loading={leave.isPending} onPress={() => confirmLeave(true)} style={{ flex: 1 }} />
          <Button label={tr('Accept invitation')} icon="check" loading={join.isPending} onPress={() => join.mutate()} style={{ flex: 1.4 }} />
        </Row>
      );
    } else if (!ended && !view.inIt) {
      footer = <Button label={tr('Join challenge')} icon="plus" loading={join.isPending} onPress={() => join.mutate()} />;
    } else if (state === 'running' && view.inIt && !view.done && look.actions) {
      const { primary, secondary } = look.actions;
      footer = (
        <Row>
          <Button label={primary.label} icon={primary.icon} onPress={() => router.push(primary.href as never)} style={{ flex: 1.2 }} />
          {secondary ? <Button label={secondary.label} icon="edit" variant="secondary" onPress={() => router.push(secondary.href as never)} style={{ flex: 1 }} /> : null}
        </Row>
      );
    }
  }
  const failure = join.error ?? leave.error;

  return (
    <SessionPage
      header={header}
      refreshing={challenge.isRefetching}
      onRefresh={() => void challenge.refetch()}
      footer={footer ? <View>{failure ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(failure)}</Notice></View> : null}{footer}</View> : undefined}>
      {!footer && failure ? <Notice tone="danger">{errorMessage(failure)}</Notice> : null}
      <Async query={challenge}>
        {(data) => (look && view ? <Body d={data} look={look} v={view} leaving={leave.isPending} onLeave={() => confirmLeave(false)} openShare={share === '1'} /> : null)}
      </Async>
    </SessionPage>
  );
}

function Body({ d, look, v, leaving, onLeave, openShare }: { d: Detail; look: ChallengeLook; v: Status; leaving: boolean; onLeave: () => void; openShare: boolean }) {
  const c = d.challenge;
  const unit = objectiveUnit(c.objective);
  const ended = v.state === 'ended';
  const pace = v.inIt && v.state === 'running' ? challengePace(c, d.myProgress) : null;
  const tick = v.inIt && v.state === 'running' && !v.done ? paceShare(c.startsOn, c.endsOn) : null;
  const me = d.standings.find((s) => s.isMe);
  const others = d.standings.filter((s) => !s.isMe).length;
  const invited = d.invited ?? [];
  const remaining = Math.max(0, c.target - d.myProgress);
  const daysLeft = v.state === 'running' ? daysBetween(localToday(), c.endsOn) + 1 : null;

  // The ring: your progress, or the goal itself before you are in it.
  let ringSub: string;
  let subTone: string = colors.textMuted;
  if (!v.inIt) ringSub = trMaybe(timingLabel(v.state, c.startsOn, c.endsOn));
  else if (v.done) { ringSub = c.rewardXp > 0 ? tr('Complete · +{xp} XP', { xp: c.rewardXp }) : tr('Complete'); subTone = colors.gold; }
  else if (v.state === 'upcoming') ringSub = trMaybe(timingLabel(v.state, c.startsOn, c.endsOn));
  else if (ended) ringSub = tr('Not finished this time');
  else if (pace) { ringSub = me && others > 0 ? tr('{status} · {pos} of {count}', { status: trMaybe(pace.status), pos: me.position, count: d.standings.length }) : trMaybe(pace.status); subTone = pace.onTrack ? colors.success : colors.warning; }
  else ringSub = trMaybe(timingLabel(v.state, c.startsOn, c.endsOn));

  const facts: MetricItem[] = [];
  if (v.inIt && !v.done && !ended) facts.push({ key: 'togo', label: tr('TO GO'), ...valueUnit(remaining, unit) });
  if (!v.inIt) facts.push({ key: 'goal', label: tr('GOAL'), ...valueUnit(c.target, unit) });
  if (look.perDay && pace && daysLeft && daysLeft > 1) facts.push({ key: 'perday', label: tr('A DAY'), ...valueUnit(remaining / daysLeft, unit, '~') });
  if (daysLeft !== null) facts.push({ key: 'left', label: tr('DAYS LEFT'), value: String(daysLeft) });
  if (v.state === 'upcoming') facts.push({ key: 'starts', label: tr('STARTS'), value: formatDate(c.startsOn, false) });
  if (c.rewardXp > 0) facts.push({ key: 'reward', label: v.done ? tr('EARNED') : tr('REWARD'), value: String(c.rewardXp), unit: 'XP', tone: colors.gold });
  if (d.standings.length > 1 || c.scope !== 'individual') facts.push({ key: 'people', label: tr('IN IT'), value: String(d.standings.length) });
  if (facts.length % 2 === 1 && ended && me) facts.push({ key: 'place', label: tr('YOU FINISHED'), value: `${me.position}`, unit: tr('of {count}', { count: d.standings.length }) });

  // Long community boards: the top ten and your own row.
  const shown = d.standings.slice(0, TOP);
  if (me && me.position > TOP) shown.push(me);
  const finishers = d.standings.filter((s) => s.completed).length;

  return (
    <View style={{ gap: 12 }}>
      <ProgressRing look={look} progress={v.inIt ? d.myProgress : 0} target={c.target} unit={unit} tick={tick} done={v.done} dim={!v.inIt} sub={ringSub} subTone={subTone} />
      {tick !== null && pace ? (
        <Row gap={6} style={{ justifyContent: 'center', marginTop: -4 }}>
          <View style={styles.tickKey} />
          <T variant="tiny" color={colors.textFaint}>{tr('an even pace would be at {amount} by now', { amount: amount(look.segmented ? Math.round(c.target * tick) : round1(c.target * tick), unit) })}</T>
        </Row>
      ) : null}

      {c.prize ? (
        <SessionCard>
          <Row gap={space.md}>
            <Icon name="trophy" size={20} color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="label" color={colors.textFaint}>{tr('PRIZE')}</T>
              <T variant="body" style={{ marginTop: 2 }}>{c.prize}</T>
            </View>
          </Row>
        </SessionCard>
      ) : null}

      {facts.length ? <MetricGrid items={facts} /> : null}
      {c.description ? <T variant="small" style={{ paddingHorizontal: space.sm }}>{trMaybe(c.description)}</T> : null}
      {/* Done: the medal's card, to keep or share, as a logged session has its recap. */}
      {v.done ? (
        <SessionSection label={tr('Your medal')}>
          <ChallengeRecap detail={d} open={openShare} />
        </SessionSection>
      ) : null}
      {v.inIt && v.state === 'upcoming' ? <Notice>{tr('Starts {date}. Activities count from that day.', { date: formatDate(c.startsOn) })}</Notice> : null}

      {ended && d.standings.length > 1 ? <Podium d={d} unit={unit} finishers={finishers} /> : null}

      {/* A one-person list says nothing; it shows once someone else is in it. */}
      {d.standings.length > 1 || (d.standings.length === 0 && c.scope !== 'individual') ? (
        <SessionSection label={ended ? tr('Final standings') : tr('Standings')} right={d.standings.length > shown.length ? <T variant="label" color={colors.textFaint}>{tr('TOP {count} OF {total}', { count: TOP, total: d.standings.length })}</T> : undefined}>
          {d.standings.length === 0 ? (
            <T variant="small" style={{ paddingHorizontal: space.sm }}>{tr('Nobody yet. Be the first to join.')}</T>
          ) : (
            <SessionCard style={{ paddingVertical: space.xs }}>
              {shown.map((s, i) => <StandingRow key={s.player.userId} s={s} target={c.target} unit={unit} last={i === shown.length - 1} gap={me && me.position > TOP && s.isMe} />)}
            </SessionCard>
          )}
        </SessionSection>
      ) : null}

      {invited.length > 0 && !ended ? (
        <SessionSection label={tr('Waiting to answer')}>
          <View style={styles.chips}>
            {invited.map((p) => (
              <Pressable key={p.userId} accessibilityRole="button" accessibilityLabel={p.name} onPress={() => router.push(`/players/${p.userId}`)} style={styles.chip}>
                <Avatar photoUrl={p.photoUrl} appearance={p.appearance} raceKey={p.raceKey} size={26} />
                <T variant="small" numberOfLines={1}>{firstName(p.name)}</T>
              </Pressable>
            ))}
          </View>
        </SessionSection>
      ) : null}

      <SessionSection label={tr('How it counts')} right={d.creator ? <T variant="label" color={colors.textFaint}>{d.isCreator ? tr('CREATED BY YOU') : tr('BY {name}', { name: firstName(d.creator.name).toUpperCase() })}</T> : undefined}>
        <T variant="small" style={{ paddingHorizontal: space.sm }}>{look.counts}</T>
        <T variant="tiny" style={{ paddingHorizontal: space.sm, marginTop: space.xs }}>{tr('The server adds it up from accepted activities, not from numbers anyone types in.')}</T>
      </SessionSection>

      {!ended && d.myStatus === 'joined' ? (
        <Pressable accessibilityRole="button" onPress={onLeave} disabled={leaving} hitSlop={8} style={{ alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: space.sm, opacity: leaving ? 0.5 : 1 }}>
          <T variant="small" color={colors.danger}>{tr('Leave challenge')}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

const firstName = (name: string) => name.split(' ')[0] || name;

/** "12.5" + "km"; whole counts keep their unit in the plural form `amount` gives. */
function valueUnit(n: number, unit: string, prefix = ''): { value: string; unit?: string } {
  const text = amount(round1(n), unit);
  const cut = text.indexOf(' ');
  return cut > 0 ? { value: `${prefix}${text.slice(0, cut)}`, unit: trMaybe(text.slice(cut + 1)) } : { value: `${prefix}${text}` };
}

const RING = 200;

/**
 * Progress against the target. Whole things with a small target (sessions, days, nights) get
 * one segment each, so 2 of 3 reads as two of three; distance and minutes fill a smooth arc. A
 * lume tick marks where an even pace would be by today.
 */
function ProgressRing({ look, progress, target, unit, tick, done, dim, sub, subTone }: { look: ChallengeLook; progress: number; target: number; unit: string; tick: number | null; done: boolean; dim: boolean; sub: string; subTone: string }) {
  const stroke = 4;
  const r = (RING - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(1, progress / Math.max(1, target)));
  const tone = colors.gold;
  const [grown, setGrown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setGrown(1), 60);
    return () => clearTimeout(timer);
  }, []);
  const segments = look.segmented ? Math.max(1, Math.round(target)) : 0;
  const filled = Math.min(segments, Math.floor(progress));
  const gapDeg = segments > 1 ? 6 : 0;
  const unitWord = trMaybe(amount(target, unit).replace(/^[\d.,]+\s?/, ''));

  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: RING, height: RING }} accessible accessibilityLabel={`${look.ringLabel} ${round1(progress)} / ${amount(target, unit)}. ${sub}`}>
        <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
          {segments > 1
            ? Array.from({ length: segments }, (_, i) => {
                const seg = 360 / segments;
                const len = (c * (seg - gapDeg)) / 360;
                return (
                  <Circle
                    key={i}
                    cx={RING / 2}
                    cy={RING / 2}
                    r={r}
                    stroke={i < filled && grown ? tone : dim ? colors.line : colors.lumeSoft}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    fill="none"
                    strokeDasharray={`${len} ${c}`}
                    transform={`rotate(${-90 + i * seg + gapDeg / 2} ${RING / 2} ${RING / 2})`}
                  />
                );
              })
            : (
              <>
                <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={dim ? colors.line : colors.lumeSoft} strokeWidth={stroke} fill="none" />
                {share > 0 ? <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={tone} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${c * share * grown} ${c}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} /> : null}
              </>
            )}
          {tick !== null && tick > 0 ? (
            <Line x1={RING / 2} y1={0} x2={RING / 2} y2={13} stroke={colors.lume} strokeWidth={2.5} strokeLinecap="round" transform={`rotate(${tick * 360} ${RING / 2} ${RING / 2})`} />
          ) : null}
        </Svg>
        <View style={styles.ringInner}>
          <T variant="label" color={colors.textFaint} style={{ letterSpacing: 3 }} numberOfLines={1}>{dim ? tr('GOAL') : look.ringLabel}</T>
          <Text style={[styles.ringValue, done ? { color: colors.gold } : null]} numberOfLines={1} adjustsFontSizeToFit>
            {dim ? String(round1(target)) : String(round1(progress))}
            <Text style={styles.ringUnit}>{dim ? ` ${unitWord}` : ` / ${round1(target)}${look.segmented ? '' : ` ${unitWord}`}`}</Text>
          </Text>
          <T variant="small" color={subTone} center numberOfLines={2}>{sub}</T>
        </View>
      </View>
    </View>
  );
}

function StandingRow({ s, target, unit, last, gap }: { s: Detail['standings'][number]; target: number; unit: string; last: boolean; gap?: boolean | null }) {
  const share = Math.max(0, Math.min(1, s.progress / Math.max(1, target)));
  const tone = s.isMe ? colors.gold : colors.lume;
  return (
    <>
      {gap ? <T variant="tiny" center color={colors.textFaint} style={{ paddingVertical: 4 }}>···</T> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={`${s.position}. ${s.isMe ? tr('You') : s.hidden ? tr('Club member') : s.player.name}, ${amount(round1(s.progress), unit)}`} disabled={s.hidden} onPress={() => router.push(`/players/${s.player.userId}`)} style={({ pressed }) => [styles.row, last ? null : styles.rowLine, pressed ? { opacity: 0.7 } : null]}>
        <Text style={[styles.pos, { color: s.position <= 3 ? MEDALS[s.position - 1] : colors.textMuted }]}>{s.position}</Text>
        <View style={[styles.rowAvatar, s.isMe ? { borderColor: colors.gold } : null]}>
          <Avatar photoUrl={s.player.photoUrl} appearance={s.player.appearance} raceKey={s.player.raceKey} size={34} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Row style={{ justifyContent: 'space-between' }} gap={space.sm}>
            <T variant="body" color={s.isMe ? colors.gold : colors.text} numberOfLines={1} style={{ flexShrink: 1 }}>{s.isMe ? tr('You') : s.hidden ? tr('Club member') : s.player.name}</T>
            <Row gap={4}>
              {s.completed ? <Icon name="check" size={13} color={colors.gold} /> : null}
              <T variant="body" color={s.completed ? colors.gold : colors.text} style={{ fontVariant: ['tabular-nums'] }}>{trMaybe(amount(round1(s.progress), unit))}</T>
            </Row>
          </Row>
          <View style={styles.bar}><View style={[styles.barFill, { width: `${share * 100}%`, backgroundColor: tone }]} /></View>
        </View>
      </Pressable>
    </>
  );
}

/** How it ended: the top three, first in the middle and raised. */
function Podium({ d, unit, finishers }: { d: Detail; unit: string; finishers: number }) {
  const top = d.standings.slice(0, 3);
  const order = top.length === 3 ? [top[1]!, top[0]!, top[2]!] : top;
  return (
    <SessionSection label={tr('Podium')} right={<T variant="label" color={colors.textFaint}>{finishers === 1 ? tr('1 REACHED THE GOAL') : tr('{count} REACHED THE GOAL', { count: finishers })}</T>}>
      <Row style={{ justifyContent: 'space-around', alignItems: 'flex-end', paddingHorizontal: space.sm }}>
        {order.map((s) => {
          const first = s.position === 1;
          const size = first ? 64 : 52;
          return (
            <Pressable key={s.player.userId} accessibilityRole="button" accessibilityLabel={`${s.position}. ${s.isMe ? tr('You') : s.hidden ? tr('Club member') : s.player.name}`} disabled={s.hidden} onPress={() => router.push(`/players/${s.player.userId}`)} style={{ flex: 1, alignItems: 'center' }}>
              <Icon name="trophy" size={first ? 22 : 18} color={MEDALS[s.position - 1]} />
              <View style={{ marginTop: 6, padding: 2, borderRadius: size, borderWidth: 2, borderColor: s.isMe ? colors.gold : first ? MEDALS[0] : 'transparent' }}>
                <Avatar photoUrl={s.player.photoUrl} appearance={s.player.appearance} raceKey={s.player.raceKey} size={size} />
              </View>
              <T variant="small" color={s.isMe ? colors.gold : colors.text} numberOfLines={1} style={{ marginTop: space.xs }}>{s.isMe ? tr('You') : s.hidden ? tr('Club member') : firstName(s.player.name)}</T>
              <T variant="tiny">{trMaybe(amount(round1(s.progress), unit))}</T>
            </Pressable>
          );
        })}
      </Row>
    </SessionSection>
  );
}

const styles = StyleSheet.create({
  ringInner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  ringValue: { fontSize: 50, lineHeight: 58, fontWeight: '300', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
  ringUnit: { fontSize: 16, letterSpacing: 0, color: colors.textMuted, fontWeight: '400' },
  tickKey: { width: 10, height: 2.5, borderRadius: 1, backgroundColor: colors.lume },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  pos: { width: 20, textAlign: 'center', fontSize: 15, fontWeight: '300', fontVariant: ['tabular-nums'] },
  rowAvatar: { borderRadius: 20, borderWidth: 1.5, borderColor: 'transparent', padding: 1 },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 7, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingVertical: 4, paddingLeft: 4, paddingRight: 12, minHeight: 36 },
});

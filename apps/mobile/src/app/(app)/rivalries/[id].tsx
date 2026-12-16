import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { useApiMutation, useRivalry } from '@/api/hooks';
import type { RivalryDetail as Detail } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { RIVALRY_HEADER } from '@/components/art/sportHeaders';
import { CardRecap, useCardAthlete } from '@/components/game/CardRecap';
import { DuelLedger } from '@/components/game/DuelLedger';
import { formatRivalryScore, RaceChart, RIVAL_COLORS, TugBar } from '@/components/game/Rivalry';
import { ShareActivitySheet, type ShareCardData } from '@/components/game/ShareCard';
import { shareDataFromRivalry } from '@/components/share/rivalry';
import { MetricGrid, sessionKicker, SessionCard, SessionPage, SessionSection, type HeaderPill, type MetricItem } from '@/components/session/SessionKit';
import { Async, Button, Icon, Notice, Row, T, Text } from '@/components/ui';
import { testHref } from '@/lib/assessmentLinks';
import { formatDate, formatTime } from '@/lib/format';
import { shareText } from '@/lib/share';
import { canShareImages } from '@/services/shareImage';
import { tr, trMaybe, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const isDuel = (r: Pick<Detail, 'metric'>) => r.metric === 'test';

/** Open the challenge form with the same rival, measure and length; a test duel reopens the duel on the same test. */
export function rematch(r: Detail) {
  if (isDuel(r) && r.testKey) {
    router.push({ pathname: '/rivalries/duel', params: { typeKey: r.testKey, opponentId: r.rivalId } });
    return;
  }
  router.push({ pathname: '/rivalries/new', params: { opponentId: r.rivalId, metric: r.metric, days: String(r.durationDays), ...(r.disciplineKey ? { disciplineKey: r.disciplineKey } : {}) } });
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const firstName = (name: string) => name.split(' ')[0] || name;

/** The header's status pill: where the rivalry stands. */
function pillFor(r: Detail): HeaderPill {
  switch (r.status) {
    case 'pending':
      return { label: tr(r.iChallenged ? 'AWAITING' : 'YOUR ANSWER'), tone: colors.lume };
    case 'active':
      if (r.settling) return { label: tr('SETTLING'), tone: colors.lume };
      if (r.notStarted) return { label: tr('STARTS TOMORROW'), tone: colors.lume };
      return { label: tr('DAY {day} OF {days}', { day: Math.max(1, r.durationDays - (r.daysLeft ?? 0) + 1), days: r.durationDays }), tone: colors.success };
    case 'completed':
      return r.outcome === 'won' ? { label: tr('VICTORY'), tone: colors.gold } : r.outcome === 'lost' ? { label: tr('DEFEAT'), tone: colors.textMuted } : { label: tr('DRAW'), tone: colors.lume };
    case 'declined':
      return { label: tr('DECLINED'), tone: colors.textMuted };
    case 'cancelled':
      return { label: tr('WITHDRAWN'), tone: colors.textMuted };
  }
}

/**
 * One rivalry, in the session screens' look: the ridge-race header with a status pill, the
 * two athletes either side of one ring, then today, the race chart, the facts on thin lines
 * and the rules. The action for the current state sits at the thumb.
 */
export default function RivalryDetail() {
  // `share=1`: opened from a Share button elsewhere: the share sheet opens on its own.
  const { id, share: shareParam } = useLocalSearchParams<{ id: string; share?: string }>();
  const rivalry = useRivalry(id);
  const athlete = useCardAthlete();
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const respond = useApiMutation<'accept' | 'decline' | 'cancel'>((action) => ({
    path: `/rivalries/${id}/${action}`,
    method: 'POST',
    // Accepting a duel that shares values says this screen showed the notice.
    ...(action === 'accept' && rivalry.data?.shareValues ? { body: { shareValues: true } } : {}),
  }));
  const cheer = useApiMutation<void>(() => ({ path: `/rivalries/${id}/cheer`, method: 'POST' }));
  const [rulesOpen, setRulesOpen] = useState(false);
  const { t } = useT();
  const r = rivalry.data;
  // The finished rivalry's card: shown in the page and shared from the footer.
  const card = useMemo(() => (r && athlete !== undefined ? shareDataFromRivalry(r, athlete) : null), [r, athlete]);
  const rivalName = r?.rival?.name ?? tr('Your rival');
  const rivalShort = firstName(rivalName);

  const confirmDecline = () => dialog.alert(tr('Decline this challenge?'), tr('This cannot be undone. You can always challenge them yourself later.'), [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('Decline'), style: 'destructive', onPress: () => respond.mutate('decline', { onSuccess: () => router.back() }) },
  ]);
  const confirmWithdraw = () => dialog.alert(tr('Withdraw your challenge?'), tr('{name} will no longer be able to accept it.', { name: rivalName }), [
    { text: tr('Keep it'), style: 'cancel' },
    { text: tr('Withdraw'), style: 'destructive', onPress: () => respond.mutate('cancel', { onSuccess: () => router.back() }) },
  ]);
  const share = (d: Detail) => {
    const line = isDuel(d)
      ? d.outcome === 'won'
        ? tr('I beat {name} in a {test} duel on Ascensis: {me} to {rival}.', { name: rivalName, test: trMaybe(d.testName ?? ''), me: scoreOf(d, d.myScore), rival: scoreOf(d, d.rivalScore) })
        : d.outcome === 'draw'
          ? tr('{name} and I tied a {test} duel on Ascensis.', { name: rivalName, test: trMaybe(d.testName ?? '') })
          : tr('{name} beat me in a {test} duel on Ascensis. Rematch is on.', { name: rivalName, test: trMaybe(d.testName ?? '') })
      : d.outcome === 'won'
      ? `I finished ahead of ${rivalName} in a ${d.durationDays}-day ${d.metricName} rivalry on Ascensis: ${scoreOf(d, d.myScore)} to ${scoreOf(d, d.rivalScore)}.`
      : d.outcome === 'draw'
        ? `${rivalName} and I finished level in a ${d.durationDays}-day ${d.metricName} rivalry on Ascensis.`
        : `${rivalName} edged me in a ${d.durationDays}-day ${d.metricName} rivalry on Ascensis. Rematch is on.`;
    void shareText('rivalry', line);
  };
  // The image where the device can share one (the button waits for the card); the sentence where it cannot (web).
  const shareResult = (d: Detail) => (canShareImages && card ? setSharing(card) : share(d));

  const kicker = r
    ? sessionKicker([isDuel(r) ? tr('Test duel') : tr('Rivalry'), isDuel(r) ? trMaybe(r.testName ?? null) : trMaybe(r.metricName), r.disciplineName ? trMaybe(r.disciplineName) : null, r.startsOn && r.endsOn ? `${formatDate(r.startsOn, false)} – ${formatDate(r.endsOn, false)}` : tr('{count} days', { count: r.durationDays })])
    : tr('RIVALRY');

  // The thumb's action for each state.
  let action: ReactNode = null;
  if (r) {
    const busy = respond.isPending;
    if (r.status === 'pending' && r.iChallenged) {
      action = <Button label={tr('Withdraw challenge')} variant="danger" loading={busy} onPress={confirmWithdraw} />;
    } else if (r.status === 'pending') {
      action = (
        <View>
          {isDuel(r) ? <T variant="small" center color={colors.text} style={{ marginBottom: space.sm }}>{t(r.shareValues ? 'a.duel.shares' : 'a.duel.pointsOnly')}</T> : null}
          <Row>
            <Button label={tr('Decline')} variant="ghost" disabled={busy} loading={busy && respond.variables === 'decline'} onPress={confirmDecline} style={{ flex: 1 }} />
            <Button label={tr('Accept challenge')} icon="swords" disabled={busy} loading={busy && respond.variables === 'accept'} onPress={() => respond.mutate('accept')} style={{ flex: 1.4 }} />
          </Row>
        </View>
      );
    } else if (r.status === 'active' && !r.notStarted && !r.settling) {
      const sent = r.cheeredToday || cheer.isSuccess;
      const salute = <Button label={sent ? tr('Word sent today') : tr('Salute {name}', { name: rivalShort })} icon={sent ? 'check' : 'sparkle'} variant="secondary" disabled={sent} loading={cheer.isPending} onPress={() => cheer.mutate()} style={isDuel(r) ? { flex: 1 } : undefined} />;
      // A duel is won by taking the test: that is the thumb's first action.
      action = isDuel(r) && r.testKey
        ? <Row>{salute}<Button label={tr('Take the test')} icon="ruler" onPress={() => router.push(testHref(r.testKey!, 'duel'))} style={{ flex: 1.3 }} /></Row>
        : salute;
    } else if (r.status === 'completed') {
      action = (
        <Row>
          <Button label={tr('Share')} variant="secondary" icon="share" disabled={canShareImages && !card} onPress={() => shareResult(r)} style={{ flex: 1 }} />
          <Button label={tr('Rematch')} icon="refresh" onPress={() => rematch(r)} style={{ flex: 1 }} />
        </Row>
      );
    } else if (r.status === 'declined' || r.status === 'cancelled') {
      action = <Button label={tr('Challenge again')} icon="swords" variant="secondary" onPress={() => rematch(r)} />;
    }
  }
  const failure = respond.error ?? cheer.error;

  return (
    <SessionPage
      header={{ typeKey: 'running', art: RIVALRY_HEADER, leading: 'back', title: r ? tr('You vs {name}', { name: rivalShort }) : tr('Rivalry'), kicker, pill: r ? pillFor(r) : null }}
      refreshing={rivalry.isRefetching}
      onRefresh={() => void rivalry.refetch()}
      footer={action ? <View>{failure ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(failure)}</Notice></View> : null}{action}</View> : undefined}>
      <Async query={rivalry}>
        {(d) => <Body r={d} rivalName={rivalName} rivalShort={rivalShort} rulesOpen={rulesOpen} toggleRules={() => setRulesOpen((v) => !v)} card={card} openShare={shareParam === '1'} />}
      </Async>
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
    </SessionPage>
  );
}

const scoreOf = (r: Detail, v: number) => formatRivalryScore(r, v);

function Body({ r, rivalName, rivalShort, rulesOpen, toggleRules, card, openShare }: { r: Detail; rivalName: string; rivalShort: string; rulesOpen: boolean; toggleRules: () => void; card: ShareCardData | null; openShare: boolean }) {
  const scored = (r.status === 'active' && !r.notStarted) || r.status === 'completed';
  const live = r.status === 'active' && !r.notStarted && !r.settling;
  const today = r.daily.length > 0 ? r.daily[r.daily.length - 1]! : null;
  const yesterday = r.daily.length > 1 ? r.daily[r.daily.length - 2]! : null;
  const gained = (key: 'me' | 'rival') => (today ? today[key] - (yesterday?.[key] ?? 0) : 0);
  const record = r.headToHead.won + r.headToHead.lost + r.headToHead.drawn;
  const openRival = r.rival ? () => router.push(`/players/${r.rivalId}`) : undefined;
  const todayTile = (key: 'me' | 'rival', label: string): MetricItem => {
    const g = gained(key);
    return { key, label, value: g > 0 ? `+${round1(g)}` : '—', unit: g > 0 ? r.unit ?? undefined : undefined, tone: g > 0 ? RIVAL_COLORS[key] : colors.textFaint };
  };

  const facts: MetricItem[] = [
    isDuel(r) ? { key: 'measure', label: tr('TEST'), value: trMaybe(r.testName ?? '') } : { key: 'measure', label: tr('MEASURE'), value: trMaybe(r.metricName) },
    { key: 'length', label: tr('LENGTH'), value: String(r.durationDays), unit: tr(r.durationDays === 1 ? 'day' : 'days') },
    ...(r.disciplineName ? [{ key: 'discipline', label: tr('DISCIPLINE'), value: trMaybe(r.disciplineName) }] : []),
    {
      key: 'record',
      label: tr('YOUR RECORD'),
      value: record ? `${r.headToHead.won}–${r.headToHead.lost}` : '0–0',
      unit: record ? (r.headToHead.drawn ? tr('{count} drawn', { count: r.headToHead.drawn }) : undefined) : tr('first meeting'),
    },
  ];

  return (
    <View style={{ gap: 12 }}>
      <FaceOff r={r} rivalName={rivalName} scored={scored} onRival={openRival} />
      {scored ? <View style={{ marginHorizontal: space.sm }}><TugBar me={r.myScore} rival={r.rivalScore} height={6} /></View> : null}
      {r.status === 'completed' && r.outcome === 'lost' ? <T variant="lore" center>{tr('The ledger stays open. Ask for a rematch when you are ready.')}</T> : null}
      {/* Settled: the result's card, as a logged session has its recap. Share is in the footer, beside Rematch. */}
      {r.status === 'completed' ? (
        <SessionSection label={tr('Your result')} style={{ marginTop: space.sm }}>
          <CardRecap data={card} open={openShare} hideButton />
        </SessionSection>
      ) : null}

      {r.status === 'pending' ? (
        <SessionSection label={tr('What happens next')} style={{ marginTop: space.sm }}>
          <SessionCard>
            {r.iChallenged ? (
              <>
                <Step n={1} done text={tr('Challenge sent to {name}.', { name: rivalName })} />
                <Step n={2} text={tr('{name} accepts or declines. You will get a notification.', { name: rivalShort })} />
                <Step n={3} last text={isDuel(r) ? tr('Day 1 starts the day after they accept. Take {test} any day that week: your best score counts.', { test: trMaybe(r.testName ?? '') }) : tr('Day 1 starts the day after they accept. Anything you log from then counts.')} />
              </>
            ) : (
              <>
                <Step n={1} done text={tr('{name} challenged you.', { name: rivalName })} />
                <Step n={2} text={tr('Accept or decline below.')} />
                <Step n={3} last text={tr('It begins the day after you accept and runs {count} days.', { count: r.durationDays })} />
              </>
            )}
          </SessionCard>
        </SessionSection>
      ) : null}

      {r.status === 'active' && r.notStarted ? <Notice title={tr('Starts tomorrow')}>{tr('Day 1 of {count} begins tomorrow. Anything you log from then counts.', { count: r.durationDays })}</Notice> : null}
      {r.status === 'active' && r.settling ? (
        <Notice title={tr('The last day is over')}>
          {r.settlesAt
            ? tr('The result is settled once that day has ended everywhere, around {date} at {time}. Late logs for the last day still count until then.', { date: formatDate(r.settlesAt), time: formatTime(r.settlesAt) })
            : tr('The result is settled once that day has ended everywhere.')}
        </Notice>
      ) : null}

      {live ? (
        <SessionSection label={tr('Today')}>
          <MetricGrid items={[todayTile('me', tr('YOU')), todayTile('rival', rivalShort.toUpperCase())]} />
        </SessionSection>
      ) : null}

      {isDuel(r) && (r.status === 'active' || r.status === 'completed') ? <DuelLedger r={r} rivalName={rivalShort} /> : null}

      {scored && r.daily.length >= 2 ? (
        <SessionSection label={tr('Day by day')}>
          <SessionCard>
            <RaceChart rivalry={r} daily={r.daily} rivalName={rivalName} />
          </SessionCard>
        </SessionSection>
      ) : null}

      {r.message ? (
        <SessionSection label={r.iChallenged ? tr('Your challenge') : tr('{name} wrote', { name: rivalShort })}>
          <SessionCard>
            <T variant="body" style={{ fontStyle: 'italic' }}>{`“${r.message}”`}</T>
          </SessionCard>
        </SessionSection>
      ) : null}

      <SessionSection label={isDuel(r) ? tr('The duel') : tr('The rivalry')}>
        <MetricGrid items={facts} />
      </SessionSection>

      {r.narrative ? <T variant="lore" center style={{ marginVertical: space.sm }}>{r.narrative}</T> : null}

      <SessionSection
        label={tr('How it is scored')}
        right={
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: rulesOpen }} accessibilityLabel={tr(rulesOpen ? 'Show less' : 'Show more')} hitSlop={12} onPress={toggleRules}>
            <T variant="label" color={colors.textMuted}>{tr(rulesOpen ? 'LESS' : 'MORE')}</T>
          </Pressable>
        }>
        <View style={{ paddingHorizontal: space.sm }}>
          {r.metricDescription ? <T variant="small" numberOfLines={rulesOpen ? undefined : 2}>{trMaybe(r.metricDescription)}</T> : null}
          {rulesOpen ? (
            <>
              {r.startsOn && r.endsOn ? <T variant="tiny" style={{ marginTop: space.sm }}>{`${formatDate(r.startsOn, false)} → ${formatDate(r.endsOn, false)} · ${tr('{count} days', { count: r.durationDays })}`}</T> : null}
              <T variant="tiny" style={{ marginTop: space.sm }}>{tr("Scores are computed from each athlete's own accepted records. The result is settled once the last day has ended everywhere, so nobody loses the final hours of their day.")}</T>
            </>
          ) : null}
        </View>
      </SessionSection>
    </View>
  );
}

/** Both athletes either side of one ring: gold for you, lume for them. */
function FaceOff({ r, rivalName, scored, onRival }: { r: Detail; rivalName: string; scored: boolean; onRival?: () => void }) {
  return (
    <View style={styles.face}>
      <Side name={r.me?.name ?? tr('You')} avatar={r.me} ringColor={RIVAL_COLORS.me} line={scored ? scoreOf(r, r.myScore) : tr('You')} big={scored} />
      <FaceRing r={r} />
      <Side name={rivalName} avatar={r.rival} ringColor={RIVAL_COLORS.rival} line={scored ? scoreOf(r, r.rivalScore) : tr('Rival')} big={scored} onPress={onRival} />
    </View>
  );
}

const RING = 136;

/**
 * The ring between the two athletes. Before it starts: dotted, with the length. Under way:
 * split gold and lume by share of the combined score, the gap in the middle. Finished:
 * closed in the winner's colour, with the XP earned.
 */
function FaceRing({ r }: { r: Detail }) {
  const stroke = 4;
  const radius = (RING - stroke) / 2;
  const c = 2 * Math.PI * radius;
  const gap = round1(Math.abs(r.myScore - r.rivalScore));
  const unit = formatRivalryScore(r, gap).replace(/^[\d.]+\s?/, '');
  const [grown, setGrown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setGrown(1), 60);
    return () => clearTimeout(timer);
  }, []);

  let label: string;
  let value: string;
  let sub: string;
  let valueTone: string = colors.text;
  let arcs: { from: number; share: number; tone: string }[] = [];
  let dotted = false;

  if (r.status === 'completed') {
    const tone = r.outcome === 'won' ? colors.gold : r.outcome === 'lost' ? colors.lume : colors.textMuted;
    arcs = [{ from: 0, share: 1, tone }];
    if (r.xpEarned > 0) {
      label = tr('XP EARNED');
      value = `+${r.xpEarned}`;
      valueTone = colors.gold;
    } else {
      label = tr('FINAL GAP');
      value = gap === 0 ? '0' : `${r.myScore > r.rivalScore ? '+' : '−'}${gap}`;
    }
    sub = r.outcome === 'won' ? tr('won by {gap}', { gap: scoreOf(r, gap) }) : r.outcome === 'lost' ? tr('lost by {gap}', { gap: scoreOf(r, gap) }) : tr('finished level');
  } else if (r.status === 'active' && !r.notStarted) {
    const a = Math.max(0, r.myScore);
    const b = Math.max(0, r.rivalScore);
    const mine = a + b === 0 ? 0.5 : a / (a + b);
    // A small gap where the colours meet keeps them apart.
    arcs = [
      { from: 0.01, share: Math.max(0, mine - 0.02), tone: RIVAL_COLORS.me },
      { from: mine + 0.01, share: Math.max(0, 1 - mine - 0.02), tone: RIVAL_COLORS.rival },
    ];
    const ahead = r.myScore > r.rivalScore;
    label = gap === 0 ? tr('ALL SQUARE') : ahead ? tr('YOU LEAD') : tr('{name} LEADS', { name: firstName(r.rival?.name ?? tr('Rival')).toUpperCase() });
    value = gap === 0 ? '=' : `${ahead ? '+' : '−'}${gap}`;
    valueTone = gap === 0 ? colors.text : ahead ? RIVAL_COLORS.me : RIVAL_COLORS.rival;
    sub = r.settling ? tr('settling') : [unit, r.daysLeft != null ? (r.daysLeft <= 1 ? tr('last day') : tr('{count} to go', { count: r.daysLeft })) : null].filter(Boolean).join(' · ');
  } else {
    dotted = true;
    label = r.status === 'declined' ? tr('DECLINED') : r.status === 'cancelled' ? tr('WITHDRAWN') : tr('RUNS FOR');
    value = String(r.durationDays);
    valueTone = r.status === 'pending' || r.status === 'active' ? colors.text : colors.textMuted;
    sub = r.status === 'active' ? tr('starts tomorrow') : tr(r.durationDays === 1 ? 'day' : 'days');
  }

  return (
    <View style={{ width: RING, height: RING }} accessible accessibilityLabel={`${label} ${value} ${sub}`}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle cx={RING / 2} cy={RING / 2} r={radius} stroke={dotted ? colors.lineStrong : colors.lumeSoft} strokeWidth={dotted ? 2 : stroke} fill="none" strokeDasharray={dotted ? '3 7' : undefined} />
        {arcs.map((arc, i) => (
          <Circle
            key={i}
            cx={RING / 2}
            cy={RING / 2}
            r={radius}
            stroke={arc.tone}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c * arc.share * grown} ${c}`}
            transform={`rotate(${-90 + arc.from * 360} ${RING / 2} ${RING / 2})`}
          />
        ))}
      </Svg>
      <View style={styles.ringInner}>
        <T variant="label" color={colors.textFaint} style={{ letterSpacing: 2.5, fontSize: 10 }} numberOfLines={1}>{label}</T>
        <Text style={[styles.ringValue, { color: valueTone }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        <T variant="tiny" color={colors.textMuted} center numberOfLines={2}>{sub}</T>
      </View>
    </View>
  );
}

function Side({ name, avatar, ringColor, line, big, onPress }: { name: string; avatar: Detail['me']; ringColor: string; line: string; big: boolean; onPress?: () => void }) {
  const body = (
    <View style={{ alignItems: 'center' }}>
      <View style={[styles.avatarRing, { borderColor: ringColor }]}>
        {avatar ? <Avatar photoUrl={avatar.photoUrl} appearance={avatar.appearance} raceKey={avatar.raceKey} size={72} /> : <View style={styles.avatarEmpty}><Icon name="users" size={24} color={colors.textFaint} /></View>}
      </View>
      <T variant="body" center numberOfLines={1} style={{ marginTop: space.sm, fontWeight: '500' }}>{name}</T>
      <T color={ringColor} center numberOfLines={1} style={big ? styles.sideScore : styles.sideRole}>{line}</T>
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${name}: ${line}`} onPress={onPress} style={styles.side}>{body}</Pressable> : <View style={styles.side}>{body}</View>;
}

function Step({ n, text, done, last }: { n: number; text: string; done?: boolean; last?: boolean }) {
  return (
    <Row gap={space.md} align="flex-start" style={last ? undefined : { marginBottom: space.md }}>
      <View style={[styles.step, done ? styles.stepDone : null]}>
        {done ? <Icon name="check" size={12} color={colors.bg} /> : <Text style={styles.stepText}>{n}</Text>}
      </View>
      <T variant="small" color={done ? colors.text : colors.textMuted} style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { flex: 1, minWidth: 0 },
  avatarRing: { width: 82, height: 82, borderRadius: 41, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatarEmpty: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  sideScore: { fontSize: 20, lineHeight: 26, fontWeight: '300', fontVariant: ['tabular-nums'] },
  sideRole: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  ringInner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  ringValue: { fontSize: 40, lineHeight: 46, fontWeight: '300', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  step: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepDone: { backgroundColor: colors.lume, borderColor: colors.lume },
  stepText: { fontSize: 11, fontWeight: '600', color: colors.lume },
});

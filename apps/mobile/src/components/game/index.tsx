import { getActivityType, getRace, getRank, type AttributeResult, type EvolutionOption, type LevelInfo, type RequirementCheck } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { Activity, CollectiveQuest, PlayerCard, Quest } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { RankBadge as RankArtwork } from '@/components/art/Crest';
import Animated from 'react-native-reanimated';
import { activityIcon, attributeIcon, Button, Card, containerRole, Icon, motion, Pill, ProgressBar, Row, T, useJustBecame, type IconName } from '@/components/ui';
import { formatDistance, formatSwim, useUnits, type UnitPrefs } from '@/lib/units';
import { trackPromptTap, useTestTarget } from '@/lib/assessmentLinks';
import { describeObjective, objectiveAction } from '@/lib/objectives';
import { daysUntil, formatClock, formatDate, formatDuration, formatNumber, formatPace, formatTime, sourceLabel } from '@/lib/format';
import { colors, confidenceColor, confidenceLabel, radius, space } from '@/theme';
import { copy } from '@/edition';
import { className, raceName, rankName } from '@/lib/names';
import { tr, trMaybe } from '@/lib/i18n';
import { useWaterTargetMl } from '@/api/training';
export { EventPhoto } from './EventPhoto';

/**
 * Always-visible evolution summary: the current form, and either the form that is ready
 * or progress toward the closest one. Opens the evolution screen.
 */
export function EvolutionCard({ raceKey, evolutions, style }: { raceKey: string; evolutions: EvolutionOption[]; style?: Parameters<typeof Card>[0]['style'] }) {
  const race = getRace(raceKey);
  const ready = evolutions.find((e) => e.eligible);
  const closest = ready ?? [...evolutions]
    .filter((e) => e.requirements.length > 0)
    .sort((a, b) => b.requirements.filter((r) => r.met).length / b.requirements.length - a.requirements.filter((r) => r.met).length / a.requirements.length)[0];
  const met = closest ? closest.requirements.filter((r) => r.met).length : 0;
  const total = closest?.requirements.length ?? 0;
  const tint = ready ? colors.lume : race?.palette.primary ?? colors.gold;
  return (
    <Card accent={tint} onPress={() => router.push('/evolution')} label={copy.evolutionTitle} style={style}>
      <Row>
        <Icon name="flame" color={tint} />
        <View style={{ flex: 1 }}>
          <T variant="label" color={tint}>{ready ? copy.evolutionAwaits : copy.evolutionTitle}</T>
          <T variant="heading">{ready ? ready.name : race?.name ?? raceKey}</T>
          {ready ? <T variant="small">{copy.evolutionAvailableBody}</T> : race?.aspect ? <T variant="tiny">{race.aspect}</T> : null}
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      {!ready && closest ? (
        <View style={{ marginTop: space.md }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
            <T variant="tiny" numberOfLines={1} style={{ flex: 1 }}>Next: {closest.name}</T>
            <T variant="tiny">{met}/{total}</T>
          </Row>
          <ProgressBar value={met} max={Math.max(1, total)} color={tint} height={6} />
        </View>
      ) : null}
    </Card>
  );
}

// ───────────────────────── Level / XP ─────────────────────────

export function XpBar({ level, compact }: { level: LevelInfo; compact?: boolean }) {
  return (
    <View accessibilityLabel={trMaybe(`Level ${level.level}. ${level.xpIntoLevel} of ${level.xpForNextLevel} experience to the next level.`)}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
        <T variant={compact ? 'label' : 'heading'}>Level {level.level}</T>
        <T variant="tiny">{level.xpForNextLevel > 0 ? `${formatNumber(level.xpIntoLevel)} / ${formatNumber(level.xpForNextLevel)} XP` : 'Maximum level'}</T>
      </Row>
      <ProgressBar value={level.progress} max={1} height={compact ? 4 : 6} />
    </View>
  );
}

// ───────────────────────── Attributes ─────────────────────────

/**
 * One attribute: current value as the bar, peak as a tick, and confidence as
 * a labelled pill: the score and how much it can be trusted are shown apart.
 */
export function AttributeBar({ attribute, onPress, color = colors.gold }: { attribute: AttributeResult; onPress?: () => void; color?: string }) {
  const assessed = attribute.current !== null;
  const iconName: IconName = attribute.layer === 'specialization' ? 'sparkle' : attributeIcon(attribute.key);
  const body = (
    <View style={styles.attribute}>
      <Row gap={space.sm}>
        <Icon name={iconName} size={18} color={assessed ? color : colors.textFaint} />
        <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{attribute.name}</T>
        {attribute.needsReassessment && assessed ? <Icon name="refresh" size={14} color={colors.warning} /> : null}
        <T variant="numberSmall" color={assessed ? colors.text : colors.textFaint}>{assessed ? Math.round(attribute.current!) : '-'}</T>
      </Row>
      <View style={{ marginTop: space.sm }}>
        <ProgressBar value={attribute.current ?? 0} marker={attribute.peak !== null && attribute.current !== null && attribute.peak - attribute.current >= 1 ? attribute.peak : null} color={assessed ? color : colors.line} />
      </View>
      <Row style={{ marginTop: space.xs, justifyContent: 'space-between' }}>
        <T variant="tiny" color={confidenceColor[attribute.confidenceLevel]}>{confidenceLabel[attribute.confidenceLevel]}</T>
        <T variant="tiny">
          {attribute.peak !== null && attribute.current !== null && attribute.peak - attribute.current >= 1 ? `Peak ${Math.round(attribute.peak)} · ` : ''}
          {attribute.masteryTier !== 'Untested' ? `${attribute.masteryTier}` : assessed ? '' : 'Tap to assess'}
        </T>
      </Row>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(`${attribute.name}: ${assessed ? Math.round(attribute.current!) : 'not assessed'}, ${confidenceLabel[attribute.confidenceLevel]}`)}
      onPress={onPress}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}>
      {body}
    </Pressable>
  );
}

/**
 * Compact dashboard attribute: the score is carried by a circular progress ring.
 * An unmeasured attribute shows `unlock` (e.g. "Unlock") in place of "?" when
 * given, with `unlockA11y` as its spoken label.
 */
export function AttributeRing({ attribute, onPress, color = colors.gold, unlock, unlockA11y }: { attribute: Pick<AttributeResult, 'key' | 'name' | 'layer' | 'current'>; onPress?: () => void; color?: string; unlock?: string; unlockA11y?: string }) {
  const assessed = attribute.current !== null;
  const unlocking = !assessed && !!unlock;
  const iconName: IconName = attribute.layer === 'specialization' ? 'sparkle' : attributeIcon(attribute.key);
  const size = 78;
  const stroke = 4;
  const radiusValue = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radiusValue;
  const progress = assessed ? Math.max(0, Math.min(1, attribute.current! / 100)) : 0;
  const body = (
    <View style={{ width: 82, alignItems: 'center' }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} accessibilityLabel={trMaybe(`${attribute.name}: ${assessed ? Math.round(attribute.current!) : 'not assessed'}`)}>
          <Circle cx={size / 2} cy={size / 2} r={radiusValue} stroke={colors.line} strokeWidth={stroke} fill="none" />
          <Circle cx={size / 2} cy={size / 2} r={radiusValue} stroke={assessed ? color : colors.lineStrong} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - progress)} fill="none" rotation={-90} origin={`${size / 2}, ${size / 2}`} />
        </Svg>
        <View style={{ position: 'absolute', alignItems: 'center' }}>
          <Icon name={unlocking ? 'lock' : iconName} size={unlocking ? 18 : 20} color={assessed ? color : unlocking ? colors.gold : colors.textFaint} />
          <T variant="tiny" color={assessed ? colors.text : unlocking ? colors.gold : colors.textFaint}>{assessed ? Math.round(attribute.current!) : unlocking ? unlock : '?'}</T>
        </View>
      </View>
      <T variant="tiny" center numberOfLines={1} style={{ marginTop: space.xs, width: 82 }}>{attribute.name}</T>
    </View>
  );
  if (!onPress) return body;
  return <Pressable accessibilityRole="button" accessibilityLabel={unlocking && unlockA11y ? unlockA11y : trMaybe(`${attribute.name}: ${assessed ? Math.round(attribute.current!) : 'not assessed'}`)} onPress={onPress} style={({ pressed }) => [pressed ? { opacity: 0.7 } : null]}>{body}</Pressable>;
}

/**
 * A rank's requirements. `onPress` maps a requirement key to what tapping an
 * unmet one does (a test for the test-count gate, say); others stay plain rows.
 */
export function RequirementList({ requirements, onPress }: { requirements: RequirementCheck[]; onPress?: Partial<Record<string, () => void>> }) {
  return (
    <View style={{ gap: space.sm }}>
      {requirements.map((r) => {
        const press = !r.met ? onPress?.[r.key] : undefined;
        const row = (
          <Row gap={space.sm}>
            <Icon name={r.met ? 'check' : 'lock'} size={16} color={r.met ? colors.success : press ? colors.gold : colors.textFaint} />
            <T variant="small" color={r.met ? colors.text : press ? colors.gold : colors.textMuted} style={{ flex: 1 }}>{r.label}</T>
            <T variant="small" color={r.met ? colors.success : colors.textMuted}>{typeof r.current === 'number' ? formatNumber(r.current) : r.current} / {typeof r.required === 'number' ? formatNumber(r.required) : r.required}</T>
            {press ? <Icon name="chevronRight" size={14} color={colors.gold} /> : null}
          </Row>
        );
        return press ? (
          <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={trMaybe(r.label)} onPress={press} hitSlop={6}>{row}</Pressable>
        ) : (
          <View key={r.key}>{row}</View>
        );
      })}
    </View>
  );
}

// ───────────────────────── Quests ─────────────────────────

export const formatProgress = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Whole hours until local midnight, when the day's quests reset. */
export function hoursUntilReset(now = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, Math.ceil((midnight.getTime() - now.getTime()) / 3_600_000));
}

function timeLeftLabel(quest: Quest): string {
  if (quest.status === 'claimed') return 'Claimed';
  if (quest.category === 'milestone') return 'No time limit';
  const today = quest.windowEnd === quest.windowStart || daysUntil(quest.windowEnd) <= 0;
  if (today) {
    const hours = hoursUntilReset();
    return hours <= 1 ? 'Resets within the hour' : `Resets in ${hours}h`;
  }
  const left = daysUntil(quest.windowEnd);
  return left <= 1 ? 'Ends tomorrow' : `${left} days left`;
}

export function QuestCard({ quest, onClaim, claiming, onSwap, swapping, style, compact }: {
  quest: Quest;
  onClaim?: () => void;
  claiming?: boolean;
  /** Offered for today's unfinished dailies while a swap is left. */
  onSwap?: () => void;
  swapping?: boolean;
  style?: Parameters<typeof Card>[0]['style'];
  /** Title, reward, progress and the main action; tap the card for the rest. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const done = quest.status === 'completed';
  const claimed = quest.status === 'claimed';
  const justClaimed = useJustBecame(claimed);
  const testTarget = useTestTarget();
  const waterMl = useWaterTargetMl();
  const action = quest.status === 'active' ? objectiveAction(quest.objective, testTarget) : null;
  const details = !compact || open;
  const runAction = action ? () => { if (quest.objective?.kind === 'assessment_completed') trackPromptTap('quest', testTarget === 'baseline' ? 'baseline' : testTarget ? 'test' : 'catalogue'); router.push(action.href as never); } : undefined;
  return (
    <Card accent={done ? colors.gold : undefined} style={[{ marginBottom: compact ? space.sm : space.md }, style]}>
      {/* Only the title row toggles details, so the buttons below stay separate for VoiceOver. */}
      <Pressable disabled={!compact} onPress={() => setOpen((v) => !v)} accessibilityRole={compact ? 'button' : undefined} accessibilityState={compact ? { expanded: open } : undefined} accessibilityHint={compact ? trMaybe('Shows the details') : undefined}>
      <Row align={compact ? 'center' : 'flex-start'}>
        <View style={{ flex: 1 }}>
          <T variant={compact ? 'bodyStrong' : 'heading'} color={claimed ? colors.textMuted : colors.text} numberOfLines={details ? undefined : 1}>{quest.title}</T>
          {details ? <T variant="small" style={{ marginTop: 2 }}>{quest.objective?.kind === 'habit_days' && quest.objective.habit === 'hydration_goal' && waterMl ? `${tr(quest.description)} ${tr('Your target: {ml} ml.', { ml: waterMl })}` : quest.description}</T> : null}
        </View>
        {/* Keyed on the status so the pill pops when the reward is claimed. */}
        <Animated.View key={claimed ? 'claimed' : 'open'} entering={justClaimed ? motion.pop : undefined}>
          {/* A quest with no reward of its own (gentle movement) shows none: it is optional, not a prize. */}
          {quest.reward.xp > 0 ? <Pill label={`${quest.reward.xp} XP`} color={claimed ? colors.textFaint : colors.gold} icon={claimed ? 'check' : undefined} /> : claimed ? <Pill label="Done" color={colors.textFaint} icon="check" /> : null}
        </Animated.View>
      </Row>
      </Pressable>
      {details && quest.objective ? <T variant="tiny" color={colors.lume} style={{ marginTop: space.sm }}>{describeObjective(quest.objective)}</T> : null}
      {details && quest.lore && !claimed ? <T variant="lore" style={{ fontSize: 15, lineHeight: 21, marginTop: space.sm }}>{quest.lore}</T> : null}
      <View style={{ marginTop: compact ? space.sm : space.md }}>
        <ProgressBar value={quest.progress} max={quest.target} color={claimed ? colors.textFaint : done ? colors.gold : colors.lume} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
          <T variant="tiny">{formatProgress(quest.progress)} / {formatProgress(quest.target)}</T>
          <T variant="tiny">{timeLeftLabel(quest)}</T>
        </Row>
        {details && quest.adaptive ? <T variant="tiny" color={colors.lume} style={{ marginTop: space.xs }}>Set from your last two weeks</T> : null}
      </View>
      {/* Friends who finished it stay visible even when collapsed: it is the nudge. */}
      {quest.friendsDone?.total ? <FriendsDone players={quest.friendsDone.players} total={quest.friendsDone.total} /> : null}
      {done && onClaim ? (
        <Animated.View exiting={motion.exit}>
          <Button label={`Claim ${quest.reward.xp} XP`} onPress={onClaim} loading={claiming} small style={{ marginTop: compact ? space.sm : space.md }} />
        </Animated.View>
      ) : null}
      {action || (onSwap && details) ? (
        <Row gap={space.sm} style={{ marginTop: compact ? space.sm : space.md }}>
          {action ? <Button label={action.label} icon="plus" variant="secondary" small onPress={runAction!} style={{ flex: 1 }} /> : null}
          {onSwap && details ? <Button label="Swap" icon="refresh" variant="ghost" small onPress={onSwap} loading={swapping} /> : null}
        </Row>
      ) : null}
    </Card>
  );
}

/** "Ana finished this" · "Ana and Rui finished this" · "Ana and 4 others finished this". */
export function friendsDoneLine(players: PlayerCard[], total: number): string {
  const [first, second] = players;
  if (!first) return `${total} friend${total === 1 ? '' : 's'} finished this`;
  if (total === 1) return `${first.name} finished this`;
  if (total === 2 && second) return `${first.name} and ${second.name} finished this`;
  const others = total - 1;
  return `${first.name} and ${others} other${others === 1 ? '' : 's'} finished this`;
}

const FACE = 22;

/** Friends who already finished a quest: overlapping faces and one line, at any count. */
function FriendsDone({ players, total }: { players: PlayerCard[]; total: number }) {
  const line = friendsDoneLine(players, total);
  return (
    <View style={styles.friendsDone} accessible accessibilityLabel={trMaybe(line)}>
      <View style={{ flexDirection: 'row' }}>
        {players.map((p, i) => (
          <View key={p.userId} style={[styles.face, { marginLeft: i === 0 ? 0 : -FACE / 3, zIndex: players.length - i }]}>
            <Avatar photoUrl={p.photoUrl} appearance={p.appearance} raceKey={p.raceKey} size={FACE} />
          </View>
        ))}
      </View>
      <T variant="tiny" numberOfLines={1} style={{ flex: 1 }}>{line}</T>
    </View>
  );
}

export function CollectiveQuestCard({ quest, compact }: { quest: CollectiveQuest; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const details = !compact || open;
  return (
    <Card style={{ marginBottom: compact ? space.sm : space.md }} accent={quest.completed ? colors.gold : undefined}>
      <Pressable disabled={!compact} onPress={() => setOpen((v) => !v)} accessibilityRole={compact ? 'button' : undefined} accessibilityState={compact ? { expanded: open } : undefined} accessibilityHint={compact ? trMaybe('Shows the details') : undefined}>
      <Row align="flex-start">
        <View style={{ flex: 1 }}>
          <Row gap={space.xs}><Icon name={quest.scope === 'guild' ? 'banner' : 'users'} size={14} color={colors.lume} /><T variant="label" color={colors.lume} numberOfLines={1} style={{ flexShrink: 1 }}>{quest.scope === 'guild' ? (quest.guild ? `Guild quest · ${quest.guild.name}` : 'Guild quest') : 'Realm event'}</T></Row>
          <T variant={compact ? 'bodyStrong' : 'heading'} style={{ marginTop: 2 }} numberOfLines={details ? undefined : 1}>{quest.title}</T>
          {details ? <T variant="small" style={{ marginTop: 2 }}>{quest.description}</T> : null}
        </View>
        <Pill label={`${quest.reward.xp} XP`} color={colors.gold} />
      </Row>
      </Pressable>
      <View style={{ marginTop: compact ? space.sm : space.md }}>
        <ProgressBar value={quest.progress} max={quest.target} color={quest.completed ? colors.gold : colors.lume} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
          <T variant="tiny">{formatNumber(Math.round(quest.progress))} / {formatNumber(quest.target)} · {quest.contributors} contributing</T>
          <T variant="tiny">You: {formatProgress(quest.myContribution)}</T>
        </Row>
      </View>
    </Card>
  );
}

// ───────────────────────── Activities ─────────────────────────

export function activitySummary(a: Activity, units?: UnitPrefs): string {
  const parts: string[] = [];
  const m = a.metrics ?? {};
  if (m.distanceKm) parts.push(a.typeKey === 'swimming' && units ? formatSwim(m.distanceKm * 1000, units.swim) : units ? formatDistance(m.distanceKm, units.distance) : `${Math.round(m.distanceKm * 100) / 100} km`);
  if (a.durationSec > 0) parts.push(formatDuration(a.durationSec));
  if (a.typeKey === 'running' && m.distanceKm && a.durationSec) parts.push(formatPace(m.distanceKm, a.durationSec, units)!);
  if (a.sets?.length) parts.push(`${a.sets.length} sets`);
  if (m.waterMl) parts.push(`${m.waterMl} ml`);
  if (m.meals?.length) parts.push(`${m.meals.length} meal${m.meals.length === 1 ? '' : 's'}`);
  if (m.rounds) parts.push(`${m.rounds} rounds`);
  if (m.steps) parts.push(`${formatNumber(Math.round(m.steps))} steps`);
  if (m.label && !['nutrition', 'hydration', 'steps'].includes(a.typeKey)) parts.unshift(m.label);
  return parts.join(' · ') || 'Logged';
}

export function ActivityRow({ activity, showDate = true }: { activity: Activity; showDate?: boolean }) {
  const type = getActivityType(activity.typeKey);
  const flagged = activity.status === 'flagged';
  const units = useUnits();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${type?.name ?? activity.typeKey}, ${activitySummary(activity, units)}`)} onPress={() => router.push(`/activities/${activity.id}`)} style={({ pressed }) => [styles.activity, pressed ? { opacity: 0.7 } : null]}>
      <View style={[styles.activityIcon, flagged ? { borderColor: colors.warning } : null]}>
        <Icon name={activityIcon(activity.typeKey)} size={19} color={flagged ? colors.warning : colors.textMuted} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>{type?.name ?? activity.typeKey}</T>
        <T variant="small" numberOfLines={1}>{activitySummary(activity, units)}</T>
        <T variant="tiny" numberOfLines={1}>
          {showDate ? `${formatDate(activity.startedAt)} · ` : ''}{formatTime(activity.startedAt)}
          {activity.source !== 'manual' ? ` · ${sourceLabel[activity.source]}` : ''}
          {flagged ? ' · Held for review' : ''}
        </T>
      </View>
      {activity.xp !== undefined ? <T variant="small" color={activity.xp > 0 ? colors.gold : colors.textFaint}>{activity.xp > 0 ? `+${activity.xp}` : '0'} XP</T> : null}
      <Icon name="chevronRight" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

// ───────────────────────── Players ─────────────────────────

export function PlayerRow({ player, right, onPress, position, highlight }: { player: PlayerCard; right?: React.ReactNode; onPress?: () => void; position?: number; highlight?: boolean }) {
  const go = onPress ?? (() => router.push(`/players/${player.userId}`));
  return (
    <Pressable accessibilityRole={containerRole} accessibilityLabel={trMaybe(`${player.name}, ${rankName(player.rankKey, player.rankName)}, level ${player.level}`)} onPress={go} style={({ pressed }) => [styles.player, highlight ? { backgroundColor: colors.goldSoft, borderRadius: radius.md } : null, pressed ? { opacity: 0.7 } : null]}>
      {position !== undefined ? <T variant="numberSmall" color={position <= 3 ? colors.gold : colors.textMuted} style={{ width: 30, textAlign: 'center' }}>{position}</T> : null}
      <Avatar photoUrl={player.photoUrl} appearance={player.appearance} raceKey={player.raceKey} size={40} />
      <View style={{ flex: 1 }}>
        <Row gap={space.xs}>
          <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{player.name}</T>
          {player.guild ? <T variant="tiny" color={colors.lume}>[{player.guild.tag}]</T> : null}
        </Row>
        <T variant="tiny" color={player.rankColor} numberOfLines={1}>{rankName(player.rankKey, player.rankName)} · Lv {player.level} · {raceName(player.raceKey, player.raceName)}{player.classKey ? ` · ${className(player.classKey, player.className)}` : ''}</T>
      </View>
      {right ?? <Icon name="chevronRight" size={16} color={colors.textFaint} />}
    </Pressable>
  );
}

export function RankBadge({ rankKey, size = 44 }: { rankKey: string; size?: number }) {
  const rank = getRank(rankKey);
  return (
    <Row gap={space.sm}>
      <RankArtwork rankKey={rankKey} size={size} />
      <View>
        <T variant="heading" color={rank?.color}>{rank?.name ?? rankKey}</T>
        <T variant="tiny">{rank?.epithet}</T>
      </View>
    </Row>
  );
}

/** A big number with a label under it (power ratings, counters). */
export function Stat({ label, value, color = colors.text, onPress, hint }: { label: string; value: string | number; color?: string; onPress?: () => void; hint?: string }) {
  const body = (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <T variant="numberSmall" color={color}>{typeof value === 'number' ? formatNumber(value) : value}</T>
      <T variant="label" center>{label}</T>
      {hint ? <T variant="tiny" center>{hint}</T> : null}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${label}: ${value}`)} onPress={onPress} style={{ flex: 1 }}>{body}</Pressable> : body;
}

export { formatClock };

const styles = StyleSheet.create({
  friendsDone: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  face: { borderRadius: FACE / 2 + 2, borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.surface },
  attribute: { paddingVertical: space.md },
  activity: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  activityIcon: { width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent', backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.xs, minHeight: 56 },
});

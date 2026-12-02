import { XP_RULES } from '@ascensis/engine';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { Progress } from '@/api/types';
import type { XpDayMeter, XpExplanation } from '@/api/training';
import { Icon, ProgressBar, Row, T, containerRole } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { t, tr } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

/**
 * What a log earned, read at a glance: the XP, the level bar moving from where
 * it was to where it is now, today's training-XP meter, and the power change
 * with its direction. It is the payoff of the screen, so it sits above the
 * share card instead of inside it.
 */
export function LogReward({ progress, explanation, day, training = false, framed = true }: { progress: Progress; explanation?: XpExplanation; day?: XpDayMeter; /** A training session: the day's session multiplier applies to it. */ training?: boolean; /** Draw its own card; off when it already sits inside one. */ framed?: boolean }) {
  const gained = progress.xp.gained;
  const level = progress.level;
  const leveledUp = progress.events.some((e) => e.type === 'level_up');
  const maxed = level.xpForNextLevel <= 0;
  // Where the bar was before this entry: on the same level, unless this entry crossed into a new one.
  const fromRatio = !maxed && !leveledUp && level.xpIntoLevel >= gained ? (level.xpIntoLevel - gained) / level.xpForNextLevel : 0;
  const toRatio = maxed ? 1 : level.progress;

  const powerDelta = progress.power.after - progress.power.before;
  const capped = day ? day.activity.earned >= day.activity.cap : false;
  const lifestyleLeft = day ? Math.max(0, day.lifestyle.cap - day.lifestyle.earned) : 0;
  // A second session in a day is paid at a share of the rate: say so, or a smaller number than last time looks like a bug.
  const m = XP_RULES.sessionMultipliers;
  const paidAt = training && day && day.trainingSessions > 0 ? m[Math.min(day.trainingSessions - 1, m.length - 1)]! : 1;

  return (
    <View style={framed ? { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, marginBottom: space.md } : { alignSelf: 'stretch', marginTop: space.md }}>
      {/* The XP and what it was for. */}
      <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <T variant="number" color={gained > 0 ? colors.gold : colors.textMuted}>
          {gained > 0 ? '+' : ''}{formatNumber(gained)} XP
        </T>
        <T variant="label" style={{ marginBottom: space.sm }}>{maxed ? t('a.form.maxLevel') : tr('Level {0}', { 0: level.level })}</T>
      </Row>
      {/* What it was for, or why it earned nothing: right under the number it explains. */}
      {explanation?.reason ? <T variant="small" color={gained > 0 ? colors.textMuted : colors.text}>{explanation.reason}</T> : null}
      {gained > 0 && paidAt > 0 && paidAt < 1 ? <T variant="tiny" style={{ marginTop: 2 }}>{t('a.form.paidAt', { pct: Math.round(paidAt * 100), n: day!.trainingSessions })}</T> : null}

      {/* The level bar, played from before to after. */}
      {!maxed ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={toRatio} max={1} from={fromRatio} height={8} />
          <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
            <T variant="tiny" color={leveledUp ? colors.gold : colors.textFaint}>
              {leveledUp ? t('a.form.levelReached', { level: level.level }) : `${formatNumber(level.xpIntoLevel)} / ${formatNumber(level.xpForNextLevel)} XP`}
            </T>
            <T variant="tiny">{t('a.form.toNext', { xp: formatNumber(Math.max(0, level.xpForNextLevel - level.xpIntoLevel)), level: level.level + 1 })}</T>
          </Row>
        </View>
      ) : null}

      {/* Today's XP meter for the kind of entry this was, and a word on the next one. */}
      {day && training ? (
        <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line }}>
          <T variant="small" color={colors.text}>{t('a.form.dayMeter', { earned: formatNumber(day.activity.earned), cap: formatNumber(day.activity.cap) })}</T>
          <View style={{ marginTop: space.xs }}>
            <ProgressBar value={day.activity.earned} max={day.activity.cap} color={colors.lume} />
          </View>
          {capped ? (
            <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.form.dayCapped', { left: lifestyleLeft })}</T>
          ) : day.nextSessionMultiplier < 1 ? (
            <T variant="tiny" style={{ marginTop: space.xs }}>{day.nextSessionMultiplier > 0 ? t('a.form.nextSession', { pct: Math.round(day.nextSessionMultiplier * 100) }) : t('a.form.nextSessionNone')}</T>
          ) : null}
        </View>
      ) : day ? (
        <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line }}>
          <T variant="tiny">{t('a.form.xpDay', { a: formatNumber(day.activity.earned), acap: formatNumber(day.activity.cap), l: formatNumber(day.lifestyle.earned), lcap: formatNumber(day.lifestyle.cap) })}</T>
        </View>
      ) : null}

      {/* Power, with its direction. A dip is explained, not dressed up as a reward. */}
      {powerDelta !== 0 ? (
        <Pressable
          accessibilityRole={containerRole}
          accessibilityHint={powerDelta < 0 ? t('a.form.powerWhy') : undefined}
          onPress={() => router.push(powerDelta < 0 ? '/history' : '/power')}
          style={({ pressed }) => ({ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1, minHeight: 44 })}
        >
          <Row gap={space.sm}>
            <Icon name="bolt" size={18} color={powerDelta > 0 ? colors.success : colors.textMuted} />
            <View style={{ flex: 1 }}>
              <T variant="small" color={colors.text}>{powerDelta > 0 ? t('a.form.powerUp') : t('a.form.powerDown')}</T>
              <T variant="tiny">{formatNumber(progress.power.before)} → {formatNumber(progress.power.after)}</T>
            </View>
            <T variant="bodyStrong" color={powerDelta > 0 ? colors.success : colors.textMuted}>
              {powerDelta > 0 ? '▲' : '▼'} {formatNumber(Math.abs(powerDelta))}
            </T>
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </Row>
          {powerDelta < 0 ? <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.form.powerWhy')}</T> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

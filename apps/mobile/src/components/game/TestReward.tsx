import { getRank, POTENTIAL_CONFIG, testRewardPreview, XP_RULES, type RewardPreview } from '@ascensis/engine';
import { View } from 'react-native';
import { useAssessmentCatalog, useOverview } from '@/api/hooks';
import type { Overview, Progress } from '@/api/types';
import { Card, Icon, Row, T } from '@/components/ui';
import type { IconName } from '@/components/ui/Icon';
import { useT } from '@/lib/i18n';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

/**
 * What a test is worth, shown before it is taken (R3 in
 * docs/ASSESSMENT_ENGAGEMENT_AUDIT.md), and what it changed, shown after.
 * The numbers come from the engine's `testRewardPreview`, so they follow the
 * same XP, rank and potential rules the server applies.
 */

const rankName = (key: string, fallback: string) => getRank(key)?.name ?? fallback;

/** The preview for one test, or null until the overview and catalogue have loaded. */
export function useRewardPreview(typeKey: string): RewardPreview | null {
  const overview = useOverview().data;
  const catalog = useAssessmentCatalog().data;
  if (!overview || !catalog) return null;
  const entry = catalog.types.find((x) => x.key === typeKey);
  return testRewardPreview({
    typeKey,
    now: new Date().toISOString(),
    // Older API builds do not send lastXpAt: the latest result is the closest stand-in.
    lastPaidAt: entry?.lastXpAt !== undefined ? entry.lastXpAt : (entry?.latest?.measuredAt ?? null),
    paidToday: catalog.xpPaidToday ?? 0,
    attributes: overview.attributes,
    nextRank: overview.rank.next,
    alreadyStandardized: entry?.standardizedOnRecord ?? false,
  });
}

function Line({ icon, text, color = colors.text }: { icon: IconName; text: string; color?: string }) {
  return (
    <Row gap={space.sm} style={{ marginTop: space.sm }}>
      <Icon name={icon} size={16} color={color} />
      <T variant="small" color={color} style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}

/** "What you get": XP, the attributes it fills in, the rank gate, potential. */
export function WhatYouGet({ typeKey }: { typeKey: string }) {
  const { t } = useT();
  const preview = useRewardPreview(typeKey);
  const overview = useOverview().data;
  if (!preview || !overview) return null;
  const assessedCore = overview.attributes.filter((a) => a.layer === 'core' && a.current !== null).length;
  const potentialBefore = Math.max(0, POTENTIAL_CONFIG.minAssessedForBand - assessedCore);
  const gate = preview.rankGate;

  return (
    <Card style={{ marginTop: space.md }}>
      <T variant="label" color={colors.gold}>{t('a.asm.get')}</T>
      {preview.xp > 0 ? (
        <Line icon="star" color={colors.gold} text={t('a.asm.getXp', { xp: preview.xp })} />
      ) : preview.xpInDays !== null ? (
        <Line icon="clock" color={colors.textMuted} text={t('a.asm.getXpIn', { days: preview.xpInDays })} />
      ) : (
        <Line icon="clock" color={colors.textMuted} text={t('a.asm.getXpCap', { max: XP_RULES.assessment.maxPerDay })} />
      )}
      {preview.attributes.map((a) => (
        <Line
          key={a.key}
          icon={a.current === null ? 'lock' : 'bolt'}
          text={a.current === null ? t('a.asm.getUnlock', { name: a.name }) : t('a.asm.getUpdate', { name: a.name, value: Math.round(a.current) })}
        />
      ))}
      {gate ? (
        <Line
          icon="crest"
          text={gate.counts
            ? t('a.asm.getRank', { rank: rankName(gate.rankKey, gate.name), have: gate.have, need: gate.need })
            : t('a.asm.getRankHave', { rank: rankName(gate.rankKey, gate.name) })}
        />
      ) : null}
      {potentialBefore > 0 ? (
        <Line
          icon="sparkle"
          color={colors.lume}
          text={preview.potentialLeft === 0
            ? t('a.asm.getPotential')
            : preview.potentialLeft === 1 ? t('a.asm.getPotentialLeftOne') : t('a.asm.getPotentialLeft', { count: preview.potentialLeft })}
        />
      ) : null}
    </Card>
  );
}

/**
 * After a result: the attributes it changed (from the overview captured when
 * the athlete pressed Record, against the refreshed one), a rank-up, then power.
 */
export function TestChanges({ typeKey, before, progress }: { typeKey: string; before: Overview['attributes'] | null; progress: Progress }) {
  const { t } = useT();
  const after = useOverview().data?.attributes;
  const preview = useRewardPreview(typeKey);
  const keys = new Set(preview?.attributes.map((a) => a.key) ?? []);
  const changed = before && after
    ? after
      .filter((a) => keys.has(a.key))
      .map((a) => ({ a, was: before.find((b) => b.key === a.key)?.current ?? null }))
      .filter(({ a, was }) => a.current !== null && (was === null || Math.round(was) !== Math.round(a.current)))
    : [];
  const rankUp = progress.rank.after !== progress.rank.before ? progress.rank.after : null;
  const powerMoved = progress.power.after !== progress.power.before;
  if (!changed.length && !rankUp && !powerMoved) return null;

  return (
    <Card accent={colors.success} style={{ marginTop: space.md }}>
      {changed.map(({ a, was }) => (
        <T key={a.key} variant="heading" style={{ marginTop: space.xxs }}>
          {t('a.asm.changed', { name: a.name, before: was === null ? '?' : Math.round(was), after: Math.round(a.current!) })}
        </T>
      ))}
      {rankUp ? <T variant="bodyStrong" color={getRank(rankUp)?.color ?? colors.gold} style={{ marginTop: space.sm }}>{t('a.asm.rankUp', { rank: rankName(rankUp, rankUp) })}</T> : null}
      {powerMoved ? (
        <View style={{ marginTop: space.sm }}>
          <T variant="small">{t('a.asm.power', { before: formatNumber(progress.power.before), after: formatNumber(progress.power.after) })}</T>
        </View>
      ) : null}
    </Card>
  );
}

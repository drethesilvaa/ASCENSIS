import { View } from 'react-native';
import { useHistory } from '@/api/hooks';
import { Async, Card, EmptyState, Icon, Row, Screen, T } from '@/components/ui';
import { formatNumber, relativeTime, titleCase } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

const TRIGGER: Record<string, string> = {
  character_created: 'Character created', activity_created: 'Activity logged', activity_updated: 'Activity edited', activity_deleted: 'Activity deleted', assessment_recorded: 'Assessment recorded',
  assessment_deleted: 'Result removed', milestone_recorded: 'Milestone recorded', quest_claimed: 'Quest claimed', daily_refresh: 'New day', health_sync: 'Health data synced',
  profile_updated: 'Profile updated', engine_upgraded: 'Rules updated', evolved: copy.historyEvolved, guild_joined: 'Joined a guild', rivalry_due: 'Rivalry settled',
};

const fmt = (v: number | null) => (v === null ? '—' : String(Math.round(v)));

/** The audit trail: every recalculation, what caused it, and what moved. */
export default function CalculationHistory() {
  const history = useHistory();
  return (
    <Screen title="Why my numbers changed" subtitle="Every recalculation of your character, newest first." back refreshing={history.isRefetching} onRefresh={() => void history.refetch()}>
      <Async query={history}>
        {({ runs }) => {
          const meaningful = runs.filter((r) => r.changes.length > 0);
          if (meaningful.length === 0) return <EmptyState icon="clock" title="Nothing has changed yet" body="When an activity, a test or an edit moves your attributes, power or XP, the reason is recorded here." />;
          return (
            <>
              {meaningful.map((run) => (
                <Card key={run.id} style={{ marginBottom: space.md }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T variant="heading" style={{ flex: 1 }}>{TRIGGER[run.trigger] ?? titleCase(run.trigger)}</T>
                    <T variant="tiny">{relativeTime(run.createdAt)}</T>
                  </Row>
                  <View style={{ marginTop: space.sm, gap: space.xs }}>
                    {run.changes.map((c, i) => {
                      if (c.kind === 'xp') {
                        const delta = c.to - c.from;
                        return <Row key={i}><Icon name="star" size={14} color={colors.gold} /><T variant="small" color={colors.text}>XP {formatNumber(c.from)} → {formatNumber(c.to)} ({delta > 0 ? '+' : ''}{formatNumber(delta)})</T></Row>;
                      }
                      if (c.kind === 'power') {
                        return <Row key={i}><Icon name="bolt" size={14} color={colors.gold} /><T variant="small" color={colors.text}>Overall power {c.overall.from === null ? '—' : formatNumber(c.overall.from)} → {formatNumber(c.overall.to)}</T></Row>;
                      }
                      return (
                        <Row key={i} align="flex-start">
                          <Icon name="sparkle" size={14} color={colors.lume} />
                          <T variant="small" color={colors.text} style={{ flex: 1 }}>
                            {c.name}: {fmt(c.current.from)} → {fmt(c.current.to)}
                            {c.peak.from !== c.peak.to ? ` · peak ${fmt(c.peak.from)} → ${fmt(c.peak.to)}` : ''}
                            {c.confidence.from !== c.confidence.to ? ` · ${c.confidence.from} → ${c.confidence.to}` : ''}
                          </T>
                        </Row>
                      );
                    })}
                  </View>
                  <T variant="tiny" style={{ marginTop: space.sm }}>Rules v{run.engineVersion}</T>
                </Card>
              ))}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

import { errorMessage } from '@/api/client';
import { useRunScheduler } from '@/api/staff';
import { Button, Card, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

export default function StaffScheduler() {
  const run = useRunScheduler();
  const result = run.data;
  return (
    <Screen title="Scheduler" subtitle="Refresh every athlete's progression now" back>
      <Notice>The scheduler already runs on its own. Running it by hand refreshes every character and settles rivalries that have ended. Only one run happens at a time, so a run that reports 0 athletes means another one was already in progress.</Notice>
      <Button label="Run now" icon="refresh" loading={run.isPending} onPress={() => run.mutate()} style={{ marginTop: space.lg }} />
      {run.error ? <Notice tone="danger">{errorMessage(run.error)}</Notice> : null}
      {result ? (
        <Card style={{ marginTop: space.lg }}>
          <T variant="heading">Run finished</T>
          <T variant="small" style={{ marginTop: space.xs }}>{`${result.athletes} athletes · ${result.refreshed} refreshed · ${result.failed} failed`}</T>
          {result.failed > 0 ? <T variant="tiny" style={{ marginTop: space.xs }}>Failures are logged on the server with the athlete id.</T> : null}
        </Card>
      ) : null}
    </Screen>
  );
}

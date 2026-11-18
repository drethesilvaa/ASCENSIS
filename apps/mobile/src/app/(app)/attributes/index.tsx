import { getRace } from '@ascensis/engine';
import { useOverview } from '@/api/hooks';
import { AttributesPanel } from '@/components/game/AttributesPanel';
import { Async, Screen } from '@/components/ui';

/** All of your attributes on one page, opened from your profile. */
export default function Attributes() {
  const overview = useOverview();
  return (
    <Screen title="My attributes" subtitle="Where you are now in every attribute. Tap one for its history and how it is measured." back refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>{(o) => <AttributesPanel overview={o} />}</Async>
    </Screen>
  );
}

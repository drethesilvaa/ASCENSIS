import { Image, Text, Column, Row } from '@expo/ui/jetpack-compose';
import { createWidget } from 'expo-widgets';
import { background, cornerRadius, paddingAll, size } from '@expo/ui/jetpack-compose/modifiers';
export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  setCount: number;
  logoUri?: string;
  /** Labels in the app's language: the widget runs in its own process and cannot translate. */
  liveLabel?: string;
  setsLabel?: string;
};

const ActivityWidget = (props: ActivityWidgetProps) => {
  'widget';
  // Colours are pinned: the system's default text colour follows dark mode and would vanish on this light card.
  return (
    <Column modifiers={[background('#F0EDF4'), cornerRadius(20), paddingAll(16)]}>
      <Row>
        {props.logoUri ? <Image source={{ uri: props.logoUri }} modifiers={[size(32, 32)]} contentDescription="Ascensis logo" /> : null}
        <Column modifiers={[paddingAll(4)]}>
          <Text color="#1B1A24">{props.activityName.toUpperCase()}</Text>
          {/* Widget snapshots are static: elapsed time is read when the snapshot is taken. Kept inline because 'widget' functions are serialised on their own. */}
          {/* eslint-disable-next-line react-hooks/purity */}
          <Text color="#1B1A24">{Math.floor((Date.now() - props.startedAt) / 1000 / 60)}:{String(Math.floor((Date.now() - props.startedAt) / 1000) % 60).padStart(2, '0')}  {props.liveLabel ?? 'LIVE'}</Text>
        </Column>
      </Row>
      <Text color="#5E586C">{props.setCount} {props.setsLabel ?? 'SETS'}</Text>
    </Column>
  );
};

const Widget = createWidget<ActivityWidgetProps>('AscensisActivityWidget', ActivityWidget, { activityName: 'Activity', startedAt: Date.now(), setCount: 0 });

export function startActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function updateActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function endActivityWidget() {
  Widget.updateSnapshot({ activityName: 'Activity', startedAt: Date.now(), setCount: 0 });
}

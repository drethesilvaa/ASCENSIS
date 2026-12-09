import { Image, Text, Column, Row } from '@expo/ui/jetpack-compose';
import { createWidget } from 'expo-widgets';
import { background, border, cornerRadius, paddingAll, size } from '@expo/ui/jetpack-compose/modifiers';
export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  logoUri?: string;
  /**
   * Labels in the app's language, pre-formatted outside the widget: it runs in its own
   * process, cannot translate, and (per 'widget' serialisation) cannot call into app code.
   */
  liveLabel?: string;
  /** Sport-specific ("3 SETS", "5 ROUNDS", "4.2 km"), already formatted; omitted for sports with no secondary metric (e.g. yoga). */
  metricLabel?: string;
  /** e.g. "Started 14:32" — a snapshot is static, so a live elapsed clock would read as frozen. */
  startedAtLabel?: string;
};

const ActivityWidget = (props: ActivityWidgetProps) => {
  'widget';
  return (
    <Column modifiers={[background('#0B0D14'), border(0.5, '#262A36'), cornerRadius(20), paddingAll(16)]}>
      <Row>
        {props.logoUri ? <Image source={{ uri: props.logoUri }} modifiers={[size(26, 26)]} contentDescription="Ascensis logo" /> : null}
        <Column modifiers={[paddingAll(4)]}>
          <Text color="#EEEAF2" style={{ fontWeight: 'bold', fontSize: 12 }}>{props.activityName.toUpperCase()}</Text>
          <Text color="#F2C97F" style={{ fontWeight: 'bold', fontSize: 14 }}>{props.liveLabel ?? 'LIVE'}</Text>
        </Column>
      </Row>
      {props.metricLabel ? <Text color="#EEEAF2" style={{ fontWeight: 'bold', fontSize: 13 }}>{props.metricLabel}</Text> : null}
      <Text color="#B1A9BD" style={{ fontSize: 11 }}>{props.startedAtLabel ?? ''}</Text>
    </Column>
  );
};

const Widget = createWidget<ActivityWidgetProps>('AscensisActivityWidget', ActivityWidget, { activityName: 'Activity', startedAt: Date.now() });

export function startActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function updateActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function endActivityWidget() {
  Widget.updateSnapshot({ activityName: 'Activity', startedAt: Date.now() });
}

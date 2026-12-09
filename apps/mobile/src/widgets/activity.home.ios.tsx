import { Image, Text, HStack, VStack } from '@expo/ui/swift-ui';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { containerBackground, font, foregroundStyle, frame, padding, resizable } from '@expo/ui/swift-ui/modifiers';
import type { ActivityWidgetProps } from './activity.ios';

const ActivityHomeWidget = (props: ActivityWidgetProps, _environment: WidgetEnvironment) => {
  'widget';
  return (
    <VStack modifiers={[containerBackground('#0B0D14', 'widget'), padding({ all: 16 })]}>
      <HStack spacing={10}>
        {props.logoUri ? <Image uiImage={props.logoUri} modifiers={[resizable(), frame({ width: 34, height: 34 })]} /> : <Image systemName="mountain.2.fill" size={28} color="#F2C97F" />}
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#EEEAF2')]}>{props.activityName.toUpperCase()}</Text>
          <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle('#EEEAF2')]}>{props.liveLabel ?? 'LIVE'}</Text>
        </VStack>
      </HStack>
      {props.metricLabel ? <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#B1A9BD')]}>{props.metricLabel}</Text> : null}
    </VStack>
  );
};

const Widget = createWidget<ActivityWidgetProps>('AscensisActivityWidget', ActivityHomeWidget, { activityName: 'Activity', startedAt: Date.now() });

export function startActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function updateActivityWidget(props: ActivityWidgetProps) {
  Widget.updateSnapshot(props);
}

export function endActivityWidget() {
  Widget.updateSnapshot({ activityName: 'Activity', startedAt: Date.now() });
}

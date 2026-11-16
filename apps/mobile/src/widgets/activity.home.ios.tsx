import { Image, Text, HStack, VStack } from '@expo/ui/swift-ui';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import type { ActivityWidgetProps } from './activity.ios';

const ActivityHomeWidget = (props: ActivityWidgetProps, _environment: WidgetEnvironment) => {
  'widget';
  return (
    <VStack modifiers={[containerBackground('#F4F0E9', 'widget'), padding({ all: 16 })]}>
      <HStack spacing={10}>
        {props.logoUri ? <Image uiImage={props.logoUri} size={34} /> : <Image systemName="mountain.2.fill" size={28} color="#A87945" />}
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#2B2A27')]}>{props.activityName.toUpperCase()}</Text>
          <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle('#2B2A27')]}>LIVE</Text>
        </VStack>
      </HStack>
      <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#6E6A63')]}>{props.setCount} SETS</Text>
    </VStack>
  );
};

export default createWidget<ActivityWidgetProps>('AscensisActivityWidget', ActivityHomeWidget, { activityName: 'Activity', startedAt: Date.now(), setCount: 0 });

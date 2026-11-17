import { Image, Text, HStack, VStack } from '@expo/ui/swift-ui';
import { createLiveActivity, type LiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import { containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';

export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  setCount: number;
  logoUri?: string;
};

function ActivityLayout(props: ActivityWidgetProps, environment: LiveActivityEnvironment) {
  'widget';
  const accent = environment.isLuminanceReduced ? '#D8D0C5' : '#A87945';
  const logo = props.logoUri ? <Image uiImage={props.logoUri} size={28} /> : <Image systemName="mountain.2.fill" size={24} color={accent} />;
  const timer = <Text dateStyle="timer" timerInterval={{ lower: new Date(props.startedAt), upper: new Date(8640000000000000) }} countsDown={false} modifiers={[font({ weight: 'bold', size: 22 }), foregroundStyle('#2B2A27')]} />;
  const summary = (
    <HStack spacing={8} modifiers={[padding({ horizontal: 12, vertical: 10 })]}>
      {logo}
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#2B2A27')]}>{props.activityName.toUpperCase()}</Text>
        <HStack spacing={8}>
          {timer}
          <Text modifiers={[font({ weight: 'bold', size: 11 }), foregroundStyle(accent)]}>LIVE</Text>
        </HStack>
      </VStack>
    </HStack>
  );
  const sets = <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle('#2B2A27')]}>{props.setCount} SETS</Text>;

  return {
    banner: <VStack modifiers={[containerBackground('#F4F0E9', 'widget'), padding({ all: 12 })]}>{summary}{sets}</VStack>,
    bannerSmall: summary,
    compactLeading: logo,
    compactTrailing: timer,
    minimal: logo,
    expandedLeading: logo,
    expandedTrailing: <VStack alignment="trailing" spacing={2}>{timer}<Text modifiers={[font({ weight: 'bold', size: 11 }), foregroundStyle(accent)]}>LIVE</Text></VStack>,
    expandedBottom: <HStack spacing={8} modifiers={[padding({ top: 8 })]}>{sets}<Text modifiers={[foregroundStyle('#6E6A63')]}>RETURN TO SESSION</Text></HStack>,
  };
}

const ActivityLiveActivity = createLiveActivity<ActivityWidgetProps>('AscensisActivity', ActivityLayout);
let instance: LiveActivity<ActivityWidgetProps> | null = null;

function currentInstance() {
  if (!instance) instance = ActivityLiveActivity.getInstances()[0] ?? null;
  return instance;
}

export function startActivityWidget(props: ActivityWidgetProps) {
  instance = ActivityLiveActivity.start(props, 'ascensis://start');
}

export function updateActivityWidget(props: ActivityWidgetProps) {
  void currentInstance()?.update(props);
}

export function endActivityWidget() {
  void currentInstance()?.end('immediate');
  instance = null;
}

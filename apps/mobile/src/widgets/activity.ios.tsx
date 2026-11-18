import { Image, Text, HStack, VStack } from '@expo/ui/swift-ui';
import { createLiveActivity, type LiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import { activityBackgroundTint, containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';

export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  setCount: number;
  logoUri?: string;
};

function ActivityLayout(props: ActivityWidgetProps, environment: LiveActivityEnvironment) {
  'widget';
  const accent = environment.isLuminanceReduced ? '#E2B978' : '#D9A35F';
  const text = '#FFFFFF';
  const secondary = '#B8B8BD';
  // ActivityKit's live renderer cannot reliably load file-backed images from
  // the shared widget directory. A native symbol avoids the gray error view.
  const logo = <Image systemName="mountain.2.fill" size={18} color={accent} />;
  const timer = <Text dateStyle="timer" timerInterval={{ lower: new Date(props.startedAt), upper: new Date(8640000000000000) }} countsDown={false} modifiers={[font({ weight: 'bold', size: 22 }), foregroundStyle(text)]} />;
  const summary = (
    <HStack spacing={8} modifiers={[padding({ horizontal: 12, vertical: 10 }), activityBackgroundTint('#171717')]}>
      {logo}
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ weight: 'bold', size: 12 }), foregroundStyle(text)]}>{props.activityName.toUpperCase()}</Text>
        <HStack spacing={8}>
          {timer}
          <Text modifiers={[font({ weight: 'bold', size: 10 }), foregroundStyle(accent)]}>LIVE</Text>
        </HStack>
      </VStack>
    </HStack>
  );
  const sets = <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle(text)]}>{props.setCount} SETS</Text>;

  return {
    banner: <VStack modifiers={[containerBackground('#F4F0E9', 'widget'), padding({ all: 12 })]}>{summary}{sets}</VStack>,
    bannerSmall: summary,
    compactLeading: logo,
    compactTrailing: timer,
    minimal: logo,
    expandedLeading: logo,
    expandedTrailing: <VStack alignment="trailing" spacing={2}>{timer}<Text modifiers={[font({ weight: 'bold', size: 10 }), foregroundStyle(accent)]}>LIVE</Text></VStack>,
    expandedBottom: <HStack spacing={8} modifiers={[padding({ top: 8 }), activityBackgroundTint('#171717')]}>{sets}<Text modifiers={[font({ weight: 'medium', size: 11 }), foregroundStyle(secondary)]}>SESSION IN PROGRESS</Text></HStack>,
  };
}

// This must match the `name` in app.json's expo-widgets configuration.
// If these differ, ActivityKit starts no activity because the extension
// cannot resolve the registered layout.
const ActivityLiveActivity = createLiveActivity<ActivityWidgetProps>('AscensisActivityWidget', ActivityLayout);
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

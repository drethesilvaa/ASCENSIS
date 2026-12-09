import { Image, Text, HStack, VStack } from '@expo/ui/swift-ui';
import { createLiveActivity, type LiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import { activityBackgroundTint, containerBackground, font, foregroundStyle, frame, padding, resizable } from '@expo/ui/swift-ui/modifiers';

export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  logoUri?: string;
  /** Labels in the app's language: the widget runs in its own process and cannot translate. */
  liveLabel?: string;
  /** Sport-specific ("3 SETS", "5 ROUNDS", "4.2 km"), already formatted; omitted for sports with no secondary metric (e.g. yoga). */
  metricLabel?: string;
  progressLabel?: string;
};

function ActivityLayout(props: ActivityWidgetProps, environment: LiveActivityEnvironment) {
  'widget';
  const accent = environment.isLuminanceReduced ? '#F6D69D' : '#F2C97F';
  const text = '#FFFFFF';
  const secondary = '#B1A9BD';
  const logo = props.logoUri ? <Image uiImage={props.logoUri} modifiers={[resizable(), frame({ width: 18, height: 18 })]} /> : <Image systemName="mountain.2.fill" size={18} color={accent} />;
  const timer = <Text dateStyle="timer" timerInterval={{ lower: new Date(props.startedAt), upper: new Date(8640000000000000) }} countsDown={false} modifiers={[font({ weight: 'bold', size: 22 }), foregroundStyle(text)]} />;
  const summary = (
    <HStack spacing={8} modifiers={[padding({ horizontal: 12, vertical: 10 }), activityBackgroundTint('#0B0D14')]}>
      {logo}
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ weight: 'bold', size: 12 }), foregroundStyle(text)]}>{props.activityName.toUpperCase()}</Text>
        <HStack spacing={8}>
          {timer}
          <Text modifiers={[font({ weight: 'bold', size: 10 }), foregroundStyle(accent)]}>{props.liveLabel ?? 'LIVE'}</Text>
        </HStack>
      </VStack>
    </HStack>
  );
  const metric = props.metricLabel ? <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle(text)]}>{props.metricLabel}</Text> : null;

  return {
    banner: <VStack modifiers={[containerBackground('#0B0D14', 'widget'), padding({ all: 12 })]}>{summary}{metric}</VStack>,
    bannerSmall: summary,
    compactLeading: logo,
    compactTrailing: timer,
    minimal: logo,
    expandedLeading: logo,
    expandedTrailing: <VStack alignment="trailing" spacing={2}>{timer}<Text modifiers={[font({ weight: 'bold', size: 10 }), foregroundStyle(accent)]}>{props.liveLabel ?? 'LIVE'}</Text></VStack>,
    expandedBottom: <HStack spacing={8} modifiers={[padding({ top: 8 }), activityBackgroundTint('#0B0D14')]}>{metric}<Text modifiers={[font({ weight: 'medium', size: 11 }), foregroundStyle(secondary)]}>{props.progressLabel ?? 'SESSION IN PROGRESS'}</Text></HStack>,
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

// iOS can end an activity behind the app's back (swiped off the Lock Screen,
// system time limit), so the cached instance may point at one that no longer
// exists. Its update/end then reject with "Can't find live activity"; that is
// expected, so drop the stale handle instead of leaving the rejection unhandled.
export function updateActivityWidget(props: ActivityWidgetProps) {
  const target = currentInstance();
  target?.update(props).catch(() => {
    if (instance === target) instance = null;
  });
}

export function endActivityWidget() {
  // End every activity iOS still knows about, not just the cached handle.
  const live = new Set([instance, ...ActivityLiveActivity.getInstances()].filter((a): a is LiveActivity<ActivityWidgetProps> => a !== null));
  instance = null;
  for (const activity of live) activity.end('immediate').catch(() => {});
}

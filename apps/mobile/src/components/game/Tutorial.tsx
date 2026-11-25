import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useActivities } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Button, Icon, motion, ProgressBar, Row, T, useLinger, type IconName } from '@/components/ui';
import { copy, isReality } from '@/edition';
import { useTutorial } from '@/stores/tutorial';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** Bump the suffix to show the tutorial to everyone again after it changes. */
const SEEN_KEY = 'ascensis.tutorial-seen.v1';

type Step = {
  /** Short section name shown above the title, so the tour reads in chapters. */
  chapter: string;
  icon: IconName;
  title: string;
  body: string;
  /** Up to three short details. Keep each to one line of meaning. */
  points?: string[];
};

const STEPS: Step[] = [
  // ── Basics ──
  {
    chapter: 'Basics',
    icon: 'mountain',
    title: isReality ? 'Welcome to Ascensis' : 'Welcome, climber',
    body: isReality
      ? 'Ascensis turns your real training into an athlete profile you can measure and improve.'
      : 'Ascensis turns your real training into a character that grows with you.',
    points: [
      'Everything starts empty.',
      'You get credit for what you log and test, not for what you say you can do.',
      'This tour takes about a minute.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'plus',
    title: 'The + button',
    body: 'The round button in the middle of the bottom bar. It is how you add anything.',
    points: [
      'Log: record something you already did.',
      'Start live: time an activity while you do it.',
      'While a live activity runs, the button turns gold. Tap it to go back.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'check',
    title: 'What you can log',
    body: 'Activities are grouped in three lists, with a search at the top.',
    points: [
      'Training: runs, lifts, rides, swims and more.',
      'Sports: the games and disciplines you play.',
      'Rest and fuel: sleep, meals, water, recovery and daily habits.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'heart',
    title: 'Connect your health app',
    body: 'Let your watch do the logging: Settings → Health data.',
    points: [
      'Works with Apple Health and Health Connect.',
      'A workout you also logged by hand is never counted twice.',
      'Imported data counts for more than a typed estimate, and less than a test.',
    ],
  },

  // ── Your numbers ──
  {
    chapter: 'Your numbers',
    icon: 'home',
    title: 'Home',
    body: 'Your main numbers at a glance.',
    points: [
      'Overall power and rank, at the top.',
      'Level and XP, and the XP you earned this week.',
      'Tap the bell for notifications and the gear for Settings.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'bolt',
    title: 'Overall power',
    body: 'One number that blends Physical, Specialization and Lifestyle.',
    points: [
      'Training more only counts when it shows up in results or steady habits.',
      'Tap the power card to see exactly how it is calculated.',
      'Potential shows where you are heading if your recent trend holds.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'star',
    title: 'Confidence',
    body: 'The label next to your power tells you how sure Ascensis is about it.',
    points: [
      'Not assessed → Provisional → Developing → Established.',
      'Repeat a test and its result becomes established.',
      'Character → Why my numbers changed explains every change.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'flame',
    title: 'Level and XP',
    body: 'Every activity you log earns XP. XP raises your level.',
    points: [
      'Your weekly chart on Home shows the XP you earned each day.',
      'Rest days are part of training. You lose nothing by taking one.',
      `Mind games, such as Sudoku, build Focus and earn a little XP. Today’s puzzles are on the ${copy.realmTab} tab, with your streak.`,
    ],
  },

  // ── Progress ──
  {
    chapter: 'Progress',
    icon: 'scroll',
    title: 'Quests',
    body: 'Small goals that change every day, week and month.',
    points: [
      'Finish one, then tap Claim to collect its XP.',
      'Milestones are long-term goals.',
      'Events and shared goals appear here too.',
    ],
  },
  {
    chapter: 'Progress',
    icon: 'ruler',
    title: 'Assessments',
    body: 'Standard tests that measure your attributes precisely: Character → Assessments.',
    points: [
      'A test counts for more than a normal log.',
      'Retake a test from time to time to keep your numbers up to date.',
      'Your best results are saved in Personal records.',
    ],
  },
  {
    chapter: 'Progress',
    icon: 'sword',
    title: isReality ? 'Classes and athlete profile' : 'Classes and evolution',
    body: 'Both are on the Character tab. Both come from how you train.',
    points: [
      'A class is offered when your measured attributes match it. You cannot simply pick one.',
      isReality
        ? 'Your athlete profile describes how you train. You can switch when you qualify for another.'
        : 'Evolution changes your form. No form is stronger than another, and no choice is final.',
    ],
  },

  // ── Together ──
  {
    chapter: 'Together',
    icon: 'banner',
    title: copy.realmTab,
    body: isReality ? 'Train with others, or compete with them.' : 'Climb with others, or test yourself against them.',
    points: [
      'Friends and guilds train together. Rivalries and leaderboards let you compete, only within your own bracket.',
      'Organisations: shared challenges for your club, team or school. Members see only group totals.',
      'Coaching: a coach, once verified by staff, confirms your competition results. They see your training only if you share it.',
    ],
  },

  // ── Finish ──
  {
    chapter: 'Good to know',
    icon: 'info',
    title: 'Take a break, come back',
    body: 'Two last things.',
    points: [
      'Need time off? Settings → Training preferences → Pause. Your results keep their confidence, and no one else can see that you are paused.',
      'To see this tour again: Settings → Help → App tutorial.',
    ],
  },
];

/**
 * Mounted once inside the signed-in app.
 * - Opens by itself once, for an athlete who has not logged anything yet.
 * - Opens again whenever useTutorial().show() is called (Settings → Help).
 * Tap the card or Next to move forward; Back and Skip are always there.
 */
export function Tutorial() {
  const open = useTutorial((s) => s.open);
  const show = useTutorial((s) => s.show);
  const close = useTutorial((s) => s.close);
  const settle = useTutorial((s) => s.settle);
  const activities = useActivities();
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    void getSecret(SEEN_KEY).then((value) => setSeen(!!value)).catch(() => setSeen(true));
  }, []);

  // Only brand-new athletes get it automatically; everyone else can open it from Settings.
  // Either way the decision is reported (settle), so the permissions sheet can follow.
  const loaded = activities.data !== undefined;
  const isNew = loaded && activities.data.items.length === 0;
  useEffect(() => {
    if (seen === null) return;
    if (!seen && isNew) show();
    else if (seen || loaded || activities.isError) settle();
  }, [seen, isNew, loaded, activities.isError, show, settle]);

  const finish = () => {
    close();
    setSeen(true);
    void setSecret(SEEN_KEY, new Date().toISOString()).catch(() => undefined);
  };

  // Mounted fresh on every opening, so it always starts from the first step; kept a moment after closing to fade out.
  const mounted = useLinger(open);
  return mounted ? <Steps visible={open} onFinish={finish} /> : null;
}

function Steps({ visible, onFinish: finish }: { visible: boolean; onFinish: () => void }) {
  const [[index, direction], setStep] = useState<[number, 1 | -1]>([0, 1]);
  const step = STEPS[index] ?? STEPS[0]!;
  const last = index === STEPS.length - 1;
  const go = (to: number) => setStep([to, to >= index ? 1 : -1]);
  const next = () => (last ? finish() : go(index + 1));
  const spoken = [step.title, step.body, ...(step.points ?? [])].join('. ');

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={finish} statusBarTranslucent>
      <View style={styles.overlay}>
        <Animated.View entering={motion.pop} style={styles.sheet}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label">{`${step.chapter} · ${index + 1} of ${STEPS.length}`}</T>
            {!last ? (
              <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Skip tutorial')} onPress={finish} hitSlop={12}>
                <T variant="small" color={colors.textMuted}>Skip</T>
              </Pressable>
            ) : null}
          </Row>

          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(spoken)} accessibilityHint={trMaybe(last ? 'Closes the tutorial' : 'Shows the next step')} onPress={next} style={styles.body}>
            {/* Each step slides in from the side it comes from. */}
            <Animated.View key={index} entering={(direction > 0 ? FadeInRight : FadeInLeft).duration(260)} style={{ alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={styles.iconBubble}>
              <Icon name={step.icon} size={30} color={colors.gold} />
            </View>
            <T variant="title" center>{step.title}</T>
            <T variant="small" center style={{ marginTop: space.sm }}>{step.body}</T>
            {step.points ? (
              <View style={styles.points}>
                {step.points.map((point) => (
                  <Row key={point} align="flex-start" gap={space.sm}>
                    <View style={styles.bullet} />
                    <T variant="small" color={colors.text} style={{ flex: 1 }}>{point}</T>
                  </Row>
                ))}
              </View>
            ) : null}
            {!last ? <T variant="tiny" center style={{ marginTop: space.lg }}>Tap to continue</T> : null}
            </Animated.View>
          </Pressable>

          {/* A thin progress line instead of dots: 13 steps would make a crowded row of dots. */}
          <View style={{ marginBottom: space.lg }}>
            <ProgressBar value={index + 1} max={STEPS.length} height={3} />
          </View>

          <Row>
            {index > 0 ? <Button label="Back" variant="ghost" onPress={() => go(index - 1)} style={{ flex: 1 }} /> : null}
            <Button label={last ? 'Got it' : 'Next'} onPress={next} style={{ flex: 1 }} />
          </Row>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
  body: { alignItems: 'center', paddingVertical: space.xl, minHeight: 360, justifyContent: 'center' },
  iconBubble: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  points: { alignSelf: 'stretch', marginTop: space.lg, gap: space.sm, backgroundColor: colors.surfaceRaised, borderRadius: radius.md, padding: space.md },
  bullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.gold, marginTop: 7 },
});

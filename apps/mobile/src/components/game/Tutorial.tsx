import { useEffect, useState } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useActivities } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Button, Icon, ProgressBar, Row, T, Toggle, useLinger, type IconName } from '@/components/ui';
import { copy, isReality } from '@/edition';
import { trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { healthProvider } from '@/services/health/provider';
import { analyticsAvailable, setAnalyticsConsent, track } from '@/services/monitoring';
import { PERMISSIONS_ASKED_KEY } from '@/services/permissionsAsked';
import { registerForPush } from '@/services/push';
import { useTutorial } from '@/stores/tutorial';
import { colors, radius, space } from '@/theme';
import { CONNECT_START, IntroConnect, type ConnectState } from './IntroConnect';
import { IntroCard, IntroPage, IntroRow, IntroTitle } from './introParts';

/** Bump the suffix to show the introduction to new athletes again after it changes. */
const SEEN_KEY = 'ascensis.tutorial-seen.v1';
const HERO = require('../../../assets/images/welcome-hero.jpg');

type PageId = 'welcome' | 'record' | 'numbers' | 'progress' | 'together' | 'connect' | 'finish';
// The browser has no health store to connect.
const PAGES: PageId[] = ['welcome', 'record', 'numbers', 'progress', 'together', ...(Platform.OS === 'web' ? [] : (['connect'] as const)), 'finish'];

/**
 * Mounted once inside the signed-in app: the introduction.
 * - Opens by itself once, for an athlete who has not logged anything yet.
 * - Opens again whenever useTutorial().show() is called (Settings → Help).
 * The full explanations live in Settings → Help → How Ascensis works.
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

  // Mounted fresh on every opening, so it always starts from the first page; kept a moment after closing to fade out.
  const mounted = useLinger(open);
  return mounted ? <Introduction visible={open} onFinish={finish} /> : null;
}

function Introduction({ visible, onFinish }: { visible: boolean; onFinish: () => void }) {
  const insets = useScreenInsets();
  const answered = useTutorial((s) => s.answerPermissions);
  const [[index, direction], setPage] = useState<[number, 1 | -1]>([0, 1]);
  const [connect, setConnect] = useState<ConnectState>(CONNECT_START);
  const updateConnect = (patch: Partial<ConnectState>) => setConnect((current) => ({ ...current, ...patch }));
  const phase = connect.phase;
  const [healthConnected, setHealthConnected] = useState(false);
  // The permission choices belong to the very first run; a replay from Settings only explains.
  const [firstRun, setFirstRun] = useState(false);
  const [notifications, setNotifications] = useState(true);
  // Analytics is opt-in (GDPR: consent must be an active choice).
  const [analytics, setAnalytics] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void getSecret(PERMISSIONS_ASKED_KEY).then((asked) => setFirstRun(!asked)).catch(() => undefined);
  }, []);

  const page = PAGES[index] ?? 'welcome';
  const go = (to: number) => setPage([to, to >= index ? 1 : -1]);
  const next = () => go(Math.min(index + 1, PAGES.length - 1));
  const back = () => {
    if (page === 'connect' && phase !== 'choose') updateConnect({ phase: phase === 'result' ? 'steps' : 'choose' });
    else go(index - 1);
  };
  // A first run still has choices to make on the last page, so skipping lands there.
  const skip = () => (firstRun ? go(PAGES.length - 1) : onFinish());

  const enter = async () => {
    if (firstRun) {
      setBusy(true);
      if (notifications) await registerForPush();
      if (analyticsAvailable) {
        await setAnalyticsConsent(analytics);
        track('permissions_prompt_answered', { answer: 'continued', notifications, health: healthConnected });
      }
      await setSecret(PERMISSIONS_ASKED_KEY, new Date().toISOString()).catch(() => undefined);
      answered();
      setBusy(false);
    }
    onFinish();
  };

  const nextButton = <Button label={index === 0 ? 'Start' : 'Next'} onPress={next} />;

  return (
    <Modal animationType="fade" visible={visible} onRequestClose={() => (busy ? undefined : index > 0 ? back() : onFinish())} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={[styles.top, { paddingTop: insets.top + space.md }, page === 'welcome' ? styles.topOverHero : null]}>
          <ProgressBar value={index + 1} max={PAGES.length} height={4} />
          <Row style={{ justifyContent: 'space-between' }}>
            {index > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Back')} onPress={back} disabled={busy} style={styles.topButton}>
                <Icon name="chevronLeft" color={colors.textMuted} />
              </Pressable>
            ) : <View style={styles.topButton} />}
            {page !== 'finish' ? (
              <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Skip introduction')} onPress={skip} style={[styles.topButton, { alignItems: 'flex-end' }]}>
                <T variant="body" color={page === 'welcome' ? '#FFFFFF' : colors.textMuted}>Skip</T>
              </Pressable>
            ) : null}
          </Row>
        </View>

        {/* Each page slides in from the side it comes from. */}
        <Animated.View key={`${page}-${page === 'connect' ? phase : ''}`} entering={(direction > 0 ? FadeInRight : FadeInLeft).duration(260)} style={{ flex: 1 }}>
          {page === 'welcome' ? (
            <IntroPage footer={nextButton} hero={<Hero />}>
              <IntroTitle large title={isReality ? 'Welcome to Ascensis' : 'Welcome, climber'} body={isReality ? 'Ascensis turns your real training into an athlete profile you can measure and improve.' : 'Ascensis turns your real training into a character that grows with you.'} />
              <IntroRow icon="mountain" title="It starts empty" body="It grows with what you log and test." />
              <IntroRow icon="star" title="Earned, never bought" body="Results count, not what you say you can do." />
            </IntroPage>
          ) : null}

          {page === 'record' ? (
            <IntroPage footer={nextButton}>
              <View style={styles.visual}>
                <Row style={{ alignSelf: 'stretch' }}>
                  <Tile icon="check" title="Log" body="Something you already did" />
                  <Tile icon="clock" title="Start live" body="Time it while you do it" />
                </Row>
                <View style={styles.plus}><Icon name="plus" size={34} color={colors.textInverse} /></View>
              </View>
              <IntroTitle title="Everything starts at +" body="The middle button. Training, sports, sleep, meals and habits." />
              <IntroRow icon="clock" title="While you are live" body="The button turns gold. Tap it to go back." />
            </IntroPage>
          ) : null}

          {page === 'numbers' ? (
            <IntroPage footer={nextButton}>
              <View style={styles.visual}>
                <T variant="label">Overall power · example</T>
                <T variant="display" color={colors.gold} style={styles.power}>1 225</T>
                <T variant="body" color={colors.lume}>Provisional</T>
              </View>
              <IntroTitle title="One number, three parts" body="Overall power blends Physical, Specialization and Lifestyle." />
              <IntroRow icon="star" title="Confidence" body="The label beside it says how sure Ascensis is. Repeat tests to confirm it." />
              <IntroRow icon="bolt" title="Level and XP" body="Every log earns XP. Rest days take nothing away." />
              <IntroRow icon="home" title="Home" body="Your power, rank, level and week, at a glance." />
            </IntroPage>
          ) : null}

          {page === 'progress' ? (
            <IntroPage footer={nextButton}>
              <IntroTitle title="There is always a next step" body="Small goals and tests that show what improved." />
              <IntroRow icon="scroll" title="Quests" body="Daily, weekly and monthly. Finish one and claim its XP." />
              <IntroRow icon="ruler" title="Assessments" body="Standard tests. They count for more than a normal log." />
              <IntroRow icon="trophy" title="Personal records" body="Your best results are kept." />
              <IntroRow icon="sword" title={isReality ? 'Classes and athlete profile' : 'Classes and evolution'} body="Unlocked by how you train." />
            </IntroPage>
          ) : null}

          {page === 'together' ? (
            <IntroPage footer={nextButton}>
              <IntroTitle title="Train with others" body={`Find it all on the ${copy.realmTab} tab.`} />
              <IntroRow icon="banner" title="Friends and guilds" body="Train together." />
              <IntroRow icon="swords" title="Rivalries and leaderboards" body="Compete, only within your own bracket." />
              <IntroRow icon="mountain" title="Organisations" body="Challenges for your club or school. Members see only group totals." />
              <IntroRow icon="check" title="Coaches" body="A coach sees your training only if you share it." />
            </IntroPage>
          ) : null}

          {page === 'connect' ? <IntroConnect state={connect} update={updateConnect} onDone={next} onConnected={() => setHealthConnected(true)} /> : null}

          {page === 'finish' ? (
            <IntroPage footer={<Button label="Enter Ascensis" loading={busy} onPress={() => void enter()} />}>
              <IntroTitle title={firstRun ? 'Last choices' : 'You are all set'} body={firstRun ? 'You can change all of this later in Settings.' : undefined} />
              {firstRun ? (
                <IntroCard>
                  <Toggle label="Notifications" description="Quests ready to claim, challenges and unlocks." value={notifications} onChange={setNotifications} />
                  {analyticsAvailable ? <Toggle label="Share usage analytics" description="Which screens you open, never your health data." value={analytics} onChange={setAnalytics} /> : null}
                </IntroCard>
              ) : null}
              <IntroRow icon="info" title="Come back any time" body="See this introduction again, and the full guide, in Settings → Help." />
              {healthProvider.key ? <IntroRow icon="link" title="Your workouts" body="Connect or check them in Settings → Health data." /> : null}
              <IntroRow icon="clock" title="Need time off?" body="Pause in Settings → Training preferences. No one else can see it." />
            </IntroPage>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** The climb, above the words on the first page, fading into the page colour. */
function Hero() {
  // The gradient gets measured pixels: on Android a percentage height left it shorter than the picture.
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View style={styles.hero} onLayout={(e) => setSize(e.nativeEvent.layout)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={HERO} resizeMode="cover" style={{ width: size.width, height: Math.max(0, size.height - 1) }} />
      <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height}>
        <Defs>
          <LinearGradient id="introFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.55} />
            <Stop offset="0.3" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="0.65" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#introFade)" />
      </Svg>
    </View>
  );
}

function Tile({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <View style={styles.tile}>
      <Icon name={icon} size={30} color={colors.gold} />
      <T variant="heading" center>{title}</T>
      <T variant="small" center>{body}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, minHeight: 160, overflow: 'hidden' },
  topOverHero: { position: 'absolute', top: 0, zIndex: 1 },
  top: { paddingHorizontal: space.xl, gap: space.xs, width: '100%', maxWidth: 560, alignSelf: 'center' },
  topButton: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  visual: { borderRadius: radius.lg, backgroundColor: colors.surface, padding: space.xl, alignItems: 'center', gap: space.md },
  tile: { flex: 1, minHeight: 140, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', padding: space.sm, gap: space.sm },
  plus: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  power: { fontSize: 60, lineHeight: 68 },
});

import type {
  WodResult,
  ActivityMetrics,
  PublicBjj,
  Muscle,
  Appearance,
  AssessmentTypeDef,
  AttributeResult,
  ClassAffinity,
  EvolutionOption,
  EvolutionPathStep,
  LevelInfo,
  PotentialEstimate,
  PowerResult,
  QuestObjective,
  RankDef,
  RankEvaluation,
  ReassessmentPrompt,
  RediscoveryState,
  StrengthSet,
  ValidationIssue,
} from '@ascensis/engine';

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  displayName: string;
  onboarded: boolean;
  hasCharacter: boolean;
  emailVerified: boolean;
  /** True while this new account cannot use the app until its email is verified. */
  mustVerifyEmail?: boolean;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: SessionUser;
}

export interface ReviewQueueItem {
  id: string;
  userId: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  proofs: { id: string; kind: string; uri: string; note: string | null }[];
  user: { id: string; email: string };
}

export interface Profile {
  displayName: string;
  sex: 'male' | 'female' | 'unspecified';
  birthYear: number | null;
  heightCm: number | null;
  bodyweightKg: number | null;
  utcOffsetMinutes: number;
  timezone: string;
  /** When first-run setup was finished. */
  onboardedAt?: string | null;
  /** The app language the server writes push notifications and emails in. */
  language?: string;
  units: 'metric' | 'imperial';
  leaderboardVisible: boolean;
  /** Guild mates see your workouts in the guild feed. */
  guildFeedVisible?: boolean;
  /** Guild mates may cheer you on. */
  guildCheers?: boolean;
  publicActivitySummary: boolean;
  publicRecognition: boolean;
  publicRecords: boolean;
  /** Absent on API builds before 2026-12-02. */
  publicTestResults?: boolean;
  publicActivityPhotos: boolean;
  /** Friends see GPS route maps, with the first and last 200 m cut off. Off by default. */
  publicActivityRoutes: boolean;
  /** Friends see the result and score of your matches (not the opponent). Off by default. */
  publicMatchResults?: boolean;
  publicRecentActivities: boolean;
  /** False = friends see only sport, date and duration. Absent on API builds before 2026-12-16. */
  publicSessionDetails?: boolean;
  /** An account from before the single sharing choice that has not answered yet. */
  sharingPromptPending?: boolean;
  discoverable: boolean;
  hideFromMinors: boolean;
  ageBracketVisible: boolean;
}

export interface OrganisationInvitation {
  id: string;
  role: string;
  createdAt: string;
  organisation: { id: string; name: string; kind: string };
}

export interface Me extends SessionUser {
  profile: Profile;
  photoUrl: string | null;
  disciplines: { disciplineKey: string; name: string; isPrimary: boolean; declaredYears: number | null; origin: string }[];
}

export interface CharacterFields {
  id: string;
  userId: string;
  name: string;
  raceKey: string;
  classKey: string | null;
  title: string | null;
  /** The sport photo chosen for the profile and Home (PROFILE_BANNERS); null follows the main sport. */
  bannerKey?: string | null;
  appearance: Appearance;
  universeKey: string;
  level: number;
  totalXp: number;
  rankKey: string;
  rankTier: number;
  bracketKey: string;
  overallPower: number;
  physicalPower: number;
  rankPower: number;
  powerConfidence: string;
  potentialScore: number;
  ascentRate: number;
  lastEvolvedAt: string | null;
  createdAt: string;
}

export interface Overview {
  character: CharacterFields;
  today: string;
  xpToday: number;
  unseenEvents: number;
  level: LevelInfo;
  power: PowerResult;
  rank: RankEvaluation;
  potential: PotentialEstimate;
  attributes: AttributeResult[];
  /** `locked: 'pro'`: a free account gets this class without its path (drivers and requirement). */
  classes: (ClassAffinity & { locked?: 'pro'; measured?: boolean; unlockAffinity?: number })[];
  evolutions: EvolutionOption[];
  /** Every profile with its requirements. Empty until the snapshot is next recalculated. */
  evolutionPath: EvolutionPathStep[];
  reassessments: ReassessmentPrompt[];
  rediscovery: RediscoveryState[];
  disciplineMastery: { disciplineKey: string; name: string; hours: number; tier: string; lastActivityAt: string | null }[];
  engineVersion: string;
  evaluatedAt: string;
}

export interface GameEvent {
  id?: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt?: string;
}

export interface Progress {
  events: GameEvent[];
  xp: { before: number; after: number; gained: number };
  level: LevelInfo;
  power: { before: number; after: number };
  rank: { before: string; after: string };
}

export interface Activity {
  id: string;
  typeKey: string;
  category: string;
  disciplineKey: string | null;
  startedAt: string;
  durationSec: number;
  localDate: string;
  source: 'manual' | 'live' | 'import' | 'apple_health' | 'health_connect' | 'wearable';
  sourceApp: string | null;
  sourceDevice: string | null;
  metrics: ActivityMetrics;
  notes: string | null;
  status: 'accepted' | 'flagged' | 'rejected' | 'duplicate';
  validationIssues: ValidationIssue[] | null;
  editedAt: string | null;
  sets?: (StrengthSet & { id: string; position: number })[];
  xp?: number;
}

export interface Assessment {
  id: string;
  typeKey: string;
  typeName: string;
  rawValue: number;
  unit: string;
  score: number;
  measuredAt: string;
  source: string;
  status: string;
  note: string | null;
  protocolDetails?: Record<string, unknown> | null;
  coachVerified?: boolean;
  activityId: string | null;
  milestoneId: string | null;
  derived?: boolean;
  usedForCurrent?: boolean;
  /** A9: age-graded equivalent, display only. */
  ageGraded?: { gradedScore: number; bracket: { key: string; label: string } } | null;
}

export interface ActivityDetail extends Activity {
  /** Trophies logging this session unlocked (absent on older API builds). */
  trophies?: { key: string; title: string; description: string; category: string; icon: string }[];
  /** On your own session: the friends you tagged and their answer. */
  taggedFriends?: { player: PlayerCard; status: 'pending' | 'accepted' | 'declined' }[];
  /** On your copy of a friend's session: who tagged you. */
  taggedBy?: PlayerCard | null;
  reactions?: ReactionSummary;
  assessments: Assessment[];
  records: { id: string; key: string; label: string; value: number; unit: string; isRecord: boolean }[];
  xpEntries: { id: string; amount: number; reason: string; sourceType: string }[];
  /** The activity endpoint returns only the photo row itself; its id is the photo id. */
  photos: { id: string; caption: string | null; createdAt: string }[];
  /** GPS route (Google encoded polyline) of an imported outdoor session; only on your own sessions. */
  route?: string | null;
  /** Saved route this session followed. */
  savedRouteId?: string | null;
  savedRoute?: { id: string; name: string } | null;
  /** Saved route made from this session, if any. */
  savedAs?: string | null;
}

export type ClassificationReviewItem = Pick<Activity, 'id' | 'typeKey' | 'startedAt' | 'durationSec' | 'source' | 'sourceApp' | 'sourceDevice' | 'metrics' | 'status'>;

export interface ActivityPhoto {
  id: string;
  /** The session behind the photo, for kudos. Present on profile photos. */
  activityId?: string;
  reactions?: ReactionSummary;
  photoId: string;
  caption: string | null;
  createdAt: string;
  activity: {
    typeKey: string;
    startedAt: string;
    localDate: string;
    /** The fields below are present when the viewer may see the event's numbers. */
    durationSec?: number;
    source?: Activity['source'];
    sourceApp?: string | null;
    sourceDevice?: string | null;
    stats?: {
      distanceKm: number | null;
      elevationGainM: number | null;
      avgPowerW: number | null;
      steps: number | null;
      rounds: number | null;
      rpe: number | null;
      label: string | null;
      /** Climbing only; absent from older APIs. */
      grade?: string | null;
      pitchFormat?: import('@ascensis/engine').FootballFormat | null;
      /** Only ever sent to the athlete themselves. */
      avgHeartRate: number | null;
      maxHeartRate: number | null;
      sets: number | null;
      volumeKg: number | null;
    };
    /** Working sets by exercise, in logged order: a WOD's movements or the lifts. */
    exercises?: PublicExercise[];
    /** Match result and score, only when the athlete shares match results with friends. Never the opponent. */
    match?: { result: 'win' | 'draw' | 'loss' | null; scoreFor: number | null; scoreAgainst: number | null; sets?: [number, number][] } | null;
    /** BJJ sessions: counts and belt colours, never a partner. */
    bjj?: PublicBjj | null;
    /** WOD sessions: the score, without the note on what was changed. */
    wod?: WodResult | null;
  };
}

/** One exercise of a session as friends see it: no per-set effort. */
export interface PublicExercise { exerciseKey: string; sets: { reps: number; weightKg: number; holdSec: number | null; distanceM?: number | null; calories?: number | null }[] }

export interface ActivityWriteResponse {
  activity: Activity;
  validation: { status: string; issues: ValidationIssue[] };
  progress: Progress;
  /** Present when it was logged from a coach's workout: whether that workout is now done. */
  coachWorkoutDone?: boolean;
}

export interface Quest {
  id: string;
  key: string;
  category: string;
  title: string;
  description: string;
  lore: string | null;
  reward: { xp: number; achievementKey?: string };
  status: 'active' | 'completed' | 'claimed' | 'expired';
  progress: number;
  target: number;
  windowStart: string;
  windowEnd: string;
  disciplineKey: string | null;
  /** Friends who finished this quest in the same window: the total, and up to three of them, most recent first. */
  friendsDone?: { total: number; players: PlayerCard[] };
  /** The objective with this athlete's overrides applied. */
  objective?: QuestObjective;
  /** The target was set from the athlete's own recent history. */
  adaptive?: boolean;
  /** Earned by finishing other quests, not by an activity. */
  bonus?: boolean;
}

export interface FriendQuest {
  quest: Quest;
  partner: PlayerCard;
  /** Each member's share of the combined progress. */
  mine: number;
  theirs: number;
}

export interface CollectiveQuest {
  key: string;
  scope: 'guild' | 'community';
  scopeId?: string;
  /** For guild quests: the guild it belongs to. */
  guild?: { id: string; name: string; tag: string } | null;
  title: string;
  description: string;
  lore: string | null;
  reward: { xp: number };
  progress: number;
  target: number;
  myContribution: number;
  contributors: number;
  completed: boolean;
  windowEnd: string;
}

export interface QuestBoard {
  today: string;
  daily: Quest[];
  /** Optional gentle movement, only on a day the athlete asked for it. Not part of the daily set. Optional for older APIs. */
  gentle?: Quest[];
  weekly: Quest[];
  monthly: Quest[];
  milestones: Quest[];
  events: Quest[];
  collective: CollectiveQuest[];
  /** Optional so an older API keeps working. */
  bonus?: { set: Quest | null; stamps: (Quest & { days: { date: string; stamped: boolean }[] }) | null };
  dailySwap?: { left: number };
  friendQuest?: FriendQuest | null;
}

export interface Achievement {
  key: string;
  title: string;
  description: string;
  category: string;
  xp: number;
  icon: string;
  unlockedAt: string | null;
  /** Absent from older API versions; null for conditions that are not a count. */
  progress?: { current: number; target: number } | null;
}

export interface PlayerCard {
  userId: string;
  name: string;
  title: string | null;
  raceKey: string;
  raceName: string;
  rankKey: string;
  rankName: string;
  rankColor: string;
  classKey: string | null;
  className: string | null;
  /** Which badge the athlete shows on their photo. */
  featuredBadge?: 'profile' | 'class' | 'recruiter' | 'trophy';
  /** The athlete's best signature sport trophy key; null or absent (older API) shows no trophy badge. */
  trophyKey?: string | null;
  /** Earned sport sticker pinned to the profile (engine SPORT_STICKERS id); null or absent shows none. */
  pinnedSticker?: string | null;
  /** 0 to 3: how many recruiting trophies the athlete holds; 0 or absent shows no recruiter badge (older API builds omit it). */
  recruiterTier?: number;
  /** The sport photo heading their profile; null (or absent on an older API) follows their main sport. */
  bannerKey?: string | null;
  level: number;
  overallPower: number | null;
  powerConfidence: string;
  appearance: Appearance;
  /** Profile photo path relative to the API root, or null. */
  photoUrl: string | null;
  /** The first guild they joined, for compact displays. */
  guild: { id: string; name: string; tag: string } | null;
  /** Every guild they belong to, oldest membership first. */
  guilds?: { id: string; name: string; tag: string }[];
  /** Current belt in each discipline with a belt ladder. */
  belts?: { disciplineKey: string; disciplineName: string; stepKey: string; stripes: number; label: string; verified: boolean }[];
}

export interface PublicJourneySummary {
  memberSince: string;
  friendSince: string | null;
  windowDays: number;
  /** Every trait, physical then lifestyle then mind, each strongest first (current 0–100, null when not assessed). */
  topAttributes?: { key: string; name: string; layer: 'core' | 'lifestyle' | 'mind'; current: number | null }[];
  activity: { activeDays: number; sessions: number; trainingMinutes: number; disciplines: { key: string; name: string; sessions: number; primary: boolean }[] } | null;
  recognition: { kind: 'achievement' | 'evolution'; title: string; detail: string; icon: string; at: string }[] | null;
  records: { label: string; value: number; unit: string; achievedAt: string }[] | null;
  timeline: { kind: 'joined' | 'achievement' | 'rank' | 'evolution'; title: string; detail: string; at: string }[] | null;
  mutualFriends: number;
  friendCount: number;
  photoCount: number | null;
  photos: ActivityPhoto[] | null;
  /** Recent fitness and sport events, newest first; null when the athlete keeps them private. */
  recentActivities?: RecentActivity[] | null;
  /** The front shelf of the trophy room; null when the athlete keeps recognition private. */
  trophies?: { earned: number; achievementsTotal: number; recent: TrophyShelfItem[] } | null;
  /** Finished duels against other athletes; null when recognition is private. Absent from older API versions. */
  duelRecord?: { won: number; lost: number; drawn: number } | null;
}

/** One event on a profile's activity list, with its latest photo when photos are shared. */
export interface RecentActivity { id: string; activity: ActivityPhoto['activity']; photo: Omit<ActivityPhoto, 'activity'> | null; reactions?: ReactionSummary }

/** One session in the friends feed. */
export interface ActivityFeedItem extends RecentActivity {
  kind?: 'activity';
  player: PlayerCard;
  /** The route with its ends trimmed, when the friend shares routes. */
  route?: string | null;
  /** Football and rugby, when route maps are shared. */
  heatmap?: import('@ascensis/engine').Heatmap | null;
  /** Seconds per kilometre, when the session has them and it is shared in full. */
  splits?: number[] | null;
}
/** A daily puzzle result in the friends feed: a friend's, or the athlete's own (`me`). */
export interface DailyFeedItem {
  kind: 'daily';
  id: string;
  player: PlayerCard;
  me: boolean;
  daily: { gameKey: string; name: string; date: string; playedAt: string; durationSeconds: number; score: number | null; wrong: number | null; hints: number; ranked: boolean };
}
/** A friend's standardized test score in the feed (R9): only from friends who share test results; never the raw value. */
export interface TestFeedItem {
  kind: 'test';
  id: string;
  player: PlayerCard;
  me: boolean;
  test: { typeKey: string; name: string; score: number; attribute: { key: string; name: string } | null; measuredAt: string; verified: boolean };
}
export type FeedItem = ActivityFeedItem | DailyFeedItem | TestFeedItem;
export interface FeedPage { items: FeedItem[]; nextCursor: string | null; friends: number }

/** Friends' kudos on a session: one emoji each. */
export interface ReactionSummary { total: number; counts: { emoji: string; count: number }[]; mine: string | null }

/** A session a friend tagged you in, waiting for your answer. */
export interface ActivityTagInvite {
  id: string;
  createdAt: string;
  from: PlayerCard;
  activity: { typeKey: string; typeName: string; startedAt: string; durationSec: number; distanceKm: number | null; label: string | null; sets: number | null };
}

/** One medal on a profile's shelf. `category` is the achievement category, or the challenge's objective kind. */
export interface TrophyShelfItem { kind: 'achievement' | 'challenge'; id: string; title: string; category: string; icon: string; at: string }

export interface TrophyAchievement { key: string; title: string; description: string; category: string; icon: string; xp: number; unlockedAt: string | null }
/** `objective` and `progress`: older API builds omit them (the card then shows no result). */
export interface TrophyChallenge { id: string; title: string; description: string; kind: string; scope: string; startsOn: string; endsOn: string; completedAt: string; objective?: QuestObjective; progress?: number }
/** Progression badges in the trophy room: when each athlete profile (race) and class was first reached. Names come from the engine. */
export interface TrophyBadges {
  currentProfile: string;
  currentClass: string | null;
  profiles: { key: string; at: string }[];
  classes: { key: string; at: string }[];
}
export type TrophyRoom = { visible: false } | { visible: true; badges: TrophyBadges | null; achievements: TrophyAchievement[]; challenges: TrophyChallenge[] };

export type GuildRole = 'leader' | 'officer' | 'member';
export interface GuildEmblem { sigil: string; color: string }
export interface GuildLeagueRef { tier: number; key: string; name: string }

export interface GuildSummary {
  id: string;
  name: string;
  tag: string;
  description: string;
  emblem: GuildEmblem;
  /** Uploaded guild photo (`/guild-photos/:id`); shown inside the frame instead of the sigil. Older API builds omit it. */
  photoUrl?: string | null;
  /** Banner frame around the emblem, unlocked by level. Older API builds omit it. */
  frame?: string;
  isOpen: boolean;
  level: number;
  xp: number;
  members: number;
  memberLimit?: number;
  full?: boolean;
  focus?: string[];
  country?: string | null;
  language?: string | null;
  league?: GuildLeagueRef;
  streakWeeks?: number;
  bestStreakWeeks?: number;
  /** Place in the hall of fame (lifetime XP). */
  position: number;
  /** Average workouts per member per week over the last four weeks. */
  sessionsPerMemberWeek?: number;
  /** Suggestions only: why this guild was picked. */
  reason?: string;
}

/** One of your guilds, as listed by /guilds/mine. */
export interface MyGuild extends GuildSummary {
  nextLevelXp: number;
  myRole: GuildRole;
  myContributionXp: number;
  myWeekXp?: number;
  week?: { trained: number; needed: number; members: number };
  pendingRequests?: number;
}

export interface GuildQuest {
  key: string;
  title: string;
  description: string;
  reward: { xp: number };
  /** The objective kind: activity_count, distance_km, activity_minutes, active_days. */
  unit?: string;
  progress: number;
  target: number;
  windowEnd: string;
  contributors?: number;
  myContribution?: number;
}

export interface GuildMemberView {
  role: GuildRole;
  contributionXp: number;
  weekXp?: number;
  joinedAt: string;
  /** Members only. */
  trainedThisWeek?: boolean;
  cheered?: boolean;
  canCheer?: boolean;
  player: PlayerCard;
}

export interface GuildDetail {
  guild: (Omit<GuildSummary, 'members'> & {
    members?: number;
    nextLevelXp: number;
    inviteCode?: string;
    /** A page anyone can open that names the guild and offers the app (older API builds omit it). */
    shareUrl?: string;
    memberLimit: number;
    createdAt: string;
    pinnedMessage?: string | null;
    pinnedAt?: string | null;
    chatUrl?: string | null;
    organisation?: { id: string; name: string } | null;
  }) | null;
  myRole: GuildRole | null;
  myRequest?: { createdAt: string } | null;
  /** A pending invite from a leader or officer (older API builds omit it). */
  myInvite?: { id: string; createdAt: string; inviter: PlayerCard | null } | null;
  pendingRequests?: number;
  week?: {
    start: string; end: string; daysLeft: number; xp: number; score: number; trained: number; members: number;
    streakNeeded: number; streakOn: boolean; myXp: number; cheersLeft: number;
  };
  league?: GuildLeagueRef & { ranked: boolean; position: number | null; of: number; promote: number; relegate: number; minMembers: number };
  duel?: { id: string; status: 'pending' | 'active'; startsOn: string | null; endsOn: string | null; incoming: boolean; rival: { id: string; name: string; tag: string; emblem: GuildEmblem; photoUrl?: string | null; frame: string } } | null;
  nextEvent?: { id: string; title: string; startsAt: string; going: number } | null;
  members: GuildMemberView[];
  quests: GuildQuest[];
  goals?: { current: string[]; pending: { keys: string[]; from: string } | null };
  unlocks?: { frames: { key: string; name: string; level: number; unlocked: boolean }[]; next: { level: number; label: string }[] };
}

export interface GuildLeagueBoard {
  league: GuildLeagueRef;
  week: { start: string; end: string };
  promote: number;
  relegate: number;
  minMembers: number;
  unranked: number;
  guilds: (GuildSummary & { score: number; weekXp: number; trained: number; mine: boolean })[];
}

export type GuildFeedItem =
  | (ActivityFeedItem & { kind: 'activity'; me: boolean })
  | { kind: 'moment'; id: string; type: string; at: string; payload: Record<string, unknown>; player: PlayerCard | null };
export interface GuildFeedPage { items: GuildFeedItem[]; nextCursor: string | null }

export interface GuildJoinRequestView { message: string; createdAt: string; player: PlayerCard }

export interface GuildDuelSide { id: string; name: string; tag: string; emblem: GuildEmblem; photoUrl?: string | null; frame: string; score: number }
export interface GuildDuelView {
  id: string;
  status: 'pending' | 'active' | 'declined' | 'cancelled' | 'completed';
  durationDays: number;
  startsOn: string | null;
  endsOn: string | null;
  notStarted: boolean;
  daysLeft: number | null;
  incoming: boolean;
  us: GuildDuelSide;
  them: GuildDuelSide;
  outcome: 'won' | 'lost' | 'draw' | null;
  rewards: { win: number; draw: number; participation: number };
}
export interface GuildDuelBoard { current: GuildDuelView | null; history: GuildDuelView[]; record: { won: number; lost: number; drawn: number } }

export interface GuildEventView {
  id: string;
  title: string;
  typeKey: string | null;
  typeName: string | null;
  startsAt: string;
  durationMin: number;
  location: string;
  note: string;
  going: number;
  imGoing: boolean;
  attendees: PlayerCard[];
  canCancel: boolean;
  past: boolean;
}
export interface GuildEventBoard { canCreate: boolean; bonusXp: number; upcoming: GuildEventView[]; recent: GuildEventView[] }

export interface GuildGoalOption { key: string; title: string; description: string; reward: { xp: number }; target: number; unit: string }

export interface RivalryView {
  id: string;
  status: 'pending' | 'active' | 'declined' | 'cancelled' | 'completed';
  metric: string;
  metricName: string;
  metricDescription?: string;
  unit?: string;
  disciplineKey: string | null;
  disciplineName: string | null;
  /** Test duel (metric `test`): the test both take. Scores only, never measured values. */
  testKey?: string | null;
  testName?: string | null;
  /** Test duel: both sides see each other's values and attempts (agreed, or asked while pending). */
  shareValues?: boolean;
  /** Test duel: whether this test's values may be shared at all. */
  valuesShareable?: boolean;
  rivalId: string;
  durationDays: number;
  message: string | null;
  narrative: string | null;
  startsOn: string | null;
  endsOn: string | null;
  daysLeft: number | null;
  notStarted: boolean;
  /** The last day is over but has not ended everywhere yet: the result is being settled. */
  settling: boolean;
  settlesAt: string | null;
  iChallenged: boolean;
  rival: PlayerCard | null;
  me: PlayerCard | null;
  myScore: number;
  rivalScore: number;
  outcome: 'won' | 'lost' | 'draw' | null;
}

export interface DuelAttempt {
  mine: boolean;
  date: string;
  measuredAt: string;
  value: number;
  unit: string;
  /** Null when the attempt does not count; `reason` says why. */
  points: number | null;
  reason: 'before_start' | 'from_session' | 'held' | 'rejected' | 'estimate' | 'not_protocol' | 'after_settlement' | null;
}

/** The detail screen's extra data. */
export interface RivalryDetail extends RivalryView {
  /** Test duel: newest first. */
  attempts?: DuelAttempt[];
  rivalAttemptsVisible?: boolean;
  /** Test duel: the value that draws level with, or passes, the rival. */
  target?: { draw: number | null; lead: number | null } | null;
  /** Running score of both athletes at the end of each day so far. */
  daily: { date: string; me: number; rival: number }[];
  headToHead: { won: number; lost: number; drawn: number };
  cheeredToday: boolean;
  xpEarned: number;
}

export interface RivalryBoard {
  slots: { used: number; max: number };
  active: RivalryView[];
  incoming: RivalryView[];
  outgoing: RivalryView[];
  history: RivalryView[];
  record: { won: number; lost: number; drawn: number };
}

export interface ChallengeSummary {
  id: string;
  scope: 'individual' | 'friends' | 'guild' | 'community' | 'organisation';
  title: string;
  description: string;
  objective: QuestObjective;
  startsOn: string;
  endsOn: string;
  rewardXp: number;
  participants: number;
  state: 'running' | 'upcoming' | 'ended';
  myStatus: 'invited' | 'joined' | 'completed' | null;
  myProgress: number;
  target: number;
}

export interface ChallengeBoard {
  /** Places taken in running challenges (finished ones keep theirs until they end). Older API builds omit it. */
  capacity?: { used: number; max: number };
  active: ChallengeSummary[];
  invitations: ChallengeSummary[];
  past: ChallengeSummary[];
  discover: ChallengeSummary[];
}

export interface ChallengeDetail {
  /** `prize` is an organisation's own prize line (empty or missing elsewhere). */
  challenge: Omit<ChallengeSummary, 'participants' | 'state' | 'myStatus' | 'myProgress'> & { prize?: string | null };
  /** Older API builds omit these. */
  state?: ChallengeSummary['state'];
  creator?: PlayerCard | null;
  isCreator?: boolean;
  invited?: PlayerCard[];
  myStatus: ChallengeSummary['myStatus'];
  myProgress: number;
  /** When you reached the goal. Older API builds omit it. */
  myCompletedAt?: string | null;
  standings: { position: number; progress: number; completed: boolean; isMe: boolean;
    /** A creator-club member you can't see: `player` is a blank stand-in. */
    hidden?: boolean; player: PlayerCard }[];
}

export interface Leaderboard {
  metric: { key: string; name: string; description: string; usesCurrentCapability: boolean; unit: string };
  universe: { key: string; name: string; tagline: string };
  scope: string;
  bracket: { key: string; name: string } | null;
  brackets: { key: string; name: string }[];
  ageBracket: { key: string; label: string; minAge: number; maxAge: number | null } | null;
  ageBrackets: { key: string; label: string; minAge: number; maxAge: number | null }[];
  discipline: { key: string; name: string } | null;
  /** Belt division shown (discipline boards with a belt ladder). */
  belt?: string | null;
  belts?: { key: string; name: string }[] | null;
  total: number;
  entries: LeaderboardEntry[];
  /** You and up to two athletes either side. Older API builds omit it. */
  around?: LeaderboardEntry[];
  /** Weekly board: the local date (a Sunday) after which it resets. */
  weekEnds?: string | null;
  me: {
    position: number | null; value: number | null; percentile: number | null; bracket: string; ageBracket: { key: string; label: string; minAge: number; maxAge: number | null } | null; note: string | null;
    /** The athlete one place above, and the gap to them. */
    next?: { position: number; gap: number; player: PlayerCard | null } | null;
    /** Places gained (positive) or lost since an earlier week. */
    movement?: { places: number; since: string } | null;
  };
}
export interface LeaderboardEntry { position: number; value: number; isMe: boolean; player: PlayerCard }

export interface Hero {
  key: string;
  name: string;
  epithet: string;
  archetype: string;
  raceKey: string;
  classKey: string;
  rankKey: string;
  lore: string;
  quote: string;
  palette: { primary: string; secondary: string };
  comparison: { key: string; name: string; hero: number; you: number | null; confidenceLevel: string; ratio: number | null }[];
  /** Shape match 0–100 (are you built like them?), null until enough is assessed. */
  resemblance: number | null;
  /** Level 0–100: average share of their numbers reached. */
  progress: number;
  assessed: number;
  tier: 'elite' | 'club';
  /** Real-world figures behind the scores. */
  anchors: string[];
}

export interface Universe {
  key: string;
  name: string;
  tagline: string;
  description: string;
  palette: { primary: string; secondary: string };
  isDefault: boolean;
  disciplines: { key: string; name: string }[] | null;
  member: boolean;
  isHome: boolean;
  population: number;
}

export interface LoreEntry {
  key: string;
  kind: string;
  title: string;
  subtitle: string | null;
  order: number;
  locked: boolean;
  requirements: string[];
  body: string | null;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  data: { screen?: string; [key: string]: unknown } | null;
  readAt: string | null;
  createdAt: string;
}

export interface AttributeDetail {
  attribute: AttributeResult;
  definition: { key: string; name: string; description: string };
  assessmentTypes: AssessmentTypeDef[];
  evidence: Assessment[];
  history: { current: number | null; peak: number | null; confidenceLevel: string; createdAt: string }[];
  reassessment: ReassessmentPrompt | null;
}

export interface PowerDetail {
  power: PowerResult;
  rank: RankEvaluation;
  potential: PotentialEstimate;
  history: { createdAt: string; overall: number; physical: number; rankPower: number }[];
  ladder: (RankDef & { earnedAt: string | null; current: boolean })[];
  notice: string;
}

export interface CalculationRun {
  id: string;
  trigger: string;
  engineVersion: string;
  createdAt: string;
  changes: ({ kind: 'attribute'; key: string; name: string; current: { from: number | null; to: number | null }; peak: { from: number | null; to: number | null }; confidence: { from: string; to: string } }
    | { kind: 'power'; overall: { from: number | null; to: number } }
    | { kind: 'xp'; from: number; to: number })[];
}

/** One CSV history upload (GET /imports). `rejected` counts skipped rows and workouts. */
export interface ImportJob {
  id: string;
  source: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | string;
  received: number;
  imported: number;
  rejected: number;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface HealthStatus {
  connections: { provider: string; status: string; scopes?: string[] | null; lastSyncAt: string | null; lastError: string | null; lastSummary: Record<string, number> | null; reviewImports?: boolean }[];
  recentSyncs: { id: string; provider: string; received: number; imported: number; duplicates: number; flagged: number; rejected: number; createdAt: string }[];
  importedCounts: { source: string; count: number }[];
  /** Sessions the sync found and is holding for review (absent on older servers). */
  detectedPending?: number;
}

/** A workout a watch wrote to Apple Health / Health Connect, waiting for the athlete to add or discard it. */
export interface DetectedActivity {
  id: string;
  provider: string;
  typeKey: string;
  title: string | null;
  startedAt: string;
  durationSec: number;
  utcOffsetMinutes: number | null;
  /** The app that wrote it, e.g. "Huawei Health". */
  sourceApp: string | null;
  sourceDevice: string | null;
  /** Other apps that recorded the same session (Strava's copy); they only fill in. */
  alsoFrom: string[];
  distanceKm: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  elevationGainM: number | null;
  /** Encoded polyline, when the recording has GPS. */
  route: string | null;
  detectedAt: string;
  /** Added as it came at this time if the athlete does not decide. */
  autoConfirmAt: string;
  /** Adding it as it came was rejected: it is not added on its own. Missing from older API versions. */
  needsAttention?: boolean;
}

export interface DetectedActivities {
  autoConfirmHours: number;
  items: DetectedActivity[];
}

export interface Milestone {
  id: string;
  disciplineKey: string;
  disciplineName: string;
  kind: string;
  key: string;
  label: string;
  achievedAt: string;
  verification: string;
  data: {
    stripes?: number;
    federation?: string;
    details?: string;
    /** Competitions: the event and the structured result. */
    event?: string;
    result?: CompetitionResult;
    /** Belts: federation-rule notes from when it was recorded or last edited. */
    issues?: { code: string; severity: 'flag' | 'note' }[];
    coachId?: string;
  } | null;
}

export type CompetitionResultType = 'place' | 'time' | 'medal' | 'finished' | 'other';
export interface CompetitionResult { type: CompetitionResultType; value?: string; category?: string }

/** GET /games: the games catalogue with the athlete's Mind traits, bests, daily puzzles and streak. */
export interface GameLevelSummary {
  key: 'easy' | 'medium' | 'hard';
  name: string;
  points: number;
  xp: number;
  /** Sudoku: numbers aimed for on the board. */
  clues: number | null;
  /** Math sprint: correct answers needed to earn points. */
  pass: number | null;
  solved: number;
  /** Fastest checked Sudoku without hints. */
  bestSeconds: number | null;
  /** Best math sprint score. */
  bestScore: number | null;
}

export interface GameSummary {
  key: 'sudoku' | 'math';
  kind: 'puzzle' | 'sprint';
  name: string;
  description: string;
  trait: 'logic' | 'quickness';
  seconds: number | null;
  levels: GameLevelSummary[];
  totalPoints: number;
  windowPoints: number;
  daily: { date: string; level: 'easy' | 'medium' | 'hard'; seed: number; done: { durationSeconds: number; score: number | null; wrong: number | null; hints: number } | null };
}

export interface GamesOverview {
  games: GameSummary[];
  /** Practice games today against the free limit (Ascensis Pro); limit null means none. Missing on older APIs. */
  practice?: { today: number; limit: number | null };
  traits: { key: 'logic' | 'quickness' | 'focus'; name: string; description: string; current: number | null; peak: number | null }[];
  window: { days: number; pointsForFull: number; daysForFull: number; daysPlayed: number };
  streak: { current: number; best: number; doneToday: boolean };
  xp: { today: number; dailyCap: number };
}

export interface GameSolveResponse {
  result: { id: string; gameKey: string; level: string; durationSeconds: number; points: number; score: number | null; wrong: number | null; hints: number; dailyDate: string | null; localDate: string };
  pointsAwarded: number;
  xpAwarded: number;
  progress: Progress;
}

/** GET /games/:game/daily: the daily puzzle among friends. */
export interface DailyBoard {
  gameKey: string;
  date: string;
  level: string;
  friends: number;
  entries: { rank: number; player: PlayerCard; durationSeconds: number; score: number | null; wrong: number | null; me: boolean }[];
  /** Finished, but not ranked: used a hint, or played on an app version the server cannot check. Absent from older servers. */
  unranked?: { player: PlayerCard; durationSeconds: number; score: number | null; wrong: number | null; hints: number; reason: 'hints' | 'unchecked'; me: boolean }[];
}

// ── Billing ──

/** Coach and Organisations (professionals) and Pro (athletes: subscription or Lifetime). */
export type PaidFeature = 'coach' | 'organisations' | 'pro';
/** The two professional plans. */
export type ProfessionalFeature = Exclude<PaidFeature, 'pro'>;

/** Free limits Pro removes (API `FREE_LIMITS`). */
export interface FreeLimits {
  historyDays: number;
  activeRivalries: number;
  activeChallengesCreated: number;
  guildsJoined: number;
  guildsCreated: number;
  savedRoutes: number;
  progressPhotos: number;
  practiceGamesPerDay: number;
}

export interface FeatureAccess {
  feature: PaidFeature;
  active: boolean;
  /** 'staff' for admins; 'comp' for free grants (creators, partners); 'store' for subscribers. 'beta' came from older API versions. */
  /** Pro only: 'plan' when it comes with Coach or Organisations; 'open' while Pro isn't on sale. */
  source: 'store' | 'comp' | 'beta' | 'staff' | 'plan' | 'open' | null;
  expiresAt: string | null;
  /** No access, and the plan can't be bought yet: show "coming soon" instead of the store. */
  comingSoon?: boolean;
  /** Pro bought once. */
  lifetime?: boolean;
  /** A renewing store Pro subscription: warn before Lifetime so nobody pays twice. */
  storeSubscription?: boolean;
}

export interface Entitlements {
  enforced: boolean;
  /** Older APIs leave these out: treat as Pro not on sale. */
  proEnforced?: boolean;
  founderLifetimeUntil?: string | null;
  freeLimits?: FreeLimits | null;
  /** `pro` is missing from older APIs. */
  features: Record<ProfessionalFeature, FeatureAccess> & { pro?: FeatureAccess };
}

// ── Profile statistics ──

export interface ProgressWeek { weekStart: string; minutes: number; sessions: number; xp: number; byDiscipline: Record<string, number> }
export interface ProgressSport { key: string; name: string; minutes: number }
export interface CalendarDay { date: string; minutes: number; sessions: number }
export interface ProgressData {
  today: string;
  weeks: ProgressWeek[];
  top: ProgressSport[];
  calendar: { from: string; to: string; days: CalendarDay[] };
}
export type BodyRegion = 'legs' | 'push' | 'pull' | 'core';
export interface NextTrophy { key: string; title: string; description: string; icon: string; category: string; current: number; target: number }
export interface ProfileStats extends ProgressData {
  body: { days: number; sets: Record<BodyRegion, number>; muscles?: Record<Muscle, number> };
  nextTrophies: NextTrophy[];
  puzzleFriends: { player: PlayerCard; days: number }[];
}
export type PlayerProgress = { shared: false } | (ProgressData & { shared: true; puzzleStreak: number });

export interface PeriodTotals { sessions: number; minutes: number; activeDays: number; longestMinutes: number; topDiscipline: ProgressSport | null }
export interface Report extends PeriodTotals {
  period: string;
  kind: 'month' | 'year';
  from: string;
  to: string;
  complete: boolean;
  name: string | null;
  xp: number;
  previous: PeriodTotals & { period: string };
  records: { count: number; top: { label: string; value: number; unit: string; localDate: string }[] };
  achievements: { key: string; title: string; icon: string; category: string }[];
  ranksEarned: { key: string; name: string }[];
  rank: { key: string; name: string } | null;
  puzzles: number;
  months: { month: string; sessions: number; minutes: number }[] | null;
}

/** An invite to a guild, waiting for the athlete's answer. */
export interface GuildInviteView {
  id: string;
  createdAt: string;
  guild: GuildSummary;
  inviter: PlayerCard | null;
}

/** A friend a leader or officer could invite. */
export interface GuildInviteOption {
  status: 'available' | 'invited' | 'max_guilds' | 'member';
  player: PlayerCard;
}

import { CLASSES, CORE_ATTRIBUTES, getRace, getRank, LIFESTYLE_ATTRIBUTES, MIND_ATTRIBUTES, RACES, type ClassDef, type RaceDef } from '@ascensis/engine';
import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { usePlayer, useTrophyRoom } from '@/api/hooks';
import type { TrophyAchievement, TrophyBadges, TrophyChallenge, TrophyRoom as TrophyRoomData } from '@/api/types';
import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { Async, Card, EmptyState, Icon, Pill, ProgressBar, Row, Screen, Section, Segmented, T, type ScreenRow } from '@/components/ui';
import { formatDate, formatMonth } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const CATEGORY: Record<string, string> = { journey: 'The journey', craft: 'Craft', measure: 'Measure', fellowship: 'Fellowship', legacy: 'Legacy', mind: 'Mind' };
const COLUMNS = 3;

type Tab = 'all' | 'badges' | 'challenges' | 'achievements';

/** One progression badge: an athlete profile (race) or a class, earned or still locked. */
type BadgeItem = { kind: 'profile' | 'class'; key: string; name: string; tagline: string; earnedAt: string | null; current: boolean; unlock: string };

type Selected =
  | { kind: 'achievement'; item: TrophyAchievement }
  | { kind: 'challenge'; item: TrophyChallenge }
  | { kind: 'badge'; item: BadgeItem };

const ATTRIBUTE_NAMES = new Map([...CORE_ATTRIBUTES, ...LIFESTYLE_ATTRIBUTES, ...MIND_ATTRIBUTES].map((a) => [a.key, a.name]));
const attributeName = (key: string) => ATTRIBUTE_NAMES.get(key) ?? key;

/** What reaching an athlete profile takes, in a line. */
function profileUnlock(race: RaceDef): string {
  const r = race.requirements;
  const parts = [
    r.minLevel ? `level ${r.minLevel}` : null,
    r.minRankKey ? `${getRank(r.minRankKey)?.name ?? r.minRankKey} rank` : null,
    ...(r.attributes ?? []).map((a) => `${attributeName(a.key)} ${a.minScore}+`),
    r.anyCoreAttributes ? `${r.anyCoreAttributes.count} attributes at ${r.anyCoreAttributes.minScore}+` : null,
    r.minDisciplineMasteryHours ? `${r.minDisciplineMasteryHours} h in one discipline` : null,
    r.minSpecializationPower ? `specialization power ${r.minSpecializationPower}` : null,
    r.minLifestyleIndex ? `lifestyle ${r.minLifestyleIndex}+` : null,
  ].filter(Boolean);
  const from = race.from.map((k) => getRace(k)?.name ?? k);
  if (race.from.length === 0) return 'Where everyone starts.';
  return `From ${from.join(' or ')}${parts.length ? `: ${parts.join(', ')}` : ''}.`;
}

/** What leads to a class, in a line: its strongest drivers. */
function classUnlock(c: ClassDef): string {
  const drivers = Object.entries(c.drivers).sort((a, b) => b[1] - a[1]).map(([k]) => attributeName(k));
  return `Comes when ${drivers.slice(0, 3).join(', ')} lead your attributes.`;
}

function badgeItems(badges: TrophyBadges): { profiles: BadgeItem[]; classes: BadgeItem[] } {
  const profileAt = new Map(badges.profiles.map((b) => [b.key, b.at]));
  const classAt = new Map(badges.classes.map((b) => [b.key, b.at]));
  // Earned first, newest first; locked ones after, in catalogue order (profiles by stage).
  const order = (a: BadgeItem, b: BadgeItem) => (b.earnedAt ? Date.parse(b.earnedAt) : 0) - (a.earnedAt ? Date.parse(a.earnedAt) : 0);
  return {
    profiles: [...RACES].sort((a, b) => a.stage - b.stage)
      .map((r) => ({ kind: 'profile' as const, key: r.key, name: r.name, tagline: r.tagline, earnedAt: profileAt.get(r.key) ?? null, current: r.key === badges.currentProfile, unlock: profileUnlock(r) }))
      .sort(order),
    classes: CLASSES
      .map((c) => ({ kind: 'class' as const, key: c.key, name: c.name, tagline: c.tagline, earnedAt: classAt.get(c.key) ?? null, current: c.key === badges.currentClass, unlock: classUnlock(c) }))
      .sort(order),
  };
}

/**
 * A climber's trophy room: every challenge medal they finished and every
 * achievement, earned or still locked. Friends see the same room.
 */
export default function TrophyRoom() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const player = usePlayer(userId);
  const room = useTrophyRoom(userId);
  const [tab, setTab] = useState<Tab>('all');
  const [selected, setSelected] = useState<Selected | null>(null);
  const isMe = player.data?.isMe ?? false;
  const name = player.data?.player.name;
  const rows = room.data?.visible ? trophyRows(room.data, tab, isMe, setSelected) : [];

  return (
    <>
      <Screen title={isMe ? 'Your trophy room' : name ? `${name}'s trophies` : 'Trophy room'} back rows={rows} refreshing={room.isRefetching} onRefresh={() => void room.refetch()}>
        <Async query={room}>
          {(data) => {
            if (!data.visible) {
              return <EmptyState icon="lock" title="Trophies are private" body={`${name ?? 'This climber'} keeps their recognition to themselves.`} />;
            }
            const earned = data.achievements.filter((a) => a.unlockedAt);
            const badges = data.badges ? badgeItems(data.badges) : null;
            const badgesEarned = badges ? [...badges.profiles, ...badges.classes].filter((b) => b.earnedAt).length : 0;
            return (
              <>
                <Card style={{ marginTop: space.md }}>
                  <Row style={{ justifyContent: 'space-around' }}>
                    <Total value={earned.length + data.challenges.length + badgesEarned} label="Medals" />
                    <Total value={badgesEarned} label="Badges" />
                    <Total value={data.challenges.length} label="Challenges" />
                    <Total value={earned.length} label="Achievements" />
                  </Row>
                  <View style={{ marginTop: space.md }}>
                    <ProgressBar value={earned.length} max={data.achievements.length} />
                    <T variant="tiny" style={{ marginTop: space.xs }}>{earned.length} of {data.achievements.length} achievements unlocked</T>
                  </View>
                </Card>

                <View style={{ marginTop: space.lg }}>
                  <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'all', label: 'All' }, { value: 'badges', label: 'Badges' }, { value: 'challenges', label: 'Challenges' }, { value: 'achievements', label: 'Achievements' }]} />
                </View>
              </>
            );
          }}
        </Async>
      </Screen>
      <TrophyDetail selected={selected} isMe={isMe} name={name} onClose={() => setSelected(null)} />
    </>
  );
}

/** The shelves below the summary, as list rows: a heading, then tiles three to a row. */
function trophyRows(data: Extract<TrophyRoomData, { visible: true }>, tab: Tab, isMe: boolean, open: (selected: Selected) => void): ScreenRow[] {
  const rows: ScreenRow[] = [];
  const badges = data.badges ? badgeItems(data.badges) : null;

  if ((tab === 'all' || tab === 'badges') && badges) {
    for (const [title, items] of [['Athlete profiles', badges.profiles], ['Classes', badges.classes]] as const) {
      const got = items.filter((b) => b.earnedAt).length;
      rows.push(heading(title, `${title} · ${got}/${items.length}`));
      rows.push(...gridRows(title, items, (b) => (
        <Tile key={b.key} title={b.name} caption={b.current ? 'Current' : b.earnedAt ? formatMonth(b.earnedAt) : 'Locked'} dim={!b.earnedAt} onPress={() => open({ kind: 'badge', item: b })}>
          <BadgeArt item={b} size={84} />
        </Tile>
      )));
    }
  }

  if (tab === 'all' || tab === 'challenges') {
    rows.push(heading('challenges', 'Challenge medals'));
    if (data.challenges.length === 0) {
      rows.push({ key: 'challenges:none', render: () => <T variant="small">{isMe ? 'Finish a challenge and its medal hangs here.' : 'No challenge medals yet.'}</T> });
    }
    rows.push(...gridRows('challenges', data.challenges, (c) => (
      <Tile key={c.id} title={c.title} caption={formatMonth(c.completedAt)} onPress={() => open({ kind: 'challenge', item: c })}>
        <TrophyMedal kind="challenge" category={c.kind} icon="flag" size={84} label={c.title} />
      </Tile>
    )));
  }

  if (tab === 'all' || tab === 'achievements') {
    for (const category of Object.keys(CATEGORY)) {
      // Earned first, newest first; locked ones after, in catalogue order.
      const list = data.achievements
        .filter((a) => a.category === category)
        .sort((a, b) => (b.unlockedAt ? Date.parse(b.unlockedAt) : 0) - (a.unlockedAt ? Date.parse(a.unlockedAt) : 0));
      if (list.length === 0) continue;
      const got = list.filter((a) => a.unlockedAt).length;
      rows.push(heading(category, `${CATEGORY[category]} · ${got}/${list.length}`));
      rows.push(...gridRows(category, list, (a) => (
        <Tile key={a.key} title={a.title} caption={a.unlockedAt ? formatMonth(a.unlockedAt) : 'Locked'} dim={!a.unlockedAt} onPress={() => open({ kind: 'achievement', item: a })}>
          <TrophyMedal kind="achievement" category={a.category} icon={a.icon} size={84} locked={!a.unlockedAt} label={a.title} artKey={a.key} />
        </Tile>
      )));
    }
  }

  return rows;
}

function heading(key: string, title: string): ScreenRow {
  return { key: `heading:${key}`, render: () => <Section title={title} /> };
}

function gridRows<I>(key: string, items: readonly I[], tile: (item: I) => React.JSX.Element): ScreenRow[] {
  const rows: ScreenRow[] = [];
  for (let start = 0; start < items.length; start += COLUMNS) {
    rows.push({
      key: `${key}:${start}`,
      render: () => <View style={{ flexDirection: 'row', marginTop: start ? space.lg : 0 }}>{items.slice(start, start + COLUMNS).map(tile)}</View>,
    });
  }
  return rows;
}

/** The badge artwork; a locked one is faded with a lock on it. */
function BadgeArt({ item, size }: { item: BadgeItem; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ opacity: item.earnedAt ? 1 : 0.3 }}>
        <ProgressionBadge kind={item.kind} badgeKey={item.key} size={size} label={item.name} />
      </View>
      {item.earnedAt ? null : (
        <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.32, height: size * 0.32, borderRadius: size * 0.16, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="lock" size={size * 0.17} color={colors.textMuted} />
        </View>
      )}
    </View>
  );
}

function Total({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityLabel={trMaybe(`${label}: ${value}`)}>
      <T variant="numberSmall">{value}</T>
      <T variant="tiny">{label}</T>
    </View>
  );
}

function Tile({ title, caption, dim, onPress, children }: { title: string; caption: string; dim?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${title}, ${caption}`)} onPress={onPress} style={({ pressed }) => ({ width: `${100 / COLUMNS}%`, alignItems: 'center', paddingHorizontal: space.xs, opacity: pressed ? 0.7 : dim ? 0.6 : 1 })}>
      {children}
      <T variant="small" color={dim ? colors.textMuted : colors.text} center numberOfLines={2} style={{ marginTop: space.sm }}>{title}</T>
      <T variant="tiny" center>{caption}</T>
    </Pressable>
  );
}

function TrophyDetail({ selected, isMe, name, onClose }: { selected: Selected | null; isMe: boolean; name?: string; onClose: () => void }) {
  const locked = selected?.kind === 'achievement' && !selected.item.unlockedAt;
  return (
    <Modal visible={!!selected} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close trophy')} onPress={onClose} style={{ flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        {selected ? (
          <Pressable onPress={() => undefined} style={{ width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, alignItems: 'center' }}>
            {selected.kind === 'badge' ? (
              <>
                <BadgeArt item={selected.item} size={160} />
                <T variant="heading" center style={{ marginTop: space.lg }}>{selected.item.name}</T>
                <T variant="small" center style={{ marginTop: space.xs }}>{selected.item.tagline}</T>
                <Row gap={space.xs} style={{ marginTop: space.md }}>
                  <Pill label={selected.item.kind === 'profile' ? 'Athlete profile' : 'Class'} color={colors.textMuted} />
                  {selected.item.current ? <Pill label="Current" color={colors.gold} /> : null}
                </Row>
                <T variant="small" color={selected.item.earnedAt ? colors.success : colors.textMuted} center style={{ marginTop: space.md }}>
                  {selected.item.earnedAt
                    ? `Reached ${formatDate(selected.item.earnedAt, false)}`
                    : isMe ? 'Not reached yet' : `${name ?? 'They'} ${name ? 'has' : 'have'} not reached this yet`}
                </T>
                {selected.item.earnedAt ? null : <T variant="tiny" center style={{ marginTop: space.xs }}>{selected.item.unlock}</T>}
              </>
            ) : selected.kind === 'challenge' ? (
              <>
                <TrophyMedal kind="challenge" category={selected.item.kind} icon="flag" size={160} label={selected.item.title} />
                <T variant="heading" center style={{ marginTop: space.lg }}>{selected.item.title}</T>
                {selected.item.description ? <T variant="small" center style={{ marginTop: space.xs }}>{selected.item.description}</T> : null}
                <Row gap={space.xs} style={{ marginTop: space.md }}>
                  <Icon name="check" size={16} color={colors.success} />
                  <T variant="small" color={colors.success}>Completed {formatDate(selected.item.completedAt, false)}</T>
                </Row>
                <T variant="tiny" style={{ marginTop: space.xs }}>Challenge ran {formatDate(selected.item.startsOn, false)} – {formatDate(selected.item.endsOn, false)}</T>
              </>
            ) : (
              <>
                <TrophyMedal kind="achievement" category={selected.item.category} icon={selected.item.icon} size={160} locked={locked} label={selected.item.title} artKey={selected.item.key} />
                <T variant="heading" center style={{ marginTop: space.lg }}>{selected.item.title}</T>
                <T variant="small" center style={{ marginTop: space.xs }}>{selected.item.description}</T>
                <Row gap={space.xs} style={{ marginTop: space.md }}>
                  <Pill label={CATEGORY[selected.item.category] ?? selected.item.category} color={colors.textMuted} />
                  {selected.item.xp > 0 ? <Pill label={`${selected.item.xp} XP`} color={colors.gold} /> : null}
                </Row>
                <T variant="small" color={locked ? colors.textMuted : colors.success} style={{ marginTop: space.md }}>
                  {selected.item.unlockedAt
                    ? `Unlocked ${formatDate(selected.item.unlockedAt, false)}`
                    : isMe ? 'Not yet unlocked' : `${name ?? 'They'} ${name ? 'has' : 'have'} not unlocked this yet`}
                </T>
              </>
            )}
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

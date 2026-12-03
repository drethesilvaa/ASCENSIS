import { hubForDiscipline, type HubMilestone, type SportHubKey } from '@ascensis/engine';
import { router, type Href } from 'expo-router';
import { Children, cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { Button, Card, Icon, Pill, ProgressBar, Row, Section, Segmented, T, type IconName } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, radius, space } from '@/theme';

/**
 * The frame every sport hub shares: a header, a row of numbers, the last
 * six months, milestones, the highlight of the month and a nudge for
 * sessions missing their details. Each sport fills it with its own content
 * (bjj/index.tsx, sports/[sport].tsx).
 */

export interface SportMeta { key: SportHubKey; title: string; sport: string; icon: IconName; route: Href }

export const SPORT_META: Record<SportHubKey, SportMeta> = {
  bjj: { key: 'bjj', title: 'Your game', sport: 'Brazilian Jiu-Jitsu', icon: 'swords', route: '/bjj' },
  strength: { key: 'strength', title: 'Your lifts', sport: 'Strength training', icon: 'dumbbell', route: '/sports/strength' },
  running: { key: 'running', title: 'Your running', sport: 'Running', icon: 'run', route: '/sports/running' },
  hybrid: { key: 'hybrid', title: 'Engine and strength', sport: 'Hybrid fitness', icon: 'bolt', route: '/sports/hybrid' },
  crossfit: { key: 'crossfit', title: 'Your CrossFit', sport: 'CrossFit', icon: 'bolt', route: '/sports/crossfit' },
};

/** The hubs for an athlete's disciplines, primary first, each once. */
export function hubsFor(disciplines: readonly { disciplineKey: string; isPrimary: boolean }[] | undefined): SportHubKey[] {
  const sorted = [...(disciplines ?? [])].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  return [...new Set(sorted.map((d) => hubForDiscipline(d.disciplineKey)).filter((h): h is SportHubKey => h !== null))];
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;

/** "10,2 km" → ["10,2", "km"], "5:13 /km" → ["5:13", "/km"]; values without a unit stay whole. */
const VALUE_UNIT = /^([+\-–]?[\d.,:]+)\s+(\S.*)$/;

/**
 * One number in a three-column row. The unit is set small beside the number so
 * "21,1 km" or "5:13 /km" fits a third of a phone on one line instead of
 * breaking under the number.
 */
export function HubStat({ value, label, color }: { value: string; label: string; color?: string }) {
  const parts = VALUE_UNIT.exec(value);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T variant="title" color={color} numberOfLines={1}>
        {parts ? parts[1] : value}
        {parts ? <T variant="small" color={colors.textMuted}>{` ${parts[2]}`}</T> : null}
      </T>
      <T variant="tiny" color={colors.textMuted} numberOfLines={2}>{label}</T>
    </View>
  );
}

export function HubStatRow({ stats, style }: { stats: { value: string; label: string; color?: string }[]; style?: StyleProp<ViewStyle> }) {
  return <Row style={style}>{stats.map((s) => <HubStat key={s.label} {...s} />)}</Row>;
}

/** Six bars, one per month, with an optional line under each. */
export function HubMonths({ months, caption }: { months: { month: string; value: number; shown?: string; sub?: string }[]; caption?: string }) {
  const max = Math.max(1, ...months.map((m) => m.value));
  return (
    <>
      <Row align="flex-end" gap={space.sm} style={{ height: 150 }}>
        {months.map((m) => (
          <View key={m.month} style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${monthLabel(m.month)}: ${m.shown ?? m.value}`}>
            <T variant="tiny" color={colors.text}>{m.value ? m.shown ?? String(m.value) : ''}</T>
            <View style={{ width: '70%', height: Math.max(3, (m.value / max) * 90), borderRadius: 4, backgroundColor: m.value ? colors.gold : colors.line, marginTop: 2 }} />
            <T variant="tiny" style={{ marginTop: space.xs }}>{monthLabel(m.month)}</T>
            {m.sub !== undefined ? <T variant="tiny" color={colors.textMuted}>{m.sub}</T> : null}
          </View>
        ))}
      </Row>
      {caption ? <T variant="tiny" style={{ marginTop: space.sm }}>{caption}</T> : null}
    </>
  );
}

/** Reached milestones as badges, then the next two with how far along you are. */
export function HubMilestones({ items, title = 'Milestones', style }: { items: readonly HubMilestone[]; title?: string; style?: StyleProp<ViewStyle> }) {
  if (items.length === 0) return null;
  const reached = items.filter((m) => m.reached);
  const next = items.filter((m) => !m.reached).sort((a, b) => b.progress - a.progress).slice(0, 2);
  return (
    <Section title={title} style={style}>
      <Card>
        {reached.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {reached.map((m) => (
              <View key={m.key} style={{ maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.sm, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gold, backgroundColor: colors.goldSoft }}>
                <Icon name="crest" size={14} color={colors.gold} />
                <T variant="small" color={colors.text} style={{ flexShrink: 1 }}>{m.label}</T>
              </View>
            ))}
          </View>
        ) : <T variant="small">Your first milestone is close. Keep logging.</T>}
        {next.map((m) => (
          <View key={m.key} style={{ marginTop: space.md }}>
            <Row align="flex-start" gap={space.sm}>
              <View style={{ paddingTop: 4 }}><Icon name="lock" size={14} color={colors.textMuted} /></View>
              <T variant="body" style={{ flex: 1 }}>{m.label}</T>
              <T variant="small" style={{ paddingTop: 2 }}>{`${Math.round(m.progress * 100)}%`}</T>
            </Row>
            <View style={{ marginTop: space.xs }}><ProgressBar value={m.progress} max={1} /></View>
          </View>
        ))}
        {reached.length ? <T variant="tiny" style={{ marginTop: space.md }}>{`Latest: ${latest(reached)!.label}, ${formatDate(latest(reached)!.reachedOn!, false)}`}</T> : null}
      </Card>
    </Section>
  );
}

/**
 * The /power layout for a sport page: the summary stays on top and the rest
 * sits behind three tabs, so nobody scrolls past charts to reach their runs.
 * A tab with something waiting (a session missing its details) can carry a dot.
 */
export function HubTabs<V extends string>({ tabs, children }: { tabs: { value: V; label: string; dot?: boolean }[]; children: (tab: V) => ReactNode }) {
  const [tab, setTab] = useState<V>(tabs[0]!.value);
  return (
    <>
      <View style={{ marginTop: space.lg }}>
        <Segmented options={tabs} value={tab} onChange={setTab} />
      </View>
      {children(tab)}
    </>
  );
}

/**
 * One tab's content. Sections normally open with a wide gap; the first block
 * in a tab sits closer to the tabs, as on /power. Its first child must take a
 * `style` prop.
 */
export function HubPanel({ children }: { children: ReactNode }) {
  const list = Children.toArray(children).filter(isValidElement) as ReactElement<{ style?: StyleProp<ViewStyle> }>[];
  return <>{list.map((child, i) => (i === 0 ? cloneElement(child, { style: [child.props.style, { marginTop: space.lg }] }) : child))}</>;
}

/** Shown in a tab that has nothing yet. */
export function HubEmpty({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  return <Card style={style}><T variant="small">{text}</T></Card>;
}

const latest = (list: readonly HubMilestone[]) => [...list].sort((a, b) => (b.reachedOn ?? '').localeCompare(a.reachedOn ?? ''))[0];

/** A friend's reached milestones, as badges. */
export function MilestoneBadges({ items }: { items: readonly { key: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map((m) => <Pill key={m.key} label={m.label} color={colors.gold} icon="crest" />)}
    </View>
  );
}

/** "Sub of the month", "Lift of the month"… */
export function HubHighlight({ label, title, detail, icon = 'trophy', style }: { label: string; title: string; detail?: string; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  return (
    <Card accent={colors.gold} style={[{ marginTop: space.lg }, style]}>
      <Row>
        <Icon name={icon} color={colors.gold} size={28} />
        <View style={{ flex: 1 }}>
          <T variant="label">{label}</T>
          <T variant="title">{title}</T>
          {detail ? <T variant="tiny">{detail}</T> : null}
        </View>
      </Row>
    </Card>
  );
}

/** Sessions missing their details: rolls, sets, a distance. */
export function HubWaiting({ title, body, items, action, onOpen }: { title: string; body: string; items: readonly { id: string; label: string }[]; action: string; onOpen: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <Section title={title}>
      <Card>
        <T variant="small" style={{ marginBottom: space.sm }}>{body}</T>
        {items.map((w) => (
          <Row key={w.id} style={{ paddingVertical: space.xs }}>
            <T variant="body" style={{ flex: 1 }}>{w.label}</T>
            <Button label={action} small variant="secondary" onPress={() => onOpen(w.id)} />
          </Row>
        ))}
      </Card>
    </Section>
  );
}

/** The Home card: the sport's name, this month's numbers, one highlight and one thing to do. */
export function HubHomeCard({ meta, stats, statsLabel, highlight, nudge, children, style }: {
  meta: SportMeta;
  stats: { value: string; label: string }[];
  statsLabel: string;
  highlight?: string | null;
  nudge?: { text: string; action: string; onPress: () => void } | null;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={style} onPress={() => router.push(meta.route)} label={meta.title}>
      <Row>
        <Icon name={meta.icon} color={colors.gold} size={20} />
        <T variant="heading" style={{ flex: 1 }}>{meta.title}</T>
        <Icon name="chevronRight" size={16} color={colors.textMuted} />
      </Row>
      {children}
      <T variant="label" style={{ marginTop: space.md }}>{statsLabel}</T>
      <Row style={{ marginTop: space.xs }}>
        {stats.map((s) => (
          <View key={s.label} style={{ flex: 1 }}>
            <T variant="numberSmall">{s.value}</T>
            <T variant="tiny" color={colors.textMuted}>{s.label}</T>
          </View>
        ))}
      </Row>
      {highlight ? (
        <Row gap={space.sm} style={{ marginTop: space.md }}>
          <Icon name="trophy" size={16} color={colors.gold} />
          <T variant="small" style={{ flex: 1 }}>{highlight}</T>
        </Row>
      ) : null}
      {nudge ? (
        <Row gap={space.sm} style={{ marginTop: space.md }}>
          <T variant="small" color={colors.warning} style={{ flex: 1 }}>{nudge.text}</T>
          <Button label={nudge.action} small variant="secondary" onPress={nudge.onPress} />
        </Row>
      ) : null}
    </Card>
  );
}

/** Shown in place of a Home card for a sport with nothing logged yet. */
export function HubStartCard({ meta, body, action, typeKey, style }: { meta: SportMeta; body: string; action: string; typeKey: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={style} onPress={() => router.push(meta.route)} label={meta.title}>
      <Row>
        <Icon name={meta.icon} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{meta.title}</T>
          <T variant="small">{body}</T>
        </View>
      </Row>
      <Button label={action} icon="plus" small variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: typeKey } })} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
    </Card>
  );
}

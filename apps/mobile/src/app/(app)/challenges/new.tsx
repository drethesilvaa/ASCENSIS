import { addDays, challengeTargetRange } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useChallenges, useFriends, useMyGuilds } from '@/api/hooks';
import type { ChallengeDetail } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { MetricGrid, sessionKicker, SessionCard, SessionPage, SessionSection, SummaryRing, ValueSheet } from '@/components/session/SessionKit';
import { Button, Field, Icon, Notice, NumberField, Row, Segmented, T, Text } from '@/components/ui';
import { challengeLook } from '@/lib/challengeKinds';
import { amount, localToday, scopeInfo } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { describeObjective, OBJECTIVE_TEMPLATES } from '@/lib/objectives';
import { colors, space } from '@/theme';

type Scope = 'individual' | 'friends' | 'guild';
type Start = '0' | '1';
type Length = '7' | '14' | '21' | '28';
const MAX_INVITES = 20;
const REWARD_XP = 50;
const FRIEND_SEARCH_FROM = 8;

/** One tap fills the form with a sensible challenge; everything stays editable. */
const PRESETS: { label: string; templateKey: string; days: number; target: number }[] = [
  { label: 'Run 20 km in a week', templateKey: 'run_km', days: 7, target: 20 },
  { label: 'Train 8 days in two weeks', templateKey: 'active_days', days: 14, target: 8 },
  { label: '5 good nights of sleep', templateKey: 'sleep', days: 7, target: 5 },
  { label: 'Mobility twice a week for a month', templateKey: 'mobility', days: 28, target: 8 },
];

const templateFor = (key: string) => OBJECTIVE_TEMPLATES.find((t) => t.key === key) ?? OBJECTIVE_TEMPLATES[0]!;
const rangeFor = (key: string, days: number) => challengeTargetRange(templateFor(key).build(1), days) ?? { min: 1, max: 1 };
const clamp = (n: number, r: { min: number; max: number }) => Math.max(r.min, Math.min(r.max, n));
const defaultTarget = (key: string, days: number) => clamp(Math.round(templateFor(key).weeklyDefault * (days / 7)), rangeFor(key, days));

/**
 * Making a challenge, in the session screens' look. The header is the live preview: its art,
 * title and dates follow the goal as it is picked. Below: a quick start, the goal as tiles, the
 * target in the ring (− and + either side, tap the number to type it), the length and start,
 * who it is for, and the name. The reason it cannot be created yet sits over the button.
 */
export default function NewChallenge() {
  const friends = useFriends();
  const myGuilds = useMyGuilds();
  const board = useChallenges();
  const guilds = myGuilds.data?.guilds ?? [];
  const create = useApiMutation<Record<string, unknown>, ChallengeDetail>((body) => ({ path: '/challenges', method: 'POST', body }));

  const [templateKey, setTemplateKey] = useState(OBJECTIVE_TEMPLATES[0]!.key);
  const [days, setDays] = useState(7);
  const [start, setStart] = useState<Start>('0');
  const [target, setTarget] = useState<number | null>(defaultTarget(OBJECTIVE_TEMPLATES[0]!.key, 7));
  // Once the athlete sets a target, changing the length keeps it (within the new limits) instead of resetting it.
  const [targetTouched, setTargetTouched] = useState(false);
  const [scope, setScope] = useState<Scope>('individual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [describing, setDescribing] = useState(false);
  const [invited, setInvited] = useState<string[]>([]);
  const [friendQuery, setFriendQuery] = useState('');
  const [pickedGuild, setPickedGuild] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const guildId = pickedGuild ?? guilds[0]?.id ?? null;
  const guild = guilds.find((g) => g.id === guildId);

  const template = templateFor(templateKey);
  const range = rangeFor(templateKey, days);
  const objective = template.build(target ?? 0);
  const look = challengeLook(template.build(target ?? range.min), target ?? range.min);
  const suggestedTitle = tr(describeObjective(template.build(target ?? range.min)));
  const finalTitle = title.trim() || suggestedTitle;
  const startsOn = addDays(localToday(), Number(start));
  const endsOn = addDays(startsOn, days - 1);
  const capacity = board.data?.capacity;
  const full = !!capacity && capacity.used >= capacity.max;
  const apiError = create.error instanceof ApiError ? create.error : null;
  const unit = trMaybe(template.unit);

  const targetError = target === null ? undefined : target > range.max ? tr('At most {max} {unit} for a {days}-day challenge.', { max: range.max, unit, days }) : target < range.min ? tr('At least {min} {unit} for a {days}-day challenge.', { min: range.min, unit, days }) : undefined;
  // The first reason the challenge cannot be created yet, said out loud rather than a silently disabled button.
  const blocker = full
    ? tr('You are in three challenges already. A place frees up when one ends.')
    : !target ? tr('Set a target.')
    : targetError ? targetError
    : scope === 'friends' && invited.length === 0 ? tr('Invite at least one friend.')
    : scope === 'guild' && !guildId ? tr('Join a guild to create a guild challenge.')
    : finalTitle.length < 3 ? tr('Give it a title of at least 3 characters.')
    : null;

  const pickTemplate = (key: string) => {
    if (key === templateKey) return;
    setTemplateKey(key);
    setTarget(defaultTarget(key, days));
    setTargetTouched(false);
  };
  const pickDays = (d: number) => {
    setDays(d);
    setTarget((t) => (targetTouched && t !== null ? clamp(t, rangeFor(templateKey, d)) : defaultTarget(templateKey, d)));
  };
  const step = (by: number) => {
    setTarget((t) => clamp((t ?? range.min) + by, range));
    setTargetTouched(true);
  };
  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setTemplateKey(p.templateKey);
    setDays(p.days);
    setTarget(clamp(p.target, rangeFor(p.templateKey, p.days)));
    setTargetTouched(true);
    setTitle(tr(p.label));
  };

  const visibleFriends = useMemo(() => {
    const list = friends.data?.friends ?? [];
    const q = friendQuery.trim().toLowerCase();
    return q ? list.filter((f) => f.player.name.toLowerCase().includes(q)) : list;
  }, [friends.data, friendQuery]);
  const friendCount = friends.data?.friends.length ?? 0;

  const submit = () =>
    create.mutate(
      { scope, title: finalTitle, description: description.trim(), objective, durationDays: days, startsIn: Number(start), inviteUserIds: scope === 'friends' ? invited : [], ...(scope === 'guild' && guildId ? { guildId } : {}) },
      { onSuccess: (c) => router.replace(`/challenges/${c.challenge.id}`) },
    );

  const who = scope === 'individual' ? tr('Just you') : scope === 'friends' ? (invited.length === 1 ? tr('You + 1') : tr('You + {count}', { count: invited.length })) : guild ? `[${guild.tag}]` : tr('Guild');
  const perWeek = target && days > 7 ? amount(Math.round((target / (days / 7)) * 10) / 10, template.unit) : null;

  return (
    <SessionPage
      header={{
        typeKey: look.typeKey ?? 'other_sport',
        art: look.art,
        leading: 'back',
        title: finalTitle,
        kicker: sessionKicker([tr('New'), trMaybe(scopeInfo(scope).title), `${formatDate(startsOn, false)} – ${formatDate(endsOn, false)}`]),
        pill: { label: `${REWARD_XP} XP`, tone: colors.gold },
      }}
      footer={
        <View>
          {blocker ? <T variant="tiny" center color={colors.warning} style={{ marginBottom: space.sm }}>{blocker}</T> : null}
          <Button label={tr('Create challenge')} icon="flag" onPress={submit} loading={create.isPending} disabled={!!blocker} />
        </View>
      }>
      {create.error ? <Notice tone="danger" title={errorMessage(create.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : tr('Nothing was created.')}</Notice> : null}
      {full ? <Notice tone="warning">{tr('You are in three challenges already. A place frees up when one ends.')}</Notice> : null}

      <SessionSection label={tr('Quick start')} style={{ marginTop: 0 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.sm }} style={{ marginHorizontal: -space.lg + space.sm }}>
          {PRESETS.map((p) => (
            <Pressable key={p.label} accessibilityRole="button" onPress={() => applyPreset(p)} style={({ pressed }) => [styles.preset, pressed ? { opacity: 0.7 } : null]}>
              <Icon name={templateFor(p.templateKey).icon} size={16} color={colors.gold} />
              <T variant="small" color={colors.text} numberOfLines={2} style={{ flexShrink: 1 }}>{tr(p.label)}</T>
            </Pressable>
          ))}
        </ScrollView>
      </SessionSection>

      <SessionSection label={tr('Goal')}>
        <View style={styles.tiles}>
          {OBJECTIVE_TEMPLATES.map((t) => {
            const on = templateKey === t.key;
            return (
              <Pressable key={t.key} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => pickTemplate(t.key)} style={({ pressed }) => [styles.tile, on ? styles.tileOn : null, pressed ? { opacity: 0.7 } : null]}>
                <Icon name={t.icon} size={18} color={on ? colors.gold : colors.textMuted} />
                <T variant="small" color={on ? colors.text : colors.textMuted} numberOfLines={2} style={{ flex: 1 }}>{trMaybe(t.label)}</T>
              </Pressable>
            );
          })}
        </View>
      </SessionSection>

      {/* The target in the ring, stepped with − and +, or typed after tapping the number. */}
      <SessionSection label={tr('Target')}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <StepButton icon="minus" label={tr('Less')} disabled={!target || target <= range.min} onPress={() => step(-1)} />
          <SummaryRing
            size={196}
            label={trMaybe(template.unit).toUpperCase()}
            value={target ? String(target) : '—'}
            sub={targetError ?? (perWeek ? tr('about {amount} a week', { amount: trMaybe(perWeek) }) : tr('{min}–{max} allowed', { min: range.min, max: range.max }))}
            subTone={targetError ? colors.danger : colors.textMuted}
            onPressValue={() => setTyping(true)}
          />
          <StepButton icon="plus" label={tr('More')} disabled={!!target && target >= range.max} onPress={() => step(1)} />
        </Row>
        <T variant="tiny" center style={{ marginTop: space.sm }}>{tr('Kept within healthy limits, always with room for rest.')}</T>
      </SessionSection>

      <SessionSection label={tr('Length')}>
        <Segmented<Length> value={String(days) as Length} onChange={(v) => pickDays(Number(v))} options={(['7', '14', '21', '28'] as const).map((d) => ({ value: d, label: tr('{count} days', { count: Number(d) }) }))} />
      </SessionSection>

      <SessionSection label={tr('Starts')}>
        <Segmented<Start> value={start} onChange={setStart} options={[{ value: '0', label: tr('Today') }, { value: '1', label: tr('Tomorrow') }]} />
        <T variant="tiny" style={{ marginTop: space.xs, paddingHorizontal: space.sm }}>{start === '1' ? tr('Everyone gets the same full days.') : tr('Anything you have logged today already counts.')}</T>
      </SessionSection>

      <SessionSection label={tr('Who is it for')}>
        <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'individual', label: tr('Personal') }, { value: 'friends', label: tr('Friends') }, { value: 'guild', label: guilds.length > 1 ? tr('A guild') : tr('My guild') }]} />
        {scope === 'guild' && !guilds.length ? <View style={{ marginTop: space.md }}><Notice tone="warning">{tr('Join a guild to create a guild challenge.')}</Notice></View> : null}
        {scope === 'guild' && guilds.length > 1 ? (
          <View style={[styles.tiles, { marginTop: space.md }]}>
            {guilds.map((g) => {
              const on = guildId === g.id;
              return (
                <Pressable key={g.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setPickedGuild(g.id)} style={[styles.tile, on ? styles.tileOn : null]}>
                  <Icon name="banner" size={18} color={on ? colors.gold : colors.textMuted} />
                  <T variant="small" color={on ? colors.text : colors.textMuted} numberOfLines={1} style={{ flex: 1 }}>{`${g.name} [${g.tag}]`}</T>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {scope === 'friends' ? (
          <View style={{ marginTop: space.md }}>
            {friendCount === 0 ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/friends')}>
                <SessionCard><T variant="small" center>{tr('You have no friends added yet. Find some first.')}</T></SessionCard>
              </Pressable>
            ) : (
              <>
                {friendCount > FRIEND_SEARCH_FROM ? <Field label={tr('Search friends')} value={friendQuery} onChangeText={setFriendQuery} autoCapitalize="none" autoCorrect={false} /> : null}
                <SessionCard style={{ paddingVertical: space.xs }}>
                  {visibleFriends.map((f, i) => {
                    const on = invited.includes(f.player.userId);
                    const capped = !on && invited.length >= MAX_INVITES;
                    return (
                      <Pressable
                        key={f.player.userId}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on, disabled: capped }}
                        accessibilityLabel={f.player.name}
                        disabled={capped}
                        onPress={() => setInvited(on ? invited.filter((x) => x !== f.player.userId) : [...invited, f.player.userId])}
                        style={[styles.friend, i < visibleFriends.length - 1 ? styles.friendLine : null]}>
                        <View style={[styles.friendAvatar, on ? { borderColor: colors.gold } : null]}>
                          <Avatar photoUrl={f.player.photoUrl} appearance={f.player.appearance} raceKey={f.player.raceKey} size={34} />
                        </View>
                        <T variant="body" color={on ? colors.gold : colors.text} numberOfLines={1} style={{ flex: 1 }}>{f.player.name}</T>
                        <View style={[styles.check, on ? styles.checkOn : null, capped ? { opacity: 0.4 } : null]}>
                          {on ? <Icon name="check" size={14} color={colors.bg} /> : <Icon name="plus" size={14} color={colors.textFaint} />}
                        </View>
                      </Pressable>
                    );
                  })}
                  {visibleFriends.length === 0 ? <T variant="small" center style={{ paddingVertical: space.md }}>{tr('No friend by that name.')}</T> : null}
                </SessionCard>
                <T variant="tiny" style={{ marginTop: space.xs, paddingHorizontal: space.sm }}>
                  {invited.length >= MAX_INVITES ? tr('You can invite up to {max} friends.', { max: MAX_INVITES }) : tr('{count} of {max} invited', { count: invited.length, max: Math.min(MAX_INVITES, friendCount) })}
                </T>
              </>
            )}
          </View>
        ) : null}
      </SessionSection>

      <SessionSection label={tr('Name')}>
        <Field label={tr('Title')} value={title} onChangeText={setTitle} maxLength={60} placeholder={suggestedTitle} hint={title.trim() ? undefined : tr('Leave it empty to use the suggestion.')} error={apiError?.issueFor('title')} />
        {describing || description ? (
          <Field label={tr('Description (optional)')} value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
        ) : (
          <Button label={tr('Add a description')} icon="plus" variant="ghost" small onPress={() => setDescribing(true)} style={{ alignSelf: 'flex-start' }} />
        )}
      </SessionSection>

      {/* What gets created, on the thin lines. */}
      <SessionSection label={tr('Summary')}>
        <MetricGrid
          items={[
            { key: 'dates', label: tr('DATES'), value: `${formatDate(startsOn, false)} – ${formatDate(endsOn, false)}` },
            { key: 'who', label: tr('WHO'), value: who },
            { key: 'goal', label: tr('GOAL'), value: target ? String(target) : '—', unit: unit },
            { key: 'reward', label: tr('REWARD'), value: String(REWARD_XP), unit: 'XP', tone: colors.gold },
          ]}
        />
        <T variant="tiny" style={{ marginTop: space.sm, paddingHorizontal: space.sm }}>{look.counts}</T>
        <T variant="tiny" style={{ marginTop: space.xs, paddingHorizontal: space.sm }}>{tr('Completing a challenge you created pays a flat 50 XP.')}</T>
      </SessionSection>

      <ValueSheet visible={typing} title={tr('Target')} onClose={() => setTyping(false)}>
        <NumberField label={trMaybe(template.label)} unit={unit} value={target} onChange={(v) => { setTarget(v); setTargetTouched(true); }} decimals={false} error={targetError} hint={tr('Between {min} and {max} {unit}.', { min: range.min, max: range.max, unit })} />
      </ValueSheet>
    </SessionPage>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: 'minus' | 'plus'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.stepper, disabled ? { opacity: 0.35 } : null, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
      {icon === 'plus' ? <Icon name="plus" size={20} color={colors.text} /> : <Text style={styles.minus}>−</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  preset: { flexDirection: 'row', alignItems: 'center', gap: space.sm, width: 168, minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 14, backgroundColor: colors.surfaceRaised },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  tileOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  stepper: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  minus: { fontSize: 24, lineHeight: 26, color: colors.text, fontWeight: '300' },
  friend: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, minHeight: 52 },
  friendLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  friendAvatar: { borderRadius: 20, borderWidth: 1.5, borderColor: 'transparent', padding: 1 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.gold, borderColor: colors.gold },
});

import { BJJ_AREA_NAMES, BJJ_AREAS, BJJ_KIND_NAMES, BJJ_LIMITS, BJJ_SUBMISSIONS, bjjSubmissionName, rollOutcome, type BjjKind, type BjjMatch, type BjjMatchMethod, type BjjMedal, type BjjRoll, type BjjSession } from '@ascensis/engine';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFriends } from '@/api/hooks';
import { ProfilePhoto } from '@/components/art/Avatar';
import { Button, Chip, Field, Icon, IconButton, Row, Segmented, T } from '@/components/ui';
import { trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, radius, space } from '@/theme';
import { beltColour, MEDAL_COLOURS, MEDAL_NAMES, OUTCOME_COLOURS } from './Bjj';

/**
 * The BJJ part of the log form: gi or no-gi, what kind of session, the
 * technique of the day, then a card per roll (partner, the subs you hit, the
 * ones that caught you) or, for a competition, the matches and the medal.
 */

const KINDS: BjjKind[] = ['class', 'open_mat', 'drilling', 'competition'];
const PARTNER_BELTS = ['white', 'blue', 'purple', 'brown', 'black'] as const;
const BELT_NAMES: Record<(typeof PARTNER_BELTS)[number], string> = { white: 'White', blue: 'Blue', purple: 'Purple', brown: 'Brown', black: 'Black' };
const METHODS: BjjMatchMethod[] = ['submission', 'points', 'advantage', 'decision', 'dq'];
const METHOD_NAMES: Record<BjjMatchMethod, string> = { submission: 'Submission', points: 'Points', advantage: 'Advantage', decision: 'Decision', dq: 'DQ' };
const MEDALS: BjjMedal[] = ['gold', 'silver', 'bronze'];

/** Friends picked as roll partners: they are tagged in the session too. */
export const partnerFriendIds = (bjj: BjjSession): string[] => [...new Set((bjj.rolls ?? []).flatMap((r) => (r.partnerUserId ? [r.partnerUserId] : [])))];

/** Drop empty bits before saving. */
export function cleanBjj(bjj: BjjSession): BjjSession {
  const competition = bjj.kind === 'competition' ? bjj.competition ?? null : null;
  return {
    gi: bjj.gi ?? null,
    kind: bjj.kind ?? null,
    technique: bjj.kind === 'competition' ? null : bjj.technique?.trim() || null,
    rolls: bjj.kind === 'competition' ? [] : (bjj.rolls ?? []).map((r) => ({ ...r, partnerName: r.partnerName?.trim() || null })),
    competition: competition ? { ...competition, event: competition.event?.trim() || null, division: competition.division?.trim() || null } : null,
  };
}

type Picking = { roll: number; side: 'subs' | 'taps' } | { match: number } | null;

export function BjjEditor({ value, onChange }: { value: BjjSession; onChange: (next: BjjSession) => void }) {
  const [picking, setPicking] = useState<Picking>(null);
  const [partnerFor, setPartnerFor] = useState<number | null>(null);
  const rolls = value.rolls ?? [];
  const kind = value.kind ?? 'class';
  const competition = value.competition ?? {};
  const matches = competition.matches ?? [];
  const set = (patch: Partial<BjjSession>) => onChange({ ...value, ...patch });
  const setRoll = (i: number, patch: Partial<BjjRoll>) => set({ rolls: rolls.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const setComp = (patch: Partial<NonNullable<BjjSession['competition']>>) => set({ competition: { ...competition, ...patch } });
  const setMatch = (i: number, patch: Partial<BjjMatch>) => setComp({ matches: matches.map((m, k) => (k === i ? { ...m, ...patch } : m)) });

  const pick = (key: string) => {
    if (!picking) return;
    if ('match' in picking) setMatch(picking.match, { technique: key });
    else {
      const roll = rolls[picking.roll];
      const list = roll?.[picking.side] ?? [];
      if (list.length < BJJ_LIMITS.maxSubsPerRoll) setRoll(picking.roll, { [picking.side]: [...list, key] });
    }
    setPicking(null);
  };

  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.sm }}>Jiu-jitsu</T>
      <Segmented options={[{ value: 'gi', label: 'Gi' }, { value: 'nogi', label: 'No-gi' }]} value={value.gi ?? 'gi'} onChange={(gi) => set({ gi })} />
      <View style={[styles.chips, { marginTop: space.md, marginBottom: space.lg }]}>
        {KINDS.map((k) => <Chip key={k} label={BJJ_KIND_NAMES[k]} icon={k === 'competition' ? 'trophy' : undefined} selected={kind === k} onPress={() => set({ kind: k })} />)}
      </View>

      {kind === 'competition' ? (
        <>
          <Field label="Event" value={competition.event ?? ''} onChangeText={(event) => setComp({ event })} maxLength={BJJ_LIMITS.textMax} placeholder={trMaybe('e.g. Lisbon Open')} />
          <Field label="Division (optional)" value={competition.division ?? ''} onChangeText={(division) => setComp({ division })} maxLength={BJJ_LIMITS.textMax} placeholder={trMaybe('e.g. Adult blue · Middle')} />
          <T variant="label" style={{ marginBottom: space.sm }}>Medal</T>
          <View style={[styles.chips, { marginBottom: space.lg }]}>
            {MEDALS.map((m) => <Chip key={m} label={MEDAL_NAMES[m]} color={MEDAL_COLOURS[m]} selected={competition.medal === m} onPress={() => setComp({ medal: competition.medal === m ? null : m })} />)}
          </View>
          <T variant="label" style={{ marginBottom: space.sm }}>Matches</T>
          {matches.map((m, i) => (
            <View key={i} style={styles.card}>
              <Row>
                <T variant="bodyStrong" style={{ flex: 1 }}>Match {i + 1}</T>
                <IconButton name="trash" label={trMaybe(`Remove match ${i + 1}`)} onPress={() => setComp({ matches: matches.filter((_, k) => k !== i) })} />
              </Row>
              <View style={[styles.chips, { marginTop: space.sm }]}>
                <Chip label="Win" color={colors.success} selected={m.result === 'win'} onPress={() => setMatch(i, { result: 'win' })} />
                <Chip label="Loss" color={colors.danger} selected={m.result === 'loss'} onPress={() => setMatch(i, { result: 'loss' })} />
              </View>
              <View style={[styles.chips, { marginTop: space.sm }]}>
                {METHODS.map((method) => <Chip key={method} label={METHOD_NAMES[method]} selected={m.method === method} onPress={() => setMatch(i, { method, technique: method === 'submission' ? m.technique : null })} />)}
              </View>
              {m.method === 'submission' ? (
                <View style={{ marginTop: space.sm }}>
                  <Chip label={m.technique ? bjjSubmissionName(m.technique) : 'Choose the submission'} icon="edit" onPress={() => setPicking({ match: i })} />
                </View>
              ) : null}
            </View>
          ))}
          {matches.length < BJJ_LIMITS.maxMatches ? (
            <Button label="Add match" icon="plus" variant="secondary" small onPress={() => setComp({ matches: [...matches, { result: 'win', method: 'points' }] })} style={{ alignSelf: 'flex-start' }} />
          ) : null}
        </>
      ) : (
        <>
          <Field label="Technique of the day (optional)" value={value.technique ?? ''} onChangeText={(technique) => set({ technique })} maxLength={BJJ_LIMITS.textMax} placeholder={trMaybe('e.g. Knee cut pass')} />
          <T variant="label" style={{ marginBottom: space.sm }}>Rolls</T>
          {rolls.map((r, i) => {
            const outcome = rollOutcome(r);
            return (
              <View key={i} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: OUTCOME_COLOURS[outcome] }]}>
                <Row>
                  <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(r.partnerName ? `Partner: ${r.partnerName}` : 'Choose a partner')} onPress={() => setPartnerFor(i)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <View style={[styles.beltDot, { backgroundColor: beltColour(r.partnerBelt) ?? colors.surfaceSunken }]} />
                    <T variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{r.partnerName || `Roll ${i + 1}`}</T>
                    <T variant="tiny" color={colors.gold}>{r.partnerName ? 'Change' : 'Add partner'}</T>
                  </Pressable>
                  <IconButton name="trash" label={trMaybe(`Remove roll ${i + 1}`)} onPress={() => set({ rolls: rolls.filter((_, k) => k !== i) })} />
                </Row>
                <View style={[styles.chips, { marginTop: space.sm }]}>
                  {(r.subs ?? []).map((s, k) => <Chip key={`s${k}`} label={bjjSubmissionName(s)} color={colors.success} selected onPress={() => setRoll(i, { subs: (r.subs ?? []).filter((_, j) => j !== k) })} />)}
                  {(r.taps ?? []).map((s, k) => <Chip key={`t${k}`} label={bjjSubmissionName(s)} color={colors.danger} selected onPress={() => setRoll(i, { taps: (r.taps ?? []).filter((_, j) => j !== k) })} />)}
                </View>
                <View style={[styles.chips, { marginTop: space.sm }]}>
                  <Chip label="Sub" icon="plus" color={colors.success} onPress={() => setPicking({ roll: i, side: 'subs' })} />
                  <Chip label="Tapped" icon="plus" color={colors.danger} onPress={() => setPicking({ roll: i, side: 'taps' })} />
                  <Chip label="Won on points" selected={!!r.points} onPress={() => setRoll(i, { points: !r.points })} />
                </View>
              </View>
            );
          })}
          {rolls.length < BJJ_LIMITS.maxRolls ? (
            <Row gap={space.sm}>
              <Button label="Add roll" icon="plus" variant="secondary" small onPress={() => set({ rolls: [...rolls, {}] })} />
              {rolls.length > 0 ? <Button label="Same partner" icon="refresh" variant="ghost" small onPress={() => { const last = rolls[rolls.length - 1]!; set({ rolls: [...rolls, { partnerUserId: last.partnerUserId, partnerName: last.partnerName, partnerBelt: last.partnerBelt }] }); }} /> : null}
            </Row>
          ) : null}
          <T variant="tiny" style={{ marginTop: space.sm }}>Friends see how many rolls and subs you had, never who tapped whom. Friends you roll with are tagged in the session.</T>
        </>
      )}

      <SubmissionPicker visible={!!picking} title={picking && 'side' in picking && picking.side === 'taps' ? 'What caught you?' : 'Which submission?'} onPick={pick} onClose={() => setPicking(null)} />
      <PartnerPicker
        visible={partnerFor !== null}
        roll={partnerFor !== null ? rolls[partnerFor] : undefined}
        onDone={(patch) => { if (partnerFor !== null) setRoll(partnerFor, patch); setPartnerFor(null); }}
        onClose={() => setPartnerFor(null)}
      />
    </View>
  );
}

function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const insets = useScreenInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.sheetRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { marginTop: insets.top + space.xl }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <IconButton name="close" label={trMaybe('Close')} onPress={onClose} />
            <T variant="title" style={{ flex: 1, textAlign: 'center' }}>{title}</T>
            <View style={{ width: 40 }} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxxl + insets.bottom }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SubmissionPicker({ visible, title, onPick, onClose }: { visible: boolean; title: string; onPick: (key: string) => void; onClose: () => void }) {
  const [custom, setCustom] = useState('');
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {BJJ_AREAS.map((area) => (
        <View key={area} style={{ marginBottom: space.lg }}>
          <T variant="label" style={{ marginBottom: space.sm }}>{BJJ_AREA_NAMES[area]}</T>
          <View style={styles.chips}>
            {BJJ_SUBMISSIONS.filter((s) => s.area === area).map((s) => <Chip key={s.key} label={s.name} onPress={() => onPick(s.key)} />)}
          </View>
        </View>
      ))}
      <Field label="Something else" value={custom} onChangeText={setCustom} maxLength={BJJ_LIMITS.textMax} placeholder={trMaybe('e.g. Buggy choke')} />
      <Button label="Add" disabled={!custom.trim()} onPress={() => { onPick(custom.trim()); setCustom(''); }} />
    </Sheet>
  );
}

function PartnerPicker({ visible, roll, onDone, onClose }: { visible: boolean; roll?: BjjRoll; onDone: (patch: Partial<BjjRoll>) => void; onClose: () => void }) {
  const friends = useFriends();
  const [name, setName] = useState('');
  const [belt, setBelt] = useState<string | null>(null);
  const list = friends.data?.friends ?? [];
  return (
    <Sheet visible={visible} title="Who did you roll with?" onClose={onClose}>
      {list.length > 0 ? (
        <View style={{ marginBottom: space.lg }}>
          <T variant="label" style={{ marginBottom: space.sm }}>Friends</T>
          {list.map(({ player }) => {
            const theirBelt = player.belts?.find((b) => b.disciplineKey === 'bjj');
            const on = roll?.partnerUserId === player.userId;
            return (
              <Pressable key={player.userId} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onDone({ partnerUserId: player.userId, partnerName: player.name, partnerBelt: theirBelt?.stepKey ?? null })} style={({ pressed }) => [styles.friend, { opacity: pressed ? 0.7 : 1, borderColor: on ? colors.gold : colors.line }]}>
                <View style={{ width: 36, height: 36, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
                  <ProfilePhoto photoUrl={player.photoUrl} width={36} height={36} label={player.name} />
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong" numberOfLines={1}>{player.name}</T>
                  {theirBelt ? <T variant="tiny">{theirBelt.label}</T> : null}
                </View>
                {on ? <Icon name="check" color={colors.gold} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <T variant="label" style={{ marginBottom: space.sm }}>Someone else</T>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} placeholder={trMaybe('e.g. Coach Rui')} />
      <View style={[styles.chips, { marginBottom: space.lg, marginTop: -space.sm }]}>
        {PARTNER_BELTS.map((b) => (
          <Pressable key={b} accessibilityRole="button" accessibilityState={{ selected: belt === b }} accessibilityLabel={trMaybe(`${BELT_NAMES[b]} belt`)} onPress={() => setBelt(belt === b ? null : b)} style={[styles.beltChoice, { borderColor: belt === b ? colors.gold : colors.line }]}>
            <View style={[styles.beltDot, { backgroundColor: beltColour(b) ?? colors.surfaceSunken }]} />
            <T variant="small">{BELT_NAMES[b]}</T>
          </Pressable>
        ))}
      </View>
      <Button label="Use this partner" disabled={!name.trim()} onPress={() => { onDone({ partnerUserId: null, partnerName: name.trim(), partnerBelt: belt }); setName(''); setBelt(null); }} />
      {roll?.partnerName ? <Button label="No partner" variant="ghost" onPress={() => onDone({ partnerUserId: null, partnerName: null, partnerBelt: null })} style={{ marginTop: space.sm }} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.md, backgroundColor: colors.surface },
  beltDot: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: colors.lineStrong },
  beltChoice: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.pill, borderWidth: 1 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, marginBottom: space.sm, borderRadius: radius.md, borderWidth: 1, backgroundColor: colors.surface },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: { flex: 1, maxHeight: '88%', backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginTop: space.sm },
  header: { minHeight: 60, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.surface },
});

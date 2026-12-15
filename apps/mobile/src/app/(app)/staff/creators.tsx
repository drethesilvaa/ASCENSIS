import { useState } from 'react';
import { shareText } from '@/lib/share';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { type Creator, type CreatorStats, useCreateCreator, useCreateCreatorClub, useCreators, useRotateCreatorLink, useUpdateCreator } from '@/api/staff';
import { Async, Button, Card, EmptyState, Field, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { dialog } from '@/lib/dialog';

const CODE = /^[A-Z0-9]{3,20}$/;

/** A report link, shown once: it can be shared (or copied from the share sheet) but not looked up again. */
function ReportLink({ name, url, onDone }: { name: string; url: string; onDone: () => void }) {
  return (
    <Card style={{ marginTop: space.md, borderColor: colors.gold, borderWidth: 1 }}>
      <T variant="heading">Report link for {name}</T>
      <T variant="small" style={{ marginTop: space.xs }}>Send this to the creator now. It is shown only once; if it is lost, make a new one. The page follows their browser&apos;s language; send the Portuguese version to Portuguese creators to be sure.</T>
      <T variant="tiny" selectable style={{ marginTop: space.sm, color: colors.text }}>{url}</T>
      <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
        <Button label="Share or copy" icon="link" small onPress={() => void shareText('creator', url)} />
        {/* The report page reads ?lang=pt before the browser's language. */}
        <Button label="Portuguese version" icon="link" variant="secondary" small onPress={() => void shareText('creator', `${url}?lang=pt`)} />
        <Button label="Done" variant="ghost" small onPress={onDone} />
      </Row>
    </Card>
  );
}

const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** What a payout is based on: set up and still there 30 days later, counted in the month the 30 days ended. */
function PayableSection({ payable, onHold }: { payable: CreatorStats['payable']; onHold: number }) {
  const [current, last, ...older] = payable;
  if (!current) return null;
  return (
    <View style={{ marginTop: space.md }}>
      <T variant="label">Payable</T>
      <Card style={{ marginTop: space.xs }}>
        <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
          {last ? <Stat label={monthLabel(last.month)} value={last.count} /> : null}
          <Stat label={`${monthLabel(current.month)} so far`} value={current.count} />
          <Stat label="On hold" value={onHold} />
        </Row>
        {older.some((m) => m.count > 0) ? (
          <T variant="tiny" style={{ marginTop: space.sm }}>{older.map((m) => `${monthLabel(m.month)}: ${m.count}`).join(' · ')}</T>
        ) : null}
        <T variant="tiny" style={{ marginTop: space.sm }}>Accounts that finished setup and were still there 30 days later, counted once, in the month the 30 days ended. Deleted before then: never counted.</T>
      </Card>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ minWidth: 72, marginTop: space.sm }}>
      <T variant="numberSmall">{value}</T>
      <T variant="tiny">{label}</T>
    </View>
  );
}

/** The creator's club: fans join it with the code. Set up once, owned by the creator's own account. */
function ClubSection({ creator }: { creator: Creator }) {
  const create = useCreateCreatorClub();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const club = creator.club;
  if (club) {
    return (
      <View style={{ marginTop: space.md }}>
        <T variant="label">Club</T>
        <Card style={{ marginTop: space.xs }}>
          <T variant="bodyStrong">{club.name}</T>
          <T variant="tiny">{`${club._count.members} member${club._count.members === 1 ? '' : 's'} · run by ${club.owner.profile?.displayName ?? 'the creator'} · fans join with ${creator.code}`}</T>
        </Card>
      </View>
    );
  }
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());
  const submit = () =>
    dialog.alert('Create the club?', `${creator.name}'s account (${email.trim()}) will own it and get the Organisations plan free. One club per creator.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Create club', onPress: () => create.mutate({ id: creator.id, email: email.trim(), ...(name.trim() ? { name: name.trim() } : {}) }, { onSuccess: () => { setOpen(false); setEmail(''); setName(''); } }) },
    ]);
  return (
    <View style={{ marginTop: space.md }}>
      <T variant="label">Club</T>
      {open ? (
        <View style={{ marginTop: space.sm }}>
          <Field label="Creator's account email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" hint="The email they signed up with. They need an account first." />
          <Field label="Club name (optional)" value={name} onChangeText={setName} placeholder={`${creator.name}'s club`} />
          {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
          <Row gap={space.sm}>
            <Button label="Create club" icon="banner" small disabled={!valid} loading={create.isPending} onPress={submit} />
            <Button label="Cancel" variant="ghost" small onPress={() => setOpen(false)} />
          </Row>
        </View>
      ) : (
        <>
          <T variant="tiny" style={{ marginTop: space.xs }}>No club yet. A club lets {creator.name} run members-only challenges for fans who join with the code.</T>
          <Button label="Set up club" icon="banner" variant="ghost" small onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
    </View>
  );
}

function CreatorCard({ creator }: { creator: Creator }) {
  const update = useUpdateCreator();
  const rotate = useRotateCreatorLink();
  const [link, setLink] = useState<string | null>(null);
  const s = creator.stats;
  const newLink = () =>
    dialog.alert('New report link?', `${creator.name}'s current link stops working. Send them the new one.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Make new link', onPress: () => rotate.mutate(creator.id, { onSuccess: (r) => setLink(r.reportUrl) }) },
    ]);
  const toggle = () =>
    creator.active
      ? dialog.alert(`Turn off ${creator.code}?`, 'New sign-ups can no longer use this code. Everyone who already used it keeps counting.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Turn off', style: 'destructive', onPress: () => update.mutate({ id: creator.id, active: false }) },
        ])
      : update.mutate({ id: creator.id, active: true });
  return (
    <Card style={{ marginBottom: space.md, opacity: creator.active ? 1 : 0.7 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="heading">{creator.name}</T>
          <T variant="small">Code {creator.code}</T>
        </View>
        <Pill label={creator.active ? 'Active' : 'Off'} color={creator.active ? colors.success : colors.textMuted} />
      </Row>
      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        <Stat label="Link taps" value={s.linkTaps.ios + s.linkTaps.android + s.linkTaps.web} />
        <Stat label="Sign-ups" value={s.signups} />
        <Stat label="Last 30 days" value={s.signupsLast30Days} />
        <Stat label="Verified" value={s.verified} />
        <Stat label="Set up" value={s.setUp} />
        <Stat label="Active (30d)" value={s.activeLast30Days} />
        <Stat label="Paid ever" value={s.paidEver} />
        <Stat label="Paying now" value={s.payingNow} />
        <Stat label="Deleted" value={s.deleted} />
      </Row>
      <PayableSection payable={s.payable} onHold={s.payableOnHold} />
      <View style={{ marginTop: space.md }}>
        <T variant="label">Store link (for their bio)</T>
        <T variant="tiny" selectable style={{ marginTop: space.xs, color: colors.text }}>{creator.storeLink}</T>
        <Button label="Share store link" icon="link" variant="ghost" small onPress={() => void shareText('creator', creator.storeLink)} style={{ alignSelf: 'flex-start' }} />
      </View>
      <ClubSection creator={creator} />
      {rotate.error || update.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(rotate.error ?? update.error)}</Notice></View> : null}
      {link ? <ReportLink name={creator.name} url={link} onDone={() => setLink(null)} /> : null}
      <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
        <Button label="New report link" icon="refresh" variant="secondary" small loading={rotate.isPending} onPress={newLink} />
        <Button label={creator.active ? 'Turn off code' : 'Turn code back on'} variant="ghost" small loading={update.isPending} onPress={toggle} />
      </Row>
    </Card>
  );
}

export default function StaffCreators() {
  const creators = useCreators();
  const create = useCreateCreator();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [created, setCreated] = useState<{ name: string; url: string } | null>(null);
  const normalised = code.trim().toUpperCase();
  const codeError = normalised && !CODE.test(normalised) ? 'Use 3–20 letters and digits, no spaces.' : undefined;

  const submit = () =>
    create.mutate(
      { name: name.trim(), code: normalised },
      { onSuccess: (r) => { setCreated({ name: r.name, url: r.reportUrl }); setName(''); setCode(''); } },
    );

  return (
    <Screen title="Creators" subtitle="Influencer codes and their results" back refreshing={creators.isRefetching} onRefresh={() => void creators.refetch()}>
      <Notice>Each creator gets two links. The store link goes in their bio and posts: it opens the right store and tags the download for them in App Store Connect and Play Console. The report link is private, for them to follow their results. Followers who type the code at sign-up (or in their first week) are counted here and get a &quot;Joined with&quot; badge. Accounts deleted later still count. Give a creator a club to let anyone with the code join their members-only challenges, at any time.</Notice>

      <Section title="New creator">
        <Card>
          <Field label="Name" value={name} onChangeText={setName} placeholder={trMaybe('Maria Runs')} autoCorrect={false} />
          <Field label="Code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder={trMaybe('MARIA')} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={codeError} hint="What followers type. Letters and digits, 3–20." />
          {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
          <Button label="Create creator" icon="plus" loading={create.isPending} disabled={!name.trim() || !CODE.test(normalised)} onPress={submit} style={{ marginTop: space.sm }} />
        </Card>
        {created ? <ReportLink name={created.name} url={created.url} onDone={() => setCreated(null)} /> : null}
      </Section>

      <Section title="All creators">
        <Async query={creators}>
          {(rows) => (rows.length === 0
            ? <EmptyState icon="star" title="No creators yet" body="Create one above to get their code and report link." />
            : <>{rows.map((c) => <CreatorCard key={c.id} creator={c} />)}</>)}
        </Async>
      </Section>
    </Screen>
  );
}

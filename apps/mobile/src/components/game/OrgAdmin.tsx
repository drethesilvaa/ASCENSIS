import { APPEARANCE_OPTIONS, type QuestObjective } from '@ascensis/engine';
import { shareText } from '@/lib/share';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import {
  type ClubLinks,
  type OrganisationDetail,
  useClubInsights,
  useLaunchTemplate,
  useRemoveClubPhoto,
  useRemoveMember,
  useRetireTemplate,
  useUpdateClubProfile,
  useUploadClubPhoto,
} from '@/api/community';
import { useMe } from '@/api/hooks';
import { LineChart } from '@/components/ui/Chart';
import { Button, Card, Chip, DateField, Field, ListItem, Notice, Pill, Row, Section, T } from '@/components/ui';
import { GuildEmblem } from '@/components/game/Guild';
import { localToday } from '@/lib/challenges';
import { formatDate, formatNumber } from '@/lib/format';
import { trMaybe } from '@/lib/i18n';
import { describeObjective } from '@/lib/objectives';
import { pickProfilePhoto } from '@/services/photo';
import { colors, space } from '@/theme';
import { ClubAvatar, InsightTile } from './Club';
import { PlayerRow } from './index';
import { dialog } from '@/lib/dialog';

/** Lengths offered when launching a template. The API takes 1–31 days. */
export const DURATIONS = [3, 7, 14, 21, 30];

export function OrgChallenges({ org }: { org: OrganisationDetail }) {
  const today = localToday();
  return (
    <Section title="Challenges">
      {org.challenges.length === 0 ? (
        <Card><T variant="small" center>{org.canManage ? 'No challenges yet. Create a template, then launch it.' : 'No challenges yet.'}</T></Card>
      ) : (
        <Card style={{ paddingVertical: space.xs }}>
          {org.challenges.map((c) => {
            const live = c.startsOn <= today && c.endsOn >= today;
            return <ListItem key={c.id} icon="flag" title={c.title} detail={`${formatDate(c.startsOn, false)} – ${formatDate(c.endsOn, false)} · ${formatNumber(c.participants)} taking part${live ? ' · running now' : ''}`} onPress={() => router.push(`/challenges/${c.id}`)} />;
          })}
        </Card>
      )}
    </Section>
  );
}

export function OrgTemplates({ org }: { org: OrganisationDetail }) {
  const id = org.organisation.id;
  const launch = useLaunchTemplate(id);
  const retire = useRetireTemplate(id);
  const [open, setOpen] = useState<string | null>(null);
  const [startsOn, setStartsOn] = useState(localToday());
  const [days, setDays] = useState(14);

  return (
    <Section title="Challenge templates" action="New" onAction={() => router.push({ pathname: '/organisations/template', params: { id } })}>
      {(launch.error ?? retire.error) ? <Notice tone="danger">{errorMessage(launch.error ?? retire.error)}</Notice> : null}
      {org.templates.length === 0 ? (
        <Card><T variant="small" center>A template is a reusable challenge. Create one, then launch it whenever you like. Members get a notification when it launches.</T></Card>
      ) : org.templates.map((t) => (
        <Card key={t.id} style={{ marginBottom: space.sm }}>
          <T variant="bodyStrong">{t.title}</T>
          <T variant="small">{describeObjective(t.objective as unknown as QuestObjective)}{t.rewardXp ? ` · ${t.rewardXp} XP` : ''}</T>
          {t.prize ? <T variant="tiny" color={colors.gold}>{`Prize: ${t.prize}`}</T> : null}
          {t.description ? <T variant="tiny">{t.description}</T> : null}
          {open === t.id ? (
            <View style={{ marginTop: space.md }}>
              <DateField label="Starts" value={startsOn} onChange={setStartsOn} />
              <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
                {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
              </Row>
              {startsOn < localToday() ? <T variant="tiny" color={colors.danger}>A challenge must start today or later.</T> : null}
              <Row>
                <Button label="Cancel" variant="ghost" small onPress={() => setOpen(null)} style={{ flex: 1 }} />
                <Button label="Launch" small disabled={startsOn < localToday()} loading={launch.isPending} onPress={() => launch.mutate({ templateId: t.id, startsOn, durationDays: days }, { onSuccess: (c) => { setOpen(null); router.push(`/challenges/${c.id}`); } })} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            <Row style={{ marginTop: space.sm }}>
              <Button label="Launch" icon="flag" small onPress={() => { setOpen(t.id); setStartsOn(localToday()); }} style={{ flex: 1 }} />
              <Button label="Retire" variant="ghost" small onPress={() => dialog.alert(`Retire “${t.title}”?`, 'It will no longer be offered. Challenges already launched keep running.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Retire', style: 'destructive', onPress: () => retire.mutate(t.id) }])} style={{ flex: 1 }} />
            </Row>
          )}
        </Card>
      ))}
    </Section>
  );
}

export function OrgMembers({ org }: { org: OrganisationDetail }) {
  const id = org.organisation.id;
  const remove = useRemoveMember(id);
  const me = useMe();
  return (
    <Section title={org.membersHidden ? 'Organisers' : `Members (${org.memberCount ?? org.members.length})`} action={org.canManage ? 'Invite' : undefined} onAction={() => router.push({ pathname: '/organisations/invite', params: { id } })}>
      {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
      <Card style={{ paddingVertical: space.xs }}>
        {org.members.map((m) => {
          const removable = org.canManage && !m.isOwner && m.userId !== me.data?.id;
          const right = m.isOwner ? <Pill label="Owner" color={colors.gold} /> : m.role === 'organiser' ? <Pill label="Organiser" /> : m.founding ? <Pill label="Founding" icon="star" /> : null;
          return m.player ? (
            <PlayerRow
              key={m.userId}
              player={m.player}
              right={right}
              onPress={removable ? () => dialog.menu(m.player!.name, undefined, [
                { text: 'View profile', onPress: () => router.push(`/players/${m.userId}`) },
                { text: 'Remove from organisation', style: 'destructive', onPress: () => remove.mutate(m.userId) },
                { text: 'Cancel', style: 'cancel' },
              ]) : () => router.push(`/players/${m.userId}`)}
            />
          ) : null;
        })}
      </Card>
      {org.membersHidden ? <T variant="tiny" center style={{ marginTop: space.sm }}>Club members don’t see each other. Only the organisers can, plus anyone who joins the leaderboard.</T> : null}
    </Section>
  );
}

export function OrgInvited({ org }: { org: OrganisationDetail }) {
  if (!org.canManage || org.invitations.length === 0) return null;
  return (
    <Section title="Invited">
      <Card style={{ paddingVertical: space.xs }}>
        {org.invitations.map((i) => (i.player ? <PlayerRow key={i.id} player={i.player} right={<T variant="tiny">{`Invited ${formatDate(i.createdAt, false)}`}</T>} /> : null))}
      </Card>
    </Section>
  );
}

export function OrgRoster({ org }: { org: OrganisationDetail }) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exportRoster = async () => {
    setExporting(true);
    setError(null);
    try {
      // The roster is CSV, not JSON: the client hands non-JSON bodies back as `message`.
      const { message } = await api<{ message: string }>(`/organisations/${org.organisation.id}/roster.csv`);
      await shareText('export', message, { title: `${org.organisation.name} roster`, raw: true });
    } catch (e) {
      setError(errorMessage(e));
    }
    setExporting(false);
  };
  return (
    <Section title="Roster">
      <Card>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <T variant="small" style={{ marginBottom: space.md }}>{org.creator ? 'A CSV with each member’s character name, role and join date. No emails or training data.' : 'A CSV with each member’s display name, role and join date. No emails or training data.'}</T>
        <Button label="Export roster" icon="scroll" variant="secondary" small loading={exporting} onPress={() => void exportRoster()} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </Section>
  );
}

/** A creator club's guilds, this week's best first: the club's own league table. */
export function ClubGuilds({ org }: { org: OrganisationDetail }) {
  const guilds = org.guilds ?? [];
  return (
    <Section title={`Guild league${guilds.length ? ` (${guilds.length})` : ''}`}>
      {guilds.length === 0 ? (
        <Card><T variant="small" center>No guilds yet. A guild leader who is in this club can link their guild in Edit guild, and guilds compete here each week.</T></Card>
      ) : (
        <Card style={{ paddingVertical: space.xs }}>
          {guilds.map((g, i) => (
            <ListItem
              key={g.id}
              title={`${i + 1}. ${g.name} [${g.tag}]`}
              detail={`Level ${g.level} · ${g.members} members · ${formatNumber(g.weekScore)} XP per member this week${g.isOpen ? '' : ' · invite only'}`}
              right={<GuildEmblem emblem={g.emblem} photoUrl={g.photoUrl} frame={g.frame} size={32} />}
              onPress={() => router.push(`/guilds/${g.id}`)}
            />
          ))}
        </Card>
      )}
    </Section>
  );
}

/** Counts-only numbers for organisers: growth, weekly active members, challenge completion. */
export function ClubInsightsSection({ org, accent }: { org: OrganisationDetail; accent: string }) {
  const insights = useClubInsights(org.organisation.id, org.canManage);
  const d = insights.data;
  if (insights.error || !d) return null;
  return (
    <Section title="Insights">
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }} align="stretch">
        <InsightTile icon="users" label="Members" value={formatNumber(d.members)} hint={d.newThisWeek ? `+${formatNumber(d.newThisWeek)} this week` : 'No one new this week'} accent={accent} />
        <InsightTile icon="flame" label="Active this week" value={`${d.activeRate}%`} hint={`${formatNumber(d.activeThisWeek)} trained in the last 7 days`} accent={accent} />
      </Row>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.sm }} align="stretch">
        <InsightTile icon="dumbbell" label="Sessions logged" value={formatNumber(d.sessionsLast30Days)} hint="By members, last 30 days" accent={accent} />
        <InsightTile icon="trophy" label="On the leaderboard" value={formatNumber(d.leaderboardOptIns)} hint={d.averageReactions !== null ? `${d.averageReactions} fires per post` : 'Members who opted in'} accent={accent} />
      </Row>
      <Card style={{ marginTop: space.sm }}>
        <T variant="label" style={{ marginBottom: space.sm }}>Members, last 8 weeks</T>
        <LineChart series={[{ values: d.growth.map((g) => g.members), color: accent }]} height={110} min={0} label={trMaybe('Members over the last 8 weeks')} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
          <T variant="tiny">{formatDate(d.growth[0]!.weekStart, false)}</T>
          <T variant="tiny">This week</T>
        </Row>
      </Card>
      {d.challenges.length ? (
        <Card style={{ marginTop: space.sm, paddingVertical: space.xs }}>
          {d.challenges.slice(0, 5).map((c) => (
            <ListItem key={c.id} icon={c.id === d.bestChallenge?.id ? 'trophy' : 'flag'} title={c.title}
              detail={`${formatNumber(c.participants)} took part · ${c.completionRate}% finished`} onPress={() => router.push(`/challenges/${c.id}`)} />
          ))}
        </Card>
      ) : null}
      <T variant="tiny" center style={{ marginTop: space.sm }}>Counts only. Ascensis never shows you who trained or what they did.</T>
    </Section>
  );
}

const LINK_FIELDS: { key: keyof ClubLinks; label: string; hint: string }[] = [
  { key: 'instagram', label: 'Instagram', hint: 'Your handle, like @yourname' },
  { key: 'tiktok', label: 'TikTok', hint: 'Your handle' },
  { key: 'youtube', label: 'YouTube', hint: 'Your channel handle' },
  { key: 'website', label: 'Website', hint: 'A full https:// link' },
];

/** Organisers shape how the club looks: photo, bio, links and brand colour. */
export function ClubProfileEditor({ org }: { org: OrganisationDetail }) {
  const id = org.organisation.id;
  const save = useUpdateClubProfile(id);
  const upload = useUploadClubPhoto(id);
  const removePhoto = useRemoveClubPhoto(id);
  const [bio, setBio] = useState(org.profile?.bio ?? '');
  const [links, setLinks] = useState<ClubLinks>(org.profile?.links ?? {});
  const [accent, setAccent] = useState<string | null>(org.profile?.accentColor ?? null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const accentHex = APPEARANCE_OPTIONS.accentColor.find((c) => c.key === accent)?.color ?? colors.gold;

  const choosePhoto = async () => {
    setProblem(null);
    try {
      const picked = await pickProfilePhoto();
      if (!picked) return;
      setPreview(picked.uri);
      await upload.mutateAsync(picked.base64);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setPreview(null);
    }
  };

  const submit = () => {
    setSaved(false);
    const clean = Object.fromEntries(LINK_FIELDS.map((f) => [f.key, (links[f.key] ?? '').trim()])) as ClubLinks;
    save.mutate({ bio: bio.trim(), links: clean, accentColor: accent }, { onSuccess: () => setSaved(true) });
  };

  return (
    <Section title="Club profile">
      <Card>
        <View style={{ alignItems: 'center' }}>
          <ClubAvatar photoUrl={preview ?? org.profile?.photoUrl} name={org.organisation.name} accent={accentHex} size={92} />
          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Button label={org.profile?.photoUrl ? 'Change photo' : 'Add a club photo'} icon="plus" small variant="secondary" loading={upload.isPending} onPress={() => void choosePhoto()} />
            {org.profile?.photoUrl ? <Button label="Remove" small variant="ghost" loading={removePhoto.isPending} onPress={() => removePhoto.mutate()} /> : null}
          </Row>
          <T variant="tiny" center style={{ marginTop: space.sm, maxWidth: 300 }}>Shown on your club page and share cards, also to people who have not joined yet. Location data is removed.</T>
        </View>
        {problem ? <Notice tone="danger">{problem}</Notice> : null}

        <Field label="Bio" value={bio} onChangeText={setBio} maxLength={280} multiline hint={`${bio.length}/280 · What your club is about and what members get.`}
          style={{ minHeight: 80, paddingTop: space.md, textAlignVertical: 'top' }} />
        {LINK_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} value={links[f.key] ?? ''} onChangeText={(v) => setLinks((l) => ({ ...l, [f.key]: v }))} autoCapitalize="none" autoCorrect={false}
            keyboardType={f.key === 'website' ? 'url' : 'default'} hint={f.hint} />
        ))}

        <T variant="label" style={{ marginBottom: space.sm }}>Club colour</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
          {APPEARANCE_OPTIONS.accentColor.map((c) => (
            <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={trMaybe(`Colour: ${c.name}`)} accessibilityState={{ selected: accent === c.key }} onPress={() => setAccent(c.key)}
              style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: accent === c.key ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.color }} />
            </Pressable>
          ))}
        </Row>
        {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
        {saved && !save.isPending ? <Notice tone="success">Saved. Your club page is updated.</Notice> : null}
        <Button label="Save profile" loading={save.isPending} onPress={submit} />
      </Card>
    </Section>
  );
}

/** The club's share link and code, for bios, stories and stream overlays. */
export function ClubLinkCard({ org }: { org: OrganisationDetail }) {
  if (!org.creator) return null;
  const link = org.creator.clubUrl;
  return (
    <Section title="Your club link">
      <Card>
        <T variant="small" style={{ marginBottom: space.sm }}>{`Put this in your bio and stories. Fans tap it to open the club, or enter the code ${org.creator.code} when they sign up.${org.creator.active ? '' : ' Your code is turned off, so no one new can join.'}`}</T>
        {link ? <T variant="bodyStrong" selectable style={{ marginBottom: space.md }}>{link}</T> : null}
        <Button label="Share link" icon="share" small variant="secondary" style={{ alignSelf: 'flex-start' }}
          onPress={() => void shareText('club', link ?? org.creator!.code)} />
      </Card>
    </Section>
  );
}

import type { QuestObjective } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { useMe } from '@/api/hooks';
import { useLaunchTemplate, useOrganisation, useOrganisationTotals, useRemoveMember, useRetireTemplate, type OrganisationDetail } from '@/api/community';
import { PlayerRow, Stat } from '@/components/game';
import { GuildEmblem } from '@/components/game/Guild';
import { Async, Button, Card, Chip, DateField, ListItem, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { describeObjective } from '@/lib/objectives';
import { colors, space } from '@/theme';

const today = () => new Date().toISOString().slice(0, 10);
const DURATIONS = [7, 14, 21, 28];

export default function OrganisationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const org = useOrganisation(id);
  const totals = useOrganisationTotals(id);
  const remove = useRemoveMember(id);
  const me = useMe();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportRoster = async (name: string) => {
    setExporting(true);
    setExportError(null);
    try {
      // The roster is CSV, not JSON: the client hands non-JSON bodies back as `message`.
      const { message } = await api<{ message: string }>(`/organisations/${id}/roster.csv`);
      await Share.share({ title: `${name} roster`, message });
    } catch (e) {
      setExportError(errorMessage(e));
    }
    setExporting(false);
  };

  return (
    <Screen title={org.data?.organisation.name ?? 'Organisation'} back refreshing={org.isRefetching} onRefresh={() => { void org.refetch(); void totals.refetch(); }}>
      <Async query={org}>
        {(o) => (
          <>
            <Row style={{ marginBottom: space.md, flexWrap: 'wrap' }}>
              <Pill label={o.creator ? `Creator club · ${o.creator.name}` : o.organisation.kind} />
              <Pill label={o.isOwner ? 'Owner' : o.myRole === 'organiser' ? 'Organiser' : 'Member'} color={colors.gold} />
              {o.foundingMember ? <Pill label="Founding member" icon="star" color={colors.gold} /> : null}
            </Row>

            {o.creator && o.canManage ? (
              <Card style={{ marginBottom: space.md }}>
                <T variant="small">{`Fans join with your code ${o.creator.code}, from the Organisations screen or when they sign up.${o.creator.active ? '' : ' Your code is turned off, so no one new can join.'}`}</T>
              </Card>
            ) : null}

            {totals.data ? (
              <Card>
                <Row>
                  <Stat label="Members" value={totals.data.members} />
                  <Stat label="Challenges" value={totals.data.challenges} />
                  <Stat label="Taking part" value={totals.data.participants} />
                </Row>
                <T variant="tiny" center style={{ marginTop: space.sm }}>Group totals only. No one sees another member’s training.</T>
              </Card>
            ) : null}

            {o.organisation.kind === 'creator' ? <ClubGuilds org={o} /> : null}
            <Challenges org={o} />
            {o.canManage ? <Templates org={o} /> : null}
            {o.canManage && !o.creator ? (
              <Section title="Belts">
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="crest" title="Members by belt" detail="Time at each belt, and who meets the minimum time for their next grade." onPress={() => router.push({ pathname: '/organisations/belts', params: { id } })} />
                </Card>
              </Section>
            ) : null}

            <Section title={o.membersHidden ? 'Organisers' : `Members (${o.members.length})`} action={o.canManage ? 'Invite' : undefined} onAction={() => router.push({ pathname: '/organisations/invite', params: { id } })}>
              {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
              <Card style={{ paddingVertical: space.xs }}>
                {o.members.map((m) => {
                  const removable = o.canManage && !m.isOwner && m.userId !== me.data?.id;
                  const right = m.isOwner ? <Pill label="Owner" color={colors.gold} /> : m.role === 'organiser' ? <Pill label="Organiser" /> : m.founding ? <Pill label="Founding" icon="star" /> : null;
                  return m.player ? (
                    <PlayerRow
                      key={m.userId}
                      player={m.player}
                      right={right}
                      onPress={removable ? () => Alert.alert(m.player!.name, undefined, [
                        { text: 'View profile', onPress: () => router.push(`/players/${m.userId}`) },
                        { text: 'Remove from organisation', style: 'destructive', onPress: () => remove.mutate(m.userId) },
                        { text: 'Cancel', style: 'cancel' },
                      ]) : () => router.push(`/players/${m.userId}`)}
                    />
                  ) : null;
                })}
              </Card>
              {o.membersHidden ? <T variant="tiny" center style={{ marginTop: space.sm }}>Club members don’t see each other. Only the organisers can.</T> : null}
            </Section>

            {o.canManage && o.invitations.length > 0 ? (
              <Section title="Invited">
                <Card style={{ paddingVertical: space.xs }}>
                  {o.invitations.map((i) => (i.player ? <PlayerRow key={i.id} player={i.player} right={<T variant="tiny">{`Invited ${formatDate(i.createdAt, false)}`}</T>} /> : null))}
                </Card>
              </Section>
            ) : null}

            {o.canManage ? (
              <Section title="Roster">
                <Card>
                  {exportError ? <Notice tone="danger">{exportError}</Notice> : null}
                  <T variant="small" style={{ marginBottom: space.md }}>A CSV with each member’s display name, role and join date. No emails or training data.</T>
                  <Button label="Export roster" icon="scroll" variant="secondary" small loading={exporting} onPress={() => void exportRoster(o.organisation.name)} style={{ alignSelf: 'flex-start' }} />
                </Card>
              </Section>
            ) : null}

            {!o.isOwner ? (
              <Button
                label="Leave organisation"
                variant="ghost"
                onPress={() => Alert.alert(`Leave ${o.organisation.name}?`, o.creator ? `You stop counting toward its challenges and totals. You can join again with the code ${o.creator.code}.` : 'You stop counting toward its challenges and totals. An organiser can invite you again.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Leave', style: 'destructive', onPress: () => me.data && remove.mutate(me.data.id, { onSuccess: () => router.back() }) },
                ])}
                style={{ marginTop: space.xl }}
              />
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}

function Challenges({ org }: { org: OrganisationDetail }) {
  return (
    <Section title="Challenges">
      {org.challenges.length === 0 ? (
        <Card><T variant="small" center>{org.canManage ? 'No challenges yet. Create a template below, then launch it.' : 'No challenges yet.'}</T></Card>
      ) : (
        <Card style={{ paddingVertical: space.xs }}>
          {org.challenges.map((c) => {
            const live = c.startsOn <= today() && c.endsOn >= today();
            return <ListItem key={c.id} icon="flag" title={c.title} detail={`${formatDate(c.startsOn, false)} – ${formatDate(c.endsOn, false)} · ${formatNumber(c.participants)} taking part${live ? ' · running now' : ''}`} onPress={() => router.push(`/challenges/${c.id}`)} />;
          })}
        </Card>
      )}
    </Section>
  );
}

function Templates({ org }: { org: OrganisationDetail }) {
  const id = org.organisation.id;
  const launch = useLaunchTemplate(id);
  const retire = useRetireTemplate(id);
  const [open, setOpen] = useState<string | null>(null);
  const [startsOn, setStartsOn] = useState(today());
  const [days, setDays] = useState(14);

  return (
    <Section title="Challenge templates" action="New" onAction={() => router.push({ pathname: '/organisations/template', params: { id } })}>
      {(launch.error ?? retire.error) ? <Notice tone="danger">{errorMessage(launch.error ?? retire.error)}</Notice> : null}
      {org.templates.length === 0 ? (
        <Card><T variant="small" center>A template is a reusable challenge. Create one, then launch it whenever you like.</T></Card>
      ) : org.templates.map((t) => (
        <Card key={t.id} style={{ marginBottom: space.sm }}>
          <T variant="bodyStrong">{t.title}</T>
          <T variant="small">{describeObjective(t.objective as unknown as QuestObjective)}{t.rewardXp ? ` · ${t.rewardXp} XP` : ''}</T>
          {t.description ? <T variant="tiny">{t.description}</T> : null}
          {open === t.id ? (
            <View style={{ marginTop: space.md }}>
              <DateField label="Starts" value={startsOn} onChange={setStartsOn} />
              <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
                {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
              </Row>
              {startsOn < today() ? <T variant="tiny" color={colors.danger}>A challenge must start today or later.</T> : null}
              <Row>
                <Button label="Cancel" variant="ghost" small onPress={() => setOpen(null)} style={{ flex: 1 }} />
                <Button label="Launch" small disabled={startsOn < today()} loading={launch.isPending} onPress={() => launch.mutate({ templateId: t.id, startsOn, durationDays: days }, { onSuccess: (c) => { setOpen(null); router.push(`/challenges/${c.id}`); } })} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            <Row style={{ marginTop: space.sm }}>
              <Button label="Launch" icon="flag" small onPress={() => { setOpen(t.id); setStartsOn(today()); }} style={{ flex: 1 }} />
              <Button label="Retire" variant="ghost" small onPress={() => Alert.alert(`Retire “${t.title}”?`, 'It will no longer be offered. Challenges already launched keep running.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Retire', style: 'destructive', onPress: () => retire.mutate(t.id) }])} style={{ flex: 1 }} />
            </Row>
          )}
        </Card>
      ))}
    </Section>
  );
}

/** A creator club's guilds, this week's best first: the club's own league table. */
function ClubGuilds({ org }: { org: OrganisationDetail }) {
  const guilds = org.guilds ?? [];
  return (
    <Section title={`Guilds in this club${guilds.length ? ` (${guilds.length})` : ''}`}>
      {guilds.length === 0 ? (
        <Card><T variant="small" center>No guilds yet. A guild leader who is in this club can link their guild in Edit guild.</T></Card>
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

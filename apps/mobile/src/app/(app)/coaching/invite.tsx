import { DISCIPLINES } from '@ascensis/engine';
import { shareText } from '@/lib/share';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useInviteAthlete } from '@/api/community';
import { usePlayerSearch } from '@/api/hooks';
import type { PlayerCard } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Chip, Field, Icon, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { PaidGate } from '@/components/billing/PaidGate';
import { trMaybe } from '@/lib/i18n';

/** A coach invites an athlete they coach, for one discipline. */
function InviteAthleteScreen() {
  const [query, setQuery] = useState('');
  const search = usePlayerSearch(query);
  const [athlete, setAthlete] = useState<PlayerCard | null>(null);
  const [disciplineKey, setDisciplineKey] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const invite = useInviteAthlete();
  const sent = invite.data;

  if (sent && athlete) {
    return (
      <Screen title="Invitation sent" back>
        <Card>
          <Icon name="check" size={32} color={colors.success} />
          <T variant="title" style={{ marginTop: space.sm }}>{`${athlete.name} has been invited`}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{sent.emailed ? 'They got an email, and the invitation is also waiting in their Coaching screen.' : 'The email could not be sent, but the invitation is waiting in their Coaching screen. You can also send them the link.'}</T>
          <T variant="tiny" style={{ marginTop: space.sm }}>After they accept, Ascensis verifies the relationship. Then you can record their competition results.</T>
          {!sent.emailed ? <Button label="Share invitation link" icon="link" variant="secondary" onPress={() => void shareText('coach', sent.inviteUrl)} style={{ marginTop: space.md }} /> : null}
          <Button label="Done" onPress={() => router.back()} style={{ marginTop: space.md }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title="Invite an athlete"
      subtitle="Only invite athletes you really coach. Ascensis checks every coach relationship."
      back
      footer={<Button label="Send invitation" disabled={!athlete || !disciplineKey} loading={invite.isPending} onPress={() => athlete && disciplineKey && invite.mutate({ athleteId: athlete.userId, disciplineKey, note: note.trim() || undefined })} />}>
      {invite.error ? <Notice tone="danger">{errorMessage(invite.error)}</Notice> : null}

      <Section title="1. Athlete" style={{ marginTop: 0 }}>
        {athlete ? (
          <Card style={{ paddingVertical: space.xs }}>
            <PlayerRow player={athlete} highlight right={<Button label="Change" variant="ghost" small onPress={() => setAthlete(null)} />} />
          </Card>
        ) : (
          <>
            <Field label="Search by character name" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} placeholder={trMaybe('At least 2 letters')} />
            {(search.data?.players ?? []).length > 0 ? (
              <Card style={{ paddingVertical: space.xs }}>
                {search.data!.players.map((p) => <PlayerRow key={p.userId} player={p} onPress={() => setAthlete(p)} right={<Icon name="plus" size={18} color={colors.textFaint} />} />)}
              </Card>
            ) : query.trim().length >= 2 && !search.isFetching ? (
              <T variant="small">No athletes found. They may have hidden themselves from search.</T>
            ) : null}
          </>
        )}
      </Section>

      <Section title="2. Discipline you coach them in">
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {DISCIPLINES.map((d) => <Chip key={d.key} label={d.name} selected={disciplineKey === d.key} onPress={() => setDisciplineKey(d.key)} />)}
        </Row>
      </Section>

      <Section title="3. Note (optional)">
        <View>
          <Field label="A line for the athlete" value={note} onChangeText={setNote} maxLength={500} placeholder={trMaybe('Your coach at North Star Running Club')} />
        </View>
      </Section>
    </Screen>
  );
}

export default function InviteAthlete() {
  return <PaidGate feature="coach"><InviteAthleteScreen /></PaidGate>;
}

import { ACTIVITY_TYPES } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import { Button, Chip, DateField, Field, Notice, Row, Screen, Section, T, TimeField } from '@/components/ui';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const DURATIONS = [30, 45, 60, 90, 120];
/** The usual group sessions first; any training type is allowed. */
const COMMON = ['running', 'cycling', 'strength_training', 'walking', 'swimming', 'hiit', 'football', 'padel', 'bjj', 'climbing', 'yoga'];

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Plan a group session: when, how long, what counts, and where. */
export default function NewGuildEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [title, setTitle] = useState('');
  // The clock is read once, when the screen opens.
  const [now] = useState(() => Date.now());
  const [date, setDate] = useState(() => localDate(new Date(now + 86_400_000)));
  const [time, setTime] = useState('08:00');
  const [duration, setDuration] = useState(60);
  const [typeKey, setTypeKey] = useState<string | null>('running');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const create = useApiMutation<Record<string, unknown>>((body) => ({ path: `/guilds/${id}/events`, method: 'POST', body }));

  const startsAt = new Date(`${date}T${time.length === 5 ? time : '08:00'}:00`);
  const inPast = startsAt.getTime() < now - 3_600_000;
  const types = ACTIVITY_TYPES.filter((t) => COMMON.includes(t.key));

  return (
    <Screen
      title="Plan a session"
      back
      footer={<Button label="Plan session" disabled={title.trim().length < 3 || inPast} loading={create.isPending} onPress={() => create.mutate({ title: title.trim(), typeKey, startsAt: startsAt.toISOString(), durationMin: duration, location: location.trim(), note: note.trim() }, { onSuccess: () => router.back() })} />}>
      {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder={trMaybe('Sunday long run')} />
      <Row gap={space.md} align="flex-start">
        <View style={{ flex: 1 }}><DateField label="Day" value={date} onChange={setDate} /></View>
        <View style={{ flex: 1 }}><TimeField label="Start" value={time} onChange={setTime} /></View>
      </Row>
      {inPast ? <T variant="tiny" style={{ marginBottom: space.md }}>Pick a time that has not passed.</T> : null}
      <Section title="Length" style={{ marginTop: 0 }}>
        <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>{DURATIONS.map((m) => <Chip key={m} label={`${m} min`} selected={duration === m} onPress={() => setDuration(m)} />)}</Row>
      </Section>
      <Section title="What counts">
        <T variant="small" style={{ marginBottom: space.sm }}>Attendees who log this kind of workout around the session get the group bonus.</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
          <Chip label="Any workout" selected={typeKey === null} onPress={() => setTypeKey(null)} />
          {types.map((t) => <Chip key={t.key} label={t.name} selected={typeKey === t.key} onPress={() => setTypeKey(t.key)} />)}
        </ScrollView>
      </Section>
      <Section title="Details">
        <Field label="Where (optional)" value={location} onChangeText={setLocation} maxLength={80} placeholder={trMaybe('Park gates, north entrance')} hint="Only guild members see it. Keep it to a public meeting point." />
        <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={280} multiline placeholder={trMaybe('Easy pace, 10 km, coffee after')} style={{ minHeight: 64, paddingTop: space.md, textAlignVertical: 'top' }} />
      </Section>
    </Screen>
  );
}

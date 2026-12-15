import { useState } from 'react';
import { Image, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useCoaching, useDeleteProgressPhoto, useMyProgressPhotos, useShareProgressPhoto, useUnshareProgressPhoto, useUploadProgressPhoto, type ProgressPhoto } from '@/api/community';
import { Async, Button, Card, EmptyState, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { localToday } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { pickProfilePhoto } from '@/services/photo';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const uri = (photo: ProgressPhoto) => (photo.imageData ? `data:${photo.mimeType};base64,${photo.imageData}` : undefined);

/** The athlete's private photos. A coach sees one only after the athlete shares it with them. */
export default function ProgressPhotos() {
  const photos = useMyProgressPhotos();
  const coaching = useCoaching();
  const upload = useUploadProgressPhoto();
  const [selected, setSelected] = useState<string[]>([]);
  const coaches = new Map((coaching.data ?? []).filter((r) => r.role === 'athlete' && r.status === 'verified').map((r) => [r.coachId, r.coach?.name ?? tr('Your coach')]));
  const choose = async () => {
    const picked = await pickProfilePhoto();
    if (picked) upload.mutate({ takenOn: localToday(), mimeType: 'image/jpeg', data: picked.base64 });
  };
  // Picking a third photo replaces the older of the two being compared.
  const toggle = (id: string) => setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now.slice(-1), id]));
  const compare = (photos.data ?? []).filter((photo) => selected.includes(photo.id));

  return (
    <Screen title="Progress photos" subtitle="Private until you share them with a coach." back refreshing={photos.isRefetching} onRefresh={() => void photos.refetch()} footer={<Button label="Add a photo" loading={upload.isPending} onPress={() => void choose()} />}>
      {upload.error ? <Notice tone="danger">{errorMessage(upload.error)}</Notice> : null}
      <Notice>These photos never appear in your feed, public profile or challenges.</Notice>
      {compare.length === 2 ? (
        <Section title="Comparison">
          <Row gap={space.sm}>
            {compare.map((photo) => (
              <View key={photo.id} style={{ flex: 1 }}>
                <Image source={{ uri: uri(photo) }} style={{ width: '100%', aspectRatio: 0.75, borderRadius: 12, backgroundColor: colors.surfaceSunken }} />
                <T variant="tiny" center>{formatDate(photo.takenOn, false)}</T>
              </View>
            ))}
          </Row>
        </Section>
      ) : null}
      <Section title="Your photos">
        <Async query={photos}>
          {(items) => items.length === 0
            ? <EmptyState icon="eye" title="No photos yet" body="Add one to start your private history." />
            : <>{items.map((photo) => <PhotoCard key={photo.id} photo={photo} coaches={coaches} selected={selected.includes(photo.id)} onCompare={() => toggle(photo.id)} />)}</>}
        </Async>
      </Section>
    </Screen>
  );
}

function PhotoCard({ photo, coaches, selected, onCompare }: { photo: ProgressPhoto; coaches: Map<string, string>; selected: boolean; onCompare: () => void }) {
  const remove = useDeleteProgressPhoto();
  const share = useShareProgressPhoto();
  const unshare = useUnshareProgressPhoto();
  const error = remove.error ?? share.error ?? unshare.error;
  const confirmDelete = () => dialog.alert('Delete this photo?', 'It is removed for you and for any coach you shared it with.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(photo.id) },
  ]);
  return (
    <Card style={{ marginBottom: space.sm }}>
      <Row gap={space.sm}>
        <Image source={{ uri: uri(photo) }} style={{ width: 76, height: 96, borderRadius: 10, backgroundColor: colors.surfaceSunken }} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{photo.label ?? formatDate(photo.takenOn, false)}</T>
          {photo.label ? <T variant="small">{formatDate(photo.takenOn, false)}</T> : null}
          <Row style={{ marginTop: space.xs }}>
            <Button label={selected ? 'Selected' : 'Compare'} variant="secondary" small onPress={onCompare} />
            <Button label="Delete" variant="ghost" small loading={remove.isPending} onPress={confirmDelete} />
          </Row>
        </View>
      </Row>
      {[...coaches].map(([coachId, name]) => (
        <Toggle key={coachId} label={`Share with ${name}`} value={photo.shares?.includes(coachId) ?? false} onChange={(on) => (on ? share : unshare).mutate({ photoId: photo.id, coachId })} />
      ))}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
    </Card>
  );
}

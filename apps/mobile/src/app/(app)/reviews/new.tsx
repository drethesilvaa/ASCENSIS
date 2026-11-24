import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { PROOF_KINDS, useAddProof, useRequestReview, type ProofKind } from '@/api/community';
import { Button, Card, Chip, Field, Notice, Row, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const isUrl = (value: string) => /^https?:\/\/\S+\.\S+/i.test(value.trim());

/**
 * Ask staff to look at a result that was held for review, with optional proof.
 * Opened from a held activity or assessment: ?activityId=… or ?assessmentId=…, plus ?label= for the heading.
 */
export default function RequestReview() {
  const { activityId, assessmentId, label } = useLocalSearchParams<{ activityId?: string; assessmentId?: string; label?: string }>();
  const request = useRequestReview();
  const addProof = useAddProof();
  const [reason, setReason] = useState('');
  const [kind, setKind] = useState<ProofKind>('race_link');
  const [uri, setUri] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const proofGiven = uri.trim().length > 0;
  const canSend = reason.trim().length >= 3 && (!proofGiven || isUrl(uri)) && (!!activityId || !!assessmentId);

  const send = () => {
    setError(null);
    request.mutate({ activityId, assessmentId, reason: reason.trim() }, {
      onSuccess: ({ review }) => {
        if (!proofGiven) return router.replace('/reviews');
        addProof.mutate({ reviewId: review.id, kind, uri: uri.trim(), note: note.trim() || undefined }, {
          onSuccess: () => router.replace('/reviews'),
          // The request is in; only the proof failed. It can be added again from the list.
          onError: (e) => { setError(`Your request was sent, but the proof was not added: ${errorMessage(e)} You can add it from Result reviews.`); },
        });
      },
      onError: (e) => setError(e instanceof ApiError && e.status === 409 ? 'A review of this result is already waiting. You can add proof to it from Result reviews.' : errorMessage(e)),
    });
  };

  return (
    <Screen
      title="Ask for a review"
      subtitle={label ? `For: ${label}` : undefined}
      back
      footer={<Button label="Send to the Ascensis team" onPress={send} loading={request.isPending || addProof.isPending} disabled={!canSend} />}>
      <Notice title="Why was it held?">A result is held when it is far outside what your history suggests. Until someone checks it, it does not count toward your progress. Proof makes the check faster.</Notice>
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Section title="What should we know?">
        <Field label="Your explanation" value={reason} onChangeText={setReason} maxLength={500} multiline placeholder={trMaybe('It was a race with official timing. Here is the result page.')} style={{ minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' }} hint={`${reason.trim().length}/500 · at least 3 characters`} />
      </Section>

      <Section title="Proof (optional)">
        <Card>
          <T variant="small" style={{ marginBottom: space.md }}>A link that shows the result: an official race result, a video, or a document stored online. Only staff reviewers see it.</T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
            {PROOF_KINDS.map((k) => <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
          </Row>
          <Field label="Link" value={uri} onChangeText={setUri} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={trMaybe('https://')} error={proofGiven && !isUrl(uri) ? 'Enter a full link starting with https://' : undefined} />
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={1000} placeholder={trMaybe('Bib 412, second wave')} />
        </Card>
      </Section>
    </Screen>
  );
}

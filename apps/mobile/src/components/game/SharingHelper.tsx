import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import type { PublicJourneySummary } from '@/api/types';
import { Button, Card, Icon, type IconName, Row, T } from '@/components/ui';
import { colors, space } from '@/theme';

/** The profile switches that friends' view depends on, and what each one shows. */
export type ShareField = 'publicActivitySummary' | 'publicRecognition' | 'publicActivityPhotos' | 'publicRecentActivities';

const WHAT: Record<ShareField, string> = {
  publicRecentActivities: 'activities',
  publicActivityPhotos: 'photos',
  publicRecognition: 'trophies',
  publicActivitySummary: 'training summary',
};

const DISMISSED = 'ascensis.sharingHelper.dismissed';

function useShare() {
  return useApiMutation<Partial<Record<ShareField, boolean>>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
}

/** Which of your sections friends cannot see, read from your own profile summary. */
export function hiddenFromFriends(summary: PublicJourneySummary): ShareField[] {
  const hidden: ShareField[] = [];
  if (summary.recentActivities === null) hidden.push('publicRecentActivities');
  if (summary.photos === null) hidden.push('publicActivityPhotos');
  if (summary.trophies === null) hidden.push('publicRecognition');
  if (summary.activity === null) hidden.push('publicActivitySummary');
  return hidden;
}

function list(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * On your own profile: what your friends cannot see, with one tap to share it
 * all. "Not now" hides it on this device until something else gets hidden.
 */
export function SharingBanner({ summary }: { summary: PublicJourneySummary }) {
  const hidden = hiddenFromFriends(summary);
  const share = useShare();
  const signature = [...hidden].sort().join(',');
  const [dismissed, setDismissed] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    void getSecret(DISMISSED).then((value) => setDismissed(value), () => setDismissed(null));
  }, []);

  // Wait for the stored choice so the banner does not flash in and out.
  if (hidden.length === 0 || dismissed === undefined || dismissed === signature) return null;

  const dismiss = () => {
    setDismissed(signature);
    void setSecret(DISMISSED, signature).catch(() => undefined);
  };

  return (
    <Card style={{ marginTop: space.md, backgroundColor: colors.goldSoft }} label="Sharing with friends">
      <Row align="flex-start">
        <Icon name="users" color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">Friends can’t see your {list(hidden.map((f) => WHAT[f]))}</T>
          <T variant="small" style={{ marginTop: space.xs }}>
            Only accepted friends ever see these. Notes, heart rate, body data and locations always stay private.
          </T>
          {share.error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }}>{errorMessage(share.error)}</T> : null}
        </View>
      </Row>
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button
          label={hidden.length > 1 ? 'Share all with friends' : 'Share with friends'}
          small
          loading={share.isPending}
          onPress={() => share.mutate(Object.fromEntries(hidden.map((f) => [f, true])))}
          style={{ flex: 1 }}
        />
        <Button label="Choose" variant="secondary" small onPress={() => router.push('/settings/privacy')} />
      </Row>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={dismiss} style={{ alignSelf: 'center', marginTop: space.sm }}>
        <T variant="small" color={colors.textMuted}>Not now</T>
      </Pressable>
    </Card>
  );
}

/**
 * In place of a section friends cannot see: say so, and turn that one
 * switch on with a single tap.
 */
export function ShareSection({ field, icon = 'eye', body }: { field: ShareField; icon?: IconName; body: string }) {
  const share = useShare();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
      <Icon name={icon} color={colors.textMuted} />
      <T variant="small" center style={{ marginTop: space.sm }}>{body}</T>
      {share.error ? <T variant="small" color={colors.danger} center style={{ marginTop: space.xs }}>{errorMessage(share.error)}</T> : null}
      <Button
        label={`Share ${WHAT[field]} with friends`}
        small
        loading={share.isPending}
        onPress={() => share.mutate({ [field]: true })}
        style={{ marginTop: space.md }}
      />
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/settings/privacy')} style={{ marginTop: space.sm }}>
        <T variant="small" color={colors.textMuted}>More privacy settings</T>
      </Pressable>
    </Card>
  );
}

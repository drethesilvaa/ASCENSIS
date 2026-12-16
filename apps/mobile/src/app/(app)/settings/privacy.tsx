import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useApiMutation, useMe } from '@/api/hooks';
import { Async, Card, ListItem, Screen, Section, T, Toggle } from '@/components/ui';
import { useSafety } from '@/api/community';
import { space } from '@/theme';
import { SharingChoice } from '@/components/game/SharingChoice';
import { analyticsAvailable, analyticsConsent, setAnalyticsConsent } from '@/services/monitoring';

export default function PrivacySettings() {
  const me = useMe();
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const safety = useSafety();
  const [analytics, setAnalytics] = useState(false);
  useEffect(() => {
    void analyticsConsent().then((allowed) => setAnalytics(allowed === true));
  }, []);

  return (
    <Screen title="Privacy" back>
      <Section title="People" style={{ marginTop: 0 }}>
        <Card style={{ paddingVertical: space.xs }}>
          <ListItem
            icon="lock"
            title="Blocked and muted"
            detail={safety.data ? `${safety.data.blocked.length} blocked · ${safety.data.muted.length} muted` : 'Athletes you have blocked or muted'}
            onPress={() => router.push('/settings/blocked')}
          />
        </Card>
      </Section>

      {me.data?.profile.publicSessionDetails !== undefined ? (
        <Section title="What friends see">
          <Card>
            <SharingChoice />
          </Card>
        </Section>
      ) : null}

      <Section title="Visibility">
        <Card>
          <Async query={me}>
            {(m) => (
              <>
                <Toggle
                  label="Appear on leaderboards and in search"
                  description="When off, other athletes cannot find you or see you ranked. Friends and guild mates still can."
                  value={m.profile.leaderboardVisible}
                  onChange={(v) => saveProfile.mutate({ leaderboardVisible: v })}
                />
                <Toggle
                  label="Show my age bracket"
                  description="If enabled, you may appear in age-bracket leaderboards. Your birth year is never shown."
                  value={m.profile.ageBracketVisible}
                  onChange={(v) => saveProfile.mutate({ ageBracketVisible: v })}
                />
                <Toggle
                  label="Share my journey summary"
                  description="Accepted friends can see aggregate active days, sessions and training focus from the last 28 days."
                  value={m.profile.publicActivitySummary}
                  onChange={(v) => saveProfile.mutate({ publicActivitySummary: v })}
                />
                <Toggle
                  label="Share achievements and evolutions"
                  description="Accepted friends can see your recent recognition, sticker book and public journey milestones."
                  value={m.profile.publicRecognition}
                  onChange={(v) => saveProfile.mutate({ publicRecognition: v })}
                />
                <Toggle
                  label="Share personal records"
                  description="Accepted friends can see selected records. Workout details, locations and health data remain private."
                  value={m.profile.publicRecords}
                  onChange={(v) => saveProfile.mutate({ publicRecords: v })}
                />
                <Toggle
                  label="Share test results"
                  description="Accepted friends see your standardized test scores in their feed and on the test screen. Measured values, estimates and held results stay private."
                  value={m.profile.publicTestResults ?? false}
                  onChange={(v) => saveProfile.mutate({ publicTestResults: v })}
                />
                <Toggle
                  label="Share recent activities"
                  description="Accepted friends can see your latest workouts and matches: type, date, duration and headline numbers like distance or volume. Notes and heart rate stay private. “What friends see” sets how much of each session they get."
                  value={m.profile.publicRecentActivities}
                  onChange={(v) => saveProfile.mutate({ publicRecentActivities: v })}
                />
                <Toggle
                  label="Show my workouts to my guilds"
                  description="Guild mates see your workouts in the guild feed and can give kudos: type, time, duration and headline numbers. Never photos, routes, notes or heart rate."
                  value={m.profile.guildFeedVisible ?? true}
                  onChange={(v) => saveProfile.mutate({ guildFeedVisible: v })}
                />
                <Toggle
                  label="Let guild mates cheer me on"
                  description="A cheer is a single encouraging notification from a guild mate, at most one per guild each week."
                  value={m.profile.guildCheers ?? true}
                  onChange={(v) => saveProfile.mutate({ guildCheers: v })}
                />
                {m.profile.publicSessionDetails !== false ? (
                <Toggle
                  label="Share event photos"
                  description="Accepted friends can see photos attached to your fitness and sport events. They never appear publicly or on leaderboards."
                  value={m.profile.publicActivityPhotos}
                  onChange={(v) => saveProfile.mutate({ publicActivityPhotos: v })}
                />
                ) : null}
                {m.profile.publicSessionDetails === undefined ? (
                <Toggle
                  label="Share route maps"
                  description="Accepted friends see the GPS route of your recent activities, and the pitch heat map of football and rugby. The first and last 200 m of a route are always cut off so your start and finish (often your home) stay private."
                  value={m.profile.publicActivityRoutes ?? false}
                  onChange={(v) => saveProfile.mutate({ publicActivityRoutes: v })}
                />
                ) : null}
                {m.profile.publicSessionDetails !== false ? (
                <Toggle
                  label="Share match results"
                  description="Accepted friends see the result and score of your football, basketball, tennis and other match sessions. Needs “Share recent activities” on. The opponent's name and your heart rate stay private."
                  value={m.profile.publicMatchResults ?? false}
                  onChange={(v) => saveProfile.mutate({ publicMatchResults: v })}
                />
                ) : null}
              </>
            )}
          </Async>
          <T variant="tiny">These controls affect accepted friends. Your body measurements, sleep, nutrition, locations and health data are never shown on a public profile; routes reach friends only with route maps on.</T>
        </Card>
      </Section>

      {analyticsAvailable ? (
        <Section title="Analytics">
          <Card>
            <Toggle
              label="Share usage analytics"
              description="Which screens you open and actions like logging an activity or claiming a quest. Never your health data, measurements, notes, photos, name or email."
              value={analytics}
              onChange={(v) => {
                setAnalytics(v);
                void setAnalyticsConsent(v);
              }}
            />
            <T variant="tiny">Crash reports are always sent so we can fix problems. They contain the technical error and your account id only.</T>
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

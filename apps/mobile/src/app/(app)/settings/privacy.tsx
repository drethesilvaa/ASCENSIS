import { useEffect, useState } from 'react';
import { useApiMutation, useMe } from '@/api/hooks';
import { Async, Card, Screen, Section, T, Toggle } from '@/components/ui';
import { analyticsAvailable, analyticsConsent, setAnalyticsConsent } from '@/services/monitoring';

export default function PrivacySettings() {
  const me = useMe();
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const [analytics, setAnalytics] = useState(false);
  useEffect(() => {
    void analyticsConsent().then((allowed) => setAnalytics(allowed === true));
  }, []);

  return (
    <Screen title="Privacy" back>
      <Section title="Visibility" style={{ marginTop: 0 }}>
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
                  description="Accepted friends can see your recent recognition and public journey milestones."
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
                  label="Share event photos"
                  description="Accepted friends can see photos attached to your fitness and sport events. They never appear publicly or on leaderboards."
                  value={m.profile.publicActivityPhotos}
                  onChange={(v) => saveProfile.mutate({ publicActivityPhotos: v })}
                />
              </>
            )}
          </Async>
          <T variant="tiny">These controls affect accepted friends. Your body measurements, sleep, nutrition, locations and health data are never shown on a public profile.</T>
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

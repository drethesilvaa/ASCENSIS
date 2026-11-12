import { useApiMutation, useMe } from '@/api/hooks';
import { Async, Card, Screen, Section, T, Toggle } from '@/components/ui';

export default function PrivacySettings() {
  const me = useMe();
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));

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
    </Screen>
  );
}

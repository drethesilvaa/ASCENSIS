import { router } from 'expo-router';
import { shareText } from '@/lib/share';
import { useState } from 'react';
import { Platform } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { Button, Card, Notice, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';

export default function DataSettings() {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportData = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const data = await api<Record<string, unknown>>('/me/export');
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ascensis-export.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await shareText('export', json, { title: 'Ascensis data export', raw: true });
      }
    } catch (e) {
      setExportError(errorMessage(e));
    }
    setExporting(false);
  };

  return (
    <Screen title="Your data" back>
      <Section title="Import" style={{ marginTop: 0 }}>
        <Card>
          <T variant="small" style={{ marginBottom: space.md }}>Bring your past workouts from FitNotes, Hevy or Strong, using the CSV file those apps export.</T>
          <Button label="Import workout history" variant="secondary" small onPress={() => router.push('/settings/import')} style={{ alignSelf: 'flex-start' }} />
        </Card>
      </Section>

      <Section title="Export">
        <Card>
          {exportError ? <Notice tone="danger">{exportError}</Notice> : null}
          <T variant="small" style={{ marginBottom: space.md }}>Everything Ascensis holds about you (profile, activities and photos, results, bodyweight, XP and calculation history, coaching, guilds, cycle tracking and settings) as one JSON file. Sign-in tokens are left out.</T>
          <Button label="Export my data" variant="secondary" small loading={exporting} onPress={() => void exportData()} style={{ alignSelf: 'flex-start' }} />
        </Card>
      </Section>
    </Screen>
  );
}

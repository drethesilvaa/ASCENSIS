import { useState } from 'react';
import { View, type ViewStyle } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { Button, Notice } from '@/components/ui';
import { saved } from '@/lib/cycleHaptics';
import { exportFile } from '@/lib/exportFile';
import { useT } from '@/lib/i18n';
import { showProLimit } from '@/lib/proLimit';
import { space } from '@/theme';
import { useHasPro } from './ProPaywall';

/** A Pro export (sessions CSV, route GPX). Without Pro it offers Pro instead of calling the API. */
export function ExportButton({ path, label, style }: { path: string; label: string; style?: ViewStyle }) {
  const { t } = useT();
  const hasPro = useHasPro();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (!hasPro) { showProLimit('export', 0); return; }
    setBusy(true); setError(null);
    try {
      await exportFile(path);
      saved();
    } catch (e) {
      // `pro_limit` is offered by the query client's handler; anything else is shown here.
      if (!(e instanceof ApiError && e.code === 'pro_limit')) setError(errorMessage(e));
      else showProLimit('export', 0);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={style}>
      <Button label={hasPro ? label : `${label} · ${t('pro.badge')}`} icon="share" small variant="secondary" loading={busy} disabled={busy} onPress={() => void run()} style={{ alignSelf: 'flex-start' }} />
      {error ? <View style={{ marginTop: space.xs }}><Notice tone="danger">{error}</Notice></View> : null}
    </View>
  );
}

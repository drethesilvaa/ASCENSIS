import { useQueryClient } from '@tanstack/react-query';
import { track } from '@/services/monitoring';
import { requireOptionalNativeModule } from 'expo';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { useImportJobs } from '@/api/hooks';
import { Async, Button, Card, Chip, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { addPart, CsvImportError, emptySummary, prepareCsv, type ImportPartResult, type ImportSource, type ImportSummary, type PreparedCsv } from '@/lib/csvImport';
import { formatDate, formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

const SOURCES: { value: ImportSource; label: string }[] = [
  { value: 'fitnotes', label: 'FitNotes' },
  { value: 'hevy', label: 'Hevy' },
  { value: 'strong', label: 'Strong' },
];
const sourceName = (key: string) => SOURCES.find((s) => s.value === key)?.label ?? key;

/** A sanity cap: years of history is well under this. Larger files are split into parts anyway; this keeps a wrong file from being read into memory. */
const MAX_FILE_BYTES = 8_000_000;

type Picked = { name: string; prepared: PreparedCsv };
type Phase =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'ready'; file: Picked }
  | { kind: 'uploading'; file: Picked; part: number }
  | { kind: 'done'; file: Picked; summary: ImportSummary };

/**
 * The document picker is a native module. An app binary built before it was added
 * (an old dev client, or a store build receiving an over-the-air update) does not
 * have it, and importing it at the top of the file would crash the whole app. It is
 * loaded only when needed, and only if the binary includes it.
 */
const PICKER_AVAILABLE = Platform.OS === 'web' || requireOptionalNativeModule('ExpoDocumentPicker') != null;

async function readPickedFile(asset: DocumentPickerAsset): Promise<string> {
  // On the web the picker hands back a browser File; on phones a local copy we can read.
  if (Platform.OS === 'web' && asset.file) return asset.file.text();
  return new File(asset.uri).text();
}

export default function ImportHistory() {
  const client = useQueryClient();
  const jobs = useImportJobs();
  const [source, setSource] = useState<ImportSource>('fitnotes');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    setError(null);
    if (!PICKER_AVAILABLE) {
      setError('Importing files needs the latest version of the app. Update it from the store and try again.');
      return;
    }
    const DocumentPicker = await import('expo-document-picker');
    const result = await DocumentPicker.getDocumentAsync({
      // Some apps save CSVs as plain text, so accept both.
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    if (asset.size && asset.size > MAX_FILE_BYTES) {
      setError('This file is too large to import. Export a shorter date range and try again.');
      return;
    }
    setPhase({ kind: 'reading' });
    try {
      const prepared = prepareCsv(await readPickedFile(asset));
      setPhase({ kind: 'ready', file: { name: asset.name, prepared } });
    } catch (e) {
      setError(e instanceof CsvImportError ? e.message : 'This file could not be read. Make sure it is a CSV export.');
      setPhase({ kind: 'idle' });
    }
  };

  const upload = async (file: Picked) => {
    setError(null);
    let summary = emptySummary();
    for (const [index, part] of file.prepared.parts.entries()) {
      setPhase({ kind: 'uploading', file, part: index });
      try {
        const result = await api<ImportPartResult>('/imports/csv', { method: 'POST', body: { source, csv: part.csv } });
        summary = addPart(summary, part, result);
      } catch (e) {
        // Keep going: each part is a separate import, and a retry later skips what already arrived.
        summary = { ...summary, failedParts: [...summary.failedParts, { part: index + 1, message: errorMessage(e) }] };
      }
    }
    track('import_completed', { source, parts: file.prepared.parts.length, failedParts: summary.failedParts.length });
    setPhase({ kind: 'done', file, summary });
    // New activities change almost every screen (XP, records, attributes, history).
    void client.invalidateQueries();
  };

  const busy = phase.kind === 'reading' || phase.kind === 'uploading';

  return (
    <Screen title="Import workout history" subtitle="Bring your past workouts from another training app." back refreshing={jobs.isRefetching} onRefresh={() => void jobs.refetch()}>
      {/* Step 1 */}
      <Section title="1. Which app is it from?" style={{ marginTop: 0 }}>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {SOURCES.map((s) => (
            <Chip key={s.value} label={s.label} selected={source === s.value} onPress={() => !busy && setSource(s.value)} />
          ))}
        </Row>
      </Section>

      {/* Step 2 */}
      <Section title="2. Export your workouts">
        <Card>
          <T variant="small">In {sourceName(source)}, open its settings and export your workouts as a <T variant="bodyStrong">CSV file</T>. Save the file to your phone (Files, Drive or iCloud) so you can pick it below.</T>
        </Card>
      </Section>

      {/* Step 3 */}
      <Section title="3. Choose the file">
        <Card>
          {!PICKER_AVAILABLE ? <Notice tone="warning">Importing files needs the latest version of the app. Update it from the store to use this.</Notice> : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}

          {phase.kind === 'idle' || phase.kind === 'reading' ? (
            <Button label="Choose CSV file" icon="scroll" loading={phase.kind === 'reading'} onPress={() => void pick()} />
          ) : null}

          {phase.kind === 'ready' ? (
            <>
              <FileRow file={phase.file} />
              <Button label={`Import ${formatNumber(phase.file.prepared.rows)} rows from ${sourceName(source)}`} onPress={() => void upload(phase.file)} style={{ marginTop: space.md }} />
              <Button label="Choose another file" variant="ghost" onPress={() => void pick()} style={{ marginTop: space.xs }} />
            </>
          ) : null}

          {phase.kind === 'uploading' ? (
            <>
              <FileRow file={phase.file} />
              <T variant="small" style={{ marginTop: space.md, marginBottom: space.sm }}>
                {phase.file.prepared.parts.length > 1 ? `Importing part ${phase.part + 1} of ${phase.file.prepared.parts.length}…` : 'Importing…'} Keep the app open.
              </T>
              <ProgressBar value={phase.part + 1} max={phase.file.prepared.parts.length} />
            </>
          ) : null}

          {phase.kind === 'done' ? (
            <>
              <Result summary={phase.summary} />
              <Button label="Import another file" variant="secondary" onPress={() => { setPhase({ kind: 'idle' }); void pick(); }} style={{ marginTop: space.md }} />
            </>
          ) : null}
        </Card>
      </Section>

      <Section title="Good to know">
        <Card>
          {[
            ['Strength sets and cardio', 'Sets with reps and weight for exercises Ascensis knows, plus runs, walks, rides and swims with duration and distance.'],
            ['Safe to repeat', 'Importing the same file again skips the workouts you already have.'],
            ['XP only for the last 7 days', 'Older workouts earn no XP, but they still count toward your records and attributes.'],
            ['Marked as imported', 'Imported workouts count like workouts you typed in. They never count as verified results.'],
          ].map(([title, body]) => (
            <Row key={title} align="flex-start" style={{ paddingVertical: space.xs }}>
              <Icon name="check" size={18} color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{title}</T>
                <T variant="small">{body}</T>
              </View>
            </Row>
          ))}
        </Card>
      </Section>

      <Section title="Past imports">
        <Async query={jobs} empty={<T variant="small">No imports yet.</T>}>
          {(list) =>
            list.length === 0 ? (
              <T variant="small">No imports yet.</T>
            ) : (
              <Card style={{ paddingVertical: space.xs }}>
                {list.map((job) => (
                  <Row key={job.id} style={{ paddingVertical: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong">{sourceName(job.source)}</T>
                      <T variant="tiny">{formatDate(job.createdAt, false)}</T>
                      {job.status === 'completed' ? (
                        <T variant="small">{`${formatNumber(job.imported)} workouts added from ${formatNumber(job.received)} rows${job.rejected ? ` · ${formatNumber(job.rejected)} skipped` : ''}`}</T>
                      ) : job.error ? (
                        <T variant="small" color={colors.danger} numberOfLines={2}>{job.error}</T>
                      ) : null}
                    </View>
                    <Pill label={statusLabel(job.status)} color={job.status === 'completed' ? colors.success : job.status === 'failed' ? colors.danger : colors.textMuted} />
                  </Row>
                ))}
              </Card>
            )
          }
        </Async>
      </Section>
    </Screen>
  );
}

const statusLabel = (status: string) => ({ completed: 'Done', failed: 'Failed', processing: 'Importing', queued: 'Waiting' })[status] ?? status;

function FileRow({ file }: { file: Picked }) {
  return (
    <Row>
      <Icon name="scroll" color={colors.gold} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>{file.name}</T>
        <T variant="tiny">{`${formatNumber(file.prepared.rows)} rows`}</T>
      </View>
    </Row>
  );
}

function Result({ summary }: { summary: ImportSummary }) {
  const nothingNew = summary.imported === 0 && summary.failedParts.length === 0;
  return (
    <View>
      {summary.failedParts.length > 0 ? (
        <Notice tone="warning" title="Part of the file was not imported">
          {`${summary.failedParts.map((f) => `Part ${f.part}: ${f.message}`).join('\n')}\nImport the same file again to retry. Workouts that already arrived are skipped.`}
        </Notice>
      ) : (
        <Notice tone={nothingNew ? 'info' : 'success'} title={nothingNew ? 'Nothing new to import' : 'Import finished'}>
          {nothingNew ? 'Every workout in this file is already in Ascensis, or none of its rows could be used.' : 'Your workouts are in. Your records and attributes have been recalculated.'}
        </Notice>
      )}

      <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
        <Count label="Rows read" value={summary.received} />
        <Count label="Workouts added" value={summary.imported} color={colors.success} />
        <Count label="Already there" value={summary.duplicates} />
        <Count label="Skipped" value={summary.rejected} color={summary.rejected ? colors.warning : undefined} />
      </Row>

      {summary.errors.length > 0 ? (
        <View style={{ marginTop: space.md }}>
          <T variant="label" style={{ marginBottom: space.xs }}>Skipped rows</T>
          {summary.errors.slice(0, 30).map((e, i) => (
            <T key={`${e.line}-${i}`} variant="small">{`Line ${e.line}: ${e.message}`}</T>
          ))}
          {summary.errors.length > 30 ? <T variant="tiny">{`…and ${summary.errors.length - 30} more.`}</T> : null}
          <T variant="tiny" style={{ marginTop: space.xs }}>Rows are skipped when the exercise is not one Ascensis knows yet, or the date or reps are missing.</T>
        </View>
      ) : null}
    </View>
  );
}

function Count({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <T variant="numberSmall" color={color}>{formatNumber(value)}</T>
      <T variant="tiny" center>{label}</T>
    </View>
  );
}

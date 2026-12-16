import { Platform } from 'react-native';
import { api } from '@/api/client';

/** What the API's Pro exports return: a file's name, type and text. */
interface ExportedFile { filename: string; mimeType: string; content: string }

/**
 * Downloads a Pro export (sessions CSV, route GPX) and hands it to the user: a download on web,
 * the share sheet as a real file on phones (so it opens in Files, Strava, Garmin and others).
 * A free account gets `pro_limit`, which the query client turns into the "Get Pro" offer.
 */
export async function exportFile(path: string): Promise<void> {
  const file = await api<ExportedFile>(path);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([file.content], { type: file.mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const out = new File(Paths.cache, file.filename);
  if (out.exists) out.delete();
  out.create();
  out.write(file.content);
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(out.uri, { mimeType: file.mimeType, dialogTitle: file.filename, UTI: file.mimeType === 'text/csv' ? 'public.comma-separated-values-text' : 'com.topografix.gpx' });
}

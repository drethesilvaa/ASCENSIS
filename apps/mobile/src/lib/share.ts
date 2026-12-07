import { Share } from 'react-native';
import { tr } from '@/lib/i18n';
import { track } from '@/services/monitoring';

/**
 * Every text the app hands to the share sheet goes through here. That keeps
 * three things true in one place: the text is in the athlete's language, a
 * share is counted (by kind, never by content), and a failure to open the
 * sheet never throws into a screen.
 *
 * Do not call `Share.share` anywhere else; `test/share-text.test.ts` checks.
 * Images go through `services/shareImage.ts`.
 */
export type ShareKind = 'friend' | 'guild' | 'club' | 'review' | 'belt' | 'rivalry' | 'evolution' | 'coach' | 'creator' | 'export';

/**
 * Write the text in English, with the dynamic parts filled in: `tr` finds the
 * dictionary entry by its shape ("Join {0} on Ascensis: {1}"). Each line is
 * translated on its own, so each line needs an entry of its own.
 */
export const localiseLines = (message: string): string => message.split('\n').map((l) => (l.trim() ? tr(l) : l)).join('\n');

type Options = {
  /** The title some apps show (email subject). */
  title?: string;
  /** Machine text (a file's contents): sent exactly as given, not translated. */
  raw?: boolean;
};

/** Open the share sheet with `message`. Resolves true when the athlete sent it somewhere. */
export async function shareText(kind: ShareKind, message: string, options: Options = {}): Promise<boolean> {
  const text = options.raw ? message : localiseLines(message);
  try {
    const result = await Share.share({ message: text, title: options.title ? (options.raw ? options.title : tr(options.title)) : undefined });
    const sent = result.action === Share.sharedAction;
    if (sent) track('text_shared', { kind });
    return sent;
  } catch {
    return false;
  }
}

/**
 * "Train with me on Ascensis…": the friend invite. The API's message already
 * carries the link and the code to type at sign-up, in the athlete's language;
 * an older API build sends no code, so the text is built here from the link.
 */
export function friendInviteText(invite: { url: string; name: string; message?: string; code?: string | null }): string {
  if (invite.code && invite.message) return invite.message;
  return `Train with me on Ascensis. Search for ${invite.name} once you're in. ${invite.url}`;
}

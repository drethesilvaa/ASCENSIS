import { toLang, translate, type Lang } from '@ascensis/engine';
import type { Request } from 'express';

/**
 * Server text in the athlete's language. The app sends `Accept-Language` on
 * every request; pages opened in a browser may also pass `?lang=pt`. Text
 * sent outside a request (pushes, scheduled emails) uses Profile.language.
 * Messages are written in English and translated on the way out through the
 * shared dictionary (packages/engine/src/i18n/pt.ts).
 */
export function requestLang(req: Pick<Request, 'headers'> & { query?: unknown }): Lang {
  const query = (req.query ?? {}) as Record<string, unknown>;
  if (typeof query.lang === 'string') return toLang(query.lang);
  const header = req.headers['accept-language'];
  return toLang(Array.isArray(header) ? header[0] : header);
}

export const trFor = (lang: Lang, text: string): string => translate(lang, text);
export { toLang, type Lang };

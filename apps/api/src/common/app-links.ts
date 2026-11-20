import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Screens an email link can open. Each one is a route of the mobile app. */
export type LinkAction = 'verify-email' | 'reset-password' | 'coach-invite';
export const LINK_ACTIONS: readonly LinkAction[] = ['verify-email', 'reset-password', 'coach-invite'];

/**
 * Links sent by email.
 *
 * Mail clients strip app-scheme links (ascensis://…), so emails carry an https
 * link to a small page on this API (`/api/v1/links/…`). That page opens the app
 * on the matching screen and explains what to do if it does not open.
 */
@Injectable()
export class AppLinks {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get product(): string {
    return this.config.get('EDITION', { infer: true }) === 'reality' ? 'Ascensis Reality' : 'Ascensis';
  }

  get scheme(): string {
    return this.config.get('APP_SCHEME', { infer: true }) ?? (this.config.get('EDITION', { infer: true }) === 'reality' ? 'ascensisreality' : 'ascensis');
  }

  /** The https link put in an email. */
  emailLink(action: LinkAction, token: string): string {
    const base = this.config.get('PUBLIC_API_URL', { infer: true }).replace(/\/+$/, '');
    return `${base}/api/v1/links/${action}?token=${encodeURIComponent(token)}`;
  }

  /** The in-app link the page opens, e.g. ascensis://reset-password?token=… */
  appLink(action: LinkAction, token: string): string {
    return `${this.scheme}://${action}?token=${encodeURIComponent(token)}`;
  }
}

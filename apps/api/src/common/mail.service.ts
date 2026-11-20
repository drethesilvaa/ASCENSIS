import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

interface Mail { to: string; subject: string; text: string; html: string }

/** Never hand the provider a message without a body: that is what reaches people as an empty email. */
export function assertHasBody(mail: Mail): void {
  if (!mail.subject.trim() || !mail.text.trim() || !mail.html.trim()) throw new Error('Refusing to send an email without a subject or body.');
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  constructor(private readonly config: ConfigService<Env, true>) {}

  async send(mail: Mail): Promise<boolean> {
    try { assertHasBody(mail); } catch (error) { this.logger.error((error as Error).message); return false; }
    const key = this.config.get('RESEND_API_KEY', { infer: true });
    if (!key) { this.logger.warn('Email delivery is not configured; message was not sent.'); return false; }
    try {
      const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: this.config.get('MAIL_FROM', { infer: true }), to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }), signal: AbortSignal.timeout(10_000) });
      if (!response.ok) {
        // Resend explains rejections in the body (unverified domain, bad sender…); it never contains the message itself.
        const reason = await response.text().catch(() => '');
        this.logger.error(`Email provider rejected a message (${response.status}): ${reason.slice(0, 300)}`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.error(`Email provider request failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      return false;
    }
  }
}

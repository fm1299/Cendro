import type { Mailer, MailMessage } from './mailer.port';

const ENDPOINT = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

/** Sends through Resend's HTTP API, which needs no SDK. */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      // The answer can repeat the address, so only its status leaves here.
      throw new Error(`Resend refused the message with status ${response.status}`);
    }
  }
}

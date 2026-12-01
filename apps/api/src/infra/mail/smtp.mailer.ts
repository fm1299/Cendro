import { createTransport, type Transporter } from 'nodemailer';

import type { Mailer, MailMessage } from './mailer.port';

export type SmtpOptions = {
  host: string;
  port: number;
  user?: string | undefined;
  password?: string | undefined;
};

/** Sends through an SMTP server. Mailpit, which catches the mail of local development, is one. */
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    { host, port, user, password }: SmtpOptions,
    private readonly from: string,
  ) {
    this.transport = createTransport({
      host,
      port,
      secure: port === 465,
      ...(user && password && { auth: { user, pass: password } }),
      connectionTimeout: 5000,
      socketTimeout: 10_000,
    });
  }

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, to, subject, text, html });
  }
}

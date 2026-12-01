export type MailMessage = {
  to: string;
  subject: string;
  /** Always sent, for mail programs that show no markup. */
  text: string;
  html: string;
};

/** Sends email. Where it goes depends on the adapter: Resend in production, an SMTP server such as Mailpit locally. */
export type Mailer = {
  /** Rejects when the message was not accepted for delivery. Callers decide whether that matters to them. */
  send: (message: MailMessage) => Promise<void>;
};

/** Inject the mailer with `@Inject(MAILER) mailer: Mailer`. */
export const MAILER = Symbol('MAILER');

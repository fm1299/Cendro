import { Global, Module } from '@nestjs/common';

import { ConfigModule, ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';
import { MAILER, type Mailer } from './mailer.port';
import { ResendMailer } from './resend.mailer';
import { SmtpMailer } from './smtp.mailer';

/** Resend when it has a key, which is production. Otherwise the SMTP server of local development. */
export function createMailer(env: Env): Mailer {
  if (env.RESEND_API_KEY) {
    return new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM);
  }
  return new SmtpMailer(
    {
      host: env.SMTP_HOST ?? '127.0.0.1',
      port: env.SMTP_PORT,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
    },
    env.MAIL_FROM,
  );
}

@Global()
@Module({
  imports: [ConfigModule],
  providers: [{ provide: MAILER, inject: [ENV], useFactory: createMailer }],
  exports: [MAILER],
})
export class MailModule {}

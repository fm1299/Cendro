export type ResetEmail = { subject: string; text: string; html: string };

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/**
 * Where the link in the email leads. The token is after a `#`, so the browser keeps it to itself: it is not sent
 * to any server, which means it is in no log and in no `Referer` header.
 */
export function resetLink(appOrigin: string, token: string): string {
  return `${new URL(appOrigin).origin}/reset-password#token=${encodeURIComponent(token)}`;
}

/** The email that carries the link for choosing a new password. */
export function buildResetEmail(link: string, validForMinutes: number): ResetEmail {
  const hours = validForMinutes / 60;
  const validity = Number.isInteger(hours)
    ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
    : `${validForMinutes} minutes`;
  const text = [
    'Someone asked to reset the password of your account.',
    '',
    `Choose a new password here. The link works once, for ${validity}:`,
    link,
    '',
    'If it was not you, you can ignore this email. Your password stays as it is.',
  ].join('\n');
  const html = [
    '<p>Someone asked to reset the password of your account.</p>',
    `<p>Choose a new password here. The link works once, for ${validity}:</p>`,
    `<p><a href="${escapeHtml(link)}">Choose a new password</a></p>`,
    '<p>If it was not you, you can ignore this email. Your password stays as it is.</p>',
  ].join('\n');
  return { subject: 'Reset your password', text, html };
}

/** Reads the emails the API sent, from the Mailpit the integration tests run with. */
import { inject } from 'vitest';

export type ReceivedMail = { subject: string; text: string; html: string; to: string; from: string };

type Summary = {
  ID: string;
  Subject: string;
  To: { Address: string }[];
  From: { Address: string; Name: string };
};
type Detail = { Text: string; HTML: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${inject('mailpitUrl')}/api/v1${path}`);
  if (!response.ok) {
    throw new Error(`Mailpit answered ${response.status} to ${path}`);
  }
  return (await response.json()) as T;
}

/** The emails that went to this address, oldest first. */
export async function mailTo(address: string): Promise<ReceivedMail[]> {
  const { messages } = await api<{ messages: Summary[] }>(
    `/search?query=${encodeURIComponent(`to:${address}`)}`,
  );
  const mails = await Promise.all(
    messages.map(async (message) => {
      const detail = await api<Detail>(`/message/${message.ID}`);
      return {
        subject: message.Subject,
        text: detail.Text,
        html: detail.HTML,
        to: message.To[0]?.Address ?? '',
        from: message.From.Address,
      };
    }),
  );
  return mails.reverse();
}

/** Waits for emails to this address, which the API sends after it has answered. */
export async function waitForMail(address: string, count = 1, timeoutMs = 10_000): Promise<ReceivedMail[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const mails = await mailTo(address);
    if (mails.length >= count) {
      return mails;
    }
    if (Date.now() > deadline) {
      throw new Error(`Expected ${count} email(s) to ${address}, got ${mails.length}`);
    }
    await sleep(100);
  }
}

/** That nothing is sent, which can only be shown by waiting a little. */
export async function expectNoMail(address: string, waitMs = 1000): Promise<void> {
  await sleep(waitMs);
  const mails = await mailTo(address);
  if (mails.length > 0) {
    throw new Error(`Expected no email to ${address}, got ${mails.length}`);
  }
}

/** The token in the link of a password reset email. */
export function tokenIn(mail: ReceivedMail): string {
  const token = /reset-password#token=([A-Za-z0-9_-]+)/.exec(mail.text)?.[1];
  if (!token) {
    throw new Error('No reset link in the email');
  }
  return token;
}

/** Reads the emails the API sent, from the Mailpit that `pnpm dev:setup` starts. */
import { expect } from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

type Summary = { ID: string };
type Detail = { Text: string };

/** The text of every email sent to this address, oldest first. */
export async function mailTextsTo(address: string): Promise<string[]> {
  const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
  const { messages } = (await search.json()) as { messages: Summary[] };
  const texts = await Promise.all(
    messages.map(
      async ({ ID }) => ((await (await fetch(`${MAILPIT}/api/v1/message/${ID}`)).json()) as Detail).Text,
    ),
  );
  return texts.reverse();
}

/** The link in the latest email to this address, once it has arrived. */
export async function resetLinkSentTo(address: string, count = 1): Promise<string> {
  let link = '';
  await expect(async () => {
    const texts = await mailTextsTo(address);
    expect(texts.length).toBeGreaterThanOrEqual(count);
    link = /https?:\/\/\S+\/reset-password#token=\S+/.exec(texts.at(-1) ?? '')?.[0] ?? '';
    expect(link).not.toBe('');
  }).toPass({ timeout: 15_000 });
  return link;
}

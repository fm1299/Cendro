import { getRequestConfig } from 'next-intl/server';

const LOCALE = 'en';

/** Each request's language and messages. English is the only one so far. */
export default getRequestConfig(async () => {
  const messages = (await import(`../../messages/${LOCALE}.json`)) as { default: Record<string, unknown> };
  return { locale: LOCALE, messages: messages.default };
});

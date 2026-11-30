/**
 * A small list of passwords found near the top of public breach lists that are long enough to pass the
 * 12-character minimum (ARCHITECTURE §6). Rate limits are what stop guessing; this stops the obvious ones.
 */
const COMMON_PASSWORDS = new Set([
  '000000000000',
  '111111111111',
  '123123123123',
  '123456123456',
  '123456654321',
  '123456789012',
  '1234567890123',
  '12345678910111213',
  '1234567891011',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  '987654321012',
  'abc123456789',
  'abcd12345678',
  'abcdefghijkl',
  'administrator',
  'adminadminadmin',
  'baseball1234',
  'changeme1234',
  'changeme12345',
  'football1234',
  'iloveyou1234',
  'iloveyouforever',
  'letmein123456',
  'passw0rd1234',
  'password0000',
  'password1111',
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  'princess1234',
  'qwerty123456',
  'qwerty1234567',
  'qwertyuiop12',
  'qwertyuiop123',
  'qwertyuiopasdf',
  'sunshine1234',
  'trustno1trustno1',
  'welcome12345',
  'welcome123456',
]);

export function isCommonPassword(password: string): boolean {
  const normalized = password.toLowerCase();
  // One character repeated is as guessable as anything on the list.
  return COMMON_PASSWORDS.has(normalized) || new Set(normalized).size === 1;
}

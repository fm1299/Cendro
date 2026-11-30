/** Every cap the API enforces (ARCHITECTURE §5.5) and the field lengths the contracts use. */

const KIB = 1024;
const MIB = 1024 * KIB;

export const RATE_LIMITS = {
  /** Login, register, forgot password and demo. Each applies per IP, the per-minute one also per email. */
  auth: { perMinute: 5, perHourPerIp: 30 },
  api: { perMinutePerUser: 300 },
  ai: { perMinutePerUser: 20 },
} as const;

export const AI_DAILY_QUOTA = {
  requests: 200,
  tokens: 300_000,
  demoRequests: 20,
} as const;

export const RECEIPT_LIMITS = {
  uploadsPerDay: 30,
  maxBytes: 5 * MIB,
  contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  /** Mobile resizes images to fit this many pixels before upload. */
  mobileMaxDimensionPx: 1600,
} as const;

export const BODY_LIMITS = {
  jsonBytes: 512 * KIB,
  csvImportBytes: 5 * MIB,
} as const;

export const AI_TEXT_LIMITS = {
  nlEntry: 500,
  chatMessage: 2000,
  chatTurns: 20,
  chatHistory: 8000,
  categorizeTotal: 320,
} as const;

export const FIELD_LIMITS = {
  passwordMin: 12,
  passwordMax: 128,
  categoryName: 40,
  categoryIcon: 64,
  deviceInfo: 200,
  tagName: 30,
  merchant: 120,
  note: 1000,
  searchQuery: 200,
  tagsPerExpense: 10,
} as const;

export const PAGINATION = {
  defaultLimit: 50,
  maxLimit: 100,
} as const;

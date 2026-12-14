import firebaseConfig from '../../firebase-applet-config.json';

const PLACEHOLDER_VALUES = new Set([
  '',
  'YOUR_GOOGLE_MAPS_API_KEY',
  'MY_GOOGLE_MAPS_API_KEY',
  'CHANGE_ME',
]);

function readViteEnv(value: string | undefined, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) {
    return fallback;
  }
  return trimmed;
}

function readViteNumber(value: string | undefined, fallback: number, min: number, max: number): number {
  const trimmed = readViteEnv(value);
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

const primaryAdminEmail = readViteEnv(
  import.meta.env.VITE_PRIMARY_ADMIN_EMAIL,
  'jpavisualsmedia@gmail.com'
).toLowerCase();

const extraAdminEmails = readViteEnv(import.meta.env.VITE_ADDITIONAL_ADMIN_EMAILS, '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter((e) => e.includes('@'));

/**
 * Centralized browser-safe application configuration for D-Zone.
 * Public keys (like VITE_GOOGLE_MAPS_API_KEY) are injected by Vite from
 * AI Studio Settings > Secrets or a local gitignored .env file.
 * Private keys and passwords must NEVER be prefixed with VITE_ or stored here.
 */
export const appConfig = {
  app: {
    name: 'D-Zone',
    currency: 'INR',
    locale: 'en-IN',
  },
  maps: {
    apiKey: readViteEnv(import.meta.env.VITE_GOOGLE_MAPS_API_KEY, ''),
    mapId: readViteEnv(import.meta.env.VITE_GOOGLE_MAPS_MAP_ID, 'DEMO_MAP_ID'),
    region: readViteEnv(import.meta.env.VITE_GOOGLE_MAPS_REGION, 'IN'),
    language: readViteEnv(import.meta.env.VITE_GOOGLE_MAPS_LANGUAGE, 'en'),
    attributionId: 'gmp_mcp_codeassist_v1_aistudio',
    defaultCenter: { lat: 17.385, lng: 78.4867 },
  },
  firebase: {
    ...firebaseConfig,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '(default)',
  },
  access: {
    primaryAdminEmail,
    adminEmails: Array.from(new Set([primaryAdminEmail, ...extraAdminEmails])),
  },
  commerce: {
    platformFeeRate: readViteNumber(import.meta.env.VITE_PLATFORM_FEE_RATE, 0.08, 0, 0.5),
  },
} as const;

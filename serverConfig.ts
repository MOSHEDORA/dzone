import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PLACEHOLDER_VALUES = new Set([
  '',
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
  'YOUR_GEMINI_API_KEY',
  'YOUR_GOOGLE_MAPS_API_KEY',
  'CHANGE_ME',
]);

function readEnvString(key: string, fallback = ''): string {
  const raw = (process.env[key] ?? '').trim();
  if (!raw || PLACEHOLDER_VALUES.has(raw)) {
    return fallback;
  }
  return raw;
}

function readEnvNumber(key: string, fallback: number, min?: number, max?: number): number {
  const raw = readEnvString(key);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  if (typeof min === 'number' && parsed < min) return fallback;
  if (typeof max === 'number' && parsed > max) return fallback;
  return parsed;
}

function readEnvEmailList(key: string): string[] {
  const raw = readEnvString(key);
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@') && e.length <= 160);
}

function readGeoRings(key: string, fallback: readonly number[]): readonly number[] {
  const raw = readEnvString(key);
  if (!raw) return fallback;
  const parsed = raw
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 20000);
  return parsed.length > 0 ? parsed : fallback;
}

const primaryAdminEmail = readEnvString(
  'PRIMARY_ADMIN_EMAIL',
  readEnvString('VITE_PRIMARY_ADMIN_EMAIL', 'jpavisualsmedia@gmail.com')
).toLowerCase();

const additionalAdminEmails = readEnvEmailList('ADDITIONAL_ADMIN_EMAILS');
const seedAdminEmails = Array.from(new Set([primaryAdminEmail, ...additionalAdminEmails]));

const dataDir = path.resolve(__dirname, readEnvString('DATA_DIR', 'data'));
const pythonScriptPath = path.resolve(
  __dirname,
  readEnvString('PYTHON_MODEL_SCRIPT', path.join('python_model', 'dzone_model.py'))
);
const catalogRefresherScriptPath = path.resolve(
  __dirname,
  readEnvString('PYTHON_CATALOG_REFRESHER_SCRIPT', path.join('python_model', 'catalog_refresher.py'))
);

/**
 * Centralized server-side configuration for D-Zone.
 * All secrets (API keys, optional passcodes, SMTP credentials) are read strictly
 * from runtime environment variables (AI Studio Settings > Secrets or a gitignored .env file).
 * Never hardcode secret values in this file.
 */
export const serverConfig = {
  runtime: {
    port: readEnvNumber('PORT', 3000, 1, 65535),
    nodeEnv: readEnvString('NODE_ENV', 'development'),
    isProd: readEnvString('NODE_ENV', 'development') === 'production',
    appUrl: readEnvString('APP_URL', ''),
    disableHmr: process.env.DISABLE_HMR === 'true',
  },
  firebase: {
    projectId: readEnvString('FIREBASE_PROJECT_ID', 'dzone-777'),
  },
  access: {
    primaryAdminEmail,
    seedAdminEmails,
    // Optional server-only secrets (set in Settings > Secrets or .env when needed)
    adminRecoveryPasscode: readEnvString('ADMIN_RECOVERY_PASSCODE', ''),
    webhookSigningSecret: readEnvString('WEBHOOK_SIGNING_SECRET', ''),
  },
  maps: {
    solutionId: 'gmp_mcp_codeassist_v1_aistudio',
    regionCode: readEnvString('VITE_GOOGLE_MAPS_REGION', 'IN'),
    languageCode: readEnvString('VITE_GOOGLE_MAPS_LANGUAGE', 'en'),
  },
  geoDispatch: {
    ringsKm: readGeoRings('GEO_DISPATCH_RINGS_KM', [5, 15, 40, 100, 5000]),
    defaultRingTimeoutSeconds: readEnvNumber('GEO_DISPATCH_RING_TIMEOUT_SECONDS', 45, 10, 600),
    defaultAppTeamTimeoutSeconds: readEnvNumber(
      'GEO_DISPATCH_APP_TEAM_TIMEOUT_SECONDS',
      120,
      30,
      1800
    ),
  },
  storage: {
    rootDir: __dirname,
    dataDir,
    accessRegistryPath: path.resolve(dataDir, 'access_registry.json'),
    pythonScriptPath,
    catalogRefresherScriptPath,
  },
  smtp: {
    host: readEnvString('SMTP_HOST', ''),
    port: readEnvNumber('SMTP_PORT', 587, 1, 65535),
    user: readEnvString('SMTP_USER', ''),
    password: readEnvString('SMTP_PASSWORD', ''),
  },
} as const;

/**
 * Resolves the Gemini API key dynamically from runtime environment secrets.
 */
export function getGeminiApiKey(): string {
  return readEnvString('GEMINI_API_KEY', '');
}

/**
 * Resolves the Google Maps Platform API key dynamically from runtime environment secrets.
 * Supports either GOOGLE_MAPS_API_KEY (server override) or VITE_GOOGLE_MAPS_API_KEY (shared key).
 */
export function getGoogleMapsApiKey(): string {
  return (
    readEnvString('GOOGLE_MAPS_API_KEY', '') || readEnvString('VITE_GOOGLE_MAPS_API_KEY', '')
  );
}

/**
 * Safe boolean summary of configured integrations (never returns secret values).
 */
export function getConfigHealthSummary() {
  return {
    hasGeminiApiKey: Boolean(getGeminiApiKey()),
    hasGoogleMapsApiKey: Boolean(getGoogleMapsApiKey()),
    hasSmtpConfig: Boolean(serverConfig.smtp.host && serverConfig.smtp.user),
    firebaseProjectId: serverConfig.firebase.projectId,
    geoDispatchRingsKm: [...serverConfig.geoDispatch.ringsKm],
  };
}

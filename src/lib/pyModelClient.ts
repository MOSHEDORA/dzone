import { auth } from './firebase';
import type { Employee, ProductCategory, ServiceCategory } from '../types';

export interface SyncedEmployeeRecord {
  employeeId: string;
  email: string;
  fullName: string;
  roleTitle: string;
  department: string;
  status: 'active' | 'on_leave' | 'inactive';
  joinedDate: string;
  phone: string;
  notes: string;
}

export interface AccessProfile {
  email: string;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  isEmployee: boolean;
  employeeRecord: SyncedEmployeeRecord | null;
  adminEmails: string[];
}

export interface ExtractedUrlData {
  title: string;
  brand: string;
  category: ProductCategory | ServiceCategory;
  subCategory: string;
  description: string;
  price?: number | null;
  mrp?: number | null;
  color?: string;
  fabric?: string;
  imageUrl?: string;
  confidence: number;
  topPredictions?: { category: string; confidence: number }[];
  sourceUrl: string;
  sourceDomain: string;
}

export interface TrainedAppFeature {
  featureId: string;
  name: string;
  domain: string;
  source: string;
  components: string[];
  endpoints: string[];
  dataStores: string[];
  capabilities: string[];
  runtimeEvents: number;
  trainedSamples: number;
  lastTrainedAt: string;
  autoDiscovered: boolean;
}

export interface RecentFeatureTrainingEvent {
  featureId: string;
  featureName: string;
  action: string;
  summary: string;
  at: string;
}

export interface PyModelStatus {
  engine: string;
  trainedEpochs: number;
  totalEvents: number;
  vocabSize: number;
  categoriesCount: number;
  trainedFeaturesCount?: number;
  autoDiscoveredFeaturesCount?: number;
  autoDiscoveryActive?: boolean;
  lastFeatureSyncAt?: string;
  learnedRulesCount: number;
  urlsImportedCount: number;
  lastTrainedAt: string;
  sentimentTotals: {
    positive: number;
    neutral: number;
    negative: number;
  };
  topSearches: { query: string; count: number }[];
  topCategories: { category: string; score: number }[];
  activityBreakdown: Record<string, number>;
  trainedFeatures?: TrainedAppFeature[];
  recentFeatureEvents?: RecentFeatureTrainingEvent[];
  recentSuggestions: {
    text: string;
    category?: string;
    sentiment?: string;
    user?: string;
    at?: string;
  }[];
  recentFeedback: {
    text: string;
    rating?: number | null;
    category?: string;
    sentiment?: string;
    user?: string;
    at?: string;
  }[];
  recentRules: {
    kind?: string;
    keyword?: string;
    category?: string;
    text: string;
    at?: string;
  }[];
  recentUrls: {
    url: string;
    domain: string;
    title: string;
    category: string;
    price?: number | null;
    at?: string;
  }[];
}

export interface PyModelAskResponse {
  reply: string;
  intent: string;
  extractedData?: ExtractedUrlData;
  classification?: {
    category: string;
    confidence: number;
    detectedPrice?: number | null;
  };
  metrics?: PyModelStatus;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

function extractApiErrorMessage(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed && trimmed !== '[object Object]') return trimmed;
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const candidate =
      (typeof rec.message === 'string' && rec.message.trim()) ||
      (typeof rec.error === 'string' && rec.error.trim()) ||
      (typeof rec.detail === 'string' && rec.detail.trim()) ||
      (typeof rec.code === 'string' && rec.code.trim()) ||
      '';
    if (candidate && candidate !== '[object Object]') return candidate;
  }
  return fallback;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: unknown; message?: unknown } & T;
  if (!res.ok) {
    const fallback = `Request failed (${res.status})`;
    const msg = extractApiErrorMessage(
      data.error !== undefined ? data.error : data.message,
      fallback
    );
    throw new Error(msg);
  }
  return data;
}

export async function fetchMyAccess(): Promise<AccessProfile> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/access/me', { headers });
  return parseJsonOrThrow<AccessProfile>(res);
}

export async function grantAdminEmailAccess(email: string): Promise<string[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/access/admins', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; adminEmails: string[] }>(res);
  return data.adminEmails;
}

export async function revokeAdminEmailAccess(email: string): Promise<string[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/access/admins', {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ email }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; adminEmails: string[] }>(res);
  return data.adminEmails;
}

export async function syncEmployeesToAccessRegistry(employees: Employee[]): Promise<void> {
  const headers = await getAuthHeaders();
  await fetch('/api/access/sync-employees', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      employees: employees.map((e) => ({
        employeeId: e.employeeId,
        email: e.email,
        fullName: e.fullName,
        roleTitle: e.roleTitle,
        department: e.department,
        status: e.status,
        joinedDate: e.joinedDate,
        phone: e.phone,
        notes: e.notes,
      })),
    }),
  });
}

export async function fetchPyModelStatus(): Promise<PyModelStatus> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/status', { headers });
  return parseJsonOrThrow<PyModelStatus>(res);
}

export async function extractUrlWithPyModel(
  url: string,
  targetType: 'product' | 'service' = 'product'
): Promise<ExtractedUrlData> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/extract-url', {
    method: 'POST',
    headers,
    body: JSON.stringify({ url, targetType }),
  });
  return parseJsonOrThrow<ExtractedUrlData>(res);
}

export async function askPyModel(
  prompt: string,
  snapshot?: Record<string, unknown>
): Promise<PyModelAskResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/ask', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt, snapshot }),
  });
  return parseJsonOrThrow<PyModelAskResponse>(res);
}

export async function teachPyModel(input: {
  keyword?: string;
  category?: string;
  text: string;
}): Promise<PyModelStatus> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/teach', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; status: PyModelStatus }>(res);
  return data.status;
}

export async function syncPyModelFeatures(): Promise<PyModelStatus> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/sync-features', {
    method: 'POST',
    headers,
    body: JSON.stringify({ force: true }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; status: PyModelStatus }>(res);
  return data.status;
}

export interface PythonServiceSuggestedPackage {
  category: ServiceCategory;
  title: string;
  description: string;
  price: number;
  mrp: number;
  durationMins: number;
  warrantyDays: number;
  stock: number;
}

export interface PythonServiceApplyDraft {
  businessName: string;
  ownerName: string;
  categories: ServiceCategory[];
  city: string;
  areaName: string;
  postalCode: string;
  radiusKm: number;
  experienceYears: number;
  recommendDrivingLicence: boolean;
  kycHint: string;
  suggestedPackage: PythonServiceSuggestedPackage;
}

export interface PythonServiceApplyResponse {
  ok: boolean;
  reply: string;
  matchedCategories: { category: ServiceCategory; confidence: number }[];
  draft: PythonServiceApplyDraft;
  coords?: {
    lat: number;
    lng: number;
    hasCoords: boolean;
    source: string;
  };
}

/**
 * Invokes the internal Python Quick-Apply Agent to parse a worker/supplier's
 * plain-language description into a ready-to-submit Service Supplier application
 * + starter service package + geocoded coordinates.
 */
export async function runPythonServiceApplyAgent(input: {
  prompt: string;
  userName?: string;
  currentCity?: string;
  currentArea?: string;
  currentPostalCode?: string;
}): Promise<PythonServiceApplyResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/pymodel/service-apply-agent', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<PythonServiceApplyResponse>(res);
}

export interface PythonSmartSearchResponse {
  ok: boolean;
  mode: 'service' | 'product';
  query: string;
  primaryCategory: string;
  matchedCategories: { category: string; confidence: number }[];
  extractedKeywords: string[];
  detectedMaxPrice: number | null;
  summary: string;
  resolvedLocation: {
    city: string;
    areaName: string;
    postalCode: string;
    lat: number;
    lng: number;
    hasCoords: boolean;
    coordsSource: string;
  };
  nearbyVendorMatches: {
    vendorId: string;
    businessName: string;
    city: string;
    areaName: string;
    postalCode: string;
    categories: string[];
    distanceKm: number;
  }[];
}

/**
 * Runs the Python natural-language smart search engine to classify user input
 * and match nearby online specialists/sellers by GPS, PIN code, or City.
 */
export async function runPythonSmartSearch(input: {
  query: string;
  mode: 'service' | 'product';
  category?: string;
  city?: string;
  areaName?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
  hasCoords?: boolean;
}): Promise<PythonSmartSearchResponse> {
  const res = await fetch('/api/pymodel/smart-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<PythonSmartSearchResponse>(res);
}

/**
 * Fire-and-forget auto-training signal collector for real user searches, suggestions,
 * feedback, and marketplace or feature activities. Never blocks UI or leaks private data.
 */
export async function logUserTrainingSignal(signal: {
  eventType: 'search' | 'suggestion' | 'feedback' | 'activity' | 'feature_event';
  text?: string;
  category?: string;
  action?: string;
  featureKey?: string;
  rating?: number;
  userLabel?: string;
}): Promise<void> {
  try {
    await fetch('/api/pymodel/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(signal),
    });
  } catch {
    // Non-blocking background training signal
  }
}

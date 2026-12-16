import type { AppView, ProductCategory, UserRole } from '../types';

const NAV_SESSION_KEY = 'dzone_nav_session_v1';
const WORKSPACE_TABS_KEY = 'dzone_nav_tabs_v1';
const LEGACY_ROLE_PREFIX = 'dzone_session_role_';
const KYC_CACHE_PREFIX = 'dzone_kyc_cache_v1_';

export type PersistedServiceBuyerSection = 'find' | 'bookings';
export type PersistedSupplierTab = 'alerts' | 'delivery' | 'jobs' | 'menu' | 'profile';

export interface PersistedNavSession {
  uid: string | null;
  sessionRole: UserRole | null;
  activeView: AppView;
  rolePickerOpen: boolean;
  activeCategory: 'All' | ProductCategory;
  serviceBuyerSection: PersistedServiceBuyerSection;
  supplierTab: PersistedSupplierTab;
  updatedAt: number;
}

export interface PersistedWorkspaceTabs {
  sellerTab?: string;
  sellerStockCategory?: string;
  adminTab?: string;
  employeeTab?: string;
  buyerAccountTab?: string;
  serviceBuyerStep?: 1 | 2 | 3;
  serviceBuyerCategory?: string;
}

const VALID_ROLES = new Set<UserRole>([
  'buyer',
  'seller',
  'service_buyer',
  'service_supplier',
  'admin',
  'employee',
]);

const VALID_VIEWS = new Set<AppView>([
  'shop',
  'services',
  'service_supplier',
  'orders',
  'seller',
  'admin',
  'employee',
  'support',
]);

const VALID_SUPPLIER_TABS = new Set<PersistedSupplierTab>([
  'alerts',
  'delivery',
  'jobs',
  'menu',
  'profile',
]);

function readRawStorage(key: string): string | null {
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal !== null) return fromLocal;
  } catch {
    // localStorage unavailable
  }
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRawStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore quota / privacy errors
  }
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

function removeRawStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function readPersistedNavSession(): PersistedNavSession | null {
  const raw = readRawStorage(NAV_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedNavSession> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const uid = typeof parsed.uid === 'string' && parsed.uid.trim() ? parsed.uid.trim() : null;
    const sessionRole =
      parsed.sessionRole && VALID_ROLES.has(parsed.sessionRole) ? parsed.sessionRole : null;
    const activeView =
      parsed.activeView && VALID_VIEWS.has(parsed.activeView) ? parsed.activeView : 'shop';
    const rolePickerOpen = Boolean(parsed.rolePickerOpen);
    const activeCategory =
      typeof parsed.activeCategory === 'string' && parsed.activeCategory.trim()
        ? (parsed.activeCategory as 'All' | ProductCategory)
        : 'All';
    const serviceBuyerSection: PersistedServiceBuyerSection =
      parsed.serviceBuyerSection === 'bookings' ? 'bookings' : 'find';
    const supplierTab: PersistedSupplierTab =
      parsed.supplierTab && VALID_SUPPLIER_TABS.has(parsed.supplierTab)
        ? parsed.supplierTab
        : 'alerts';

    return {
      uid,
      sessionRole,
      activeView,
      rolePickerOpen,
      activeCategory,
      serviceBuyerSection,
      supplierTab,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writePersistedNavSession(session: PersistedNavSession): void {
  writeRawStorage(NAV_SESSION_KEY, JSON.stringify({ ...session, updatedAt: Date.now() }));
}

export function readPersistedWorkspaceTabs(): PersistedWorkspaceTabs {
  const raw = readRawStorage(WORKSPACE_TABS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as PersistedWorkspaceTabs | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readPersistedWorkspaceTab<K extends keyof PersistedWorkspaceTabs>(
  key: K
): PersistedWorkspaceTabs[K] {
  return readPersistedWorkspaceTabs()[key];
}

export function writePersistedWorkspaceTab<K extends keyof PersistedWorkspaceTabs>(
  key: K,
  value: PersistedWorkspaceTabs[K]
): void {
  const current = readPersistedWorkspaceTabs();
  if (value === undefined) {
    delete current[key];
  } else {
    current[key] = value;
  }
  writeRawStorage(WORKSPACE_TABS_KEY, JSON.stringify(current));
}

export function clearPersistedNavSession(): void {
  removeRawStorage(NAV_SESSION_KEY);
  removeRawStorage(WORKSPACE_TABS_KEY);
  for (const store of [
    () => window.localStorage,
    () => window.sessionStorage,
  ]) {
    try {
      const storage = store();
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && (k.startsWith(LEGACY_ROLE_PREFIX) || k.startsWith(KYC_CACHE_PREFIX))) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    } catch {
      // ignore storage restrictions
    }
  }
}

export function readCachedKycRecord<T>(uid: string, role: 'seller' | 'service_supplier'): T | null {
  const raw = readRawStorage(`${KYC_CACHE_PREFIX}${uid}_${role}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeCachedKycRecord<T>(
  uid: string,
  role: 'seller' | 'service_supplier',
  record: T | null
): void {
  const key = `${KYC_CACHE_PREFIX}${uid}_${role}`;
  if (!record) {
    removeRawStorage(key);
    return;
  }
  writeRawStorage(key, JSON.stringify(record));
}

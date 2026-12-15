import { Timestamp } from 'firebase/firestore';
import { normalizeCategory, type Product, type ProductCategory } from '../types';

export const ONLINE_CATALOG_SELLER_ID = '__online_brand_catalog__';

const LOCAL_DISCOVERED_CATALOG_KEY = 'dzone_discovered_online_catalog_v1';

const PUBLIC_GITHUB_DATASETS = {
  medicines:
    'https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv',
  mobiles:
    'https://raw.githubusercontent.com/kiranimmadi2/Mobile_Sales_Analysis/main/Flipkart_mobile_brands_data.csv',
  groceries:
    'https://raw.githubusercontent.com/fuadhuseynov1/EDA-Exploratory-Data-Analysis/main/BigBasket%20Products.csv',
};

export interface OnlineCatalogSourceStatus {
  id: string;
  name: string;
  url: string;
  feedType: string;
  ok: boolean;
  discovered: number;
  error?: string;
}

export interface OnlineCatalogItem {
  id: string;
  category: ProductCategory;
  brand: string;
  title: string;
  subCategory: string;
  detailLabel: string;
  mrp: number;
  description: string;
  sourceName: string;
  sourceUrl: string;
  brandWebsite?: string;
  imageUrl?: string;
  fallbackImageUrl?: string;
  marketplaces?: string[];
  publishedAt?: string;
  lastRefreshedAt?: string;
  isNewLaunch?: boolean;
  matchKeywords: string[];
}

export interface OnlineCatalogResponse {
  lastRefreshedAt: string;
  lastRefreshDate: string;
  refreshSchedule: string;
  engine: string;
  sourcesChecked: OnlineCatalogSourceStatus[];
  totalProducts: number;
  newLaunchesCount: number;
  imagesResolvedCount?: number;
  categoryCounts: Record<string, number>;
  products: OnlineCatalogItem[];
}

export interface StorefrontCatalogMeta {
  isOnlineCatalogOnly: true;
  sourceName: string;
  sourceUrl: string;
  brandWebsite?: string;
  fallbackImageUrl?: string;
  marketplaces: string[];
  isNewLaunch?: boolean;
  publishedAt?: string;
  lastRefreshedAt?: string;
}

export type StorefrontProduct = Product & {
  catalogMeta?: StorefrontCatalogMeta;
};

export function isOnlineCatalogOnlyProduct(product: Product): boolean {
  return product.sellerId === ONLINE_CATALOG_SELLER_ID;
}

function getStaticCatalogUrl(bustCache = false): string {
  const base = ((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/').replace(
    /\/+$/,
    ''
  );
  const path = `${base}/catalog/live_online_catalog.json`;
  return bustCache ? `${path}?t=${Date.now()}` : path;
}

function readLocallyDiscoveredItems(): OnlineCatalogItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_DISCOVERED_CATALOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OnlineCatalogItem[]) : [];
  } catch {
    return [];
  }
}

function saveLocallyDiscoveredItems(items: OnlineCatalogItem[]): void {
  try {
    // Keep bounded to avoid localStorage quota pressure
    const trimmed = items.slice(-300);
    window.localStorage.setItem(LOCAL_DISCOVERED_CATALOG_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

function isValidCatalogPayload(data: unknown): data is OnlineCatalogResponse {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<OnlineCatalogResponse>;
  return Array.isArray(candidate.products) && candidate.products.length > 0;
}

function mergeCatalogWithExtraItems(
  base: OnlineCatalogResponse,
  extraItems: OnlineCatalogItem[]
): OnlineCatalogResponse {
  if (!extraItems.length) return base;

  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: OnlineCatalogItem[] = [];

  const pushUnique = (item: OnlineCatalogItem) => {
    const idKey = (item.id || '').toLowerCase().trim();
    const titleKey = `${(item.brand || '').toLowerCase().trim()}::${(item.title || '')
      .toLowerCase()
      .trim()}`;
    if ((idKey && seenIds.has(idKey)) || seenKeys.has(titleKey)) return;
    if (idKey) seenIds.add(idKey);
    seenKeys.add(titleKey);
    merged.push(item);
  };

  for (const item of base.products) pushUnique(item);
  for (const item of extraItems) pushUnique(item);

  const categoryCounts: Record<string, number> = {};
  let newLaunchesCount = 0;
  let imagesResolvedCount = 0;
  for (const p of merged) {
    const cat = normalizeCategory(p.category);
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    if (p.isNewLaunch) newLaunchesCount += 1;
    if (p.imageUrl) imagesResolvedCount += 1;
  }

  return {
    ...base,
    products: merged,
    totalProducts: merged.length,
    newLaunchesCount,
    imagesResolvedCount,
    categoryCounts,
  };
}

async function fetchStaticBundledCatalog(bustCache = false): Promise<OnlineCatalogResponse> {
  const res = await fetch(getStaticCatalogUrl(bustCache), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || (!contentType.includes('application/json') && !contentType.includes('text/plain'))) {
    throw new Error('Unable to load bundled catalog data.');
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!isValidCatalogPayload(data)) {
    throw new Error('Bundled catalog data is empty or invalid.');
  }
  return mergeCatalogWithExtraItems(data, readLocallyDiscoveredItems());
}

export async function fetchOnlineBrandCatalog(): Promise<OnlineCatalogResponse> {
  // 1. Prefer live Express + Python backend endpoint when running full-stack
  try {
    const res = await fetch('/api/catalog/online', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json().catch(() => null)) as unknown;
      if (isValidCatalogPayload(data)) {
        return mergeCatalogWithExtraItems(data, readLocallyDiscoveredItems());
      }
    }
  } catch {
    // Fall through to static bundled catalog (e.g. Vercel static deployment)
  }

  // 2. Fallback to static bundled catalog JSON served from /catalog/live_online_catalog.json
  return fetchStaticBundledCatalog(false);
}

// --- Client-side public GitHub CSV helpers (used automatically when deployed statically on Vercel) ---

function slugify(value: string, maxLen = 40): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen) || 'item'
  );
}

function parsePriceNumber(raw: string): number {
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 500000) return 0;
  return Math.max(1, Math.round(num));
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

async function fetchBoundedCsvText(url: string, maxBytes: number): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return '';

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let received = 0;
      let text = '';
      while (received < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        received += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
      try {
        await reader.cancel();
      } catch {
        // Ignore stream cancel errors
      }
      text += decoder.decode();
      const lastNewline = text.lastIndexOf('\n');
      return lastNewline > 200 ? text.slice(0, lastNewline) : text;
    }

    const full = await res.text();
    const sliced = full.slice(0, maxBytes);
    const lastNewline = sliced.lastIndexOf('\n');
    return lastNewline > 200 ? sliced.slice(0, lastNewline) : sliced;
  } catch {
    return '';
  } finally {
    window.clearTimeout(timeout);
  }
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  if (!csvText) return [];
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 2) continue;
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j += 1) {
      row[headers[j]] = cols[j] ?? '';
    }
    rows.push(row);
  }
  return rows;
}

function cleanPharmaBrand(manufacturer: string): string {
  const cleaned = manufacturer
    .replace(
      /\b(Pharmaceuticals?|Pharma|Healthcare|Laboratories|Labs?|Industries|Remedies|Formulations|Lifesciences|Life Sciences|Private|Pvt\.?|Limited|Ltd\.?|India|Inc\.?)\b\.?/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '');
  return (cleaned.length >= 2 ? cleaned : manufacturer || 'Indian Pharma').slice(0, 40);
}

function classifyMedicineSubCategory(name: string, packLabel: string, medType: string): string {
  const blob = `${name} ${packLabel} ${medType}`.toLowerCase();
  if (/ayurved|homeopath|herbal/.test(blob)) return 'Ayurvedic & Herbal Medicines';
  if (/syrup|suspension|elixir|liquid|oral solution/.test(blob)) return 'Syrups & Suspensions';
  if (/drop|spray|nasal|eye |ear /.test(blob)) return 'Drops & Sprays';
  if (/cream|ointment|gel|lotion|balm|powder/.test(blob)) return 'Creams, Gels & Ointments';
  if (/inhaler|rotacap|respule|nebul/.test(blob)) return 'Inhalers & Respiratory Care';
  if (/injection|vial|ampoule|infusion|vaccine/.test(blob)) return 'Injections & Clinical Care';
  if (/vitamin|calcium|iron|zinc|omega|folic|protein|supplement/.test(blob)) {
    return 'Vitamins & Supplements';
  }
  if (/tablet|capsule|cap |tab |softgel|lozenge/.test(blob)) return 'Tablets & Capsules';
  return 'Medicines & Healthcare';
}

function matchesQueryTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const lower = haystack.toLowerCase();
  return tokens.every((t) => lower.includes(t));
}

async function discoverFromPublicGithubDatasets(input: {
  query?: string;
  category?: string;
  maxItems?: number;
}): Promise<OnlineCatalogItem[]> {
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const query = (input.query || '').trim();
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const normCategory = input.category ? normalizeCategory(input.category) : null;
  const maxItems = input.maxItems ?? 30;
  const found: OnlineCatalogItem[] = [];

  const wantMedicines =
    !normCategory ||
    normCategory === 'Health & Wellness' ||
    /med|tab|cap|syrup|paracetamol|dolo|crocin|azithro|amoxy|vitamin|cream|gel|drop|inhaler|pharma/i.test(
      query
    );
  const wantMobiles =
    !normCategory ||
    normCategory === 'Mobiles & Tablets' ||
    normCategory === 'Electronics & Audio' ||
    /phone|mobile|samsung|iphone|apple|realme|xiaomi|redmi|poco|vivo|oppo|oneplus|iqoo|motorola|nokia|pixel|nothing/i.test(
      query
    );
  const wantGroceries =
    !normCategory ||
    normCategory === 'Groceries & Essentials' ||
    normCategory === 'Beauty & Personal Care' ||
    normCategory === 'Home & Kitchen' ||
    normCategory === 'Toys & Baby Care';

  const tasks: Array<Promise<OnlineCatalogItem[]>> = [];

  if (wantMedicines) {
    tasks.push(
      (async () => {
        const csv = await fetchBoundedCsvText(PUBLIC_GITHUB_DATASETS.medicines, 900_000);
        const rows = parseCsvRows(csv);
        const items: OnlineCatalogItem[] = [];
        for (const row of rows) {
          if (items.length >= maxItems) break;
          if ((row.Is_discontinued || '').toUpperCase() === 'TRUE') continue;
          const name = (row.name || '').trim().slice(0, 110);
          if (name.length < 3) continue;
          const manufacturer = (row.manufacturer_name || 'Licensed Pharma').trim().slice(0, 90);
          const comp1 = (row.short_composition1 || '').trim().slice(0, 90);
          const comp2 = (row.short_composition2 || '').trim().slice(0, 90);
          const pack = (row.pack_size_label || '').trim().slice(0, 60);
          const medType = (row.type || 'allopathy').trim().slice(0, 30);
          const hay = `${name} ${manufacturer} ${comp1} ${comp2} ${pack}`;
          if (!matchesQueryTokens(hay, tokens)) continue;
          const mrp = parsePriceNumber(row['price(₹)'] || row.price || row.Price || '');
          if (mrp <= 0) continue;
          const brand = cleanPharmaBrand(manufacturer);
          const composition = [comp1, comp2].filter(Boolean).join(' + ');
          const subCategory = classifyMedicineSubCategory(name, pack, medType);
          const detailLabel = [pack, composition].filter(Boolean).join(' · ').slice(0, 95) || subCategory;
          const description = [
            `${name} by ${manufacturer}.`,
            composition ? `Active salt composition: ${composition}.` : '',
            pack ? `Pack: ${pack}.` : '',
          ]
            .filter(Boolean)
            .join(' ')
            .slice(0, 340);

          items.push({
            id: `gh_med_${slugify(name, 34)}_${slugify(brand, 14)}`,
            category: 'Health & Wellness',
            brand,
            title: name,
            subCategory,
            detailLabel,
            mrp,
            description,
            sourceName: 'Open Pharma Catalog',
            sourceUrl: '',
            publishedAt: todayStr,
            lastRefreshedAt: nowIso,
            isNewLaunch: false,
            matchKeywords: [name, brand, manufacturer, comp1, comp2, subCategory]
              .map((k) => k.toLowerCase().trim())
              .filter(Boolean),
          });
        }
        return items;
      })()
    );
  }

  if (wantMobiles) {
    tasks.push(
      (async () => {
        const csv = await fetchBoundedCsvText(PUBLIC_GITHUB_DATASETS.mobiles, 450_000);
        const rows = parseCsvRows(csv);
        const items: OnlineCatalogItem[] = [];
        for (const row of rows) {
          if (items.length >= maxItems) break;
          const brand = (row.Brand || '').trim().slice(0, 40);
          const model = (row.Model || '').trim().slice(0, 80);
          if (!brand || !model) continue;
          const color = (row.Color || '').trim().slice(0, 30);
          const memory = (row.Memory || '').trim().slice(0, 20);
          const storage = (row.Storage || '').trim().slice(0, 20);
          const hay = `${brand} ${model} ${color} ${memory} ${storage} smartphone mobile`;
          if (!matchesQueryTokens(hay, tokens)) continue;
          const mrp = parsePriceNumber(row['Original Price'] || row['Selling Price'] || '');
          if (mrp < 999) continue;
          const variant = [memory, storage].filter(Boolean).join(' / ');
          const title = `${brand} ${model}${variant ? ` (${variant})` : ''}`.slice(0, 110);
          const detailLabel = [color, variant].filter(Boolean).join(' · ').slice(0, 85) || 'Smartphone';
          items.push({
            id: `gh_mob_${slugify(`${brand}_${model}_${variant}`, 42)}`,
            category: 'Mobiles & Tablets',
            brand,
            title,
            subCategory: 'Smartphones & Mobiles',
            detailLabel,
            mrp,
            description: `${title} smartphone${color ? ` in ${color}` : ''}${variant ? ` with ${variant} memory configuration` : ''}.`,
            sourceName: 'Official Electronics Catalog',
            sourceUrl: '',
            publishedAt: todayStr,
            lastRefreshedAt: nowIso,
            isNewLaunch: false,
            matchKeywords: [brand, model, title, 'smartphone', 'mobile']
              .map((k) => k.toLowerCase().trim())
              .filter(Boolean),
          });
        }
        return items;
      })()
    );
  }

  if (wantGroceries && (tokens.length > 0 || normCategory)) {
    tasks.push(
      (async () => {
        const csv = await fetchBoundedCsvText(PUBLIC_GITHUB_DATASETS.groceries, 650_000);
        const rows = parseCsvRows(csv);
        const items: OnlineCatalogItem[] = [];
        for (const row of rows) {
          if (items.length >= maxItems) break;
          const title = (row.product || '').trim().slice(0, 110);
          const brand = (row.brand || 'Popular Brand').trim().slice(0, 45);
          const rawCat = (row.category || '').trim();
          const subCat = (row.sub_category || row.type || 'Daily Essentials').trim().slice(0, 55);
          if (title.length < 3) continue;
          const mappedCategory: ProductCategory = /beauty|hygiene|skin|hair|personal/i.test(rawCat)
            ? 'Beauty & Personal Care'
            : /kitchen|garden|pet|cleaning|household/i.test(rawCat)
              ? 'Home & Kitchen'
              : /baby/i.test(rawCat)
                ? 'Toys & Baby Care'
                : 'Groceries & Essentials';
          if (normCategory && mappedCategory !== normCategory) continue;
          const hay = `${title} ${brand} ${rawCat} ${subCat} ${row.description || ''}`;
          if (!matchesQueryTokens(hay, tokens)) continue;
          const mrp = parsePriceNumber(row.market_price || row.sale_price || '');
          if (mrp <= 0) continue;
          items.push({
            id: `gh_groc_${slugify(`${brand}_${title}`, 42)}`,
            category: mappedCategory,
            brand,
            title,
            subCategory: subCat,
            detailLabel: subCat,
            mrp,
            description:
              (row.description || `${brand} ${title} (${subCat}).`).trim().slice(0, 340),
            sourceName: 'India Retail Catalog',
            sourceUrl: '',
            publishedAt: todayStr,
            lastRefreshedAt: nowIso,
            isNewLaunch: false,
            matchKeywords: [title, brand, subCat, mappedCategory]
              .map((k) => k.toLowerCase().trim())
              .filter(Boolean),
          });
        }
        return items;
      })()
    );
  }

  const batches = await Promise.all(tasks);
  for (const batch of batches) {
    for (const item of batch) {
      found.push(item);
    }
  }
  return found.slice(0, maxItems);
}

export async function triggerPythonOnlineCatalogRefresh(
  useWebGrounding = true
): Promise<OnlineCatalogResponse> {
  try {
    const res = await fetch('/api/catalog/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useWebGrounding }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json().catch(() => null)) as unknown;
      if (isValidCatalogPayload(data)) {
        return mergeCatalogWithExtraItems(data, readLocallyDiscoveredItems());
      }
    }
  } catch {
    // Static host (e.g. Vercel): fall through to static catalog + direct public GitHub sync
  }

  const base = await fetchStaticBundledCatalog(true);
  const freshGithubItems = await discoverFromPublicGithubDatasets({ maxItems: 24 });
  if (freshGithubItems.length > 0) {
    const existingLocal = readLocallyDiscoveredItems();
    const combinedLocal = [...existingLocal, ...freshGithubItems];
    saveLocallyDiscoveredItems(combinedLocal);
    return mergeCatalogWithExtraItems(base, combinedLocal);
  }
  return base;
}

export interface AutoDiscoverCatalogResponse {
  ok: boolean;
  addedCount: number;
  addedProducts: OnlineCatalogItem[];
  totalProducts?: number;
  catalog?: OnlineCatalogResponse;
}

export async function autoDiscoverCatalogProducts(input: {
  query?: string;
  category?: string;
}): Promise<AutoDiscoverCatalogResponse> {
  try {
    const res = await fetch('/api/catalog/auto-discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json().catch(() => ({}))) as AutoDiscoverCatalogResponse & {
        error?: string;
      };
      if (data && typeof data.ok === 'boolean') {
        return data;
      }
    }
  } catch {
    // Fall through to client-side public GitHub discovery on static hosts like Vercel
  }

  const baseCatalog = await fetchStaticBundledCatalog(false);
  const existingKeys = new Set(
    baseCatalog.products.map(
      (p) => `${(p.brand || '').toLowerCase().trim()}::${(p.title || '').toLowerCase().trim()}`
    )
  );
  const candidates = await discoverFromPublicGithubDatasets({
    query: input.query,
    category: input.category,
    maxItems: 30,
  });
  const addedProducts = candidates.filter((item) => {
    const key = `${item.brand.toLowerCase().trim()}::${item.title.toLowerCase().trim()}`;
    if (existingKeys.has(key)) return false;
    existingKeys.add(key);
    return true;
  });

  if (addedProducts.length > 0) {
    const updatedLocal = [...readLocallyDiscoveredItems(), ...addedProducts];
    saveLocallyDiscoveredItems(updatedLocal);
  }

  const updatedCatalog = mergeCatalogWithExtraItems(baseCatalog, readLocallyDiscoveredItems());
  return {
    ok: true,
    addedCount: addedProducts.length,
    addedProducts,
    totalProducts: updatedCatalog.totalProducts,
    catalog: updatedCatalog,
  };
}

export async function resolveCatalogImages(
  productIds: string[]
): Promise<Record<string, { imageUrl: string; fallbackImageUrl: string }>> {
  if (productIds.length === 0) return {};
  try {
    const res = await fetch('/api/catalog/resolve-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productIds: productIds.slice(0, 40) }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return {};
    const data = (await res.json().catch(() => ({}))) as {
      images?: Record<string, { imageUrl: string; fallbackImageUrl: string }>;
    };
    return data.images || {};
  } catch {
    return {};
  }
}

function liveSellerMatchesOnlineItem(live: Product, item: OnlineCatalogItem): boolean {
  if (normalizeCategory(live.category) !== normalizeCategory(item.category)) return false;
  const hay = ` ${live.title} ${live.brand} ${live.subCategory} ${live.fabric} ${live.description} `.toLowerCase();
  const brandNorm = item.brand.toLowerCase().trim();
  const titleWords = item.title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  // Match if live seller product matches both brand + at least one distinctive model/product token,
  // OR matches an explicit multi-word keyword phrase from the item.
  const brandHit = brandNorm.length >= 2 && hay.includes(brandNorm);
  const modelTokenHits = titleWords.filter((w) => w !== brandNorm && hay.includes(w)).length;
  if (brandHit && modelTokenHits >= 1) return true;

  const keywords = Array.isArray(item.matchKeywords) ? item.matchKeywords : [];
  const phraseHit = keywords.some((kw) => kw.includes(' ') && hay.includes(kw.toLowerCase()));
  if (phraseHit) return true;

  const singleKeywordHits = keywords.filter((kw) => !kw.includes(' ') && hay.includes(kw.toLowerCase())).length;
  return singleKeywordHits >= 2;
}

/**
 * Merges real seller-published live inventory with the Python-synced real online brand catalog:
 * - Real seller products always appear first with live stock & seller pricing.
 * - Real online brand products that no local seller has stocked yet appear with their real
 *   brand, real title, real description, and real official Indian MRP — marked Out of Stock.
 */
export function mergeLiveSellerAndOnlineCatalog(
  liveSellerProducts: Product[],
  onlineItems: OnlineCatalogItem[]
): StorefrontProduct[] {
  const zeroTs = Timestamp.fromMillis(0);
  const outOfStockBrandItems: StorefrontProduct[] = [];

  for (const item of onlineItems) {
    const stockedBySeller = liveSellerProducts.some((live) =>
      liveSellerMatchesOnlineItem(live, item)
    );
    if (stockedBySeller) continue;

    const safeMrp = Math.max(1, Math.round(Number(item.mrp) || 0));
    const primaryImg = (item.imageUrl || item.fallbackImageUrl || '').trim();
    const imgList = [item.imageUrl, item.fallbackImageUrl]
      .map((u) => (u || '').trim())
      .filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i);
    const marketplaces =
      Array.isArray(item.marketplaces) && item.marketplaces.length > 0
        ? item.marketplaces
        : ['Amazon', 'Flipkart'];

    outOfStockBrandItems.push({
      productId: item.id,
      sellerId: ONLINE_CATALOG_SELLER_ID,
      storeName: item.sourceName || `${item.brand} Official`,
      title: item.title,
      brand: item.brand,
      category: normalizeCategory(item.category),
      subCategory: item.subCategory || 'Official Brand Item',
      price: safeMrp,
      mrp: safeMrp,
      stock: 0,
      sizeStock: { Standard: 0 },
      sizes: ['Standard'],
      color: item.detailLabel || item.brand,
      fabric: item.detailLabel || item.subCategory,
      imageUrl: primaryImg,
      imageUrls: imgList,
      description: item.description,
      status: 'active',
      soldCount: 0,
      lastOrderId: '',
      createdAt: zeroTs,
      updatedAt: zeroTs,
      catalogMeta: {
        isOnlineCatalogOnly: true,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        brandWebsite: item.brandWebsite,
        fallbackImageUrl: item.fallbackImageUrl,
        marketplaces,
        isNewLaunch: Boolean(item.isNewLaunch),
        publishedAt: item.publishedAt,
        lastRefreshedAt: item.lastRefreshedAt,
      },
    });
  }

  return [...liveSellerProducts, ...outOfStockBrandItems];
}

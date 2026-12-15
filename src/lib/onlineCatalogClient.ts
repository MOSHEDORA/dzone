import { Timestamp } from 'firebase/firestore';
import { normalizeCategory, type Product, type ProductCategory } from '../types';

export const ONLINE_CATALOG_SELLER_ID = '__online_brand_catalog__';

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

export async function fetchOnlineBrandCatalog(): Promise<OnlineCatalogResponse> {
  const res = await fetch('/api/catalog/online', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load online brand catalog.');
  }
  return data as OnlineCatalogResponse;
}

export async function triggerPythonOnlineCatalogRefresh(
  useWebGrounding = true
): Promise<OnlineCatalogResponse> {
  const res = await fetch('/api/catalog/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ useWebGrounding }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to refresh online catalog.');
  }
  return data as OnlineCatalogResponse;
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
  const res = await fetch('/api/catalog/auto-discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Backend auto-discovery is unavailable in static preview mode.');
  }
  const data = (await res.json().catch(() => ({}))) as AutoDiscoverCatalogResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to auto-discover additional models.');
  }
  return data;
}

export async function resolveCatalogImages(
  productIds: string[]
): Promise<Record<string, { imageUrl: string; fallbackImageUrl: string }>> {
  if (productIds.length === 0) return {};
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
 *   brand, real title, real description, real official Indian MRP, and source link — marked Out of Stock.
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

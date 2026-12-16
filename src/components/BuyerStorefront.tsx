import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  Armchair,
  ArrowRight,
  Baby,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Dumbbell,
  Globe,
  Heart,
  HeartPulse,
  Home,
  Laptop,
  LayoutGrid,
  Loader2,
  MapPin,
  Paperclip,
  PhoneCall,
  RefreshCw,
  Search,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Tv,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { fetchSellerScores } from '../lib/commerceOpsClient';
import { formatINR, getDiscountPercent } from '../lib/format';
import {
  logUserTrainingSignal,
  runPythonSmartSearch,
  type PythonSmartSearchResponse,
} from '../lib/pyModelClient';
import {
  autoDiscoverCatalogProducts,
  fetchOnlineBrandCatalog,
  isOnlineCatalogOnlyProduct,
  mergeLiveSellerAndOnlineCatalog,
  resolveCatalogImages,
  triggerPythonOnlineCatalogRefresh,
  type OnlineCatalogResponse,
} from '../lib/onlineCatalogClient';
import {
  CATEGORY_TILES,
  getCategoryMeta,
  getFirstInStockSize,
  getProductImages,
  getProductSizeStock,
  isSingleVariantProduct,
  normalizeCategory,
  type CategoryTileMeta,
  type GarmentSize,
  type Product,
  type ProductCategory,
  type SellerScoreSummary,
  type UserProfile,
  type WishlistItem,
} from '../types';
import {
  buildProductSuggestionPools,
  MAJOR_INDIAN_CITIES,
} from '../lib/suggestionCatalog';
import { AutocompleteInput, type SuggestionOption } from './AutocompleteInput';
import { GlossySurface } from './GlossySurface';
import { OlaRapidoSearchRadar } from './OlaRapidoSearchRadar';
import { SmartImage } from './SmartImage';

interface BuyerStorefrontProps {
  products: Product[];
  loadingProducts: boolean;
  activeCategory: 'All' | ProductCategory;
  wishlist: WishlistItem[];
  userProfile: UserProfile | null;
  isSignedIn: boolean;
  onCategoryChange: (cat: 'All' | ProductCategory) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, size: GarmentSize) => Promise<void>;
  onToggleWishlist: (product: Product) => Promise<void>;
  onOpenWishlist: () => void;
  onOpenAccount: () => void;
  onOpenAttachmentOrder: (desk: 'medicines' | 'kirana') => void;
}

type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'popular';

const CATEGORY_ICONS: Record<ProductCategory, typeof Shirt> = {
  'Groceries & Essentials': ShoppingBasket,
  'Mobiles & Tablets': Smartphone,
  'Apparel & Fashion': Shirt,
  'Electronics & Audio': Laptop,
  'TVs & Appliances': Tv,
  'Home & Kitchen': Home,
  'Beauty & Personal Care': Droplets,
  'Furniture & Decor': Armchair,
  'Sports & Mobility': Dumbbell,
  'Toys & Baby Care': Baby,
  'Health & Wellness': HeartPulse,
  'Books, Stationery & Auto': BookOpen,
};

interface BubblyCategoryTileProps {
  tile: CategoryTileMeta;
  icon: typeof Shirt;
  thumbnailUrl: string;
  thumbnailFallbackUrl: string;
  isSelected: boolean;
  liveCount: number;
  inStockCount: number;
  index: number;
  onSelect: () => void;
}

function BubblyCategoryTile({
  tile,
  icon: Icon,
  thumbnailUrl,
  thumbnailFallbackUrl,
  isSelected,
  liveCount,
  inStockCount,
  index,
  onSelect,
}: BubblyCategoryTileProps) {
  const tileRef = useRef<HTMLButtonElement | null>(null);

  const handleMouseMove = (e: MouseEvent<HTMLButtonElement>) => {
    const el = tileRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--gloss-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--gloss-y', `${e.clientY - rect.top}px`);
    el.style.setProperty('--gloss-opacity', '1');
  };

  const handleMouseLeave = () => {
    const el = tileRef.current;
    if (!el) return;
    el.style.setProperty('--gloss-opacity', '0');
  };

  return (
    <motion.button
      ref={tileRef}
      type="button"
      onClick={onSelect}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={{ opacity: 0, y: 16, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{
        y: -5,
        scale: 1.025,
        transition: { type: 'spring', stiffness: 420, damping: 18 },
      }}
      whileTap={{
        scale: 0.95,
        y: -1,
        transition: { type: 'spring', stiffness: 520, damping: 20 },
      }}
      transition={{
        duration: 0.34,
        delay: Math.min(index * 0.025, 0.25),
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`bubble-tile group w-full text-left p-2.5 sm:p-3 flex flex-col justify-between gap-2.5 border cursor-pointer overflow-hidden ${
        isSelected
          ? 'bubble-tile-dark bg-[#171514] border-[#171514] text-white ring-2 ring-[#9E1B32]/40 ring-offset-2 ring-offset-[#FAF9F7]'
          : 'bg-white/95 border-[#E7E3DC] hover:border-[#CFC7BC] text-[#171514]'
      }`}
    >
      {/* Floating Translucent Accent Glow */}
      <span
        aria-hidden="true"
        className="bubble-orb-b absolute -bottom-7 -right-5 w-20 h-20 rounded-full pointer-events-none transition-transform duration-500 ease-out group-hover:scale-125"
        style={{
          background: isSelected
            ? 'radial-gradient(circle at 40% 40%, rgba(232,213,176,0.22), transparent 72%)'
            : `radial-gradient(circle at 40% 40%, ${tile.bubbleTint}, transparent 72%)`,
        }}
      />

      {/* Category Thumbnail Showcase */}
      <div
        className={`relative z-10 w-full h-24 sm:h-28 rounded-xl overflow-hidden border flex items-center justify-center ${
          isSelected
            ? 'bg-white border-white/20 shadow-inner'
            : 'bg-gradient-to-b from-white to-[#FAF8F5] border-[#EFEAE2]'
        }`}
      >
        <SmartImage
          src={thumbnailUrl}
          fallbackSrc={thumbnailFallbackUrl}
          alt={tile.shortTitle}
          fallbackLabel={tile.shortTitle}
          className="w-full h-full object-contain p-2 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110"
        />

        {/* Mini Department Icon Badge */}
        <span
          className={`absolute bottom-1.5 left-1.5 w-6 h-6 rounded-lg flex items-center justify-center bg-gradient-to-br ${tile.orbGradient} text-white shadow-sm`}
        >
          <Icon className="w-3.5 h-3.5 stroke-[2]" />
        </span>

        {/* Item / Stock Count Badge */}
        <span
          className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-semibold backdrop-blur-sm border ${
            inStockCount > 0
              ? 'bg-emerald-50/95 text-emerald-700 border-emerald-200/80'
              : 'bg-white/95 text-[#6A625A] border-[#E6DFD5]'
          }`}
        >
          {inStockCount > 0 ? `${inStockCount} live` : `${liveCount} items`}
        </span>
      </div>

      {/* Category Name & Details */}
      <div className="relative z-10 px-0.5">
        <p
          className={`text-[13px] sm:text-sm font-semibold leading-snug line-clamp-1 ${
            isSelected ? 'text-white' : 'text-[#171514]'
          }`}
        >
          {tile.shortTitle}
        </p>
        <p
          className={`text-[11px] leading-snug mt-0.5 line-clamp-1 ${
            isSelected ? 'text-white/75' : 'text-[#6A625A]'
          }`}
        >
          {tile.subtitle}
        </p>
        <p
          className="text-[10px] font-semibold uppercase tracking-[0.07em] mt-1.5"
          style={{ color: isSelected ? '#E8D5B0' : tile.accentHex }}
        >
          {tile.deliveryNote}
        </p>
      </div>
    </motion.button>
  );
}

export function BuyerStorefront({
  products,
  loadingProducts,
  activeCategory,
  wishlist,
  userProfile,
  isSignedIn,
  onCategoryChange,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onOpenWishlist,
  onOpenAccount,
  onOpenAttachmentOrder,
}: BuyerStorefrontProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLocation, setSearchLocation] = useState(
    userProfile?.postalCode || userProfile?.city || ''
  );
  const [searchingPython, setSearchingPython] = useState(false);
  const [showSearchRadar, setShowSearchRadar] = useState(false);
  const [radarScanning, setRadarScanning] = useState(false);
  const radarTimerRef = useRef<number | null>(null);
  const radarDismissedRef = useRef(false);
  const [pythonProductResult, setPythonProductResult] =
    useState<PythonSmartSearchResponse | null>(null);
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [onlineCatalog, setOnlineCatalog] = useState<OnlineCatalogResponse | null>(null);
  const [refreshingOnlineCatalog, setRefreshingOnlineCatalog] = useState(false);
  const [onlineCatalogError, setOnlineCatalogError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(36);
  const [autoDiscovering, setAutoDiscovering] = useState(false);
  const [discoverStatus, setDiscoverStatus] = useState<string | null>(null);
  const autoDiscoveredQueriesRef = useRef<Set<string>>(new Set());
  const requestedImageIdsRef = useRef<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [cardImageIndex, setCardImageIndex] = useState<Record<string, number>>({});
  const [feedbackKind, setFeedbackKind] = useState<'suggestion' | 'feedback'>('suggestion');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [sellerScores, setSellerScores] = useState<Record<string, SellerScoreSummary>>({});
  const heroRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (radarTimerRef.current !== null) {
        window.clearTimeout(radarTimerRef.current);
      }
    };
  }, []);

  const triggerRadarAnimation = useCallback(() => {
    if (radarTimerRef.current !== null) {
      window.clearTimeout(radarTimerRef.current);
    }
    radarDismissedRef.current = false;
    setShowSearchRadar(true);
    setRadarScanning(true);
    radarTimerRef.current = window.setTimeout(() => {
      setRadarScanning(false);
      radarTimerRef.current = null;
    }, 1350);
  }, []);

  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      radarDismissedRef.current = false;
      return;
    }
    if (clean.length < 3 || radarDismissedRef.current) return;
    const timer = window.setTimeout(() => {
      triggerRadarAnimation();
    }, 380);
    return () => window.clearTimeout(timer);
  }, [searchQuery, triggerRadarAnimation]);

  useEffect(() => {
    if (!searchLocation && (userProfile?.postalCode || userProfile?.city)) {
      setSearchLocation(userProfile.postalCode || userProfile.city || '');
    }
  }, [userProfile?.postalCode, userProfile?.city, searchLocation]);

  const handleRunPythonProductSearch = async (
    e?: FormEvent,
    scrollAfter = false,
    queryOverride?: string
  ) => {
    if (e) e.preventDefault();
    const q = (queryOverride ?? searchQuery).trim();
    const loc = searchLocation.trim();
    if (!q && !loc) {
      setPythonProductResult(null);
      setShowSearchRadar(false);
      setRadarScanning(false);
      return;
    }
    if (scrollAfter) {
      scrollToCatalog();
    }
    triggerRadarAnimation();
    setSearchingPython(true);
    try {
      const isPin = /^\d{6}$/.test(loc);
      // Always search globally across ALL 12 departments (never restricted to one category)
      const res = await runPythonSmartSearch({
        query: q,
        mode: 'product',
        category: '',
        city: isPin ? '' : loc,
        postalCode: isPin ? loc : '',
      });
      setPythonProductResult(res);
    } catch {
      // Keep local filtering active if offline
    } finally {
      setSearchingPython(false);
    }
  };

  useEffect(() => {
    void fetchSellerScores()
      .then((scores) => setSellerScores(scores))
      .catch(() => {});
  }, []);

  // Load real online brand catalog (auto-synced daily via Python from brand websites & news)
  useEffect(() => {
    let active = true;
    void fetchOnlineBrandCatalog()
      .then((data) => {
        if (active) {
          setOnlineCatalog(data);
          setOnlineCatalogError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setOnlineCatalogError(
            err instanceof Error ? err.message : 'Unable to load online brand catalog.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAutoDiscoverModels = useCallback(
    async (queryOverride?: string, categoryOverride?: 'All' | ProductCategory) => {
      if (autoDiscovering) return;
      const q = (queryOverride ?? searchQuery).trim();
      const cat = categoryOverride ?? activeCategory;
      if (!q && cat === 'All') return;
      setAutoDiscovering(true);
      setDiscoverStatus(
        q
          ? `Discovering & adding more "${q}" models to catalog...`
          : `Discovering & adding more ${cat} models to catalog...`
      );
      try {
        const res = await autoDiscoverCatalogProducts({
          query: q || undefined,
          category: cat !== 'All' ? cat : undefined,
        });
        if (res.catalog) {
          setOnlineCatalog(res.catalog);
        }
        if (res.addedCount > 0) {
          setDiscoverStatus(
            `Added ${res.addedCount} new real models to the D-Zone catalog (${res.totalProducts || onlineCatalog?.totalProducts || 0} total).`
          );
        } else {
          setDiscoverStatus('Catalog already contains the latest matching models.');
        }
      } catch {
        setDiscoverStatus(null);
      } finally {
        setAutoDiscovering(false);
      }
    },
    [autoDiscovering, searchQuery, activeCategory, onlineCatalog?.totalProducts]
  );

  const handleRefreshOnlineCatalog = async () => {
    if (refreshingOnlineCatalog) return;
    setRefreshingOnlineCatalog(true);
    setOnlineCatalogError(null);
    try {
      const fresh = await triggerPythonOnlineCatalogRefresh(true);
      setOnlineCatalog(fresh);
    } catch (err) {
      setOnlineCatalogError(
        err instanceof Error ? err.message : 'Failed to refresh online catalog.'
      );
    } finally {
      setRefreshingOnlineCatalog(false);
    }
  };

  // Auto-train internal Python model from customer search queries (debounced 1.2s)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2) return;
    const timer = window.setTimeout(() => {
      void logUserTrainingSignal({
        eventType: 'search',
        text: clean,
        category: activeCategory !== 'All' ? activeCategory : undefined,
        userLabel: userProfile?.email || 'shopper',
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [searchQuery, activeCategory, userProfile?.email]);

  const handleSubmitCustomerSignal = async (e: FormEvent) => {
    e.preventDefault();
    const clean = feedbackText.trim();
    if (clean.length < 3 || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      await logUserTrainingSignal({
        eventType: feedbackKind,
        text: clean,
        category: activeCategory !== 'All' ? activeCategory : undefined,
        rating: feedbackKind === 'feedback' ? feedbackRating : undefined,
        userLabel: userProfile?.displayName || userProfile?.email || 'shopper',
      });
      setFeedbackText('');
      setFeedbackSent(true);
      window.setTimeout(() => setFeedbackSent(false), 4000);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroSheenX = useTransform(heroScroll, [0, 1], ['0%', '16%']);
  const heroSheenY = useTransform(heroScroll, [0, 1], ['0%', '22%']);

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.productId)), [wishlist]);

  // Merge real seller live stock with the Python-synced real online brand catalog
  const catalogProducts = useMemo(
    () => mergeLiveSellerAndOnlineCatalog(products, onlineCatalog?.products || []),
    [products, onlineCatalog]
  );

  const productSuggestions = useMemo(
    () => buildProductSuggestionPools(products, onlineCatalog?.products || [], activeCategory),
    [products, onlineCatalog?.products, activeCategory]
  );

  const locationSuggestions = useMemo<SuggestionOption[]>(() => {
    const items: SuggestionOption[] = [];
    if (userProfile?.city) items.push({ value: userProfile.city, meta: 'Your City' });
    if (userProfile?.postalCode) items.push({ value: userProfile.postalCode, meta: 'Your PIN' });
    for (const c of MAJOR_INDIAN_CITIES) {
      if (c.toLowerCase() !== (userProfile?.city || '').toLowerCase()) {
        items.push({ value: c, group: 'City' });
      }
    }
    return items;
  }, [userProfile?.city, userProfile?.postalCode]);

  // Real-time counts & representative thumbnail per D-Zone department
  const { categoryStats, categoryThumbnails } = useMemo(() => {
    const stats: Partial<Record<ProductCategory, { total: number; inStock: number }>> = {};
    const thumbs: Partial<Record<ProductCategory, { imageUrl: string; fallbackUrl: string }>> = {};
    for (const tile of CATEGORY_TILES) {
      stats[tile.id] = { total: 0, inStock: 0 };
      thumbs[tile.id] = {
        imageUrl: tile.thumbnailUrl,
        fallbackUrl: tile.thumbnailFallbackUrl,
      };
    }
    for (const p of catalogProducts) {
      const normalized = normalizeCategory(p.category);
      const entry = stats[normalized] || { total: 0, inStock: 0 };
      entry.total += 1;
      const isLiveInStock = !isOnlineCatalogOnlyProduct(p) && p.stock > 0;
      if (isLiveInStock) {
        entry.inStock += 1;
        // Prefer a real live in-stock seller photo when available for that category
        if (p.imageUrl && entry.inStock === 1) {
          thumbs[normalized] = {
            imageUrl: p.imageUrl,
            fallbackUrl: thumbs[normalized]?.fallbackUrl || p.imageUrl,
          };
        }
      }
      stats[normalized] = entry;
    }
    return { categoryStats: stats, categoryThumbnails: thumbs };
  }, [catalogProducts]);

  const nearbySellerDistanceMap = useMemo(() => {
    const map: Record<string, number> = {};
    if (pythonProductResult?.nearbyVendorMatches) {
      for (const m of pythonProductResult.nearbyVendorMatches) {
        map[m.vendorId] = m.distanceKm;
      }
    }
    return map;
  }, [pythonProductResult]);

  const isGlobalSearchActive = searchQuery.trim().length > 0;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qTokens = q.split(/\s+/).filter((t) => t.length >= 2);
    const pyMatchedCats = (pythonProductResult?.matchedCategories || []).map((m) => m.category);
    const pyKeywords = pythonProductResult?.extractedKeywords || [];
    const pyMaxPrice = pythonProductResult?.detectedMaxPrice ?? null;

    const list = catalogProducts.filter((p) => {
      const normalized = normalizeCategory(p.category);
      const isCatalogOnly = isOnlineCatalogOnlyProduct(p);
      const isInStock = !isCatalogOnly && p.stock > 0;

      // Global search searches ALL 12 categories automatically — category filter only applies when browsing without a search query
      if (!q && activeCategory !== 'All' && normalized !== activeCategory) return false;
      if (stockFilter === 'in_stock' && !isInStock) return false;
      if (stockFilter === 'out_of_stock' && isInStock) return false;
      if (pyMaxPrice !== null && p.price > pyMaxPrice) return false;

      if (!q) return true;

      const marketplaceText = (p.catalogMeta?.marketplaces || []).join(' ');
      const fullHaystack = `${p.title} ${p.brand} ${p.category} ${normalized} ${p.subCategory} ${p.fabric} ${p.description} ${p.storeName} ${marketplaceText}`.toLowerCase();

      if (fullHaystack.includes(q)) return true;
      if (qTokens.length > 1 && qTokens.every((tok) => fullHaystack.includes(tok))) return true;

      if (pythonProductResult) {
        const catHit = pyMatchedCats.includes(normalized);
        const kwHit = pyKeywords.some((k) => fullHaystack.includes(k.toLowerCase()));
        return catHit || kwHit;
      }
      return false;
    });

    // Always surface real in-stock seller products first, then live-discovered new brand launches, then verified brand catalog
    return [...list].sort((a, b) => {
      const aInStock = !isOnlineCatalogOnlyProduct(a) && a.stock > 0 ? 1 : 0;
      const bInStock = !isOnlineCatalogOnlyProduct(b) && b.stock > 0 ? 1 : 0;
      if (aInStock !== bInStock) return bInStock - aInStock;

      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'popular') return b.soldCount - a.soldCount;

      const aNew = a.catalogMeta?.isNewLaunch ? 1 : 0;
      const bNew = b.catalogMeta?.isNewLaunch ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;

      if (Object.keys(nearbySellerDistanceMap).length > 0) {
        const da = nearbySellerDistanceMap[a.sellerId] ?? Number.MAX_SAFE_INTEGER;
        const db = nearbySellerDistanceMap[b.sellerId] ?? Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
      }
      return 0;
    });
  }, [
    catalogProducts,
    activeCategory,
    stockFilter,
    searchQuery,
    sortBy,
    pythonProductResult,
    nearbySellerDistanceMap,
  ]);

  const inStockFilteredCount = useMemo(
    () =>
      filteredProducts.filter((p) => !isOnlineCatalogOnlyProduct(p) && p.stock > 0).length,
    [filteredProducts]
  );

  // Reset pagination whenever filters or category change
  useEffect(() => {
    setVisibleCount(36);
  }, [activeCategory, searchQuery, stockFilter, sortBy]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  // Lazily fetch & cache real product photos for currently visible items missing an imageUrl
  useEffect(() => {
    const missingIds = visibleProducts
      .filter(
        (p) =>
          isOnlineCatalogOnlyProduct(p) &&
          !p.imageUrl &&
          !requestedImageIdsRef.current.has(p.productId)
      )
      .slice(0, 28)
      .map((p) => p.productId);
    if (missingIds.length === 0) return;
    for (const id of missingIds) requestedImageIdsRef.current.add(id);

    let active = true;
    void resolveCatalogImages(missingIds)
      .then((resolved) => {
        if (!active || Object.keys(resolved).length === 0) return;
        setOnlineCatalog((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            products: prev.products.map((item) => {
              const hit = resolved[item.id];
              if (!hit) return item;
              return {
                ...item,
                imageUrl: hit.imageUrl || item.imageUrl,
                fallbackImageUrl: hit.fallbackImageUrl || item.fallbackImageUrl,
              };
            }),
          };
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [visibleProducts]);

  // Automatically trigger backend model discovery when a user searches a model/brand with fewer than 6 catalog hits
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3 || !onlineCatalog || autoDiscovering) return;
    if (filteredProducts.length >= 6) return;
    const key = `${activeCategory}:${q.toLowerCase()}`;
    if (autoDiscoveredQueriesRef.current.has(key)) return;

    const timer = window.setTimeout(() => {
      autoDiscoveredQueriesRef.current.add(key);
      void handleAutoDiscoverModels(q, activeCategory);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    searchQuery,
    activeCategory,
    filteredProducts.length,
    onlineCatalog,
    autoDiscovering,
    handleAutoDiscoverModels,
  ]);

  // Strictly scope spotlight to real live seller listings (never show an out-of-stock placeholder in Hero)
  const liveCategoryProducts = useMemo(
    () =>
      activeCategory === 'All'
        ? products
        : products.filter((p) => normalizeCategory(p.category) === activeCategory),
    [products, activeCategory]
  );
  const spotlightProduct = liveCategoryProducts.length > 0 ? liveCategoryProducts[0] : null;

  const activeDepartmentMeta =
    activeCategory === 'All' ? null : getCategoryMeta(activeCategory);
  const ActiveDepartmentIcon = activeDepartmentMeta
    ? CATEGORY_ICONS[activeDepartmentMeta.id]
    : LayoutGrid;

  const scrollToCatalog = () => {
    const el = document.getElementById('dzone-catalog');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectTile = (category: 'All' | ProductCategory) => {
    setSearchQuery('');
    setPythonProductResult(null);
    onCategoryChange(category);
    window.setTimeout(() => {
      const el = document.getElementById('dzone-catalog');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  return (
    <main>
      {/* Section 1: Architectural Glossy D-Zone Hero */}
      <section
        ref={heroRef}
        className="relative w-full bg-[#151211] text-white overflow-hidden border-b border-[#2A2523]"
      >
        <motion.div
          aria-hidden="true"
          style={{ x: heroSheenX, y: heroSheenY }}
          className="absolute -inset-12 opacity-65 pointer-events-none"
        >
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at 78% 22%, rgba(158, 27, 50, 0.36), transparent 50%), radial-gradient(circle at 16% 85%, rgba(232, 213, 176, 0.16), transparent 44%)',
            }}
          />
        </motion.div>

        <div className="relative z-10 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-12 lg:py-16">
          <div
            className={`grid grid-cols-1 gap-8 lg:gap-10 items-center ${
              spotlightProduct ? 'lg:grid-cols-[1.2fr_0.8fr]' : 'max-w-3xl'
            }`}
          >
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-[11px] sm:text-xs font-medium tracking-[0.18em] uppercase text-[#E8D5B0] mb-3">
                {activeDepartmentMeta
                  ? `D-Zone · ${activeDepartmentMeta.shortTitle}`
                  : 'D-Zone Marketplace & Instant Mart'}
              </p>
              <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-semibold text-white leading-[1.06] tracking-[-0.01em] [text-wrap:balance] mb-4 sm:mb-5">
                {activeDepartmentMeta
                  ? `${activeDepartmentMeta.shortTitle} — ${activeDepartmentMeta.subtitle}.`
                  : 'Groceries, mobiles, fashion & electronics — one unified store.'}
              </h1>
              <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-xl mb-6 sm:mb-7">
                {activeDepartmentMeta
                  ? `Browsing verified ${activeDepartmentMeta.shortTitle} listings on D-Zone with ${activeDepartmentMeta.deliveryNote.toLowerCase()}, live stock quantities, and doorstep order tracking.`
                  : 'Shop across 12 flagship departments — from 10-minute kirana essentials and smartphones to fashion, appliances, beauty, and home — synced live across web, tablet, and mobile.'}
              </p>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={scrollToCatalog}
                  className="gloss-btn inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 min-h-[46px] bg-[#9E1B32] hover:bg-[#B8203B] text-white text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  <span>
                    {activeDepartmentMeta
                      ? `Explore ${activeDepartmentMeta.shortTitle}`
                      : 'Explore All 12 Departments'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={onOpenAccount}
                  className="gloss-btn inline-flex items-center justify-center gap-2 px-6 min-h-[46px] border border-white/25 text-white hover:bg-white hover:text-[#171514] text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>{isSignedIn ? 'My Orders & Profile' : 'Sign In / Register'}</span>
                </motion.button>
              </div>
            </motion.div>

            {/* Department-Scoped Live Spotlight — NEVER shows Clothing when Electronics/Kirana is active */}
            {spotlightProduct && (
              <motion.div
                key={`spotlight-${spotlightProduct.productId}-${activeCategory}`}
                initial={{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
              >
                <GlossySurface dark lift className="bg-[#1E1A18] border border-white/12 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(spotlightProduct)}
                    className="group w-full text-left p-3.5 sm:p-4 cursor-pointer"
                  >
                    <div className="aspect-[4/3] bg-[#26211F] rounded-xl overflow-hidden mb-3.5 sm:mb-4">
                      <SmartImage
                        src={spotlightProduct.imageUrl}
                        alt={spotlightProduct.title}
                        fallbackLabel={spotlightProduct.title}
                        className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#E8D5B0] mb-1 truncate">
                          Featured · {normalizeCategory(spotlightProduct.category)} ·{' '}
                          {spotlightProduct.storeName}
                        </p>
                        <p className="font-editorial text-xl sm:text-2xl font-semibold text-white truncate">
                          {spotlightProduct.title}
                        </p>
                      </div>
                      <span className="font-mono text-sm sm:text-base font-semibold text-white tabular-nums shrink-0">
                        {formatINR(spotlightProduct.price)}
                      </span>
                    </div>
                  </button>
                </GlossySurface>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {/* Global Universal Search Bar — Searches ALL Products Across All 12 Categories & Marketplaces */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div className="rounded-2xl bg-gradient-to-r from-white via-[#FFFDF9] to-indigo-50/60 border border-[#E3DCD0] shadow-sm p-4 sm:p-5">
          <form
            onSubmit={(e) => void handleRunPythonProductSearch(e, true)}
            className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5"
          >
            <AutocompleteInput
              wrapperClassName="flex-1"
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                if (!val.trim()) {
                  setPythonProductResult(null);
                  setShowSearchRadar(false);
                  setRadarScanning(false);
                }
              }}
              onSelectOption={(opt) => {
                if (opt.group === 'Category') {
                  setSearchQuery('');
                  setPythonProductResult(null);
                  setShowSearchRadar(false);
                  onCategoryChange(opt.value as ProductCategory);
                } else {
                  setSearchQuery(opt.value);
                  void handleRunPythonProductSearch(undefined, true, opt.value);
                  return;
                }
                scrollToCatalog();
              }}
              suggestions={productSuggestions.universalSearch}
              maxVisible={12}
              leftIcon={<Search className="w-5 h-5 text-[#9E1B32]" />}
              rightSlot={
                searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setPythonProductResult(null);
                      setShowSearchRadar(false);
                      setRadarScanning(false);
                    }}
                    aria-label="Clear search"
                    className="text-[#8A8178] hover:text-[#171514] p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : undefined
              }
              placeholder="Search ALL products across every category, brand, sub-category or color (e.g. iPhone 16, Samsung S25, Nike, Saree, Atta, AC...)"
              ariaLabel="Search all products across every category"
              className="w-full min-h-[48px] pl-12 pr-10 py-2.5 text-sm bg-white border border-[#D8D0C4] rounded-xl focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/15 focus:outline-none transition-all"
            />

            <AutocompleteInput
              wrapperClassName="md:w-44"
              value={searchLocation}
              onChange={(val) => setSearchLocation(val)}
              suggestions={locationSuggestions}
              maxVisible={8}
              leftIcon={<MapPin className="w-4 h-4 text-[#9E1B32]" />}
              placeholder="City or PIN"
              ariaLabel="City or PIN for nearby sellers"
              className="w-full min-h-[48px] pl-10 pr-3 py-2.5 text-sm bg-white border border-[#D8D0C4] rounded-xl focus:border-[#171514] focus:outline-none"
            />

            <button
              type="submit"
              disabled={searchingPython}
              className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-[#9E1B32] to-rose-700 hover:from-[#85162A] hover:to-rose-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 shrink-0 shadow-sm"
            >
              {searchingPython ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>{searchingPython ? 'Searching...' : 'Search All Products'}</span>
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#6A625A] font-medium mr-1">Popular Searches:</span>
            {[
              'iPhone',
              'Samsung',
              'OnePlus',
              'Redmi',
              'Vivo',
              'Motorola',
              'Nothing',
              'Laptop',
              'Sony',
              'Nike',
              'Saree',
              'AC',
              'Atta',
            ].map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setSearchQuery(term);
                  void handleRunPythonProductSearch(undefined, true, term);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  searchQuery.toLowerCase() === term.toLowerCase()
                    ? 'bg-[#171514] border-[#171514] text-white'
                    : 'bg-white border-[#E4DDD2] text-[#453F3A] hover:border-[#9E1B32] hover:text-[#9E1B32]'
                }`}
              >
                {term}
              </button>
            ))}
          </div>
        </div>

        {(showSearchRadar || searchingPython || autoDiscovering) &&
          (searchQuery.trim() || searchLocation.trim()) && (
            <div className="mt-5">
              <OlaRapidoSearchRadar
                mode="product"
                scanning={radarScanning || searchingPython || autoDiscovering}
                query={searchQuery}
                locationLabel={
                  pythonProductResult?.resolvedLocation?.city ||
                  searchLocation ||
                  userProfile?.city ||
                  'Your Zone'
                }
                matchCount={filteredProducts.length}
                inStockOrOnlineCount={inStockFilteredCount}
                onRescan={() => void handleRunPythonProductSearch(undefined, false)}
                onDismiss={() => {
                  radarDismissedRef.current = true;
                  setShowSearchRadar(false);
                  setRadarScanning(false);
                }}
              />
            </div>
          )}
      </section>

      {/* Section 2: All 12 Flipkart + Amazon + Instamart Bubbly Glossy Department Tiles */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-7 sm:pt-9 pb-4">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5 sm:mb-6">
          <div>
            <p className="text-xs font-semibold text-[#9E1B32] uppercase tracking-[0.12em] mb-1">
              Shop by Department · 12 Superstore Categories
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#171514]">
              Explore Every Department
            </h2>
          </div>

          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.03 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
            onClick={() => handleSelectTile('All')}
            className={`min-h-[42px] rounded-full inline-flex items-center gap-2 px-4 text-xs sm:text-sm font-medium border transition-colors cursor-pointer ${
              activeCategory === 'All'
                ? 'bg-[#171514] border-[#171514] text-white shadow-sm'
                : 'bg-white border-[#DCD5CA] text-[#171514] hover:border-[#171514]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>All Departments ({catalogProducts.length})</span>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
          {CATEGORY_TILES.map((tile, idx) => (
            <BubblyCategoryTile
              key={tile.id}
              tile={tile}
              icon={CATEGORY_ICONS[tile.id]}
              thumbnailUrl={categoryThumbnails[tile.id]?.imageUrl || tile.thumbnailUrl}
              thumbnailFallbackUrl={
                categoryThumbnails[tile.id]?.fallbackUrl || tile.thumbnailFallbackUrl
              }
              isSelected={activeCategory === tile.id}
              liveCount={categoryStats[tile.id]?.total ?? 0}
              inStockCount={categoryStats[tile.id]?.inStock ?? 0}
              index={idx}
              onSelect={() => handleSelectTile(tile.id)}
            />
          ))}
        </div>
      </section>

      {/* Section 3: Storefront Utility Bar & Live Global / Department Catalog */}
      <section
        id="dzone-catalog"
        className="scroll-mt-20 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-11 lg:py-14"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-6 sm:mb-8 pb-5 sm:pb-6 border-b border-[#E7E3DC]">
          <div className="flex items-start gap-3.5">
            {!isGlobalSearchActive && activeDepartmentMeta && (
              <div className="relative w-14 h-14 shrink-0 rounded-xl bg-white border border-[#E7E3DC] p-1.5 shadow-sm overflow-hidden">
                <SmartImage
                  src={
                    categoryThumbnails[activeDepartmentMeta.id]?.imageUrl ||
                    activeDepartmentMeta.thumbnailUrl
                  }
                  fallbackSrc={
                    categoryThumbnails[activeDepartmentMeta.id]?.fallbackUrl ||
                    activeDepartmentMeta.thumbnailFallbackUrl
                  }
                  alt={activeDepartmentMeta.shortTitle}
                  fallbackLabel={activeDepartmentMeta.shortTitle}
                  className="w-full h-full object-contain"
                />
                <span
                  className={`absolute bottom-0.5 right-0.5 w-5 h-5 rounded-md flex items-center justify-center bg-gradient-to-br ${activeDepartmentMeta.orbGradient} text-white`}
                >
                  <ActiveDepartmentIcon className="w-3 h-3 stroke-[2]" />
                </span>
              </div>
            )}
            <div>
              <p className="text-xs font-medium text-[#6A625A] mb-1">
                {isGlobalSearchActive
                  ? `Global Search across ALL 12 Departments · ${inStockFilteredCount} in stock · ${filteredProducts.length} matching products`
                  : activeDepartmentMeta
                    ? `${activeDepartmentMeta.deliveryNote} · ${inStockFilteredCount} in stock · ${filteredProducts.length} total items`
                    : `D-Zone 12-Department Catalog · ${inStockFilteredCount} in stock · ${filteredProducts.length} total items`}
              </p>
              <h2 className="text-2xl sm:text-4xl font-semibold text-[#171514]">
                {isGlobalSearchActive
                  ? `Search Results for "${searchQuery.trim()}"`
                  : activeDepartmentMeta
                    ? activeDepartmentMeta.shortTitle
                    : 'All Department Items'}
              </h2>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleRunPythonProductSearch(e, false)}
            className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5"
          >
            <AutocompleteInput
              wrapperClassName="col-span-2 sm:flex-initial sm:w-64 lg:w-72"
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                if (!val.trim()) {
                  setPythonProductResult(null);
                  setShowSearchRadar(false);
                  setRadarScanning(false);
                }
              }}
              onSelectOption={(opt) => {
                if (opt.group === 'Category') {
                  setSearchQuery('');
                  setPythonProductResult(null);
                  setShowSearchRadar(false);
                  onCategoryChange(opt.value as ProductCategory);
                } else {
                  setSearchQuery(opt.value);
                  void handleRunPythonProductSearch(undefined, false, opt.value);
                }
              }}
              suggestions={productSuggestions.universalSearch}
              maxVisible={10}
              leftIcon={<Search className="w-4 h-4 text-[#8A8178]" />}
              placeholder="Search categories, sub-categories, brands, colors..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none transition-colors"
            />

            <AutocompleteInput
              wrapperClassName="col-span-1 sm:w-36"
              value={searchLocation}
              onChange={(val) => setSearchLocation(val)}
              suggestions={locationSuggestions}
              maxVisible={8}
              leftIcon={<MapPin className="w-3.5 h-3.5 text-[#9E1B32]" />}
              placeholder="City or PIN"
              ariaLabel="City or PIN for nearby products"
              className="w-full min-h-[44px] pl-8 pr-2.5 py-2 text-xs sm:text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
            />

            <button
              type="submit"
              disabled={searchingPython}
              className="col-span-1 min-h-[44px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {searchingPython ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>{searchingPython ? 'Matching...' : 'Find Nearby'}</span>
            </button>

            <select
              aria-label="Filter by availability"
              value={stockFilter}
              onChange={(e) =>
                setStockFilter(e.target.value as 'all' | 'in_stock' | 'out_of_stock')
              }
              className="col-span-1 min-h-[44px] px-3 py-2 text-xs sm:text-sm bg-white border border-[#DCD5CA] text-[#171514] focus:border-[#171514] focus:outline-none cursor-pointer"
            >
              <option value="all">All Items</option>
              <option value="in_stock">In Stock Only</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="col-span-1 min-h-[44px] px-3 py-2 text-xs sm:text-sm bg-white border border-[#DCD5CA] text-[#171514] focus:border-[#171514] focus:outline-none cursor-pointer"
            >
              <option value="featured">Sort: Nearest / Latest</option>
              <option value="popular">Sort: Best Sellers</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onOpenWishlist}
              className="gloss-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Heart className="w-4 h-4 text-[#9E1B32] shrink-0" />
              <span className="tabular-nums">Wishlist ({wishlist.length})</span>
            </motion.button>
          </form>
        </div>

        {/* D-Zone Full Product Catalog Sync Strip */}
        <div className="mb-6 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/90 via-white to-rose-50/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#171514] flex flex-wrap items-center gap-2">
                <span>D-Zone Full Product Catalog · Auto-Updated Daily</span>
                {onlineCatalog && onlineCatalog.newLaunchesCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-[#9E1B32] text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3" />
                    {onlineCatalog.newLaunchesCount} New Launches
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[#5C564E] mt-0.5">
                {discoverStatus ? (
                  <span className="text-indigo-700 font-medium">{discoverStatus}</span>
                ) : onlineCatalog ? (
                  <>
                    {onlineCatalog.totalProducts} real models with official Indian MRPs · Last
                    updated{' '}
                    {new Date(onlineCatalog.lastRefreshedAt).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                    . Items show Out of Stock until a local seller lists them.
                  </>
                ) : onlineCatalogError ? (
                  <span className="text-[#9E1B32]">{onlineCatalogError}</span>
                ) : (
                  'Loading full product catalog and official Indian MRPs...'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(activeCategory !== 'All' || searchQuery.trim().length >= 2) && (
              <button
                type="button"
                onClick={() => void handleAutoDiscoverModels()}
                disabled={autoDiscovering}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-indigo-300 hover:border-[#9E1B32] hover:text-[#9E1B32] disabled:opacity-60 text-[#171514] text-xs font-semibold transition-colors cursor-pointer"
              >
                {autoDiscovering ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#9E1B32]" />
                )}
                <span>
                  {autoDiscovering ? 'Auto-Adding Models...' : 'Auto-Add More Models'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefreshOnlineCatalog()}
              disabled={refreshingOnlineCatalog}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#171514] hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingOnlineCatalog ? 'animate-spin' : ''}`}
              />
              <span>{refreshingOnlineCatalog ? 'Syncing Catalog...' : 'Refresh Catalog'}</span>
            </button>
          </div>
        </div>

        {pythonProductResult && (
          <div className="mb-6 p-3.5 bg-white border border-[#E7E3DC] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-[#171514]">
              <span className="font-semibold text-[#9E1B32]">Python Smart Match:</span>{' '}
              {pythonProductResult.summary}
              {pythonProductResult.nearbyVendorMatches.length > 0 && (
                <span className="text-[#5C564E]">
                  {' '}
                  · {pythonProductResult.nearbyVendorMatches.length} nearby online{' '}
                  {pythonProductResult.nearbyVendorMatches.length === 1 ? 'store' : 'stores'}{' '}
                  prioritized
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPythonProductResult(null);
                setSearchQuery('');
              }}
              className="inline-flex items-center gap-1 text-[#6E675F] hover:text-[#171514] font-medium"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        )}

        {/* Medicines Prescription & Kirana Item List Assisted Ordering Strip */}
        {(activeCategory === 'All' ||
          activeCategory === 'Health & Wellness' ||
          activeCategory === 'Groceries & Essentials') && (
          <div className="mb-6 sm:mb-8 bg-white border border-[#E7E3DC] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 shrink-0 bg-[#FAF6F0] border border-[#E7E3DC] flex items-center justify-center text-[#9E1B32]">
                <Paperclip className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9E1B32] flex items-center gap-1.5">
                  <PhoneCall className="w-3 h-3 shrink-0" />
                  <span>
                    {activeCategory === 'Health & Wellness'
                      ? 'Pharmacy & Medicines Desk'
                      : activeCategory === 'Groceries & Essentials'
                        ? 'Kirana & Groceries Desk'
                        : 'Assisted Order Desk · Medicines & Kirana'}
                  </span>
                </p>
                <h3 className="font-editorial text-lg sm:text-xl font-semibold text-[#171514] mt-0.5">
                  {activeCategory === 'Health & Wellness'
                    ? 'Have a doctor prescription or medicine list?'
                    : activeCategory === 'Groceries & Essentials'
                      ? 'Have a handwritten or PDF kirana grocery list?'
                      : 'Order Medicines or Kirana by uploading your list'}
                </h3>
                <p className="text-xs text-[#6A625A] mt-0.5 leading-relaxed">
                  Attach a photo, PDF, or text list. It routes directly to the specialist desk — our
                  support executive calls to confirm items &amp; pricing, then places your order for
                  delivery.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              {(activeCategory === 'All' || activeCategory === 'Health & Wellness') && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onOpenAttachmentOrder('medicines')}
                  className="gloss-btn flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <HeartPulse className="w-4 h-4 shrink-0" />
                  <span>Upload Medicine Prescription</span>
                </motion.button>
              )}
              {(activeCategory === 'All' || activeCategory === 'Groceries & Essentials') && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onOpenAttachmentOrder('kirana')}
                  className={`gloss-btn flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    activeCategory === 'Groceries & Essentials'
                      ? 'bg-[#171514] hover:bg-[#9E1B32] text-white'
                      : 'bg-white border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white'
                  }`}
                >
                  <ShoppingBasket className="w-4 h-4 shrink-0" />
                  <span>Upload Kirana Item List</span>
                </motion.button>
              )}
            </div>
          </div>
        )}

        {/* Product Grid */}
        {loadingProducts ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="bg-white border border-[#EAE5DD] animate-pulse">
                <div className="aspect-[3/4] bg-[#EFECE6]" />
                <div className="p-5 space-y-2.5">
                  <div className="h-3 w-28 bg-[#EFECE6]" />
                  <div className="h-5 w-3/4 bg-[#EFECE6]" />
                  <div className="h-4 w-24 bg-[#EFECE6]" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <motion.div
            key={`empty-${activeCategory}-${searchQuery}-${stockFilter}`}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="py-14 sm:py-16 text-center bg-white border border-[#E7E3DC] rounded-2xl px-6"
          >
            {activeDepartmentMeta && (
              <div className="flex justify-center mb-4">
                <span
                  className={`bubble-icon-orb w-14 h-14 flex items-center justify-center bg-gradient-to-br ${activeDepartmentMeta.orbGradient} text-white`}
                >
                  <ActiveDepartmentIcon className="w-6 h-6 stroke-[1.85] relative z-10" />
                </span>
              </div>
            )}
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mb-2">
              No matching items found
            </h3>
            <p className="text-sm text-[#6A625A] max-w-md mx-auto mb-6 leading-relaxed">
              {stockFilter === 'in_stock'
                ? 'No local seller has added stock in this selection yet. Switch to All Items to see the full department catalog.'
                : 'Try adjusting your search keywords or browse all 12 D-Zone departments.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {searchQuery.trim().length >= 2 && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={autoDiscovering}
                  onClick={() => void handleAutoDiscoverModels(searchQuery, activeCategory)}
                  className="gloss-btn px-6 min-h-[44px] rounded-full text-sm font-semibold bg-[#9E1B32] text-white hover:bg-[#7D1427] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                >
                  {autoDiscovering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {autoDiscovering
                      ? 'Auto-Adding from Backend...'
                      : `Auto-Add "${searchQuery.trim()}" Models`}
                  </span>
                </motion.button>
              )}
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  setSearchQuery('');
                  setPythonProductResult(null);
                  setStockFilter('all');
                  onCategoryChange('All');
                }}
                className="gloss-btn px-6 min-h-[44px] rounded-full text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] cursor-pointer"
              >
                Show All Departments ({catalogProducts.length})
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <>
          <motion.div
            layout
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7"
          >
            <AnimatePresence mode="popLayout">
              {visibleProducts.map((product, index) => {
                const isCatalogOnly = isOnlineCatalogOnlyProduct(product);
                const catalogMeta = product.catalogMeta;
                const normalizedCat = normalizeCategory(product.category);
                const catMeta = getCategoryMeta(normalizedCat);
                const CatIcon = CATEGORY_ICONS[normalizedCat] || ShoppingBag;
                const discount = isCatalogOnly ? 0 : getDiscountPercent(product.price, product.mrp);
                const wishlisted = wishlistIds.has(product.productId);
                const outOfStock = isCatalogOnly || product.stock <= 0;
                const images = getProductImages(product);
                const activeIdx =
                  images.length > 0 ? (cardImageIndex[product.productId] ?? 0) % images.length : 0;
                const activeSrc = images[activeIdx] || product.imageUrl;
                const sizeStock = getProductSizeStock(product);
                const defaultSize = getFirstInStockSize(product);
                const defaultSizeQty = isCatalogOnly ? 0 : sizeStock[defaultSize] ?? 0;
                const singleVariant = isSingleVariantProduct(product);

                const stepCardImage = (delta: number) => {
                  if (images.length <= 1) return;
                  setCardImageIndex((prev) => ({
                    ...prev,
                    [product.productId]:
                      ((prev[product.productId] ?? 0) + delta + images.length) % images.length,
                  }));
                };

                return (
                  <motion.div
                    key={product.productId}
                    layout="position"
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    viewport={{ once: true, margin: '-30px' }}
                    transition={{
                      duration: 0.34,
                      delay: Math.min(index * 0.03, 0.18),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    <GlossySurface
                      lift={!isCatalogOnly}
                      className={`group bg-white border flex flex-col h-full rounded-2xl ${
                        outOfStock
                          ? 'border-[#ECE7DF]'
                          : 'border-[#E7E3DC] hover:border-[#D5CEC3]'
                      }`}
                    >
                      <div className="relative aspect-[4/3] sm:aspect-[3/4] bg-white overflow-hidden border-b border-[#F2EFE9]">
                        {isCatalogOnly ? (
                          product.imageUrl ? (
                            <div className="w-full h-full relative bg-white flex items-center justify-center p-4 pb-16">
                              <SmartImage
                                src={product.imageUrl}
                                fallbackSrc={catalogMeta?.fallbackImageUrl}
                                alt={product.title}
                                fallbackLabel={product.title}
                                className="w-full h-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.05]"
                              />
                              {catalogMeta?.isNewLaunch ? (
                                <span className="absolute top-3 left-3 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#9E1B32] to-rose-600 text-white text-[10px] font-semibold uppercase tracking-[0.12em] shadow-sm">
                                  <Sparkles className="w-3 h-3" />
                                  New Launch
                                </span>
                              ) : (
                                <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-md bg-white/95 border border-[#E6DFD5] text-[#171514] text-[10px] font-bold uppercase tracking-[0.1em] shadow-xs">
                                  {product.brand}
                                </span>
                              )}
                              <span className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-md bg-[#171514]/88 text-white text-[10px] font-semibold uppercase tracking-[0.12em] shadow-xs">
                                Out of Stock
                              </span>
                            </div>
                          ) : (
                            <div
                              className="w-full h-full flex flex-col items-center justify-center p-6 text-center relative"
                              style={{
                                background: `linear-gradient(145deg, #FAF8F4 0%, ${catMeta.bubbleTint} 100%)`,
                              }}
                            >
                              {catalogMeta?.isNewLaunch && (
                                <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#9E1B32] to-rose-600 text-white text-[10px] font-semibold uppercase tracking-[0.12em] shadow-sm">
                                  <Sparkles className="w-3 h-3" />
                                  New Online Launch
                                </span>
                              )}
                              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#171514]/85 text-white text-[10px] font-semibold uppercase tracking-[0.12em]">
                                Out of Stock
                              </span>
                              <div
                                className={`w-16 h-16 rounded-2xl flex items-center justify-center bg-gradient-to-br ${catMeta.orbGradient} text-white shadow-sm mb-3.5`}
                              >
                                <CatIcon className="w-8 h-8 stroke-[1.75]" />
                              </div>
                              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9E1B32]">
                                {product.brand}
                              </p>
                              <p className="mt-1 font-serif text-base sm:text-lg font-semibold text-[#171514] line-clamp-2 max-w-[240px]">
                                {product.title}
                              </p>
                              <p className="mt-2 font-mono text-sm font-bold text-[#171514] bg-white/90 border border-[#E5DED4] px-3 py-1 rounded-lg tabular-nums">
                                Official MRP {formatINR(product.mrp)}
                              </p>
                            </div>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="block w-full h-full text-left cursor-pointer bg-[#F4F0EA]"
                          >
                            <SmartImage
                              src={activeSrc}
                              alt={product.title}
                              fallbackLabel={product.title}
                              className={`w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04] ${
                                outOfStock ? 'grayscale opacity-75' : ''
                              }`}
                            />
                          </button>
                        )}

                        {!isCatalogOnly && images.length > 1 && (
                          <>
                            <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-[#171514]/78 backdrop-blur-md text-white text-[11px] font-mono tabular-nums pointer-events-none">
                              {activeIdx + 1} / {images.length}
                            </span>

                            <button
                              type="button"
                              aria-label="Previous product photo"
                              onClick={(e) => {
                                e.stopPropagation();
                                stepCardImage(-1);
                              }}
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center bg-white/88 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-all opacity-90 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              aria-label="Next product photo"
                              onClick={(e) => {
                                e.stopPropagation();
                                stepCardImage(1);
                              }}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center bg-white/88 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-all opacity-90 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </>
                        )}

                        {!isCatalogOnly && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.88 }}
                            aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                            onClick={() => void onToggleWishlist(product)}
                            className={`absolute top-3 right-3 z-10 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
                              wishlisted
                                ? 'bg-[#9E1B32] text-white'
                                : 'bg-white/88 text-[#171514] hover:bg-[#171514] hover:text-white'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                          </motion.button>
                        )}

                        <div
                          className={`absolute inset-x-3 bottom-3 z-10 transition-all duration-200 ${
                            isCatalogOnly
                              ? 'opacity-100'
                              : 'opacity-100 md:opacity-0 md:translate-y-1.5 md:group-hover:opacity-100 md:group-hover:translate-y-0'
                          }`}
                        >
                          <motion.button
                            type="button"
                            whileTap={outOfStock ? undefined : { scale: 0.97 }}
                            disabled={
                              outOfStock || defaultSizeQty <= 0 || addingId === product.productId
                            }
                            onClick={async () => {
                              if (isCatalogOnly) return;
                              setAddingId(product.productId);
                              try {
                                await onQuickAdd(product, defaultSize);
                              } finally {
                                setAddingId(null);
                              }
                            }}
                            className={`w-full min-h-[42px] rounded-xl py-2.5 px-4 text-xs font-medium inline-flex items-center justify-center gap-2 backdrop-blur-md ${
                              outOfStock || defaultSizeQty <= 0
                                ? 'bg-[#F3EFE8]/95 border border-[#E3DCD0] text-[#6E675F] cursor-not-allowed'
                                : 'gloss-btn bg-[#171514]/92 hover:bg-[#9E1B32] text-white cursor-pointer'
                            }`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {outOfStock || defaultSizeQty <= 0
                                ? 'Out of Stock · Awaiting Local Seller'
                                : addingId === product.productId
                                  ? 'Adding...'
                                  : singleVariant && defaultSize === 'Standard'
                                    ? `Quick Add (${defaultSizeQty} left)`
                                    : `Quick Add · ${defaultSize} (${defaultSizeQty} left)`}
                            </span>
                          </motion.button>
                        </div>
                      </div>

                      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[#6A625A] mb-1.5">
                            <span className="uppercase tracking-[0.06em] font-medium truncate">
                              {product.brand} · {product.subCategory}
                            </span>
                            {outOfStock ? (
                              <span className="text-[#9E1B32] font-semibold shrink-0">
                                Out of Stock
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold font-mono tabular-nums shrink-0">
                                {product.stock} in stock
                              </span>
                            )}
                          </div>

                          {isCatalogOnly ? (
                            <h3 className="text-base font-semibold text-[#171514] line-clamp-2">
                              {product.title}
                            </h3>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectProduct(product)}
                              className="text-left text-base font-semibold text-[#171514] hover:text-[#9E1B32] transition-colors line-clamp-1 cursor-pointer"
                            >
                              {product.title}
                            </button>
                          )}

                          <p className="text-xs text-[#6A625A] mt-1.5 leading-relaxed line-clamp-3">
                            {isCatalogOnly ? (
                              product.description
                            ) : (
                              <>
                                {normalizedCat} · {product.fabric} · By {product.storeName}
                                {sellerScores[product.sellerId] &&
                                  sellerScores[product.sellerId].totalReviews > 0 && (
                                    <span className="text-[#171514] font-mono tabular-nums">
                                      {' '}
                                      · ★ {sellerScores[product.sellerId].averageRating} (Score{' '}
                                      {sellerScores[product.sellerId].sellerScore}/100)
                                    </span>
                                  )}
                              </>
                            )}
                          </p>

                          {/* Clean Category Tag for Catalog Items (no external sources shown) */}
                          {isCatalogOnly && (
                            <p className="mt-2.5 text-[11px] font-medium text-[#7D756C]">
                              {normalizedCat}
                            </p>
                          )}

                          {/* Per-Variant / Size Live Availability Breakdown */}
                          {!isCatalogOnly && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-[#57524C]">
                              {singleVariant ? (
                                <span className={outOfStock ? 'text-[#A39A8E]' : ''}>
                                  {defaultSize === 'Free Size'
                                    ? outOfStock
                                      ? 'Free Size · Out of stock'
                                      : `Free Size · ${defaultSizeQty} available`
                                    : outOfStock
                                      ? 'Out of stock'
                                      : `In Stock · ${defaultSizeQty} available`}
                                </span>
                              ) : (
                                product.sizes.map((sz, szIdx) => {
                                  const qty = sizeStock[sz] ?? 0;
                                  return (
                                    <span
                                      key={`${product.productId}-${sz}`}
                                      className={qty <= 0 ? 'text-[#A39A8E] line-through' : ''}
                                    >
                                      {sz} ({qty})
                                      {szIdx < product.sizes.length - 1 ? (
                                        <span className="ml-2 text-[#D5CEC3] no-underline">·</span>
                                      ) : null}
                                    </span>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3.5 mt-3.5 border-t border-[#F2EFE9]">
                          {isCatalogOnly ? (
                            <>
                              <div>
                                <p className="text-[10px] uppercase tracking-[0.1em] text-[#787168] font-semibold">
                                  Official India MRP
                                </p>
                                <p className="text-[15px] font-semibold text-[#171514] font-mono tabular-nums">
                                  {formatINR(product.mrp)}
                                </p>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-baseline gap-2">
                                <span className="text-[15px] font-semibold text-[#171514] font-mono tabular-nums">
                                  {formatINR(product.price)}
                                </span>
                                {product.mrp > product.price && (
                                  <span className="text-xs text-[#8A8178] line-through font-mono tabular-nums">
                                    {formatINR(product.mrp)}
                                  </span>
                                )}
                              </div>
                              {discount > 0 && (
                                <span className="text-xs font-semibold text-[#9E1B32] tabular-nums">
                                  {discount}% off
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </GlossySurface>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>

          {/* Pagination & Backend Auto-Add Footer */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white border border-[#E7E3DC] rounded-2xl px-5 py-4">
            <p className="text-xs text-[#57524C] font-mono tabular-nums">
              Showing <strong className="text-[#171514]">{visibleProducts.length}</strong> of{' '}
              <strong className="text-[#171514]">{filteredProducts.length}</strong> real products
              {activeCategory !== 'All' ? ` in ${activeCategory}` : ' across all 12 departments'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {filteredProducts.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 36)}
                  className="min-h-[42px] px-5 rounded-xl bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Load More Products ({filteredProducts.length - visibleCount} remaining)
                </button>
              )}
              {(activeCategory !== 'All' || searchQuery.trim().length >= 2) && (
                <button
                  type="button"
                  disabled={autoDiscovering}
                  onClick={() => void handleAutoDiscoverModels()}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#FAF9F7] border border-[#DCD5CA] hover:border-[#9E1B32] hover:text-[#9E1B32] text-[#171514] text-xs font-semibold disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {autoDiscovering ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#9E1B32]" />
                  )}
                  <span>
                    {autoDiscovering
                      ? 'Auto-Adding More Models...'
                      : 'Auto-Add More Models from Backend'}
                  </span>
                </button>
              )}
            </div>
          </div>
          </>
        )}
      </section>

      {/* Section 4: D-Zone Commerce Promise */}
      <section className="border-t border-[#E7E3DC] bg-white">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10">
          {[
            {
              num: '01. Unified Superstore',
              title: '12 flagship departments in one place',
              copy: 'Shop kirana staples, mobiles, electronics, appliances, fashion, furniture, beauty, toys, and pharmacy essentials from verified sellers.',
            },
            {
              num: '02. Multi-Device Sync',
              title: 'Seamless on web, tablet & mobile',
              copy: 'Your shopping bag, wishlist, delivery addresses, and live order statuses stay synchronized in real time via Firebase.',
            },
            {
              num: '03. Instant & Express Delivery',
              title: 'Flexible UPI, card & COD checkout',
              copy: 'Follow every order from confirmation and quality check to courier dispatch directly from your Orders page.',
            },
          ].map((block, idx) => (
            <motion.div
              key={block.num}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.34, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-xs font-medium text-[#9E1B32] mb-2">{block.num}</p>
              <h3 className="font-editorial text-2xl font-semibold text-[#171514] mb-2">
                {block.title}
              </h3>
              <p className="text-sm text-[#57524C] leading-relaxed">{block.copy}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Section 5: Customer Suggestions & Feedback (Feeds D-Zone Auto-Learning) */}
      <section className="border-t border-[#E7E3DC] bg-[#FAF9F7]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="bg-white border border-[#E7E3DC] p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-[#9E1B32]">Improve D-Zone</p>
              <h3 className="font-editorial text-2xl font-semibold text-[#171514] mt-1">
                Share a Product Suggestion or Feedback
              </h3>
              <p className="text-xs sm:text-sm text-[#57524C] mt-1.5 leading-relaxed">
                Looking for a brand, category, or faster delivery slot? Tell us what you want to
                see next on D-Zone.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSubmitCustomerSignal(e)}
              className="lg:col-span-7 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex border border-[#DCD5CA] bg-[#FAF9F7] p-0.5">
                  <button
                    type="button"
                    onClick={() => setFeedbackKind('suggestion')}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      feedbackKind === 'suggestion'
                        ? 'bg-[#171514] text-white'
                        : 'text-[#4A453F] hover:text-[#171514]'
                    }`}
                  >
                    Suggestion
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedbackKind('feedback')}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      feedbackKind === 'feedback'
                        ? 'bg-[#171514] text-white'
                        : 'text-[#4A453F] hover:text-[#171514]'
                    }`}
                  >
                    Experience Feedback
                  </button>
                </div>

                {feedbackKind === 'feedback' && (
                  <div className="flex items-center gap-1 text-xs text-[#4A453F]">
                    <span>Rating:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setFeedbackRating(n)}
                        className={`w-7 h-7 border text-xs font-mono tabular-nums cursor-pointer ${
                          feedbackRating === n
                            ? 'bg-[#9E1B32] text-white border-[#9E1B32]'
                            : 'bg-white text-[#4A453F] border-[#DCD5CA]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={400}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder={
                    feedbackKind === 'suggestion'
                      ? 'Suggest a product, brand, or service you want on D-Zone...'
                      : 'Share feedback about shopping, pricing, or delivery...'
                  }
                  className="flex-1 min-h-[42px] px-3.5 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                />
                <button
                  type="submit"
                  disabled={submittingFeedback || feedbackText.trim().length < 3}
                  className="gloss-btn min-h-[42px] px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {submittingFeedback ? 'Sending...' : 'Submit'}
                </button>
              </div>

              {feedbackSent && (
                <p className="text-xs text-emerald-700 font-medium">
                  Thank you! Your input has been recorded to improve D-Zone recommendations.
                </p>
              )}
            </form>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E7E3DC] bg-[#FAF9F7]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6A625A]">
          <span className="font-editorial text-lg font-semibold tracking-[0.1em] text-[#171514]">
            D-ZONE
          </span>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <span>Groceries &amp; Kirana</span>
            <span>Mobiles &amp; Electronics</span>
            <span>Apparel &amp; Home</span>
            <span>UPI &amp; Cash on Delivery</span>
            <span>© {new Date().getFullYear()} D-Zone</span>
          </div>
        </div>
      </footer>
    </main>
  );
}

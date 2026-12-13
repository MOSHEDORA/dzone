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
  Heart,
  HeartPulse,
  Home,
  Laptop,
  LayoutGrid,
  Paperclip,
  PhoneCall,
  Search,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Tv,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { fetchSellerScores } from '../lib/commerceOpsClient';
import { formatINR, getDiscountPercent } from '../lib/format';
import { logUserTrainingSignal } from '../lib/pyModelClient';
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
import { GlossySurface } from './GlossySurface';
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
  isSelected: boolean;
  liveCount: number;
  index: number;
  onSelect: () => void;
}

function BubblyCategoryTile({
  tile,
  icon: Icon,
  isSelected,
  liveCount,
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
        y: -6,
        scale: 1.035,
        transition: { type: 'spring', stiffness: 420, damping: 16 },
      }}
      whileTap={{
        scale: 0.93,
        y: -1,
        transition: { type: 'spring', stiffness: 520, damping: 20 },
      }}
      transition={{
        duration: 0.34,
        delay: Math.min(index * 0.025, 0.25),
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`bubble-tile group w-full text-left p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-h-[146px] sm:min-h-[154px] border cursor-pointer ${
        isSelected
          ? 'bubble-tile-dark bg-[#171514] border-[#171514] text-white ring-2 ring-[#9E1B32]/40 ring-offset-2 ring-offset-[#FAF9F7]'
          : 'bg-white/95 border-[#E7E3DC] hover:border-[#CFC7BC] text-[#171514]'
      }`}
    >
      {/* Floating Translucent Liquid-Glass Bubbles */}
      <span
        aria-hidden="true"
        className="bubble-orb-a absolute -top-6 -right-6 w-20 h-20 rounded-full pointer-events-none transition-transform duration-500 ease-out group-hover:scale-125"
        style={{
          background: isSelected
            ? 'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.22), rgba(158,27,50,0.28) 65%, transparent 100%)'
            : `radial-gradient(circle at 35% 35%, rgba(255,255,255,0.85), ${tile.bubbleTint} 65%, transparent 100%)`,
        }}
      />
      <span
        aria-hidden="true"
        className="bubble-orb-b absolute -bottom-7 -left-5 w-16 h-16 rounded-full pointer-events-none transition-transform duration-500 ease-out group-hover:scale-125"
        style={{
          background: isSelected
            ? 'radial-gradient(circle at 40% 40%, rgba(232,213,176,0.2), transparent 72%)'
            : `radial-gradient(circle at 40% 40%, ${tile.bubbleTint}, transparent 72%)`,
        }}
      />
      <span
        aria-hidden="true"
        className="absolute top-12 right-5 w-3.5 h-3.5 rounded-full pointer-events-none transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:scale-125"
        style={{
          background: isSelected ? 'rgba(255,255,255,0.18)' : tile.bubbleTint,
        }}
      />

      {/* Top Row: Glossy 3D Icon Bubble + Live Inventory Count */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <motion.span
          className={`bubble-icon-orb w-11 h-11 flex items-center justify-center bg-gradient-to-br ${tile.orbGradient} text-white transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-hover:-rotate-6`}
        >
          <Icon className="w-5 h-5 stroke-[1.85] relative z-10" />
        </motion.span>

        <span
          className={`text-[11px] font-mono tabular-nums font-medium ${
            isSelected ? 'text-[#E8D5B0]' : 'text-[#787067]'
          }`}
        >
          {liveCount} {liveCount === 1 ? 'item' : 'items'}
        </span>
      </div>

      {/* Bottom Copy */}
      <div className="relative z-10">
        <p
          className={`text-[13px] sm:text-sm font-semibold leading-snug ${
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
          className="text-[10px] font-semibold uppercase tracking-[0.07em] mt-2"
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
    void fetchSellerScores()
      .then((scores) => setSellerScores(scores))
      .catch(() => {});
  }, []);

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

  // Real-time live count per D-Zone department (all 12 departments)
  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<ProductCategory, number>> = {};
    for (const tile of CATEGORY_TILES) {
      counts[tile.id] = 0;
    }
    for (const p of products) {
      const normalized = normalizeCategory(p.category);
      counts[normalized] = (counts[normalized] || 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const normalized = normalizeCategory(p.category);
      if (activeCategory !== 'All' && normalized !== activeCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        normalized.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q) ||
        p.fabric.toLowerCase().includes(q) ||
        p.storeName.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'price-asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price-desc') return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === 'popular') return [...list].sort((a, b) => b.soldCount - a.soldCount);
    return list;
  }, [products, activeCategory, searchQuery, sortBy]);

  // Strictly scope spotlight to active department so Electronics/Kirana NEVER shows Clothing
  const spotlightProduct =
    activeCategory === 'All'
      ? products.length > 0
        ? products[0]
        : null
      : filteredProducts.length > 0
        ? filteredProducts[0]
        : null;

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

      {/* Section 2: All 12 Flipkart + Amazon + Instamart Bubbly Glossy Department Tiles */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-11 pb-4">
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
            <span>All Departments ({products.length})</span>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
          {CATEGORY_TILES.map((tile, idx) => (
            <BubblyCategoryTile
              key={tile.id}
              tile={tile}
              icon={CATEGORY_ICONS[tile.id]}
              isSelected={activeCategory === tile.id}
              liveCount={categoryCounts[tile.id] || 0}
              index={idx}
              onSelect={() => handleSelectTile(tile.id)}
            />
          ))}
        </div>
      </section>

      {/* Section 3: Storefront Utility Bar & Live Strictly-Filtered Catalog */}
      <section
        id="dzone-catalog"
        className="scroll-mt-20 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-11 lg:py-14"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-6 sm:mb-8 pb-5 sm:pb-6 border-b border-[#E7E3DC]">
          <div className="flex items-start gap-3.5">
            {activeDepartmentMeta && (
              <span
                className={`bubble-icon-orb w-12 h-12 shrink-0 flex items-center justify-center bg-gradient-to-br ${activeDepartmentMeta.orbGradient} text-white`}
              >
                <ActiveDepartmentIcon className="w-5 h-5 stroke-[1.85] relative z-10" />
              </span>
            )}
            <div>
              <p className="text-xs font-medium text-[#6A625A] mb-1">
                {activeDepartmentMeta
                  ? `${activeDepartmentMeta.deliveryNote} · ${filteredProducts.length} ${
                      filteredProducts.length === 1 ? 'Product' : 'Products'
                    }`
                  : `D-Zone Live Marketplace · ${filteredProducts.length} ${
                      filteredProducts.length === 1 ? 'Product' : 'Products'
                    }`}
              </p>
              <h2 className="text-2xl sm:text-4xl font-semibold text-[#171514]">
                {activeDepartmentMeta ? activeDepartmentMeta.shortTitle : 'All Live Listings'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="relative col-span-2 sm:flex-initial sm:w-64 lg:w-72">
              <Search className="w-4 h-4 text-[#8A8178] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeDepartmentMeta
                    ? `Search in ${activeDepartmentMeta.shortTitle}...`
                    : 'Search kirana, mobiles, clothes, TVs...'
                }
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="col-span-2 sm:col-span-1 min-h-[44px] px-3.5 py-2 text-sm bg-white border border-[#DCD5CA] text-[#171514] focus:border-[#171514] focus:outline-none cursor-pointer"
            >
              <option value="featured">Sort: Latest</option>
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

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onOpenAccount}
              className="gloss-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserIcon className="w-4 h-4 text-[#4A453F] shrink-0" />
              <span className="max-w-[110px] truncate">
                {isSignedIn ? userProfile?.displayName || 'My Account' : 'Sign In'}
              </span>
            </motion.button>
          </div>
        </div>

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
        ) : products.length === 0 ? (
          <GlossySurface className="py-16 sm:py-20 text-center bg-white border border-[#E7E3DC] px-5 sm:px-6 rounded-2xl">
            <ShoppingBag className="w-10 h-10 text-[#9E1B32] mx-auto mb-4 stroke-[1.4]" />
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mb-2">
              New D-Zone inventory arriving soon
            </h3>
            <p className="text-sm text-[#57524C] max-w-md mx-auto leading-relaxed">
              Only authentic products uploaded by verified D-Zone sellers appear here across all 12
              departments.
            </p>
          </GlossySurface>
        ) : filteredProducts.length === 0 ? (
          <motion.div
            key={`empty-${activeCategory}-${searchQuery}`}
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
              No live listings in{' '}
              {activeDepartmentMeta ? activeDepartmentMeta.shortTitle : 'your search'} yet
            </h3>
            <p className="text-sm text-[#6A625A] max-w-md mx-auto mb-6 leading-relaxed">
              {activeDepartmentMeta
                ? `Verified D-Zone sellers have not uploaded any ${activeDepartmentMeta.shortTitle} items yet. Once a seller publishes to this department, products appear here in real time.`
                : 'Try adjusting your search keywords or browse all 12 D-Zone departments.'}
            </p>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setSearchQuery('');
                onCategoryChange('All');
              }}
              className="gloss-btn px-6 min-h-[44px] rounded-full text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] cursor-pointer"
            >
              Show All Departments ({products.length})
            </motion.button>
          </motion.div>
        ) : (
          <motion.div
            layout
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7"
          >
            <AnimatePresence mode="popLayout">
              {filteredProducts.map((product, index) => {
                const discount = getDiscountPercent(product.price, product.mrp);
                const wishlisted = wishlistIds.has(product.productId);
                const outOfStock = product.stock <= 0;
                const images = getProductImages(product);
                const activeIdx =
                  images.length > 0 ? (cardImageIndex[product.productId] ?? 0) % images.length : 0;
                const activeSrc = images[activeIdx] || product.imageUrl;
                const sizeStock = getProductSizeStock(product);
                const defaultSize = getFirstInStockSize(product);
                const defaultSizeQty = sizeStock[defaultSize] ?? 0;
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
                      delay: Math.min(index * 0.04, 0.2),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    <GlossySurface
                      lift
                      className="group bg-white border border-[#E7E3DC] hover:border-[#D5CEC3] flex flex-col h-full rounded-2xl"
                    >
                      <div className="relative aspect-[3/4] bg-[#F4F0EA] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="block w-full h-full text-left cursor-pointer"
                        >
                          <SmartImage
                            src={activeSrc}
                            alt={product.title}
                            fallbackLabel={product.title}
                            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                          />
                        </button>

                        {images.length > 1 && (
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

                        <div className="absolute inset-x-3 bottom-3 z-10 opacity-100 md:opacity-0 md:translate-y-1.5 md:group-hover:opacity-100 md:group-hover:translate-y-0 transition-all duration-200">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            disabled={
                              outOfStock || defaultSizeQty <= 0 || addingId === product.productId
                            }
                            onClick={async () => {
                              setAddingId(product.productId);
                              try {
                                await onQuickAdd(product, defaultSize);
                              } finally {
                                setAddingId(null);
                              }
                            }}
                            className="gloss-btn w-full min-h-[44px] rounded-xl py-2.5 px-4 bg-[#171514]/92 hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-2 backdrop-blur-md disabled:opacity-60 cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {outOfStock || defaultSizeQty <= 0
                                ? 'Out of Stock'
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
                              <span className="text-[#9E1B32] font-medium shrink-0">Sold Out</span>
                            ) : (
                              <span className="text-[#57524C] font-mono tabular-nums shrink-0">
                                {product.stock} left
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="text-left text-base font-semibold text-[#171514] hover:text-[#9E1B32] transition-colors line-clamp-1 cursor-pointer"
                          >
                            {product.title}
                          </button>

                          <p className="text-xs text-[#787067] mt-1 truncate">
                            {normalizeCategory(product.category)} · {product.fabric} · By{' '}
                            {product.storeName}
                            {sellerScores[product.sellerId] &&
                              sellerScores[product.sellerId].totalReviews > 0 && (
                                <span className="text-[#171514] font-mono tabular-nums">
                                  {' '}
                                  · ★ {sellerScores[product.sellerId].averageRating} (Score{' '}
                                  {sellerScores[product.sellerId].sellerScore}/100)
                                </span>
                              )}
                          </p>

                          {/* Per-Variant / Size Live Availability Breakdown */}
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
                        </div>

                        <div className="flex items-baseline justify-between gap-2 pt-3.5 mt-3.5 border-t border-[#F2EFE9]">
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
                        </div>
                      </div>
                    </GlossySurface>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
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

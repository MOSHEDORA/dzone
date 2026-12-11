import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Heart,
  Search,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { formatINR, getDiscountPercent } from '../lib/format';
import {
  getFirstInStockSize,
  getProductImages,
  getProductSizeStock,
  VALID_CATEGORIES,
  type GarmentSize,
  type Product,
  type ProductCategory,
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
}

type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'popular';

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
}: BuyerStorefrontProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [cardImageIndex, setCardImageIndex] = useState<Record<string, number>>({});
  const heroRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroSheenX = useTransform(heroScroll, [0, 1], ['0%', '16%']);
  const heroSheenY = useTransform(heroScroll, [0, 1], ['0%', '22%']);

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.productId)), [wishlist]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (activeCategory !== 'All' && p.category !== activeCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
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

  const latestUploadedProduct = products.length > 0 ? products[0] : null;

  const scrollToCatalog = () => {
    const el = document.getElementById('divine-collection');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <main>
      {/* Section 1: Architectural Glossy Hero (Dynamically spotlights real uploaded piece when available) */}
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

        <div className="relative z-10 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20">
          <div
            className={`grid grid-cols-1 gap-8 lg:gap-10 items-center ${
              latestUploadedProduct ? 'lg:grid-cols-[1.2fr_0.8fr]' : 'max-w-3xl'
            }`}
          >
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-[11px] sm:text-xs font-medium tracking-[0.18em] uppercase text-[#E8D5B0] mb-3">
                Divine Fashions Marketplace
              </p>
              <h1 className="text-3xl sm:text-5xl lg:text-[60px] font-semibold text-white leading-[1.06] tracking-[-0.01em] [text-wrap:balance] mb-4 sm:mb-5">
                Contemporary ethnic &amp; tailored fashion, live from verified boutiques.
              </h1>
              <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-xl mb-7 sm:mb-8">
                Every garment on Divine Fashions is uploaded directly by registered sellers with
                real inventory, live order tracking, and instant Firebase sync across phone,
                tablet, and web.
              </p>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={scrollToCatalog}
                  className="gloss-btn inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 min-h-[46px] bg-[#9E1B32] hover:bg-[#B8203B] text-white text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  <span>Browse Live Catalog</span>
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

            {/* Live Latest Uploaded Garment Spotlight — only renders for real seller uploads */}
            {latestUploadedProduct && (
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              >
                <GlossySurface dark lift className="bg-[#1E1A18] border border-white/12">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(latestUploadedProduct)}
                    className="group w-full text-left p-3.5 sm:p-4 cursor-pointer"
                  >
                    <div className="aspect-[4/3] bg-[#26211F] overflow-hidden mb-3.5 sm:mb-4">
                      <SmartImage
                        src={latestUploadedProduct.imageUrl}
                        alt={latestUploadedProduct.title}
                        fallbackLabel={latestUploadedProduct.title}
                        className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#E8D5B0] mb-1 truncate">
                          Latest Arrival · {latestUploadedProduct.storeName}
                        </p>
                        <p className="font-editorial text-xl sm:text-2xl font-semibold text-white truncate">
                          {latestUploadedProduct.title}
                        </p>
                      </div>
                      <span className="font-mono text-sm sm:text-base font-semibold text-white tabular-nums shrink-0">
                        {formatINR(latestUploadedProduct.price)}
                      </span>
                    </div>
                  </button>
                </GlossySurface>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Storefront Utility Bar & Live Collection */}
      <section
        id="divine-collection"
        className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-12 lg:py-16"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-6 sm:mb-8 pb-5 sm:pb-6 border-b border-[#E7E3DC]">
          <div>
            <p className="text-xs font-medium text-[#6A625A] mb-1">
              Live Marketplace · {filteredProducts.length}{' '}
              {filteredProducts.length === 1 ? 'Garment' : 'Garments'}
            </p>
            <h2 className="text-2xl sm:text-4xl font-semibold text-[#171514]">
              {activeCategory === 'All' ? 'Uploaded Collection' : activeCategory}
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="relative col-span-2 sm:flex-initial sm:w-60 lg:w-64">
              <Search className="w-4 h-4 text-[#8A8178] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search brand, garment, fabric..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="Sort garments"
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
                {isSignedIn ? userProfile?.displayName || 'My Account' : 'Register'}
              </span>
            </motion.button>
          </div>
        </div>

        {/* Category Segmented Filter Bar — smooth horizontal touch swipe + glossy spring active indicator */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-7 sm:mb-8 -mx-4 px-4 sm:mx-0 sm:px-0">
          {(['All', ...VALID_CATEGORIES] as const).map((cat) => {
            const isActive = activeCategory === cat;
            return (
              <motion.button
                key={cat}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onCategoryChange(cat)}
                className={`relative min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-white'
                    : 'bg-[#F2EFE9] text-[#4A453F] hover:bg-[#E7E2D9] hover:text-[#171514]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="category-gloss-active"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-[#171514]"
                  />
                )}
                <span className="relative z-10">{cat}</span>
              </motion.button>
            );
          })}
        </div>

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
          <GlossySurface className="py-16 sm:py-20 text-center bg-white border border-[#E7E3DC] px-5 sm:px-6">
            <ShoppingBag className="w-10 h-10 text-[#9E1B32] mx-auto mb-4 stroke-[1.4]" />
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mb-2">
              New boutique collections arriving soon
            </h3>
            <p className="text-sm text-[#57524C] max-w-md mx-auto leading-relaxed">
              Only authentic garments uploaded by verified boutiques appear here. Check back soon
              as new seasonal drops go live.
            </p>
          </GlossySurface>
        ) : filteredProducts.length === 0 ? (
          <div className="py-14 sm:py-16 text-center bg-white border border-[#E7E3DC] px-6">
            <h3 className="font-editorial text-2xl font-semibold text-[#171514] mb-2">
              No garments match your filter
            </h3>
            <p className="text-sm text-[#6A625A] mb-6">
              Try clearing your search query or switching to another category.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                setSearchQuery('');
                onCategoryChange('All');
              }}
              className="gloss-btn px-5 min-h-[44px] text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] cursor-pointer"
            >
              Reset Filters
            </motion.button>
          </div>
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
                      className="group bg-white border border-[#E7E3DC] hover:border-[#D5CEC3] flex flex-col h-full"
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
                            <span className="absolute top-3 left-3 z-10 px-2 py-1 bg-[#171514]/78 backdrop-blur-md text-white text-[11px] font-mono tabular-nums pointer-events-none">
                              {activeIdx + 1} / {images.length}
                            </span>

                            <button
                              type="button"
                              aria-label="Previous garment photo"
                              onClick={(e) => {
                                e.stopPropagation();
                                stepCardImage(-1);
                              }}
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 min-w-[36px] min-h-[36px] flex items-center justify-center bg-white/88 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-all opacity-90 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              aria-label="Next garment photo"
                              onClick={(e) => {
                                e.stopPropagation();
                                stepCardImage(1);
                              }}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 min-w-[36px] min-h-[36px] flex items-center justify-center bg-white/88 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-all opacity-90 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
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
                          className={`absolute top-3 right-3 z-10 min-w-[44px] min-h-[44px] flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
                            wishlisted
                              ? 'bg-[#9E1B32] text-white'
                              : 'bg-white/88 text-[#171514] hover:bg-[#171514] hover:text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                        </motion.button>

                        {/* Always reachable on touch phones/tablets; glides in smoothly on desktop hover */}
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
                            className="gloss-btn w-full min-h-[44px] py-2.5 px-4 bg-[#171514]/92 hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-2 backdrop-blur-md disabled:opacity-60 cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {outOfStock || defaultSizeQty <= 0
                                ? 'Out of Stock'
                                : addingId === product.productId
                                  ? 'Adding...'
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
                            {product.fabric} · By {product.storeName}
                          </p>

                          {/* Per-Size Live Availability Breakdown */}
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-[#57524C]">
                            {product.sizes.map((sz, szIdx) => {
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
                            })}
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

      {/* Section 3: Platform Capabilities */}
      <section className="border-t border-[#E7E3DC] bg-white">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10">
          {[
            {
              num: '01. Real Listings Only',
              title: 'Direct from verified sellers',
              copy: 'Every product, photo, and stock count is uploaded directly by registered boutiques in real time.',
            },
            {
              num: '02. Multi-Device Sync',
              title: 'Seamless on web, tablet & mobile',
              copy: 'Your shopping bag, wishlist, shipping profile, and order tracking stay synchronized in real time through Firebase Cloud Firestore.',
            },
            {
              num: '03. Live Delivery Tracking',
              title: 'Flexible UPI, card & COD checkout',
              copy: 'Follow every order from confirmation and quality check to courier AWB dispatch directly from your Orders page.',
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

      <footer className="border-t border-[#E7E3DC] bg-[#FAF9F7]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6A625A]">
          <span className="font-editorial text-lg font-semibold tracking-[0.08em] text-[#171514]">
            DIVINE FASHIONS
          </span>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <span>Verified Boutiques</span>
            <span>Live Order Tracking</span>
            <span>Cash on Delivery &amp; UPI</span>
            <span>© {new Date().getFullYear()} Divine Fashions</span>
          </div>
        </div>
      </footer>
    </main>
  );
}

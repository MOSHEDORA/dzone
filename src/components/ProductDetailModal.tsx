import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageSquare,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { fetchReviews, fetchSellerScores } from '../lib/commerceOpsClient';
import { formatINR, getDiscountPercent } from '../lib/format';
import {
  getCategoryMeta,
  getFirstInStockSize,
  getProductImages,
  getProductSizeStock,
  isSingleVariantProduct,
  normalizeCategory,
  type CustomerReview,
  type GarmentSize,
  type Product,
  type SellerScoreSummary,
} from '../types';
import { SmartImage } from './SmartImage';

interface ProductDetailModalProps {
  product: Product | null;
  isWishlisted: boolean;
  onClose: () => void;
  onAddToBag: (product: Product, size: GarmentSize) => Promise<void>;
  onBuyNow: (product: Product, size: GarmentSize) => Promise<void>;
  onToggleWishlist: (product: Product) => Promise<void>;
}

export function ProductDetailModal({
  product,
  isWishlisted,
  onClose,
  onAddToBag,
  onBuyNow,
  onToggleWishlist,
}: ProductDetailModalProps) {
  const [selectedSize, setSelectedSize] = useState<GarmentSize>('M');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [busyAction, setBusyAction] = useState<'bag' | 'buy' | null>(null);
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [sellerScore, setSellerScore] = useState<SellerScoreSummary | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);

  useEffect(() => {
    if (!product) {
      setReviews([]);
      setSellerScore(null);
      return;
    }
    setSelectedSize(getFirstInStockSize(product));
    setActiveImageIdx(0);
    let cancelled = false;
    setLoadingReviews(true);
    void Promise.all([
      fetchReviews({ productId: product.productId }).catch(() => [] as CustomerReview[]),
      fetchSellerScores().catch(() => ({} as Record<string, SellerScoreSummary>)),
    ]).then(([revList, scores]) => {
      if (cancelled) return;
      setReviews(revList);
      setSellerScore(scores[product.sellerId] || null);
      setLoadingReviews(false);
    });
    return () => {
      cancelled = true;
    };
  }, [product?.productId, product?.sellerId]);

  const productAvgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / reviews.length).toFixed(1));
  }, [reviews]);

  const discount = product ? getDiscountPercent(product.price, product.mrp) : 0;
  const outOfStock = product ? product.stock <= 0 : false;
  const images = product ? getProductImages(product) : [];
  const safeImageIdx = images.length > 0 ? activeImageIdx % images.length : 0;
  const activeImageSrc = images[safeImageIdx] || product?.imageUrl || '';
  const sizeStock = product ? getProductSizeStock(product) : null;
  const selectedSizeStock = sizeStock ? sizeStock[selectedSize] ?? 0 : 0;
  const cannotPurchase = outOfStock || selectedSizeStock <= 0;
  const catMeta = product ? getCategoryMeta(product.category) : null;
  const singleVariant = product ? isSingleVariantProduct(product) : false;

  const stepGallery = (delta: number) => {
    if (images.length <= 1) return;
    setActiveImageIdx((prev) => (prev + delta + images.length) % images.length);
  };

  return (
    <AnimatePresence>
      {product && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 md:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-4xl max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto bg-white border-t sm:border border-[#E7E3DC] rounded-t-2xl sm:rounded-none shadow-2xl grid grid-cols-1 md:grid-cols-2"
          >
            {/* Mobile bottom-sheet drag indicator */}
            <div className="sm:hidden sticky top-0 z-30 bg-white/90 backdrop-blur-md pt-2.5 pb-1.5 flex justify-center">
              <div className="w-10 h-1 bg-[#D6CFC4] rounded-full" />
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              aria-label="Close product view"
              onClick={onClose}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30 min-w-[44px] min-h-[44px] flex items-center justify-center bg-white/90 text-[#171514] hover:bg-[#171514] hover:text-white transition-colors shadow-sm cursor-pointer"
            >
              <X className="w-4 h-4" />
            </motion.button>

            {/* Left Column: Multi-Image Interactive Gallery */}
            <div className="bg-[#FAF9F7] flex flex-col border-b md:border-b-0 md:border-r border-[#EFECE6]">
              <div className="relative bg-[#F4F0EA] aspect-[4/4] sm:aspect-[3/4] md:flex-1 md:min-h-[420px] overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeImageSrc}
                    initial={{ opacity: 0.25, scale: 1.02 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0.25 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full h-full"
                  >
                    <SmartImage
                      src={activeImageSrc}
                      alt={`${product.title} — photo ${safeImageIdx + 1}`}
                      fallbackLabel={product.title}
                      className="w-full h-full object-cover"
                    />
                  </motion.div>
                </AnimatePresence>

                {images.length > 1 && (
                  <>
                    <span className="absolute top-3 left-3 z-10 px-2.5 py-1 bg-[#171514]/80 backdrop-blur-md text-white text-xs font-mono tabular-nums">
                      {safeImageIdx + 1} / {images.length}
                    </span>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      aria-label="Previous photo"
                      onClick={() => stepGallery(-1)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-10 min-w-[40px] min-h-[40px] flex items-center justify-center bg-white/90 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-colors shadow-sm cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      aria-label="Next photo"
                      onClick={() => stepGallery(1)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-10 min-w-[40px] min-h-[40px] flex items-center justify-center bg-white/90 hover:bg-[#171514] text-[#171514] hover:text-white backdrop-blur-md transition-colors shadow-sm cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </motion.button>
                  </>
                )}
              </div>

              {images.length > 1 && (
                <div className="p-3 bg-white border-t border-[#EFECE6] flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {images.map((imgRef, idx) => {
                    const isCurrent = idx === safeImageIdx;
                    return (
                      <motion.button
                        key={`${imgRef}-${idx}`}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        aria-label={`View photo ${idx + 1}`}
                        onClick={() => setActiveImageIdx(idx)}
                        className={`relative w-14 h-18 sm:w-16 sm:h-20 shrink-0 bg-[#F4F0EA] overflow-hidden border-2 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-[#171514]'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <SmartImage
                          src={imgRef}
                          alt={`${product.title} thumbnail ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Product Specifications, Per-Size Stock & Purchase CTA */}
            <div className="p-5 sm:p-7 lg:p-8 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6A625A] mb-2">
                  <span className="font-medium text-[#171514]">{product.brand}</span>
                  <span aria-hidden="true">·</span>
                  <span>{normalizeCategory(product.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{product.subCategory}</span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-semibold text-[#171514] leading-tight mb-2">
                  {product.title}
                </h2>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6A625A] mb-3">
                  {reviews.length > 0 ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#171514] font-mono tabular-nums">
                      <Star className="w-3.5 h-3.5 text-[#D97706] fill-current" />
                      {productAvgRating} ({reviews.length}{' '}
                      {reviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  ) : (
                    <span>No product reviews yet</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    Seller Score:{' '}
                    <strong className="text-[#171514] font-mono tabular-nums">
                      {sellerScore && sellerScore.totalReviews > 0
                        ? `${sellerScore.sellerScore}/100 (${sellerScore.tier})`
                        : 'New Seller'}
                    </strong>
                  </span>
                </div>

                <div className="flex items-baseline gap-3 pb-4 sm:pb-5 border-b border-[#EFECE6]">
                  <span className="text-xl sm:text-2xl font-semibold text-[#171514] font-mono tabular-nums">
                    {formatINR(product.price)}
                  </span>
                  {product.mrp > product.price && (
                    <>
                      <span className="text-sm text-[#8A8178] line-through font-mono tabular-nums">
                        {formatINR(product.mrp)}
                      </span>
                      <span className="text-xs font-semibold text-[#9E1B32] tabular-nums">
                        {discount}% OFF
                      </span>
                    </>
                  )}
                </div>

                <p className="text-sm text-[#4A453F] leading-relaxed mt-4 sm:mt-5 mb-5 sm:mb-6">
                  {product.description}
                </p>

                {/* Smart Availability Display (No Variant Grid for Free Size / Standard Items) */}
                {singleVariant ? (
                  <div className="mb-5 sm:mb-6 px-3.5 py-3 bg-[#FAF9F7] border border-[#E7E3DC] flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[#171514]">
                      {selectedSize === 'Free Size' ? 'Size: Free Size' : 'Availability'}
                    </span>
                    <span
                      className={`tabular-nums font-medium ${
                        cannotPurchase
                          ? 'text-[#DC2626]'
                          : selectedSizeStock <= 3
                            ? 'text-[#D97706]'
                            : 'text-[#16A34A]'
                      }`}
                    >
                      {outOfStock || selectedSizeStock <= 0
                        ? 'Currently Out of Stock'
                        : `In Stock · ${selectedSizeStock} ${selectedSizeStock === 1 ? 'unit' : 'units'} available`}
                    </span>
                  </div>
                ) : (
                  <div className="mb-5 sm:mb-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2.5">
                      <span className="font-semibold text-[#171514]">
                        Select {catMeta?.variantLabel || 'Option'} &amp; Live Stock
                      </span>
                      <span
                        className={`tabular-nums font-medium ${
                          cannotPurchase
                            ? 'text-[#DC2626]'
                            : selectedSizeStock <= 3
                              ? 'text-[#D97706]'
                              : 'text-[#16A34A]'
                        }`}
                      >
                        {outOfStock
                          ? 'Currently Out of Stock'
                          : selectedSizeStock <= 0
                            ? `${selectedSize} · Out of Stock`
                            : `${selectedSize} · ${selectedSizeStock} ${selectedSizeStock === 1 ? 'unit' : 'units'} available`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {product.sizes.map((size) => {
                        const qty = sizeStock ? sizeStock[size] ?? 0 : 0;
                        const sizeUnavailable = qty <= 0;
                        const active = selectedSize === size;
                        return (
                          <motion.button
                            key={size}
                            type="button"
                            whileTap={sizeUnavailable ? undefined : { scale: 0.94 }}
                            disabled={sizeUnavailable}
                            onClick={() => setSelectedSize(size)}
                            className={`relative min-w-[68px] min-h-[48px] px-3 py-1.5 border transition-colors flex flex-col items-center justify-center ${
                              sizeUnavailable
                                ? 'border-[#E7E3DC] bg-[#FAF9F7] text-[#A39A8E] cursor-not-allowed'
                                : active
                                  ? 'border-[#171514] text-white cursor-pointer'
                                  : 'border-[#DCD5CA] bg-white text-[#171514] hover:border-[#171514] cursor-pointer'
                            }`}
                          >
                            {active && !sizeUnavailable && (
                              <motion.span
                                layoutId="pdp-size-gloss"
                                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                className="absolute inset-0 bg-[#171514]"
                              />
                            )}
                            <span
                              className={`relative z-10 text-xs font-semibold leading-tight ${
                                sizeUnavailable ? 'line-through' : ''
                              }`}
                            >
                              {size}
                            </span>
                            <span
                              className={`relative z-10 text-[10px] font-mono tabular-nums mt-0.5 ${
                                sizeUnavailable
                                  ? 'text-[#B5ADA2]'
                                  : active
                                    ? 'text-[#E8D5B0]'
                                    : qty <= 3
                                      ? 'text-[#D97706]'
                                      : 'text-[#6A625A]'
                              }`}
                            >
                              {sizeUnavailable ? 'Out' : `${qty} left`}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-y-2.5 text-xs border-t border-[#EFECE6] pt-4 mb-6">
                  <div>
                    <span className="text-[#6A625A]">{catMeta?.specLabel || 'Details'}: </span>
                    <span className="text-[#171514] font-medium">{product.fabric}</span>
                  </div>
                  <div>
                    <span className="text-[#6A625A]">{catMeta?.colorLabel || 'Variant'}: </span>
                    <span className="text-[#171514] font-medium">{product.color}</span>
                  </div>
                  <div>
                    <span className="text-[#6A625A]">Total Stock: </span>
                    <span className="text-[#171514] font-mono font-medium tabular-nums">
                      {product.stock} {product.stock === 1 ? 'unit' : 'units'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6A625A]">Sold by: </span>
                    <span className="text-[#171514] font-medium">{product.storeName}</span>
                  </div>
                </div>
              </div>

              {/* Sticky bottom purchase CTA on mobile; clean inline footer on tablet/desktop */}
              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md -mx-5 px-5 py-3.5 border-t border-[#EFECE6] sm:static sm:mx-0 sm:px-0 sm:py-0 sm:border-t-0 safe-bottom space-y-3">
                <div className="flex gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={cannotPurchase || busyAction !== null}
                    onClick={async () => {
                      setBusyAction('bag');
                      try {
                        await onAddToBag(product, selectedSize);
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                    className="gloss-btn flex-1 min-h-[46px] px-3 sm:px-4 bg-[#171514] hover:bg-[#2F2A27] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span>
                      {cannotPurchase
                        ? 'Out of Stock'
                        : busyAction === 'bag'
                          ? 'Adding...'
                          : 'Add to Bag'}
                    </span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={cannotPurchase || busyAction !== null}
                    onClick={async () => {
                      setBusyAction('buy');
                      try {
                        await onBuyNow(product, selectedSize);
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                    className="gloss-btn flex-1 min-h-[46px] px-3 sm:px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === 'buy' ? 'Opening...' : 'Buy Now'}
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                    onClick={() => void onToggleWishlist(product)}
                    className={`min-w-[46px] min-h-[46px] flex items-center justify-center border transition-colors cursor-pointer ${
                      isWishlisted
                        ? 'border-[#9E1B32] bg-[#9E1B32]/10 text-[#9E1B32]'
                        : 'border-[#DCD5CA] text-[#4A453F] hover:border-[#171514]'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                  </motion.button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#6A625A] pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#171514] shrink-0" />
                    {catMeta?.deliveryNote || 'Express Delivery'} · Free above ₹1,999
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#171514] shrink-0" />
                    UPI · Card · COD
                  </span>
                </div>
              </div>
            </div>

            {/* Full-Width Verified Customer Reviews & Auto-Reply Comments Section */}
            <div className="md:col-span-2 border-t border-[#EFECE6] bg-[#FAF9F7] p-5 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#171514] inline-flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#9E1B32]" />
                    <span>Customer Reviews &amp; Comments ({reviews.length})</span>
                  </h3>
                  <p className="text-xs text-[#6A625A] mt-0.5">
                    {sellerScore && sellerScore.totalReviews > 0
                      ? `${product.storeName} Seller Score: ${sellerScore.sellerScore}/100 · ${sellerScore.averageRating}★ across ${sellerScore.totalReviews} customer reviews (${sellerScore.positiveRate}% positive)`
                      : `Verified buyer reviews for ${product.storeName} directly compute their Seller Score.`}
                  </p>
                </div>
              </div>

              {loadingReviews ? (
                <p className="text-xs text-[#6A625A]">Loading verified customer reviews...</p>
              ) : reviews.length === 0 ? (
                <p className="text-xs text-[#6A625A]">
                  No reviews yet. Customers can rate this product from their Orders tab after
                  delivery or cancellation.
                </p>
              ) : (
                <div className="space-y-3">
                  {reviews.map((rev) => (
                    <div
                      key={rev.reviewId}
                      className="bg-white border border-[#E7E3DC] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#D97706]">
                            {'★'.repeat(rev.rating)}
                            {'☆'.repeat(5 - rev.rating)}
                          </span>
                          <span className="font-semibold text-[#171514]">{rev.title}</span>
                          <span className="text-[#6A625A]">· {rev.buyerName}</span>
                          {rev.orderOutcome === 'cancelled' && (
                            <span className="text-[#DC2626] font-medium">· Cancelled Order</span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#8A8178]">
                          {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-[#4A453F] leading-relaxed">
                        {rev.comment}
                      </p>

                      {rev.comments.length > 0 && (
                        <div className="pt-2 border-t border-[#F2EFE9] space-y-2">
                          {rev.comments.map((cmt) => (
                            <div
                              key={cmt.commentId}
                              className="bg-[#FAF9F7] border border-[#EAE5DD] px-3 py-2 text-xs"
                            >
                              <p className="font-semibold text-[#171514]">
                                {cmt.authorName}
                                {cmt.isAutoReply && (
                                  <span className="text-[#9E1B32] font-medium">
                                    {' '}
                                    · Auto-Reply (Cancellation Reason)
                                  </span>
                                )}
                              </p>
                              <p className="text-[#4A453F] mt-0.5 leading-relaxed">{cmt.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

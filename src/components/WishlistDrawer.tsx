import { AnimatePresence, motion } from 'motion/react';
import { Heart, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatINR } from '../lib/format';
import type { Product, WishlistItem } from '../types';
import { SmartImage } from './SmartImage';

interface WishlistDrawerProps {
  isOpen: boolean;
  wishlist: WishlistItem[];
  productsById: Record<string, Product>;
  onClose: () => void;
  onMoveToBag: (product: Product) => Promise<void>;
  onRemove: (product: Product) => Promise<void>;
}

export function WishlistDrawer({
  isOpen,
  wishlist,
  productsById,
  onClose,
  onMoveToBag,
  onRemove,
}: WishlistDrawerProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/50 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 w-full sm:max-w-md bg-white h-dvh sm:h-full shadow-2xl flex flex-col border-l border-[#E7E3DC] safe-top safe-bottom"
          >
            <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E7E3DC] flex items-center justify-between">
              <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
                Saved Wishlist
              </h2>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                aria-label="Close wishlist"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
              {wishlist.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <Heart className="w-10 h-10 text-[#C5BCB0] mx-auto stroke-[1.4]" />
                  <h3 className="font-editorial text-2xl font-semibold text-[#171514]">
                    No saved items yet
                  </h3>
                  <p className="text-sm text-[#6A625A]">
                    Tap the heart on any D-Zone product to sync it to your cross-device wishlist.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <AnimatePresence initial={false}>
                    {wishlist.map((item) => {
                      const liveProduct = productsById[item.productId];
                      return (
                        <motion.div
                          key={item.wishlistId}
                          layout
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 24 }}
                          transition={{ duration: 0.2 }}
                          className="flex gap-4 pb-5 border-b border-[#F2EFE9]"
                        >
                          <div className="w-20 h-26 bg-[#F4F0EA] shrink-0 overflow-hidden">
                            <SmartImage
                              src={item.imageUrl}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col justify-between">
                            <div>
                              <p className="text-xs text-[#6A625A] truncate">
                                {item.brand} · {item.category}
                              </p>
                              <h4 className="text-sm font-semibold text-[#171514] truncate">
                                {item.title}
                              </h4>
                              <p className="text-sm font-semibold font-mono tabular-nums text-[#171514] mt-1">
                                {formatINR(item.price)}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 mt-3">
                              {liveProduct && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.96 }}
                                  onClick={() => void onMoveToBag(liveProduct)}
                                  className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <ShoppingBag className="w-3.5 h-3.5" />
                                  <span>Move to Bag</span>
                                </motion.button>
                              )}
                              {liveProduct && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.9 }}
                                  aria-label="Remove from wishlist"
                                  onClick={() => void onRemove(liveProduct)}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center border border-[#DCD5CA] text-[#6A625A] hover:text-[#9E1B32] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </motion.button>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

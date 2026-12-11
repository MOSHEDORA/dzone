import { AnimatePresence, motion } from 'motion/react';
import { LogOut, Menu, RefreshCw, ShieldCheck, ShoppingBag, Store, X } from 'lucide-react';
import { useState } from 'react';
import type { AppView, ProductCategory, UserRole } from '../types';
import { GlossyScrollSheen } from './GlossySurface';

interface NavbarProps {
  userRole: UserRole;
  activeView: AppView;
  activeCategory: 'All' | ProductCategory;
  bagCount: number;
  isSignedIn: boolean;
  onNavigateView: (view: AppView) => void;
  onQuickCategory: (category: 'All' | ProductCategory) => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export function Navbar({
  userRole,
  activeView,
  activeCategory,
  bagCount,
  isSignedIn,
  onNavigateView,
  onQuickCategory,
  onOpenBag,
  onOpenAuth,
  onSwitchAccount,
  onSignOut,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isBuyer = userRole === 'buyer';
  const isSeller = userRole === 'seller';
  const isAdmin = userRole === 'admin';

  const buyerNavLinks = [
    {
      id: 'shop',
      label: 'Shop',
      active: activeView === 'shop' && activeCategory === 'All',
      action: () => {
        onQuickCategory('All');
        onNavigateView('shop');
      },
    },
    {
      id: 'ethnic',
      label: 'Ethnic',
      active:
        activeView === 'shop' &&
        (activeCategory === 'Women Ethnic' || activeCategory === 'Men Ethnic'),
      action: () => {
        onQuickCategory('Women Ethnic');
        onNavigateView('shop');
      },
    },
    {
      id: 'western',
      label: 'Western',
      active:
        activeView === 'shop' &&
        (activeCategory === 'Women Western' ||
          activeCategory === 'Men Western' ||
          activeCategory === 'Streetwear'),
      action: () => {
        onQuickCategory('Women Western');
        onNavigateView('shop');
      },
    },
    {
      id: 'orders',
      label: 'Orders',
      active: activeView === 'orders',
      action: () => onNavigateView('orders'),
    },
  ];

  const handleBrandClick = () => {
    if (isAdmin) {
      onNavigateView('admin');
    } else if (isSeller) {
      onNavigateView('seller');
    } else {
      onQuickCategory('All');
      onNavigateView('shop');
    }
  };

  return (
    <header className="sticky top-0 z-40 glass-panel border-b border-[#E7E3DC] safe-top">
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 h-13 md:h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={handleBrandClick}
          className="font-editorial text-xl sm:text-2xl md:text-[26px] font-semibold tracking-[0.08em] text-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
        >
          DIVINE FASHIONS
        </motion.button>

        {/* Zone 2: Strictly Role-Scoped Navigation */}
        {isBuyer && (
          <nav aria-label="Primary" className="hidden md:flex items-center gap-5 lg:gap-7">
            {buyerNavLinks.map((link) => (
              <motion.button
                key={link.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={link.action}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  link.active ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
                }`}
              >
                <span>{link.label}</span>
                {link.active && (
                  <motion.span
                    layoutId="desktop-nav-gloss"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-gradient-to-r from-[#9E1B32] via-[#C84A5E] to-[#9E1B32]"
                  />
                )}
              </motion.button>
            ))}
          </nav>
        )}

        {isSeller && (
          <div className="hidden md:flex items-center gap-2 text-sm font-medium text-[#9E1B32]">
            <Store className="w-4 h-4 shrink-0" />
            <span>Seller Studio Workspace</span>
          </div>
        )}

        {isAdmin && (
          <div className="hidden md:flex items-center gap-2 text-sm font-medium text-[#9E1B32]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Admin Console</span>
          </div>
        )}

        {/* Zone 3: Role-Scoped Primary Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {isBuyer ? (
            <>
              {isSignedIn ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={onOpenBag}
                  className="gloss-btn inline-flex items-center gap-2 px-3.5 sm:px-4 min-h-[38px] md:min-h-[40px] text-xs sm:text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">Bag ({bagCount})</span>
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={onOpenAuth}
                  className="gloss-btn px-4 sm:px-5 min-h-[38px] md:min-h-[40px] text-xs sm:text-sm font-medium bg-[#9E1B32] text-white hover:bg-[#7D1427] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In
                </motion.button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                aria-label="Toggle quick category menu"
                onClick={() => setMobileOpen((v) => !v)}
                className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center text-[#171514] hover:bg-[#EFECE6] transition-colors cursor-pointer"
              >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </motion.button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onSwitchAccount}
                className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-medium bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Switch Account</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onSignOut}
                className="gloss-btn inline-flex items-center gap-1.5 px-3.5 min-h-[38px] text-xs font-medium bg-[#171514] text-white hover:bg-[#9E1B32] whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign Out</span>
              </motion.button>
            </div>
          )}
        </div>
      </div>

      {/* Glossy Scroll Progress Sheen */}
      <GlossyScrollSheen />

      {/* Animated Mobile Quick Category Drawer (Buyers Only) */}
      <AnimatePresence>
        {isBuyer && mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden border-t border-[#E7E3DC] bg-white/95 backdrop-blur-xl px-4 py-3 flex flex-col gap-1 shadow-lg"
          >
            {[
              {
                label: 'Shop All Collection',
                action: () => {
                  onQuickCategory('All');
                  onNavigateView('shop');
                },
              },
              {
                label: 'Women & Men Ethnic',
                action: () => {
                  onQuickCategory('Women Ethnic');
                  onNavigateView('shop');
                },
              },
              {
                label: 'Western & Streetwear',
                action: () => {
                  onQuickCategory('Women Western');
                  onNavigateView('shop');
                },
              },
              {
                label: 'My Orders & Profile',
                action: () => onNavigateView('orders'),
              },
            ].map((item, idx) => (
              <motion.button
                key={item.label}
                type="button"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.18, delay: idx * 0.03 }}
                onClick={() => {
                  item.action();
                  setMobileOpen(false);
                }}
                className="text-left min-h-[44px] px-2 text-sm font-medium text-[#171514] hover:text-[#9E1B32] border-b border-[#F2EFE9] last:border-b-0 flex items-center justify-between cursor-pointer"
              >
                <span>{item.label}</span>
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

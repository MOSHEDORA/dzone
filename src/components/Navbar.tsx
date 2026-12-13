import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BellRing,
  Briefcase,
  Headphones,
  LogOut,
  Menu,
  ShieldCheck,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_TILES, type AppView, type ProductCategory, type UserRole } from '../types';
import { GlossyScrollSheen } from './GlossySurface';

interface NavbarProps {
  userRole: UserRole;
  activeView: AppView;
  activeCategory: 'All' | ProductCategory;
  bagCount: number;
  newServiceAlertCount: number;
  isSignedIn: boolean;
  canAccessAdmin: boolean;
  canAccessEmployee: boolean;
  choosingRole?: boolean;
  onNavigateView: (view: AppView) => void;
  onQuickCategory: (category: 'All' | ProductCategory) => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
  onOpenRolePicker: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export function Navbar({
  userRole,
  activeView,
  bagCount,
  newServiceAlertCount,
  isSignedIn,
  canAccessAdmin,
  canAccessEmployee,
  choosingRole = false,
  onNavigateView,
  onQuickCategory,
  onOpenBag,
  onOpenAuth,
  onOpenRolePicker,
  onSignOut,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isSeller = !choosingRole && userRole === 'seller';
  const isAdminView = !choosingRole && userRole === 'admin';
  const isEmployeeView = !choosingRole && userRole === 'employee';
  const showMarketplaceNav = !choosingRole && !isSeller && !isAdminView && !isEmployeeView;

  const mainNavLinks = [
    {
      id: 'shop',
      label: 'Shop',
      active: activeView === 'shop',
      badge: 0,
      action: () => {
        onQuickCategory('All');
        onNavigateView('shop');
      },
    },
    {
      id: 'services',
      label: 'Service Buyer',
      active: activeView === 'services',
      badge: 0,
      action: () => onNavigateView('services'),
    },
    {
      id: 'service_supplier',
      label: 'Service Supplier',
      active: activeView === 'service_supplier',
      badge: newServiceAlertCount,
      action: () => onNavigateView('service_supplier'),
    },
    {
      id: 'orders',
      label: 'Orders',
      active: activeView === 'orders',
      badge: 0,
      action: () => onNavigateView('orders'),
    },
    {
      id: 'support',
      label: 'Support',
      active: activeView === 'support',
      badge: 0,
      action: () => onNavigateView('support'),
    },
    // Top-level Employee & Admin tabs are rendered ONLY for verified staff/admin accounts
    ...(canAccessEmployee
      ? [
          {
            id: 'employee',
            label: 'Employee',
            active: activeView === 'employee',
            badge: 0,
            action: () => onNavigateView('employee'),
          },
        ]
      : []),
    ...(canAccessAdmin
      ? [
          {
            id: 'admin',
            label: 'Admin',
            active: activeView === 'admin',
            badge: 0,
            action: () => onNavigateView('admin'),
          },
        ]
      : []),
  ];

  const handleBrandClick = () => {
    if (choosingRole) return;
    if (isAdminView) {
      onNavigateView('admin');
    } else if (isEmployeeView) {
      onNavigateView('employee');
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
          className="font-editorial text-xl sm:text-2xl md:text-[26px] font-semibold tracking-[0.1em] text-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
        >
          D-ZONE
        </motion.button>

        {/* Zone 2: Primary Tabs */}
        {choosingRole && (
          <div className="hidden md:flex items-center gap-2 text-sm font-medium text-[#57524C] whitespace-nowrap shrink-0">
            <ArrowLeftRight className="w-4 h-4 text-[#9E1B32] shrink-0" />
            <span>Select Workspace</span>
          </div>
        )}

        {showMarketplaceNav && (
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 lg:gap-8">
            {mainNavLinks.map((link) => (
              <motion.button
                key={link.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={link.action}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  link.active ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
                }`}
              >
                <span>{link.label}</span>
                {link.badge > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums bg-[#9E1B32] text-white leading-none">
                    <BellRing className="w-3 h-3" />
                    {link.badge}
                  </span>
                )}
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
          <nav aria-label="Seller navigation" className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigateView('seller')}
              className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                activeView !== 'support' ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
              }`}
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>D-Zone Seller Hub</span>
              {activeView !== 'support' && (
                <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#9E1B32]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('support')}
              className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                activeView === 'support' ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
              }`}
            >
              <Headphones className="w-4 h-4 shrink-0" />
              <span>Support</span>
              {activeView === 'support' && (
                <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#9E1B32]" />
              )}
            </button>
          </nav>
        )}

        {(isAdminView || isEmployeeView) && (
          <nav aria-label="Staff navigation" className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigateView('shop')}
              className="py-2 text-sm font-medium text-[#4A453F] hover:text-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Shop
            </button>
            {canAccessEmployee && (
              <button
                type="button"
                onClick={() => onNavigateView('employee')}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  activeView === 'employee' ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
                }`}
              >
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>Employee</span>
                {activeView === 'employee' && (
                  <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#9E1B32]" />
                )}
              </button>
            )}
            {canAccessAdmin && (
              <button
                type="button"
                onClick={() => onNavigateView('admin')}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  activeView === 'admin' ? 'text-[#9E1B32]' : 'text-[#4A453F] hover:text-[#171514]'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin</span>
                {activeView === 'admin' && (
                  <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#9E1B32]" />
                )}
              </button>
            )}
          </nav>
        )}

        {/* Zone 3: Role-Scoped Primary Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {choosingRole ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onSignOut}
              className="gloss-btn inline-flex items-center gap-1.5 px-3.5 min-h-[38px] text-xs font-medium bg-[#171514] text-white hover:bg-[#9E1B32] whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </motion.button>
          ) : showMarketplaceNav ? (
            <>
              {isSignedIn ? (
                <>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onOpenRolePicker}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 min-h-[38px] md:min-h-[40px] text-xs font-medium bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    <span>Roles</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onOpenBag}
                    className="gloss-btn inline-flex items-center gap-2 px-3.5 sm:px-4 min-h-[38px] md:min-h-[40px] text-xs sm:text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">Bag ({bagCount})</span>
                  </motion.button>
                </>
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
                aria-label="Toggle navigation menu"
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
                onClick={onOpenRolePicker}
                className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-medium bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] whitespace-nowrap cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>Switch Role</span>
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

      {/* Animated Mobile Navigation Drawer */}
      <AnimatePresence>
        {showMarketplaceNav && mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden border-t border-[#E7E3DC] bg-white/95 backdrop-blur-xl px-4 py-3 flex flex-col gap-1 shadow-lg max-h-[75dvh] overflow-y-auto"
          >
            {[
              {
                label: 'Service Buyer (Book Home Services)',
                action: () => onNavigateView('services'),
              },
              {
                label:
                  newServiceAlertCount > 0
                    ? `Service Supplier (${newServiceAlertCount} new alerts)`
                    : 'Service Supplier (Partner Hub)',
                action: () => onNavigateView('service_supplier'),
              },
              {
                label: 'All Shop Departments',
                action: () => {
                  onQuickCategory('All');
                  onNavigateView('shop');
                },
              },
              ...CATEGORY_TILES.map((tile) => ({
                label: tile.shortTitle,
                action: () => onQuickCategory(tile.id),
              })),
              {
                label: 'My Orders & Profile',
                action: () => onNavigateView('orders'),
              },
              {
                label: 'Customer Support & Tickets',
                action: () => onNavigateView('support'),
              },
              ...(canAccessEmployee
                ? [
                    {
                      label: 'Employee Portal (Staff Only)',
                      action: () => onNavigateView('employee'),
                    },
                  ]
                : []),
              ...(canAccessAdmin
                ? [
                    {
                      label: 'Admin Console (Restricted)',
                      action: () => onNavigateView('admin'),
                    },
                  ]
                : []),
              ...(isSignedIn
                ? [
                    {
                      label: 'Switch Workspace Role',
                      action: () => onOpenRolePicker(),
                    },
                  ]
                : []),
            ].map((item, idx) => (
              <motion.button
                key={item.label}
                type="button"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.16, delay: idx * 0.02 }}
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

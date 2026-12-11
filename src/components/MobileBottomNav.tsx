import { motion } from 'motion/react';
import { Home, Package, ShoppingBag, User as UserIcon } from 'lucide-react';
import type { AppView, UserRole } from '../types';

interface MobileBottomNavProps {
  userRole: UserRole;
  activeView: AppView;
  bagCount: number;
  isSignedIn: boolean;
  onNavigateView: (view: AppView) => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
}

/**
 * Thumb-zone bottom tab bar for Buyer view on mobile devices (< 768px).
 * Hidden for Seller and Admin workspaces to enforce strict role isolation.
 */
export function MobileBottomNav({
  userRole,
  activeView,
  bagCount,
  isSignedIn,
  onNavigateView,
  onOpenBag,
  onOpenAuth,
}: MobileBottomNavProps) {
  if (userRole !== 'buyer') {
    return null;
  }

  const items = [
    {
      id: 'shop',
      label: 'Shop',
      icon: Home,
      active: activeView === 'shop',
      onClick: () => onNavigateView('shop'),
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: Package,
      active: activeView === 'orders',
      onClick: () => onNavigateView('orders'),
    },
    {
      id: 'action',
      label: isSignedIn ? `Bag (${bagCount})` : 'Sign In',
      icon: isSignedIn ? ShoppingBag : UserIcon,
      active: false,
      onClick: isSignedIn ? onOpenBag : onOpenAuth,
    },
  ] as const;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 glass-panel border-t border-[#E2DCD2] safe-bottom"
    >
      <div className="grid grid-cols-3 h-14 px-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.93 }}
              onClick={item.onClick}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
                item.active ? 'text-[#9E1B32]' : 'text-[#57524C]'
              }`}
            >
              {item.active && (
                <motion.span
                  layoutId="mobile-bottom-gloss"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-3 top-0 h-[2px] bg-gradient-to-r from-[#9E1B32]/70 via-[#9E1B32] to-[#E8D5B0]"
                />
              )}
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate max-w-full tabular-nums">{item.label}</span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}

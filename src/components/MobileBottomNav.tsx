import { motion } from 'motion/react';
import { BellRing, Home, ShoppingBag, Sparkles, User as UserIcon } from 'lucide-react';
import type { AppView, UserRole } from '../types';

interface MobileBottomNavProps {
  userRole: UserRole;
  activeView: AppView;
  bagCount: number;
  newServiceAlertCount: number;
  isSignedIn: boolean;
  onNavigateView: (view: AppView) => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
}

/**
 * Thumb-zone bottom tab bar for Shop, Service Buyer, Service Supplier, and Bag on mobile devices (< 768px).
 */
export function MobileBottomNav({
  userRole,
  activeView,
  bagCount,
  newServiceAlertCount,
  isSignedIn,
  onNavigateView,
  onOpenBag,
  onOpenAuth,
}: MobileBottomNavProps) {
  if (userRole === 'seller' || userRole === 'admin' || userRole === 'employee') {
    return null;
  }

  const items = [
    {
      id: 'shop',
      label: 'Shop',
      icon: Home,
      active: activeView === 'shop',
      badge: 0,
      onClick: () => onNavigateView('shop'),
    },
    {
      id: 'services',
      label: 'Service Buyer',
      icon: Sparkles,
      active: activeView === 'services',
      badge: 0,
      onClick: () => onNavigateView('services'),
    },
    {
      id: 'service_supplier',
      label: 'Supplier',
      icon: BellRing,
      active: activeView === 'service_supplier',
      badge: newServiceAlertCount,
      onClick: () => onNavigateView('service_supplier'),
    },
    {
      id: 'action',
      label: isSignedIn ? `Bag (${bagCount})` : 'Sign In',
      icon: isSignedIn ? ShoppingBag : UserIcon,
      active: false,
      badge: 0,
      onClick: isSignedIn ? onOpenBag : onOpenAuth,
    },
  ] as const;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 glass-panel border-t border-[#E2DCD2] safe-bottom"
    >
      <div className="grid grid-cols-4 h-14 px-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.93 }}
              onClick={item.onClick}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
                item.active ? 'text-[#9E1B32]' : 'text-[#57524C]'
              }`}
            >
              {item.active && (
                <motion.span
                  layoutId="mobile-bottom-gloss"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-2 top-0 h-[2px] bg-gradient-to-r from-[#9E1B32]/70 via-[#9E1B32] to-[#E8D5B0]"
                />
              )}
              <span className="relative">
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#9E1B32] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full tabular-nums">{item.label}</span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}

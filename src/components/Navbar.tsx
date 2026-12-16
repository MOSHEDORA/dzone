import React from 'react';
import {
  LogIn,
  Menu,
  ShoppingBag,
} from 'lucide-react';
import type { AppView, UserRole } from '../types';

interface NavbarProps {
  userRole: UserRole;
  activeView: AppView;
  bagCount: number;
  isSignedIn: boolean;
  choosingRole: boolean;
  onToggleOptions: () => void;
  onGoHome: () => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  buyer: 'Product Buyer',
  service_buyer: 'Service Buyer',
  seller: 'Product Seller',
  service_supplier: 'Service Supplier',
  employee: 'Employee Portal',
  admin: 'Admin Console',
};

export const Navbar: React.FC<NavbarProps> = ({
  userRole,
  bagCount,
  isSignedIn,
  choosingRole,
  onToggleOptions,
  onGoHome,
  onOpenBag,
  onOpenAuth,
}) => {
  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#E8E3DA]">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Left: Three-Lines Options Icon (all viewports) + Clean Brand Mark */}
        <div className="flex items-center gap-3 min-w-0">
          {!choosingRole && (
            <button
              type="button"
              onClick={onToggleOptions}
              aria-label="Open options and switch mode"
              title="Options & Switch Mode"
              className="h-10 w-10 rounded-md border border-[#E5E0D8] bg-white text-[#171514] hover:border-[#171514] hover:bg-[#FAF9F7] transition-colors inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 text-left group min-w-0 cursor-pointer"
          >
            <span className="font-serif text-xl sm:text-2xl tracking-[0.14em] font-semibold text-[#171514] group-hover:text-[#9E1B32] transition-colors whitespace-nowrap shrink-0">
              D-ZONE
            </span>
            {!choosingRole && (
              <>
                <span className="text-[#D4CCC0] hidden sm:inline">/</span>
                <span className="text-xs sm:text-sm font-medium text-[#5C564E] truncate hidden sm:inline whitespace-nowrap">
                  {ROLE_LABELS[userRole]}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Right: Focused Contextual Controls Only */}
        <div className="flex items-center gap-2.5 shrink-0">
          {!choosingRole && userRole === 'buyer' && (
            <button
              type="button"
              onClick={onOpenBag}
              aria-label="Shopping Bag"
              className="relative h-10 px-3.5 rounded-md border border-[#E5E0D8] bg-white text-xs font-medium text-[#171514] hover:border-[#171514] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Bag</span>
              {bagCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded bg-[#9E1B32] text-white text-[11px] font-semibold inline-flex items-center justify-center tabular-nums">
                  {bagCount}
                </span>
              )}
            </button>
          )}

          {!isSignedIn && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="h-10 px-3.5 rounded-md bg-[#171514] text-white text-xs font-medium hover:bg-[#9E1B32] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

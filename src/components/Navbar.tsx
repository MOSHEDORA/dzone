import React from 'react';
import {
  ArrowLeftRight,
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
  showSidebarToggle: boolean;
  onToggleSidebar: () => void;
  onOpenBag: () => void;
  onOpenAuth: () => void;
  onOpenRolePicker: () => void;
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
  showSidebarToggle,
  onToggleSidebar,
  onOpenBag,
  onOpenAuth,
  onOpenRolePicker,
}) => {
  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#E8E3DA]">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Left: Sidebar Toggle (Mobile) + Clean Brand Mark */}
        <div className="flex items-center gap-3 min-w-0">
          {showSidebarToggle && !choosingRole && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Open role menu"
              className="lg:hidden h-10 w-10 rounded-md border border-[#E5E0D8] text-[#171514] hover:border-[#171514] inline-flex items-center justify-center shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenRolePicker}
            className="flex items-center gap-2.5 text-left group min-w-0"
          >
            <span className="font-serif text-xl sm:text-2xl tracking-[0.14em] font-semibold text-[#171514] group-hover:text-[#9E1B32] transition-colors">
              D-ZONE
            </span>
            {!choosingRole && (
              <>
                <span className="text-[#D4CCC0] hidden sm:inline">/</span>
                <span className="text-xs sm:text-sm font-medium text-[#5C564E] truncate hidden sm:inline">
                  {ROLE_LABELS[userRole]}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Right: Focused Contextual Controls Only */}
        <div className="flex items-center gap-2.5 shrink-0">
          {!choosingRole && (
            <button
              type="button"
              onClick={onOpenRolePicker}
              className="h-10 px-3.5 rounded-md border border-[#E5E0D8] bg-[#FAF9F7] text-xs font-medium text-[#171514] hover:border-[#171514] transition-colors inline-flex items-center gap-1.5"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#9E1B32]" />
              <span className="hidden sm:inline">Roles</span>
            </button>
          )}

          {!choosingRole && userRole === 'buyer' && (
            <button
              type="button"
              onClick={onOpenBag}
              aria-label="Shopping Bag"
              className="relative h-10 px-3.5 rounded-md border border-[#E5E0D8] bg-white text-xs font-medium text-[#171514] hover:border-[#171514] transition-colors inline-flex items-center gap-1.5"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Bag</span>
              {bagCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded bg-[#9E1B32] text-white text-[11px] font-semibold inline-flex items-center justify-center">
                  {bagCount}
                </span>
              )}
            </button>
          )}

          {!isSignedIn && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="h-10 px-3.5 rounded-md bg-[#171514] text-white text-xs font-medium hover:bg-[#9E1B32] transition-colors inline-flex items-center gap-1.5"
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

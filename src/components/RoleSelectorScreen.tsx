import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Briefcase,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
} from 'lucide-react';
import { useState } from 'react';
import type { SyncedEmployeeRecord } from '../lib/pyModelClient';
import type { SellerStore, ServiceProviderProfile, UserProfile, UserRole } from '../types';

interface RoleSelectorScreenProps {
  firebaseUser: User;
  userProfile: UserProfile | null;
  sellerStore: SellerStore | null;
  serviceProvider: ServiceProviderProfile | null;
  employeeRecord: SyncedEmployeeRecord | null;
  newServiceAlertCount: number;
  canAccessAdmin: boolean;
  canAccessEmployee: boolean;
  currentRole: UserRole | null;
  canDismiss: boolean;
  onSelectRole: (role: UserRole) => void;
  onDismiss: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

interface RoleCardConfig {
  role: UserRole;
  kicker: string;
  title: string;
  description: string;
  cta: string;
  meta: string;
  orbGradient: string;
  bubbleTint: string;
  icon: typeof ShoppingBag;
}

export function RoleSelectorScreen({
  firebaseUser,
  userProfile,
  sellerStore,
  serviceProvider,
  employeeRecord,
  newServiceAlertCount,
  canAccessAdmin,
  canAccessEmployee,
  currentRole,
  canDismiss,
  onSelectRole,
  onDismiss,
  onSwitchAccount,
  onSignOut,
}: RoleSelectorScreenProps) {
  const [switching, setSwitching] = useState(false);

  const displayName =
    userProfile?.displayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Member';

  const roleCards: RoleCardConfig[] = [
    {
      role: 'buyer',
      kicker: 'Product Marketplace',
      title: 'Continue as Buyer',
      description:
        'Browse all 12 D-Zone departments, save wishlist favorites, check out across sellers, and track live deliveries.',
      cta: 'Open Buyer Storefront',
      meta: 'Shopping · Cart · Live Order Tracking',
      orbGradient: 'linear-gradient(135deg, #2563EB 0%, #4F46E5 100%)',
      bubbleTint: 'rgba(37, 99, 235, 0.14)',
      icon: ShoppingBag,
    },
    {
      role: 'seller',
      kicker: 'Product Partner Console · Gov ID KYC',
      title: 'Continue as Seller',
      description:
        'List products with multi-photo galleries and size-level stock, receive nearby location-based order alerts, and settle payouts (Government Proof required).',
      cta: sellerStore ? 'Open D-Zone Seller Hub' : 'Set Up Seller Store',
      meta: sellerStore
        ? `${sellerStore.storeName} · ${sellerStore.city}`
        : 'Government Proof KYC · Nearby Order Alerts · Payouts',
      orbGradient: 'linear-gradient(135deg, #9E1B32 0%, #D9465F 100%)',
      bubbleTint: 'rgba(158, 27, 50, 0.14)',
      icon: Store,
    },
    {
      role: 'service_buyer',
      kicker: 'Home Services Storefront',
      title: 'Continue as Service Buyer',
      description:
        'Book salon at home, AC servicing, deep cleaning, electricians, and repairs. Notifies nearest pros first and expands further automatically.',
      cta: 'Book Home Services',
      meta: 'Upfront Rate Cards · Expanding Nearby Radar · OTP Tracking',
      orbGradient: 'linear-gradient(135deg, #059669 0%, #34D399 100%)',
      bubbleTint: 'rgba(5, 150, 105, 0.15)',
      icon: Sparkles,
    },
    {
      role: 'service_supplier',
      kicker:
        newServiceAlertCount > 0
          ? `${newServiceAlertCount} Live Nearby Alerts`
          : 'Service & Delivery Partner Hub',
      title: 'Service Supplier & Delivery Boy',
      description:
        'Receive nearby home service alerts AND access the Delivery Boy dispatch desk (Packed → Picked → Taken → Delivered). Government Proof required.',
      cta: serviceProvider ? 'Open Partner & Delivery Hub' : 'Register as Supplier / Delivery Boy',
      meta: serviceProvider
        ? `${serviceProvider.businessName} · ${serviceProvider.city} (${serviceProvider.isOnline ? 'Online' : 'Offline'})`
        : 'Government Proof KYC · Nearby Job Radar · Delivery Boy Desk',
      orbGradient: 'linear-gradient(135deg, #D97706 0%, #F59E0B 100%)',
      bubbleTint: 'rgba(217, 119, 6, 0.15)',
      icon: BellRing,
    },
  ];

  if (canAccessEmployee) {
    roleCards.push({
      role: 'employee',
      kicker: 'Restricted Staff Portal',
      title: 'Continue as Employee',
      description:
        'Access your internal staff desk, monitor catalog & out-of-stock alerts, and run the internal Python AI model for URL updates.',
      cta: 'Open Employee Portal',
      meta: employeeRecord
        ? `${employeeRecord.roleTitle} · ${employeeRecord.department}`
        : 'Staff Operations · Catalog Monitor · Python AI Engine',
      orbGradient: 'linear-gradient(135deg, #334155 0%, #64748B 100%)',
      bubbleTint: 'rgba(51, 65, 85, 0.14)',
      icon: Briefcase,
    });
  }

  if (canAccessAdmin) {
    roleCards.push({
      role: 'admin',
      kicker: 'Executive Control',
      title: 'Continue as Admin',
      description:
        'Inspect earnings, track losses, grant admin/employee access, manage payroll, and train the internal Python AI engine.',
      cta: 'Open Admin Console',
      meta: 'Finance Ledger · Access Control · Python AI Engine',
      orbGradient: 'linear-gradient(135deg, #171514 0%, #44403C 100%)',
      bubbleTint: 'rgba(23, 21, 20, 0.12)',
      icon: ShieldCheck,
    });
  }

  const handleSwitch = async () => {
    setSwitching(true);
    try {
      await onSwitchAccount();
    } finally {
      setSwitching(false);
    }
  };

  return (
    <main className="min-h-[calc(100dvh-4rem)] max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 flex flex-col justify-center">
      <div className="mb-8 sm:mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E7E3DC]">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.12em] uppercase text-[#9E1B32] mb-2">
            Choose Your Workspace
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold text-[#171514] leading-tight text-balance">
            How would you like to continue, {displayName}?
          </h1>
          <p className="text-sm text-[#57524C] mt-2 truncate">
            Signed in as {firebaseUser.email || firebaseUser.displayName} · Select a workspace to
            load its dedicated D-Zone screen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canDismiss && currentRole && (
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-[#4A453F] hover:text-[#171514] bg-white border border-[#DCD5CA] hover:border-[#171514] transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Back</span>
            </button>
          )}
          <button
            type="button"
            disabled={switching}
            onClick={() => void handleSwitch()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-[#171514] bg-white border border-[#DCD5CA] hover:border-[#171514] transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>{switching ? 'Switching...' : 'Switch Google Account'}</span>
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-[#57524C] hover:text-[#9E1B32] bg-white border border-[#E7E3DC] transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
        {roleCards.map((card, index) => {
          const Icon = card.icon;
          const isCurrent = currentRole === card.role && canDismiss;

          return (
            <motion.button
              key={card.role}
              type="button"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.28,
                delay: index * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -4, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSelectRole(card.role)}
              className={`bubble-tile group text-left p-6 sm:p-7 flex flex-col justify-between min-h-[260px] border transition-colors cursor-pointer ${
                isCurrent
                  ? 'border-[#9E1B32] ring-1 ring-[#9E1B32]/25'
                  : 'border-[#E7E3DC] hover:border-[#171514]'
              }`}
              style={{
                background:
                  'linear-gradient(155deg, rgba(255,255,255,0.96) 0%, rgba(250,249,247,0.92) 100%)',
              }}
            >
              <span
                aria-hidden="true"
                className="bubble-orb-a"
                style={{ background: card.bubbleTint }}
              />
              <span
                aria-hidden="true"
                className="bubble-orb-b"
                style={{ background: card.bubbleTint }}
              />

              <div className="relative z-10">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div
                    className="bubble-icon-orb w-12 h-12 rounded-2xl flex items-center justify-center text-white"
                    style={{ background: card.orbGradient }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      card.role === 'service_supplier' && newServiceAlertCount > 0
                        ? 'text-[#9E1B32] font-semibold'
                        : 'text-[#6A625A]'
                    }`}
                  >
                    {isCurrent ? 'Active workspace' : card.kicker}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-semibold text-[#171514] leading-snug mb-2">
                  {card.title}
                </h2>
                <p className="text-sm text-[#57524C] leading-relaxed">{card.description}</p>
              </div>

              <div className="relative z-10 pt-5 mt-5 border-t border-[#EFECE6] space-y-2.5">
                <p className="text-xs text-[#6A625A] truncate">{card.meta}</p>
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#171514] group-hover:text-[#9E1B32] transition-colors">
                  <span>{card.cta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </main>
  );
}

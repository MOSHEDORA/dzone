import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Wrench,
} from 'lucide-react';
import type {
  SellerStore,
  ServiceProviderProfile,
  UserProfile,
  UserRole,
} from '../types';
import type { SyncedEmployeeRecord } from '../lib/pyModelClient';

interface RoleSelectorScreenProps {
  firebaseUser: User | null;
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
  onOpenAuth: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

interface RoleTheme {
  cardSurface: string;
  cardBorder: string;
  iconBg: string;
  accentText: string;
  dotBg: string;
  dividerBorder: string;
  ctaText: string;
}

interface RoleOption {
  role: UserRole;
  title: string;
  tagline: string;
  features: string[];
  statusNote: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresSignIn?: boolean;
  alertCount?: number;
  theme: RoleTheme;
}

type RoleCategoryId = 'customers' | 'partners' | 'internal';

interface RoleCategoryGroup {
  id: RoleCategoryId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  cardGradient: string;
  cardBorder: string;
  iconSurface: string;
  accentText: string;
  dividerBorder: string;
  roles: RoleOption[];
}

export const RoleSelectorScreen: React.FC<RoleSelectorScreenProps> = ({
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
  onOpenAuth,
  onSwitchAccount,
  onSignOut,
}) => {
  const [busyAction, setBusyAction] = useState<'switch' | 'signout' | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<RoleCategoryId | null>(null);

  const displayName =
    userProfile?.displayName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split('@')[0] ||
    'Guest';

  const groups: RoleCategoryGroup[] = [
    {
      id: 'customers',
      label: 'Shop & Book',
      description: 'Order products from local stores or book verified nearby specialists.',
      icon: ShoppingBag,
      cardGradient: 'bg-gradient-to-br from-[#FFF5F7] via-[#FFFFFF] to-[#FFF2EB]',
      cardBorder: 'border-[#F2CDD6] hover:border-[#9E1B32]',
      iconSurface: 'bg-gradient-to-br from-[#9E1B32] to-[#D9465F] text-white shadow-sm',
      accentText: 'text-[#9E1B32]',
      dividerBorder: 'border-[#F3DCE2]',
      roles: [
        {
          role: 'buyer',
          title: 'Product Buyer',
          tagline: 'Browse 12 departments, search nearby items with Python, and track orders.',
          features: [
            'Python Smart Product Search',
            'Kirana & Medicine List Upload',
            'Cart, Wishlist & Orders',
          ],
          statusNote: firebaseUser ? 'Synced bag & orders' : 'Explore now',
          icon: ShoppingBag,
          theme: {
            cardSurface: 'bg-gradient-to-br from-[#FFF5F7] via-white to-[#FFF8F3]',
            cardBorder: 'border-[#F2CDD6] hover:border-[#9E1B32]',
            iconBg: 'bg-gradient-to-br from-[#9E1B32] to-[#C92A49] text-white',
            accentText: 'text-[#9E1B32]',
            dotBg: 'bg-[#9E1B32]',
            dividerBorder: 'border-[#F4DFE4]',
            ctaText: 'text-[#9E1B32]',
          },
        },
        {
          role: 'service_buyer',
          title: 'Service Buyer',
          tagline:
            'Pick a service, enter your area or GPS, and find nearby verified technicians on map.',
          features: [
            '22 Local & Home Services',
            'Step-by-Step Python Matching',
            'Live Nearby Map & Booking',
          ],
          statusNote: 'Step-by-step booking',
          icon: Sparkles,
          theme: {
            cardSurface: 'bg-gradient-to-br from-[#FFF8EE] via-white to-[#FFF3E0]',
            cardBorder: 'border-[#F3D7B3] hover:border-[#C25E00]',
            iconBg: 'bg-gradient-to-br from-[#D97706] to-[#EA580C] text-white',
            accentText: 'text-[#B45309]',
            dotBg: 'bg-[#D97706]',
            dividerBorder: 'border-[#F5E3CC]',
            ctaText: 'text-[#B45309]',
          },
        },
      ],
    },
    {
      id: 'partners',
      label: 'Partner & Earn',
      description: 'Sell products from your shop or accept nearby service and delivery jobs.',
      icon: Store,
      cardGradient: 'bg-gradient-to-br from-[#ECFDF5] via-[#FFFFFF] to-[#F0FDFA]',
      cardBorder: 'border-[#BBEAD7] hover:border-[#047857]',
      iconSurface: 'bg-gradient-to-br from-[#047857] to-[#0D9488] text-white shadow-sm',
      accentText: 'text-[#047857]',
      dividerBorder: 'border-[#D5F2E6]',
      roles: [
        {
          role: 'seller',
          title: 'Product Seller',
          tagline: 'List catalog inventory, receive nearby customer alerts, and track payouts.',
          features: ['Storefront & Catalog', 'Nearby Order Alerts', 'Payouts & Gov KYC'],
          statusNote: sellerStore
            ? `${sellerStore.storeName} · ${sellerStore.gstVerified ? 'Verified' : sellerStore.city}`
            : firebaseUser
              ? 'Setup your store'
              : 'Sign in to open Seller Hub',
          icon: Store,
          requiresSignIn: true,
          theme: {
            cardSurface: 'bg-gradient-to-br from-[#ECFDF5] via-white to-[#F0FDF4]',
            cardBorder: 'border-[#BBEAD7] hover:border-[#047857]',
            iconBg: 'bg-gradient-to-br from-[#047857] to-[#10B981] text-white',
            accentText: 'text-[#047857]',
            dotBg: 'bg-[#059669]',
            dividerBorder: 'border-[#D8F3E8]',
            ctaText: 'text-[#047857]',
          },
        },
        {
          role: 'service_supplier',
          title: 'Service Supplier & Delivery Boy',
          tagline:
            'Apply in 1 step with Python Agent for Mobile/Laptop Tech, Kooli, Mechanic, Delivery & more.',
          features: [
            'Python Quick-Apply Agent',
            'Live Nearby Job Alerts',
            'Delivery Boy Dispatch Desk',
          ],
          statusNote: serviceProvider
            ? `${serviceProvider.businessName} · ${serviceProvider.isOnline ? 'Online' : 'Offline'}`
            : firebaseUser
              ? 'Apply as Partner'
              : 'Sign in to register',
          icon: Wrench,
          requiresSignIn: true,
          alertCount: newServiceAlertCount,
          theme: {
            cardSurface: 'bg-gradient-to-br from-[#EFF6FF] via-white to-[#ECFEFF]',
            cardBorder: 'border-[#BFDBFE] hover:border-[#0369A1]',
            iconBg: 'bg-gradient-to-br from-[#0369A1] to-[#0891B2] text-white',
            accentText: 'text-[#0369A1]',
            dotBg: 'bg-[#0284C7]',
            dividerBorder: 'border-[#DBEAFE]',
            ctaText: 'text-[#0369A1]',
          },
        },
      ],
    },
  ];

  if (canAccessEmployee || canAccessAdmin) {
    const staffRoles: RoleOption[] = [];
    if (canAccessEmployee) {
      staffRoles.push({
        role: 'employee',
        title: 'Employee Portal',
        tagline: 'Manage support tickets, delivery dispatches, KYC reviews, and operations.',
        features: [
          'Support & Assisted Orders',
          'Delivery Dispatch Board',
          'KYC & Python ML Desk',
        ],
        statusNote: employeeRecord
          ? `${employeeRecord.roleTitle} · ${employeeRecord.department}`
          : 'Authorized Staff',
        icon: Briefcase,
        requiresSignIn: true,
        theme: {
          cardSurface: 'bg-gradient-to-br from-[#EEF2FF] via-white to-[#F5F3FF]',
          cardBorder: 'border-[#C7D2FE] hover:border-[#4338CA]',
          iconBg: 'bg-gradient-to-br from-[#4338CA] to-[#6366F1] text-white',
          accentText: 'text-[#4338CA]',
          dotBg: 'bg-[#4F46E5]',
          dividerBorder: 'border-[#E0E7FF]',
          ctaText: 'text-[#4338CA]',
        },
      });
    }
    if (canAccessAdmin) {
      staffRoles.push({
        role: 'admin',
        title: 'Admin Console',
        tagline:
          'Platform governance, staff access, seller approvals, finance ledger, and Python ML.',
        features: [
          'Staff & Role Authorization',
          'KYC & Payout Governance',
          'Finance & Python ML Engine',
        ],
        statusNote: 'Authorized Admin',
        icon: ShieldCheck,
        requiresSignIn: true,
        theme: {
          cardSurface: 'bg-gradient-to-br from-[#FAF5FF] via-white to-[#FDF2F8]',
          cardBorder: 'border-[#DDD6FE] hover:border-[#7E22CE]',
          iconBg: 'bg-gradient-to-br from-[#6D28D9] to-[#9333EA] text-white',
          accentText: 'text-[#7E22CE]',
          dotBg: 'bg-[#7E22CE]',
          dividerBorder: 'border-[#EDE9FE]',
          ctaText: 'text-[#7E22CE]',
        },
      });
    }
    groups.push({
      id: 'internal',
      label: 'Internal Operations',
      description: 'Authorized D-Zone team workspaces for operations and governance.',
      icon: ShieldCheck,
      cardGradient: 'bg-gradient-to-br from-[#EEF2FF] via-[#FFFFFF] to-[#F5F3FF]',
      cardBorder: 'border-[#C7D2FE] hover:border-[#4338CA]',
      iconSurface: 'bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-white shadow-sm',
      accentText: 'text-[#4338CA]',
      dividerBorder: 'border-[#E0E7FF]',
      roles: staffRoles,
    });
  }

  const activeGroup = selectedCategory
    ? groups.find((g) => g.id === selectedCategory) || null
    : null;

  const handleSwitch = async () => {
    setBusyAction('switch');
    try {
      await onSwitchAccount();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    try {
      await onSignOut();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-gradient-to-br from-[#FFF7F5] via-[#FAF8F4] to-[#F0FAF7] px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
      {/* Subtle Ambient Color Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#FBCFE8]/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-[#A7F3D0]/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 w-96 h-96 rounded-full bg-[#FDE68A]/25 blur-3xl"
      />

      <div className="relative z-10 max-w-5xl mx-auto">
        {/* Vibrant Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E6DFD6]">
          <div className="max-w-2xl">
            <p
              className={`text-xs font-semibold uppercase tracking-[0.2em] ${
                activeGroup ? activeGroup.accentText : 'text-[#9E1B32]'
              }`}
            >
              {activeGroup ? `Step 2 · ${activeGroup.label}` : 'Step 1 · Choose Category'}
            </p>
            <h1 className="mt-2 font-serif text-3xl sm:text-4xl lg:text-[42px] font-medium tracking-tight text-[#171514] leading-[1.12]">
              {activeGroup
                ? `Choose a workspace in ${activeGroup.label}`
                : firebaseUser
                  ? `Welcome back, ${displayName}`
                  : 'How would you like to use D-Zone today?'}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#524B44] leading-relaxed">
              {activeGroup
                ? activeGroup.description
                : 'Pick a category below to open its roles and dedicated left-side menu.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {canDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="h-10 px-4 text-xs font-medium text-[#171514] bg-white/90 border border-[#DCD6CC] rounded-lg hover:border-[#171514] transition-colors"
              >
                Return to Workspace
              </button>
            )}
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  onClick={handleSwitch}
                  disabled={busyAction !== null}
                  className="h-10 px-3.5 text-xs font-medium text-[#3F3A34] bg-white/90 border border-[#DCD6CC] rounded-lg hover:border-[#171514] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${busyAction === 'switch' ? 'animate-spin' : ''}`}
                  />
                  Switch Account
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={busyAction !== null}
                  className="h-10 px-3.5 text-xs font-medium text-[#9E1B32] bg-[#FFF5F7] border border-[#F2CDD6] rounded-lg hover:bg-[#FFE8EE] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="h-10 px-4 text-xs font-medium text-white bg-gradient-to-r from-[#9E1B32] to-[#C92A49] rounded-lg hover:opacity-95 shadow-sm transition-opacity inline-flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>

        {/* SCREEN 1: COLORFUL CATEGORY CARDS ONLY (Shop & Book, Partner & Earn, Internal if authorized) */}
        {!activeGroup ? (
          <div className="mt-9">
            <div
              className={`grid grid-cols-1 gap-6 ${
                groups.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
              }`}
            >
              {groups.map((group) => {
                const GroupIcon = group.icon;
                const roleNamesPreview = group.roles.map((r) => r.title).join(' · ');
                const hasPartnerAlerts =
                  group.id === 'partners' && newServiceAlertCount > 0;

                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setSelectedCategory(group.id)}
                    className={`group text-left rounded-2xl border p-7 sm:p-8 transition-all duration-200 flex flex-col justify-between min-h-[250px] shadow-xs hover:shadow-lg hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/30 ${group.cardGradient} ${group.cardBorder}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-13 h-13 rounded-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${group.iconSurface}`}
                        >
                          <GroupIcon className="w-6 h-6" />
                        </div>
                        {hasPartnerAlerts && (
                          <span className="text-xs font-semibold text-[#9E1B32]">
                            {newServiceAlertCount} live alert
                            {newServiceAlertCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-6 font-serif text-2xl sm:text-[28px] font-medium text-[#171514]">
                        {group.label}
                      </h2>
                      <p className="mt-2.5 text-sm sm:text-[15px] text-[#4E4740] leading-relaxed">
                        {group.description}
                      </p>
                    </div>

                    <div
                      className={`mt-7 pt-4 border-t flex items-center justify-between gap-3 ${group.dividerBorder}`}
                    >
                      <span className="text-xs font-medium text-[#5C564E] truncate">
                        {roleNamesPreview}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${group.accentText}`}
                      >
                        Open
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {firebaseUser?.email && (
              <p className="mt-7 text-xs text-[#6E675F]">
                Signed in as {firebaseUser.email}
              </p>
            )}
          </div>
        ) : (
          /* SCREEN 2: COLORFUL ROLE CARDS INSIDE THE SELECTED CATEGORY */
          <div className="mt-7">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="h-10 px-4 rounded-lg bg-white/90 border border-[#DCD6CC] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-2 transition-colors shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Categories
              </button>

              {firebaseUser?.email && (
                <span className="text-xs text-[#6E675F] hidden sm:inline">
                  Signed in as {firebaseUser.email}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {activeGroup.roles.map((card) => {
                const Icon = card.icon;
                const isCurrent = currentRole === card.role && canDismiss;
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => onSelectRole(card.role)}
                    className={`group text-left rounded-2xl border p-6 sm:p-7 transition-all duration-200 flex flex-col justify-between shadow-xs hover:shadow-lg hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/30 ${
                      card.theme.cardSurface
                    } ${
                      isCurrent
                        ? 'border-[#9E1B32] ring-1 ring-[#9E1B32]/25'
                        : card.theme.cardBorder
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <div
                          className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105 ${card.theme.iconBg}`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-2">
                          {typeof card.alertCount === 'number' && card.alertCount > 0 && (
                            <span className="text-xs font-semibold text-[#9E1B32]">
                              {card.alertCount} new alert
                              {card.alertCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {isCurrent && (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${card.theme.accentText}`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              Active
                            </span>
                          )}
                        </div>
                      </div>

                      <h3 className="mt-5 font-serif text-2xl font-medium text-[#171514]">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm text-[#4E4740] leading-relaxed">
                        {card.tagline}
                      </p>

                      <ul
                        className={`mt-5 pt-4 border-t space-y-2 ${card.theme.dividerBorder}`}
                      >
                        {card.features.map((feat) => (
                          <li
                            key={feat}
                            className="text-xs text-[#4E4740] flex items-center gap-2.5"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${card.theme.dotBg}`}
                            />
                            {feat}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className={`mt-6 pt-4 border-t flex items-center justify-between gap-3 ${card.theme.dividerBorder}`}
                    >
                      <span className="text-xs font-medium text-[#6E675F] truncate">
                        {card.statusNote}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${card.theme.ctaText}`}
                      >
                        {card.requiresSignIn && !firebaseUser ? 'Sign In & Open' : 'Open'}
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Check,
  LogOut,
  Package,
  RefreshCw,
  Truck,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatINR, formatTimestamp } from '../lib/format';
import { formatAuthError } from '../lib/firebase';
import { cancelOrderByBuyer, saveUserProfile } from '../lib/storeService';
import type { Order, OrderStatus, UserProfile } from '../types';
import { GlossySurface, GlossyViewTransition } from './GlossySurface';
import { SmartImage } from './SmartImage';

interface BuyerAccountViewProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  orders: Order[];
  onOpenAuth: () => void;
  onOpenRolePicker: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (message: string) => void;
}

const TIMELINE_STEPS: OrderStatus[] = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];

const STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Order Placed',
  confirmed: 'Confirmed by Seller',
  packed: 'Packed & Quality Checked',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function BuyerAccountView({
  firebaseUser,
  userProfile,
  orders,
  onOpenAuth,
  onOpenRolePicker,
  onSwitchAccount,
  onSignOut,
  onNotify,
}: BuyerAccountViewProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'profile'>('orders');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName);
      setPhone(userProfile.phone);
      setAddressLine(userProfile.addressLine);
      setCity(userProfile.city);
      setPostalCode(userProfile.postalCode);
    } else if (firebaseUser) {
      setDisplayName(firebaseUser.displayName || '');
    }
  }, [userProfile, firebaseUser]);

  if (!firebaseUser) {
    return (
      <main className="max-w-[1140px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 text-center">
        <GlossySurface className="max-w-md mx-auto bg-white border border-[#E7E3DC] p-7 sm:p-10">
          <Package className="w-10 h-10 text-[#9E1B32] mx-auto mb-4 stroke-[1.4]" />
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#171514] mb-3">
            Track orders across every device
          </h1>
          <p className="text-sm text-[#57524C] leading-relaxed mb-6">
            Sign in with Google to view live order updates from sellers, manage delivery addresses,
            and sync your shopping history.
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={onOpenAuth}
            className="gloss-btn w-full sm:w-auto px-7 min-h-[46px] bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium cursor-pointer"
          >
            Sign In / Register
          </motion.button>
        </GlossySurface>
      </main>
    );
  }

  const handleSwitchBuyerAccount = async () => {
    setSwitchingAccount(true);
    try {
      await onSwitchAccount();
    } finally {
      setSwitchingAccount(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveUserProfile({
        uid: firebaseUser.uid,
        displayName,
        email:
          firebaseUser.email ||
          firebaseUser.providerData?.find((p) => p?.email)?.email ||
          userProfile?.email ||
          `member-${firebaseUser.uid.slice(0, 8)}@dzone.in`,
        phone,
        addressLine,
        city,
        postalCode,
        accountMode: userProfile?.accountMode || 'buyer',
        isNew: !userProfile,
      });
      onNotify('Profile & shipping address synced to Firebase.');
    } catch (err) {
      onNotify(formatAuthError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 lg:py-14">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 mb-7 sm:mb-8 border-b border-[#E7E3DC]">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#6A625A] mb-1 truncate">
            Buyer Account · {firebaseUser.email}
          </p>
          <h1 className="text-2xl sm:text-4xl font-semibold text-[#171514] truncate">
            {userProfile?.displayName || firebaseUser.displayName || 'Your Account'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onOpenRolePicker}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 text-xs sm:text-sm font-medium bg-[#171514] text-white hover:bg-[#9E1B32] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span>Switch Role</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={switchingAccount}
            onClick={() => void handleSwitchBuyerAccount()}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 text-xs sm:text-sm font-medium bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>{switchingAccount ? 'Switching...' : 'Switch Account'}</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => void onSignOut()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 text-xs sm:text-sm font-medium text-[#57524C] hover:text-[#9E1B32] border border-[#E7E3DC] bg-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </motion.button>
        </div>
      </div>

      {/* Glossy Spring Tabs */}
      <div className="flex items-center gap-2 mb-7 sm:mb-8 overflow-x-auto no-scrollbar">
        {[
          { id: 'orders' as const, label: `My Orders (${orders.length})`, icon: Package },
          { id: 'profile' as const, label: 'Profile & Delivery Address', icon: UserIcon },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'text-white'
                  : 'bg-[#F2EFE9] text-[#4A453F] hover:text-[#171514]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="buyer-tab-gloss"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 bg-[#171514]"
                />
              )}
              <Icon className="relative z-10 w-4 h-4 shrink-0" />
              <span className="relative z-10 tabular-nums">{tab.label}</span>
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'orders' ? (
          <GlossyViewTransition key="buyer-orders-tab" sweep={false}>
            {orders.length === 0 ? (
              <div className="bg-white border border-[#E7E3DC] py-14 sm:py-16 px-6 text-center">
                <Package className="w-10 h-10 text-[#C5BCB0] mx-auto mb-3 stroke-[1.4]" />
                <h2 className="text-2xl font-semibold text-[#171514] mb-2">No orders placed yet</h2>
                <p className="text-sm text-[#6A625A]">
                  Orders placed from any device appear here with real-time seller dispatch tracking.
                </p>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                {orders.map((order, index) => {
                  const stepIdx = TIMELINE_STEPS.indexOf(order.status);
                  const isCancelled = order.status === 'cancelled';

                  return (
                    <motion.div
                      key={order.orderId}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.2) }}
                    >
                      <GlossySurface className="bg-white border border-[#E7E3DC] p-4 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pb-4 mb-4 sm:mb-5 border-b border-[#F2EFE9] text-xs text-[#6A625A]">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono font-semibold text-[#171514]">
                              {order.orderNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Placed {formatTimestamp(order.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>Payment: {order.paymentMethod}</span>
                            {order.trackingCode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-mono text-[#171514]">
                                  <Truck className="w-3.5 h-3.5 text-[#9E1B32]" />
                                  AWB: {order.trackingCode}
                                </span>
                              </>
                            )}
                          </div>
                          <span
                            className={`font-semibold ${
                              isCancelled
                                ? 'text-[#DC2626]'
                                : order.status === 'delivered'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#9E1B32]'
                            }`}
                          >
                            {STATUS_LABELS[order.status]}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-4 sm:gap-5">
                          <div className="w-20 h-26 bg-[#F4F0EA] shrink-0 overflow-hidden">
                            <SmartImage
                              src={order.productImage}
                              alt={order.productTitle}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="text-base font-semibold text-[#171514]">
                                  {order.productTitle}
                                </h3>
                                <p className="text-xs text-[#6A625A] mt-1">
                                  Sold by {order.storeName} · Option {order.size} · Qty{' '}
                                  {order.quantity}
                                </p>
                                <p className="text-xs text-[#6A625A] mt-1 leading-relaxed">
                                  Deliver to: {order.buyerName}, {order.shippingAddress},{' '}
                                  {order.shippingCity} {order.shippingPostalCode}
                                </p>
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F4F0EA]">
                                <p className="text-base font-semibold font-mono tabular-nums text-[#171514]">
                                  {formatINR(order.totalAmount)}
                                </p>
                                {order.status === 'placed' && (
                                  <button
                                    type="button"
                                    disabled={cancellingId === order.orderId}
                                    onClick={async () => {
                                      setCancellingId(order.orderId);
                                      try {
                                        await cancelOrderByBuyer(order.orderId);
                                        onNotify(`Order ${order.orderNumber} cancelled.`);
                                      } finally {
                                        setCancellingId(null);
                                      }
                                    }}
                                    className="min-h-[36px] inline-flex items-center gap-1 text-xs text-[#DC2626] hover:underline cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>
                                      {cancellingId === order.orderId
                                        ? 'Cancelling...'
                                        : 'Cancel Order'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Real-time Fulfillment Progress Bar */}
                            {!isCancelled && (
                              <div className="grid grid-cols-5 gap-1.5 sm:gap-2 mt-5 pt-4 border-t border-[#F4F0EA]">
                                {TIMELINE_STEPS.map((st, idx) => {
                                  const reached = idx <= stepIdx;
                                  return (
                                    <div key={st} className="space-y-1.5">
                                      <div className="h-1.5 w-full bg-[#EAE5DD] overflow-hidden">
                                        <motion.div
                                          initial={{ scaleX: 0 }}
                                          animate={{ scaleX: reached ? 1 : 0 }}
                                          transition={{
                                            duration: 0.4,
                                            delay: idx * 0.05,
                                            ease: [0.16, 1, 0.3, 1],
                                          }}
                                          className="h-full w-full origin-left bg-[#9E1B32]"
                                        />
                                      </div>
                                      <p
                                        className={`text-[10px] sm:text-[11px] capitalize truncate ${
                                          reached
                                            ? 'text-[#171514] font-medium'
                                            : 'text-[#9B9389]'
                                        }`}
                                      >
                                        {st}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </GlossySurface>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </GlossyViewTransition>
        ) : (
          <GlossyViewTransition key="buyer-profile-tab" sweep={false}>
            <form
              onSubmit={handleSaveProfile}
              className="max-w-2xl bg-white border border-[#E7E3DC] p-5 sm:p-8 space-y-5"
            >
              <div>
                <h2 className="text-2xl font-semibold text-[#171514]">
                  Synced Personal &amp; Delivery Details
                </h2>
                <p className="text-xs text-[#6A625A] mt-1">
                  Changes saved here automatically pre-fill Express Checkout on all your devices.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    maxLength={24}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                  Shipping Address
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">City</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    PIN Code
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                </div>
              </div>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                disabled={saving}
                className="gloss-btn w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'Syncing...' : 'Save Changes'}</span>
              </motion.button>
            </form>
          </GlossyViewTransition>
        )}
      </AnimatePresence>
    </main>
  );
}

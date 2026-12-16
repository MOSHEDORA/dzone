import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Bike,
  Check,
  CheckCircle2,
  HeartPulse,
  LogOut,
  MessageSquare,
  Package,
  RefreshCw,
  RotateCcw,
  ShoppingBasket,
  Star,
  Truck,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchDeliveryDispatches,
  fetchOrderCancellations,
  fetchReturnRequests,
  fetchReviews,
  recordOrderCancellation,
} from '../lib/commerceOpsClient';
import { formatINR, formatTimestamp } from '../lib/format';
import { formatAuthError } from '../lib/firebase';
import { fetchGeoBroadcasts } from '../lib/geoDispatchClient';
import { cancelOrderByBuyer, saveUserProfile } from '../lib/storeService';
import { fetchAssistedOrders } from '../lib/supportClient';
import type {
  AssistedOrderRecord,
  AssistedOrderStatus,
  CustomerReview,
  DeliveryDispatchRecord,
  GeoVendorBroadcast,
  Order,
  OrderCancellationRecord,
  OrderStatus,
  PaymentMethod,
  ReturnReplacementRequest,
  ReturnRequestStatus,
  UserProfile,
} from '../types';
import { CancelOrderModal } from './CancelOrderModal';
import { GeoBroadcastRadarCard } from './GeoBroadcastRadarCard';
import { GlossySurface, GlossyViewTransition } from './GlossySurface';
import { ReturnReplaceModal } from './ReturnReplaceModal';
import { SmartImage } from './SmartImage';
import { WriteReviewModal } from './WriteReviewModal';
import {
  readPersistedWorkspaceTab,
  writePersistedWorkspaceTab,
} from '../lib/sessionState';

interface BuyerAccountViewProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  orders: Order[];
  onOpenAuth: () => void;
  onOpenRolePicker: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (message: string) => void;
  onReviewPosted?: () => void;
}

const TIMELINE_STEPS: OrderStatus[] = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];

const STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Order Placed',
  confirmed: 'Confirmed by Seller',
  packed: 'Packed · Handed to Delivery Boy',
  shipped: 'Taken · Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const ASSISTED_TIMELINE_STEPS: AssistedOrderStatus[] = [
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
];

const ASSISTED_STATUS_LABELS: Record<AssistedOrderStatus, string> = {
  placed: 'Placed by Support',
  confirmed: 'Confirmed',
  packed: 'Packed',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  requested: 'Requested · Awaiting Seller Review',
  approved: 'Approved by Seller',
  pickup_scheduled: 'Pickup Scheduled with Delivery Boy',
  picked_up: 'Picked Up by Delivery Boy',
  replacement_packed: 'Replacement Packed · Ready for Rider',
  replacement_out_for_delivery: 'Replacement Out for Delivery',
  completed: 'Completed',
  rejected: 'Declined',
};

function formatIsoDate(iso?: string | null): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function resolveEffectiveOrderStatus(
  order: Order,
  dispatch?: DeliveryDispatchRecord
): OrderStatus {
  if (order.status === 'cancelled' || order.status === 'delivered') return order.status;
  if (!dispatch) return order.status;
  if (dispatch.stage === 'delivered') return 'delivered';
  if (dispatch.stage === 'taken') return 'shipped';
  return order.status;
}

export function BuyerAccountView({
  firebaseUser,
  userProfile,
  orders,
  onOpenAuth,
  onOpenRolePicker,
  onSwitchAccount,
  onSignOut,
  onNotify,
  onReviewPosted,
}: BuyerAccountViewProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'returns' | 'profile'>(() => {
    const saved = readPersistedWorkspaceTab('buyerAccountTab');
    if (saved === 'orders' || saved === 'returns' || saved === 'profile') {
      return saved;
    }
    return 'orders';
  });
  useEffect(() => {
    writePersistedWorkspaceTab('buyerAccountTab', activeTab);
  }, [activeTab]);
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  // Synced backend operational records
  const [assistedOrders, setAssistedOrders] = useState<AssistedOrderRecord[]>([]);
  const [dispatches, setDispatches] = useState<DeliveryDispatchRecord[]>([]);
  const [cancellations, setCancellations] = useState<OrderCancellationRecord[]>([]);
  const [myReviews, setMyReviews] = useState<CustomerReview[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnReplacementRequest[]>([]);
  const [orderBroadcasts, setOrderBroadcasts] = useState<GeoVendorBroadcast[]>([]);
  const [loadingSynced, setLoadingSynced] = useState(false);

  // Active Modals
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{
    orderId: string;
    orderNumber: string;
    productId: string;
    productTitle: string;
    sellerId: string;
    storeName: string;
    orderOutcome: 'delivered' | 'cancelled';
    recordedCancelReason?: string;
  } | null>(null);
  const [returnTarget, setReturnTarget] = useState<{
    orderSource: 'marketplace' | 'assisted';
    orderId: string;
    orderNumber: string;
    productId: string;
    productTitle: string;
    productImage: string;
    size: string;
    quantity: number;
    refundAmount: number;
    paymentMethod?: PaymentMethod;
    sellerId: string;
    storeName: string;
    buyerName: string;
    buyerPhone: string;
    shippingAddress: string;
    shippingCity: string;
    shippingPostalCode: string;
  } | null>(null);

  const loadSyncedData = useCallback(
    async (silent = false) => {
      if (!firebaseUser) {
        setAssistedOrders([]);
        setDispatches([]);
        setCancellations([]);
        setMyReviews([]);
        setReturnRequests([]);
        return;
      }
      if (!silent) setLoadingSynced(true);
      try {
        const [assisted, disp, cancels, revs, rets, geoBcasts] = await Promise.all([
          fetchAssistedOrders('mine').catch(() => [] as AssistedOrderRecord[]),
          fetchDeliveryDispatches('buyer').catch(() => [] as DeliveryDispatchRecord[]),
          fetchOrderCancellations('buyer').catch(() => [] as OrderCancellationRecord[]),
          fetchReviews({ buyerId: firebaseUser.uid }).catch(() => [] as CustomerReview[]),
          fetchReturnRequests('buyer').catch(() => [] as ReturnReplacementRequest[]),
          fetchGeoBroadcasts('buyer', 'order').catch(() => [] as GeoVendorBroadcast[]),
        ]);
        setAssistedOrders(assisted);
        setDispatches(disp);
        setCancellations(cancels);
        setMyReviews(revs);
        setReturnRequests(rets);
        setOrderBroadcasts(geoBcasts);
      } finally {
        if (!silent) setLoadingSynced(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    void loadSyncedData();
  }, [loadSyncedData]);

  // Poll live updates every 8s while buyer has active orders or active return/refund requests
  const hasActiveOps =
    orders.some((o) => o.status !== 'delivered' && o.status !== 'cancelled') ||
    assistedOrders.some((a) => a.status !== 'delivered' && a.status !== 'cancelled') ||
    returnRequests.some((r) => r.status !== 'completed' && r.status !== 'rejected');

  useEffect(() => {
    if (!firebaseUser || !hasActiveOps) return;
    const timer = window.setInterval(() => {
      void loadSyncedData(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, hasActiveOps, loadSyncedData]);

  // Poll live expanding-radius order broadcasts every 6s while any order is still searching nearby vendors
  const hasSearchingOrderBroadcast = orderBroadcasts.some((b) => b.status === 'searching');
  useEffect(() => {
    if (!firebaseUser || !hasSearchingOrderBroadcast) return;
    const timer = window.setInterval(() => {
      void fetchGeoBroadcasts('buyer', 'order')
        .then((list) => setOrderBroadcasts(list))
        .catch(() => {});
    }, 6000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, hasSearchingOrderBroadcast]);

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

  const dispatchByOrderId = useMemo(() => {
    const map: Record<string, DeliveryDispatchRecord> = {};
    for (const d of dispatches) {
      if (d.sourceType === 'marketplace') {
        map[d.orderId] = d;
      }
    }
    return map;
  }, [dispatches]);

  const dispatchById = useMemo(() => {
    const map: Record<string, DeliveryDispatchRecord> = {};
    for (const d of dispatches) {
      map[d.dispatchId] = d;
    }
    return map;
  }, [dispatches]);

  const cancellationByOrderId = useMemo(() => {
    const map: Record<string, OrderCancellationRecord> = {};
    for (const c of cancellations) {
      map[c.orderId] = c;
    }
    return map;
  }, [cancellations]);

  const reviewByOrderId = useMemo(() => {
    const map: Record<string, CustomerReview> = {};
    for (const r of myReviews) {
      map[r.orderId] = r;
    }
    return map;
  }, [myReviews]);

  const returnByOrderId = useMemo(() => {
    const map: Record<string, ReturnReplacementRequest> = {};
    for (const r of returnRequests) {
      if (r.status === 'rejected') continue;
      if (!map[r.orderId]) {
        map[r.orderId] = r;
      }
    }
    return map;
  }, [returnRequests]);

  const rejectedReturnByOrderId = useMemo(() => {
    const map: Record<string, ReturnReplacementRequest> = {};
    for (const r of returnRequests) {
      if (r.status === 'rejected' && !map[r.orderId]) {
        map[r.orderId] = r;
      }
    }
    return map;
  }, [returnRequests]);

  const broadcastByOrderId = useMemo(() => {
    const map: Record<string, GeoVendorBroadcast> = {};
    for (const b of orderBroadcasts) {
      map[b.referenceId] = b;
    }
    return map;
  }, [orderBroadcasts]);

  if (!firebaseUser) {
    return (
      <main className="max-w-[1140px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 text-center">
        <GlossySurface className="max-w-md mx-auto bg-white border border-[#E7E3DC] p-7 sm:p-10">
          <Package className="w-10 h-10 text-[#9E1B32] mx-auto mb-4 stroke-[1.4]" />
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#171514] mb-3">
            Track orders across every device
          </h1>
          <p className="text-sm text-[#57524C] leading-relaxed mb-6">
            Sign in with Google to view live Delivery Boy updates, write verified reviews, request
            refunds or replacements, and sync your shopping history.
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

  const handleConfirmBuyerCancel = async (reasonCategory: string, reasonDetail: string) => {
    if (!cancelTarget) return;
    setSubmittingCancel(true);
    try {
      const savedCancel = await recordOrderCancellation({
        orderId: cancelTarget.orderId,
        orderNumber: cancelTarget.orderNumber,
        productId: cancelTarget.productId,
        productTitle: cancelTarget.productTitle,
        sellerId: cancelTarget.sellerId,
        storeName: cancelTarget.storeName,
        buyerId: cancelTarget.buyerId,
        buyerName: cancelTarget.buyerName,
        cancelledBy: 'buyer',
        reasonCategory,
        reasonDetail,
      });
      await cancelOrderByBuyer(cancelTarget.orderId);
      setCancellations((prev) => [savedCancel, ...prev.filter((c) => c.orderId !== cancelTarget.orderId)]);
      onNotify(`Order ${cancelTarget.orderNumber} cancelled. Reason recorded.`);
      setCancelTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setSubmittingCancel(false);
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
      <div className="flex items-center justify-between gap-3 mb-7 sm:mb-8">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'orders' as const,
              label: `My Orders (${orders.length + assistedOrders.length})`,
              icon: Package,
            },
            {
              id: 'returns' as const,
              label: `Refunds & Replacements (${returnRequests.length})`,
              icon: RotateCcw,
            },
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

        {activeTab !== 'profile' && (
          <button
            type="button"
            disabled={loadingSynced}
            onClick={() => void loadSyncedData()}
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 border border-[#DCD5CA] bg-white text-xs font-medium text-[#57524C] hover:text-[#171514] hover:border-[#171514] cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSynced ? 'animate-spin' : ''}`} />
            <span>Sync Live Status</span>
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'orders' ? (
          <GlossyViewTransition key="buyer-orders-tab" sweep={false}>
            {orders.length === 0 && assistedOrders.length === 0 ? (
              <div className="bg-white border border-[#E7E3DC] py-14 sm:py-16 px-6 text-center">
                <Package className="w-10 h-10 text-[#C5BCB0] mx-auto mb-3 stroke-[1.4]" />
                <h2 className="text-2xl font-semibold text-[#171514] mb-2">No orders placed yet</h2>
                <p className="text-sm text-[#6A625A]">
                  Orders placed directly or confirmed via Medicine &amp; Kirana Support appear here
                  with live Delivery Boy tracking, reviews, and refund/replacement actions.
                </p>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                {assistedOrders.length > 0 && (
                  <div className="space-y-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9E1B32]">
                      Medicine &amp; Kirana Support-Confirmed Orders ({assistedOrders.length})
                    </p>

                    {assistedOrders.map((aOrder, index) => {
                      const stepIdx = ASSISTED_TIMELINE_STEPS.indexOf(aOrder.status);
                      const isCancelled = aOrder.status === 'cancelled';
                      const isMedicine = aOrder.desk === 'medicines';
                      const activeReturn = returnByOrderId[aOrder.orderId];

                      return (
                        <motion.div
                          key={aOrder.orderId}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.2) }}
                        >
                          <GlossySurface className="bg-white border border-[#E7E3DC] p-4 sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pb-4 mb-4 border-b border-[#F2EFE9] text-xs text-[#6A625A]">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="font-mono font-semibold text-[#171514]">
                                  {aOrder.orderNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#9E1B32] font-medium">
                                  {isMedicine ? (
                                    <HeartPulse className="w-3.5 h-3.5" />
                                  ) : (
                                    <ShoppingBasket className="w-3.5 h-3.5" />
                                  )}
                                  {isMedicine
                                    ? 'Pharmacy & Medicines Desk'
                                    : 'Kirana & Groceries Desk'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Placed {formatIsoDate(aOrder.createdAt)}</span>
                                <span aria-hidden="true">·</span>
                                <span>Payment: {aOrder.paymentMethod}</span>
                                {aOrder.trackingCode && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-mono text-[#171514]">
                                      <Truck className="w-3.5 h-3.5 text-[#9E1B32]" />
                                      Ref: {aOrder.trackingCode}
                                    </span>
                                  </>
                                )}
                              </div>
                              <span
                                className={`font-semibold ${
                                  isCancelled
                                    ? 'text-[#DC2626]'
                                    : aOrder.status === 'delivered'
                                      ? 'text-[#16A34A]'
                                      : 'text-[#9E1B32]'
                                }`}
                              >
                                {ASSISTED_STATUS_LABELS[aOrder.status]}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="flex-1 min-w-0 space-y-2.5">
                                <div className="divide-y divide-[#F2EFE9] border border-[#EFECE6] bg-[#FAF9F7]">
                                  {aOrder.items.map((item, i) => (
                                    <div
                                      key={item.itemId || `${aOrder.orderId}-item-${i}`}
                                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-medium text-[#171514]">
                                          {item.title}
                                        </span>
                                        {item.brandOrPack && (
                                          <span className="text-[#6A625A]">
                                            {' '}
                                            · {item.brandOrPack}
                                          </span>
                                        )}
                                        <span className="text-[#6A625A]">
                                          {' '}
                                          × {item.quantity}
                                        </span>
                                      </div>
                                      <span className="font-mono tabular-nums text-[#171514] shrink-0">
                                        {formatINR(item.lineTotal)}
                                      </span>
                                    </div>
                                  ))}
                                </div>

                                <p className="text-xs text-[#6A625A] leading-relaxed">
                                  Deliver to: {aOrder.customerName} ({aOrder.customerPhone}),{' '}
                                  {aOrder.shippingAddress}, {aOrder.shippingCity}{' '}
                                  {aOrder.shippingPostalCode}
                                </p>
                                <p className="text-[11px] text-[#8A8178]">
                                  Confirmed &amp; placed by {aOrder.placedByName} · Ticket{' '}
                                  <span className="font-mono">{aOrder.ticketNumber}</span>
                                  {aOrder.fulfillmentNotes ? ` · ${aOrder.fulfillmentNotes}` : ''}
                                </p>

                                {!isCancelled &&
                                  (broadcastByOrderId[aOrder.orderId] ||
                                    broadcastByOrderId[aOrder.ticketId]) && (
                                    <div className="pt-2">
                                      <GeoBroadcastRadarCard
                                        broadcast={
                                          broadcastByOrderId[aOrder.orderId] ||
                                          broadcastByOrderId[aOrder.ticketId]
                                        }
                                        onUpdated={(updated) =>
                                          setOrderBroadcasts((prev) =>
                                            prev.map((b) =>
                                              b.broadcastId === updated.broadcastId ? updated : b
                                            )
                                          )
                                        }
                                        onNotify={onNotify}
                                      />
                                    </div>
                                  )}
                              </div>

                              <div className="sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F4F0EA] space-y-2">
                                <div>
                                  <p className="text-[11px] text-[#6A625A]">
                                    Subtotal {formatINR(aOrder.subtotal)}
                                    {aOrder.deliveryFee > 0
                                      ? ` + Delivery ${formatINR(aOrder.deliveryFee)}`
                                      : ' · Free Delivery'}
                                  </p>
                                  <p className="text-base font-semibold font-mono tabular-nums text-[#171514] mt-0.5">
                                    {formatINR(aOrder.totalAmount)}
                                  </p>
                                </div>

                                {aOrder.status === 'delivered' && !activeReturn && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReturnTarget({
                                        orderSource: 'assisted',
                                        orderId: aOrder.orderId,
                                        orderNumber: aOrder.orderNumber,
                                        productId: aOrder.items[0]?.productId || aOrder.orderId,
                                        productTitle:
                                          aOrder.items.length === 1
                                            ? aOrder.items[0].title
                                            : `${aOrder.items[0]?.title || 'Order'} + ${aOrder.items.length - 1} items`,
                                        productImage: '',
                                        size: 'Standard',
                                        quantity: aOrder.items.reduce((s, it) => s + it.quantity, 0),
                                        refundAmount: aOrder.totalAmount,
                                        paymentMethod: aOrder.paymentMethod,
                                        sellerId: `desk_${aOrder.desk}`,
                                        storeName: isMedicine
                                          ? 'D-Zone Pharmacy Desk'
                                          : 'D-Zone Kirana & Groceries Desk',
                                        buyerName: aOrder.customerName,
                                        buyerPhone: aOrder.customerPhone,
                                        shippingAddress: aOrder.shippingAddress,
                                        shippingCity: aOrder.shippingCity,
                                        shippingPostalCode: aOrder.shippingPostalCode,
                                      })
                                    }
                                    className="min-h-[36px] px-3 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Refund / Replace</span>
                                  </button>
                                )}

                                {activeReturn && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('returns')}
                                    className="text-xs font-medium text-[#9E1B32] hover:underline cursor-pointer"
                                  >
                                    {activeReturn.requestNumber} ·{' '}
                                    {RETURN_STATUS_LABELS[activeReturn.status]}
                                  </button>
                                )}
                              </div>
                            </div>

                            {!isCancelled && (
                              <div className="grid grid-cols-5 gap-1.5 sm:gap-2 mt-5 pt-4 border-t border-[#F4F0EA]">
                                {ASSISTED_TIMELINE_STEPS.map((st, idx) => {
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
                                        className={`text-[10px] sm:text-[11px] truncate ${
                                          reached
                                            ? 'text-[#171514] font-medium'
                                            : 'text-[#9B9389]'
                                        }`}
                                      >
                                        {ASSISTED_STATUS_LABELS[st]}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </GlossySurface>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {orders.length > 0 && assistedOrders.length > 0 && (
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6A625A] pt-2">
                    Marketplace Storefront Orders ({orders.length})
                  </p>
                )}

                {orders.map((order, index) => {
                  const dispatch = dispatchByOrderId[order.orderId];
                  const effectiveStatus = resolveEffectiveOrderStatus(order, dispatch);
                  const stepIdx = TIMELINE_STEPS.indexOf(effectiveStatus);
                  const isCancelled = effectiveStatus === 'cancelled';
                  const isDelivered = effectiveStatus === 'delivered';
                  const cancelRecord = cancellationByOrderId[order.orderId];
                  const existingReview = reviewByOrderId[order.orderId];
                  const activeReturn = returnByOrderId[order.orderId];
                  const rejectedReturn = rejectedReturnByOrderId[order.orderId];
                  const effectiveTracking = dispatch?.trackingCode || order.trackingCode;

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
                            {effectiveTracking && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-mono text-[#171514]">
                                  <Truck className="w-3.5 h-3.5 text-[#9E1B32]" />
                                  Ref: {effectiveTracking}
                                </span>
                              </>
                            )}
                          </div>
                          <span
                            className={`font-semibold ${
                              isCancelled
                                ? 'text-[#DC2626]'
                                : isDelivered
                                  ? 'text-[#16A34A]'
                                  : 'text-[#9E1B32]'
                            }`}
                          >
                            {STATUS_LABELS[effectiveStatus]}
                          </span>
                        </div>

                        {!isCancelled && !isDelivered && broadcastByOrderId[order.orderId] && (
                          <div className="mb-4">
                            <GeoBroadcastRadarCard
                              broadcast={broadcastByOrderId[order.orderId]}
                              onUpdated={(updated) =>
                                setOrderBroadcasts((prev) =>
                                  prev.map((b) =>
                                    b.broadcastId === updated.broadcastId ? updated : b
                                  )
                                )
                              }
                              onNotify={onNotify}
                            />
                          </div>
                        )}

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

                                {/* Live Delivery Boy Handover Updates */}
                                {dispatch && (
                                  <p className="text-xs text-[#4A453F] mt-1.5 inline-flex flex-wrap items-center gap-1.5">
                                    <Bike className="w-3.5 h-3.5 text-[#9E1B32] shrink-0" />
                                    <span>
                                      Delivery Boy:{' '}
                                      <strong>
                                        {dispatch.deliveryBoyName || 'Assigned at Seller Hub'}
                                      </strong>
                                      {' · '}
                                      {dispatch.stage === 'ready_for_pickup'
                                        ? 'Packed & awaiting rider pickup'
                                        : dispatch.stage === 'picked'
                                          ? `Picked from seller (${formatIsoDate(dispatch.pickedAt)})`
                                          : dispatch.stage === 'taken'
                                            ? `Taken for delivery (${formatIsoDate(dispatch.takenAt)})`
                                            : `Delivered (${formatIsoDate(dispatch.deliveredAt)})`}
                                      {dispatch.deliveryNote ? ` · ${dispatch.deliveryNote}` : ''}
                                    </span>
                                  </p>
                                )}

                                {/* Recorded Cancellation Reason */}
                                {isCancelled && cancelRecord && (
                                  <div className="mt-2.5 bg-[#FAF6F0] border border-[#E7E3DC] px-3 py-2 text-xs text-[#4A453F]">
                                    <span className="font-semibold text-[#DC2626]">
                                      Cancelled by{' '}
                                      {cancelRecord.cancelledBy === 'seller' ? 'Seller' : 'Buyer'}:
                                    </span>{' '}
                                    {cancelRecord.reasonCategory} — {cancelRecord.reasonDetail}
                                  </div>
                                )}
                              </div>

                              <div className="flex sm:flex-col items-start sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F4F0EA] shrink-0">
                                <p className="text-base font-semibold font-mono tabular-nums text-[#171514]">
                                  {formatINR(order.totalAmount)}
                                </p>

                                <div className="flex flex-wrap items-center sm:justify-end gap-2">
                                  {effectiveStatus === 'placed' && (
                                    <button
                                      type="button"
                                      onClick={() => setCancelTarget(order)}
                                      className="min-h-[36px] px-3 border border-[#DCD5CA] hover:border-[#DC2626] inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Cancel Order</span>
                                    </button>
                                  )}

                                  {(isDelivered || isCancelled) && !existingReview && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReviewTarget({
                                          orderId: order.orderId,
                                          orderNumber: order.orderNumber,
                                          productId: order.productId,
                                          productTitle: order.productTitle,
                                          sellerId: order.sellerId,
                                          storeName: order.storeName,
                                          orderOutcome: isCancelled ? 'cancelled' : 'delivered',
                                          recordedCancelReason: cancelRecord
                                            ? `${cancelRecord.reasonCategory}: ${cancelRecord.reasonDetail}`
                                            : undefined,
                                        })
                                      }
                                      className="min-h-[36px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <Star className="w-3.5 h-3.5" />
                                      <span>Write Review</span>
                                    </button>
                                  )}

                                  {isDelivered && !activeReturn && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReturnTarget({
                                          orderSource: 'marketplace',
                                          orderId: order.orderId,
                                          orderNumber: order.orderNumber,
                                          productId: order.productId,
                                          productTitle: order.productTitle,
                                          productImage: order.productImage,
                                          size: order.size,
                                          quantity: order.quantity,
                                          refundAmount: order.totalAmount,
                                          paymentMethod: order.paymentMethod,
                                          sellerId: order.sellerId,
                                          storeName: order.storeName,
                                          buyerName: order.buyerName,
                                          buyerPhone: order.buyerPhone,
                                          shippingAddress: order.shippingAddress,
                                          shippingCity: order.shippingCity,
                                          shippingPostalCode: order.shippingPostalCode,
                                        })
                                      }
                                      className="min-h-[36px] px-3 border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>{rejectedReturn ? 'Retry Refund / Replace' : 'Refund / Replace'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Active Refund/Replacement Summary */}
                            {activeReturn && (
                              <div className="mt-3 bg-[#FAF9F7] border border-[#E7E3DC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div>
                                  <span className="font-mono font-semibold text-[#171514]">
                                    {activeReturn.requestNumber}
                                  </span>{' '}
                                  ·{' '}
                                  <span className="capitalize font-medium text-[#9E1B32]">
                                    {activeReturn.type} Order
                                  </span>{' '}
                                  · {RETURN_STATUS_LABELS[activeReturn.status]}
                                  {activeReturn.refundStatus === 'processed' &&
                                    activeReturn.refundReference && (
                                      <span className="text-[#16A34A] font-medium">
                                        {' '}
                                        · Refund Ref: {activeReturn.refundReference}
                                      </span>
                                    )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('returns')}
                                  className="text-[#9E1B32] font-medium hover:underline cursor-pointer"
                                >
                                  Track Request →
                                </button>
                              </div>
                            )}

                            {!activeReturn && rejectedReturn && (
                              <div className="mt-3 bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#991B1B]">
                                <span>
                                  Previous request{' '}
                                  <strong className="font-mono">
                                    {rejectedReturn.requestNumber}
                                  </strong>{' '}
                                  declined
                                  {rejectedReturn.resolutionNote
                                    ? `: ${rejectedReturn.resolutionNote}`
                                    : '.'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('returns')}
                                  className="font-medium underline cursor-pointer"
                                >
                                  View History
                                </button>
                              </div>
                            )}

                            {/* Submitted Review + Auto-Reply Comment Preview */}
                            {existingReview && (
                              <div className="mt-3 bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#171514]">
                                    <MessageSquare className="w-3.5 h-3.5 text-[#9E1B32]" />
                                    Your Review ·{' '}
                                    <span className="text-[#D97706] font-mono tabular-nums">
                                      {'★'.repeat(existingReview.rating)}
                                      {'☆'.repeat(5 - existingReview.rating)} ({existingReview.rating}
                                      /5)
                                    </span>
                                  </span>
                                  <span className="text-[11px] text-[#6A625A]">
                                    {formatIsoDate(existingReview.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[#4A453F] leading-relaxed">
                                  <strong className="text-[#171514]">{existingReview.title}:</strong>{' '}
                                  {existingReview.comment}
                                </p>
                                {existingReview.comments.length > 0 && (
                                  <div className="pt-2 border-t border-[#EFECE6] space-y-1.5">
                                    {existingReview.comments.map((cmt) => (
                                      <div
                                        key={cmt.commentId}
                                        className="bg-white border border-[#EAE5DD] px-3 py-2 text-xs"
                                      >
                                        <p className="font-semibold text-[#171514]">
                                          {cmt.authorName}
                                          {cmt.isAutoReply && (
                                            <span className="text-[#9E1B32] font-medium">
                                              {' '}
                                              · Auto-Reply from Cancellation Reason
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[#4A453F] mt-0.5 leading-relaxed">
                                          {cmt.body}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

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
                                          className={`h-full w-full origin-left ${
                                            isDelivered ? 'bg-[#16A34A]' : 'bg-[#9E1B32]'
                                          }`}
                                        />
                                      </div>
                                      <p
                                        className={`text-[10px] sm:text-[11px] capitalize truncate ${
                                          reached
                                            ? 'text-[#171514] font-medium'
                                            : 'text-[#9B9389]'
                                        }`}
                                      >
                                        {st === 'shipped' ? 'Taken / Out' : st}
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
        ) : activeTab === 'returns' ? (
          <GlossyViewTransition key="buyer-returns-tab" sweep={false}>
            {returnRequests.length === 0 ? (
              <div className="bg-white border border-[#E7E3DC] py-14 sm:py-16 px-6 text-center">
                <RotateCcw className="w-10 h-10 text-[#C5BCB0] mx-auto mb-3 stroke-[1.4]" />
                <h2 className="text-2xl font-semibold text-[#171514] mb-2">
                  No refund or replacement orders yet
                </h2>
                <p className="text-sm text-[#6A625A]">
                  You can request a Refund or Replacement on any delivered order from the My Orders
                  tab.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {returnRequests.map((req) => {
                  const linkedDispatch = req.dispatchId ? dispatchById[req.dispatchId] : undefined;
                  const stageSteps =
                    req.type === 'refund'
                      ? ['Requested', 'Approved / Pickup', 'Picked Up', 'Refunded']
                      : ['Requested', 'Pickup / Packed', 'Out for Delivery', 'Completed'];
                  const stageIdx =
                    req.status === 'completed'
                      ? 3
                      : req.status === 'picked_up' ||
                          req.status === 'replacement_out_for_delivery'
                        ? 2
                        : req.status === 'approved' ||
                            req.status === 'pickup_scheduled' ||
                            req.status === 'replacement_packed'
                          ? 1
                          : 0;
                  const isCompleted = req.status === 'completed';
                  const isRejected = req.status === 'rejected';

                  return (
                    <div
                      key={req.requestId}
                      className="bg-white border border-[#E7E3DC] p-4 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE9] text-xs text-[#6A625A]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono font-semibold text-[#171514]">
                            {req.requestNumber}
                          </span>
                          <span>·</span>
                          <span className="uppercase font-semibold text-[#9E1B32]">{req.type}</span>
                          <span>·</span>
                          <span>Original Order {req.orderNumber}</span>
                          <span>·</span>
                          <span>Raised {formatIsoDate(req.createdAt)}</span>
                        </div>
                        <span
                          className={`font-semibold ${
                            isCompleted
                              ? 'text-[#16A34A]'
                              : isRejected
                                ? 'text-[#DC2626]'
                                : 'text-[#9E1B32]'
                          }`}
                        >
                          {RETURN_STATUS_LABELS[req.status]}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5 text-xs">
                          <h3 className="text-sm sm:text-base font-semibold text-[#171514]">
                            {req.productTitle}
                          </h3>
                          <p className="text-[#57524C]">
                            Seller: {req.storeName} · Option {req.size}
                            {req.type === 'replacement' && req.replacementSize
                              ? ` → Replacement: ${req.replacementSize}`
                              : ''}{' '}
                            · Qty {req.quantity}
                          </p>
                          <p className="text-[#4A453F]">
                            <strong>Reason:</strong> {req.reasonCategory} — {req.reasonDetail}
                          </p>
                          {req.resolutionNote && (
                            <p className="text-[#171514] pt-0.5">
                              <strong>Update:</strong> {req.resolutionNote}
                            </p>
                          )}
                          {linkedDispatch && (
                            <p className="text-[#4A453F] inline-flex flex-wrap items-center gap-1.5 pt-0.5">
                              <Bike className="w-3.5 h-3.5 text-[#9E1B32] shrink-0" />
                              <span>
                                Delivery Boy:{' '}
                                <strong className="text-[#171514]">
                                  {linkedDispatch.deliveryBoyName || 'Assigned for Pickup/Drop'}
                                </strong>{' '}
                                ·{' '}
                                {linkedDispatch.stage === 'ready_for_pickup'
                                  ? 'Queued for Rider'
                                  : linkedDispatch.stage === 'picked'
                                    ? 'Picked Up'
                                    : linkedDispatch.stage === 'taken'
                                      ? 'In Transit'
                                      : 'Completed'}
                                {linkedDispatch.deliveryNote
                                  ? ` · ${linkedDispatch.deliveryNote}`
                                  : ''}
                              </span>
                            </p>
                          )}
                          {req.type === 'refund' && req.refundStatus === 'processed' && (
                            <p className="text-[#16A34A] font-medium inline-flex flex-wrap items-center gap-1.5 pt-0.5">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Refund Processed
                                {req.refundReference ? ` · Ref: ${req.refundReference}` : ''}
                                {req.refundedAt ? ` (${formatIsoDate(req.refundedAt)})` : ''}
                              </span>
                            </p>
                          )}
                        </div>

                        <div className="sm:text-right shrink-0 text-xs">
                          <p className="text-[#6A625A]">
                            {req.type === 'refund' ? 'Refund Amount' : 'Replacement Value'}
                          </p>
                          <p className="text-base font-mono font-semibold tabular-nums text-[#171514]">
                            {formatINR(req.refundAmount)}
                          </p>
                          <p className="text-[11px] text-[#6A625A] mt-0.5">{req.refundMethod}</p>
                        </div>
                      </div>

                      {!isRejected && (
                        <div className="grid grid-cols-4 gap-2 pt-3 border-t border-[#F4F0EA]">
                          {stageSteps.map((label, idx) => {
                            const reached = idx <= stageIdx;
                            return (
                              <div key={label} className="space-y-1">
                                <div className="h-1.5 w-full bg-[#EAE5DD] overflow-hidden">
                                  <div
                                    className={`h-full transition-all duration-300 ${
                                      reached
                                        ? isCompleted
                                          ? 'w-full bg-[#16A34A]'
                                          : 'w-full bg-[#9E1B32]'
                                        : 'w-0'
                                    }`}
                                  />
                                </div>
                                <p
                                  className={`text-[11px] truncate ${
                                    reached ? 'text-[#171514] font-medium' : 'text-[#9B9389]'
                                  }`}
                                >
                                  {label}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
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

      {/* Modals: Buyer Cancel Reason, Write Review, and Refund/Replacement */}
      <CancelOrderModal
        isOpen={Boolean(cancelTarget)}
        actor="buyer"
        orderNumber={cancelTarget?.orderNumber || ''}
        productTitle={cancelTarget?.productTitle || ''}
        submitting={submittingCancel}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmBuyerCancel}
      />

      {reviewTarget && (
        <WriteReviewModal
          isOpen={Boolean(reviewTarget)}
          orderId={reviewTarget.orderId}
          orderNumber={reviewTarget.orderNumber}
          productId={reviewTarget.productId}
          productTitle={reviewTarget.productTitle}
          sellerId={reviewTarget.sellerId}
          storeName={reviewTarget.storeName}
          orderOutcome={reviewTarget.orderOutcome}
          recordedCancelReason={reviewTarget.recordedCancelReason}
          onClose={() => setReviewTarget(null)}
          onSubmitted={(review) => {
            setMyReviews((prev) => [review, ...prev.filter((r) => r.orderId !== review.orderId)]);
            onReviewPosted?.();
          }}
          onNotify={onNotify}
        />
      )}

      {returnTarget && (
        <ReturnReplaceModal
          isOpen={Boolean(returnTarget)}
          orderSource={returnTarget.orderSource}
          orderId={returnTarget.orderId}
          orderNumber={returnTarget.orderNumber}
          productId={returnTarget.productId}
          productTitle={returnTarget.productTitle}
          productImage={returnTarget.productImage}
          size={returnTarget.size}
          quantity={returnTarget.quantity}
          refundAmount={returnTarget.refundAmount}
          paymentMethod={returnTarget.paymentMethod}
          sellerId={returnTarget.sellerId}
          storeName={returnTarget.storeName}
          buyerName={returnTarget.buyerName}
          buyerPhone={returnTarget.buyerPhone}
          shippingAddress={returnTarget.shippingAddress}
          shippingCity={returnTarget.shippingCity}
          shippingPostalCode={returnTarget.shippingPostalCode}
          onClose={() => setReturnTarget(null)}
          onCreated={(created) => {
            setReturnRequests((prev) => [
              created,
              ...prev.filter((r) => r.requestId !== created.requestId),
            ]);
            setActiveTab('returns');
            void loadSyncedData(true);
          }}
          onNotify={onNotify}
        />
      )}
    </main>
  );
}

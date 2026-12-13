import {
  Bike,
  CheckCircle2,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  dispatchPackedOrderToDelivery,
  updateDeliveryDispatchStage,
} from '../lib/commerceOpsClient';
import { formatINR } from '../lib/format';
import type {
  DeliveryDispatchRecord,
  DeliveryDispatchStage,
  Order,
} from '../types';
import { SmartImage } from './SmartImage';

interface EmployeeDeliveryDeskProps {
  dispatches: DeliveryDispatchRecord[];
  marketplaceOrders: Order[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onDispatchUpdated: (updated: DeliveryDispatchRecord) => void;
  onNotify: (msg: string) => void;
}

type StageFilter = 'all' | DeliveryDispatchStage | 'returns';

const STAGE_STEPS: { id: DeliveryDispatchStage; label: string }[] = [
  { id: 'ready_for_pickup', label: 'Packed' },
  { id: 'picked', label: 'Picked' },
  { id: 'taken', label: 'Taken' },
  { id: 'delivered', label: 'Delivered' },
];

const SOURCE_LABELS: Record<DeliveryDispatchRecord['sourceType'], string> = {
  marketplace: 'Marketplace Order',
  assisted: 'Medicine / Kirana Order',
  replacement: 'Replacement Delivery',
  return_pickup: 'Return / Refund Pickup',
};

function formatTimeShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function EmployeeDeliveryDesk({
  dispatches,
  marketplaceOrders,
  loading,
  onRefresh,
  onDispatchUpdated,
  onNotify,
}: EmployeeDeliveryDeskProps) {
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [search, setSearch] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const syncedOrderIdsRef = useRef<Set<string>>(new Set());

  // Automatically sync any Firestore orders already marked 'packed' that are not yet in the Delivery Boy queue
  useEffect(() => {
    const existingIds = new Set(
      dispatches.filter((d) => d.sourceType === 'marketplace').map((d) => d.orderId)
    );
    const missingPacked = marketplaceOrders.filter(
      (o) =>
        o.status === 'packed' &&
        !existingIds.has(o.orderId) &&
        !syncedOrderIdsRef.current.has(o.orderId)
    );
    if (missingPacked.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const ord of missingPacked) {
        syncedOrderIdsRef.current.add(ord.orderId);
        try {
          await dispatchPackedOrderToDelivery({
            sourceType: 'marketplace',
            orderId: ord.orderId,
            orderNumber: ord.orderNumber,
            sellerId: ord.sellerId,
            storeName: ord.storeName,
            pickupCity: ord.shippingCity,
            buyerId: ord.buyerId,
            buyerName: ord.buyerName,
            buyerPhone: ord.buyerPhone,
            shippingAddress: ord.shippingAddress,
            shippingCity: ord.shippingCity,
            shippingPostalCode: ord.shippingPostalCode,
            productId: ord.productId,
            productTitle: ord.productTitle,
            productImage: ord.productImage,
            itemSummary: `${ord.size} × ${ord.quantity}`,
            paymentMethod: ord.paymentMethod,
            totalAmount: ord.totalAmount,
            trackingCode: ord.trackingCode,
          });
        } catch {
          // Ignore transient failure for individual sync
        }
      }
      if (!cancelled) {
        await onRefresh();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [marketplaceOrders, dispatches, onRefresh]);

  const counts = useMemo(() => {
    let ready = 0;
    let picked = 0;
    let taken = 0;
    let delivered = 0;
    let returns = 0;
    for (const d of dispatches) {
      if (d.stage === 'ready_for_pickup') ready += 1;
      else if (d.stage === 'picked') picked += 1;
      else if (d.stage === 'taken') taken += 1;
      else if (d.stage === 'delivered') delivered += 1;
      if (d.sourceType === 'replacement' || d.sourceType === 'return_pickup') {
        returns += 1;
      }
    }
    return { ready, picked, taken, delivered, returns, total: dispatches.length };
  }, [dispatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dispatches.filter((d) => {
      if (stageFilter === 'returns') {
        if (d.sourceType !== 'replacement' && d.sourceType !== 'return_pickup') return false;
      } else if (stageFilter !== 'all' && d.stage !== stageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.orderNumber.toLowerCase().includes(q) ||
        d.trackingCode.toLowerCase().includes(q) ||
        d.buyerName.toLowerCase().includes(q) ||
        d.storeName.toLowerCase().includes(q) ||
        d.shippingCity.toLowerCase().includes(q) ||
        d.productTitle.toLowerCase().includes(q)
      );
    });
  }, [dispatches, stageFilter, search]);

  const handleAdvance = async (
    dispatch: DeliveryDispatchRecord,
    nextStage: DeliveryDispatchStage
  ) => {
    setBusyId(dispatch.dispatchId);
    try {
      const note = (noteDrafts[dispatch.dispatchId] ?? dispatch.deliveryNote ?? '').trim();
      const updated = await updateDeliveryDispatchStage(dispatch.dispatchId, nextStage, {
        deliveryNote: note,
      });
      onDispatchUpdated(updated);
      const stageMsg =
        nextStage === 'picked'
          ? `Order ${dispatch.orderNumber} marked Picked from ${dispatch.storeName}.`
          : nextStage === 'taken'
            ? `Order ${dispatch.orderNumber} marked Taken (Out for Delivery). Buyer & Seller notified.`
            : `Order ${dispatch.orderNumber} Delivered! Seller and Buyer order status updated automatically.`;
      onNotify(stageMsg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update delivery stage.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & KPI Strip */}
      <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EFECE6]">
          <div>
            <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
              <Bike className="w-3.5 h-3.5 shrink-0" />
              <span>Employee Last-Mile Delivery Portal</span>
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mt-1">
              Delivery Boy Dispatch Queue
            </h2>
            <p className="text-xs sm:text-sm text-[#57524C] mt-1 max-w-2xl">
              Every packed seller order, Medicine/Kirana parcel, and refund/replacement pickup lands
              here automatically. Advance each parcel through{' '}
              <strong className="text-[#171514]">Picked → Taken → Delivered</strong> to update both
              Seller and Buyer in real time.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="min-h-[40px] px-3.5 border border-[#DCD5CA] hover:border-[#171514] bg-white text-xs font-medium text-[#171514] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
          <div className="border-r border-[#EFECE6] pr-3">
            <p className="text-xs text-[#6A625A]">Ready for Pickup</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#9E1B32] mt-1">
              {counts.ready}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3">
            <p className="text-xs text-[#6A625A]">Picked from Seller</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#D97706] mt-1">
              {counts.picked}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3">
            <p className="text-xs text-[#6A625A]">Taken (Out for Delivery)</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {counts.taken}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6A625A]">Delivered</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#16A34A] mt-1">
              {counts.delivered}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-white border border-[#E7E3DC] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3EFEA] overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${counts.total})` },
              { id: 'ready_for_pickup', label: `Ready (${counts.ready})` },
              { id: 'picked', label: `Picked (${counts.picked})` },
              { id: 'taken', label: `Taken (${counts.taken})` },
              { id: 'delivered', label: `Delivered (${counts.delivered})` },
              { id: 'returns', label: `Returns & Replacements (${counts.returns})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStageFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                stageFilter === f.id
                  ? 'bg-white text-[#171514] shadow-xs'
                  : 'text-[#57524C] hover:text-[#171514]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search order #, rider tracking, customer, city..."
          className="w-full lg:w-72 min-h-[40px] px-3.5 text-xs sm:text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
        />
      </div>

      {/* Shipments List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E3DC] py-14 px-6 text-center">
          <Package className="w-9 h-9 text-[#C5BCB0] mx-auto mb-3 stroke-[1.4]" />
          <h3 className="text-lg font-semibold text-[#171514]">
            No packed shipments in this queue
          </h3>
          <p className="text-xs sm:text-sm text-[#6A625A] mt-1 max-w-md mx-auto">
            As soon as a seller marks an order as Packed — or a replacement/return pickup is
            scheduled — it appears here immediately for pickup and delivery.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const stepIdx = STAGE_STEPS.findIndex((s) => s.id === item.stage);
            const isDelivered = item.stage === 'delivered';
            const isReturn =
              item.sourceType === 'return_pickup' || item.sourceType === 'replacement';

            return (
              <div
                key={item.dispatchId}
                className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-4"
              >
                {/* Top Metadata Line (Zero-Pill discipline) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE9] text-xs text-[#6A625A]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono font-semibold text-[#171514]">
                      {item.orderNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        isReturn
                          ? 'text-[#9E1B32] font-medium inline-flex items-center gap-1'
                          : 'text-[#4A453F] font-medium'
                      }
                    >
                      {isReturn && <RotateCcw className="w-3 h-3" />}
                      {SOURCE_LABELS[item.sourceType]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#171514]">Ref: {item.trackingCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>Packed {formatTimeShort(item.packedAt)}</span>
                  </div>

                  <span
                    className={`font-semibold ${
                      isDelivered
                        ? 'text-[#16A34A]'
                        : item.stage === 'taken'
                          ? 'text-[#9E1B32]'
                          : item.stage === 'picked'
                            ? 'text-[#D97706]'
                            : 'text-[#171514]'
                    }`}
                  >
                    {item.stage === 'ready_for_pickup'
                      ? 'Ready for Pickup'
                      : item.stage === 'picked'
                        ? 'Picked from Seller'
                        : item.stage === 'taken'
                          ? 'Taken · Out for Delivery'
                          : 'Delivered'}
                  </span>
                </div>

                {/* Package, Pickup & Customer Drop Details */}
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 items-start">
                  <div className="flex gap-3.5 min-w-0">
                    {item.productImage ? (
                      <div className="w-16 h-20 bg-[#F4F0EA] shrink-0 overflow-hidden">
                        <SmartImage
                          src={item.productImage}
                          alt={item.productTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 bg-[#FAF6F0] border border-[#E7E3DC] shrink-0 flex items-center justify-center text-[#9E1B32]">
                        <Package className="w-5 h-5" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-sm sm:text-base font-semibold text-[#171514]">
                        {item.productTitle}
                      </h3>
                      <p className="text-xs text-[#57524C]">
                        {item.itemSummary} ·{' '}
                        <span className="font-mono tabular-nums font-semibold text-[#171514]">
                          {formatINR(item.totalAmount)}
                        </span>{' '}
                        ·{' '}
                        <span
                          className={
                            item.paymentMethod === 'COD'
                              ? 'text-[#9E1B32] font-semibold'
                              : 'text-[#16A34A] font-medium'
                          }
                        >
                          {item.paymentMethod === 'COD'
                            ? `Collect Cash (COD ${formatINR(item.totalAmount)})`
                            : `Prepaid (${item.paymentMethod})`}
                        </span>
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                        <div className="bg-[#FAF9F7] border border-[#EFECE6] p-2.5">
                          <p className="text-[11px] font-semibold text-[#6A625A]">
                            {item.sourceType === 'return_pickup'
                              ? 'Return Back To Seller'
                              : 'Pickup From Seller'}
                          </p>
                          <p className="font-medium text-[#171514] mt-0.5">{item.storeName}</p>
                          <p className="text-[#6A625A]">{item.pickupCity}</p>
                        </div>

                        <div className="bg-[#FAF9F7] border border-[#EFECE6] p-2.5">
                          <p className="text-[11px] font-semibold text-[#6A625A] inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-[#9E1B32]" />
                            {item.sourceType === 'return_pickup'
                              ? 'Pickup From Customer'
                              : 'Deliver To Customer'}
                          </p>
                          <p className="font-medium text-[#171514] mt-0.5">{item.buyerName}</p>
                          <p className="text-[#57524C] leading-snug">
                            {item.shippingAddress}, {item.shippingCity} {item.shippingPostalCode}
                          </p>
                          {item.buyerPhone && (
                            <a
                              href={`tel:${item.buyerPhone}`}
                              className="inline-flex items-center gap-1 text-[#9E1B32] font-mono font-medium mt-1 hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{item.buyerPhone}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Delivery Boy Step Controls */}
                  <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-3">
                    <div className="text-xs">
                      <p className="font-semibold text-[#171514]">Delivery Boy Actions</p>
                      <p className="text-[11px] text-[#6A625A] mt-0.5">
                        {item.deliveryBoyName
                          ? `Handled by ${item.deliveryBoyName}`
                          : 'Unassigned · Tap Picked to claim parcel'}
                      </p>
                    </div>

                    {!isDelivered && (
                      <input
                        type="text"
                        maxLength={200}
                        value={noteDrafts[item.dispatchId] ?? item.deliveryNote ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [item.dispatchId]: e.target.value,
                          }))
                        }
                        placeholder="Delivery note (e.g. Handed to customer / OTP verified)"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      />
                    )}

                    <div className="flex flex-wrap gap-2">
                      {item.stage === 'ready_for_pickup' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          disabled={busyId === item.dispatchId}
                          onClick={() => void handleAdvance(item, 'picked')}
                          className="gloss-btn flex-1 min-h-[42px] px-3.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <PackageCheck className="w-4 h-4 shrink-0" />
                          <span>{busyId === item.dispatchId ? 'Updating...' : '1. Mark Picked'}</span>
                        </motion.button>
                      )}

                      {item.stage === 'picked' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          disabled={busyId === item.dispatchId}
                          onClick={() => void handleAdvance(item, 'taken')}
                          className="gloss-btn flex-1 min-h-[42px] px-3.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <Truck className="w-4 h-4 shrink-0" />
                          <span>
                            {busyId === item.dispatchId ? 'Updating...' : '2. Mark Taken (Out)'}
                          </span>
                        </motion.button>
                      )}

                      {item.stage === 'taken' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          disabled={busyId === item.dispatchId}
                          onClick={() => void handleAdvance(item, 'delivered')}
                          className="gloss-btn flex-1 min-h-[42px] px-3.5 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {busyId === item.dispatchId ? 'Syncing...' : '3. Mark Delivered'}
                          </span>
                        </motion.button>
                      )}

                      {isDelivered && (
                        <div className="w-full text-xs text-[#16A34A] font-medium flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p>Delivered {formatTimeShort(item.deliveredAt)}</p>
                            <p className="text-[11px] text-[#57524C] font-normal mt-0.5">
                              Synced automatically to Seller &amp; Buyer.
                              {item.deliveryNote ? ` Note: ${item.deliveryNote}` : ''}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4-Stage Visual Progress Timeline */}
                <div className="grid grid-cols-4 gap-2 pt-3 border-t border-[#F4F0EA]">
                  {STAGE_STEPS.map((st, idx) => {
                    const reached = idx <= stepIdx;
                    const stamp =
                      st.id === 'ready_for_pickup'
                        ? item.packedAt
                        : st.id === 'picked'
                          ? item.pickedAt
                          : st.id === 'taken'
                            ? item.takenAt
                            : item.deliveredAt;
                    return (
                      <div key={st.id} className="space-y-1">
                        <div className="h-1.5 w-full bg-[#EAE5DD] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              reached
                                ? isDelivered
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
                          {st.label}
                        </p>
                        {stamp && (
                          <p className="text-[10px] font-mono tabular-nums text-[#8A8178] truncate">
                            {formatTimeShort(stamp)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

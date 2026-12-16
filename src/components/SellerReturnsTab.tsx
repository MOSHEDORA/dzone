import {
  ArrowRight,
  Bike,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { updateReturnRequestStatus } from '../lib/commerceOpsClient';
import { formatINR } from '../lib/format';
import type {
  DeliveryDispatchRecord,
  ReturnReplacementRequest,
  ReturnRequestStatus,
} from '../types';
import { SmartImage } from './SmartImage';

interface SellerReturnsTabProps {
  requests: ReturnReplacementRequest[];
  dispatches?: DeliveryDispatchRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onUpdated: (updated: ReturnReplacementRequest) => void;
  onOpenDeliveryPage?: () => void;
  onNotify: (msg: string) => void;
}

const STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  requested: 'New Request',
  approved: 'Approved',
  pickup_scheduled: 'Pickup Sent to Delivery Boy',
  picked_up: 'Picked Up by Rider',
  replacement_packed: 'Replacement Packed · With Rider',
  replacement_out_for_delivery: 'Replacement Out for Delivery',
  completed: 'Completed',
  rejected: 'Declined',
};

export function SellerReturnsTab({
  requests,
  dispatches = [],
  loading,
  onRefresh,
  onUpdated,
  onOpenDeliveryPage,
  onNotify,
}: SellerReturnsTabProps) {
  const [filter, setFilter] = useState<'all' | 'refund' | 'replacement' | 'pending'>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const dispatchByReturnId = useMemo(() => {
    const map = new Map<string, DeliveryDispatchRecord>();
    for (const d of dispatches) {
      if (d.returnRequestId) {
        map.set(d.returnRequestId, d);
      }
      if (d.dispatchId) {
        map.set(d.dispatchId, d);
      }
    }
    return map;
  }, [dispatches]);

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (filter === 'refund') return r.type === 'refund';
      if (filter === 'replacement') return r.type === 'replacement';
      if (filter === 'pending') return r.status !== 'completed' && r.status !== 'rejected';
      return true;
    });
  }, [requests, filter]);

  const handleTransition = async (
    reqItem: ReturnReplacementRequest,
    nextStatus: ReturnRequestStatus
  ) => {
    setBusyId(reqItem.requestId);
    try {
      const note = (noteDrafts[reqItem.requestId] ?? reqItem.resolutionNote ?? '').trim();
      const { request: updated } = await updateReturnRequestStatus(
        reqItem.requestId,
        nextStatus,
        note
      );
      onUpdated(updated);
      const msg =
        nextStatus === 'pickup_scheduled'
          ? `${reqItem.requestNumber} approved & return pickup routed to Delivery Boy.`
          : nextStatus === 'replacement_packed'
            ? `Replacement ${reqItem.requestNumber} packed & routed to Delivery Boy for customer delivery!`
            : nextStatus === 'completed'
              ? updated.type === 'refund'
                ? `${reqItem.requestNumber} refund completed${updated.refundReference ? ` (Ref: ${updated.refundReference})` : ''}.`
                : `${reqItem.requestNumber} replacement marked delivered & completed.`
              : `${reqItem.requestNumber} updated to ${STATUS_LABELS[nextStatus]}.`;
      onNotify(msg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E7E3DC] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3EFEA] overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${requests.length})` },
              {
                id: 'pending',
                label: `Action Needed (${requests.filter((r) => r.status !== 'completed' && r.status !== 'rejected').length})`,
              },
              {
                id: 'refund',
                label: `Refunds (${requests.filter((r) => r.type === 'refund').length})`,
              },
              {
                id: 'replacement',
                label: `Replacements (${requests.filter((r) => r.type === 'replacement').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-white text-[#171514] shadow-xs'
                  : 'text-[#57524C] hover:text-[#171514]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void onRefresh()}
          className="min-h-[38px] px-3.5 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E3DC] py-14 px-6 text-center">
          <RotateCcw className="w-9 h-9 text-[#C5BCB0] mx-auto mb-3 stroke-[1.4]" />
          <h3 className="text-lg font-semibold text-[#171514]">
            No refund or replacement requests
          </h3>
          <p className="text-xs text-[#6A625A] mt-1">
            When buyers raise a Refund or Replacement order, approve &amp; issue refund directly or
            dispatch the Delivery Boy automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isTerminal = item.status === 'completed' || item.status === 'rejected';
            const linkedDispatch =
              dispatchByReturnId.get(item.requestId) ||
              (item.dispatchId ? dispatchByReturnId.get(item.dispatchId) : undefined);

            return (
              <div
                key={item.requestId}
                className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE9] text-xs text-[#6A625A]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono font-semibold text-[#171514]">
                      {item.requestNumber}
                    </span>
                    <span>·</span>
                    <span className="uppercase font-semibold text-[#9E1B32]">{item.type}</span>
                    <span>·</span>
                    <span>Order {item.orderNumber}</span>
                    <span>·</span>
                    <span>{new Date(item.createdAt).toLocaleDateString('en-IN')}</span>
                  </div>
                  <span
                    className={`font-semibold ${
                      item.status === 'completed'
                        ? 'text-[#16A34A]'
                        : item.status === 'rejected'
                          ? 'text-[#DC2626]'
                          : 'text-[#9E1B32]'
                    }`}
                  >
                    {STATUS_LABELS[item.status]}
                  </span>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex gap-3.5 min-w-0">
                    {item.productImage && (
                      <div className="w-16 h-20 bg-[#F4F0EA] shrink-0 overflow-hidden">
                        <SmartImage
                          src={item.productImage}
                          alt={item.productTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="space-y-1 text-xs min-w-0">
                      <h4 className="text-sm sm:text-base font-semibold text-[#171514]">
                        {item.productTitle}
                      </h4>
                      <p className="text-[#57524C]">
                        Option {item.size}
                        {item.type === 'replacement' && item.replacementSize
                          ? ` → Replace with ${item.replacementSize}`
                          : ''}{' '}
                        · Qty {item.quantity} ·{' '}
                        <span className="font-mono font-semibold text-[#171514]">
                          {formatINR(item.refundAmount)}
                        </span>{' '}
                        · {item.refundMethod}
                      </p>
                      <p className="text-[#4A453F]">
                        <strong>Customer Reason:</strong> {item.reasonCategory} —{' '}
                        {item.reasonDetail}
                      </p>
                      <p className="text-[#6A625A]">
                        Customer: {item.buyerName} ({item.buyerPhone}) · {item.shippingAddress},{' '}
                        {item.shippingCity} {item.shippingPostalCode}
                      </p>

                      {linkedDispatch && (
                        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-[#171514]">
                          <span className="inline-flex items-center gap-1.5">
                            <Bike className="w-3.5 h-3.5 text-[#9E1B32]" />
                            <span>
                              Delivery Boy ({linkedDispatch.trackingCode}):{' '}
                              <strong className="capitalize">
                                {linkedDispatch.stage === 'ready_for_pickup'
                                  ? 'Queued for Rider Pickup'
                                  : linkedDispatch.stage === 'picked'
                                    ? 'Picked up'
                                    : linkedDispatch.stage === 'taken'
                                      ? 'In Transit'
                                      : 'Completed by Rider'}
                              </strong>
                              {linkedDispatch.deliveryBoyName
                                ? ` · ${linkedDispatch.deliveryBoyName}`
                                : ''}
                            </span>
                          </span>
                          {onOpenDeliveryPage && (
                            <button
                              type="button"
                              onClick={onOpenDeliveryPage}
                              className="inline-flex items-center gap-1 text-[#9E1B32] font-medium hover:underline cursor-pointer"
                            >
                              <span>Open Delivery Page</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {item.refundStatus === 'processed' && item.refundReference && (
                        <p className="text-xs font-medium text-[#16A34A] pt-0.5 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Refund Processed ({formatINR(item.refundAmount)}) · Ref:{' '}
                            <span className="font-mono">{item.refundReference}</span>
                          </span>
                        </p>
                      )}

                      {item.resolutionNote && (
                        <p className="text-[#171514] pt-0.5">
                          <strong>Note:</strong> {item.resolutionNote}
                        </p>
                      )}
                    </div>
                  </div>

                  {!isTerminal && (
                    <div className="lg:w-84 shrink-0 bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2.5">
                      <input
                        type="text"
                        maxLength={240}
                        value={noteDrafts[item.requestId] ?? item.resolutionNote ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [item.requestId]: e.target.value,
                          }))
                        }
                        placeholder="Resolution note (refund ref or pickup note)..."
                        className="w-full min-h-[38px] px-3 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      />

                      <div className="flex flex-wrap gap-2">
                        {item.status === 'requested' && item.type === 'refund' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'completed')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <Wallet className="w-3.5 h-3.5 shrink-0" />
                              <span>Approve &amp; Issue Refund</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'pickup_scheduled')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <Bike className="w-3.5 h-3.5 shrink-0" />
                              <span>Send Rider Pickup</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'rejected')}
                              className="min-h-[40px] px-3 border border-[#DCD5CA] text-[#DC2626] hover:border-[#DC2626] text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Decline</span>
                            </button>
                          </>
                        )}

                        {item.status === 'requested' && item.type === 'replacement' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'pickup_scheduled')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <Bike className="w-3.5 h-3.5 shrink-0" />
                              <span>Approve &amp; Send Rider Pickup</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'replacement_packed')}
                              className="min-h-[40px] px-3 border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                            >
                              <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Pack Replacement Now</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'rejected')}
                              className="min-h-[40px] px-3 border border-[#DCD5CA] text-[#DC2626] hover:border-[#DC2626] text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Decline</span>
                            </button>
                          </>
                        )}

                        {item.type === 'replacement' &&
                          (item.status === 'approved' ||
                            item.status === 'pickup_scheduled' ||
                            item.status === 'picked_up') && (
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'replacement_packed')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Pack Replacement → Delivery Boy</span>
                            </button>
                          )}

                        {item.type === 'replacement' &&
                          (item.status === 'replacement_packed' ||
                            item.status === 'replacement_out_for_delivery') && (
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'completed')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Mark Replacement Delivered</span>
                            </button>
                          )}

                        {item.type === 'refund' &&
                          (item.status === 'approved' ||
                            item.status === 'pickup_scheduled' ||
                            item.status === 'picked_up') && (
                            <button
                              type="button"
                              disabled={busyId === item.requestId}
                              onClick={() => void handleTransition(item, 'completed')}
                              className="gloss-btn flex-1 min-h-[40px] px-3 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Mark Refund Completed</span>
                            </button>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

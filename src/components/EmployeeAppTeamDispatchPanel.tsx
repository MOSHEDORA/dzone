import {
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { useState } from 'react';
import { formatINR } from '../lib/format';
import {
  escalateGeoBroadcastNow,
  updateAppTeamBroadcastStatus,
} from '../lib/geoDispatchClient';
import type { GeoVendorBroadcast } from '../types';

interface EmployeeAppTeamDispatchPanelProps {
  broadcasts: GeoVendorBroadcast[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onUpdated: (updated: GeoVendorBroadcast) => void;
  onNotify: (msg: string) => void;
}

export function EmployeeAppTeamDispatchPanel({
  broadcasts,
  loading,
  onRefresh,
  onUpdated,
  onNotify,
}: EmployeeAppTeamDispatchPanelProps) {
  const [filter, setFilter] = useState<'escalated' | 'searching' | 'all'>('escalated');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const escalatedList = broadcasts.filter((b) => b.status === 'escalated_to_app_team');
  const searchingList = broadcasts.filter((b) => b.status === 'searching');
  const openEscalatedCount = escalatedList.filter(
    (b) => b.appTeamStatus !== 'delivered'
  ).length;

  const visibleList =
    filter === 'escalated'
      ? escalatedList
      : filter === 'searching'
        ? searchingList
        : broadcasts;

  const handleAdvance = async (
    broadcast: GeoVendorBroadcast,
    nextStatus: 'claimed' | 'out_for_delivery' | 'delivered'
  ) => {
    setBusyId(broadcast.broadcastId);
    try {
      const updated = await updateAppTeamBroadcastStatus(
        broadcast.broadcastId,
        nextStatus,
        noteById[broadcast.broadcastId]?.trim() || undefined
      );
      onUpdated(updated);
      onNotify(
        nextStatus === 'claimed'
          ? `Claimed ${updated.referenceNumber} for D-Zone App Team delivery.`
          : nextStatus === 'out_for_delivery'
            ? `Marked ${updated.referenceNumber} out for delivery by App Team.`
            : `Delivered ${updated.referenceNumber} and resolved linked support ticket.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update App Team delivery.');
    } finally {
      setBusyId(null);
    }
  };

  const handleForceEscalate = async (broadcast: GeoVendorBroadcast) => {
    setBusyId(broadcast.broadcastId);
    try {
      const updated = await escalateGeoBroadcastNow(broadcast.broadcastId, {
        forceAppTeam: true,
      });
      onUpdated(updated);
      onNotify(
        `Escalated ${updated.referenceNumber} to App Team (${updated.supportTicketNumber || 'Ticket Created'}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to escalate broadcast.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <p className="text-xs font-medium text-[#9E1B32]">
              Kirana &amp; Service Auto-Escalation Queue
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[#171514] mt-0.5">
              App Team Fallback Delivery Desk
            </h2>
            <p className="text-xs text-[#57524C] mt-1 max-w-2xl">
              When no nearby Kirana vendor or service partner accepts an order within the
              acceptance timeframe, it automatically routes here with a linked Support Ticket so
              Employee Support &amp; the D-Zone App Team can deliver it directly.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="min-h-[38px] px-3.5 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-4 py-4 border-b border-[#EFECE6]">
          <div className="border-r border-[#EFECE6] pr-3">
            <p className="text-xs text-[#9E1B32] font-medium">Needs App Team Delivery</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#9E1B32] mt-1">
              {openEscalatedCount}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3">
            <p className="text-xs text-[#6A625A]">Live Vendor Pings</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {searchingList.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6A625A]">Delivered by App Team</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-emerald-700 mt-1">
              {escalatedList.filter((b) => b.appTeamStatus === 'delivered').length}
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4">
          {(
            [
              { id: 'escalated', label: `App Team Escalations (${escalatedList.length})` },
              { id: 'searching', label: `Waiting on Vendors (${searchingList.length})` },
              { id: 'all', label: `All Dispatches (${broadcasts.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] px-3 text-xs font-medium cursor-pointer transition-colors ${
                filter === f.id
                  ? 'bg-[#171514] text-white'
                  : 'bg-[#F3EFEA] text-[#57524C] hover:text-[#171514]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visibleList.length === 0 ? (
        <div className="bg-white border border-[#E7E3DC] p-10 text-center space-y-2">
          <Truck className="w-7 h-7 text-[#9E1B32] mx-auto" />
          <p className="text-sm font-semibold text-[#171514]">No orders in this queue</p>
          <p className="text-xs text-[#6A625A] max-w-md mx-auto">
            Unaccepted Kirana or Home Service orders automatically appear here as soon as their
            vendor acceptance timer expires.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleList.map((b) => {
            const isEscalated = b.status === 'escalated_to_app_team';
            const isSearching = b.status === 'searching';
            const isAccepted = b.status === 'accepted';
            const busy = busyId === b.broadcastId;

            return (
              <div
                key={b.broadcastId}
                className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6A625A]">
                      <span className="font-mono font-semibold text-[#171514]">
                        {b.referenceNumber}
                      </span>
                      <span>·</span>
                      <span className="uppercase font-mono text-[11px] text-[#9E1B32]">
                        {b.broadcastType === 'service' ? 'Service' : 'Kirana / Order'}
                      </span>
                      <span>·</span>
                      <span>{b.category}</span>
                      {b.supportTicketNumber && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[#171514]">
                            Ticket {b.supportTicketNumber}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-[#171514]">{b.title}</h3>
                    {b.itemSummary && <p className="text-xs text-[#57524C]">{b.itemSummary}</p>}
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="text-base font-mono font-semibold tabular-nums text-[#171514]">
                      {b.amount > 0 ? formatINR(b.amount) : 'Quote on Call'} · {b.paymentMethod}
                    </p>
                    <p
                      className={`text-xs font-semibold mt-0.5 ${
                        isAccepted || b.appTeamStatus === 'delivered'
                          ? 'text-emerald-700'
                          : isEscalated
                            ? 'text-[#9E1B32]'
                            : 'text-amber-700'
                      }`}
                    >
                      {isAccepted
                        ? `Accepted by ${b.acceptedByName}`
                        : isEscalated
                          ? `App Team: ${(b.appTeamStatus || 'queued').replace(/_/g, ' ')}`
                          : `Searching within ${b.currentRadiusKm >= 5000 ? 'Extended' : `${b.currentRadiusKm} km`}`}
                    </p>
                  </div>
                </div>

                {/* Buyer Delivery Info */}
                <div className="bg-[#FAF9F7] border border-[#EFECE6] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#4A453F]">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#9E1B32] shrink-0 mt-0.5" />
                    <span>
                      <strong>{b.buyerName}</strong> — {b.buyerAddress || b.buyerCity || 'India'},{' '}
                      {b.buyerCity} {b.buyerPostalCode}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:justify-end">
                    <Phone className="w-3.5 h-3.5 text-[#9E1B32] shrink-0" />
                    <span className="font-mono">{b.buyerPhone || 'See customer ticket'}</span>
                  </div>
                </div>

                {/* Action Bar */}
                {(isEscalated || isSearching) && b.appTeamStatus !== 'delivered' && (
                  <div className="pt-2 border-t border-[#EFECE6] flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="text"
                      value={noteById[b.broadcastId] || ''}
                      onChange={(e) =>
                        setNoteById((prev) => ({ ...prev, [b.broadcastId]: e.target.value }))
                      }
                      placeholder="Optional delivery note (rider name, ETA, call update)..."
                      className="flex-1 min-h-[38px] px-3 border border-[#DCD5CA] text-xs text-[#171514] focus:outline-none focus:border-[#171514]"
                    />

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isSearching && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleForceEscalate(b)}
                          className="min-h-[38px] px-3.5 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Take Over for App Team</span>
                        </button>
                      )}

                      {isEscalated && (b.appTeamStatus === 'queued' || !b.appTeamStatus) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdvance(b, 'claimed')}
                          className="min-h-[38px] px-3.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Claim for App Team</span>
                        </button>
                      )}

                      {isEscalated &&
                        (b.appTeamStatus === 'queued' || b.appTeamStatus === 'claimed') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAdvance(b, 'out_for_delivery')}
                            className="min-h-[38px] px-3.5 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Mark Out for Delivery</span>
                          </button>
                        )}

                      {isEscalated && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdvance(b, 'delivered')}
                          className="min-h-[38px] px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Delivered</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {b.appTeamStatus === 'delivered' && (
                  <p className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Delivered directly by D-Zone App Team ({b.appTeamAssigneeName || 'Staff'})
                      {b.appTeamNote ? ` · ${b.appTeamNote}` : ''}
                    </span>
                  </p>
                )}

                {isSearching && (
                  <p className="text-[11px] text-[#6A625A] inline-flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-[#9E1B32]" />
                    <span>
                      {b.pings.length} vendor(s) alerted so far · Will auto-escalate to App Team if
                      unaccepted
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import {
  CheckCircle2,
  Clock,
  Compass,
  Expand,
  Headphones,
  MapPin,
  Radio,
  Truck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { escalateGeoBroadcastNow } from '../lib/geoDispatchClient';
import type { GeoVendorBroadcast } from '../types';

interface GeoBroadcastRadarCardProps {
  broadcast: GeoVendorBroadcast;
  onUpdated: (updated: GeoVendorBroadcast) => void;
  onNotify: (msg: string) => void;
}

function formatRingShort(km: number): string {
  return km >= 5000 ? 'Extended' : `${km} km`;
}

const APP_TEAM_STAGE_LABELS: Record<string, string> = {
  queued: 'Assigned to Employee Support & D-Zone App Team',
  claimed: 'Claimed by D-Zone App Team · Preparing for delivery',
  out_for_delivery: 'Out for delivery by D-Zone App Team',
  delivered: 'Delivered by D-Zone App Team',
};

export function GeoBroadcastRadarCard({
  broadcast,
  onUpdated,
  onNotify,
}: GeoBroadcastRadarCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expanding, setExpanding] = useState(false);

  useEffect(() => {
    if (broadcast.status !== 'searching') return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [broadcast.status]);

  const secondsLeft = broadcast.nextEscalateAt
    ? Math.max(0, Math.ceil((Date.parse(broadcast.nextEscalateAt) - nowMs) / 1000))
    : null;

  const appTeamSecondsLeft = broadcast.appTeamEscalateAt
    ? Math.max(0, Math.ceil((Date.parse(broadcast.appTeamEscalateAt) - nowMs) / 1000))
    : null;

  const isAppTeam = broadcast.status === 'escalated_to_app_team';
  const isAccepted = broadcast.status === 'accepted';
  const isSearching = broadcast.status === 'searching' || broadcast.status === 'exhausted';

  const canExpandFurther =
    broadcast.status === 'searching' &&
    broadcast.currentRingIndex < broadcast.ringsKm.length - 1;

  const handleExpandNow = async () => {
    setExpanding(true);
    try {
      const updated = await escalateGeoBroadcastNow(broadcast.broadcastId);
      onUpdated(updated);
      onNotify(
        updated.status === 'escalated_to_app_team'
          ? 'Your order has been handed to Employee Support & the D-Zone App Team for direct delivery.'
          : `Search expanded to ${
              updated.currentRadiusKm >= 5000
                ? 'Extended Network'
                : `within ${updated.currentRadiusKm} km`
            }.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to expand vendor radius.');
    } finally {
      setExpanding(false);
    }
  };

  return (
    <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isAccepted ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : isAppTeam ? (
            broadcast.appTeamStatus === 'delivered' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : broadcast.appTeamStatus === 'out_for_delivery' ? (
              <Truck className="w-4 h-4 text-[#9E1B32] shrink-0" />
            ) : (
              <Headphones className="w-4 h-4 text-[#9E1B32] shrink-0" />
            )
          ) : (
            <Radio className="w-4 h-4 text-[#9E1B32] shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#171514]">
              {isAccepted
                ? `Ordered · Accepted by ${broadcast.acceptedByName}${
                    broadcast.acceptedDistanceKm !== null
                      ? ` (${broadcast.acceptedDistanceKm.toFixed(1)} km away)`
                      : ''
                  }`
                : isAppTeam
                  ? `Ordered · ${
                      APP_TEAM_STAGE_LABELS[broadcast.appTeamStatus || 'queued'] ||
                      'D-Zone App Team Fulfilling'
                    }`
                  : 'Ordered · Notifying nearest verified partner'}
            </p>
            <p className="text-[11px] text-[#6A625A] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>
                  {broadcast.buyerCity || 'India'}
                  {broadcast.buyerPostalCode ? ` · PIN ${broadcast.buyerPostalCode}` : ''}
                </span>
              </span>
              {isAppTeam && broadcast.supportTicketNumber && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[#171514]">
                    Support Ref {broadcast.supportTicketNumber}
                  </span>
                </>
              )}
              {isAppTeam && broadcast.appTeamAssigneeName && (
                <>
                  <span>·</span>
                  <span>Handler: {broadcast.appTeamAssigneeName}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSearching && secondsLeft !== null && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#57524C] bg-white border border-[#E7E3DC] px-2.5 py-1">
              <Clock className="w-3 h-3 text-[#9E1B32]" />
              <span>
                {appTeamSecondsLeft !== null && appTeamSecondsLeft <= 90
                  ? `App Team backup in ${appTeamSecondsLeft}s`
                  : `Expands in ${secondsLeft}s`}
              </span>
            </span>
          )}
          {canExpandFurther && (
            <button
              type="button"
              disabled={expanding}
              onClick={() => void handleExpandNow()}
              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-[11px] font-medium disabled:opacity-50 cursor-pointer"
            >
              <Expand className="w-3 h-3" />
              <span>{expanding ? 'Expanding...' : 'Expand Radius'}</span>
            </button>
          )}
        </div>
      </div>

      {/* App Team Fulfillment Stepper when escalated */}
      {isAppTeam ? (
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { key: 'queued', label: 'Support Routed' },
            { key: 'claimed', label: 'App Team Claimed' },
            { key: 'out_for_delivery', label: 'Out for Delivery' },
            { key: 'delivered', label: 'Delivered' },
          ].map((step, idx) => {
            const stageOrder = ['queued', 'claimed', 'out_for_delivery', 'delivered'];
            const currentIdx = Math.max(0, stageOrder.indexOf(broadcast.appTeamStatus || 'queued'));
            const done = idx <= currentIdx;
            return (
              <div
                key={step.key}
                className={`px-2 py-2 border text-center ${
                  done
                    ? broadcast.appTeamStatus === 'delivered'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                      : 'bg-white border-[#9E1B32] text-[#171514]'
                    : 'bg-[#F3F0EA] border-[#E7E3DC] text-[#8A8178]'
                }`}
              >
                <p className="text-[10px] font-mono uppercase tracking-wider">Step {idx + 1}</p>
                <p className="text-[11px] font-medium mt-0.5 truncate">{step.label}</p>
              </div>
            );
          })}
        </div>
      ) : (
        /* Progressive Expanding Radius Stepper */
        <div className="grid grid-cols-5 gap-1.5">
          {broadcast.ringsKm.map((km, idx) => {
            const isCurrent = idx === broadcast.currentRingIndex && broadcast.status === 'searching';
            const isAcceptedRing = broadcast.acceptedRingIndex === idx;
            const isPassed = idx < broadcast.currentRingIndex;
            const ringPingsCount = broadcast.pings.filter((p) => p.ringIndex === idx).length;
            return (
              <div
                key={km}
                className={`px-2 py-1.5 border text-center ${
                  isAcceptedRing
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                    : isCurrent
                      ? 'bg-white border-[#9E1B32] text-[#9E1B32]'
                      : isPassed
                        ? 'bg-white border-[#DCD5CA] text-[#57524C]'
                        : 'bg-[#F3F0EA] border-[#E7E3DC] text-[#8A8178]'
                }`}
              >
                <p className="text-[10px] font-mono uppercase tracking-wider">Ring {idx + 1}</p>
                <p className="text-[11px] font-semibold font-mono tabular-nums">
                  {formatRingShort(km)}
                </p>
                <p className="text-[10px] font-mono tabular-nums">
                  {ringPingsCount > 0 ? `${ringPingsCount} alerted` : isPassed ? '0 nearby' : '—'}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Notified Vendors Summary */}
      {!isAppTeam && broadcast.pings.length > 0 && (
        <div className="border border-[#E7E3DC] bg-white divide-y divide-[#EFECE6]">
          {broadcast.pings.slice(0, 5).map((p) => (
            <div
              key={`${p.vendorId}-${p.ringIndex}`}
              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-medium text-[#171514]">{p.vendorName}</span>
                <span className="text-[#6A625A] ml-1.5">
                  · {p.vendorCity} ·{' '}
                  <span className="font-mono tabular-nums">{p.distanceKm.toFixed(1)} km</span>
                </span>
              </div>
              <span
                className={`text-[11px] font-medium shrink-0 ${
                  p.status === 'accepted'
                    ? 'text-emerald-700'
                    : p.status === 'declined'
                      ? 'text-[#9E1B32]'
                      : p.status === 'expired'
                        ? 'text-[#8A8178]'
                        : 'text-amber-700'
                }`}
              >
                {p.status === 'accepted'
                  ? 'Accepted'
                  : p.status === 'declined'
                    ? 'Passed'
                    : p.status === 'expired'
                      ? 'Timed Out'
                      : 'Alerted'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Latest Status Update */}
      {broadcast.escalationLog.length > 0 && (
        <div className="flex items-start gap-1.5 text-[11px] text-[#57524C]">
          <Compass className="w-3.5 h-3.5 text-[#9E1B32] shrink-0 mt-0.5" />
          <span>{broadcast.escalationLog[broadcast.escalationLog.length - 1].reason}</span>
        </div>
      )}
    </div>
  );
}

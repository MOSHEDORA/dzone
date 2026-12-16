import React, { useEffect, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  MapPin,
  Navigation,
  Radio,
  RotateCcw,
  Store,
  Wrench,
  X,
} from 'lucide-react';

interface OlaRapidoSearchRadarProps {
  mode: 'product' | 'service';
  scanning: boolean;
  query: string;
  locationLabel?: string;
  matchCount?: number;
  inStockOrOnlineCount?: number;
  onRescan?: () => void;
  onDismiss?: () => void;
}

const PRODUCT_PHASES = [
  'Scanning nearby D-Zone stores & fulfillment hubs...',
  'Checking live local inventory & rider ETAs...',
  'Ranking closest stores & best prices near you...',
];

const SERVICE_PHASES = [
  'Scanning surrounding streets for online specialists...',
  'Pinging verified technicians & delivery partners...',
  'Calculating shortest ETA routes & live rates...',
];

export const OlaRapidoSearchRadar: React.FC<OlaRapidoSearchRadarProps> = ({
  mode,
  scanning,
  query,
  locationLabel,
  matchCount = 0,
  inStockOrOnlineCount = 0,
  onRescan,
  onDismiss,
}) => {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    if (!scanning) {
      setPhaseIdx(2);
      return;
    }
    setPhaseIdx(0);
    const t1 = window.setTimeout(() => setPhaseIdx(1), 500);
    const t2 = window.setTimeout(() => setPhaseIdx(2), 1050);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [scanning, query, locationLabel]);

  const phases = mode === 'service' ? SERVICE_PHASES : PRODUCT_PHASES;
  const activePhaseText = scanning
    ? phases[phaseIdx]
    : mode === 'service'
      ? `Found ${matchCount} matching ${matchCount === 1 ? 'package' : 'packages'} · ${inStockOrOnlineCount} nearby ${inStockOrOnlineCount === 1 ? 'specialist' : 'specialists'} on radar`
      : `Found ${matchCount} ${matchCount === 1 ? 'product' : 'products'} · ${inStockOrOnlineCount} ready in local stock`;

  const cleanLoc = (locationLabel || '').trim() || 'your zone';
  const cleanQuery = (query || '').trim();

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-[#2B2623] bg-[#141210] text-white shadow-lg"
      role="status"
      aria-live="polite"
    >
      {/* Animated Urban Street Grid SVG Map Backdrop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left/Center: Live Ola/Rapido Radar Map Canvas */}
        <div className="lg:col-span-7 relative h-[220px] sm:h-[250px] bg-[#191614] overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10">
          {/* Vector Street Grid & Route Polylines */}
          <svg
            viewBox="0 0 600 320"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
            aria-hidden="true"
          >
            <defs>
              <pattern id="dzone-city-grid" width="48" height="48" patternUnits="userSpaceOnUse">
                <path
                  d="M 48 0 L 0 0 0 48"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width="600" height="320" fill="url(#dzone-city-grid)" />

            {/* Major Diagonal & Cross Roads */}
            <path
              d="M -20 90 Q 170 115 300 160 T 620 210"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="4"
            />
            <path
              d="M 110 -10 L 210 155 L 295 330"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="3.5"
            />
            <path
              d="M 460 -10 Q 380 120 300 160 T 140 330"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="3.5"
            />

            {/* Active Pickup Routes from Partners to Center Pin */}
            <path
              d="M 135 85 L 215 122 L 300 160"
              fill="none"
              stroke={scanning ? '#F59E0B' : '#10B981'}
              strokeWidth="2.5"
              strokeDasharray="6 5"
              opacity={scanning ? 0.85 : 0.95}
            />
            <path
              d="M 455 92 L 378 130 L 300 160"
              fill="none"
              stroke={scanning ? '#F59E0B' : '#10B981'}
              strokeWidth="2.5"
              strokeDasharray="6 5"
              opacity={scanning ? 0.8 : 0.9}
            />
            <path
              d="M 210 250 L 260 200 L 300 160"
              fill="none"
              stroke="#E8D5B0"
              strokeWidth="2"
              strokeDasharray="5 5"
              opacity="0.7"
            />
          </svg>

          {/* Expanding Concentric Ola/Rapido Radar Rings from Center */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
              {/* Static Subtle Range Circles */}
              <div className="absolute inset-6 rounded-full border border-emerald-400/20" />
              <div className="absolute inset-0 rounded-full border border-amber-300/15" />

              {/* Animated Expanding Sonar Rings */}
              {scanning && (
                <>
                  <span className="radar-ring-1 absolute inset-2 rounded-full border-2 border-amber-400/70 bg-amber-400/10" />
                  <span className="radar-ring-2 absolute inset-2 rounded-full border-2 border-emerald-400/65 bg-emerald-400/5" />
                  <span className="radar-ring-3 absolute inset-2 rounded-full border border-[#E8D5B0]/60" />

                  {/* Rotating Conic Radar Sweep Beam */}
                  <div
                    className="radar-sweep absolute inset-2 rounded-full"
                    style={{
                      background:
                        'conic-gradient(from 0deg, rgba(245, 158, 11, 0.34) 0deg, rgba(16, 185, 129, 0.14) 52deg, transparent 105deg, transparent 360deg)',
                    }}
                  />
                </>
              )}

              {/* Center User Location Pin */}
              <div className="relative z-10 flex flex-col items-center">
                <div className="px-2 py-0.5 rounded bg-[#9E1B32] text-white text-[10px] font-semibold tracking-wide shadow-md mb-1 whitespace-nowrap">
                  {cleanLoc}
                </div>
                <div className="relative flex items-center justify-center">
                  <span
                    className={`w-9 h-9 rounded-full ${
                      scanning ? 'bg-amber-400/30 animate-ping' : 'bg-emerald-400/25'
                    } absolute`}
                  />
                  <span className="w-5 h-5 rounded-full bg-[#9E1B32] border-2 border-white shadow-lg flex items-center justify-center">
                    <Navigation className="w-2.5 h-2.5 text-white" />
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Animated Moving Rider / Technician / Store Pins on Map */}
          <div className="rider-cruise-a absolute top-7 left-10 sm:left-16 z-10 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#1F1C1A]/95 border border-amber-400/45 shadow-md text-[11px]">
            <Bike className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="font-mono text-white/95 tabular-nums">0.9 km</span>
          </div>

          <div className="rider-cruise-b absolute top-9 right-8 sm:right-14 z-10 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#1F1C1A]/95 border border-emerald-400/45 shadow-md text-[11px]">
            {mode === 'service' ? (
              <Wrench className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Store className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="font-mono text-white/95 tabular-nums">1.4 km</span>
          </div>

          <div className="rider-cruise-c absolute bottom-7 left-14 sm:left-24 z-10 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#1F1C1A]/95 border border-[#E8D5B0]/45 shadow-md text-[11px]">
            <Bike className="w-3.5 h-3.5 text-[#E8D5B0] shrink-0" />
            <span className="font-mono text-white/95 tabular-nums">2.1 km</span>
          </div>

          <div className="hidden sm:flex rider-cruise-a absolute bottom-8 right-12 z-10 items-center gap-1.5 px-2 py-1 rounded-lg bg-[#1F1C1A]/95 border border-emerald-400/40 shadow-md text-[11px]">
            {mode === 'service' ? (
              <Wrench className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Store className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="font-mono text-white/95 tabular-nums">2.8 km</span>
          </div>
        </div>

        {/* Right Panel: Live Rapido/Ola Search Progress & Status */}
        <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-4 bg-gradient-to-br from-[#181513] to-[#110F0E]">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                {scanning ? (
                  <Radio className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>
                  {scanning
                    ? mode === 'service'
                      ? 'Searching Nearby Specialists'
                      : 'Searching Nearby Stores & Catalog'
                    : 'Nearby Match Complete'}
                </span>
              </div>
              {onDismiss && !scanning && (
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Hide search radar"
                  className="p-1 text-white/50 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div>
              <h3 className="font-editorial text-2xl font-semibold text-white leading-snug">
                {cleanQuery ? `"${cleanQuery}"` : mode === 'service' ? 'Finding nearby specialists' : 'Scanning all 12 departments'}
              </h3>
              <p className="text-xs sm:text-sm text-white/75 mt-1 leading-relaxed">
                {activePhaseText}
              </p>
            </div>

            {/* Clean Step-by-Step Progress Track (Ola/Rapido style) */}
            <div className="space-y-2 pt-1">
              {phases.map((label, idx) => {
                const done = !scanning || phaseIdx > idx;
                const current = scanning && phaseIdx === idx;
                return (
                  <div key={label} className="flex items-center gap-2.5 text-xs">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        done
                          ? 'bg-emerald-400'
                          : current
                            ? 'bg-amber-400 animate-ping'
                            : 'bg-white/25'
                      }`}
                    />
                    <span
                      className={
                        done
                          ? 'text-emerald-200'
                          : current
                            ? 'text-white font-medium'
                            : 'text-white/45'
                      }
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-white/70">
              <MapPin className="w-3.5 h-3.5 text-[#E8D5B0]" />
              <span>Area: {cleanLoc}</span>
            </span>
            {onRescan && !scanning && (
              <button
                type="button"
                onClick={onRescan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Re-scan Area</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

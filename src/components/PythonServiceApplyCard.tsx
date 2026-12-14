import { Bot, CheckCircle2, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { formatINR } from '../lib/format';
import {
  runPythonServiceApplyAgent,
  type PythonServiceApplyResponse,
} from '../lib/pyModelClient';

interface PythonServiceApplyCardProps {
  mode?: 'onboarding' | 'package';
  userName?: string;
  currentCity?: string;
  currentArea?: string;
  currentPostalCode?: string;
  onApplied: (result: PythonServiceApplyResponse) => void;
  autoPublishStarter?: boolean;
  onToggleAutoPublishStarter?: (checked: boolean) => void;
}

const QUICK_APPLY_PRESETS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Mobile & Laptop Tech',
    prompt:
      'Mobile and laptop repair technician for screen, battery, OS and Wi-Fi setup, 4 years experience, 15 km radius, ₹299 visit',
  },
  {
    label: 'Delivery Boy',
    prompt:
      'Delivery boy with bike for kirana, food, medicine and local parcel pickup & drop, 2 years experience, 15 km radius, ₹99',
  },
  {
    label: 'Kooli / Coolie Helper',
    prompt:
      'Kooli and coolie daily helper for loading, unloading, heavy lifting and house shifting, 3 years experience, daily wage ₹500',
  },
  {
    label: 'Bike Mechanic',
    prompt:
      'Bike and two-wheeler mechanic for roadside puncture, breakdown rescue, battery jumpstart and servicing, 5 years exp, ₹249',
  },
  {
    label: 'Electrician & AC Tech',
    prompt:
      'Electrician, plumber and AC repair technician for wiring, switchboards, leaks and foam-jet AC servicing, 6 years exp',
  },
];

export function PythonServiceApplyCard({
  mode = 'onboarding',
  userName,
  currentCity,
  currentArea,
  currentPostalCode,
  onApplied,
  autoPublishStarter = true,
  onToggleAutoPublishStarter,
}: PythonServiceApplyCardProps) {
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<PythonServiceApplyResponse | null>(null);

  const runAgent = async (textToRun?: string) => {
    const query = (textToRun ?? prompt).trim();
    if (!query) {
      setError(
        'Tell the Python agent what service you offer (e.g. "I am Raju, mobile technician in Kakinada 533001, 4 years exp").'
      );
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await runPythonServiceApplyAgent({
        prompt: query,
        userName,
        currentCity,
        currentArea,
        currentPostalCode,
      });
      setLastResult(res);
      onApplied(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Python apply agent right now.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="bg-[#FAF9F7] border border-[#171514] p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9E1B32] inline-flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5" />
            <span>
              {mode === 'package'
                ? 'Python Service Draft Agent'
                : 'Python Quick-Apply Agent · Easier Onboarding'}
            </span>
          </p>
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] mt-0.5">
            {mode === 'package'
              ? 'Describe your service in 1 line to auto-fill package details'
              : 'Describe your work in 1 line — Python fills your entire application'}
          </h2>
          <p className="text-xs text-[#57524C] mt-1 max-w-2xl leading-relaxed">
            {mode === 'package'
              ? 'Type your work and price (e.g. "Mobile screen & battery repair ₹299" or "Kooli shifting helper ₹500") and our Python ML engine instantly fills category, title, description, MRP, and duration.'
              : 'Works for Mobile/Laptop Technicians, Delivery Boys, Kooli/Coolie Helpers, Bike/Car Mechanics, Drivers, Maids, Electricians & all 22 services. Just type your name, skill, city/PIN, and years of experience.'}
          </p>
        </div>
      </div>

      {/* One-Tap Worker Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-[#6A625A] mr-1">Quick examples:</span>
        {QUICK_APPLY_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={running}
            onClick={() => {
              const citySuffix = currentCity ? ` in ${currentCity}` : '';
              const pinSuffix = currentPostalCode ? ` ${currentPostalCode}` : '';
              const fullPrompt = `${preset.prompt}${citySuffix}${pinSuffix}`;
              setPrompt(fullPrompt);
              void runAgent(fullPrompt);
            }}
            className="px-2.5 py-1.5 bg-white border border-[#DCD5CA] hover:border-[#171514] text-[11px] font-medium text-[#171514] transition-colors cursor-pointer disabled:opacity-60"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Natural Language Input + Run Button */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void runAgent();
            }
          }}
          placeholder='e.g. "I am Ravi, mobile & laptop technician in Madhapur Hyderabad 500081, 4 years exp, ₹299"'
          className="flex-1 min-h-[44px] px-3.5 bg-white border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
        />
        <button
          type="button"
          disabled={running}
          onClick={() => void runAgent()}
          className="min-h-[44px] px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 shrink-0"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing...</span>
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4 text-[#F4B8C2]" />
              <span>{mode === 'package' ? 'Auto-Fill Package' : 'Auto-Fill Application'}</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2">{error}</p>
      )}

      {/* Structured Preview of What Python Agent Filled */}
      {lastResult && (
        <div className="bg-white border border-emerald-300 p-4 space-y-3">
          <div className="flex items-start gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-[#171514]">{lastResult.reply}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {lastResult.matchedCategories.map((m) => (
                  <span
                    key={m.category}
                    className="px-2 py-0.5 bg-[#FAF9F7] border border-[#E7E3DC] text-[11px] font-medium text-[#171514]"
                  >
                    {m.category} · <span className="font-mono text-emerald-700">{Math.round(m.confidence * 100)}%</span>
                  </span>
                ))}
              </div>
              {lastResult.draft.kycHint && mode === 'onboarding' && (
                <p className="text-[11px] text-[#57524C] pt-1">
                  <strong>KYC Tip:</strong> {lastResult.draft.kycHint}
                </p>
              )}
            </div>
          </div>

          {mode === 'onboarding' && lastResult.draft.suggestedPackage && onToggleAutoPublishStarter && (
            <div className="pt-2.5 border-t border-[#EFECE6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#4A453F]">
                <Sparkles className="w-3.5 h-3.5 text-[#9E1B32] shrink-0" />
                <span>
                  Starter Package Ready:{' '}
                  <strong className="text-[#171514]">{lastResult.draft.suggestedPackage.title}</strong>{' '}
                  ({formatINR(lastResult.draft.suggestedPackage.price)})
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#171514] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={autoPublishStarter}
                  onChange={(e) => onToggleAutoPublishStarter(e.target.checked)}
                  className="w-4 h-4 accent-[#9E1B32]"
                />
                <span>Auto-publish package on submit</span>
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

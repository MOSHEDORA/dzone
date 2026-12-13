import {
  AlertCircle,
  BookOpen,
  Check,
  Cpu,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatINR } from '../lib/format';
import {
  askPyModel,
  extractUrlWithPyModel,
  fetchPyModelStatus,
  syncPyModelFeatures,
  teachPyModel,
  type ExtractedUrlData,
  type PyModelStatus,
} from '../lib/pyModelClient';
import { updateProductFromExtractedUrl } from '../lib/storeService';
import {
  VALID_CATEGORIES,
  VALID_SERVICE_CATEGORIES,
  type Order,
  type Product,
  type ProductCategory,
} from '../types';

interface InternalPythonModelPanelProps {
  products: Product[];
  orders?: Order[];
  canUpdateProducts: boolean;
  onNotify: (msg: string) => void;
}

interface ModelTurn {
  role: 'user' | 'model';
  text: string;
  intent?: string;
}

const ALL_TRAINING_CATEGORIES = [...VALID_CATEGORIES, ...VALID_SERVICE_CATEGORIES];

export function InternalPythonModelPanel({
  products,
  orders = [],
  canUpdateProducts,
  onNotify,
}: InternalPythonModelPanelProps) {
  const [status, setStatus] = useState<PyModelStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // URL Fetcher & Updater state
  const [urlInput, setUrlInput] = useState('');
  const [urlTargetType, setUrlTargetType] = useState<'product' | 'service'>('product');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedUrlData | null>(null);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [updatingProduct, setUpdatingProduct] = useState(false);

  // Natural-language Python command runner
  const [commandInput, setCommandInput] = useState('');
  const [runningCommand, setRunningCommand] = useState(false);
  const [commandHistory, setCommandHistory] = useState<ModelTurn[]>([
    {
      role: 'model',
      text: 'D-Zone Full-App Python ML Engine is active and trained across all app features (Storefront, Services, Agent URL Extractor, Seller Hub, Assisted Medicines/Kirana, Support & SLA, Delivery Boy, Reviews & Seller Score, Refunds/Replacements, Cancellations Auto-Reply, and Admin RBAC). Any newly added future feature is automatically discovered and trained.',
    },
  ]);

  // Manual Teach / Retrain & Full Feature Sync state
  const [teachKeyword, setTeachKeyword] = useState('');
  const [teachCategory, setTeachCategory] = useState<string>(VALID_CATEGORIES[0]);
  const [teachNote, setTeachNote] = useState('');
  const [trainingRule, setTrainingRule] = useState(false);
  const [syncingFeatures, setSyncingFeatures] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const data = await fetchPyModelStatus();
      setStatus(data);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to load Python model metrics.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].productId);
    }
  }, [products, selectedProductId]);

  const buildSnapshot = () => ({
    products: products.slice(0, 120).map((p) => ({
      productId: p.productId,
      title: p.title,
      category: p.category,
      price: p.price,
      stock: p.stock,
      status: p.status,
    })),
    orders: orders.slice(0, 120).map((o) => ({
      orderNumber: o.orderNumber,
      productTitle: o.productTitle,
      totalAmount: o.totalAmount,
      status: o.status,
    })),
  });

  const handleFetchUrl = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUrl = urlInput.trim();
    if (!cleanUrl || fetchingUrl) return;
    setFetchingUrl(true);
    setUrlError(null);
    try {
      const data = await extractUrlWithPyModel(cleanUrl, urlTargetType);
      setExtracted(data);
      onNotify(`Python model extracted "${data.title}" (${data.category}).`);
      void loadStatus();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Could not fetch URL.');
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleApplyExtractedToProduct = async () => {
    if (!extracted || !selectedProductId || updatingProduct) return;
    const target = products.find((p) => p.productId === selectedProductId);
    if (!target) {
      onNotify('Select a valid product to update.');
      return;
    }
    setUpdatingProduct(true);
    try {
      const categoryIfValid = VALID_CATEGORIES.includes(extracted.category as ProductCategory)
        ? (extracted.category as ProductCategory)
        : undefined;

      await updateProductFromExtractedUrl(target, {
        title: extracted.title,
        brand: extracted.brand,
        category: categoryIfValid,
        subCategory: extracted.subCategory,
        description: extracted.description,
        price: extracted.price ?? undefined,
        mrp: extracted.mrp ?? undefined,
        color: extracted.color || undefined,
        fabric: extracted.fabric || undefined,
      });
      onNotify(`Updated "${target.title}" with details fetched from ${extracted.sourceDomain}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update product details.');
    } finally {
      setUpdatingProduct(false);
    }
  };

  const runCommand = async (rawPrompt: string) => {
    const clean = rawPrompt.trim();
    if (!clean || runningCommand) return;

    setCommandHistory((prev) => [...prev, { role: 'user', text: clean }]);
    setCommandInput('');
    setRunningCommand(true);

    try {
      const res = await askPyModel(clean, buildSnapshot());
      setCommandHistory((prev) => [
        ...prev,
        { role: 'model', text: res.reply, intent: res.intent },
      ]);
      if (res.extractedData) {
        setExtracted(res.extractedData);
      }
      if (res.metrics) {
        setStatus(res.metrics);
      }
    } catch (err) {
      setCommandHistory((prev) => [
        ...prev,
        {
          role: 'model',
          text: err instanceof Error ? err.message : 'Python model could not process that request.',
        },
      ]);
    } finally {
      setRunningCommand(false);
    }
  };

  const handleCommandSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runCommand(commandInput);
  };

  const handleTeachRule = async (e: FormEvent) => {
    e.preventDefault();
    if ((!teachKeyword.trim() && !teachNote.trim()) || trainingRule) return;
    setTrainingRule(true);
    try {
      const updated = await teachPyModel({
        keyword: teachKeyword.trim(),
        category: teachCategory,
        text: teachNote.trim() || `Map "${teachKeyword.trim()}" to ${teachCategory}`,
      });
      setStatus(updated);
      setTeachKeyword('');
      setTeachNote('');
      onNotify('Internal Python model retrained with your new rule.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to train model.');
    } finally {
      setTrainingRule(false);
    }
  };

  const handleSyncAllFeatures = async () => {
    if (syncingFeatures) return;
    setSyncingFeatures(true);
    try {
      const updated = await syncPyModelFeatures();
      setStatus(updated);
      onNotify(
        `Python ML retrained across ${updated.trainedFeaturesCount ?? 12} app features (${updated.vocabSize} terms, Epoch #${updated.trainedEpochs}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to scan and retrain app features.');
    } finally {
      setSyncingFeatures(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Python Engine KPI Strip */}
      <div className="bg-white border border-[#E7E3DC] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
          <div>
            <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>{status?.engine || 'D-Zone Internal Python ML Engine'}</span>
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[#171514] mt-0.5">
              Internal Python Model &amp; Auto-Training Hub
            </h2>
            <p className="text-xs text-[#57524C] mt-0.5">
              Trained across all D-Zone features &amp; live operational data stores. Automatically
              discovers and auto-trains on newly added UI modules, API routes, data stores, and live
              usage in the future.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncAllFeatures()}
              disabled={syncingFeatures}
              className="gloss-btn min-h-[38px] px-3.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {syncingFeatures ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              <span>{syncingFeatures ? 'Scanning & Retraining...' : 'Scan & Retrain All Features'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loadingStatus}
              className="min-h-[38px] px-3 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {statusError && (
          <div className="mt-4 p-3 bg-[#FDF2F2] border border-[#F5C2C7] text-xs text-[#9E1B32] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{statusError}</span>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-6 gap-4 pt-4">
          <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
            <p className="text-xs text-[#6A625A]">Trained Features</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#9E1B32] mt-1">
              {status ? (status.trainedFeaturesCount ?? 12) : '—'}
            </p>
            <p className="text-[11px] text-[#6A625A] mt-0.5">
              {status?.autoDiscoveredFeaturesCount
                ? `+${status.autoDiscoveredFeaturesCount} auto-discovered`
                : 'Auto-discovery active'}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
            <p className="text-xs text-[#6A625A]">Training Epochs</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {status ? status.trainedEpochs : '—'}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
            <p className="text-xs text-[#6A625A]">Learned Events</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {status ? status.totalEvents : '—'}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
            <p className="text-xs text-[#6A625A]">Vocabulary Terms</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {status ? status.vocabSize : '—'}
            </p>
          </div>
          <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
            <p className="text-xs text-[#6A625A]">URLs Imported</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {status ? status.urlsImportedCount : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6A625A]">Taught Rules</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
              {status ? status.learnedRulesCount : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: Command Runner + URL Fetcher & Live Detail Updater */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Natural-Language Python Task Runner */}
        <section className="xl:col-span-7 bg-white border border-[#E7E3DC] flex flex-col">
          <div className="px-5 py-4 border-b border-[#EFECE6]">
            <h3 className="text-base font-semibold text-[#171514]">
              Ask the Internal Python Model
            </h3>
            <p className="text-xs text-[#6A625A] mt-0.5">
              Run any task: paste a URL to fetch details, inspect user search &amp; feedback trends,
              audit stock, classify items, or teach new category mappings.
            </p>
          </div>

          <div className="p-4 sm:p-5 space-y-3 max-h-[380px] overflow-y-auto bg-[#FAF9F7]">
            {commandHistory.map((turn, idx) => (
              <div
                key={idx}
                className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[90%] px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                    turn.role === 'user'
                      ? 'bg-[#171514] text-white'
                      : 'bg-white border border-[#E7E3DC] text-[#171514]'
                  }`}
                >
                  {turn.role === 'model' && (
                    <p className="text-[11px] font-medium text-[#9E1B32] mb-1">
                      Python Model{turn.intent ? ` · ${turn.intent.replace('_', ' ')}` : ''}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{turn.text}</p>
                </div>
              </div>
            ))}

            {runningCommand && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#E7E3DC] px-3.5 py-2.5 text-xs text-[#57524C] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9E1B32]" />
                  <span>Running Python model...</span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Command Presets across ALL App Features */}
          <div className="px-4 py-2.5 bg-white border-t border-[#EFECE6] flex flex-wrap gap-1.5">
            {[
              'Full app health report across all features',
              'Delivery boy dispatch status',
              'Support tickets & SLA violations',
              'Seller score & customer reviews leaderboard',
              'Refunds, replacements & cancellation reasons',
              'Assisted medicines & kirana desk status',
              'Show out of stock & low stock products',
              'Summarize user searches, suggestions & feedback',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={runningCommand}
                onClick={() => void runCommand(preset)}
                className="px-2.5 py-1.5 border border-[#E7E3DC] hover:border-[#9E1B32] hover:text-[#9E1B32] text-xs text-[#4A453F] transition-colors cursor-pointer disabled:opacity-50"
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleCommandSubmit}
            className="p-4 bg-white border-t border-[#EFECE6] flex items-center gap-2"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              disabled={runningCommand}
              placeholder="Paste a URL, ask for user trends, audit stock, or teach a rule..."
              className="flex-1 min-h-[42px] px-3.5 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
            />
            <button
              type="submit"
              disabled={runningCommand || !commandInput.trim()}
              className="gloss-btn min-h-[42px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Run</span>
            </button>
          </form>
        </section>

        {/* Right 5 cols: Direct URL Fetcher & Live Catalog Updater */}
        <section className="xl:col-span-5 bg-white border border-[#E7E3DC] p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#171514] inline-flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#9E1B32] shrink-0" />
              <span>Fetch URL &amp; Update Listing Details</span>
            </h3>
            <p className="text-xs text-[#6A625A] mt-0.5">
              Enter any public webpage URL. The Python engine extracts metadata, price, brand, and
              predicted category so you can update a product immediately.
            </p>
          </div>

          <form onSubmit={handleFetchUrl} className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setUrlTargetType('product')}
                className={`flex-1 min-h-[36px] text-xs font-medium border transition-colors cursor-pointer ${
                  urlTargetType === 'product'
                    ? 'bg-[#171514] text-white border-[#171514]'
                    : 'bg-white text-[#4A453F] border-[#DCD5CA]'
                }`}
              >
                Product URL
              </button>
              <button
                type="button"
                onClick={() => setUrlTargetType('service')}
                className={`flex-1 min-h-[36px] text-xs font-medium border transition-colors cursor-pointer ${
                  urlTargetType === 'service'
                    ? 'bg-[#171514] text-white border-[#171514]'
                    : 'bg-white text-[#4A453F] border-[#DCD5CA]'
                }`}
              >
                Service URL
              </button>
            </div>

            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/product-page"
              className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
            />

            <button
              type="submit"
              disabled={fetchingUrl || !urlInput.trim()}
              className="gloss-btn w-full min-h-[42px] px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {fetchingUrl ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Fetching &amp; Classifying in Python...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Fetch &amp; Extract URL Data</span>
                </>
              )}
            </button>
          </form>

          {urlError && (
            <div className="p-3 bg-[#FDF2F2] border border-[#F5C2C7] text-xs text-[#9E1B32]">
              {urlError}
            </div>
          )}

          {extracted && (
            <div className="pt-4 border-t border-[#EFECE6] space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-[#171514]">{extracted.title}</p>
                  <p className="text-[#6A625A] mt-0.5">
                    {extracted.brand} · {extracted.category} (
                    {Math.round(extracted.confidence * 100)}% confidence)
                  </p>
                </div>
                {extracted.price ? (
                  <span className="font-mono font-semibold text-sm text-[#171514] tabular-nums shrink-0">
                    {formatINR(extracted.price)}
                  </span>
                ) : null}
              </div>

              <p className="text-[#4A453F] leading-relaxed line-clamp-3">
                {extracted.description}
              </p>

              <p className="text-[11px] text-[#6A625A] truncate">
                Source: {extracted.sourceDomain} · Sub-category: {extracted.subCategory}
              </p>

              {canUpdateProducts && products.length > 0 && (
                <div className="pt-3 border-t border-[#EFECE6] space-y-2">
                  <label className="block text-[11px] font-medium text-[#4A453F]">
                    Apply fetched details to an existing catalog product:
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 border border-[#DCD5CA] bg-white text-xs text-[#171514]"
                  >
                    {products.map((p) => (
                      <option key={p.productId} value={p.productId}>
                        {p.title} ({formatINR(p.price)} · Stock {p.stock})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={updatingProduct}
                    onClick={() => void handleApplyExtractedToProduct()}
                    className="w-full min-h-[40px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {updatingProduct ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>{updatingProduct ? 'Updating Product...' : 'Update Selected Product'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Auto-Trained User Signals + Teach Rule Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Learned User Searches, Suggestions & Feedback */}
        <section className="lg:col-span-7 bg-white border border-[#E7E3DC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
            <div>
              <h3 className="text-base font-semibold text-[#171514]">
                Live Auto-Training Feed (Searches, Suggestions &amp; Feedback)
              </h3>
              <p className="text-xs text-[#6A625A]">
                Every customer search, suggestion, feedback rating, and browse action automatically
                trains the Python model weights.
              </p>
            </div>
            {status && (
              <div className="text-xs text-[#57524C] font-mono tabular-nums">
                +{status.sentimentTotals.positive} / {status.sentimentTotals.neutral} / -
                {status.sentimentTotals.negative}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
            <div className="space-y-2">
              <p className="font-semibold text-[#171514]">Top Learned User Searches</p>
              {status && status.topSearches.length > 0 ? (
                <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6]">
                  {status.topSearches.slice(0, 6).map((item) => (
                    <div
                      key={item.query}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#171514] truncate">{item.query}</span>
                      <span className="font-mono tabular-nums text-[#6A625A] shrink-0">
                        {item.count}x
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[#6A625A] py-2">
                  No buyer searches captured yet. Searches in Shop &amp; Services train here
                  automatically.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-[#171514]">Latest User Suggestions &amp; Feedback</p>
              {status &&
              (status.recentSuggestions.length > 0 || status.recentFeedback.length > 0) ? (
                <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6]">
                  {[...status.recentSuggestions, ...status.recentFeedback]
                    .slice(0, 5)
                    .map((entry, idx) => (
                      <div key={idx} className="py-2 space-y-0.5">
                        <p className="text-[#171514] leading-snug">{entry.text}</p>
                        <p className="text-[11px] text-[#6A625A]">
                          {entry.category || 'General'} · {entry.sentiment || 'neutral'} ·{' '}
                          {entry.user || 'shopper'}
                        </p>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-[#6A625A] py-2">
                  No customer suggestions or feedback submitted yet.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Teach & Reinforce Python Model Directly */}
        <section className="lg:col-span-5 bg-white border border-[#E7E3DC] p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#171514] inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#9E1B32] shrink-0" />
              <span>Teach &amp; Retrain Python Model</span>
            </h3>
            <p className="text-xs text-[#6A625A] mt-0.5">
              Add a permanent keyword-to-category mapping or operational note to reinforce the
              classifier immediately.
            </p>
          </div>

          <form onSubmit={handleTeachRule} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Keyword / Product Term
              </label>
              <input
                type="text"
                value={teachKeyword}
                onChange={(e) => setTeachKeyword(e.target.value)}
                placeholder="e.g. cold pressed coconut oil"
                className="w-full min-h-[40px] px-3 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Target Category
              </label>
              <select
                value={teachCategory}
                onChange={(e) => setTeachCategory(e.target.value)}
                className="w-full min-h-[40px] px-3 border border-[#DCD5CA] bg-white text-sm text-[#171514]"
              >
                {ALL_TRAINING_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Training Instruction / Note (optional)
              </label>
              <input
                type="text"
                value={teachNote}
                onChange={(e) => setTeachNote(e.target.value)}
                placeholder="e.g. Always classify cold pressed oils under Groceries & Essentials"
                className="w-full min-h-[40px] px-3 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
              />
            </div>

            <button
              type="submit"
              disabled={trainingRule || (!teachKeyword.trim() && !teachNote.trim())}
              className="w-full min-h-[42px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
            >
              {trainingRule ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cpu className="w-4 h-4" />
              )}
              <span>{trainingRule ? 'Retraining Model...' : 'Train & Save Rule'}</span>
            </button>
          </form>

          {status && status.recentRules.length > 0 && (
            <div className="pt-3 border-t border-[#EFECE6] space-y-1.5">
              <p className="text-[11px] font-medium text-[#6A625A]">Recent Learned Rules</p>
              {status.recentRules.slice(0, 4).map((r, idx) => (
                <p key={idx} className="text-xs text-[#171514] truncate">
                  {r.keyword && r.category ? `${r.keyword} → ${r.category}` : r.text}
                </p>
              ))}
            </div>
          )}
        </section>
      </div>
      {/* Full-App Trained Features & Future Auto-Discovery Registry */}
      {status && status.trainedFeatures && status.trainedFeatures.length > 0 && (
        <section className="bg-white border border-[#E7E3DC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
            <div>
              <h3 className="text-base font-semibold text-[#171514] inline-flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#9E1B32] shrink-0" />
                <span>
                  Trained App Features &amp; Future Auto-Discovery Registry (
                  {status.trainedFeatures.length})
                </span>
              </h3>
              <p className="text-xs text-[#6A625A] mt-0.5">
                Every existing feature is trained into the Python ML classifier, and any newly added
                UI module, API endpoint, or operational data store is automatically discovered and
                retrained on boot and on live usage.
              </p>
            </div>
            {status.lastFeatureSyncAt && (
              <span className="text-[11px] font-mono text-[#6A625A] tabular-nums">
                Last sync: {new Date(status.lastFeatureSyncAt).toLocaleString('en-IN')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {status.trainedFeatures.map((feat) => (
              <div
                key={feat.featureId}
                className="border border-[#EAE5DD] bg-[#FAF9F7] p-3.5 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#171514]">{feat.name}</p>
                    <span
                      className={`text-[10px] font-mono shrink-0 ${
                        feat.autoDiscovered ? 'text-[#9E1B32] font-semibold' : 'text-[#6A625A]'
                      }`}
                    >
                      {feat.autoDiscovered ? 'Auto-Discovered' : feat.domain}
                    </span>
                  </div>
                  {feat.capabilities && feat.capabilities.length > 0 && (
                    <p className="text-[11px] text-[#57524C] mt-1 line-clamp-2 leading-relaxed">
                      {feat.capabilities[0]}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#6A625A] pt-2 border-t border-[#EFECE6]">
                  <span>{feat.trainedSamples} trained samples</span>
                  <span>
                    {feat.endpoints.length > 0
                      ? `${feat.endpoints.length} API`
                      : feat.components.length > 0
                        ? `${feat.components.length} UI`
                        : 'Live'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {status.recentFeatureEvents && status.recentFeatureEvents.length > 0 && (
            <div className="pt-3 border-t border-[#EFECE6] space-y-2">
              <p className="text-xs font-semibold text-[#171514]">
                Recent Live Auto-Training Events Across App Features
              </p>
              <div className="divide-y divide-[#EFECE6] text-xs">
                {status.recentFeatureEvents.slice(0, 6).map((ev, idx) => (
                  <div
                    key={`${ev.featureId}-${idx}`}
                    className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-[#171514] font-medium">{ev.featureName}</span>
                    <span className="text-[#57524C] truncate max-w-md">{ev.summary}</span>
                    <span className="text-[11px] font-mono text-[#8A8178]">
                      {new Date(ev.at).toLocaleTimeString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

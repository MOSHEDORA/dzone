import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCircle2, Layers, Plus, Search, Store, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatAuthError } from '../lib/firebase';
import { registerSellerCategories } from '../lib/storeService';
import {
  CATEGORY_TILES,
  normalizeCategory,
  type Product,
  type ProductCategory,
  type SellerStore,
} from '../types';
import { AutocompleteInput } from './AutocompleteInput';
import { SmartImage } from './SmartImage';

interface RegisterSellerCategoryModalProps {
  isOpen: boolean;
  sellerStore: SellerStore;
  registeredCategories: ProductCategory[];
  sellerProducts: Product[];
  onClose: () => void;
  onRegistered: (updatedCategories: ProductCategory[], newlyAdded: ProductCategory[]) => void;
}

export function RegisterSellerCategoryModal({
  isOpen,
  sellerStore,
  registeredCategories,
  sellerProducts,
  onClose,
  onRegistered,
}: RegisterSellerCategoryModalProps) {
  const [selectedNew, setSelectedNew] = useState<ProductCategory[]>([]);
  const [searchText, setSearchText] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedNew([]);
      setSearchText('');
      setErrorMsg('');
    }
  }, [isOpen]);

  const skuCountByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of sellerProducts) {
      const cat = normalizeCategory(p.category);
      map[cat] = (map[cat] || 0) + 1;
    }
    return map;
  }, [sellerProducts]);

  const registeredSet = useMemo(
    () => new Set<ProductCategory>(registeredCategories),
    [registeredCategories]
  );

  const filteredTiles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return CATEGORY_TILES;
    return CATEGORY_TILES.filter(
      (tile) =>
        tile.id.toLowerCase().includes(q) ||
        tile.shortTitle.toLowerCase().includes(q) ||
        tile.subtitle.toLowerCase().includes(q)
    );
  }, [searchText]);

  const toggleCandidate = (cat: ProductCategory) => {
    if (registeredSet.has(cat)) return;
    setSelectedNew((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleConfirmRegister = async () => {
    if (selectedNew.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const merged = Array.from(new Set<ProductCategory>([...registeredCategories, ...selectedNew]));
      const saved = await registerSellerCategories(sellerStore, merged);
      onRegistered(saved, selectedNew);
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSaving(false);
    }
  };

  const remainingCount = CATEGORY_TILES.length - registeredSet.size;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/55 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-3xl max-h-[90dvh] flex flex-col bg-white border border-[#E2DCD2] rounded-t-2xl sm:rounded-none shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFECE6] flex items-start justify-between gap-4 bg-[#FAF9F7]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32] inline-flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5" />
                  <span>Expand Your Seller Store</span>
                </p>
                <h2 className="text-xl sm:text-2xl font-semibold text-[#171514] mt-0.5">
                  Register for Another Category
                </h2>
                <p className="text-xs text-[#6A625A] mt-0.5">
                  Already registered in{' '}
                  <span className="font-semibold text-[#171514]">
                    {registeredCategories.length}{' '}
                    {registeredCategories.length === 1 ? 'category' : 'categories'}
                  </span>
                  . Add more departments to sell across multiple categories and organize your stock
                  automatically.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#57524C] hover:text-[#171514] hover:bg-[#EFECE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search bar + Current status */}
            <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-[#F2EFEA] space-y-3">
              {errorMsg && (
                <div className="p-3 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#881327]">
                  {errorMsg}
                </div>
              )}

              <AutocompleteInput
                value={searchText}
                onChange={setSearchText}
                onSelectOption={(opt) => {
                  const found = CATEGORY_TILES.find((t) => t.id === opt.value);
                  if (found && !registeredSet.has(found.id)) {
                    toggleCandidate(found.id);
                    setSearchText('');
                  }
                }}
                suggestions={CATEGORY_TILES.map((t) => ({
                  value: t.id,
                  label: t.id,
                  meta: registeredSet.has(t.id) ? 'Already Registered' : t.subtitle,
                  group: registeredSet.has(t.id) ? 'Registered' : 'Available',
                  keywords: [t.shortTitle, t.subtitle],
                }))}
                leftIcon={<Search className="w-4 h-4 text-[#787067]" />}
                placeholder="Type category to add (e.g. Health & Wellness, Mobiles, Groceries, Electronics...)"
                className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-sm bg-[#FAF9F7] border border-[#DCD5CA] focus:bg-white focus:border-[#171514] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6A625A]">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#9E1B32]" />
                  <span>
                    {remainingCount === 0
                      ? 'Your store is registered across all 12 D-Zone categories.'
                      : `${remainingCount} more ${remainingCount === 1 ? 'category' : 'categories'} available to register`}
                  </span>
                </span>
                {selectedNew.length > 0 && (
                  <span className="font-semibold text-[#9E1B32]">
                    +{selectedNew.length} selected to register
                  </span>
                )}
              </div>
            </div>

            {/* Category Grid */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredTiles.map((tile) => {
                  const isAlreadyRegistered = registeredSet.has(tile.id);
                  const isPicked = selectedNew.includes(tile.id);
                  const skuCount = skuCountByCategory[tile.id] || 0;

                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={isAlreadyRegistered}
                      onClick={() => toggleCandidate(tile.id)}
                      className={`text-left p-3 border flex items-center gap-3 transition-all ${
                        isAlreadyRegistered
                          ? 'bg-[#F3FAF5] border-[#BBDFC7] cursor-default'
                          : isPicked
                            ? 'bg-[#FAF3F5] border-[#9E1B32] ring-1 ring-[#9E1B32] cursor-pointer'
                            : 'bg-white border-[#E5DFD6] hover:border-[#171514] cursor-pointer'
                      }`}
                    >
                      <div className="w-12 h-12 bg-[#F4F0EA] border border-[#E7E3DC] shrink-0 overflow-hidden">
                        <SmartImage
                          src={tile.thumbnailUrl}
                          alt={tile.id}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#171514] truncate">
                            {tile.id}
                          </p>
                          {isAlreadyRegistered ? (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Registered
                            </span>
                          ) : isPicked ? (
                            <span className="shrink-0 w-5 h-5 bg-[#9E1B32] text-white inline-flex items-center justify-center">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span className="shrink-0 w-5 h-5 border border-[#CFC7BC] text-[#787067] inline-flex items-center justify-center">
                              <Plus className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#6A625A] truncate mt-0.5">
                          {tile.subtitle}
                        </p>
                        {isAlreadyRegistered && (
                          <p className="text-[10px] font-mono text-[#166534] mt-0.5">
                            {skuCount} {skuCount === 1 ? 'SKU' : 'SKUs'} currently listed
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-[#EFECE6] bg-[#FAF9F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#6A625A]">
                No extra KYC or payout setup required — your existing seller verification covers all
                registered categories.
              </p>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 border border-[#DCD5CA] bg-white text-xs sm:text-sm font-medium text-[#4A453F] hover:text-[#171514] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || selectedNew.length === 0}
                  onClick={() => void handleConfirmRegister()}
                  className="min-h-[42px] px-5 bg-[#9E1B32] hover:bg-[#7D1427] disabled:opacity-45 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Registering...'
                      : selectedNew.length <= 1
                        ? 'Register Category'
                        : `Register ${selectedNew.length} Categories`}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

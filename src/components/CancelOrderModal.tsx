import { AlertTriangle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';

interface CancelOrderModalProps {
  isOpen: boolean;
  actor: 'buyer' | 'seller';
  orderNumber: string;
  productTitle: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (reasonCategory: string, reasonDetail: string) => Promise<void>;
}

const BUYER_REASONS = [
  'Changed my mind',
  'Ordered wrong size or variant',
  'Found a better price elsewhere',
  'Delivery timeline is too long',
  'Wrong delivery address or payment method',
  'Other',
];

const SELLER_REASONS = [
  'Item out of stock / inventory mismatch',
  'Product failed final quality check',
  'Unable to ship to delivery PIN code',
  'Pricing or catalog specification error',
  'Store temporarily closed / operational delay',
  'Other',
];

export function CancelOrderModal({
  isOpen,
  actor,
  orderNumber,
  productTitle,
  submitting,
  onClose,
  onConfirm,
}: CancelOrderModalProps) {
  const presets = actor === 'seller' ? SELLER_REASONS : BUYER_REASONS;
  const [reasonCategory, setReasonCategory] = useState(presets[0]);
  const [reasonDetail, setReasonDetail] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReasonCategory((actor === 'seller' ? SELLER_REASONS : BUYER_REASONS)[0]);
      setReasonDetail('');
      setError('');
    }
  }, [isOpen, actor, orderNumber]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanDetail = reasonDetail.trim();
    if (cleanDetail.length < 4) {
      setError('Please enter a brief explanation (at least 4 characters) before cancelling.');
      return;
    }
    setError('');
    await onConfirm(reasonCategory, cleanDetail);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={submitting ? undefined : onClose}
            className="fixed inset-0 bg-[#171514]/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg bg-white border border-[#E7E3DC] shadow-2xl p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs font-medium text-[#DC2626] inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {actor === 'seller' ? 'Seller Order Cancellation' : 'Cancel Your Order'}
                  </span>
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] mt-1">
                  Why are you cancelling {orderNumber}?
                </h2>
                <p className="text-xs text-[#6A625A] mt-0.5 truncate">{productTitle}</p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close modal"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#6A625A] hover:text-[#171514] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Cancellation Reason
                </label>
                <select
                  value={reasonCategory}
                  onChange={(e) => setReasonCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-[#DCD5CA] text-[#171514] focus:border-[#171514] focus:outline-none"
                >
                  {presets.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Explain Reason (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={4}
                  maxLength={320}
                  value={reasonDetail}
                  onChange={(e) => setReasonDetail(e.target.value)}
                  placeholder={
                    actor === 'seller'
                      ? 'e.g. Last remaining piece had a stitching defect during quality check.'
                      : 'e.g. Selected wrong size by mistake and reordering the right fit.'
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                />
                <p className="text-[11px] text-[#6A625A] mt-1">
                  This recorded reason is shown on the order and automatically used as an official
                  auto-reply if a review is written because of this cancellation.
                </p>
              </div>

              {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EFECE6]">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="min-h-[42px] px-4 text-xs font-medium border border-[#DCD5CA] text-[#4A453F] hover:text-[#171514] cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

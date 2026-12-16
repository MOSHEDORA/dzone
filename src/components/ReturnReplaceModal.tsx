import { RefreshCw, RotateCcw, Wallet, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { createReturnReplacementRequest } from '../lib/commerceOpsClient';
import { formatINR } from '../lib/format';
import type { PaymentMethod, ReturnReplacementRequest, ReturnRequestType } from '../types';

interface ReturnReplaceModalProps {
  isOpen: boolean;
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
  onClose: () => void;
  onCreated: (req: ReturnReplacementRequest) => void;
  onNotify: (msg: string) => void;
}

const RETURN_REASONS = [
  'Damaged or defective item delivered',
  'Wrong item or size received',
  'Missing parts or incomplete quantity',
  'Product quality does not match listing',
  'Expired or near-expiry item',
  'Other',
];

export function ReturnReplaceModal({
  isOpen,
  orderSource,
  orderId,
  orderNumber,
  productId,
  productTitle,
  productImage,
  size,
  quantity,
  refundAmount,
  paymentMethod,
  sellerId,
  storeName,
  buyerName,
  buyerPhone,
  shippingAddress,
  shippingCity,
  shippingPostalCode,
  onClose,
  onCreated,
  onNotify,
}: ReturnReplaceModalProps) {
  const defaultRefundDestination =
    paymentMethod === 'COD'
      ? 'UPI / Bank Refund (for COD Order)'
      : 'Original Payment Method (UPI / Card)';

  const [type, setType] = useState<ReturnRequestType>('replacement');
  const [reasonCategory, setReasonCategory] = useState(RETURN_REASONS[0]);
  const [reasonDetail, setReasonDetail] = useState('');
  const [replacementSize, setReplacementSize] = useState(size || 'Standard');
  const [refundMethod, setRefundMethod] = useState(defaultRefundDestination);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setType('replacement');
      setReasonCategory(RETURN_REASONS[0]);
      setReasonDetail('');
      setReplacementSize(size || 'Standard');
      setRefundMethod(
        paymentMethod === 'COD'
          ? 'UPI / Bank Refund (for COD Order)'
          : 'Original Payment Method (UPI / Card)'
      );
      setError('');
    }
  }, [isOpen, orderId, size, paymentMethod]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (reasonDetail.trim().length < 4) {
      setError('Please describe the issue (at least 4 characters).');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const created = await createReturnReplacementRequest({
        type,
        orderSource,
        orderId,
        orderNumber,
        productId,
        productTitle,
        productImage,
        size,
        replacementSize: type === 'replacement' ? replacementSize.trim() || size : size,
        quantity,
        refundAmount,
        refundMethod: type === 'refund' ? refundMethod.trim() : 'Free Replacement Order',
        sellerId,
        storeName,
        buyerName,
        buyerPhone,
        shippingAddress,
        shippingCity,
        shippingPostalCode,
        reasonCategory,
        reasonDetail: reasonDetail.trim(),
      });
      onCreated(created);
      onNotify(
        `${type === 'refund' ? 'Refund' : 'Replacement'} order ${created.requestNumber} raised! Seller will review and schedule Delivery Boy pickup.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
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
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-[#E7E3DC] shadow-2xl p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Refund &amp; Replacement Order</span>
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] mt-1">
                  {productTitle}
                </h2>
                <p className="text-xs text-[#6A625A] mt-0.5">
                  Order {orderNumber} · {formatINR(refundAmount)} · Sold by {storeName}
                </p>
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
              {/* Refund vs Replacement Choice */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setType('replacement')}
                  className={`p-3.5 border text-left transition-colors cursor-pointer ${
                    type === 'replacement'
                      ? 'border-[#171514] bg-[#171514] text-white'
                      : 'border-[#DCD5CA] bg-white text-[#171514] hover:border-[#171514]'
                  }`}
                >
                  <RefreshCw className="w-4 h-4 mb-1.5" />
                  <p className="text-xs font-semibold">Replacement Order</p>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      type === 'replacement' ? 'text-white/75' : 'text-[#6A625A]'
                    }`}
                  >
                    Exchange for a fresh piece or size
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setType('refund')}
                  className={`p-3.5 border text-left transition-colors cursor-pointer ${
                    type === 'refund'
                      ? 'border-[#171514] bg-[#171514] text-white'
                      : 'border-[#DCD5CA] bg-white text-[#171514] hover:border-[#171514]'
                  }`}
                >
                  <Wallet className="w-4 h-4 mb-1.5" />
                  <p className="text-xs font-semibold">Full Refund ({formatINR(refundAmount)})</p>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      type === 'refund' ? 'text-white/75' : 'text-[#6A625A]'
                    }`}
                  >
                    Return pickup &amp; money back
                  </p>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Reason for {type === 'refund' ? 'Refund' : 'Replacement'}
                </label>
                <select
                  value={reasonCategory}
                  onChange={(e) => setReasonCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-sm bg-white border border-[#DCD5CA] text-[#171514] focus:border-[#171514] focus:outline-none"
                >
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {type === 'replacement' ? (
                <div>
                  <label className="block text-xs font-medium text-[#171514] mb-1.5">
                    Preferred Replacement Option / Size
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={replacementSize}
                    onChange={(e) => setReplacementSize(e.target.value)}
                    placeholder="e.g. Same option, L, XL, 1 kg"
                    className="w-full min-h-[42px] px-3.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#171514] mb-1.5">
                    Refund Destination (UPI ID or Original Mode)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value)}
                    placeholder={
                      paymentMethod === 'COD'
                        ? 'Enter UPI ID (e.g. name@upi) or Bank Account'
                        : 'e.g. Original Payment Method or name@upi'
                    }
                    className="w-full min-h-[42px] px-3.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                  {paymentMethod === 'COD' && (
                    <p className="text-[11px] text-[#6A625A] mt-1">
                      COD orders are refunded to your UPI ID or bank account once confirmed.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Describe the Issue
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={4}
                  maxLength={400}
                  value={reasonDetail}
                  onChange={(e) => setReasonDetail(e.target.value)}
                  placeholder="Share exact details so the seller & delivery team can process quickly..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EFECE6]">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="min-h-[42px] px-4 text-xs font-medium border border-[#DCD5CA] text-[#4A453F] hover:text-[#171514] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="gloss-btn min-h-[42px] px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Submitting...'
                    : type === 'refund'
                      ? 'Submit Refund Order'
                      : 'Submit Replacement Order'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

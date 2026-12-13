import { MessageSquare, Star, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { submitCustomerReview } from '../lib/commerceOpsClient';
import type { CustomerReview, SellerScoreSummary } from '../types';

interface WriteReviewModalProps {
  isOpen: boolean;
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  sellerId: string;
  storeName: string;
  orderOutcome: 'delivered' | 'cancelled';
  recordedCancelReason?: string;
  onClose: () => void;
  onSubmitted: (review: CustomerReview, sellerScore: SellerScoreSummary) => void;
  onNotify: (msg: string) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Below Average',
  3: 'Average',
  4: 'Good',
  5: 'Excellent',
};

export function WriteReviewModal({
  isOpen,
  orderId,
  orderNumber,
  productId,
  productTitle,
  sellerId,
  storeName,
  orderOutcome,
  recordedCancelReason,
  onClose,
  onSubmitted,
  onNotify,
}: WriteReviewModalProps) {
  const [rating, setRating] = useState(orderOutcome === 'cancelled' ? 2 : 5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setRating(orderOutcome === 'cancelled' ? 2 : 5);
      setTitle('');
      setComment('');
      setError('');
    }
  }, [isOpen, orderId, orderOutcome]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (comment.trim().length < 4) {
      setError('Please share a brief comment about your experience.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const { review, sellerScore } = await submitCustomerReview({
        orderId,
        orderNumber,
        productId,
        productTitle,
        sellerId,
        storeName,
        rating,
        title: title.trim() || `${RATING_LABELS[rating]} experience`,
        comment: comment.trim(),
        orderOutcome,
      });
      onSubmitted(review, sellerScore);
      onNotify(
        review.comments.some((c) => c.isAutoReply)
          ? `Review posted! Seller score updated to ${sellerScore.sellerScore}/100 and cancellation reason auto-replied in comments.`
          : `Review posted! ${storeName} score is now ${sellerScore.sellerScore}/100 (${sellerScore.averageRating}★).`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit review.');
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
            className="relative z-10 w-full max-w-lg bg-white border border-[#E7E3DC] shadow-2xl p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>
                    {orderOutcome === 'cancelled'
                      ? 'Cancelled Order Review'
                      : 'Verified Purchase Review'}
                  </span>
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] mt-1">
                  Rate {productTitle}
                </h2>
                <p className="text-xs text-[#6A625A] mt-0.5">
                  Order {orderNumber} · Sold by {storeName}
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

            {orderOutcome === 'cancelled' && recordedCancelReason && (
              <div className="mt-4 bg-[#FAF6F0] border border-[#E7E3DC] p-3 text-xs text-[#4A453F]">
                <p className="font-semibold text-[#171514]">Recorded Cancellation Context</p>
                <p className="mt-0.5">{recordedCancelReason}</p>
                <p className="text-[11px] text-[#6A625A] mt-1">
                  This cancellation reason will be automatically attached as an official auto-reply
                  comment on your review.
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#171514] mb-2">
                  Your Star Rating ({rating}/5 · {RATING_LABELS[rating]})
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={`Rate ${star} out of 5`}
                      className={`min-w-[44px] min-h-[44px] border flex items-center justify-center transition-colors cursor-pointer ${
                        star <= rating
                          ? 'border-[#171514] bg-[#FAF6F0] text-[#D97706]'
                          : 'border-[#DCD5CA] bg-white text-[#C5BCB0] hover:border-[#171514]'
                      }`}
                    >
                      <Star
                        className={`w-5 h-5 ${star <= rating ? 'fill-current' : ''}`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Review Headline
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Fast delivery and authentic quality"
                  className="w-full min-h-[42px] px-3.5 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171514] mb-1.5">
                  Review Comments (Directly updates Seller Score)
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={4}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Tell other shoppers about product quality, packaging, delivery, or service..."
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
                  {submitting ? 'Publishing...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

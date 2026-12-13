import { Award, MessageSquare, RefreshCw, Send, Star } from 'lucide-react';
import { useState } from 'react';
import { replyToCustomerReview } from '../lib/commerceOpsClient';
import type { CustomerReview, SellerScoreSummary } from '../types';

interface SellerReviewsScoreTabProps {
  storeName: string;
  sellerScore: SellerScoreSummary | null;
  reviews: CustomerReview[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onReviewUpdated: (updated: CustomerReview) => void;
  onNotify: (msg: string) => void;
}

export function SellerReviewsScoreTab({
  storeName,
  sellerScore,
  reviews,
  loading,
  onRefresh,
  onReviewUpdated,
  onNotify,
}: SellerReviewsScoreTabProps) {
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  const handleSendReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] || '').trim();
    if (text.length < 2) {
      onNotify('Please write a short reply message.');
      return;
    }
    setSendingId(reviewId);
    try {
      const updated = await replyToCustomerReview(reviewId, text);
      onReviewUpdated(updated);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      onNotify('Reply published on customer review.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to post reply.');
    } finally {
      setSendingId(null);
    }
  };

  const scoreVal = sellerScore?.sellerScore ?? 0;
  const totalReviews = sellerScore?.totalReviews ?? reviews.length;
  const avgRating = sellerScore?.averageRating ?? 0;
  const positiveRate = sellerScore?.positiveRate ?? 0;
  const tier = sellerScore?.tier ?? 'New Seller';
  const breakdown = sellerScore?.ratingBreakdown ?? { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  return (
    <div className="space-y-5">
      {/* Seller Reputation Score Card */}
      <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EFECE6]">
          <div>
            <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />
              <span>Automated Seller Reputation Score</span>
            </p>
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mt-1">
              {storeName} · {totalReviews > 0 ? `${scoreVal} / 100` : 'Awaiting First Review'}
            </h3>
            <p className="text-xs text-[#6A625A] mt-1">
              Computed automatically from verified customer reviews and cancellation accountability.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="min-h-[40px] px-3.5 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Score</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 pt-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="border-r border-[#EFECE6] pr-3">
              <p className="text-xs text-[#6A625A]">Seller Score</p>
              <p
                className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                  scoreVal >= 80
                    ? 'text-[#16A34A]'
                    : scoreVal >= 60
                      ? 'text-[#D97706]'
                      : totalReviews === 0
                        ? 'text-[#171514]'
                        : 'text-[#DC2626]'
                }`}
              >
                {totalReviews > 0 ? `${scoreVal}/100` : '—'}
              </p>
              <p className="text-[11px] text-[#6A625A] mt-0.5">{tier}</p>
            </div>
            <div className="border-r border-[#EFECE6] pr-3">
              <p className="text-xs text-[#6A625A]">Avg Rating</p>
              <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1 inline-flex items-center gap-1">
                <span>{totalReviews > 0 ? avgRating : '—'}</span>
                <Star className="w-4 h-4 text-[#D97706] fill-current" />
              </p>
              <p className="text-[11px] text-[#6A625A] mt-0.5 tabular-nums">
                {totalReviews} {totalReviews === 1 ? 'review' : 'reviews'}
              </p>
            </div>
            <div className="border-r border-[#EFECE6] pr-3">
              <p className="text-xs text-[#6A625A]">Positive (4★–5★)</p>
              <p className="text-2xl font-mono font-semibold tabular-nums text-[#16A34A] mt-1">
                {totalReviews > 0 ? `${positiveRate}%` : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6A625A]">Seller Cancellations</p>
              <p className="text-2xl font-mono font-semibold tabular-nums text-[#9E1B32] mt-1">
                {sellerScore?.sellerCancelledCount ?? 0}
              </p>
            </div>
          </div>

          {/* 5-Star to 1-Star Distribution */}
          <div className="space-y-1.5 text-xs">
            {([5, 4, 3, 2, 1] as const).map((star) => {
              const count = breakdown[star] || 0;
              const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
              return (
                <div key={star} className="flex items-center gap-2.5">
                  <span className="w-8 font-mono tabular-nums text-[#4A453F]">{star}★</span>
                  <div className="flex-1 h-2 bg-[#EFECE6] overflow-hidden">
                    <div
                      className="h-full bg-[#171514] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono tabular-nums text-[#6A625A]">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Customer Reviews Feed */}
      <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#171514] inline-flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#9E1B32]" />
            <span>Customer Reviews &amp; Cancellation Auto-Replies ({reviews.length})</span>
          </h3>
          <p className="text-xs text-[#6A625A] mt-0.5">
            Reviews written after an order cancellation automatically include the recorded
            cancellation reason as an official auto-reply.
          </p>
        </div>

        {reviews.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#6A625A] border border-dashed border-[#E2DCD2]">
            No customer reviews yet. Once buyers rate delivered or cancelled orders, they will
            appear here and automatically update your Seller Score.
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map((rev) => (
              <div
                key={rev.reviewId}
                className="border border-[#E7E3DC] bg-[#FAF9F7] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#D97706]">
                      {'★'.repeat(rev.rating)}
                      {'☆'.repeat(5 - rev.rating)} ({rev.rating}/5)
                    </span>
                    <span className="font-semibold text-[#171514]">{rev.title}</span>
                    <span className="text-[#6A625A]">· {rev.buyerName}</span>
                    <span className="font-mono text-[#6A625A]">· {rev.orderNumber}</span>
                    {rev.orderOutcome === 'cancelled' && (
                      <span className="text-[#DC2626] font-medium">· Cancelled Order</span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#8A8178]">
                    {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <p className="text-xs text-[#6A625A]">Product: {rev.productTitle}</p>
                <p className="text-sm text-[#171514] leading-relaxed">{rev.comment}</p>

                {rev.comments.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#E7E3DC]">
                    {rev.comments.map((cmt) => (
                      <div
                        key={cmt.commentId}
                        className="bg-white border border-[#EAE5DD] px-3.5 py-2.5 text-xs"
                      >
                        <p className="font-semibold text-[#171514]">
                          {cmt.authorName}
                          {cmt.isAutoReply && (
                            <span className="text-[#9E1B32] font-medium">
                              {' '}
                              · Auto-Reply from Cancellation Reason
                            </span>
                          )}
                        </p>
                        <p className="text-[#4A453F] mt-1 leading-relaxed">{cmt.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    maxLength={500}
                    value={replyDrafts[rev.reviewId] || ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [rev.reviewId]: e.target.value }))
                    }
                    placeholder="Write a public seller response to this review..."
                    className="flex-1 min-h-[40px] px-3 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingId === rev.reviewId}
                    onClick={() => void handleSendReply(rev.reviewId)}
                    className="min-h-[40px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingId === rev.reviewId ? 'Posting...' : 'Reply'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

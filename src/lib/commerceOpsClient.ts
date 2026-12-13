import { auth } from './firebase';
import type {
  CustomerReview,
  DeliveryDispatchRecord,
  DeliveryDispatchSource,
  DeliveryDispatchStage,
  OrderCancellationRecord,
  PaymentMethod,
  ReturnReplacementRequest,
  ReturnRequestStatus,
  ReturnRequestType,
  SellerScoreSummary,
} from '../types';

async function getBearerHeaders(required = true): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    if (required) throw new Error('Please sign in first.');
    return { 'Content-Type': 'application/json' };
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

// ==================== DELIVERY BOY DISPATCH API ====================

export interface CreateDeliveryDispatchInput {
  sourceType?: DeliveryDispatchSource;
  orderId: string;
  orderNumber: string;
  returnRequestId?: string;
  sellerId: string;
  storeName: string;
  pickupCity?: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  itemSummary?: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  trackingCode?: string;
}

export async function dispatchPackedOrderToDelivery(
  input: CreateDeliveryDispatchInput
): Promise<DeliveryDispatchRecord> {
  const headers = await getBearerHeaders(true);
  const res = await fetch('/api/delivery/dispatch', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    dispatch?: DeliveryDispatchRecord;
    error?: string;
  };
  if (!res.ok || !data.dispatch) {
    throw new Error(data.error || 'Unable to hand off packed order to Delivery Boy.');
  }
  return data.dispatch;
}

export async function fetchDeliveryDispatches(
  scope: 'all' | 'seller' | 'buyer' = 'all'
): Promise<DeliveryDispatchRecord[]> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/delivery/dispatches?scope=${encodeURIComponent(scope)}`, {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    dispatches?: DeliveryDispatchRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load delivery shipments.');
  }
  return Array.isArray(data.dispatches) ? data.dispatches : [];
}

export async function updateDeliveryDispatchStage(
  dispatchId: string,
  stage: DeliveryDispatchStage,
  options?: { deliveryNote?: string; trackingCode?: string }
): Promise<DeliveryDispatchRecord> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/delivery/dispatches/${encodeURIComponent(dispatchId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      stage,
      deliveryNote: options?.deliveryNote,
      trackingCode: options?.trackingCode,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    dispatch?: DeliveryDispatchRecord;
    error?: string;
  };
  if (!res.ok || !data.dispatch) {
    throw new Error(data.error || 'Unable to update delivery stage.');
  }
  return data.dispatch;
}

// ==================== ORDER CANCELLATION REASONS API ====================

export interface RecordOrderCancellationInput {
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  sellerId: string;
  storeName: string;
  buyerId: string;
  buyerName: string;
  cancelledBy: 'buyer' | 'seller';
  reasonCategory: string;
  reasonDetail: string;
}

export async function recordOrderCancellation(
  input: RecordOrderCancellationInput
): Promise<OrderCancellationRecord> {
  const headers = await getBearerHeaders(true);
  const res = await fetch('/api/orders/cancellations', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    cancellation?: OrderCancellationRecord;
    error?: string;
  };
  if (!res.ok || !data.cancellation) {
    throw new Error(data.error || 'Unable to save cancellation reason.');
  }
  return data.cancellation;
}

export async function fetchOrderCancellations(
  scope: 'buyer' | 'seller' | 'all' = 'buyer'
): Promise<OrderCancellationRecord[]> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/orders/cancellations?scope=${encodeURIComponent(scope)}`, {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    cancellations?: OrderCancellationRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load cancellations.');
  }
  return Array.isArray(data.cancellations) ? data.cancellations : [];
}

// ==================== CUSTOMER REVIEWS & SELLER SCORES API ====================

export interface SubmitReviewInput {
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  sellerId: string;
  storeName: string;
  rating: number;
  title: string;
  comment: string;
  orderOutcome: 'delivered' | 'cancelled';
}

export async function submitCustomerReview(
  input: SubmitReviewInput
): Promise<{ review: CustomerReview; sellerScore: SellerScoreSummary }> {
  const headers = await getBearerHeaders(true);
  const res = await fetch('/api/reviews', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    review?: CustomerReview;
    sellerScore?: SellerScoreSummary;
    error?: string;
  };
  if (!res.ok || !data.review || !data.sellerScore) {
    throw new Error(data.error || 'Unable to submit review.');
  }
  return { review: data.review, sellerScore: data.sellerScore };
}

export async function fetchReviews(filters?: {
  productId?: string;
  sellerId?: string;
  buyerId?: string;
}): Promise<CustomerReview[]> {
  const params = new URLSearchParams();
  if (filters?.productId) params.set('productId', filters.productId);
  if (filters?.sellerId) params.set('sellerId', filters.sellerId);
  if (filters?.buyerId) params.set('buyerId', filters.buyerId);
  const qs = params.toString();
  const res = await fetch(`/api/reviews${qs ? `?${qs}` : ''}`);
  const data = (await res.json().catch(() => ({}))) as {
    reviews?: CustomerReview[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load customer reviews.');
  }
  return Array.isArray(data.reviews) ? data.reviews : [];
}

export async function replyToCustomerReview(
  reviewId: string,
  body: string
): Promise<CustomerReview> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/reply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    review?: CustomerReview;
    error?: string;
  };
  if (!res.ok || !data.review) {
    throw new Error(data.error || 'Unable to post review reply.');
  }
  return data.review;
}

export async function fetchSellerScores(): Promise<Record<string, SellerScoreSummary>> {
  const res = await fetch('/api/sellers/scores');
  const data = (await res.json().catch(() => ({}))) as {
    scores?: Record<string, SellerScoreSummary>;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load seller scores.');
  }
  return data.scores || {};
}

// ==================== REFUND & REPLACEMENT ORDERS API ====================

export interface CreateReturnReplacementInput {
  type: ReturnRequestType;
  orderSource: 'marketplace' | 'assisted';
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  size?: string;
  replacementSize?: string;
  quantity: number;
  refundAmount: number;
  refundMethod?: string;
  sellerId: string;
  storeName: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  reasonCategory: string;
  reasonDetail: string;
}

export async function createReturnReplacementRequest(
  input: CreateReturnReplacementInput
): Promise<ReturnReplacementRequest> {
  const headers = await getBearerHeaders(true);
  const res = await fetch('/api/returns', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    request?: ReturnReplacementRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Unable to submit refund/replacement request.');
  }
  return data.request;
}

export async function fetchReturnRequests(
  scope: 'buyer' | 'seller' | 'all' = 'buyer'
): Promise<ReturnReplacementRequest[]> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/returns?scope=${encodeURIComponent(scope)}`, {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    requests?: ReturnReplacementRequest[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load refund & replacement orders.');
  }
  return Array.isArray(data.requests) ? data.requests : [];
}

export async function updateReturnRequestStatus(
  requestId: string,
  status: ReturnRequestStatus,
  resolutionNote?: string
): Promise<{ request: ReturnReplacementRequest; dispatch?: DeliveryDispatchRecord | null }> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/returns/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status, resolutionNote }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    request?: ReturnReplacementRequest;
    dispatch?: DeliveryDispatchRecord | null;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Unable to update refund/replacement status.');
  }
  return { request: data.request, dispatch: data.dispatch ?? null };
}

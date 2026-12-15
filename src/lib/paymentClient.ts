import { auth } from './firebase';

export interface PaymentGatewayConfig {
  gateway: 'razorpay';
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  keyId: string;
  currency: 'INR';
  supportedMethods: Array<'UPI' | 'CARD' | 'COD'>;
}

export interface VerifiedPaymentReceipt {
  verified: true;
  gateway: 'razorpay';
  gatewayOrderId: string;
  paymentId: string;
  method: 'UPI' | 'CARD';
  instrumentSummary: string;
  amountInr: number;
  paidAt: string;
  status: 'paid';
}

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, cb: (payload: { error?: { description?: string; reason?: string } }) => void) => void;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
}

const RAZORPAY_CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let razorpayScriptPromise: Promise<void> | null = null;

function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Payment checkout requires a browser environment.'));
  }
  if ((window as RazorpayWindow).Razorpay) {
    return Promise.resolve();
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${RAZORPAY_CHECKOUT_SRC}"]`
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            razorpayScriptPromise = null;
            reject(new Error('Unable to load Razorpay Checkout script. Check your internet connection.'));
          },
          { once: true }
        );
        return;
      }

      const script = document.createElement('script');
      script.src = RAZORPAY_CHECKOUT_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error('Unable to load Razorpay Checkout script. Check your internet connection.'));
      };
      document.head.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to complete real-time UPI or Card payment.');
  }
  const idToken = await user.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

export async function fetchPaymentGatewayConfig(): Promise<PaymentGatewayConfig> {
  try {
    const res = await fetch('/api/payments/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        gateway: 'razorpay',
        configured: false,
        mode: 'unconfigured',
        keyId: '',
        currency: 'INR',
        supportedMethods: ['UPI', 'CARD', 'COD'],
      };
    }
    return (await res.json()) as PaymentGatewayConfig;
  } catch {
    return {
      gateway: 'razorpay',
      configured: false,
      mode: 'unconfigured',
      keyId: '',
      currency: 'INR',
      supportedMethods: ['UPI', 'CARD', 'COD'],
    };
  }
}

export interface ProcessRealtimePaymentInput {
  amountInr: number;
  method: 'UPI' | 'CARD';
  purpose: 'product_order' | 'service_booking';
  description: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
}

/**
 * Runs a complete, cryptographically verified real-time Razorpay UPI or Card payment:
 * 1. Creates a signed Razorpay Order on the backend (/api/payments/create-order).
 * 2. Opens Razorpay Standard Checkout pre-configured to UPI (QR / GPay / PhonePe / Paytm / VPA)
 *    or Credit/Debit Card (Visa / Mastercard / RuPay / 3DS OTP).
 * 3. Sends the signed gateway callback to /api/payments/verify for HMAC-SHA256 + live capture verification.
 * Resolves ONLY after real-time server verification succeeds.
 */
export async function processRealtimePayment(
  input: ProcessRealtimePaymentInput
): Promise<VerifiedPaymentReceipt> {
  const headers = await getAuthHeaders();

  // 1. Create real-time Razorpay order on server
  const createRes = await fetch('/api/payments/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      amountInr: input.amountInr,
      method: input.method,
      purpose: input.purpose,
      description: input.description,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
    }),
  });

  const createContentType = createRes.headers.get('content-type') || '';
  if (!createContentType.includes('application/json')) {
    throw new Error('Payment backend is currently unavailable. Please try again shortly.');
  }

  const orderData = (await createRes.json().catch(() => ({}))) as {
    keyId?: string;
    razorpayOrderId?: string;
    amountPaise?: number;
    currency?: string;
    code?: string;
    error?: string;
  };

  if (!createRes.ok || !orderData.razorpayOrderId || !orderData.keyId) {
    throw new Error(
      orderData.error || 'Unable to start real-time UPI/Card payment. Please try again.'
    );
  }

  // 2. Load Razorpay Standard Checkout SDK
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = (window as RazorpayWindow).Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay payment window failed to initialize.');
  }

  // 3. Open live Razorpay checkout focused on UPI or Card
  const isUpi = input.method === 'UPI';
  const gatewayResult = await new Promise<RazorpayHandlerResponse>((resolve, reject) => {
    let settled = false;
    const finishResolve = (payload: RazorpayHandlerResponse) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const checkoutOptions: Record<string, unknown> = {
      key: orderData.keyId,
      amount: orderData.amountPaise,
      currency: orderData.currency || 'INR',
      name: 'D-Zone',
      description: input.description.slice(0, 120),
      order_id: orderData.razorpayOrderId,
      prefill: {
        name: input.customerName.trim().slice(0, 80),
        email: (input.customerEmail || auth.currentUser?.email || '').trim(),
        contact: input.customerPhone.replace(/[^0-9+]/g, '').slice(0, 16),
      },
      method: {
        upi: isUpi,
        card: !isUpi,
        netbanking: false,
        wallet: false,
        emi: false,
        paylater: false,
      },
      config: {
        display: {
          blocks: isUpi
            ? {
                upi_block: {
                  name: 'Pay via UPI (GPay, PhonePe, Paytm, QR)',
                  instruments: [{ method: 'upi' }],
                },
              }
            : {
                card_block: {
                  name: 'Credit / Debit Cards (Visa, Mastercard, RuPay)',
                  instruments: [{ method: 'card' }],
                },
              },
          sequence: isUpi ? ['block.upi_block'] : ['block.card_block'],
          preferences: {
            show_default_blocks: false,
          },
        },
      },
      theme: {
        color: '#9E1B32',
      },
      modal: {
        ondismiss: () => {
          finishReject(new Error('Payment cancelled before completion. No amount was charged.'));
        },
      },
      handler: (response: RazorpayHandlerResponse) => {
        finishResolve(response);
      },
    };

    try {
      const rzp = new RazorpayCtor(checkoutOptions);
      rzp.on('payment.failed', (failure) => {
        finishReject(
          new Error(
            failure?.error?.description ||
              'Payment declined by bank/UPI provider. Please retry or choose another method.'
          )
        );
      });
      rzp.open();
    } catch (err) {
      finishReject(
        err instanceof Error ? err : new Error('Unable to open Razorpay payment popup.')
      );
    }
  });

  // 4. Verify signature & live capture on backend before creating order
  const verifyHeaders = await getAuthHeaders();
  const verifyRes = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: verifyHeaders,
    body: JSON.stringify({
      razorpayOrderId: gatewayResult.razorpay_order_id,
      razorpayPaymentId: gatewayResult.razorpay_payment_id,
      razorpaySignature: gatewayResult.razorpay_signature,
    }),
  });

  const verifyData = (await verifyRes.json().catch(() => ({}))) as Partial<VerifiedPaymentReceipt> & {
    error?: string;
  };

  if (!verifyRes.ok || !verifyData.verified || !verifyData.paymentId) {
    throw new Error(
      verifyData.error ||
        'Payment verification failed on the server. If debited, contact D-Zone Support with your payment reference.'
    );
  }

  return verifyData as VerifiedPaymentReceipt;
}

export async function attachOrdersToPayment(
  paymentId: string,
  references: string[]
): Promise<void> {
  if (!paymentId || references.length === 0) return;
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/payments/attach-orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({ paymentId, references }),
    });
  } catch {
    // Non-blocking receipt linkage
  }
}

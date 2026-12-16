import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Crosshair,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatAuthError } from '../lib/firebase';
import { formatINR } from '../lib/format';
import { createGeoBroadcast, detectBrowserGps } from '../lib/geoDispatchClient';
import {
  attachOrdersToPayment,
  fetchPaymentGatewayConfig,
  processRealtimePayment,
  type PaymentGatewayConfig,
  type VerifiedPaymentReceipt,
} from '../lib/paymentClient';
import {
  placeOrdersFromCart,
  removeCartItem,
  updateCartItemQuantity,
  type CreatedOrderSummary,
} from '../lib/storeService';
import {
  getSizeAvailableStock,
  SCHEMA_LIMITS,
  type CartItem,
  type PaymentMethod,
  type Product,
  type UserProfile,
} from '../types';
import { SmartImage } from './SmartImage';

interface CartDrawerProps {
  isOpen: boolean;
  userId: string | null;
  userProfile: UserProfile | null;
  cartItems: CartItem[];
  productsById: Record<string, Product>;
  onClose: () => void;
  onViewOrders: () => void;
}

export function CartDrawer({
  isOpen,
  userId,
  userProfile,
  cartItems,
  productsById,
  onClose,
  onViewOrders,
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'confirmed'>('bag');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingPostalCode, setShippingPostalCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [submitting, setSubmitting] = useState(false);
  const [paymentStageLabel, setPaymentStageLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedOrders, setConfirmedOrders] = useState<string[]>([]);
  const [verifiedReceipt, setVerifiedReceipt] = useState<VerifiedPaymentReceipt | null>(null);
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig | null>(null);
  const [buyerGps, setBuyerGps] = useState<{ lat: number; lng: number; hasGps: boolean }>({
    lat: 0,
    lng: 0,
    hasGps: false,
  });
  const [locatingGps, setLocatingGps] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      if (step === 'confirmed' && cartItems.length > 0) {
        setStep('bag');
      }
      void fetchPaymentGatewayConfig().then(setGatewayConfig);
    }
  }, [isOpen, cartItems.length, step]);

  useEffect(() => {
    if (userProfile) {
      setBuyerName(userProfile.displayName || '');
      setBuyerPhone(userProfile.phone || '');
      setShippingAddress(userProfile.addressLine || '');
      setShippingCity(userProfile.city || '');
      setShippingPostalCode(userProfile.postalCode || '');
    }
  }, [userProfile, isOpen]);

  const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const mrpTotal = cartItems.reduce((sum, item) => sum + item.mrp * item.quantity, 0);
  const totalSavings = Math.max(0, mrpTotal - subtotal);
  const totalPayable = subtotal >= 1999 ? subtotal : subtotal + 149;

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || cartItems.length === 0) return;
    setErrorMsg('');

    if (
      buyerName.trim().length < 2 ||
      buyerPhone.trim().length < 6 ||
      shippingAddress.trim().length < 4 ||
      shippingCity.trim().length < 2 ||
      shippingPostalCode.trim().length < 4
    ) {
      setErrorMsg('Please complete all delivery fields before placing your order.');
      return;
    }

    setSubmitting(true);
    setVerifiedReceipt(null);
    try {
      let paymentReceipt: VerifiedPaymentReceipt | null = null;
      if (paymentMethod === 'UPI' || paymentMethod === 'CARD') {
        setPaymentStageLabel(
          paymentMethod === 'UPI'
            ? 'Opening Real-Time UPI Checkout...'
            : 'Opening Secure Card Checkout...'
        );
        paymentReceipt = await processRealtimePayment({
          amountInr: totalPayable,
          method: paymentMethod,
          purpose: 'product_order',
          description: `D-Zone Order (${cartItems.length} item${cartItems.length > 1 ? 's' : ''})`,
          customerName: buyerName,
          customerEmail: userProfile?.email,
          customerPhone: buyerPhone,
        });
      }

      setPaymentStageLabel('Confirming Order...');
      const createdOrders: CreatedOrderSummary[] = [];
      const orderNumbers = await placeOrdersFromCart({
        buyerId: userId,
        buyerName,
        buyerPhone,
        shippingAddress,
        shippingCity,
        shippingPostalCode,
        paymentMethod,
        cartItems,
        productsById,
        onOrderCreated: (summary) => {
          createdOrders.push(summary);
        },
      });

      if (paymentReceipt) {
        void attachOrdersToPayment(paymentReceipt.paymentId, orderNumbers);
        setVerifiedReceipt(paymentReceipt);
      }

      // Notify closest online sellers first and auto-expand radius if none respond
      for (const ord of createdOrders) {
        void createGeoBroadcast({
          broadcastType: 'order',
          referenceId: ord.orderId,
          referenceNumber: ord.orderNumber,
          category: ord.category,
          title: ord.productTitle,
          itemSummary: `${ord.size} × ${ord.quantity}`,
          amount: ord.totalAmount,
          paymentMethod,
          preferredVendorId: ord.sellerId,
          buyerName,
          buyerPhone,
          buyerAddress: shippingAddress,
          buyerCity: shippingCity,
          buyerPostalCode: shippingPostalCode,
          buyerLat: buyerGps.lat,
          buyerLng: buyerGps.lng,
          buyerHasGps: buyerGps.hasGps,
        }).catch(() => {});
      }
      setConfirmedOrders(orderNumbers);
      setStep('confirmed');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
      setPaymentStageLabel('');
    }
  };

  const handlePinCheckoutGps = async () => {
    setLocatingGps(true);
    setErrorMsg('');
    try {
      const pos = await detectBrowserGps({
        city: shippingCity,
        postalCode: shippingPostalCode,
      });
      setBuyerGps({ lat: pos.lat, lng: pos.lng, hasGps: true });
      if (pos.city) setShippingCity(pos.city);
      if (pos.postalCode) setShippingPostalCode(pos.postalCode);
      if (!shippingAddress.trim() && pos.formattedAddress) {
        setShippingAddress(pos.formattedAddress.slice(0, 180));
      } else if (!shippingAddress.trim() && pos.areaName) {
        setShippingAddress(pos.areaName);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to lock location.');
    } finally {
      setLocatingGps(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/50 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 w-full sm:max-w-md bg-white h-dvh sm:h-full shadow-2xl flex flex-col border-l border-[#E7E3DC] safe-top"
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E7E3DC] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {step === 'checkout' && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    aria-label="Back to bag"
                    onClick={() => setStep('bag')}
                    className="min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center text-[#4A453F] hover:text-[#171514] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </motion.button>
                )}
                <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
                  {step === 'bag'
                    ? 'Shopping Bag'
                    : step === 'checkout'
                      ? 'Express Checkout'
                      : 'Order Confirmed'}
                </h2>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                aria-label="Close bag"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </motion.button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
              {errorMsg && (
                <div className="mb-4 p-3 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#881327]">
                  {errorMsg}
                </div>
              )}

              <AnimatePresence mode="wait">
                {step === 'confirmed' ? (
                  <motion.div
                    key="cart-confirmed"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="py-10 text-center space-y-4"
                  >
                    <CheckCircle2 className="w-12 h-12 text-[#16A34A] mx-auto stroke-[1.6]" />
                    <h3 className="font-editorial text-3xl font-semibold text-[#171514]">
                      Thank you for your order
                    </h3>
                    <p className="text-sm text-[#57524C] leading-relaxed">
                      Your D-Zone order has been transmitted to the seller and synced across all
                      your devices.
                    </p>
                    <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-4 text-left space-y-1.5">
                      <p className="text-xs font-medium text-[#6A625A]">Order References</p>
                      {confirmedOrders.map((num) => (
                        <p key={num} className="text-sm font-mono font-medium text-[#171514]">
                          {num} — Preparing Shipment
                        </p>
                      ))}
                      {verifiedReceipt && (
                        <div className="pt-2 mt-2 border-t border-[#E7E3DC] text-xs text-[#166534] space-y-0.5">
                          <p className="font-semibold">
                            Paid {formatINR(verifiedReceipt.amountInr)} via{' '}
                            {verifiedReceipt.instrumentSummary}
                          </p>
                          <p className="font-mono text-[11px] text-[#57524C]">
                            Payment ID: {verifiedReceipt.paymentId}
                          </p>
                        </div>
                      )}
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        setStep('bag');
                        onClose();
                        onViewOrders();
                      }}
                      className="gloss-btn w-full min-h-[46px] bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium cursor-pointer"
                    >
                      Track Live Order Status
                    </motion.button>
                  </motion.div>
                ) : step === 'bag' ? (
                  <motion.div
                    key="cart-bag"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {cartItems.length === 0 ? (
                      <div className="py-16 text-center space-y-3">
                        <ShoppingBag className="w-10 h-10 text-[#C5BCB0] mx-auto stroke-[1.4]" />
                        <h3 className="font-editorial text-2xl font-semibold text-[#171514]">
                          Your bag is empty
                        </h3>
                        <p className="text-sm text-[#6A625A]">
                          Items added to your bag sync instantaneously across your phone, tablet,
                          and laptop.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <AnimatePresence initial={false}>
                          {cartItems.map((item) => {
                            const liveProd = productsById[item.productId];
                            const sizeStockAvailable = liveProd
                              ? getSizeAvailableStock(liveProd, item.size)
                              : SCHEMA_LIMITS.MAX_QUANTITY;
                            const maxAllowed = Math.min(
                              SCHEMA_LIMITS.MAX_QUANTITY,
                              sizeStockAvailable
                            );
                            const canIncrement = item.quantity < maxAllowed;

                            return (
                              <motion.div
                                key={item.cartItemId}
                                layout
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, x: 24 }}
                                transition={{ duration: 0.2 }}
                                className="flex gap-4 pb-5 border-b border-[#F2EFE9]"
                              >
                                <div className="w-20 h-26 bg-[#F4F0EA] shrink-0 overflow-hidden">
                                  <SmartImage
                                    src={item.imageUrl}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs text-[#6A625A] truncate">{item.brand}</p>
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.88 }}
                                      aria-label="Remove item"
                                      onClick={() =>
                                        userId && void removeCartItem(userId, item.cartItemId)
                                      }
                                      className="p-1.5 -m-1.5 text-[#8A8178] hover:text-[#9E1B32] cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </motion.button>
                                  </div>
                                  <h4 className="text-sm font-semibold text-[#171514] truncate">
                                    {item.title}
                                  </h4>
                                  <p className="text-xs text-[#6A625A] mt-0.5 tabular-nums">
                                    {item.size === 'Standard'
                                      ? `${item.color} · `
                                      : item.size === 'Free Size'
                                        ? `Free Size · ${item.color} · `
                                        : `Option: ${item.size} · ${item.color} · `}
                                    <span
                                      className={
                                        sizeStockAvailable <= 0
                                          ? 'text-[#DC2626] font-medium'
                                          : sizeStockAvailable <= 3
                                            ? 'text-[#D97706] font-medium'
                                            : ''
                                      }
                                    >
                                      {sizeStockAvailable > 0
                                        ? `${sizeStockAvailable} left`
                                        : 'Out of stock'}
                                    </span>
                                  </p>
                                  <div className="flex items-center justify-between mt-3">
                                    <div className="inline-flex items-center border border-[#DCD5CA]">
                                      <button
                                        type="button"
                                        aria-label="Decrease quantity"
                                        onClick={() =>
                                          userId &&
                                          void updateCartItemQuantity(
                                            userId,
                                            item.cartItemId,
                                            item.quantity - 1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#4A453F] hover:bg-[#F3EFEA] cursor-pointer"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="px-3 text-xs font-mono tabular-nums">
                                        {item.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label="Increase quantity"
                                        disabled={!canIncrement}
                                        onClick={() =>
                                          userId &&
                                          canIncrement &&
                                          void updateCartItemQuantity(
                                            userId,
                                            item.cartItemId,
                                            item.quantity + 1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#4A453F] hover:bg-[#F3EFEA] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <span className="text-sm font-semibold font-mono tabular-nums text-[#171514]">
                                      {formatINR(item.price * item.quantity)}
                                    </span>
                                  </div>
                                </div>
                              </motion.div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.form
                    key="cart-checkout"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    id="checkout-form"
                    onSubmit={handleCheckoutSubmit}
                    className="space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6A625A]">
                        1. Delivery Destination
                      </p>
                      <button
                        type="button"
                        disabled={locatingGps}
                        onClick={() => void handlePinCheckoutGps()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[#DCD5CA] hover:border-[#171514] bg-[#FAF9F7] text-[#171514] cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3 text-[#9E1B32]" />
                        <span>
                          {locatingGps
                            ? 'Locating...'
                            : buyerGps.hasGps
                              ? `GPS Pinned (${buyerGps.lat.toFixed(2)}, ${buyerGps.lng.toFixed(2)})`
                              : 'Pin GPS for Nearest Sellers'}
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[#6A625A] -mt-2">
                      Notifies closest sellers first (5 km → 15 km → 40 km → 100 km) and expands
                      further automatically if no one responds.
                    </p>
                    <div>
                      <label className="block text-xs text-[#4A453F] mb-1">Recipient Name</label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#4A453F] mb-1">Phone Number</label>
                      <input
                        type="tel"
                        required
                        maxLength={24}
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder="Enter phone number"
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#4A453F] mb-1">Street Address</label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Flat / Street / Area"
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#4A453F] mb-1">City</label>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={shippingCity}
                          onChange={(e) => {
                            setShippingCity(e.target.value);
                            if (buyerGps.hasGps) setBuyerGps({ lat: 0, lng: 0, hasGps: false });
                          }}
                          placeholder="e.g. Rajahmundry, Kakinada"
                          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#4A453F] mb-1">PIN Code</label>
                        <input
                          type="text"
                          required
                          maxLength={16}
                          value={shippingPostalCode}
                          onChange={(e) => {
                            setShippingPostalCode(e.target.value);
                            if (buyerGps.hasGps) setBuyerGps({ lat: 0, lng: 0, hasGps: false });
                          }}
                          placeholder="e.g. 533101"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#EFECE6]">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6A625A] mb-2.5">
                        2. Payment Method
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'UPI', label: 'UPI' },
                            { id: 'CARD', label: 'Card' },
                            { id: 'COD', label: 'Cash (COD)' },
                          ] as const
                        ).map((pm) => (
                          <motion.button
                            key={pm.id}
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => setPaymentMethod(pm.id)}
                            className={`min-h-[44px] px-2 text-xs font-medium border transition-colors cursor-pointer ${
                              paymentMethod === pm.id
                                ? 'border-[#171514] bg-[#171514] text-white'
                                : 'border-[#DCD5CA] text-[#4A453F] hover:border-[#171514]'
                            }`}
                          >
                            {pm.label}
                          </motion.button>
                        ))}
                      </div>
                      <p className="text-[11px] text-[#6A625A] mt-2">
                        {paymentMethod === 'UPI'
                          ? 'Instant real-time UPI checkout via GPay, PhonePe, Paytm, BHIM, or UPI QR.'
                          : paymentMethod === 'CARD'
                            ? 'Real-time encrypted Visa, Mastercard, and RuPay card checkout with 3DS verification.'
                            : 'Pay in cash when your order arrives at your doorstep.'}
                      </p>
                      {(paymentMethod === 'UPI' || paymentMethod === 'CARD') &&
                        gatewayConfig &&
                        !gatewayConfig.configured && (
                          <p className="text-[11px] text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] px-2.5 py-2 mt-2">
                            Live UPI/Card keys are not configured yet on the server. Add{' '}
                            <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
                            <span className="font-mono">RAZORPAY_KEY_SECRET</span> in Secrets /
                            Vercel Env Vars, or select Cash (COD).
                          </p>
                        )}
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            {/* Footer Totals & CTA */}
            {step !== 'confirmed' && cartItems.length > 0 && (
              <div className="px-5 sm:px-6 py-4 sm:py-5 border-t border-[#E7E3DC] bg-[#FAF9F7] safe-bottom space-y-3">
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-[#57524C]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                  </div>
                  {totalSavings > 0 && (
                    <div className="flex justify-between text-xs text-[#16A34A]">
                      <span>D-Zone Savings</span>
                      <span className="font-mono tabular-nums">-{formatINR(totalSavings)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs text-[#57524C]">
                    <span>Shipping</span>
                    <span>{subtotal >= 1999 ? 'Complimentary' : formatINR(149)}</span>
                  </div>
                  <div className="flex justify-between text-base font-semibold text-[#171514] pt-2 border-t border-[#E7E3DC]">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums">{formatINR(totalPayable)}</span>
                  </div>
                </div>

                {step === 'bag' ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setStep('checkout')}
                    className="gloss-btn w-full min-h-[48px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Proceed to Checkout</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    form="checkout-form"
                    disabled={submitting}
                    className="gloss-btn w-full min-h-[48px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? paymentStageLabel || 'Confirming Order...'
                      : paymentMethod === 'COD'
                        ? `Place Order (COD) · ${formatINR(totalPayable)}`
                        : `Pay ${formatINR(totalPayable)} via ${paymentMethod}`}
                  </motion.button>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

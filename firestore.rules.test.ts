/**
 * Divine Fashions — Security Rules Test Suite (Phase 0 Payload-First TDD)
 *
 * Documents and verifies all "Dirty Dozen" adversarial payloads against
 * firestore.rules (can be executed with @firebase/rules-unit-testing against
 * the Firestore emulator).
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: {
    uid: string | null;
    emailVerified: boolean;
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  mitigatingGate: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'P1',
    name: 'PII Blanket Read on Another User Profile',
    collectionPath: '/users/userA',
    operation: 'get',
    actor: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'isOwner(userId)',
  },
  {
    id: 'P2',
    name: 'Shadow Field Injection (isAdmin: true) on User Registration',
    collectionPath: '/users/userA',
    operation: 'create',
    actor: { uid: 'userA', emailVerified: true },
    payload: {
      uid: 'userA',
      displayName: 'Aarav',
      email: 'aarav@example.com',
      phone: '9876543210',
      addressLine: '12 MG Road',
      city: 'Bengaluru',
      postalCode: '560001',
      accountMode: 'buyer',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'isValidUserProfile(incoming()) data.keys().hasOnly(...)',
  },
  {
    id: 'P3',
    name: 'Unverified Email Attempt to Publish Product',
    collectionPath: '/products/prod_unverified_1',
    operation: 'create',
    actor: { uid: 'sellerA', emailVerified: false },
    payload: { productId: 'prod_unverified_1', sellerId: 'sellerA' },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'isVerifiedUser() checking request.auth.token.email_verified == true',
  },
  {
    id: 'P4',
    name: 'Orphan Product Created Without Registered Seller Store',
    collectionPath: '/products/prod_orphan_1',
    operation: 'create',
    actor: { uid: 'buyerWithoutStore', emailVerified: true },
    payload: { productId: 'prod_orphan_1', sellerId: 'buyerWithoutStore' },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'exists(/databases/$(database)/documents/sellers/$(request.auth.uid))',
  },
  {
    id: 'P5',
    name: 'Document ID Poisoning (>128 chars)',
    collectionPath: `/products/${'x'.repeat(160)}`,
    operation: 'create',
    actor: { uid: 'sellerA', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'isValidId(productId)',
  },
  {
    id: 'P6',
    name: 'Seller Impersonation on Competing Seller Product',
    collectionPath: '/products/prod_sellerA',
    operation: 'update',
    actor: { uid: 'sellerB', emailVerified: true },
    payload: { price: 1 },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'existing().sellerId == request.auth.uid in Seller Edit branch',
  },
  {
    id: 'P7',
    name: 'Buyer Stock Inflation / Title Tampering During Checkout',
    collectionPath: '/products/prod_sellerA',
    operation: 'update',
    actor: { uid: 'buyerA', emailVerified: true },
    payload: { stock: 9999, title: 'Hacked Listing' },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: "affectedKeys().hasOnly(['stock','soldCount','updatedAt']) && incoming().stock < existing().stock",
  },
  {
    id: 'P8',
    name: 'Order Financial Arithmetic Tampering',
    collectionPath: '/orders/order_tampered_1',
    operation: 'create',
    actor: { uid: 'buyerA', emailVerified: true },
    payload: {
      unitPrice: 4500,
      quantity: 2,
      totalAmount: 1,
      platformFee: 0,
      sellerNetAmount: 1,
    },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'data.totalAmount == data.unitPrice * data.quantity',
  },
  {
    id: 'P9',
    name: 'Cross-Account Order List Scraping',
    collectionPath: '/orders',
    operation: 'list',
    actor: { uid: 'outsiderC', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'existing().buyerId == request.auth.uid || existing().sellerId == request.auth.uid',
  },
  {
    id: 'P10',
    name: 'Terminal State Resurrection on Delivered Order',
    collectionPath: '/orders/order_delivered_1',
    operation: 'update',
    actor: { uid: 'sellerA', emailVerified: true },
    payload: { status: 'shipped' },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: "existing().status != 'delivered' && existing().status != 'cancelled'",
  },
  {
    id: 'P11',
    name: 'Seller Banking / Payout Profile Exfiltration',
    collectionPath: '/sellers/sellerA/payoutProfile/account',
    operation: 'get',
    actor: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'isOwner(sellerId)',
  },
  {
    id: 'P12',
    name: 'Client-Forged Timestamp Backdating on Payout',
    collectionPath: '/payouts/payout_backdate_1',
    operation: 'create',
    actor: { uid: 'sellerA', emailVerified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    mitigatingGate: 'incoming().createdAt == request.time',
  },
];

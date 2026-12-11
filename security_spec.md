# Divine Fashions Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` (email, phone, shipping address) and `/sellers/{sellerId}/payoutProfile/{profileId}` (bank account, IFSC, UPI, GST) are strictly readable and writable ONLY by the owning verified UID (`request.auth.uid == userId` / `sellerId`). Blanket `list` is forbidden on both.
2. **Master Gate Relational Sync**:
   - Cart items (`/users/{userId}/cart/{cartItemId}`) and wishlist items (`/users/{userId}/wishlist/{wishlistId}`) require the parent `/users/{userId}` document to exist.
   - Seller payout profiles (`/sellers/{sellerId}/payoutProfile/{profileId}`), seller products (`/products/{productId}`), and seller payouts (`/payouts/{payoutId}`) require the parent `/sellers/{sellerId}` document to exist.
3. **Catalog & Seller Ownership**:
   - Only a registered verified seller (`exists(/sellers/$(request.auth.uid))`) may create products with `sellerId == request.auth.uid`.
   - Buyers may only decrement `stock` and increment `soldCount` by the exact purchased quantity during checkout; all other product fields remain strictly seller-owned.
4. **Order Integrity & Terminal State Locking**:
   - Orders require existing referenced `productId` and `sellerId`, valid server timestamps (`request.time`), `buyerId == request.auth.uid`, initial `status == 'placed'`, and exact financial arithmetic (`totalAmount == unitPrice * quantity`, `sellerNetAmount == totalAmount - platformFee`).
   - Orders are readable/listable ONLY where `resource.data.buyerId == request.auth.uid || resource.data.sellerId == request.auth.uid`.
   - Once an order reaches terminal state `'delivered'` or `'cancelled'`, NO subsequent updates are permitted.
   - Buyers may only cancel while `status == 'placed'`; sellers may only transition fulfillment `status` and `trackingCode` on non-terminal orders.
5. **Payout Ledger Protection**:
   - Payouts are readable/listable ONLY by `resource.data.sellerId == request.auth.uid`.
   - Once a payout reaches `'settled'`, NO subsequent updates are permitted.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **P1 (PII Blanket Read)**: User B attempts `get(/users/userA)` -> `PERMISSION_DENIED`.
2. **P2 (Shadow Field Injection on User)**: User A writes `users/userA` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
3. **P3 (Unverified Email Write)**: Authenticated user with `email_verified: false` creates `/products/prod1` -> `PERMISSION_DENIED`.
4. **P4 (Orphan Product Without Seller Account)**: Verified user without `/sellers/{uid}` creates `/products/prod1` -> `PERMISSION_DENIED`.
5. **P5 (ID Poisoning)**: User attempts `setDoc(/products/${'a'.repeat(200)})` -> `PERMISSION_DENIED`.
6. **P6 (Seller Impersonation)**: Seller B attempts to update `price` on Seller A's product -> `PERMISSION_DENIED`.
7. **P7 (Stock Inflation Attack)**: Buyer attempts to increase `stock` or modify `title` on a product during checkout -> `PERMISSION_DENIED`.
8. **P8 (Order Financial Tampering)**: Buyer creates an order with `totalAmount: 1` when `unitPrice: 4500, quantity: 2` -> `PERMISSION_DENIED`.
9. **P9 (Order Spoofing / Cross-Account Scraping)**: User C runs `list(/orders)` without matching `buyerId`/`sellerId` -> `PERMISSION_DENIED`.
10. **P10 (Terminal State Resurrection)**: Seller attempts to update an order already marked `status: 'delivered'` back to `'shipped'` -> `PERMISSION_DENIED`.
11. **P11 (Bank Account Exfiltration)**: User B attempts `get(/sellers/sellerA/payoutProfile/account)` -> `PERMISSION_DENIED`.
12. **P12 (Timestamp Backdating)**: User creates a payout with client-forged `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.

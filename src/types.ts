import type { Timestamp } from 'firebase/firestore';

export type AccountMode = 'buyer' | 'seller';
export type UserRole = 'buyer' | 'seller' | 'admin';

export const ADMIN_EMAILS = new Set(['jpavisualsmedia@gmail.com']);

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export type GarmentSize = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'Free Size';

export type ProductCategory =
  | 'Women Ethnic'
  | 'Women Western'
  | 'Men Ethnic'
  | 'Men Western'
  | 'Streetwear';

export type SellerCategoryFocus =
  | 'Ethnic Couture'
  | 'Western & Contemporary'
  | 'Menswear Tailoring'
  | 'Streetwear & Denim'
  | 'All Apparel';

export type PaymentMethod = 'UPI' | 'CARD' | 'COD';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PayoutMethod = 'Bank Transfer' | 'UPI Instant';
export type PayoutStatus = 'requested' | 'processing' | 'settled';
export type SettlementCycle = 'Instant' | 'T+2 Days' | 'Weekly';

export const VALID_SIZES: readonly GarmentSize[] = [
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'Free Size',
];

export const VALID_CATEGORIES: readonly ProductCategory[] = [
  'Women Ethnic',
  'Women Western',
  'Men Ethnic',
  'Men Western',
  'Streetwear',
];

export const VALID_CATEGORY_FOCUSES: readonly SellerCategoryFocus[] = [
  'Ethnic Couture',
  'Western & Contemporary',
  'Menswear Tailoring',
  'Streetwear & Denim',
  'All Apparel',
];

export const PLATFORM_FEE_RATE = 0.08;

// Verbatim schema boundaries synced with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ORDER_NUMBER_PATTERN: /^DF-[0-9A-Z]+$/,
  PAYOUT_REF_PATTERN: /^PAY-[0-9A-Z]+$/,
  ACCOUNT_LAST4_PATTERN: /^[0-9]{4}$/,
  IFSC_PATTERN: /^[A-Z0-9]+$/,
  MAX_DISPLAY_NAME: 80,
  MAX_EMAIL: 160,
  MAX_PHONE: 24,
  MAX_ADDRESS: 200,
  MAX_CITY: 80,
  MAX_POSTAL: 16,
  MAX_STORE_NAME: 80,
  MAX_TAGLINE: 160,
  MAX_TITLE: 120,
  MAX_BRAND: 60,
  MAX_SUBCATEGORY: 60,
  MAX_DESCRIPTION: 1000,
  MAX_COLOR: 40,
  MAX_FABRIC: 60,
  MAX_IMAGE_URL: 500,
  MAX_TRACKING: 40,
  MAX_NOTE: 160,
  MAX_QUANTITY: 20,
  MAX_PRICE: 1000000,
  MAX_STOCK: 100000,
  MAX_PRODUCT_IMAGES: 6,
} as const;

export type SizeStockMap = Record<GarmentSize, number>;

export function createEmptySizeStock(): SizeStockMap {
  return {
    XS: 0,
    S: 0,
    M: 0,
    L: 0,
    XL: 0,
    XXL: 0,
    'Free Size': 0,
  };
}

export function getProductSizeStock(product: Product): SizeStockMap {
  const base = createEmptySizeStock();
  if (product.sizeStock && typeof product.sizeStock === 'object') {
    for (const sz of VALID_SIZES) {
      const val = Number(product.sizeStock[sz]);
      base[sz] = Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    }
    return base;
  }
  // Graceful fallback if an older doc lacks sizeStock
  const sizes = product.sizes?.length ? product.sizes : (['M'] as GarmentSize[]);
  const perSize = Math.floor((product.stock || 0) / sizes.length);
  let remainder = (product.stock || 0) - perSize * sizes.length;
  for (const sz of sizes) {
    base[sz] = perSize + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
  }
  return base;
}

export function getSizeAvailableStock(product: Product, size: GarmentSize): number {
  return getProductSizeStock(product)[size] ?? 0;
}

export function getFirstInStockSize(product: Product): GarmentSize {
  const map = getProductSizeStock(product);
  const inStock = product.sizes.find((sz) => (map[sz] ?? 0) > 0);
  return inStock || product.sizes[0] || 'M';
}

export function getProductImages(product: Product): string[] {
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) {
    return product.imageUrls;
  }
  return product.imageUrl ? [product.imageUrl] : [];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  addressLine: string;
  city: string;
  postalCode: string;
  accountMode: AccountMode;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SellerStore {
  sellerId: string;
  storeName: string;
  tagline: string;
  categoryFocus: SellerCategoryFocus;
  city: string;
  gstVerified: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SellerPayoutAccount {
  sellerId: string;
  beneficiaryName: string;
  bankName: string;
  accountLast4: string;
  ifscCode: string;
  upiId: string;
  gstNumber: string;
  settlementCycle: SettlementCycle;
  updatedAt: Timestamp;
}

export interface Product {
  productId: string;
  sellerId: string;
  storeName: string;
  title: string;
  brand: string;
  category: ProductCategory;
  subCategory: string;
  description: string;
  price: number;
  mrp: number;
  stock: number;
  sizes: GarmentSize[];
  sizeStock: SizeStockMap;
  color: string;
  fabric: string;
  imageUrl: string;
  imageUrls: string[];
  status: 'active' | 'paused';
  soldCount: number;
  lastOrderId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CartItem {
  cartItemId: string;
  userId: string;
  productId: string;
  sellerId: string;
  storeName: string;
  title: string;
  brand: string;
  imageUrl: string;
  size: GarmentSize;
  color: string;
  price: number;
  mrp: number;
  quantity: number;
  addedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WishlistItem {
  wishlistId: string;
  userId: string;
  productId: string;
  title: string;
  brand: string;
  category: ProductCategory;
  price: number;
  mrp: number;
  imageUrl: string;
  addedAt: Timestamp;
}

export interface Order {
  orderId: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  sellerId: string;
  storeName: string;
  productId: string;
  productTitle: string;
  productImage: string;
  size: GarmentSize;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  platformFee: number;
  sellerNetAmount: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  trackingCode: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Payout {
  payoutId: string;
  sellerId: string;
  amount: number;
  method: PayoutMethod;
  destinationMasked: string;
  referenceNo: string;
  status: PayoutStatus;
  note: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type EmployeeDepartment =
  | 'Operations'
  | 'Finance'
  | 'Logistics'
  | 'Customer Support'
  | 'Catalog & QA'
  | 'Marketing';

export type EmployeeStatus = 'active' | 'on_leave' | 'inactive';

export const VALID_EMPLOYEE_DEPARTMENTS: readonly EmployeeDepartment[] = [
  'Operations',
  'Finance',
  'Logistics',
  'Customer Support',
  'Catalog & QA',
  'Marketing',
];

export const VALID_EMPLOYEE_STATUSES: readonly EmployeeStatus[] = [
  'active',
  'on_leave',
  'inactive',
];

export interface Employee {
  employeeId: string;
  fullName: string;
  email: string;
  phone: string;
  roleTitle: string;
  department: EmployeeDepartment;
  monthlySalary: number;
  status: EmployeeStatus;
  joinedDate: string;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type FinanceEntryType = 'income' | 'expense' | 'loss' | 'refund' | 'salary';

export type FinanceCategory =
  | 'Platform Adjustment'
  | 'Refund / Return Loss'
  | 'Damaged Goods Loss'
  | 'Shipping Subsidy'
  | 'Marketing & Ads'
  | 'Employee Payroll'
  | 'Office & Operations'
  | 'Tax / GST'
  | 'Other';

export type FinanceAccount = 'Bank' | 'UPI' | 'Cash' | 'Escrow';

export const VALID_FINANCE_TYPES: readonly FinanceEntryType[] = [
  'income',
  'expense',
  'loss',
  'refund',
  'salary',
];

export const VALID_FINANCE_CATEGORIES: readonly FinanceCategory[] = [
  'Platform Adjustment',
  'Refund / Return Loss',
  'Damaged Goods Loss',
  'Shipping Subsidy',
  'Marketing & Ads',
  'Employee Payroll',
  'Office & Operations',
  'Tax / GST',
  'Other',
];

export const VALID_FINANCE_ACCOUNTS: readonly FinanceAccount[] = [
  'Bank',
  'UPI',
  'Cash',
  'Escrow',
];

export interface FinanceEntry {
  entryId: string;
  type: FinanceEntryType;
  category: FinanceCategory;
  amount: number;
  accountName: FinanceAccount;
  counterparty: string;
  relatedUserId: string;
  entryDate: string;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type AppView = 'shop' | 'orders' | 'seller' | 'admin';

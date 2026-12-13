import type { Timestamp } from 'firebase/firestore';

export type AccountMode = 'buyer' | 'seller';
export type UserRole =
  | 'buyer'
  | 'seller'
  | 'service_buyer'
  | 'service_supplier'
  | 'employee'
  | 'admin';

export const ADMIN_EMAILS = new Set(['jpavisualsmedia@gmail.com']);

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export type GarmentSize =
  | 'XS'
  | 'S'
  | 'M'
  | 'L'
  | 'XL'
  | 'XXL'
  | 'Free Size'
  | 'Standard'
  | '250g'
  | '500g'
  | '1 kg'
  | '5 kg'
  | '500 ml'
  | '1 L'
  | 'Pack of 2'
  | 'Pack of 4'
  | '64 GB'
  | '128 GB'
  | '256 GB'
  | '512 GB';

export type ProductCategory =
  | 'Groceries & Essentials'
  | 'Mobiles & Tablets'
  | 'Apparel & Fashion'
  | 'Electronics & Audio'
  | 'TVs & Appliances'
  | 'Home & Kitchen'
  | 'Beauty & Personal Care'
  | 'Furniture & Decor'
  | 'Sports & Mobility'
  | 'Toys & Baby Care'
  | 'Health & Wellness'
  | 'Books, Stationery & Auto';

export type LegacyProductCategory =
  | 'Women Ethnic'
  | 'Women Western'
  | 'Men Ethnic'
  | 'Men Western'
  | 'Streetwear';

export type StoredProductCategory = ProductCategory | LegacyProductCategory;

export type SellerCategoryFocus =
  | 'Multi-Category Superstore'
  | ProductCategory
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
  'Standard',
  '250g',
  '500g',
  '1 kg',
  '5 kg',
  '500 ml',
  '1 L',
  'Pack of 2',
  'Pack of 4',
  '64 GB',
  '128 GB',
  '256 GB',
  '512 GB',
];

export const VALID_CATEGORIES: readonly ProductCategory[] = [
  'Groceries & Essentials',
  'Mobiles & Tablets',
  'Apparel & Fashion',
  'Electronics & Audio',
  'TVs & Appliances',
  'Home & Kitchen',
  'Beauty & Personal Care',
  'Furniture & Decor',
  'Sports & Mobility',
  'Toys & Baby Care',
  'Health & Wellness',
  'Books, Stationery & Auto',
];

export const VALID_CATEGORY_FOCUSES: readonly SellerCategoryFocus[] = [
  'Multi-Category Superstore',
  'Groceries & Essentials',
  'Mobiles & Tablets',
  'Apparel & Fashion',
  'Electronics & Audio',
  'TVs & Appliances',
  'Home & Kitchen',
  'Beauty & Personal Care',
  'Furniture & Decor',
  'Sports & Mobility',
  'Toys & Baby Care',
  'Health & Wellness',
  'Books, Stationery & Auto',
];

export interface CategoryTileMeta {
  id: ProductCategory;
  shortTitle: string;
  subtitle: string;
  deliveryNote: string;
  variantLabel: string;
  specLabel: string;
  specPlaceholder: string;
  colorLabel: string;
  colorPlaceholder: string;
  subCategoryPlaceholder: string;
  variants: readonly GarmentSize[];
  orbGradient: string;
  bubbleTint: string;
  accentHex: string;
}

export const CATEGORY_TILES: readonly CategoryTileMeta[] = [
  {
    id: 'Groceries & Essentials',
    shortTitle: 'Groceries & Kirana',
    subtitle: 'Staples, Dairy & Fresh Mart',
    deliveryNote: '10-Min Instant Mart',
    variantLabel: 'Pack / Weight',
    specLabel: 'Shelf Life / Origin',
    specPlaceholder: '6 Months, Cold-Pressed, Farm Fresh...',
    colorLabel: 'Flavour / Type',
    colorPlaceholder: 'Classic, Whole Grain, Organic...',
    subCategoryPlaceholder: 'Atta & Rice, Oil, Dairy, Snacks...',
    variants: ['250g', '500g', '1 kg', '5 kg', '500 ml', '1 L', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#059669] to-[#34D399]',
    bubbleTint: 'rgba(16, 185, 129, 0.16)',
    accentHex: '#047857',
  },
  {
    id: 'Mobiles & Tablets',
    shortTitle: 'Mobiles & Tablets',
    subtitle: '5G Phones, iPads & Cases',
    deliveryNote: 'Exchange & Warranty',
    variantLabel: 'Storage / RAM',
    specLabel: 'Processor / Warranty',
    specPlaceholder: '1 Yr Brand Warranty, 5G, AMOLED...',
    colorLabel: 'Colour / Finish',
    colorPlaceholder: 'Titanium Black, Glacier Blue...',
    subCategoryPlaceholder: '5G Smartphone, Tablet, Power Bank...',
    variants: ['64 GB', '128 GB', '256 GB', '512 GB', 'Standard'],
    orbGradient: 'from-[#2563EB] to-[#60A5FA]',
    bubbleTint: 'rgba(37, 99, 235, 0.15)',
    accentHex: '#1D4ED8',
  },
  {
    id: 'Apparel & Fashion',
    shortTitle: 'Apparel & Fashion',
    subtitle: 'Ethnic, Western & Footwear',
    deliveryNote: 'Express Delivery',
    variantLabel: 'Size',
    specLabel: 'Fabric / Material',
    specPlaceholder: 'Pure Silk, Cotton, Linen, Denim...',
    colorLabel: 'Colour',
    colorPlaceholder: 'Ivory, Crimson, Indigo...',
    subCategoryPlaceholder: 'Kurta, Saree, Dress, Blazer, Shoes...',
    variants: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size'],
    orbGradient: 'from-[#9E1B32] to-[#E11D48]',
    bubbleTint: 'rgba(158, 27, 50, 0.14)',
    accentHex: '#9E1B32',
  },
  {
    id: 'Electronics & Audio',
    shortTitle: 'Electronics & Audio',
    subtitle: 'Laptops, Audio & Cameras',
    deliveryNote: 'Brand Warranty',
    variantLabel: 'Edition / Storage',
    specLabel: 'Key Specs & Warranty',
    specPlaceholder: '1 Yr Warranty, USB-C, 40h Battery...',
    colorLabel: 'Finish / Colour',
    colorPlaceholder: 'Matte Black, Silver, Graphite...',
    subCategoryPlaceholder: 'Laptop, Earbuds, Smartwatch, Speaker...',
    variants: ['Standard', '128 GB', '256 GB', '512 GB', 'Pack of 2'],
    orbGradient: 'from-[#4F46E5] to-[#818CF8]',
    bubbleTint: 'rgba(79, 70, 229, 0.15)',
    accentHex: '#4338CA',
  },
  {
    id: 'TVs & Appliances',
    shortTitle: 'TVs & Appliances',
    subtitle: 'Smart TVs, ACs & Fridges',
    deliveryNote: 'Free Installation',
    variantLabel: 'Model / Capacity',
    specLabel: 'Energy Rating & Warranty',
    specPlaceholder: '5 Star Inverter, 4K QLED, 2 Yr Warranty...',
    colorLabel: 'Finish',
    colorPlaceholder: 'Brushed Steel, Obsidian, Pearl White...',
    subCategoryPlaceholder: '4K Smart TV, Split AC, Washing Machine...',
    variants: ['Standard', 'S', 'M', 'L', 'XL'],
    orbGradient: 'from-[#0891B2] to-[#38BDF8]',
    bubbleTint: 'rgba(8, 145, 178, 0.15)',
    accentHex: '#0E7490',
  },
  {
    id: 'Home & Kitchen',
    shortTitle: 'Home & Kitchen',
    subtitle: 'Cookware, Appliances & Lighting',
    deliveryNote: 'Same-Day Dispatch',
    variantLabel: 'Option / Pack',
    specLabel: 'Material / Capacity',
    specPlaceholder: 'Tri-Ply Steel, 1.5L, Borosilicate...',
    colorLabel: 'Colour / Finish',
    colorPlaceholder: 'Brushed Steel, Warm Copper, Ivory...',
    subCategoryPlaceholder: 'Air Fryer, Cookware, Mixer, Bedsheet...',
    variants: ['Standard', 'S', 'M', 'L', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#D97706] to-[#FBBF24]',
    bubbleTint: 'rgba(217, 119, 6, 0.15)',
    accentHex: '#B45309',
  },
  {
    id: 'Beauty & Personal Care',
    shortTitle: 'Beauty & Care',
    subtitle: 'Skincare, Grooming & Perfumes',
    deliveryNote: '100% Authentic',
    variantLabel: 'Pack / Volume',
    specLabel: 'Key Ingredients / Skin Type',
    specPlaceholder: 'Paraben-Free, SPF 50, Dermat-Tested...',
    colorLabel: 'Shade / Fragrance',
    colorPlaceholder: 'Unscented, Rose, Oud, Natural...',
    subCategoryPlaceholder: 'Serum, Sunscreen, Trimmer, Perfume...',
    variants: ['Standard', '250g', '500 ml', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#BE185D] to-[#F472B6]',
    bubbleTint: 'rgba(190, 24, 93, 0.14)',
    accentHex: '#BE185D',
  },
  {
    id: 'Furniture & Decor',
    shortTitle: 'Furniture & Decor',
    subtitle: 'Sofas, Desks & Mattresses',
    deliveryNote: 'Scheduled Delivery',
    variantLabel: 'Size / Edition',
    specLabel: 'Wood / Build Material',
    specPlaceholder: 'Solid Sheesham, Memory Foam, Engineered Wood...',
    colorLabel: 'Wood / Finish',
    colorPlaceholder: 'Walnut, Natural Teak, Warm Grey...',
    subCategoryPlaceholder: 'Office Chair, Study Table, Sofa, Mattress...',
    variants: ['Standard', 'S', 'M', 'L', 'XL'],
    orbGradient: 'from-[#92400E] to-[#D97706]',
    bubbleTint: 'rgba(146, 64, 14, 0.14)',
    accentHex: '#92400E',
  },
  {
    id: 'Sports & Mobility',
    shortTitle: 'Sports & Fitness',
    subtitle: 'Gym Gear, Activewear & Cycles',
    deliveryNote: 'Verified Sellers',
    variantLabel: 'Size / Option',
    specLabel: 'Build / Grade',
    specPlaceholder: 'Anti-Slip TPE, Alloy Frame, Pro Grade...',
    colorLabel: 'Colour',
    colorPlaceholder: 'Charcoal, Crimson, Neon Volt...',
    subCategoryPlaceholder: 'Dumbbells, Yoga Mat, Cricket Bat, Cycle...',
    variants: ['Standard', 'S', 'M', 'L', 'XL', 'Pack of 2'],
    orbGradient: 'from-[#15803D] to-[#4ADE80]',
    bubbleTint: 'rgba(21, 128, 61, 0.15)',
    accentHex: '#15803D',
  },
  {
    id: 'Toys & Baby Care',
    shortTitle: 'Toys, Kids & Baby',
    subtitle: 'Baby Care, Toys & School Gear',
    deliveryNote: 'Parent Trusted',
    variantLabel: 'Size / Pack',
    specLabel: 'Age Group / Safety Spec',
    specPlaceholder: 'BPA-Free, 3+ Years, Soft Cotton...',
    colorLabel: 'Colour / Theme',
    colorPlaceholder: 'Pastel Blue, Multi-Colour, Peach...',
    subCategoryPlaceholder: 'Diapers, Building Blocks, Stroller, Bag...',
    variants: ['Standard', 'S', 'M', 'L', 'XL', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#0284C7] to-[#38BDF8]',
    bubbleTint: 'rgba(2, 132, 199, 0.15)',
    accentHex: '#0369A1',
  },
  {
    id: 'Health & Wellness',
    shortTitle: 'Health & Pharmacy',
    subtitle: 'Nutrition, Devices & Wellness',
    deliveryNote: 'Certified Stock',
    variantLabel: 'Pack / Weight',
    specLabel: 'Composition / Certification',
    specPlaceholder: 'FSSAI Certified, Sugar-Free, Clinically Tested...',
    colorLabel: 'Flavour / Variant',
    colorPlaceholder: 'Unflavoured, Chocolate, Herbal...',
    subCategoryPlaceholder: 'Whey Protein, Vitamins, BP Monitor, First Aid...',
    variants: ['250g', '500g', '1 kg', '500 ml', 'Pack of 2', 'Standard'],
    orbGradient: 'from-[#0F766E] to-[#2DD4BF]',
    bubbleTint: 'rgba(15, 118, 110, 0.15)',
    accentHex: '#0F766E',
  },
  {
    id: 'Books, Stationery & Auto',
    shortTitle: 'Books, Office & Auto',
    subtitle: 'Books, Office & Car Care',
    deliveryNote: 'All-India Dispatch',
    variantLabel: 'Edition / Pack',
    specLabel: 'Format / Compatibility',
    specPlaceholder: 'Hardcover, Universal Fit, Archival Ink...',
    colorLabel: 'Edition / Finish',
    colorPlaceholder: 'Paperback, Matte Black, Classic...',
    subCategoryPlaceholder: 'Bestseller Books, Notebook, Car Vacuum, Helmet...',
    variants: ['Standard', 'Pack of 2', 'Pack of 4', '500 ml', '1 L'],
    orbGradient: 'from-[#7C3AED] to-[#A78BFA]',
    bubbleTint: 'rgba(124, 58, 237, 0.15)',
    accentHex: '#6D28D9',
  },
];

export function normalizeCategory(category?: string | null): ProductCategory {
  if (!category) return 'Apparel & Fashion';
  if ((VALID_CATEGORIES as readonly string[]).includes(category)) {
    return category as ProductCategory;
  }
  // Map legacy garment categories cleanly into Apparel & Fashion
  return 'Apparel & Fashion';
}

export function getCategoryMeta(category?: string | null): CategoryTileMeta {
  const normalized = normalizeCategory(category);
  return CATEGORY_TILES.find((c) => c.id === normalized) || CATEGORY_TILES[0];
}

export const PLATFORM_FEE_RATE = 0.08;

// Verbatim schema boundaries synced with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ORDER_NUMBER_PATTERN: /^(DZ|DF)-[0-9A-Z]+$/,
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

export type SizeStockMap = Partial<Record<GarmentSize, number>>;

export function createEmptySizeStock(): SizeStockMap {
  return {};
}

export function getProductSizeStock(product: Product): Record<string, number> {
  const base: Record<string, number> = {};
  if (product.sizeStock && typeof product.sizeStock === 'object') {
    for (const [k, raw] of Object.entries(product.sizeStock)) {
      const val = Number(raw);
      base[k] = Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    }
    return base;
  }
  // Graceful fallback if an older doc lacks sizeStock
  const sizes = product.sizes?.length ? product.sizes : (['Standard'] as GarmentSize[]);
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
  return inStock || product.sizes[0] || 'Standard';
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
  category: StoredProductCategory;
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
  category: StoredProductCategory;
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

// ==================== URBAN-STYLE HOME SERVICES ====================

export type ServiceCategory =
  | "Women's Salon & Spa"
  | "Men's Salon & Grooming"
  | 'AC & Appliance Repair'
  | 'Cleaning & Pest Control'
  | 'Electrician, Plumber & Carpenter'
  | 'Home Painting & Waterproofing'
  | 'RO & Water Purifier Care'
  | 'Smart Locks & CCTV Install';

export const VALID_SERVICE_CATEGORIES: readonly ServiceCategory[] = [
  "Women's Salon & Spa",
  "Men's Salon & Grooming",
  'AC & Appliance Repair',
  'Cleaning & Pest Control',
  'Electrician, Plumber & Carpenter',
  'Home Painting & Waterproofing',
  'RO & Water Purifier Care',
  'Smart Locks & CCTV Install',
];

export type ServiceBookingStatus =
  | 'searching'
  | 'accepted'
  | 'en_route'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type ServiceAlertStatus = 'new' | 'seen' | 'accepted' | 'declined' | 'expired';
export type ServiceMatchReason = 'GPS Nearby' | 'Same PIN Zone' | 'Same City';

export const SERVICE_TIME_SLOTS: readonly string[] = [
  '09:00 AM - 11:00 AM',
  '11:00 AM - 01:00 PM',
  '01:00 PM - 03:00 PM',
  '03:00 PM - 05:00 PM',
  '05:00 PM - 07:00 PM',
  '07:00 PM - 09:00 PM',
];

export interface ServiceCategoryTileMeta {
  id: ServiceCategory;
  shortTitle: string;
  subtitle: string;
  warrantyNote: string;
  orbGradient: string;
  bubbleTint: string;
  accentHex: string;
}

export const SERVICE_CATEGORY_TILES: readonly ServiceCategoryTileMeta[] = [
  {
    id: "Women's Salon & Spa",
    shortTitle: "Women's Salon",
    subtitle: 'Facials, Waxing & Spa at Home',
    warrantyNote: 'Single-Use Hygiene Kits',
    orbGradient: 'linear-gradient(135deg, #BE185D 0%, #F472B6 100%)',
    bubbleTint: 'rgba(190, 24, 93, 0.14)',
    accentHex: '#BE185D',
  },
  {
    id: "Men's Salon & Grooming",
    shortTitle: "Men's Grooming",
    subtitle: 'Haircut, Beard Styling & Massage',
    warrantyNote: 'Sanitized Pro Tools',
    orbGradient: 'linear-gradient(135deg, #1E293B 0%, #475569 100%)',
    bubbleTint: 'rgba(30, 41, 59, 0.14)',
    accentHex: '#334155',
  },
  {
    id: 'AC & Appliance Repair',
    shortTitle: 'AC & Appliances',
    subtitle: 'Foam-Jet Service, Gas & Repair',
    warrantyNote: 'Verified Technicians',
    orbGradient: 'linear-gradient(135deg, #0284C7 0%, #38BDF8 100%)',
    bubbleTint: 'rgba(2, 132, 199, 0.15)',
    accentHex: '#0369A1',
  },
  {
    id: 'Cleaning & Pest Control',
    shortTitle: 'Deep Cleaning',
    subtitle: 'Bathroom, Kitchen, Sofa & Pest',
    warrantyNote: 'Eco-Safe Chemicals',
    orbGradient: 'linear-gradient(135deg, #059669 0%, #34D399 100%)',
    bubbleTint: 'rgba(5, 150, 105, 0.15)',
    accentHex: '#047857',
  },
  {
    id: 'Electrician, Plumber & Carpenter',
    shortTitle: 'Quick Repairs',
    subtitle: 'Switchboards, Leaks & Hinges',
    warrantyNote: 'Rapid Dispatch',
    orbGradient: 'linear-gradient(135deg, #D97706 0%, #FBBF24 100%)',
    bubbleTint: 'rgba(217, 119, 6, 0.15)',
    accentHex: '#B45309',
  },
  {
    id: 'Home Painting & Waterproofing',
    shortTitle: 'Home Painting',
    subtitle: 'Rooms, Textured Walls & Seepage',
    warrantyNote: 'Certified Painters',
    orbGradient: 'linear-gradient(135deg, #9E1B32 0%, #E11D48 100%)',
    bubbleTint: 'rgba(158, 27, 50, 0.14)',
    accentHex: '#9E1B32',
  },
  {
    id: 'RO & Water Purifier Care',
    shortTitle: 'RO & Purifier',
    subtitle: 'Filter Replacement & TDS Check',
    warrantyNote: 'Genuine Spare Parts',
    orbGradient: 'linear-gradient(135deg, #0F766E 0%, #2DD4BF 100%)',
    bubbleTint: 'rgba(15, 118, 110, 0.15)',
    accentHex: '#0F766E',
  },
  {
    id: 'Smart Locks & CCTV Install',
    shortTitle: 'Smart Home Tech',
    subtitle: 'Digital Door Locks & Wi-Fi CCTV',
    warrantyNote: 'Verified Security Pros',
    orbGradient: 'linear-gradient(135deg, #4F46E5 0%, #818CF8 100%)',
    bubbleTint: 'rgba(79, 70, 229, 0.15)',
    accentHex: '#4338CA',
  },
];

export interface ServiceProviderProfile {
  providerId: string;
  businessName: string;
  ownerName: string;
  categories: ServiceCategory[];
  city: string;
  cityKey: string;
  areaName: string;
  postalCode: string;
  pinPrefix: string;
  lat: number;
  lng: number;
  hasCoords: boolean;
  radiusKm: number;
  experienceYears: number;
  isOnline: boolean;
  completedJobs: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ServiceOffering {
  offeringId: string;
  providerId: string;
  businessName: string;
  category: ServiceCategory;
  title: string;
  description: string;
  durationMins: number;
  price: number;
  mrp: number;
  warrantyDays: number;
  city: string;
  stock: number;
  lastBookingId: string;
  status: 'active' | 'paused';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function getServiceOfferingStock(offering: ServiceOffering): number {
  return typeof offering.stock === 'number' && Number.isFinite(offering.stock)
    ? Math.max(0, Math.floor(offering.stock))
    : 1;
}

export interface ServiceBooking {
  bookingId: string;
  bookingNumber: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  serviceAddress: string;
  city: string;
  cityKey: string;
  postalCode: string;
  pinPrefix: string;
  lat: number;
  lng: number;
  hasCoords: boolean;
  category: ServiceCategory;
  serviceTitle: string;
  packageId: string;
  durationMins: number;
  price: number;
  platformFee: number;
  providerNetAmount: number;
  paymentMethod: PaymentMethod;
  scheduledDate: string;
  scheduledSlot: string;
  notes: string;
  status: ServiceBookingStatus;
  assignedProviderId: string;
  assignedBusinessName: string;
  completionOtp: string;
  notifiedCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ServiceAlert {
  alertId: string;
  bookingId: string;
  bookingNumber: string;
  providerId: string;
  buyerId: string;
  category: ServiceCategory;
  serviceTitle: string;
  areaLabel: string;
  distanceKm: number;
  matchReason: ServiceMatchReason;
  price: number;
  providerNetAmount: number;
  scheduledDate: string;
  scheduledSlot: string;
  status: ServiceAlertStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type AppView =
  | 'shop'
  | 'services'
  | 'service_supplier'
  | 'orders'
  | 'seller'
  | 'employee'
  | 'admin';

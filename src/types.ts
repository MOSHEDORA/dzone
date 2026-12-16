import type { Timestamp } from 'firebase/firestore';
import { appConfig } from './config/appConfig';

export type AccountMode = 'buyer' | 'seller';
export type UserRole =
  | 'buyer'
  | 'seller'
  | 'service_buyer'
  | 'service_supplier'
  | 'employee'
  | 'admin';

export const ADMIN_EMAILS = new Set<string>(appConfig.access.adminEmails);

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
  thumbnailUrl: string;
  thumbnailFallbackUrl: string;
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
    variants: ['Standard', '250g', '500g', '1 kg', '5 kg', '500 ml', '1 L', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#059669] to-[#34D399]',
    bubbleTint: 'rgba(16, 185, 129, 0.16)',
    accentHex: '#047857',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/91Lj2AJXfOL.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.2eBSaMmlJNEZWJgkORmTNAHaHa?w=208',
  },
  {
    id: 'Mobiles & Tablets',
    shortTitle: 'Mobiles & Tablets',
    subtitle: '5G Phones, iPads & Cases',
    deliveryNote: 'Exchange & Warranty',
    variantLabel: 'Storage / Model',
    specLabel: 'Processor / Warranty',
    specPlaceholder: '1 Yr Brand Warranty, 5G, AMOLED...',
    colorLabel: 'Colour / Finish',
    colorPlaceholder: 'Titanium Black, Glacier Blue...',
    subCategoryPlaceholder: '5G Smartphone, Tablet, Case, Charger...',
    variants: ['Standard', '64 GB', '128 GB', '256 GB', '512 GB'],
    orbGradient: 'from-[#2563EB] to-[#60A5FA]',
    bubbleTint: 'rgba(37, 99, 235, 0.15)',
    accentHex: '#1D4ED8',
    thumbnailUrl: 'https://media.tatacroma.com/Croma Assets/Communication/Mobiles/Images/309729_0_mnt0xu.png',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.akeoBcBSNrArEpfhbfpzSwHaEL?w=288',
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
    subCategoryPlaceholder: 'Saree, Kurta, Dress, Handbag, Watch...',
    variants: ['Free Size', 'XS', 'S', 'M', 'L', 'XL', 'XXL'],
    orbGradient: 'from-[#9E1B32] to-[#E11D48]',
    bubbleTint: 'rgba(158, 27, 50, 0.14)',
    accentHex: '#9E1B32',
    thumbnailUrl: 'https://static.nike.com/a/images/t_PDP_1728_v1/f_auto,q_auto:eco/583324fa-7cd9-483c-9b5d-0c9c8d4c4303/revolution-7-road-running-shoes-dC34tK.png',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.HTD6KhyGq6VDpITQ1-Xa2wHaJQ?w=157',
  },
  {
    id: 'Electronics & Audio',
    shortTitle: 'Electronics & Audio',
    subtitle: 'Laptops, Audio & Cameras',
    deliveryNote: 'Brand Warranty',
    variantLabel: 'Edition / Storage',
    specLabel: 'Key Specs & Warranty',
    specPlaceholder: '1 Yr Warranty, USB-C, 16GB RAM / 512GB SSD...',
    colorLabel: 'Finish / Colour',
    colorPlaceholder: 'Matte Black, Silver, Graphite...',
    subCategoryPlaceholder: 'Laptop, Earbuds, Monitor, Camera, Speaker...',
    variants: ['Standard', '128 GB', '256 GB', '512 GB', 'Pack of 2'],
    orbGradient: 'from-[#4F46E5] to-[#818CF8]',
    bubbleTint: 'rgba(79, 70, 229, 0.15)',
    accentHex: '#4338CA',
    thumbnailUrl: 'https://cdsassets.apple.com/live/7WUAS350/images/macbook-air/2024-macbook-air-13in-m3-colors.png',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.rpCTMnDpqjyOP1YqT521AQHaE8?w=221',
  },
  {
    id: 'TVs & Appliances',
    shortTitle: 'TVs & Appliances',
    subtitle: 'Smart TVs, ACs & Fridges',
    deliveryNote: 'Free Installation',
    variantLabel: 'Model / Pack',
    specLabel: 'Energy Rating & Warranty',
    specPlaceholder: '5 Star Inverter, 4K QLED, 2 Yr Warranty...',
    colorLabel: 'Finish',
    colorPlaceholder: 'Brushed Steel, Obsidian, Pearl White...',
    subCategoryPlaceholder: '4K Smart TV, Split AC, Washing Machine...',
    variants: ['Standard', 'Pack of 2'],
    orbGradient: 'from-[#0891B2] to-[#38BDF8]',
    bubbleTint: 'rgba(8, 145, 178, 0.15)',
    accentHex: '#0E7490',
    thumbnailUrl: 'https://rukminim2.flixcart.com/image/480/640/xif0q/television/g/q/t/-original-imahegsc8qn6kzf8.jpeg?q=90',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.0p_nWnqvwTnCb7KY3OXMIgHaHW?w=179',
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
    variants: ['Standard', 'Free Size', 'Pack of 2', 'Pack of 4', '500 ml', '1 L'],
    orbGradient: 'from-[#D97706] to-[#FBBF24]',
    bubbleTint: 'rgba(217, 119, 6, 0.15)',
    accentHex: '#B45309',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/617t+nvQLcL._SL1500_.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.fdjN3GPH6DTTINRJNBoIGAHaHa?w=180',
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
    thumbnailUrl: 'https://www.bigbasket.com/media/uploads/p/m/40233801_2-minimalist-multi-vitamin-spf-50-sunscreen-for-complete-sun-protection.jpg',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.raDb9vf7lLdTFCTlJkuCZQHaHa?w=190',
  },
  {
    id: 'Furniture & Decor',
    shortTitle: 'Furniture & Decor',
    subtitle: 'Sofas, Desks & Mattresses',
    deliveryNote: 'Scheduled Delivery',
    variantLabel: 'Edition / Pack',
    specLabel: 'Wood / Build Material',
    specPlaceholder: 'Solid Sheesham, Memory Foam, Engineered Wood...',
    colorLabel: 'Wood / Finish',
    colorPlaceholder: 'Walnut, Natural Teak, Warm Grey...',
    subCategoryPlaceholder: 'Office Chair, Study Table, Sofa, Mattress...',
    variants: ['Standard', 'Free Size', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#92400E] to-[#D97706]',
    bubbleTint: 'rgba(146, 64, 14, 0.14)',
    accentHex: '#92400E',
    thumbnailUrl: 'https://rukminim2.flixcart.com/image/960/1280/xif0q/bed-mattress/k/n/q/normal-top-queen-8-58-75-shapesense-orthopedic-classic-memory-original-imahkgawhuafgkhz.jpeg?q=60',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.4zkdp0VHlncRzidCE1nDjQHaHa?w=180',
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
    variants: ['Standard', 'Free Size', 'S', 'M', 'L', 'XL', 'Pack of 2'],
    orbGradient: 'from-[#15803D] to-[#4ADE80]',
    bubbleTint: 'rgba(21, 128, 61, 0.15)',
    accentHex: '#15803D',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/71vN1wh17jL._SX679_.jpg',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.aISJojnmiYSL-l3XYQFJbwHaHa?w=180',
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
    subCategoryPlaceholder: 'Building Blocks, Stroller, Diapers, Bag...',
    variants: ['Standard', 'Free Size', 'S', 'M', 'L', 'XL', 'Pack of 2', 'Pack of 4'],
    orbGradient: 'from-[#0284C7] to-[#38BDF8]',
    bubbleTint: 'rgba(2, 132, 199, 0.15)',
    accentHex: '#0369A1',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/61kSguqoV6L._AC_.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.huhHQsTtujm4LvzPiiH99wHaHa?w=182',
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
    subCategoryPlaceholder: 'BP Monitor, Whey Protein, Vitamins, First Aid...',
    variants: ['Standard', 'Free Size', '250g', '500g', '1 kg', '500 ml', 'Pack of 2'],
    orbGradient: 'from-[#0F766E] to-[#2DD4BF]',
    bubbleTint: 'rgba(15, 118, 110, 0.15)',
    accentHex: '#0F766E',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/81eIfnfHiIL._SL1500_.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.UStzkX8HZxaZNzg_aML2vwHaHa?w=180',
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
    variants: ['Standard', 'Free Size', 'Pack of 2', 'Pack of 4', '500 ml', '1 L'],
    orbGradient: 'from-[#7C3AED] to-[#A78BFA]',
    bubbleTint: 'rgba(124, 58, 237, 0.15)',
    accentHex: '#6D28D9',
    thumbnailUrl: 'https://cdn.penguin.co.in/wp-content/uploads/2023/06/9781847941831-scaled.jpg',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.-3gSe0RsfEeNI_LLK1kOoAHaLN?w=132',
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

export interface VariantModeInference {
  singleVariant: boolean;
  defaultOption: GarmentSize;
  badgeText: string;
  helperText: string;
}

const FREE_SIZE_APPAREL_PATTERN =
  /\b(saree|sari|sarees|dupatta|shawl|stole|scarf|muffler|dhoti|lungi|gamcha|unstitched|handbag|tote|sling\s*bag|clutch|wallet|purse|backpack|bag|belt|tie|necktie|bow\s*tie|cap|hat|beanie|turban|sunglass|sunglasses|eyewear|goggles|spectacle|watch|watches|jewel|jewellery|jewelry|necklace|earring|earrings|bangle|bangles|bracelet|anklet|mangalsutra|pendant|brooch|nose\s*pin|hairband|scrunchie|hair\s*clip|handkerchief|umbrella|socks|stocking|potli|batua)\b/i;

const STORAGE_VARIANT_ELECTRONICS_PATTERN =
  /\b(ssd|hard\s*disk|hard\s*drive|hdd|pendrive|pen\s*drive|flash\s*drive|sd\s*card|memory\s*card|microsd)\b/i;

const MOBILE_ACCESSORY_PATTERN =
  /\b(case|cover|back\s*cover|tempered|screen\s*guard|protector|charger|cable|adapter|stand|holder|mount|stylus|pencil|ring\s*light|pop\s*socket|selfie|power\s*bank|powerbank|skin|pouch)\b/i;

const SIZED_SPORTS_PATTERN =
  /\b(jersey|t-?shirt|tee|tracksuit|track\s*pant|shorts|legging|activewear|sportswear|shoe|shoes|sneaker|boot|cleat|glove|gloves|helmet|guard|pad|vest|hoodie)\b/i;

const SIZED_BABY_PATTERN =
  /\b(diaper|diapers|pampers|pull-?up|romper|onesie|frock|dress|t-?shirt|shirt|pant|shorts|bootie|shoe|shoes|kurta|set|wear|clothing)\b/i;

const WEIGHTED_HEALTH_PATTERN =
  /\b(protein|whey|mass\s*gainer|creatine|powder|syrup|juice|oil|honey|chyawanprash|ashwagandha|capsule|tablet|gummies|supplement|shilajit|electrolyte|drink)\b/i;

const FREE_SIZE_HEALTH_PATTERN =
  /\b(belt|brace|support|band|knee\s*cap|wrist\s*wrap|posture|mask|eye\s*mask)\b/i;

const MULTI_PACK_GROCERY_PATTERN =
  /\b(rice|atta|flour|dal|lentil|oil|ghee|milk|sugar|salt|tea|coffee|spice|masala|almond|cashew|nut|dry\s*fruit|oats|honey|sauce|ketchup|detergent|shampoo|soap|wash|paneer|butter|curd|juice|water|biscuit|chip|snack|noodle|pasta)\b/i;

export function isSingleVariantOption(size: GarmentSize | string): boolean {
  return size === 'Free Size' || size === 'Standard';
}

export function isSingleVariantProduct(product: Pick<Product, 'sizes'>): boolean {
  return (
    Array.isArray(product.sizes) &&
    product.sizes.length === 1 &&
    isSingleVariantOption(product.sizes[0])
  );
}

/**
 * Infers whether a product naturally has no sizes/variants (defaulting to 'Free Size'
 * for free-size apparel/accessories like Sarees, or 'Standard' for single-model items
 * like Laptops, TVs, Appliances, Furniture, Books, Toys, etc.) across all 12 categories.
 */
export function inferDefaultVariantMode(
  category: ProductCategory | string,
  title = '',
  subCategory = ''
): VariantModeInference {
  const cat = normalizeCategory(category);
  const text = `${title} ${subCategory}`.trim();

  if (cat === 'Apparel & Fashion') {
    if (FREE_SIZE_APPAREL_PATTERN.test(text)) {
      return {
        singleVariant: true,
        defaultOption: 'Free Size',
        badgeText: 'Auto: Free Size',
        helperText:
          'Items like sarees, dupattas, shawls, bags, watches & jewellery default to Free Size — just enter total stock.',
      };
    }
    return {
      singleVariant: false,
      defaultOption: 'M',
      badgeText: 'Garment Sizes',
      helperText:
        'Select available apparel sizes (or switch to Single Variant / Free Size for sarees & accessories).',
    };
  }

  if (cat === 'Electronics & Audio') {
    if (STORAGE_VARIANT_ELECTRONICS_PATTERN.test(text)) {
      return {
        singleVariant: false,
        defaultOption: '256 GB',
        badgeText: 'Storage Variants',
        helperText: 'Select storage capacities you stock, or switch to Single Variant if selling one config.',
      };
    }
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Laptops, monitors, audio gear, cameras & accessories default to a single Standard unit — just enter stock quantity.',
    };
  }

  if (cat === 'Mobiles & Tablets') {
    if (MOBILE_ACCESSORY_PATTERN.test(text)) {
      return {
        singleVariant: true,
        defaultOption: 'Standard',
        badgeText: 'No Variants (Standard)',
        helperText:
          'Cases, chargers, cables & mobile accessories default to Standard — just enter available stock.',
      };
    }
    return {
      singleVariant: false,
      defaultOption: '128 GB',
      badgeText: 'Storage Options',
      helperText:
        'Pick available storage options (64 GB–512 GB), or switch to Single Variant if you stock one model only.',
    };
  }

  if (cat === 'TVs & Appliances') {
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'TVs, ACs, fridges & home appliances have no sizes — automatically saved as Standard with your stock count.',
    };
  }

  if (cat === 'Home & Kitchen') {
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Cookware, appliances & home items default to Standard — switch to Multiple Options only if selling pack sizes.',
    };
  }

  if (cat === 'Beauty & Personal Care') {
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'Single Unit (Standard)',
      helperText:
        'Skincare, makeup, perfumes & trimmers default to Standard — switch to Multiple Options if offering pack/volume sizes.',
    };
  }

  if (cat === 'Furniture & Decor') {
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Chairs, desks, sofas & decor default to Standard — just enter available units in stock.',
    };
  }

  if (cat === 'Sports & Mobility') {
    if (SIZED_SPORTS_PATTERN.test(text)) {
      return {
        singleVariant: false,
        defaultOption: 'M',
        badgeText: 'Wearable Sizes',
        helperText: 'Select available sizes for activewear/gloves/helmets, or use Single Variant.',
      };
    }
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Cycles, yoga mats, bats, dumbbells & equipment default to Standard — switch to Multiple Sizes only for wearables.',
    };
  }

  if (cat === 'Toys & Baby Care') {
    if (SIZED_BABY_PATTERN.test(text)) {
      return {
        singleVariant: false,
        defaultOption: 'M',
        badgeText: 'Size / Pack Options',
        helperText: 'Select diaper or baby clothing sizes, or switch to Single Variant for toys & gear.',
      };
    }
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Toys, puzzles, strollers & baby gear default to Standard — switch to Multiple Sizes only for diapers or clothing.',
    };
  }

  if (cat === 'Health & Wellness') {
    if (FREE_SIZE_HEALTH_PATTERN.test(text)) {
      return {
        singleVariant: true,
        defaultOption: 'Free Size',
        badgeText: 'Auto: Free Size',
        helperText: 'Support belts, braces & masks default to Free Size — just enter available stock.',
      };
    }
    if (WEIGHTED_HEALTH_PATTERN.test(text)) {
      return {
        singleVariant: false,
        defaultOption: '500g',
        badgeText: 'Pack / Weight Options',
        helperText: 'Select weight or pack sizes for supplements, or switch to Single Variant.',
      };
    }
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'No Variants (Standard)',
      helperText:
        'Health devices, thermometers, monitors & kits default to Standard — just enter available stock.',
    };
  }

  if (cat === 'Groceries & Essentials') {
    if (text.length === 0 || MULTI_PACK_GROCERY_PATTERN.test(text)) {
      return {
        singleVariant: false,
        defaultOption: '1 kg',
        badgeText: 'Pack / Weight',
        helperText:
          'Select available pack weights/volumes, or switch to Single Variant if selling one fixed pack.',
      };
    }
    return {
      singleVariant: true,
      defaultOption: 'Standard',
      badgeText: 'Single Pack (Standard)',
      helperText: 'Enter stock count for this single pack, or switch to Multiple Options for weights.',
    };
  }

  // Books, Stationery & Auto
  return {
    singleVariant: true,
    defaultOption: 'Standard',
    badgeText: 'No Variants (Standard)',
    helperText:
      'Books, stationery & car/bike accessories default to Standard — just enter available stock.',
  };
}

export const PLATFORM_FEE_RATE = appConfig.commerce.platformFeeRate;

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
  registeredCategories?: ProductCategory[];
  city: string;
  gstVerified: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

const LOCAL_SELLER_CATS_PREFIX = 'dzone_seller_reg_cats_v1_';

export function readLocalSellerCategories(sellerId: string): ProductCategory[] {
  if (!sellerId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SELLER_CATS_PREFIX}${sellerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c): c is ProductCategory =>
      (VALID_CATEGORIES as readonly string[]).includes(String(c))
    );
  } catch {
    return [];
  }
}

export function writeLocalSellerCategories(
  sellerId: string,
  categories: ProductCategory[]
): void {
  if (!sellerId || typeof window === 'undefined') return;
  try {
    const clean = Array.from(
      new Set(
        categories.filter((c): c is ProductCategory =>
          (VALID_CATEGORIES as readonly string[]).includes(c)
        )
      )
    );
    window.localStorage.setItem(`${LOCAL_SELLER_CATS_PREFIX}${sellerId}`, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function focusToDefaultCategories(focus: SellerCategoryFocus): ProductCategory[] {
  if ((VALID_CATEGORIES as readonly string[]).includes(focus)) {
    return [focus as ProductCategory];
  }
  if (
    focus === 'Ethnic Couture' ||
    focus === 'Western & Contemporary' ||
    focus === 'Menswear Tailoring' ||
    focus === 'Streetwear & Denim' ||
    focus === 'All Apparel'
  ) {
    return ['Apparel & Fashion'];
  }
  return [];
}

export function getSellerRegisteredCategories(
  store: SellerStore | null | undefined,
  sellerProducts: Array<{ category?: string }> = []
): ProductCategory[] {
  const ordered: ProductCategory[] = [];
  const add = (cat: string | undefined | null) => {
    if (!cat) return;
    const norm = (VALID_CATEGORIES as readonly string[]).includes(cat)
      ? (cat as ProductCategory)
      : normalizeCategory(cat);
    if (!ordered.includes(norm)) ordered.push(norm);
  };

  if (store?.registeredCategories && Array.isArray(store.registeredCategories)) {
    for (const c of store.registeredCategories) {
      if ((VALID_CATEGORIES as readonly string[]).includes(c)) add(c);
    }
  }
  if (store?.sellerId) {
    for (const c of readLocalSellerCategories(store.sellerId)) {
      add(c);
    }
  }
  if (store?.categoryFocus) {
    for (const c of focusToDefaultCategories(store.categoryFocus)) {
      add(c);
    }
  }
  for (const p of sellerProducts) {
    if (p?.category) add(p.category);
  }
  if (ordered.length === 0 && store) {
    ordered.push('Apparel & Fashion');
  }
  return ordered;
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
  | 'Smart Locks & CCTV Install'
  | 'Mobile & Phone Technician'
  | 'Laptop & Computer Technician'
  | 'Delivery Boy & Local Courier'
  | 'Kooli, Coolie & Daily Helper'
  | 'Bike & Two-Wheeler Mechanic'
  | 'Car Mechanic & Breakdown Help'
  | 'Driver on Demand & Auto/Cab'
  | 'Packers, Movers & Tempo Shifting'
  | 'Home Maid, Cook & Babysitter'
  | 'Laundry, Ironing & Dry Cleaning'
  | 'Tailor & Alteration Specialist'
  | 'Inverter, UPS & Solar Technician'
  | 'Welder, Mason & Civil Works'
  | 'Gardener, Catering & Event Helper';

export const VALID_SERVICE_CATEGORIES: readonly ServiceCategory[] = [
  "Women's Salon & Spa",
  "Men's Salon & Grooming",
  'AC & Appliance Repair',
  'Cleaning & Pest Control',
  'Electrician, Plumber & Carpenter',
  'Home Painting & Waterproofing',
  'RO & Water Purifier Care',
  'Smart Locks & CCTV Install',
  'Mobile & Phone Technician',
  'Laptop & Computer Technician',
  'Delivery Boy & Local Courier',
  'Kooli, Coolie & Daily Helper',
  'Bike & Two-Wheeler Mechanic',
  'Car Mechanic & Breakdown Help',
  'Driver on Demand & Auto/Cab',
  'Packers, Movers & Tempo Shifting',
  'Home Maid, Cook & Babysitter',
  'Laundry, Ironing & Dry Cleaning',
  'Tailor & Alteration Specialist',
  'Inverter, UPS & Solar Technician',
  'Welder, Mason & Civil Works',
  'Gardener, Catering & Event Helper',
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
  thumbnailUrl: string;
  thumbnailFallbackUrl: string;
}

export const SERVICE_CATEGORY_TILES: readonly ServiceCategoryTileMeta[] = [
  {
    id: 'Mobile & Phone Technician',
    shortTitle: 'Mobile Tech',
    subtitle: 'Screen, Battery, Charging Port & Software',
    warrantyNote: 'Doorstep & Shop Repair',
    orbGradient: 'linear-gradient(135deg, #2563EB 0%, #60A5FA 100%)',
    bubbleTint: 'rgba(37, 99, 235, 0.14)',
    accentHex: '#1D4ED8',
    thumbnailUrl: 'https://5.imimg.com/data5/SELLER/Default/2025/9/548748155/XK/SB/FN/4397422/1-1000x1000.png',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.qusLJLQFYqgOy4JLuoS9awHaHa?w=190',
  },
  {
    id: 'Laptop & Computer Technician',
    shortTitle: 'Laptop & PC Tech',
    subtitle: 'Laptop Repair, OS Setup, SSD/RAM & Wi-Fi',
    warrantyNote: 'Certified IT Techs',
    orbGradient: 'linear-gradient(135deg, #0F172A 0%, #334155 100%)',
    bubbleTint: 'rgba(15, 23, 42, 0.14)',
    accentHex: '#0F172A',
    thumbnailUrl: 'https://5.imimg.com/data5/SELLER/Default/2023/5/306658654/CQ/LB/QL/17712493/laptop-repairing-training-course-500x500.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.Bp6G-i49yBfZpdqhUAocfQHaE7?w=263',
  },
  {
    id: 'Delivery Boy & Local Courier',
    shortTitle: 'Delivery Boys',
    subtitle: 'Parcels, Kirana, Food & Medicine Pickup/Drop',
    warrantyNote: 'KYC Verified Riders',
    orbGradient: 'linear-gradient(135deg, #EA580C 0%, #FB923C 100%)',
    bubbleTint: 'rgba(234, 88, 12, 0.14)',
    accentHex: '#C2410C',
    thumbnailUrl: 'https://img.freepik.com/premium-photo/young-indian-delivery-boy-with-parcel-road_1128603-17906.jpg?w=996',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.XSK9biVJaJQYW1NWpmeYqAHaEJ?w=317',
  },
  {
    id: 'Kooli, Coolie & Daily Helper',
    shortTitle: 'Kooli / Coolie',
    subtitle: 'Loading, Unloading, Shifting & Daily Labor',
    warrantyNote: 'Instant Local Helpers',
    orbGradient: 'linear-gradient(135deg, #B45309 0%, #F59E0B 100%)',
    bubbleTint: 'rgba(180, 83, 9, 0.15)',
    accentHex: '#92400E',
    thumbnailUrl: 'https://5.imimg.com/data5/SELLER/Default/2023/4/301163948/HH/PE/KN/10847016/loading-unloading-service-1000x1000.jpg',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.IKefKXqx8e4PLfZFbyCuDAHaHa?w=178',
  },
  {
    id: 'Bike & Two-Wheeler Mechanic',
    shortTitle: 'Bike Mechanic',
    subtitle: 'Puncture, Roadside Breakdown & Servicing',
    warrantyNote: 'Rapid Roadside Help',
    orbGradient: 'linear-gradient(135deg, #DC2626 0%, #F87171 100%)',
    bubbleTint: 'rgba(220, 38, 38, 0.14)',
    accentHex: '#B91C1C',
    thumbnailUrl: 'https://jujobikes.com/assets/hero-workshop-BOHaU154.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.qRczGbE6dIKJZFWldxW8YgHaEK?w=298',
  },
  {
    id: 'Car Mechanic & Breakdown Help',
    shortTitle: 'Car Mechanic',
    subtitle: 'Battery Jumpstart, Repair, AC & Towing',
    warrantyNote: 'Trusted Auto Pros',
    orbGradient: 'linear-gradient(135deg, #374151 0%, #6B7280 100%)',
    bubbleTint: 'rgba(55, 65, 81, 0.14)',
    accentHex: '#374151',
    thumbnailUrl: 'https://img.freepik.com/premium-photo/young-man-is-master-car-mechanic-india-repairing-car-small-business-india-private-car-workshop-car-mechanic-examines-details-vehicle-hood-car_585982-4205.jpg',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.KGoCEoy3uCLgRlnTmXOH6AHaE7?w=284',
  },
  {
    id: 'Electrician, Plumber & Carpenter',
    shortTitle: 'Electrician & Plumber',
    subtitle: 'Switchboards, Leaks, Fans & Furniture',
    warrantyNote: 'Rapid Dispatch',
    orbGradient: 'linear-gradient(135deg, #D97706 0%, #FBBF24 100%)',
    bubbleTint: 'rgba(217, 119, 6, 0.15)',
    accentHex: '#B45309',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/51Cw8G0SRtL.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.ttAf5o1WLTmGGybisIfsrAHaHZ?w=176',
  },
  {
    id: 'AC & Appliance Repair',
    shortTitle: 'AC & Appliances',
    subtitle: 'Foam-Jet Service, Gas, Fridge & Washer',
    warrantyNote: 'Verified Technicians',
    orbGradient: 'linear-gradient(135deg, #0284C7 0%, #38BDF8 100%)',
    bubbleTint: 'rgba(2, 132, 199, 0.15)',
    accentHex: '#0369A1',
    thumbnailUrl: 'https://5.imimg.com/data5/SELLER/Default/2024/5/422971236/IH/ZV/DM/66697248/air-conditioning-system-repair-1000x1000.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.na_DmunrTGzvRk1rr9G8SgHaHa?w=162',
  },
  {
    id: "Women's Salon & Spa",
    shortTitle: "Women's Salon",
    subtitle: 'Facials, Waxing, Bridal & Spa at Home',
    warrantyNote: 'Single-Use Hygiene Kits',
    orbGradient: 'linear-gradient(135deg, #BE185D 0%, #F472B6 100%)',
    bubbleTint: 'rgba(190, 24, 93, 0.14)',
    accentHex: '#BE185D',
    thumbnailUrl: 'https://img.freepik.com/premium-photo/relaxing-facial-treatment-indian-woman-highend-beauty-parlor-spa-salon_1257902-2725.jpg?w=2000',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.aotoKM8Gku3GfrxTSe1I8AHaEO?w=263',
  },
  {
    id: "Men's Salon & Grooming",
    shortTitle: "Men's Grooming",
    subtitle: 'Haircut, Beard Styling & Massage',
    warrantyNote: 'Sanitized Pro Tools',
    orbGradient: 'linear-gradient(135deg, #1E293B 0%, #475569 100%)',
    bubbleTint: 'rgba(30, 41, 59, 0.14)',
    accentHex: '#334155',
    thumbnailUrl: 'https://im.whatshot.in/img/2021/Jul/istock-872361244-cropped-1624514729-1626177802.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.L5FFEt36ABgv9PLOHni_sAHaEo?w=312',
  },
  {
    id: 'Cleaning & Pest Control',
    shortTitle: 'Deep Cleaning',
    subtitle: 'Bathroom, Kitchen, Sofa & Pest Control',
    warrantyNote: 'Eco-Safe Chemicals',
    orbGradient: 'linear-gradient(135deg, #059669 0%, #34D399 100%)',
    bubbleTint: 'rgba(5, 150, 105, 0.15)',
    accentHex: '#047857',
    thumbnailUrl: 'https://aksfacilities.in/wp-content/uploads/2021/08/deep-house-clean-1024x1024.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.9rFhAIYFGKgJRyw5OOgesQHaHa?w=146',
  },
  {
    id: 'Home Painting & Waterproofing',
    shortTitle: 'Home Painting',
    subtitle: 'Rooms, Textured Walls & Seepage Care',
    warrantyNote: 'Certified Painters',
    orbGradient: 'linear-gradient(135deg, #9E1B32 0%, #E11D48 100%)',
    bubbleTint: 'rgba(158, 27, 50, 0.14)',
    accentHex: '#9E1B32',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/71iFm13tQxL._AC_SL1500_.jpg',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.HHrGOujXVNUVKLJmx8TOmQHaHy?w=173',
  },
  {
    id: 'RO & Water Purifier Care',
    shortTitle: 'RO & Purifier',
    subtitle: 'Filter Replacement, Membrane & TDS Check',
    warrantyNote: 'Genuine Spare Parts',
    orbGradient: 'linear-gradient(135deg, #0F766E 0%, #2DD4BF 100%)',
    bubbleTint: 'rgba(15, 118, 110, 0.15)',
    accentHex: '#0F766E',
    thumbnailUrl: 'https://5.imimg.com/data5/SELLER/Default/2022/9/DK/AS/WE/43613209/domestic-water-purifier-installation-services-1000x1000.png',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.dCoj7OGdc89g0HWptyFLFgHaE7?w=243',
  },
  {
    id: 'Smart Locks & CCTV Install',
    shortTitle: 'CCTV & Smart Locks',
    subtitle: 'Digital Door Locks & Wi-Fi CCTV Setup',
    warrantyNote: 'Verified Security Pros',
    orbGradient: 'linear-gradient(135deg, #4F46E5 0%, #818CF8 100%)',
    bubbleTint: 'rgba(79, 70, 229, 0.15)',
    accentHex: '#4338CA',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/51kbMwlBIKL._SL1200_.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.8LcWfCuZrnig400wyhASMwHaE8?w=295',
  },
  {
    id: 'Driver on Demand & Auto/Cab',
    shortTitle: 'Drivers & Rides',
    subtitle: 'Hourly Car Driver, Outstation & Local Drop',
    warrantyNote: 'DL Verified Drivers',
    orbGradient: 'linear-gradient(135deg, #0369A1 0%, #0EA5E9 100%)',
    bubbleTint: 'rgba(3, 105, 161, 0.14)',
    accentHex: '#0369A1',
    thumbnailUrl: 'https://wallpapercrafter.com/desktop4/1265891-car-automobile-vehicle-transportation-wheel-steering.jpg',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.TATsvlCn7QxKu-4PuFjsPgHaE8?w=279',
  },
  {
    id: 'Packers, Movers & Tempo Shifting',
    shortTitle: 'Packers & Tempo',
    subtitle: 'Home Shifting, Mini-Truck & Luggage Move',
    warrantyNote: 'Safe Shifting Crew',
    orbGradient: 'linear-gradient(135deg, #7C2D12 0%, #EA580C 100%)',
    bubbleTint: 'rgba(124, 45, 18, 0.14)',
    accentHex: '#9A3412',
    thumbnailUrl: 'https://saahilpackersandmovers.com/images/2.png',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.pkp7h-gWEX1WZMNhWVssUAHaEI?w=325',
  },
  {
    id: 'Home Maid, Cook & Babysitter',
    shortTitle: 'Maid & Cook',
    subtitle: 'Daily Housekeeping, Home Chef & Caretaker',
    warrantyNote: 'Background Checked',
    orbGradient: 'linear-gradient(135deg, #9333EA 0%, #C084FC 100%)',
    bubbleTint: 'rgba(147, 51, 234, 0.14)',
    accentHex: '#7E22CE',
    thumbnailUrl: 'https://img.freepik.com/premium-photo/traditional-indian-kitchen-bustling-with-activity-as-chefs-prepare-feast-aromatic-dishes-showcasing-vibrant-culture-culinary-heritage-india_1229213-2791.jpg?w=996',
    thumbnailFallbackUrl: 'https://tse4.mm.bing.net/th/id/OIP.qWtyBdpTMOWBBVTeWKsWewHaEJ?w=289',
  },
  {
    id: 'Laundry, Ironing & Dry Cleaning',
    shortTitle: 'Laundry & Ironing',
    subtitle: 'Wash & Fold, Steam Press & Dry Cleaning',
    warrantyNote: 'Doorstep Pickup/Drop',
    orbGradient: 'linear-gradient(135deg, #0891B2 0%, #22D3EE 100%)',
    bubbleTint: 'rgba(8, 145, 178, 0.14)',
    accentHex: '#0E7490',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/61tDmTsTljL._AC_SX679_.jpg',
    thumbnailFallbackUrl: 'https://tse1.mm.bing.net/th/id/OIP.JfJDcYcbp7MflMNY2zyswQHaFb?w=213',
  },
  {
    id: 'Tailor & Alteration Specialist',
    shortTitle: 'Tailor & Stitching',
    subtitle: 'Blouse, Suit Fitting & Urgent Alterations',
    warrantyNote: 'Home Measurement',
    orbGradient: 'linear-gradient(135deg, #DB2777 0%, #F472B6 100%)',
    bubbleTint: 'rgba(219, 39, 119, 0.14)',
    accentHex: '#BE185D',
    thumbnailUrl: 'https://imgstaticcontent.lbb.in/lbbnew/wp-content/uploads/2018/05/13214602/JeebiTailors.jpg',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.cpFxnMNUjmmoFPfL1EBvUQHaE8?w=236',
  },
  {
    id: 'Inverter, UPS & Solar Technician',
    shortTitle: 'Inverter & Solar',
    subtitle: 'Inverter Battery, UPS Wiring & Solar Care',
    warrantyNote: 'Power Backup Pros',
    orbGradient: 'linear-gradient(135deg, #CA8A04 0%, #FACC15 100%)',
    bubbleTint: 'rgba(202, 138, 4, 0.15)',
    accentHex: '#A16207',
    thumbnailUrl: 'https://m.media-amazon.com/images/I/61JdoK3owYL._SL1500_.jpg',
    thumbnailFallbackUrl: 'https://tse3.mm.bing.net/th/id/OIP.gV0hSceodDcz6JyUPBPXSwHaE8?w=265',
  },
  {
    id: 'Welder, Mason & Civil Works',
    shortTitle: 'Welder & Mason',
    subtitle: 'Gate Welding, Tiles, Plaster & Civil Work',
    warrantyNote: 'Skilled Trade Crew',
    orbGradient: 'linear-gradient(135deg, #57534E 0%, #A8A29E 100%)',
    bubbleTint: 'rgba(87, 83, 78, 0.15)',
    accentHex: '#44403C',
    thumbnailUrl: 'https://static.vecteezy.com/system/resources/thumbnails/010/380/206/small_2x/sparks-flame-and-arc-of-electric-welding-when-welding-a-metal-fence-photo.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.YFu9DKYvdwvP7WA3kqhqKgHaE8?w=234',
  },
  {
    id: 'Gardener, Catering & Event Helper',
    shortTitle: 'Garden & Events',
    subtitle: 'Lawn Care, Event Setup, Catering & Helper',
    warrantyNote: 'Flexible Local Teams',
    orbGradient: 'linear-gradient(135deg, #15803D 0%, #4ADE80 100%)',
    bubbleTint: 'rgba(21, 128, 61, 0.14)',
    accentHex: '#15803D',
    thumbnailUrl: 'https://img.freepik.com/premium-photo/gardener-trimming-garden-plants-using-scissors_1426-4770.jpg',
    thumbnailFallbackUrl: 'https://tse2.mm.bing.net/th/id/OIP.wH5U7vpebr5-C1JUJbLqxQHaE7?w=252',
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

// ==================== CUSTOMER SUPPORT & SLA TRACKING ====================

export type SupportTicketCategory =
  | 'Medicine Prescription Order'
  | 'Kirana Item List Order'
  | 'Order Issue'
  | 'Refund / Return'
  | 'Payment / Billing'
  | 'Delivery Delay'
  | 'Damaged / Wrong Item'
  | 'Home Service Issue'
  | 'Seller / Listing Help'
  | 'Account & Access'
  | 'General Inquiry';

export const VALID_SUPPORT_CATEGORIES: readonly SupportTicketCategory[] = [
  'Medicine Prescription Order',
  'Kirana Item List Order',
  'Order Issue',
  'Refund / Return',
  'Payment / Billing',
  'Delivery Delay',
  'Damaged / Wrong Item',
  'Home Service Issue',
  'Seller / Listing Help',
  'Account & Access',
  'General Inquiry',
];

export type SupportOrderDesk = 'general' | 'medicines' | 'kirana';

export interface SupportAttachment {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface SupportDeliveryDetails {
  phone: string;
  addressLine: string;
  city: string;
  postalCode: string;
  preferredPayment: PaymentMethod;
}

export type SupportCallConfirmationStatus =
  | 'not_required'
  | 'pending_call'
  | 'called_no_answer'
  | 'confirmed'
  | 'cancelled_by_customer';

export interface SupportCallConfirmation {
  status: SupportCallConfirmationStatus;
  attemptCount: number;
  lastCallAt: string | null;
  confirmedAt: string | null;
  confirmedByName: string;
  callNotes: string;
}

export interface AssistedOrderItem {
  itemId: string;
  productId?: string;
  title: string;
  brandOrPack: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export type AssistedOrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export const VALID_ASSISTED_ORDER_STATUSES: readonly AssistedOrderStatus[] = [
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export interface AssistedOrderRecord {
  orderId: string;
  orderNumber: string;
  ticketId: string;
  ticketNumber: string;
  desk: 'medicines' | 'kirana';
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  paymentMethod: PaymentMethod;
  items: AssistedOrderItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  status: AssistedOrderStatus;
  trackingCode: string;
  fulfillmentNotes: string;
  placedByEmail: string;
  placedByName: string;
  createdAt: string;
  updatedAt: string;
}

// ==================== GEO-PROXIMITY EXPANDING-RADIUS VENDOR DISPATCH ====================

export const GEO_DISPATCH_RINGS_KM = [5, 15, 40, 100, 5000] as const;

export type GeoVendorType = 'seller' | 'service_provider';
export type GeoBroadcastType = 'order' | 'service';
export type GeoBroadcastStatus =
  | 'searching'
  | 'accepted'
  | 'escalated_to_app_team'
  | 'exhausted'
  | 'cancelled';
export type AppTeamFulfillmentStatus =
  | 'none'
  | 'queued'
  | 'claimed'
  | 'out_for_delivery'
  | 'delivered';
export type GeoPingStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface VendorLocationProfile {
  vendorId: string;
  vendorType: GeoVendorType;
  businessName: string;
  ownerName: string;
  categories: string[];
  city: string;
  areaName: string;
  postalCode: string;
  lat: number;
  lng: number;
  hasCoords: boolean;
  coordsSource: 'gps' | 'google_maps' | 'city_lookup' | 'pin_lookup' | 'default';
  baseRadiusKm: number;
  isOnline: boolean;
  updatedAt: string;
}

export interface VendorBroadcastPing {
  vendorId: string;
  vendorName: string;
  vendorCity: string;
  vendorPostalCode: string;
  distanceKm: number;
  ringIndex: number;
  radiusKm: number;
  notifiedAt: string;
  respondedAt: string | null;
  status: GeoPingStatus;
  declineReason?: string;
}

export interface BroadcastEscalationEntry {
  ringIndex: number;
  radiusKm: number;
  radiusLabel: string;
  notifiedCount: number;
  reason: string;
  at: string;
}

export interface GeoVendorBroadcast {
  broadcastId: string;
  broadcastType: GeoBroadcastType;
  referenceId: string;
  referenceNumber: string;
  category: string;
  title: string;
  itemSummary: string;
  amount: number;
  paymentMethod: string;
  preferredVendorId: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  buyerAddress: string;
  buyerCity: string;
  buyerPostalCode: string;
  buyerLat: number;
  buyerLng: number;
  buyerHasGps: boolean;
  ringsKm: number[];
  ringTimeoutSeconds: number;
  currentRingIndex: number;
  currentRadiusKm: number;
  nextEscalateAt: string | null;
  appTeamEscalateAt?: string | null;
  escalatedToAppTeamAt?: string | null;
  appTeamStatus?: AppTeamFulfillmentStatus;
  appTeamAssigneeEmail?: string;
  appTeamAssigneeName?: string;
  appTeamNote?: string;
  supportTicketId?: string;
  supportTicketNumber?: string;
  deliveryDispatchId?: string;
  status: GeoBroadcastStatus;
  acceptedByVendorId: string;
  acceptedByName: string;
  acceptedDistanceKm: number | null;
  acceptedRingIndex: number | null;
  pings: VendorBroadcastPing[];
  escalationLog: BroadcastEscalationEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface NearbyRingBucket {
  ringIndex: number;
  radiusKm: number;
  label: string;
  vendorCount: number;
}

export interface NearbyVendorPreview {
  resolvedLat: number;
  resolvedLng: number;
  coordsSource: string;
  totalOnlineVendors: number;
  nearestDistanceKm: number | null;
  rings: NearbyRingBucket[];
}

// ==================== SELLER & SERVICE SUPPLIER GOVERNMENT PROOF (KYC) ====================

export type KycVendorRole = 'seller' | 'service_supplier';

export type KycProofType =
  | 'Aadhaar Card'
  | 'PAN Card'
  | 'Driving Licence'
  | 'Passport'
  | 'Voter ID'
  | 'GST / Udyam Registration';

export const VALID_KYC_PROOF_TYPES: readonly KycProofType[] = [
  'Aadhaar Card',
  'PAN Card',
  'Driving Licence',
  'Passport',
  'Voter ID',
  'GST / Udyam Registration',
];

export type KycVerificationStatus = 'pending_review' | 'verified' | 'rejected';

export interface VendorKycRecord {
  kycId: string;
  userId: string;
  userEmail: string;
  vendorRole: KycVendorRole;
  businessName: string;
  legalName: string;
  proofType: KycProofType;
  proofNumber?: string;
  proofNumberMasked: string;
  secondaryProofType?: KycProofType | '';
  secondaryProofNumber?: string;
  secondaryProofNumberMasked?: string;
  documentId: string;
  documentFileName: string;
  documentMimeType: string;
  documentSizeBytes: number;
  status: KycVerificationStatus;
  reviewNote: string;
  reviewedByEmail: string;
  reviewedAt: string | null;
  submittedAt: string;
  updatedAt: string;
}

export type SupportTicketPriority = 'urgent' | 'high' | 'medium' | 'low';

export const VALID_SUPPORT_PRIORITIES: readonly SupportTicketPriority[] = [
  'urgent',
  'high',
  'medium',
  'low',
];

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'waiting_customer'
  | 'escalated'
  | 'resolved'
  | 'closed';

export const VALID_SUPPORT_STATUSES: readonly SupportTicketStatus[] = [
  'open',
  'in_progress',
  'waiting_customer',
  'escalated',
  'resolved',
  'closed',
];

export interface SupportSlaPolicy {
  priority: SupportTicketPriority;
  label: string;
  firstResponseMins: number;
  resolutionMins: number;
}

export const SUPPORT_SLA_POLICIES: Record<SupportTicketPriority, SupportSlaPolicy> = {
  urgent: {
    priority: 'urgent',
    label: 'Urgent',
    firstResponseMins: 15,
    resolutionMins: 120,
  },
  high: {
    priority: 'high',
    label: 'High',
    firstResponseMins: 60,
    resolutionMins: 360,
  },
  medium: {
    priority: 'medium',
    label: 'Medium',
    firstResponseMins: 240,
    resolutionMins: 1440,
  },
  low: {
    priority: 'low',
    label: 'Low',
    firstResponseMins: 480,
    resolutionMins: 2880,
  },
};

export type SupportSlaState = 'on_track' | 'at_risk' | 'breached' | 'met';
export type SupportViolationType = 'none' | 'first_response' | 'resolution' | 'both';

export interface SupportTicketMessage {
  messageId: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderRole: 'customer' | 'employee' | 'admin';
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface SupportAuditEntry {
  at: string;
  actorName: string;
  actorRole: 'customer' | 'employee' | 'admin' | 'system';
  action: string;
  note: string;
}

export interface SupportTicket {
  ticketId: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  description: string;
  referenceType: 'none' | 'order' | 'service_booking';
  referenceId: string;
  referenceLabel: string;
  createdByRole: 'customer' | 'employee' | 'admin';
  assignedToEmail: string;
  assignedToName: string;
  firstResponseDueAt: string;
  firstRespondedAt: string | null;
  resolutionDueAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  slaBreachReason: string;
  escalationReason: string;
  resolutionSummary: string;
  reopenCount: number;
  customerRating: number | null;
  customerFeedback: string;
  orderDesk?: SupportOrderDesk;
  routedDeskLabel?: string;
  attachments?: SupportAttachment[];
  deliveryDetails?: SupportDeliveryDetails;
  callConfirmation?: SupportCallConfirmation;
  assistedOrder?: AssistedOrderRecord | null;
  messages: SupportTicketMessage[];
  auditLog: SupportAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedTicketSla {
  state: SupportSlaState;
  violationType: SupportViolationType;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  anyBreached: boolean;
  firstResponseRemainingMs: number;
  resolutionRemainingMs: number;
  overdueMs: number;
  activeTargetLabel: 'First Response' | 'Resolution';
  activeRemainingMs: number;
}

export interface SupportSlaSummary {
  totalTickets: number;
  openCount: number;
  inProgressCount: number;
  waitingCustomerCount: number;
  escalatedCount: number;
  resolvedCount: number;
  closedCount: number;
  activeBreachedCount: number;
  totalViolationsCount: number;
  firstResponseViolations: number;
  resolutionViolations: number;
  atRiskCount: number;
  slaComplianceRate: number;
  avgResolutionMinutes: number;
}

export function evaluateTicketSla(
  ticket: Pick<
    SupportTicket,
    'priority' | 'status' | 'createdAt' | 'firstResponseDueAt' | 'firstRespondedAt' | 'resolutionDueAt' | 'resolvedAt'
  >,
  nowMs: number = Date.now()
): EvaluatedTicketSla {
  const policy = SUPPORT_SLA_POLICIES[ticket.priority] || SUPPORT_SLA_POLICIES.medium;
  const firstDueMs = Date.parse(ticket.firstResponseDueAt) || nowMs;
  const resDueMs = Date.parse(ticket.resolutionDueAt) || nowMs;
  const firstCheckMs = ticket.firstRespondedAt ? Date.parse(ticket.firstRespondedAt) : nowMs;
  const resCheckMs = ticket.resolvedAt ? Date.parse(ticket.resolvedAt) : nowMs;

  const firstResponseRemainingMs = firstDueMs - firstCheckMs;
  const resolutionRemainingMs = resDueMs - resCheckMs;

  const firstResponseBreached = firstResponseRemainingMs < 0;
  const resolutionBreached = resolutionRemainingMs < 0;
  const anyBreached = firstResponseBreached || resolutionBreached;

  const violationType: SupportViolationType =
    firstResponseBreached && resolutionBreached
      ? 'both'
      : firstResponseBreached
        ? 'first_response'
        : resolutionBreached
          ? 'resolution'
          : 'none';

  const overdueMs = Math.max(
    0,
    firstResponseBreached ? Math.abs(firstResponseRemainingMs) : 0,
    resolutionBreached ? Math.abs(resolutionRemainingMs) : 0
  );

  const isTerminal = ticket.status === 'resolved' || ticket.status === 'closed';
  const activeTargetLabel: 'First Response' | 'Resolution' =
    !ticket.firstRespondedAt && !isTerminal ? 'First Response' : 'Resolution';
  const activeRemainingMs =
    activeTargetLabel === 'First Response' ? firstResponseRemainingMs : resolutionRemainingMs;
  const activeWindowMs =
    (activeTargetLabel === 'First Response' ? policy.firstResponseMins : policy.resolutionMins) *
    60_000;

  let state: SupportSlaState;
  if (isTerminal) {
    state = anyBreached ? 'breached' : 'met';
  } else if (anyBreached) {
    state = 'breached';
  } else if (activeRemainingMs <= activeWindowMs * 0.25) {
    state = 'at_risk';
  } else {
    state = 'on_track';
  }

  return {
    state,
    violationType,
    firstResponseBreached,
    resolutionBreached,
    anyBreached,
    firstResponseRemainingMs,
    resolutionRemainingMs,
    overdueMs,
    activeTargetLabel,
    activeRemainingMs,
  };
}

export function formatSlaDuration(ms: number): string {
  const abs = Math.abs(ms);
  const totalMins = Math.max(1, Math.round(abs / 60_000));
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

export type AppView =
  | 'shop'
  | 'services'
  | 'service_supplier'
  | 'orders'
  | 'support'
  | 'seller'
  | 'employee'
  | 'admin';

// ==================== DELIVERY BOY, CANCELLATIONS, REVIEWS & RETURNS ====================

export type DeliveryDispatchStage =
  | 'ready_for_pickup'
  | 'picked'
  | 'taken'
  | 'delivered';

export type DeliveryDispatchSource = 'marketplace' | 'assisted' | 'replacement' | 'return_pickup';

export interface DeliveryDispatchRecord {
  dispatchId: string;
  sourceType: DeliveryDispatchSource;
  orderId: string;
  orderNumber: string;
  returnRequestId?: string;
  sellerId: string;
  storeName: string;
  pickupCity: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  productId: string;
  productTitle: string;
  productImage: string;
  itemSummary: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  stage: DeliveryDispatchStage;
  trackingCode: string;
  deliveryBoyEmail: string;
  deliveryBoyName: string;
  packedAt: string;
  pickedAt: string | null;
  takenAt: string | null;
  deliveredAt: string | null;
  deliveryNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderCancellationRecord {
  cancellationId: string;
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
  cancelledAt: string;
}

export interface ReviewCommentEntry {
  commentId: string;
  authorRole: 'auto_system' | 'seller' | 'buyer' | 'support';
  authorName: string;
  body: string;
  isAutoReply: boolean;
  cancellationReasonUsed?: string;
  createdAt: string;
}

export interface CustomerReview {
  reviewId: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  sellerId: string;
  storeName: string;
  buyerId: string;
  buyerName: string;
  rating: number;
  title: string;
  comment: string;
  orderOutcome: 'delivered' | 'cancelled';
  cancellationReason?: string;
  cancelledBy?: 'buyer' | 'seller';
  comments: ReviewCommentEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SellerScoreSummary {
  sellerId: string;
  storeName: string;
  averageRating: number;
  totalReviews: number;
  positiveReviews: number;
  positiveRate: number;
  sellerScore: number;
  tier: 'Top Rated' | 'Trusted Seller' | 'Growing Seller' | 'Needs Attention' | 'New Seller';
  ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number>;
  sellerCancelledCount: number;
}

export type ReturnRequestType = 'refund' | 'replacement';

export type ReturnRequestStatus =
  | 'requested'
  | 'approved'
  | 'pickup_scheduled'
  | 'picked_up'
  | 'replacement_packed'
  | 'replacement_out_for_delivery'
  | 'completed'
  | 'rejected';

export interface ReturnReplacementRequest {
  requestId: string;
  requestNumber: string;
  type: ReturnRequestType;
  orderSource: 'marketplace' | 'assisted';
  orderId: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  productImage: string;
  size: string;
  replacementSize: string;
  quantity: number;
  refundAmount: number;
  refundMethod: string;
  sellerId: string;
  storeName: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  reasonCategory: string;
  reasonDetail: string;
  status: ReturnRequestStatus;
  resolutionNote: string;
  dispatchId: string;
  refundStatus?: 'pending' | 'processed';
  refundReference?: string;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}


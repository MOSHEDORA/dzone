import type { SuggestionOption } from '../components/AutocompleteInput';
import type { OnlineCatalogItem } from './onlineCatalogClient';
import {
  CATEGORY_TILES,
  normalizeCategory,
  SERVICE_CATEGORY_TILES,
  VALID_CATEGORIES,
  VALID_SERVICE_CATEGORIES,
  type Product,
  type ProductCategory,
  type ServiceCategory,
  type ServiceOffering,
  type ServiceProviderProfile,
} from '../types';

export const STANDARD_RETAIL_COLORS: readonly string[] = [
  'Black',
  'White',
  'Midnight Black',
  'Titanium Black',
  'Natural Titanium',
  'Desert Titanium',
  'Starlight White',
  'Silver',
  'Space Grey',
  'Graphite',
  'Gold',
  'Rose Gold',
  'Navy Blue',
  'Royal Blue',
  'Sky Blue',
  'Ocean Blue',
  'Emerald Green',
  'Olive Green',
  'Mint Green',
  'Sage Green',
  'Crimson Red',
  'Maroon',
  'Burgundy',
  'Wine',
  'Pink',
  'Blush Pink',
  'Lavender',
  'Purple',
  'Mustard Yellow',
  'Saffron',
  'Orange',
  'Peach',
  'Beige',
  'Cream',
  'Ivory',
  'Brown',
  'Tan',
  'Charcoal',
  'Teal',
  'Turquoise',
  'Multicolor',
  'Assorted',
  'Natural',
  'Transparent',
  'Stainless Steel',
];

export const CURATED_SUBCATEGORIES_BY_CATEGORY: Record<ProductCategory, readonly string[]> = {
  'Mobiles & Tablets': [
    '5G Smartphone',
    'Flagship Smartphone',
    'Budget Smartphone',
    'Gaming Smartphone',
    'Foldable Smartphone',
    'Feature Phone',
    'Android Tablet',
    'iPad & Tablet',
    'Power Bank',
    'Mobile Charger & Cable',
    'Phone Case & Cover',
    'Screen Guard',
  ],
  'Electronics & Audio': [
    'Laptop',
    'Gaming Laptop',
    'Ultrabook',
    'TWS Earbuds',
    'Noise Cancelling Headphones',
    'Neckband Earphones',
    'Bluetooth Speaker',
    'Soundbar',
    'Smartwatch',
    'Fitness Band',
    'Mirrorless Camera',
    'Action Camera',
    'Monitor',
    'Mechanical Keyboard',
    'Wireless Mouse',
    'External SSD & Hard Drive',
    'Wi-Fi Router',
    'Printer & Scanner',
  ],
  'TVs & Appliances': [
    '4K Smart TV',
    'QLED / OLED TV',
    'Split Inverter AC',
    'Window AC',
    'Double Door Refrigerator',
    'Side-by-Side Refrigerator',
    'Front Load Washing Machine',
    'Top Load Washing Machine',
    'Microwave Oven',
    'Air Cooler',
    'Ceiling Fan',
    'Water Heater / Geyser',
    'Air Purifier',
    'Vacuum Cleaner',
    'Dishwasher',
  ],
  'Apparel & Fashion': [
    'Men Casual Shirt',
    'Men Formal Shirt',
    'Men T-Shirt & Polo',
    'Men Jeans & Chinos',
    'Men Kurta & Sherwani',
    'Women Ethnic Kurta Set',
    'Silk & Banarasi Saree',
    'Lehenga & Anarkali',
    'Women Western Dress',
    'Women Tops & Jeans',
    'Running Shoes',
    'Sneakers',
    'Formal Shoes',
    'Sandals & Loafers',
    'Analog & Smart Watch',
    'Sunglasses',
    'Handbag & Backpack',
    'Kids Wear',
  ],
  'Groceries & Essentials': [
    'Atta & Flours',
    'Basmati & Sona Masoori Rice',
    'Cooking Oils & Ghee',
    'Dal & Pulses',
    'Spices & Masalas',
    'Tea & Coffee',
    'Dairy, Milk & Butter',
    'Snacks & Biscuits',
    'Breakfast & Cereals',
    'Noodles & Pasta',
    'Dry Fruits & Nuts',
    'Beverages & Juices',
    'Detergents & Laundry',
    'Home Cleaners & Dishwash',
  ],
  'Home & Kitchen': [
    'Pressure Cooker',
    'Non-Stick Cookware Set',
    'Mixer Grinder',
    'Air Fryer',
    'Induction Cooktop',
    'Water Purifier (RO+UV)',
    'Electric Kettle',
    'Dinnerware & Lunchbox',
    'Thermosteel Flask & Bottle',
    'Bedsheets & Comforters',
    'Curtains & Cushion Covers',
    'LED Lights & Lamps',
    'Storage Containers',
  ],
  'Beauty & Personal Care': [
    'Face Serum',
    'Sunscreen SPF 50',
    'Face Wash & Cleanser',
    'Moisturizer & Night Cream',
    'Shampoo & Conditioner',
    'Hair Oil & Serum',
    'Lipstick & Lip Balm',
    'Foundation & Compact',
    'Perfume & Deodorant',
    'Beard Trimmer & Shaver',
    'Hair Dryer & Straightener',
    'Bath Soap & Body Wash',
  ],
  'Furniture & Decor': [
    'Orthopedic Mattress',
    'Sofa & Recliner',
    'Engineered Wood Bed',
    'Ergonomic Office Chair',
    'Study & Computer Desk',
    'Wardrobe & Cabinet',
    'Dining Table Set',
    'Coffee Table',
    'Bookshelf & TV Unit',
    'Wall Clock & Decor',
    'Carpet & Rug',
  ],
  'Sports & Mobility': [
    'Geared Bicycle',
    'Electric Cycle',
    'Badminton Racket & Shuttle',
    'Cricket Bat & Kit',
    'Football & Basketball',
    'Dumbbells & Home Gym',
    'Yoga Mat & Resistance Bands',
    'Treadmill & Exercise Bike',
    'GPS Sports Watch',
    'Trekking Backpack',
  ],
  'Toys & Baby Care': [
    'Baby Diapers & Wipes',
    'Baby Lotion & Wash',
    'Stroller & Pram',
    'Baby Carrier & Feeding Bottle',
    'Building Blocks & LEGO',
    'Remote Control Car',
    'Board Games & Puzzles',
    'Plush Soft Toys',
    'Educational Stem Kits',
  ],
  'Health & Wellness': [
    'Blood Pressure Monitor',
    'Glucometer & Test Strips',
    'Pulse Oximeter & Thermometer',
    'Whey Protein',
    'Creatine & Pre-Workout',
    'Multivitamins & Omega-3',
    'Ayurvedic & Immunity',
    'Nebulizer & Vaporizer',
    'First Aid & Bandages',
  ],
  'Books, Stationery & Auto': [
    'Full-Face Helmet',
    'Riding Gloves & Jacket',
    'Car Dashcam',
    'Tyre Inflator & Car Care',
    'Engine Oil & Lubricants',
    'Bestseller & Exam Books',
    'Notebooks & Diaries',
    'Fountain & Gel Pens',
    'Art & Sketching Supplies',
  ],
};

export const MAJOR_INDIAN_CITIES: readonly string[] = [
  'Hyderabad',
  'Bengaluru',
  'Chennai',
  'Mumbai',
  'Delhi',
  'New Delhi',
  'Pune',
  'Kolkata',
  'Ahmedabad',
  'Vijayawada',
  'Visakhapatnam',
  'Kakinada',
  'Rajahmundry',
  'Tirupati',
  'Guntur',
  'Nellore',
  'Warangal',
  'Kurnool',
  'Anantapur',
  'Coimbatore',
  'Madurai',
  'Kochi',
  'Thiruvananthapuram',
  'Mysuru',
  'Mangaluru',
  'Jaipur',
  'Lucknow',
  'Indore',
  'Bhopal',
  'Surat',
  'Vadodara',
  'Nagpur',
  'Nashik',
  'Thane',
  'Navi Mumbai',
  'Noida',
  'Gurugram',
  'Ghaziabad',
  'Faridabad',
  'Chandigarh',
  'Bhubaneswar',
  'Patna',
  'Ranchi',
  'Guwahati',
];

export const CURATED_SERVICE_TITLES_BY_CATEGORY: Record<ServiceCategory, readonly string[]> = {
  'Mobile & Phone Technician': [
    'Broken Screen / Display Replacement',
    'Original Battery Replacement',
    'Charging Port & Mic Repair',
    'Water Damage Diagnostics & Cleaning',
    'Software Flash & OS Recovery',
  ],
  'Laptop & Computer Technician': [
    'Laptop General Service & Thermal Paste',
    'SSD / RAM Upgrade & Windows Install',
    'Laptop Screen / Hinge / Keyboard Repair',
    'Virus Removal & Speed Optimization',
    'Home Wi-Fi Router & Printer Setup',
  ],
  'Delivery Boy & Local Courier': [
    'Same-Day Local Parcel Pickup & Drop',
    'Kirana & Grocery Express Delivery',
    'Medicine & Pharmacy Pickup & Drop',
    'Lunchbox / Document Urgent Courier',
    'Multi-Stop Local Store Delivery',
  ],
  'Kooli, Coolie & Daily Helper': [
    'Loading & Unloading Helper (2 Hours)',
    'Luggage & Home Shifting Coolie',
    'Half-Day General Helper / Kooli',
    'Full-Day Daily Wage Worker / Helper',
    'Heavy Furniture Rearrangement Helper',
  ],
  'Bike & Two-Wheeler Mechanic': [
    'General Bike Service & Engine Oil Change',
    'Emergency Tyre Puncture & Tube Repair',
    'Brake Shoe, Clutch & Chain Tuning',
    'Battery Jump-Start & Replacement',
    'Doorstep Scooter Servicing',
  ],
  'Car Mechanic & Breakdown Help': [
    '24x7 Roadside Breakdown & Jump-Start',
    'Car Periodic Service & Oil Change',
    'Car AC Gas Refill & Cooling Check',
    'Brake Pad & Clutch Inspection',
    'Flat Tyre Change & Puncture Repair',
  ],
  'Driver on Demand & Auto/Cab': [
    'Hourly Local Car Driver',
    'Outstation Round-Trip Driver',
    'Airport Pickup / Drop Driver',
    'Local Auto / Mini-Cab Booking',
    'Night Safe Drive Home Driver',
  ],
  'Packers, Movers & Tempo Shifting': [
    'Mini Tempo / Tata Ace Local Shifting',
    '1 BHK Full Home Packing & Moving',
    '2 BHK / 3 BHK House Shifting',
    'Single Appliance / Furniture Transport',
    'Office & Shop Relocation',
  ],
  'AC & Appliance Repair': [
    'Split / Window AC Foam Jet Service',
    'AC Gas Refill & Leakage Fix',
    'AC Installation / Uninstallation',
    'Washing Machine Repair & Service',
    'Refrigerator Cooling & Compressor Repair',
    'Microwave & Geyser Repair',
  ],
  'Electrician, Plumber & Carpenter': [
    'Ceiling Fan & Switchboard Repair',
    'MCB, Wiring & Inverter Connection',
    'Tap, Leakage & Bathroom Pipe Repair',
    'Sink, Drainage & Toilet Unclogging',
    'Door Lock, Hinge & Furniture Repair',
  ],
  'Cleaning & Pest Control': [
    'Full Home Deep Cleaning (1/2/3 BHK)',
    'Bathroom & Kitchen Deep Scrub',
    'Sofa, Mattress & Carpet Shampooing',
    'Cockroach, Ant & Termite Pest Control',
    'Overhead Water Tank Cleaning',
  ],
  "Women's Salon & Spa": [
    'Waxing, Threading & Pedicure Combo',
    'Glow Facial & Cleanup at Home',
    'Haircut, Hair Spa & Blow-Dry',
    'Relaxing Full-Body Swedish Spa',
    'Party / Bridal Makeup & Saree Draping',
  ],
  "Men's Salon & Grooming": [
    'Haircut & Beard Styling at Home',
    'De-Tan Cleanup & Face Massage',
    'Head & Shoulder Relaxing Oil Massage',
    'Hair Color & Grooming Package',
  ],
  'Home Painting & Waterproofing': [
    'Interior Wall Painting (Per Room)',
    'Waterproofing & Damp Wall Treatment',
    'Exterior Putty & Weathercoat Paint',
    'Wood Polish & Metal Gate Painting',
  ],
  'RO & Water Purifier Care': [
    'RO Complete Filter & Membrane Service',
    'RO New Installation / Relocation',
    'TDS Check & UV Lamp Replacement',
    'Water Purifier Leakage Repair',
  ],
  'Smart Locks & CCTV Install': [
    'CCTV 2/4 Camera Full Setup & Mobile App',
    'Smart Digital Door Lock Installation',
    'Video Doorbell & Wi-Fi Camera Install',
    'CCTV DVR Maintenance & Cable Repair',
  ],
  'Home Maid, Cook & Babysitter': [
    'Daily Sweeping, Mopping & Utensils Maid',
    'Home Cook (Veg / Non-Veg Daily Meals)',
    'Babysitter & Childcare Helper',
    'Elderly Care Attendant at Home',
  ],
  'Laundry, Ironing & Dry Cleaning': [
    'Steam Ironing Pickup & Drop',
    'Wash & Fold Per Kg Laundry',
    'Saree, Suit & Blanket Dry Cleaning',
    'Shoe & Curtain Deep Cleaning',
  ],
  'Tailor & Alteration Specialist': [
    'Blouse & Salwar Custom Stitching',
    'Jeans, Pant & Shirt Alteration',
    'Saree Fall, Pico & Tassels',
    'Curtain & Sofa Cover Stitching',
  ],
  'Inverter, UPS & Solar Technician': [
    'Home Inverter & Battery Installation',
    'Inverter Servicing & Distilled Water Top-Up',
    'Rooftop Solar Panel Cleaning & Check',
    'UPS Backup & Wiring Repair',
  ],
  'Welder, Mason & Civil Works': [
    'Iron Gate, Grill & Shed Welding Repair',
    'Tile Laying & Bathroom Grouting',
    'Wall Plastering & Masonry Crack Repair',
    'Water Tank & Terrace Civil Repair',
  ],
  'Gardener, Catering & Event Helper': [
    'Home Garden Trimming & Plant Care',
    'Event & Function Serving Helper',
    'Small Party Catering & Setup Support',
    'Balloon & Flower Decoration Helper',
  ],
};

function dedupOptions(list: SuggestionOption[]): SuggestionOption[] {
  const seen = new Set<string>();
  const result: SuggestionOption[] = [];
  for (const item of list) {
    const val = item.value.trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ ...item, value: val });
  }
  return result;
}

export interface ProductSuggestionPools {
  categories: SuggestionOption[];
  subCategories: SuggestionOption[];
  brands: SuggestionOption[];
  titles: SuggestionOption[];
  colors: SuggestionOption[];
  specs: SuggestionOption[];
  universalSearch: SuggestionOption[];
}

export function buildProductSuggestionPools(
  liveProducts: Product[],
  onlineItems: OnlineCatalogItem[],
  selectedCategory?: ProductCategory | 'All'
): ProductSuggestionPools {
  const activeCat = selectedCategory && selectedCategory !== 'All' ? selectedCategory : null;

  // 1. Category suggestions (all 12 departments with keywords from subtitles)
  const categories: SuggestionOption[] = CATEGORY_TILES.map((tile) => ({
    value: tile.id,
    label: tile.id,
    meta: tile.shortTitle,
    group: 'Category',
    keywords: [tile.shortTitle, tile.subtitle, ...(CURATED_SUBCATEGORIES_BY_CATEGORY[tile.id] || [])],
  }));

  // 2. Sub-Categories (selected category first, then all available from live + online + curated)
  const subCatPrimary: SuggestionOption[] = [];
  const subCatSecondary: SuggestionOption[] = [];

  for (const p of liveProducts) {
    const cat = normalizeCategory(p.category);
    if (p.subCategory?.trim()) {
      const opt: SuggestionOption = {
        value: p.subCategory.trim(),
        meta: cat,
        group: 'Sub-Category',
        keywords: [cat, p.brand],
      };
      if (!activeCat || cat === activeCat) subCatPrimary.push(opt);
      else subCatSecondary.push(opt);
    }
  }
  for (const item of onlineItems) {
    const cat = normalizeCategory(item.category);
    if (item.subCategory?.trim()) {
      const opt: SuggestionOption = {
        value: item.subCategory.trim(),
        meta: cat,
        group: 'Sub-Category',
        keywords: [cat, item.brand],
      };
      if (!activeCat || cat === activeCat) subCatPrimary.push(opt);
      else subCatSecondary.push(opt);
    }
  }
  if (activeCat && CURATED_SUBCATEGORIES_BY_CATEGORY[activeCat]) {
    for (const sc of CURATED_SUBCATEGORIES_BY_CATEGORY[activeCat]) {
      subCatPrimary.push({ value: sc, meta: activeCat, group: 'Sub-Category' });
    }
  }
  for (const cat of VALID_CATEGORIES) {
    if (cat === activeCat) continue;
    for (const sc of CURATED_SUBCATEGORIES_BY_CATEGORY[cat] || []) {
      subCatSecondary.push({ value: sc, meta: cat, group: 'Sub-Category' });
    }
  }
  const subCategories = dedupOptions([...subCatPrimary, ...subCatSecondary]);

  // 3. Brands (selected category first)
  const brandPrimary: SuggestionOption[] = [];
  const brandSecondary: SuggestionOption[] = [];
  for (const p of liveProducts) {
    const cat = normalizeCategory(p.category);
    if (p.brand?.trim()) {
      const opt: SuggestionOption = { value: p.brand.trim(), meta: cat, group: 'Brand' };
      if (!activeCat || cat === activeCat) brandPrimary.push(opt);
      else brandSecondary.push(opt);
    }
  }
  for (const item of onlineItems) {
    const cat = normalizeCategory(item.category);
    if (item.brand?.trim()) {
      const opt: SuggestionOption = { value: item.brand.trim(), meta: cat, group: 'Brand' };
      if (!activeCat || cat === activeCat) brandPrimary.push(opt);
      else brandSecondary.push(opt);
    }
  }
  const brands = dedupOptions([...brandPrimary, ...brandSecondary]);

  // 4. Real Product Titles (selected category first)
  const titlePrimary: SuggestionOption[] = [];
  const titleSecondary: SuggestionOption[] = [];
  for (const p of liveProducts) {
    const cat = normalizeCategory(p.category);
    const opt: SuggestionOption = {
      value: p.title,
      meta: `${p.brand} · ₹${p.price.toLocaleString('en-IN')}`,
      group: 'In Stock',
      keywords: [p.brand, cat, p.subCategory, p.color, p.fabric],
    };
    if (!activeCat || cat === activeCat) titlePrimary.push(opt);
    else titleSecondary.push(opt);
  }
  for (const item of onlineItems) {
    const cat = normalizeCategory(item.category);
    const opt: SuggestionOption = {
      value: item.title,
      meta: `${item.brand} · MRP ₹${Math.round(item.mrp).toLocaleString('en-IN')}`,
      group: cat,
      keywords: [item.brand, cat, item.subCategory, item.detailLabel, ...(item.matchKeywords || [])],
    };
    if (!activeCat || cat === activeCat) titlePrimary.push(opt);
    else titleSecondary.push(opt);
  }
  const titles = dedupOptions([...titlePrimary, ...titleSecondary]);

  // 5. Colors / Finishes (live products first, then extracted from titles/details, then standard retail palette)
  const colorList: SuggestionOption[] = [];
  for (const p of liveProducts) {
    if (p.color?.trim()) {
      colorList.push({ value: p.color.trim(), meta: normalizeCategory(p.category), group: 'Color' });
    }
  }
  for (const c of STANDARD_RETAIL_COLORS) {
    colorList.push({ value: c, group: 'Color' });
  }
  const colors = dedupOptions(colorList);

  // 6. Fabric / Material / Key Spec (selected category first)
  const specPrimary: SuggestionOption[] = [];
  const specSecondary: SuggestionOption[] = [];
  for (const p of liveProducts) {
    const cat = normalizeCategory(p.category);
    if (p.fabric?.trim()) {
      const opt: SuggestionOption = { value: p.fabric.trim(), meta: cat, group: 'Spec' };
      if (!activeCat || cat === activeCat) specPrimary.push(opt);
      else specSecondary.push(opt);
    }
  }
  for (const item of onlineItems) {
    const cat = normalizeCategory(item.category);
    if (item.detailLabel?.trim()) {
      const opt: SuggestionOption = { value: item.detailLabel.trim(), meta: cat, group: 'Spec' };
      if (!activeCat || cat === activeCat) specPrimary.push(opt);
      else specSecondary.push(opt);
    }
  }
  const specs = dedupOptions([...specPrimary, ...specSecondary]);

  // 7. Universal Search Suggestions (Categories + Sub-Categories + Brands + Colors + Titles)
  const universalSearch = dedupOptions([
    ...categories,
    ...brands.slice(0, 120),
    ...subCategories.slice(0, 100),
    ...titles,
    ...colors.slice(0, 30),
  ]);

  return {
    categories,
    subCategories,
    brands,
    titles,
    colors,
    specs,
    universalSearch,
  };
}

export interface ServiceSuggestionPools {
  categories: SuggestionOption[];
  serviceTitles: SuggestionOption[];
  universalServiceSearch: SuggestionOption[];
  cities: SuggestionOption[];
  areas: SuggestionOption[];
  postalCodes: SuggestionOption[];
}

export function buildServiceSuggestionPools(
  offerings: ServiceOffering[],
  providers: ServiceProviderProfile[],
  selectedCategory?: ServiceCategory | 'All'
): ServiceSuggestionPools {
  const activeCat = selectedCategory && selectedCategory !== 'All' ? selectedCategory : null;

  const categories: SuggestionOption[] = SERVICE_CATEGORY_TILES.map((tile) => ({
    value: tile.id,
    label: tile.id,
    meta: tile.shortTitle,
    group: 'Service Category',
    keywords: [
      tile.shortTitle,
      tile.subtitle,
      ...(CURATED_SERVICE_TITLES_BY_CATEGORY[tile.id] || []),
    ],
  }));

  const titlePrimary: SuggestionOption[] = [];
  const titleSecondary: SuggestionOption[] = [];

  for (const o of offerings) {
    const opt: SuggestionOption = {
      value: o.title,
      meta: `${o.category} · ₹${o.price}`,
      group: 'Live Package',
      keywords: [o.category, o.description, o.businessName, o.city],
    };
    if (!activeCat || o.category === activeCat) titlePrimary.push(opt);
    else titleSecondary.push(opt);
  }

  if (activeCat && CURATED_SERVICE_TITLES_BY_CATEGORY[activeCat]) {
    for (const t of CURATED_SERVICE_TITLES_BY_CATEGORY[activeCat]) {
      titlePrimary.push({ value: t, meta: activeCat, group: 'Popular Service' });
    }
  }
  for (const cat of VALID_SERVICE_CATEGORIES) {
    if (cat === activeCat) continue;
    for (const t of CURATED_SERVICE_TITLES_BY_CATEGORY[cat] || []) {
      titleSecondary.push({ value: t, meta: cat, group: 'Popular Service' });
    }
  }
  const serviceTitles = dedupOptions([...titlePrimary, ...titleSecondary]);

  const cityList: SuggestionOption[] = [];
  const areaList: SuggestionOption[] = [];
  const pinList: SuggestionOption[] = [];

  for (const p of providers) {
    if (p.city?.trim()) cityList.push({ value: p.city.trim(), meta: 'Active Providers', group: 'City' });
    if (p.areaName?.trim()) {
      areaList.push({
        value: p.areaName.trim(),
        meta: p.city?.trim() || 'Service Area',
        group: 'Area',
      });
    }
    if (p.postalCode?.trim()) {
      pinList.push({
        value: p.postalCode.trim(),
        meta: [p.areaName, p.city].filter(Boolean).join(', ') || 'PIN Zone',
        group: 'PIN',
      });
    }
  }
  for (const o of offerings) {
    if (o.city?.trim()) cityList.push({ value: o.city.trim(), group: 'City' });
  }
  for (const c of MAJOR_INDIAN_CITIES) {
    cityList.push({ value: c, group: 'City' });
  }

  const cities = dedupOptions(cityList);
  const areas = dedupOptions(areaList);
  const postalCodes = dedupOptions(pinList);

  const universalServiceSearch = dedupOptions([
    ...categories,
    ...serviceTitles,
    ...providers
      .filter((p) => p.businessName?.trim())
      .map((p) => ({
        value: p.businessName.trim(),
        meta: `${p.city} · ${p.categories[0] || 'Specialist'}`,
        group: 'Provider',
        keywords: [...p.categories, p.areaName, p.city, p.ownerName],
      })),
  ]);

  return {
    categories,
    serviceTitles,
    universalServiceSearch,
    cities,
    areas,
    postalCodes,
  };
}

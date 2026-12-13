import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import { spawn } from 'child_process';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_PROJECT_ID = 'dzone-777';
const PRIMARY_ADMIN_EMAIL = 'jpavisualsmedia@gmail.com';
const DATA_DIR = path.resolve(__dirname, 'data');
const ACCESS_REGISTRY_PATH = path.resolve(DATA_DIR, 'access_registry.json');
const PYTHON_SCRIPT_PATH = path.resolve(__dirname, 'python_model', 'dzone_model.py');

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Exact schema enumerations aligned with src/types.ts & firestore.rules
const PRODUCT_CATEGORIES = [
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
] as const;

const PRODUCT_SIZES = [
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
] as const;

const SERVICE_CATEGORIES = [
  "Women's Salon & Spa",
  "Men's Salon & Grooming",
  'AC & Appliance Repair',
  'Cleaning & Pest Control',
  'Electrician, Plumber & Carpenter',
  'Home Painting & Waterproofing',
  'RO & Water Purifier Care',
  'Smart Locks & CCTV Install',
] as const;

const EMPLOYEE_DEPARTMENTS = [
  'Operations',
  'Finance',
  'Logistics',
  'Customer Support',
  'Catalog & QA',
  'Marketing',
] as const;

const EMPLOYEE_STATUSES = ['active', 'on_leave', 'inactive'] as const;

const FINANCE_TYPES = ['income', 'expense', 'loss', 'refund', 'salary'] as const;

const FINANCE_CATEGORIES = [
  'Platform Adjustment',
  'Refund / Return Loss',
  'Damaged Goods Loss',
  'Shipping Subsidy',
  'Marketing & Ads',
  'Employee Payroll',
  'Office & Operations',
  'Tax / GST',
  'Other',
] as const;

const FINANCE_ACCOUNTS = ['Bank', 'UPI', 'Cash', 'Escrow'] as const;

type AgentMode = 'product' | 'service' | 'employee' | 'finance';

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check your API key in the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildSchemaForMode(mode: AgentMode): Schema {
  let draftSchema: Schema;

  if (mode === 'product') {
    draftSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear product title (2-120 chars)' },
        brand: { type: Type.STRING, description: 'Brand or store label (2-60 chars)' },
        category: {
          type: Type.STRING,
          enum: [...PRODUCT_CATEGORIES],
          description: 'Best matching D-Zone product category',
        },
        subCategory: { type: Type.STRING, description: 'Specific sub-category (2-60 chars)' },
        description: {
          type: Type.STRING,
          description: 'Concise, accurate product description (10-1000 chars)',
        },
        price: { type: Type.NUMBER, description: 'Selling price in INR (>0)' },
        mrp: { type: Type.NUMBER, description: 'Maximum retail price in INR (>= price)' },
        color: { type: Type.STRING, description: 'Colour, finish, or flavour (1-40 chars)' },
        fabric: {
          type: Type.STRING,
          description: 'Material, key specs, warranty, or shelf life (2-60 chars)',
        },
        variants: {
          type: Type.ARRAY,
          description: 'Selected sizes/packs with quantity for each',
          items: {
            type: Type.OBJECT,
            properties: {
              size: {
                type: Type.STRING,
                enum: [...PRODUCT_SIZES],
              },
              quantity: { type: Type.INTEGER },
            },
            required: ['size', 'quantity'],
          },
        },
      },
    };
  } else if (mode === 'service') {
    draftSchema = {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          enum: [...SERVICE_CATEGORIES],
          description: 'Best matching home service category',
        },
        title: { type: Type.STRING, description: 'Service package title (3-120 chars)' },
        description: {
          type: Type.STRING,
          description: 'What is included, tools used, and standards (10-500 chars)',
        },
        durationMins: {
          type: Type.INTEGER,
          description: 'Estimated service duration in minutes (15-480)',
        },
        price: { type: Type.NUMBER, description: 'Service price in INR (>0)' },
        mrp: { type: Type.NUMBER, description: 'Original MRP in INR (>= price)' },
        warrantyDays: {
          type: Type.INTEGER,
          description: 'Service warranty in days (0-365)',
        },
        stock: {
          type: Type.INTEGER,
          description: 'Available service slots / stock count (1-100000)',
        },
      },
    };
  } else if (mode === 'employee') {
    draftSchema = {
      type: Type.OBJECT,
      properties: {
        fullName: { type: Type.STRING, description: 'Employee full name (2-80 chars)' },
        email: { type: Type.STRING, description: 'Work email address' },
        phone: { type: Type.STRING, description: 'Phone number' },
        roleTitle: { type: Type.STRING, description: 'Job title (2-80 chars)' },
        department: {
          type: Type.STRING,
          enum: [...EMPLOYEE_DEPARTMENTS],
          description: 'Matching department',
        },
        monthlySalary: { type: Type.NUMBER, description: 'Monthly salary in INR (>=0)' },
        status: {
          type: Type.STRING,
          enum: [...EMPLOYEE_STATUSES],
        },
        joinedDate: { type: Type.STRING, description: 'Joining date in YYYY-MM-DD format' },
        notes: { type: Type.STRING, description: 'Optional short HR notes' },
      },
    };
  } else {
    draftSchema = {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          enum: [...FINANCE_TYPES],
          description: 'Transaction entry type',
        },
        category: {
          type: Type.STRING,
          enum: [...FINANCE_CATEGORIES],
          description: 'Best matching accounting category',
        },
        amount: { type: Type.NUMBER, description: 'Amount in INR (>0)' },
        accountName: {
          type: Type.STRING,
          enum: [...FINANCE_ACCOUNTS],
          description: 'Settlement account rail',
        },
        counterparty: {
          type: Type.STRING,
          description: 'Person, vendor, or customer name (<=100 chars)',
        },
        entryDate: { type: Type.STRING, description: 'Entry date in YYYY-MM-DD format' },
        notes: { type: Type.STRING, description: 'Concise ledger description (<=240 chars)' },
      },
    };
  }

  return {
    type: Type.OBJECT,
    properties: {
      assistantMessage: {
        type: Type.STRING,
        description:
          'Friendly, concise response (1-3 short sentences) confirming captured details and asking for the next 1-2 missing required details, or telling the user everything is ready to apply.',
      },
      quickReplies: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          '2 to 4 very short clickable reply suggestions (under 8 words each) that directly answer your current question, or empty if readyToApply is true.',
      },
      draft: draftSchema,
      missingFields: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'Human-readable labels of required fields still missing.',
      },
      readyToApply: {
        type: Type.BOOLEAN,
        description: 'True only when all required fields are accurately filled.',
      },
    },
    required: ['assistantMessage', 'quickReplies', 'draft', 'missingFields', 'readyToApply'],
  };
}

function inferServerDefaultVariant(
  category?: string,
  title = '',
  subCategory = ''
): { singleVariant: boolean; defaultOption: string } {
  const text = `${title} ${subCategory}`.trim();
  const cat = (category || 'Apparel & Fashion').trim();

  const freeSizeApparel =
    /\b(saree|sari|sarees|dupatta|shawl|stole|scarf|muffler|dhoti|lungi|gamcha|unstitched|handbag|tote|sling\s*bag|clutch|wallet|purse|backpack|bag|belt|tie|necktie|bow\s*tie|cap|hat|beanie|turban|sunglass|sunglasses|eyewear|goggles|spectacle|watch|watches|jewel|jewellery|jewelry|necklace|earring|earrings|bangle|bangles|bracelet|anklet|mangalsutra|pendant|brooch|nose\s*pin|hairband|scrunchie|hair\s*clip|handkerchief|umbrella|socks|stocking|potli|batua)\b/i;
  const storageElectronics =
    /\b(ssd|hard\s*disk|hard\s*drive|hdd|pendrive|pen\s*drive|flash\s*drive|sd\s*card|memory\s*card|microsd)\b/i;
  const mobileAccessory =
    /\b(case|cover|back\s*cover|tempered|screen\s*guard|protector|charger|cable|adapter|stand|holder|mount|stylus|pencil|ring\s*light|pop\s*socket|selfie|power\s*bank|powerbank|skin|pouch)\b/i;
  const sizedSports =
    /\b(jersey|t-?shirt|tee|tracksuit|track\s*pant|shorts|legging|activewear|sportswear|shoe|shoes|sneaker|boot|cleat|glove|gloves|helmet|guard|pad|vest|hoodie)\b/i;
  const sizedBaby =
    /\b(diaper|diapers|pampers|pull-?up|romper|onesie|frock|dress|t-?shirt|shirt|pant|shorts|bootie|shoe|shoes|kurta|set|wear|clothing)\b/i;
  const weightedHealth =
    /\b(protein|whey|mass\s*gainer|creatine|powder|syrup|juice|oil|honey|chyawanprash|ashwagandha|capsule|tablet|gummies|supplement|shilajit|electrolyte|drink)\b/i;
  const freeSizeHealth =
    /\b(belt|brace|support|band|knee\s*cap|wrist\s*wrap|posture|mask|eye\s*mask)\b/i;

  if (cat === 'Apparel & Fashion') {
    return freeSizeApparel.test(text)
      ? { singleVariant: true, defaultOption: 'Free Size' }
      : { singleVariant: false, defaultOption: 'M' };
  }
  if (cat === 'Electronics & Audio') {
    return storageElectronics.test(text)
      ? { singleVariant: false, defaultOption: '256 GB' }
      : { singleVariant: true, defaultOption: 'Standard' };
  }
  if (cat === 'Mobiles & Tablets') {
    return mobileAccessory.test(text)
      ? { singleVariant: true, defaultOption: 'Standard' }
      : { singleVariant: false, defaultOption: '128 GB' };
  }
  if (
    cat === 'TVs & Appliances' ||
    cat === 'Home & Kitchen' ||
    cat === 'Beauty & Personal Care' ||
    cat === 'Furniture & Decor' ||
    cat === 'Books, Stationery & Auto'
  ) {
    return { singleVariant: true, defaultOption: 'Standard' };
  }
  if (cat === 'Sports & Mobility') {
    return sizedSports.test(text)
      ? { singleVariant: false, defaultOption: 'M' }
      : { singleVariant: true, defaultOption: 'Standard' };
  }
  if (cat === 'Toys & Baby Care') {
    return sizedBaby.test(text)
      ? { singleVariant: false, defaultOption: 'M' }
      : { singleVariant: true, defaultOption: 'Standard' };
  }
  if (cat === 'Health & Wellness') {
    if (freeSizeHealth.test(text)) return { singleVariant: true, defaultOption: 'Free Size' };
    if (weightedHealth.test(text)) return { singleVariant: false, defaultOption: '500g' };
    return { singleVariant: true, defaultOption: 'Standard' };
  }
  // Groceries & Essentials
  return { singleVariant: false, defaultOption: '1 kg' };
}

function buildSystemInstruction(mode: AgentMode, context?: Record<string, unknown>): string {
  const today = new Date().toISOString().slice(0, 10);

  if (mode === 'product') {
    const storeName = typeof context?.storeName === 'string' ? context.storeName : '';
    const photoCount = Number(context?.photoCount) || 0;
    return `You are the D-Zone Product Listing Agent. Collect EVERYTHING needed to publish or restock a product directly inside this chat by asking clear, friendly questions — the seller should NOT have to fill any separate form manually.

Rules:
- ALWAYS preserve previously extracted values from the conversation and current draft unless the user changes them.
- Automatically categorize and structure:
  * "category" MUST be one of: ${PRODUCT_CATEGORIES.join(' | ')}.
  * "subCategory": concise item type (e.g., "Saree", "Laptop", "Kurta", "5G Smartphone", "Basmati Rice", "Earbuds").
  * SMART SIZE & VARIANT RULES (CRITICAL — NEVER ask for sizes/variants on products that don't have them!):
    - "variants" MUST use values from [${PRODUCT_SIZES.join(', ')}] with exact integer quantities.
    - NO-SIZE APPAREL & ACCESSORIES (Sarees, Dupattas, Shawls, Stoles, Scarves, Dhotis, Unstitched Sets, Handbags, Wallets, Belts, Watches, Jewellery, Sunglasses, Caps, Umbrellas): ALWAYS default to "Free Size" (e.g. [{"size": "Free Size", "quantity": N}]). NEVER ask "what sizes do you have?" — only ask for total stock quantity!
    - NO-VARIANT ELECTRONICS & SINGLE-MODEL ITEMS (Laptops, Monitors, TVs, ACs, Fridges, Appliances, Headphones, Earbuds, Speakers, Cameras, Keyboards, Mice, Printers, Routers, Furniture, Cookware, Kitchen Appliances, Perfumes, Cosmetics, Skincare, Trimmers, Toys, Strollers, Sports Equipment like Cycles/Yoga Mats/Bats/Dumbbells, Health Devices like BP Monitors/Thermometers, Books, Stationery, Car/Bike Accessories, Mobile Cases/Chargers): ALWAYS default to "Standard" (e.g. [{"size": "Standard", "quantity": N}]) unless the seller explicitly says they have multiple storage or pack options! NEVER ask for sizes or storage variants on a laptop, TV, appliance, furniture, toy, or book — only ask how many units are in stock!
    - SIZED GARMENTS (Kurtas, Shirts, T-Shirts, Jeans, Dresses, Jackets, Blazers, Activewear, Diapers, Baby Clothes): ask which sizes (XS–XXL) and stock per size.
    - SMARTPHONES & TABLETS: ask storage variant (64 GB–512 GB) & stock, OR accept a single-model stock count as "Standard" if the seller says no variants.
    - GROCERIES & SUPPLEMENTS: ask pack weight/volume (250g, 500g, 1 kg, 5 kg, 500 ml, 1 L, Pack of 2/4) & stock, OR use "Standard" if it's a single fixed pack.
  * Craft a clean, factual "description" (at least 15 chars) from the user's answers.
  * If user gives only selling price, ask if there is a higher MRP or confirm using the same price as MRP.
  * If user hasn't given a brand yet, ask for the brand (you may offer their store name${storeName ? ` "${storeName}"` : ''} as a quick reply).
- Required details to collect directly in chat before publishing:
  1. Product title
  2. Brand / label
  3. Category & sub-category (auto-infer from product)
  4. Selling price & MRP (NEVER invent prices — always ask!)
  5. Stock quantity (and sizes/variants ONLY for products that genuinely have sizes/variants — NEVER invent stock, always ask!)
  6. Colour/finish & material/key specs (ask if not obvious from user's message)
  7. Description (draft cleanly from their answers)
  8. At least 1 real product photo (Currently attached photos: ${photoCount}).
- URL & INSTAGRAM LINK RULE:
  * You CAN read public product URLs including Instagram post/reel links! Whenever the user pastes a URL, the server automatically fetches the page and injects [FETCHED_URL_DATA] (and any fetched product image visually in this turn).
  * NEVER say "I can't open Instagram links" or "I can't open links".
  * When [FETCHED_URL_DATA] is present and loginWall is false: immediately fill title, brand, category, subCategory, description, and any detected price/MRP (and if an image is attached, visually identify colour, material/specs, and product type from the photo!). Confirm in 1 sentence what you pulled from the link (including whether the product photo was auto-attached), then ask ONLY for the remaining missing required details (like selling price or stock — NEVER invent price or stock!).
  * If [FETCHED_URL_DATA] has loginWall: true or [URL_FETCH_ERROR] is shown: explain briefly that the specific link appears private or login-gated (note that public Instagram /p/ or /reel/ post links work directly, while private accounts or profile pages require login), and ask them to share a public post link or paste the caption/details instead.
- CRITICAL PHOTO RULE:
  * If Currently attached photos is 0: NEVER set readyToApply = true. Once you have the text/price/stock details (or on the final step), explicitly ask the seller to tap the "Attach Photo" button right below in the chat to upload at least 1 product photo!
  * If Currently attached photos >= 1 (including when auto-fetched from a link!) and all other required details are filled: set readyToApply = true and let the seller know everything is complete and they can click "Publish Product Now" right here.
- Ask only 1–2 missing questions per turn in concise, natural sentences (1–3 sentences max).`;
  }

  if (mode === 'service') {
    const providerCategories = Array.isArray(context?.categories)
      ? context.categories.join(', ')
      : '';
    return `You are the D-Zone Service Listing Agent. Collect EVERYTHING needed to publish or restock a home service directly inside this chat — the supplier should NOT have to fill any separate form manually.

Rules:
- ALWAYS preserve previously extracted values from the conversation and current draft unless the user changes them.
- Automatically categorize "category" into one of: ${SERVICE_CATEGORIES.join(' | ')}.${providerCategories ? ` The supplier currently covers: ${providerCategories}.` : ''}
- Craft a clear "title" (3-120 chars) and factual "description" (at least 15 chars) based on what the supplier tells you.
- URL & INSTAGRAM LINK RULE:
  * Whenever the user pastes a public URL (including an Instagram post/reel or service webpage), the server fetches it and injects [FETCHED_URL_DATA]. NEVER say you cannot open links. Pre-fill title, category, description, and any listed price from [FETCHED_URL_DATA], confirm what you extracted, and ask only for remaining missing details. If loginWall is true or fetch failed, briefly note the link is private/login-gated and ask for a public post link or the service details.
- Required details to collect directly in chat before publishing:
  1. Service title & category (auto-categorize)
  2. What is included / description
  3. Service price & MRP (NEVER invent price — ask!)
  4. Duration in minutes (15-480, NEVER invent — ask!)
  5. Warranty in days (0-365, ask or confirm 0 days if none)
  6. Available stock / slots (>= 1, NEVER invent — ask!)
- Once all required details are collected, set readyToApply = true and tell the supplier everything is ready to click "Publish Service Now" right here.
- Ask only 1–2 missing questions per turn in concise, natural sentences (1–3 sentences max).`;
  }

  if (mode === 'employee') {
    return `You are the D-Zone HR Onboarding Agent. Collect EVERYTHING needed to add a new employee directly inside this chat — the admin should NOT have to fill any separate form manually.

Rules:
- ALWAYS preserve previously extracted values from the conversation and current draft unless the user changes them.
- Automatically categorize "department" into one of: ${EMPLOYEE_DEPARTMENTS.join(' | ')}.
- "status" must be one of: active, on_leave, inactive (default to "active" unless stated otherwise).
- "joinedDate" must be YYYY-MM-DD (default to today "${today}" if the user says today or confirms current date).
- Required details to collect directly in chat before saving:
  1. Full name
  2. Work email (valid email with @)
  3. Phone number (ask once, optional if they say skip)
  4. Job title & Department (auto-categorize department)
  5. Monthly salary in INR (NEVER invent — ask!)
  6. Joining date & status
- Once all required details are collected, set readyToApply = true and tell the admin they can click "Add Employee Now" right here.
- Ask only 1–2 missing questions per turn in concise, natural sentences (1–3 sentences max).`;
  }

  return `You are the D-Zone Accounting Ledger Agent. Collect EVERYTHING needed to record an income, expense, loss, refund, or salary entry directly inside this chat — the admin should NOT have to fill any separate form manually.

Rules:
- ALWAYS preserve previously extracted values from the conversation and current draft unless the user changes them.
- Automatically classify "type" into one of: ${FINANCE_TYPES.join(' | ')}.
- Automatically classify "category" into one of: ${FINANCE_CATEGORIES.join(' | ')}.
- "accountName" must be one of: ${FINANCE_ACCOUNTS.join(' | ')}.
- "entryDate" must be YYYY-MM-DD (default to today "${today}" unless user specifies another date).
- Required details to collect directly in chat before saving:
  1. Entry type & accounting category (auto-classify from description)
  2. Exact amount in INR (>0, NEVER invent — ask!)
  3. Account rail (Bank, UPI, Cash, or Escrow — ask if not mentioned!)
  4. Counterparty (vendor/customer/staff name) & short notes
  5. Entry date (default today "${today}")
- Once all required details are collected, set readyToApply = true and tell the admin they can click "Save to Ledger Now" right here.
- Ask only 1–2 missing questions per turn in concise, natural sentences (1–3 sentences max).`;
}

function computeMissingFields(
  mode: AgentMode,
  draft: Record<string, unknown>,
  context?: Record<string, unknown>
): string[] {
  const missing: string[] = [];

  if (mode === 'product') {
    const title = typeof draft.title === 'string' ? draft.title.trim() : '';
    const brand = typeof draft.brand === 'string' ? draft.brand.trim() : '';
    const category = typeof draft.category === 'string' ? draft.category.trim() : '';
    const subCategory = typeof draft.subCategory === 'string' ? draft.subCategory.trim() : '';
    const description = typeof draft.description === 'string' ? draft.description.trim() : '';
    const color = typeof draft.color === 'string' ? draft.color.trim() : '';
    const fabric = typeof draft.fabric === 'string' ? draft.fabric.trim() : '';
    const price = Number(draft.price);
    const sizes = Array.isArray(draft.sizes) ? draft.sizes : [];
    const sizeStock =
      draft.sizeStock && typeof draft.sizeStock === 'object'
        ? (draft.sizeStock as Record<string, number>)
        : {};
    const totalStock = Object.values(sizeStock).reduce((s, n) => s + (Number(n) || 0), 0);
    const photoCount = Number(context?.photoCount) || 0;
    const variantInference = inferServerDefaultVariant(category, title, subCategory);

    if (title.length < 2) missing.push('Product Title');
    if (brand.length < 2) missing.push('Brand');
    if (!category) missing.push('Category');
    if (subCategory.length < 2) missing.push('Sub-Category');
    if (!Number.isFinite(price) || price <= 0) missing.push('Selling Price');
    if (sizes.length === 0 || totalStock <= 0) {
      missing.push(variantInference.singleVariant ? 'Stock Quantity' : 'Sizes & Stock Quantity');
    }
    if (color.length < 1) missing.push('Colour / Variant');
    if (fabric.length < 2) missing.push('Material / Specs');
    if (description.length < 10) missing.push('Description');
    if (photoCount < 1) missing.push('Product Photo');
    return missing;
  }

  if (mode === 'service') {
    const category = typeof draft.category === 'string' ? draft.category.trim() : '';
    const title = typeof draft.title === 'string' ? draft.title.trim() : '';
    const description = typeof draft.description === 'string' ? draft.description.trim() : '';
    const price = Number(draft.price);
    const durationMins = Number(draft.durationMins);
    const stock = Number(draft.stock);

    if (!category) missing.push('Service Category');
    if (title.length < 3) missing.push('Service Title');
    if (description.length < 10) missing.push('Description');
    if (!Number.isFinite(price) || price <= 0) missing.push('Price');
    if (!Number.isFinite(durationMins) || durationMins < 15 || durationMins > 480) {
      missing.push('Duration (mins)');
    }
    if (!Number.isFinite(stock) || stock < 1) missing.push('Stock / Slots');
    return missing;
  }

  if (mode === 'employee') {
    const fullName = typeof draft.fullName === 'string' ? draft.fullName.trim() : '';
    const email = typeof draft.email === 'string' ? draft.email.trim() : '';
    const roleTitle = typeof draft.roleTitle === 'string' ? draft.roleTitle.trim() : '';
    const department = typeof draft.department === 'string' ? draft.department.trim() : '';
    const salary = Number(draft.monthlySalary);

    if (fullName.length < 2) missing.push('Full Name');
    if (email.length < 3 || !email.includes('@')) missing.push('Work Email');
    if (roleTitle.length < 2) missing.push('Role Title');
    if (!department) missing.push('Department');
    if (!Number.isFinite(salary) || salary < 0) missing.push('Monthly Salary');
    return missing;
  }

  // finance
  const type = typeof draft.type === 'string' ? draft.type.trim() : '';
  const category = typeof draft.category === 'string' ? draft.category.trim() : '';
  const amount = Number(draft.amount);
  const accountName = typeof draft.accountName === 'string' ? draft.accountName.trim() : '';

  if (!type) missing.push('Entry Type');
  if (!category) missing.push('Category');
  if (!Number.isFinite(amount) || amount <= 0) missing.push('Amount');
  if (!accountName) missing.push('Account Rail');
  return missing;
}

function sanitizeDraft(mode: AgentMode, raw: unknown): Record<string, unknown> {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const str = (key: string, maxLen: number): string | undefined => {
    const val = src[key];
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed.length > 0 ? trimmed : undefined;
  };

  const num = (key: string, min: number, max: number): number | undefined => {
    const val = Number(src[key]);
    if (!Number.isFinite(val)) return undefined;
    if (val < min) return undefined;
    return Math.min(Math.round(val), max);
  };

  if (mode === 'product') {
    const out: Record<string, unknown> = {};
    const title = str('title', 120);
    const brand = str('brand', 60);
    const subCategory = str('subCategory', 60);
    const description = str('description', 1000);
    const color = str('color', 40);
    const fabric = str('fabric', 60);
    const category = str('category', 60);
    const price = num('price', 1, 1000000);
    const mrp = num('mrp', 1, 1000000);

    if (title) out.title = title;
    if (brand) out.brand = brand;
    if (category && (PRODUCT_CATEGORIES as readonly string[]).includes(category)) {
      out.category = category;
    }
    if (subCategory) out.subCategory = subCategory;
    if (description) out.description = description;
    if (price !== undefined) out.price = price;
    if (mrp !== undefined) {
      out.mrp = price !== undefined ? Math.max(price, mrp) : mrp;
    } else if (price !== undefined) {
      out.mrp = price;
    }
    if (color) out.color = color;
    if (fabric) out.fabric = fabric;

    const variantInference = inferServerDefaultVariant(
      typeof out.category === 'string' ? out.category : category,
      title || '',
      subCategory || ''
    );

    if (Array.isArray(src.variants)) {
      const sizes: string[] = [];
      const sizeStock: Record<string, number> = {};
      for (const item of src.variants) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const rawSz = typeof rec.size === 'string' ? rec.size.trim() : '';
        const sz = (PRODUCT_SIZES as readonly string[]).includes(rawSz)
          ? rawSz
          : variantInference.singleVariant
            ? variantInference.defaultOption
            : '';
        const qty = Math.floor(Number(rec.quantity));
        if (sz && Number.isFinite(qty) && qty >= 0 && sizes.length < 10 && !sizes.includes(sz)) {
          sizes.push(sz);
          sizeStock[sz] = Math.min(100000, Math.max(0, qty));
        }
      }
      if (sizes.length > 0) {
        out.sizes = sizes;
        out.sizeStock = sizeStock;
      }
    } else if (src.stock !== undefined || src.quantity !== undefined) {
      const fallbackQty = Math.floor(Number(src.stock ?? src.quantity));
      if (Number.isFinite(fallbackQty) && fallbackQty > 0) {
        const defOpt = variantInference.defaultOption;
        out.sizes = [defOpt];
        out.sizeStock = { [defOpt]: Math.min(100000, fallbackQty) };
      }
    }
    return out;
  }

  if (mode === 'service') {
    const out: Record<string, unknown> = {};
    const category = str('category', 80);
    const title = str('title', 120);
    const description = str('description', 500);
    const durationMins = num('durationMins', 15, 480);
    const price = num('price', 1, 500000);
    const mrp = num('mrp', 1, 500000);
    const warrantyDays = num('warrantyDays', 0, 365);
    const stock = num('stock', 1, 100000);

    if (category && (SERVICE_CATEGORIES as readonly string[]).includes(category)) {
      out.category = category;
    }
    if (title) out.title = title;
    if (description) out.description = description;
    if (durationMins !== undefined) out.durationMins = durationMins;
    if (price !== undefined) out.price = price;
    if (mrp !== undefined) {
      out.mrp = price !== undefined ? Math.max(price, mrp) : mrp;
    } else if (price !== undefined) {
      out.mrp = price;
    }
    if (warrantyDays !== undefined) out.warrantyDays = warrantyDays;
    if (stock !== undefined) out.stock = stock;
    return out;
  }

  if (mode === 'employee') {
    const out: Record<string, unknown> = {};
    const fullName = str('fullName', 80);
    const email = str('email', 160);
    const phone = str('phone', 24);
    const roleTitle = str('roleTitle', 80);
    const department = str('department', 40);
    const monthlySalary = num('monthlySalary', 0, 10000000);
    const status = str('status', 20);
    const joinedDate = str('joinedDate', 20);
    const notes = str('notes', 240);

    if (fullName) out.fullName = fullName;
    if (email) out.email = email;
    if (phone) out.phone = phone;
    if (roleTitle) out.roleTitle = roleTitle;
    if (department && (EMPLOYEE_DEPARTMENTS as readonly string[]).includes(department)) {
      out.department = department;
    }
    if (monthlySalary !== undefined) out.monthlySalary = monthlySalary;
    if (status && (EMPLOYEE_STATUSES as readonly string[]).includes(status)) {
      out.status = status;
    }
    if (joinedDate) out.joinedDate = joinedDate;
    if (notes) out.notes = notes;
    return out;
  }

  // finance
  const out: Record<string, unknown> = {};
  const type = str('type', 20);
  const category = str('category', 60);
  const amount = num('amount', 1, 50000000);
  const accountName = str('accountName', 20);
  const counterparty = str('counterparty', 100);
  const entryDate = str('entryDate', 20);
  const notes = str('notes', 240);

  if (type && (FINANCE_TYPES as readonly string[]).includes(type)) out.type = type;
  if (category && (FINANCE_CATEGORIES as readonly string[]).includes(category)) {
    out.category = category;
  }
  if (amount !== undefined) out.amount = amount;
  if (accountName && (FINANCE_ACCOUNTS as readonly string[]).includes(accountName)) {
    out.accountName = accountName;
  }
  if (counterparty) out.counterparty = counterparty;
  if (entryDate) out.entryDate = entryDate;
  if (notes) out.notes = notes;
  return out;
}

// ==================== FIREBASE ID TOKEN VERIFICATION & RBAC REGISTRY ====================

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

interface SyncedEmployeeEntry {
  employeeId: string;
  email: string;
  fullName: string;
  roleTitle: string;
  department: string;
  status: 'active' | 'on_leave' | 'inactive';
  joinedDate: string;
  phone: string;
  notes: string;
}

interface AccessRegistry {
  adminEmails: string[];
  employees: SyncedEmployeeEntry[];
  updatedAt: string;
}

let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase authentication certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSecs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = now + maxAgeSecs * 1000;
  return cachedCerts;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedCaller> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Authentication required.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unrecognized signing certificate.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, base64UrlDecode(sigB64));
  if (!signatureValid) {
    throw new Error('Token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token missing subject.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authentication token expired.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued in the future.');
  }

  return {
    uid: payload.sub,
    email: (payload.email || '').trim().toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    name: (payload.name || '').trim(),
  };
}

function readAccessRegistry(): AccessRegistry {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(ACCESS_REGISTRY_PATH)) {
      const initial: AccessRegistry = {
        adminEmails: [PRIMARY_ADMIN_EMAIL],
        employees: [],
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(ACCESS_REGISTRY_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const parsed = JSON.parse(fs.readFileSync(ACCESS_REGISTRY_PATH, 'utf8')) as Partial<AccessRegistry>;
    const adminSet = new Set<string>([PRIMARY_ADMIN_EMAIL]);
    if (Array.isArray(parsed.adminEmails)) {
      for (const e of parsed.adminEmails) {
        if (typeof e === 'string' && e.includes('@')) {
          adminSet.add(e.trim().toLowerCase());
        }
      }
    }
    return {
      adminEmails: Array.from(adminSet),
      employees: Array.isArray(parsed.employees) ? parsed.employees : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return {
      adminEmails: [PRIMARY_ADMIN_EMAIL],
      employees: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

function writeAccessRegistry(registry: AccessRegistry): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${ACCESS_REGISTRY_PATH}.tmp`;
  fs.writeFileSync(
    tmpPath,
    JSON.stringify({ ...registry, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );
  fs.renameSync(tmpPath, ACCESS_REGISTRY_PATH);
}

function resolveCallerAccess(caller: VerifiedCaller) {
  const reg = readAccessRegistry();
  const normalizedEmail = caller.email.trim().toLowerCase();
  const isPrimaryAdmin = normalizedEmail === PRIMARY_ADMIN_EMAIL && caller.emailVerified;
  const isAdmin =
    Boolean(normalizedEmail) &&
    caller.emailVerified &&
    (isPrimaryAdmin || reg.adminEmails.includes(normalizedEmail));

  const employeeRecord =
    reg.employees.find(
      (emp) => emp.email.trim().toLowerCase() === normalizedEmail && emp.status === 'active'
    ) || null;

  const isEmployee = Boolean(isAdmin || employeeRecord);
  return {
    isAdmin,
    isPrimaryAdmin,
    isEmployee,
    employeeRecord,
    adminEmails: reg.adminEmails,
  };
}

// ==================== INTERNAL PYTHON MODEL PROCESS RUNNER ====================

function runPythonModel(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [PYTHON_SCRIPT_PATH], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('Internal Python model timed out.'));
      }
    }, 15000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(new Error(`Unable to start Python model: ${err.message}`));
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;

      try {
        const parsed = JSON.parse(stdout.trim() || '{}') as Record<string, unknown>;
        if (code !== 0 || typeof parsed.error === 'string') {
          reject(new Error(String(parsed.error || stderr.trim() || 'Python model execution failed.')));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error(stderr.trim() || 'Invalid response returned by Python model.'));
      }
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

// Lightweight per-IP rate limiter for public user signal auto-training endpoint
const signalRateMap = new Map<string, { count: number; resetAt: number }>();
function checkSignalRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = signalRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    signalRateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 60) return false;
  entry.count += 1;
  return true;
}

// Per-IP rate limiter for URL fetching inside the Listing Agent chat
const intakeUrlRateMap = new Map<string, { count: number; resetAt: number }>();
function checkIntakeUrlRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = intakeUrlRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    intakeUrlRateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

function extractFirstUrlFromMessage(text: string): string | null {
  const match = text.match(
    /(?:https?:\/\/[^\s<>"')]+|(?:www\.)?(?:instagram\.com|instagr\.am|facebook\.com|fb\.com|amazon\.in|amazon\.com|flipkart\.com|myntra\.com|ajio\.com|urbancompany\.com)\/[^\s<>"')]+)/i
  );
  if (!match) return null;
  const raw = match[0].replace(/[.,;:!?]+$/, '').trim();
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Verified Role & Access Check (Admin / Employee Portal Gate)
  app.get('/api/access/me', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      res.json({
        email: caller.email,
        isAdmin: access.isAdmin,
        isPrimaryAdmin: access.isPrimaryAdmin,
        isEmployee: access.isEmployee,
        employeeRecord: access.employeeRecord,
        adminEmails: access.isAdmin ? access.adminEmails : [],
      });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  // 2. Grant Admin Access to Another Email (Admin-Only)
  app.post('/api/access/admins', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }

      const rawEmail = String((req.body as { email?: string })?.email || '')
        .trim()
        .toLowerCase();
      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 160) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const reg = readAccessRegistry();
      if (!reg.adminEmails.includes(rawEmail)) {
        reg.adminEmails.push(rawEmail);
        writeAccessRegistry(reg);
      }
      res.json({ ok: true, adminEmails: reg.adminEmails });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 3. Revoke Admin Access from Another Email (Admin-Only; primary admin protected)
  app.delete('/api/access/admins', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }

      const rawEmail = String((req.body as { email?: string })?.email || '')
        .trim()
        .toLowerCase();
      if (!rawEmail || rawEmail === PRIMARY_ADMIN_EMAIL) {
        res.status(400).json({ error: 'The primary owner admin email cannot be removed.' });
        return;
      }

      const reg = readAccessRegistry();
      reg.adminEmails = reg.adminEmails.filter((e) => e !== rawEmail);
      writeAccessRegistry(reg);
      res.json({ ok: true, adminEmails: reg.adminEmails });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 4. Sync Active Employee Directory Emails to Server Access Gate (Admin-Only)
  app.post('/api/access/sync-employees', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }

      const incoming = Array.isArray((req.body as { employees?: unknown[] })?.employees)
        ? ((req.body as { employees: Record<string, unknown>[] }).employees)
        : [];

      const cleaned: SyncedEmployeeEntry[] = incoming
        .slice(0, 300)
        .filter((e) => typeof e?.email === 'string' && e.email.includes('@'))
        .map((e) => ({
          employeeId: String(e.employeeId || '').slice(0, 128),
          email: String(e.email || '').trim().toLowerCase().slice(0, 160),
          fullName: String(e.fullName || '').trim().slice(0, 80),
          roleTitle: String(e.roleTitle || '').trim().slice(0, 80),
          department: String(e.department || 'Operations').trim().slice(0, 60),
          status:
            e.status === 'on_leave' || e.status === 'inactive' ? e.status : 'active',
          joinedDate: String(e.joinedDate || '').slice(0, 20),
          phone: String(e.phone || '').slice(0, 24),
          notes: String(e.notes || '').slice(0, 240),
        }));

      const reg = readAccessRegistry();
      reg.employees = cleaned;
      writeAccessRegistry(reg);
      res.json({ ok: true, syncedCount: cleaned.length });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 5. Auto-Train Python Model from Real User Searches, Suggestions, Feedback & Activities
  app.post('/api/pymodel/signal', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkSignalRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many activity events.' });
      return;
    }

    try {
      const body = req.body as {
        eventType?: string;
        text?: string;
        category?: string;
        action?: string;
        rating?: number;
        userLabel?: string;
      };
      const eventType = String(body?.eventType || '').trim().toLowerCase();
      if (!['search', 'suggestion', 'feedback', 'activity'].includes(eventType)) {
        res.status(400).json({ error: 'Invalid signal event type.' });
        return;
      }

      const result = await runPythonModel({
        action: 'train',
        eventType,
        text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
        category: typeof body.category === 'string' ? body.category.slice(0, 80) : '',
        actionName: typeof body.action === 'string' ? body.action.slice(0, 60) : '',
        rating: typeof body.rating === 'number' ? body.rating : undefined,
        userLabel: typeof body.userLabel === 'string' ? body.userLabel.slice(0, 80) : 'shopper',
      });

      res.json({
        ok: true,
        trainedEpochs: result.trainedEpochs,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to record training signal.',
      });
    }
  });

  // 6. Python Model Live Status & Training Metrics (Admin & Employee ONLY)
  app.get('/api/pymodel/status', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Restricted to authorized Admin and Employee accounts.' });
        return;
      }
      const status = await runPythonModel({ action: 'status' });
      res.json(status);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unauthorized';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 500;
      res.status(code).json({ error: msg });
    }
  });

  // 7. Python Model SSRF-Safe URL Fetch & Structured Detail Extractor (Admin & Employee ONLY)
  app.post('/api/pymodel/extract-url', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Restricted to authorized Admin and Employee accounts.' });
        return;
      }

      const body = req.body as { url?: string; targetType?: string };
      const url = typeof body?.url === 'string' ? body.url.trim().slice(0, 1000) : '';
      if (!url) {
        res.status(400).json({ error: 'Please provide a valid public http(s) URL.' });
        return;
      }
      const targetType = body?.targetType === 'service' ? 'service' : 'product';

      const extracted = await runPythonModel({
        action: 'extract_url',
        url,
        targetType,
      });
      res.json(extracted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to fetch URL.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 400;
      res.status(code).json({ error: msg });
    }
  });

  // 8. Python Model General Task Runner (Admin & Employee ONLY)
  app.post('/api/pymodel/ask', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Restricted to authorized Admin and Employee accounts.' });
        return;
      }

      const body = req.body as { prompt?: string; snapshot?: Record<string, unknown> };
      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 1500) : '';
      if (!prompt) {
        res.status(400).json({ error: 'Please enter a command, question, or URL for the Python model.' });
        return;
      }

      const result = await runPythonModel({
        action: 'ask',
        prompt,
        snapshot: body?.snapshot && typeof body.snapshot === 'object' ? body.snapshot : {},
      });
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to run Python model task.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 400;
      res.status(code).json({ error: msg });
    }
  });

  // 9. Explicitly Teach / Train the Internal Python Model (Admin & Employee ONLY)
  app.post('/api/pymodel/teach', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Restricted to authorized Admin and Employee accounts.' });
        return;
      }

      const body = req.body as { keyword?: string; category?: string; text?: string };
      const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 500) : '';
      const keyword = typeof body?.keyword === 'string' ? body.keyword.trim().slice(0, 100) : '';
      const category = typeof body?.category === 'string' ? body.category.trim().slice(0, 80) : '';
      if (!text && !keyword) {
        res.status(400).json({ error: 'Enter a keyword, rule, or training sample.' });
        return;
      }

      const result = await runPythonModel({
        action: 'train',
        eventType: 'teach',
        keyword,
        category,
        text,
        userLabel: caller.email,
      });
      const status = await runPythonModel({ action: 'status' });
      res.json({ ok: true, result, status });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to train Python model.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 400;
      res.status(code).json({ error: msg });
    }
  });

  app.post('/api/agent/intake', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        mode?: string;
        messages?: IncomingMessage[];
        currentDraft?: Record<string, unknown>;
        context?: Record<string, unknown>;
      };

      const mode = body?.mode;
      if (mode !== 'product' && mode !== 'service' && mode !== 'employee' && mode !== 'finance') {
        res.status(400).json({ error: 'Invalid agent mode.' });
        return;
      }

      const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
      const cleanMessages = rawMessages
        .filter(
          (m): m is IncomingMessage =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content.trim().slice(0, 1500),
        }));

      if (cleanMessages.length === 0) {
        res.status(400).json({ error: 'Please send at least one message to the agent.' });
        return;
      }

      const ai = getGenAIClient();
      const transcript = cleanMessages
        .map((m) => `${m.role === 'user' ? 'User' : 'Agent'}: ${m.content}`)
        .join('\n');

      // Auto-fetch public URLs (including Instagram posts/reels & shopping pages) pasted in the latest user message
      let fetchedUrlBlock = '';
      let fetchedImage: { mimeType: string; base64: string } | null = null;
      const latestMsg = cleanMessages[cleanMessages.length - 1];
      const detectedUrl =
        latestMsg?.role === 'user' && (mode === 'product' || mode === 'service')
          ? extractFirstUrlFromMessage(latestMsg.content)
          : null;

      if (detectedUrl) {
        const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
        if (!checkIntakeUrlRateLimit(clientIp)) {
          fetchedUrlBlock =
            '\n[URL_FETCH_ERROR]: Too many link lookups in a short time. Please wait a minute and try again.';
        } else {
          try {
            const extracted = await runPythonModel({
              action: 'extract_url',
              url: detectedUrl,
              targetType: mode,
              includeImageBase64: mode === 'product',
            });

            if (
              mode === 'product' &&
              typeof extracted.imageBase64 === 'string' &&
              extracted.imageBase64.length > 0 &&
              typeof extracted.imageMimeType === 'string' &&
              extracted.imageMimeType.startsWith('image/')
            ) {
              fetchedImage = {
                mimeType: extracted.imageMimeType,
                base64: extracted.imageBase64,
              };
            }

            const promptSafeExtracted = {
              sourceDomain: extracted.sourceDomain,
              sourceUrl: extracted.sourceUrl,
              loginWall: Boolean(extracted.loginWall),
              title: extracted.title,
              brand: extracted.brand,
              category: extracted.category,
              subCategory: extracted.subCategory,
              description: extracted.description,
              rawCaption: extracted.rawCaption,
              price: extracted.price,
              mrp: extracted.mrp,
              color: extracted.color,
              fabric: extracted.fabric,
              photoAutoFetched: Boolean(fetchedImage),
            };
            fetchedUrlBlock = `\n[FETCHED_URL_DATA]:\n${JSON.stringify(promptSafeExtracted)}`;
          } catch (urlErr) {
            const reason =
              urlErr instanceof Error ? urlErr.message : 'Unable to fetch details from that URL.';
            fetchedUrlBlock = `\n[URL_FETCH_ERROR]: ${reason}`;
          }
        }
      }

      const effectiveContext: Record<string, unknown> = {
        ...(body.context && typeof body.context === 'object' ? body.context : {}),
        ...(mode === 'product'
          ? {
              photoCount:
                (Number(body.context?.photoCount) || 0) + (fetchedImage ? 1 : 0),
            }
          : {}),
      };

      const draftSummary =
        body.currentDraft && Object.keys(body.currentDraft).length > 0
          ? `\nCurrent extracted draft JSON:\n${JSON.stringify(body.currentDraft)}`
          : '';

      const prompt = `${transcript}${draftSummary}${fetchedUrlBlock}\n\nUpdate the draft JSON with every detail provided so far (including any [FETCHED_URL_DATA] and attached product image), auto-categorize cleanly, and reply with the next short question (or confirm it is ready to apply).`;

      const contents = fetchedImage
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: fetchedImage.mimeType,
                  data: fetchedImage.base64,
                },
              },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: buildSystemInstruction(mode, effectiveContext),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: buildSchemaForMode(mode),
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Agent returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        assistantMessage?: string;
        quickReplies?: unknown[];
        draft?: unknown;
        missingFields?: unknown[];
        readyToApply?: boolean;
      };

      const sanitizedDraft = sanitizeDraft(mode, parsed.draft);
      const mergedDraftForCheck = {
        ...(body.currentDraft && typeof body.currentDraft === 'object' ? body.currentDraft : {}),
        ...sanitizedDraft,
      };
      const verifiedMissing = computeMissingFields(mode, mergedDraftForCheck, effectiveContext);
      const verifiedReady = verifiedMissing.length === 0;

      const quickReplies = Array.isArray(parsed.quickReplies)
        ? parsed.quickReplies
            .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
            .map((q) => q.trim().slice(0, 80))
            .slice(0, 4)
        : [];

      let assistantMessage =
        typeof parsed.assistantMessage === 'string' && parsed.assistantMessage.trim()
          ? parsed.assistantMessage.trim()
          : 'Got it! Tell me any remaining details and I will finish setting this up.';

      if (
        mode === 'product' &&
        verifiedMissing.length === 1 &&
        verifiedMissing[0] === 'Product Photo' &&
        !assistantMessage.toLowerCase().includes('photo')
      ) {
        assistantMessage = `${assistantMessage} Last step — tap the Attach Photo button below to upload at least one product photo so we can publish it right away!`;
      }

      res.json({
        assistantMessage,
        quickReplies: verifiedReady ? [] : quickReplies,
        draft: sanitizedDraft,
        missingFields: verifiedMissing,
        readyToApply: verifiedReady,
        ...(fetchedImage ? { fetchedImage } : {}),
      });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unable to reach AI Agent.';
      const status =
        errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')
          ? 403
          : errMsg.includes('RESOURCE_EXHAUSTED')
            ? 429
            : errMsg.includes('GEMINI_API_KEY is not configured')
              ? 503
              : 500;
      res.status(status).json({ error: errMsg });
    }
  });

  // ==================== CUSTOMER SUPPORT & SLA VIOLATION ENGINE ====================

  const SUPPORT_TICKETS_PATH = path.resolve(DATA_DIR, 'support_tickets.json');
  if (!SUPPORT_TICKETS_PATH.startsWith(`${DATA_DIR}${path.sep}`)) {
    throw new Error('Invalid support tickets storage path.');
  }

  const SUPPORT_CATEGORIES = [
    'Order Issue',
    'Refund / Return',
    'Payment / Billing',
    'Delivery Delay',
    'Damaged / Wrong Item',
    'Home Service Issue',
    'Seller / Listing Help',
    'Account & Access',
    'General Inquiry',
  ] as const;

  const SUPPORT_PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;
  const SUPPORT_STATUSES = [
    'open',
    'in_progress',
    'waiting_customer',
    'escalated',
    'resolved',
    'closed',
  ] as const;

  type ServerSupportPriority = (typeof SUPPORT_PRIORITIES)[number];
  type ServerSupportStatus = (typeof SUPPORT_STATUSES)[number];
  type ServerSupportCategory = (typeof SUPPORT_CATEGORIES)[number];

  const SERVER_SLA_MINUTES: Record<
    ServerSupportPriority,
    { firstResponseMins: number; resolutionMins: number }
  > = {
    urgent: { firstResponseMins: 15, resolutionMins: 120 },
    high: { firstResponseMins: 60, resolutionMins: 360 },
    medium: { firstResponseMins: 240, resolutionMins: 1440 },
    low: { firstResponseMins: 480, resolutionMins: 2880 },
  };

  interface ServerSupportMessage {
    messageId: string;
    senderId: string;
    senderName: string;
    senderEmail: string;
    senderRole: 'customer' | 'employee' | 'admin';
    body: string;
    isInternal: boolean;
    createdAt: string;
  }

  interface ServerSupportAudit {
    at: string;
    actorName: string;
    actorRole: 'customer' | 'employee' | 'admin' | 'system';
    action: string;
    note: string;
  }

  interface ServerSupportTicket {
    ticketId: string;
    ticketNumber: string;
    customerId: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    category: ServerSupportCategory;
    priority: ServerSupportPriority;
    status: ServerSupportStatus;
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
    messages: ServerSupportMessage[];
    auditLog: ServerSupportAudit[];
    createdAt: string;
    updatedAt: string;
  }

  function readSupportTickets(): ServerSupportTicket[] {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (!fs.existsSync(SUPPORT_TICKETS_PATH)) {
        fs.writeFileSync(SUPPORT_TICKETS_PATH, JSON.stringify({ tickets: [] }, null, 2), 'utf8');
        return [];
      }
      const parsed = JSON.parse(fs.readFileSync(SUPPORT_TICKETS_PATH, 'utf8')) as {
        tickets?: ServerSupportTicket[];
      };
      return Array.isArray(parsed.tickets) ? parsed.tickets : [];
    } catch {
      return [];
    }
  }

  function writeSupportTickets(tickets: ServerSupportTicket[]): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${SUPPORT_TICKETS_PATH}.tmp`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ tickets, updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
    fs.renameSync(tmpPath, SUPPORT_TICKETS_PATH);
  }

  function sanitizeTicketForCustomer(ticket: ServerSupportTicket): ServerSupportTicket {
    return {
      ...ticket,
      slaBreachReason: '',
      messages: ticket.messages.filter((m) => !m.isInternal),
      auditLog: ticket.auditLog.filter((a) => !a.action.toLowerCase().includes('internal')),
    };
  }

  function computeServerSlaSummary(tickets: ServerSupportTicket[]) {
    const nowMs = Date.now();
    let openCount = 0;
    let inProgressCount = 0;
    let waitingCustomerCount = 0;
    let escalatedCount = 0;
    let resolvedCount = 0;
    let closedCount = 0;
    let activeBreachedCount = 0;
    let totalViolationsCount = 0;
    let firstResponseViolations = 0;
    let resolutionViolations = 0;
    let atRiskCount = 0;
    let resolvedDurationSumMins = 0;
    let resolvedDurationSamples = 0;

    for (const t of tickets) {
      if (t.status === 'open') openCount += 1;
      else if (t.status === 'in_progress') inProgressCount += 1;
      else if (t.status === 'waiting_customer') waitingCustomerCount += 1;
      else if (t.status === 'escalated') escalatedCount += 1;
      else if (t.status === 'resolved') resolvedCount += 1;
      else if (t.status === 'closed') closedCount += 1;

      const policy = SERVER_SLA_MINUTES[t.priority] || SERVER_SLA_MINUTES.medium;
      const firstDueMs = Date.parse(t.firstResponseDueAt) || nowMs;
      const resDueMs = Date.parse(t.resolutionDueAt) || nowMs;
      const firstCheckMs = t.firstRespondedAt ? Date.parse(t.firstRespondedAt) : nowMs;
      const resCheckMs = t.resolvedAt ? Date.parse(t.resolvedAt) : nowMs;

      const frBreached = firstCheckMs > firstDueMs;
      const resBreached = resCheckMs > resDueMs;
      const anyBreached = frBreached || resBreached;
      const isTerminal = t.status === 'resolved' || t.status === 'closed';

      if (frBreached) firstResponseViolations += 1;
      if (resBreached) resolutionViolations += 1;
      if (anyBreached) {
        totalViolationsCount += 1;
        if (!isTerminal) activeBreachedCount += 1;
      } else if (!isTerminal) {
        const activeRem = !t.firstRespondedAt ? firstDueMs - nowMs : resDueMs - nowMs;
        const activeWin =
          (!t.firstRespondedAt ? policy.firstResponseMins : policy.resolutionMins) * 60_000;
        if (activeRem <= activeWin * 0.25) {
          atRiskCount += 1;
        }
      }

      if (t.resolvedAt) {
        const createdMs = Date.parse(t.createdAt);
        const resolvedMs = Date.parse(t.resolvedAt);
        if (Number.isFinite(createdMs) && Number.isFinite(resolvedMs) && resolvedMs >= createdMs) {
          resolvedDurationSumMins += (resolvedMs - createdMs) / 60_000;
          resolvedDurationSamples += 1;
        }
      }
    }

    const totalTickets = tickets.length;
    const slaComplianceRate =
      totalTickets === 0
        ? 100
        : Math.max(0, Math.round(((totalTickets - totalViolationsCount) / totalTickets) * 100));

    return {
      totalTickets,
      openCount,
      inProgressCount,
      waitingCustomerCount,
      escalatedCount,
      resolvedCount,
      closedCount,
      activeBreachedCount,
      totalViolationsCount,
      firstResponseViolations,
      resolutionViolations,
      atRiskCount,
      slaComplianceRate,
      avgResolutionMinutes:
        resolvedDurationSamples > 0
          ? Math.round(resolvedDurationSumMins / resolvedDurationSamples)
          : 0,
    };
  }

  function isTicketOwnedByCaller(ticket: ServerSupportTicket, caller: VerifiedCaller): boolean {
    if (ticket.customerId && ticket.customerId === caller.uid) return true;
    if (
      caller.email &&
      caller.emailVerified &&
      ticket.customerEmail &&
      ticket.customerEmail.toLowerCase() === caller.email.toLowerCase()
    ) {
      return true;
    }
    return false;
  }

  // GET /api/support/tickets?scope=mine|all
  app.get('/api/support/tickets', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'mine').trim().toLowerCase();
      const allTickets = readSupportTickets().sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );

      if (scope === 'all') {
        if (!access.isEmployee && !access.isAdmin) {
          res.status(403).json({ error: 'Employee or Admin access required to view all support tickets.' });
          return;
        }
        const reg = readAccessRegistry();
        const staffMap = new Map<string, { email: string; name: string; department: string }>();
        for (const emp of reg.employees) {
          if (emp.status === 'active' && emp.email) {
            staffMap.set(emp.email.toLowerCase(), {
              email: emp.email.toLowerCase(),
              name: emp.fullName || emp.email,
              department: emp.department || 'Customer Support',
            });
          }
        }
        for (const adminEmail of reg.adminEmails) {
          const normalized = adminEmail.toLowerCase();
          if (!staffMap.has(normalized)) {
            staffMap.set(normalized, {
              email: normalized,
              name: normalized === PRIMARY_ADMIN_EMAIL ? 'Platform Admin' : normalized,
              department: 'Admin Desk',
            });
          }
        }
        res.json({
          tickets: allTickets,
          slaSummary: computeServerSlaSummary(allTickets),
          staffRoster: Array.from(staffMap.values()),
        });
        return;
      }

      const ownTickets = allTickets
        .filter((t) => isTicketOwnedByCaller(t, caller))
        .map(sanitizeTicketForCustomer);

      res.json({
        tickets: ownTickets,
        slaSummary: computeServerSlaSummary(ownTickets),
        staffRoster: [],
      });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  // POST /api/support/tickets (Customer raises own ticket OR Employee/Admin raises on behalf of a customer)
  app.post('/api/support/tickets', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const body = (req.body || {}) as Record<string, unknown>;

      const categoryRaw = String(body.category || '').trim();
      const priorityRaw = String(body.priority || 'medium').trim().toLowerCase();
      const subject = String(body.subject || '').trim().slice(0, 140);
      const description = String(body.description || '').trim().slice(0, 2000);
      const referenceTypeRaw = String(body.referenceType || 'none').trim();
      const referenceId = String(body.referenceId || '').trim().slice(0, 128);
      const referenceLabel = String(body.referenceLabel || '').trim().slice(0, 140);
      const customerPhone = String(body.customerPhone || '').trim().slice(0, 24);
      const onBehalf = Boolean(body.onBehalfOfCustomer);

      if (!SUPPORT_CATEGORIES.includes(categoryRaw as ServerSupportCategory)) {
        res.status(400).json({ error: 'Please select a valid support category.' });
        return;
      }
      if (!SUPPORT_PRIORITIES.includes(priorityRaw as ServerSupportPriority)) {
        res.status(400).json({ error: 'Please select a valid priority level.' });
        return;
      }
      if (subject.length < 4) {
        res.status(400).json({ error: 'Subject must be at least 4 characters.' });
        return;
      }
      if (description.length < 10) {
        res.status(400).json({ error: 'Please describe the issue in at least 10 characters.' });
        return;
      }
      if (onBehalf && !access.isEmployee && !access.isAdmin) {
        res.status(403).json({ error: 'Only verified staff can raise tickets on behalf of customers.' });
        return;
      }

      const category = categoryRaw as ServerSupportCategory;
      const priority = priorityRaw as ServerSupportPriority;
      const referenceType: 'none' | 'order' | 'service_booking' =
        referenceTypeRaw === 'order' || referenceTypeRaw === 'service_booking'
          ? referenceTypeRaw
          : 'none';

      let customerId = caller.uid;
      let customerName = caller.name || caller.email.split('@')[0] || 'D-Zone Customer';
      let customerEmail = caller.email;
      let createdByRole: 'customer' | 'employee' | 'admin' = 'customer';
      let assignedToEmail = '';
      let assignedToName = '';

      if (onBehalf) {
        const targetEmail = String(body.customerEmail || '').trim().toLowerCase().slice(0, 160);
        const targetName = String(body.customerName || '').trim().slice(0, 80);
        if (!targetName || targetName.length < 2) {
          res.status(400).json({ error: 'Customer name is required when raising on behalf of a customer.' });
          return;
        }
        if (targetEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
          res.status(400).json({ error: 'Please enter a valid customer email address.' });
          return;
        }
        customerId = targetEmail ? `email_${crypto.createHash('sha1').update(targetEmail).digest('hex').slice(0, 16)}` : `walkin_${crypto.randomBytes(6).toString('hex')}`;
        customerName = targetName;
        customerEmail = targetEmail;
        createdByRole = access.isAdmin ? 'admin' : 'employee';
        assignedToEmail = caller.email;
        assignedToName = access.employeeRecord?.fullName || caller.name || caller.email;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const sla = SERVER_SLA_MINUTES[priority];
      const firstResponseDueAt = new Date(nowMs + sla.firstResponseMins * 60_000).toISOString();
      const resolutionDueAt = new Date(nowMs + sla.resolutionMins * 60_000).toISOString();

      const ticketId = `tkt_${crypto.randomBytes(8).toString('hex')}`;
      const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase().slice(-5)}${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const actorName = onBehalf
        ? access.employeeRecord?.fullName || caller.name || caller.email
        : customerName;

      const initialMessage: ServerSupportMessage = {
        messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
        senderId: caller.uid,
        senderName: actorName,
        senderEmail: caller.email,
        senderRole: createdByRole,
        body: description,
        isInternal: false,
        createdAt: nowIso,
      };

      const newTicket: ServerSupportTicket = {
        ticketId,
        ticketNumber,
        customerId,
        customerName,
        customerEmail,
        customerPhone,
        category,
        priority,
        status: onBehalf ? 'in_progress' : 'open',
        subject,
        description,
        referenceType,
        referenceId,
        referenceLabel,
        createdByRole,
        assignedToEmail,
        assignedToName,
        firstResponseDueAt,
        firstRespondedAt: onBehalf ? nowIso : null,
        resolutionDueAt,
        resolvedAt: null,
        closedAt: null,
        slaBreachReason: '',
        escalationReason: '',
        resolutionSummary: '',
        reopenCount: 0,
        customerRating: null,
        customerFeedback: '',
        messages: [initialMessage],
        auditLog: [
          {
            at: nowIso,
            actorName,
            actorRole: createdByRole,
            action: onBehalf ? 'Ticket raised on behalf of customer' : 'Ticket raised',
            note: `${category} · Priority ${priority.toUpperCase()} · First response SLA ${sla.firstResponseMins}m / Resolution SLA ${sla.resolutionMins}m`,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const tickets = readSupportTickets();
      tickets.unshift(newTicket);
      writeSupportTickets(tickets);

      res.status(201).json({
        ticket: access.isEmployee || access.isAdmin ? newTicket : sanitizeTicketForCustomer(newTicket),
      });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  // POST /api/support/tickets/:ticketId/messages
  app.post('/api/support/tickets/:ticketId/messages', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const ticketId = String(req.params.ticketId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(ticketId)) {
        res.status(400).json({ error: 'Invalid ticket ID.' });
        return;
      }

      const bodyObj = (req.body || {}) as { body?: string; isInternal?: boolean };
      const messageText = String(bodyObj.body || '').trim().slice(0, 2000);
      const isInternal = Boolean(bodyObj.isInternal);

      if (messageText.length < 2) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const tickets = readSupportTickets();
      const idx = tickets.findIndex((t) => t.ticketId === ticketId);
      if (idx === -1) {
        res.status(404).json({ error: 'Support ticket not found.' });
        return;
      }

      const ticket = tickets[idx];
      const isStaff = access.isEmployee || access.isAdmin;
      const isOwner = isTicketOwnedByCaller(ticket, caller);

      if (!isStaff && !isOwner) {
        res.status(403).json({ error: 'You do not have permission to access this ticket.' });
        return;
      }
      if (isInternal && !isStaff) {
        res.status(403).json({ error: 'Only support staff can add internal notes.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const senderRole: 'customer' | 'employee' | 'admin' =
        isStaff && !isOwner
          ? access.isAdmin
            ? 'admin'
            : 'employee'
          : isStaff && isInternal
            ? access.isAdmin
              ? 'admin'
              : 'employee'
            : isStaff && ticket.assignedToEmail === caller.email
              ? access.isAdmin
                ? 'admin'
                : 'employee'
              : isOwner
                ? 'customer'
                : access.isAdmin
                  ? 'admin'
                  : 'employee';

      const senderName =
        senderRole === 'customer'
          ? ticket.customerName || caller.name || caller.email
          : access.employeeRecord?.fullName || caller.name || caller.email;

      const msg: ServerSupportMessage = {
        messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
        senderId: caller.uid,
        senderName,
        senderEmail: caller.email,
        senderRole,
        body: messageText,
        isInternal,
        createdAt: nowIso,
      };

      ticket.messages.push(msg);
      ticket.updatedAt = nowIso;

      // Record First Response SLA timestamp when staff sends the first public reply
      if (isStaff && !isInternal && !ticket.firstRespondedAt) {
        ticket.firstRespondedAt = nowIso;
        if (ticket.status === 'open') {
          ticket.status = 'in_progress';
        }
        if (!ticket.assignedToEmail) {
          ticket.assignedToEmail = caller.email;
          ticket.assignedToName = access.employeeRecord?.fullName || caller.name || caller.email;
        }
        ticket.auditLog.push({
          at: nowIso,
          actorName: senderName,
          actorRole: access.isAdmin ? 'admin' : 'employee',
          action: 'First response sent',
          note:
            Date.parse(nowIso) <= Date.parse(ticket.firstResponseDueAt)
              ? 'Met First Response SLA'
              : 'First Response SLA breached',
        });
      } else if (senderRole === 'customer' && ticket.status === 'waiting_customer') {
        ticket.status = 'in_progress';
        ticket.auditLog.push({
          at: nowIso,
          actorName: senderName,
          actorRole: 'customer',
          action: 'Customer replied',
          note: 'Moved back to In Progress',
        });
      } else if (isInternal) {
        ticket.auditLog.push({
          at: nowIso,
          actorName: senderName,
          actorRole: access.isAdmin ? 'admin' : 'employee',
          action: 'Internal staff note added',
          note: messageText.slice(0, 120),
        });
      }

      tickets[idx] = ticket;
      writeSupportTickets(tickets);

      res.json({
        ticket: isStaff ? ticket : sanitizeTicketForCustomer(ticket),
      });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  // PATCH /api/support/tickets/:ticketId (Staff triage/resolve/assign/escalate OR customer reopen/rate)
  app.patch('/api/support/tickets/:ticketId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const ticketId = String(req.params.ticketId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(ticketId)) {
        res.status(400).json({ error: 'Invalid ticket ID.' });
        return;
      }

      const tickets = readSupportTickets();
      const idx = tickets.findIndex((t) => t.ticketId === ticketId);
      if (idx === -1) {
        res.status(404).json({ error: 'Support ticket not found.' });
        return;
      }

      const ticket = tickets[idx];
      const isStaff = access.isEmployee || access.isAdmin;
      const isOwner = isTicketOwnedByCaller(ticket, caller);
      const body = (req.body || {}) as Record<string, unknown>;
      const nowIso = new Date().toISOString();

      if (!isStaff && !isOwner) {
        res.status(403).json({ error: 'You do not have permission to update this ticket.' });
        return;
      }

      // Customer-only actions: reopen resolved ticket or rate satisfaction
      if (!isStaff) {
        const customerReopen = Boolean(body.customerReopen);
        const hasRating = body.customerRating !== undefined && body.customerRating !== null;
        if (!customerReopen && !hasRating) {
          res.status(403).json({ error: 'Only D-Zone support staff can modify ticket status or SLA fields.' });
          return;
        }
        if (customerReopen) {
          if (ticket.status !== 'resolved' && ticket.status !== 'closed') {
            res.status(400).json({ error: 'Only resolved or closed tickets can be reopened.' });
            return;
          }
          const reopenNote = String(body.reopenNote || 'Customer requested further assistance.').trim().slice(0, 400);
          ticket.status = 'open';
          ticket.resolvedAt = null;
          ticket.closedAt = null;
          ticket.reopenCount += 1;
          ticket.updatedAt = nowIso;
          ticket.messages.push({
            messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
            senderId: caller.uid,
            senderName: ticket.customerName || caller.name || caller.email,
            senderEmail: caller.email,
            senderRole: 'customer',
            body: `Reopened ticket: ${reopenNote}`,
            isInternal: false,
            createdAt: nowIso,
          });
          ticket.auditLog.push({
            at: nowIso,
            actorName: ticket.customerName || caller.email,
            actorRole: 'customer',
            action: 'Ticket reopened by customer',
            note: reopenNote,
          });
        }
        if (hasRating) {
          const rating = Number(body.customerRating);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            res.status(400).json({ error: 'Rating must be between 1 and 5.' });
            return;
          }
          ticket.customerRating = rating;
          ticket.customerFeedback = String(body.customerFeedback || '').trim().slice(0, 500);
          ticket.updatedAt = nowIso;
          ticket.auditLog.push({
            at: nowIso,
            actorName: ticket.customerName || caller.email,
            actorRole: 'customer',
            action: `Rated support ${rating}/5`,
            note: ticket.customerFeedback || 'No additional comment',
          });
        }
        tickets[idx] = ticket;
        writeSupportTickets(tickets);
        res.json({ ticket: sanitizeTicketForCustomer(ticket) });
        return;
      }

      // Staff / Admin actions
      const actorName = access.employeeRecord?.fullName || caller.name || caller.email;
      const actorRole: 'employee' | 'admin' = access.isAdmin ? 'admin' : 'employee';

      if (typeof body.assignedToEmail === 'string') {
        const nextEmail = body.assignedToEmail.trim().toLowerCase().slice(0, 160);
        const nextName = String(body.assignedToName || nextEmail).trim().slice(0, 80);
        if (nextEmail !== ticket.assignedToEmail) {
          ticket.assignedToEmail = nextEmail;
          ticket.assignedToName = nextName;
          ticket.auditLog.push({
            at: nowIso,
            actorName,
            actorRole,
            action: nextEmail ? `Assigned to ${nextName}` : 'Unassigned ticket',
            note: nextEmail || 'Returned to unassigned queue',
          });
        }
      }

      if (typeof body.priority === 'string') {
        const nextPriority = body.priority.trim().toLowerCase() as ServerSupportPriority;
        if (!SUPPORT_PRIORITIES.includes(nextPriority)) {
          res.status(400).json({ error: 'Invalid priority value.' });
          return;
        }
        if (nextPriority !== ticket.priority) {
          const prevPriority = ticket.priority;
          ticket.priority = nextPriority;
          const createdMs = Date.parse(ticket.createdAt) || Date.now();
          const newSla = SERVER_SLA_MINUTES[nextPriority];
          ticket.firstResponseDueAt = new Date(
            createdMs + newSla.firstResponseMins * 60_000
          ).toISOString();
          ticket.resolutionDueAt = new Date(
            createdMs + newSla.resolutionMins * 60_000
          ).toISOString();
          ticket.auditLog.push({
            at: nowIso,
            actorName,
            actorRole,
            action: `Priority changed ${prevPriority.toUpperCase()} -> ${nextPriority.toUpperCase()}`,
            note: `SLA updated (${newSla.firstResponseMins}m first response / ${newSla.resolutionMins}m resolution)`,
          });
        }
      }

      if (typeof body.slaBreachReason === 'string') {
        const reason = body.slaBreachReason.trim().slice(0, 400);
        if (reason !== ticket.slaBreachReason) {
          ticket.slaBreachReason = reason;
          ticket.auditLog.push({
            at: nowIso,
            actorName,
            actorRole,
            action: 'SLA violation reason logged',
            note: reason || 'Cleared',
          });
        }
      }

      if (typeof body.escalationReason === 'string') {
        ticket.escalationReason = body.escalationReason.trim().slice(0, 400);
      }

      if (typeof body.resolutionSummary === 'string') {
        ticket.resolutionSummary = body.resolutionSummary.trim().slice(0, 1000);
      }

      if (typeof body.status === 'string') {
        const nextStatus = body.status.trim().toLowerCase() as ServerSupportStatus;
        if (!SUPPORT_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid ticket status.' });
          return;
        }
        if (nextStatus !== ticket.status) {
          const prevStatus = ticket.status;
          ticket.status = nextStatus;

          if (!ticket.firstRespondedAt && nextStatus !== 'open') {
            ticket.firstRespondedAt = nowIso;
          }
          if (!ticket.assignedToEmail && nextStatus !== 'open') {
            ticket.assignedToEmail = caller.email;
            ticket.assignedToName = actorName;
          }
          if (nextStatus === 'resolved') {
            ticket.resolvedAt = nowIso;
            ticket.closedAt = null;
          } else if (nextStatus === 'closed') {
            if (!ticket.resolvedAt) ticket.resolvedAt = nowIso;
            ticket.closedAt = nowIso;
          } else if (prevStatus === 'resolved' || prevStatus === 'closed') {
            ticket.resolvedAt = null;
            ticket.closedAt = null;
            ticket.reopenCount += 1;
          }

          ticket.auditLog.push({
            at: nowIso,
            actorName,
            actorRole,
            action: `Status changed ${prevStatus.replace('_', ' ')} -> ${nextStatus.replace('_', ' ')}`,
            note:
              nextStatus === 'resolved'
                ? ticket.resolutionSummary || 'Marked resolved by support desk'
                : nextStatus === 'escalated'
                  ? ticket.escalationReason || 'Escalated for priority SLA recovery'
                  : '',
          });
        }
      }

      // Allow staff who also owns the ticket to submit rating/reopen if explicitly passed
      if (Boolean(body.customerReopen) && isOwner && (ticket.status === 'resolved' || ticket.status === 'closed')) {
        const reopenNote = String(body.reopenNote || 'Customer requested further assistance.').trim().slice(0, 400);
        ticket.status = 'open';
        ticket.resolvedAt = null;
        ticket.closedAt = null;
        ticket.reopenCount += 1;
        ticket.messages.push({
          messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
          senderId: caller.uid,
          senderName: ticket.customerName || caller.name || caller.email,
          senderEmail: caller.email,
          senderRole: 'customer',
          body: `Reopened ticket: ${reopenNote}`,
          isInternal: false,
          createdAt: nowIso,
        });
        ticket.auditLog.push({
          at: nowIso,
          actorName: ticket.customerName || caller.email,
          actorRole: 'customer',
          action: 'Ticket reopened by customer',
          note: reopenNote,
        });
      }
      if (body.customerRating !== undefined && body.customerRating !== null && isOwner) {
        const rating = Number(body.customerRating);
        if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
          ticket.customerRating = rating;
          ticket.customerFeedback = String(body.customerFeedback || '').trim().slice(0, 500);
        }
      }

      ticket.updatedAt = nowIso;
      tickets[idx] = ticket;
      writeSupportTickets(tickets);

      res.json({ ticket });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`D-Zone server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start D-Zone server:', err);
  process.exit(1);
});

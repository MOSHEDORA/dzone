import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import { spawn } from 'child_process';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getGeminiApiKey,
  getGoogleMapsApiKey,
  getRazorpayConfig,
  serverConfig,
} from './serverConfig.ts';

const __dirname = serverConfig.storage.rootDir;

const FIREBASE_PROJECT_ID = serverConfig.firebase.projectId;
const PRIMARY_ADMIN_EMAIL = serverConfig.access.primaryAdminEmail;
const DATA_DIR = serverConfig.storage.dataDir;
const ACCESS_REGISTRY_PATH = serverConfig.storage.accessRegistryPath;
const PYTHON_SCRIPT_PATH = serverConfig.storage.pythonScriptPath;

const PORT = serverConfig.runtime.port;
const IS_PROD = serverConfig.runtime.isProd;
const IS_VERCEL = serverConfig.runtime.isVercel;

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

const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function getGenAIClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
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

function parseGeminiErrorDetails(error: unknown): {
  code?: number;
  statusText?: string;
  message: string;
} {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const errObj = error as { status?: number; code?: number } | null;
  let code: number | undefined =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : undefined;
  let statusText: string | undefined;
  let message = rawMessage.trim();

  // @google/genai often wraps upstream JSON payloads directly in Error.message
  const jsonStart = rawMessage.indexOf('{');
  const jsonEnd = rawMessage.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart, jsonEnd + 1)) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const inner = parsed.error || parsed;
      if (typeof inner.code === 'number') code = inner.code;
      if (typeof inner.status === 'string') statusText = inner.status;
      if (typeof inner.message === 'string' && inner.message.trim()) {
        message = inner.message.trim();
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }

  return { code, statusText, message };
}

function isTransientGeminiError(error: unknown): boolean {
  const { code, statusText, message } = parseGeminiErrorDetails(error);
  if (code === 503 || code === 502 || code === 504 || code === 429) return true;
  if (
    statusText === 'UNAVAILABLE' ||
    statusText === 'RESOURCE_EXHAUSTED' ||
    statusText === 'DEADLINE_EXCEEDED' ||
    statusText === 'INTERNAL'
  ) {
    return true;
  }
  return /high demand|temporarily unavailable|overloaded|try again later|rate limit|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    message
  );
}

function formatCleanGeminiError(error: unknown): { status: number; message: string } {
  const { code, statusText, message } = parseGeminiErrorDetails(error);
  if (
    code === 403 ||
    statusText === 'PERMISSION_DENIED' ||
    /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)
  ) {
    return {
      status: 403,
      message:
        'AI API key is invalid or unauthorized. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(message)) {
    return {
      status: 503,
      message:
        'AI service is not configured yet. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (
    code === 503 ||
    statusText === 'UNAVAILABLE' ||
    /high demand|overloaded|temporarily unavailable/i.test(message)
  ) {
    return {
      status: 503,
      message:
        'The AI model is experiencing a temporary spike in demand. Please retry in a few seconds.',
    };
  }
  if (code === 429 || statusText === 'RESOURCE_EXHAUSTED' || /quota|rate limit/i.test(message)) {
    return {
      status: 429,
      message:
        'AI rate limit reached. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
    };
  }
  const safeStatus = typeof code === 'number' && code >= 400 && code < 600 ? code : 500;
  return {
    status: safeStatus,
    message: message || 'Unable to reach AI Agent right now. Please try again.',
  };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
): Promise<Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>> {
  const primaryModel = params.model || GEMINI_PRIMARY_MODEL;
  const fallbackConfig = params.config ? { ...params.config } : undefined;
  if (fallbackConfig && 'thinkingConfig' in fallbackConfig) {
    delete (fallbackConfig as { thinkingConfig?: unknown }).thinkingConfig;
  }

  const attempts: Array<{
    model: string;
    config: typeof params.config;
    delayBeforeMs: number;
  }> = [
    { model: primaryModel, config: params.config, delayBeforeMs: 0 },
    { model: primaryModel, config: params.config, delayBeforeMs: 750 + Math.floor(Math.random() * 350) },
    { model: primaryModel, config: params.config, delayBeforeMs: 1700 + Math.floor(Math.random() * 450) },
  ];

  if (primaryModel !== GEMINI_FALLBACK_MODEL) {
    attempts.push(
      { model: GEMINI_FALLBACK_MODEL, config: fallbackConfig, delayBeforeMs: 200 },
      {
        model: GEMINI_FALLBACK_MODEL,
        config: fallbackConfig,
        delayBeforeMs: 1200 + Math.floor(Math.random() * 400),
      }
    );
  }

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayBeforeMs > 0) {
      await sleepMs(attempt.delayBeforeMs);
    }
    try {
      return await ai.models.generateContent({
        ...params,
        model: attempt.model,
        ...(attempt.config ? { config: attempt.config } : {}),
      });
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastError;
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
        adminEmails: [...serverConfig.access.seedAdminEmails],
        employees: [],
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(ACCESS_REGISTRY_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const parsed = JSON.parse(fs.readFileSync(ACCESS_REGISTRY_PATH, 'utf8')) as Partial<AccessRegistry>;
    const adminSet = new Set<string>(serverConfig.access.seedAdminEmails);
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
      adminEmails: [...serverConfig.access.seedAdminEmails],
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

let pythonQueue: Promise<unknown> = Promise.resolve();

async function invokeVercelPythonBridge(
  target: 'model' | 'catalog',
  payload: Record<string, unknown>,
  timeoutMs = 25000
): Promise<Record<string, unknown>> {
  const trustedHost = (
    process.env.VERCEL_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    ''
  ).trim();
  const baseOrigin = trustedHost
    ? `https://${trustedHost.replace(/^https?:\/\//i, '')}`
    : serverConfig.runtime.appUrl;

  if (!baseOrigin || !/^https?:\/\//i.test(baseOrigin)) {
    throw new Error('Vercel Python bridge origin is not configured.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-dzone-py-secret': serverConfig.access.internalPyBridgeSecret,
    };
    const bypassSecret = (process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '').trim();
    if (bypassSecret) {
      headers['x-vercel-protection-bypass'] = bypassSecret;
    }

    const res = await fetch(`${baseOrigin.replace(/\/+$/, '')}/api/py_engine`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target, payload }),
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Python runtime bridge returned non-JSON response (${res.status}).`);
    }
    const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || typeof parsed.error === 'string') {
      throw new Error(String(parsed.error || `Python runtime bridge failed (${res.status}).`));
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

function execPythonProcess(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (IS_VERCEL) {
    return invokeVercelPythonBridge('model', payload, 22000);
  }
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
    }, 18000);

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

// Serialize Python model calls so concurrent auto-training signals never corrupt pymodel_state.json
function runPythonModel(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const run = pythonQueue.then(() => execPythonProcess(payload));
  pythonQueue = run.catch(() => undefined);
  return run;
}

const ROUTE_TO_FEATURE_MAP: Record<string, string> = {
  support: 'customer_support_sla',
  'assisted-orders': 'assisted_medicines_kirana',
  delivery: 'delivery_boy_dispatch',
  reviews: 'reviews_seller_score',
  sellers: 'reviews_seller_score',
  returns: 'refunds_replacements',
  orders: 'cancellations_auto_reply',
  agent: 'conversational_agent',
  'geo-dispatch': 'geo_vendor_dispatch',
  kyc: 'vendor_kyc_verification',
};

function resolveFeatureKeyFromApiPath(apiPath: string): string {
  const segs = apiPath.split('/').filter(Boolean);
  const first = (segs[0] || '').toLowerCase();
  if (!first) return 'general_feature';
  if (ROUTE_TO_FEATURE_MAP[first]) return ROUTE_TO_FEATURE_MAP[first];
  return `api_${first.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'custom'}`;
}

function buildSafeFeatureEventSummary(
  method: string,
  normalizedEndpoint: string,
  body: unknown
): { text: string; category?: string; rating?: number } {
  const rec = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const safeParts: string[] = [method.toUpperCase(), normalizedEndpoint];
  const allowKeys = [
    'stage',
    'status',
    'type',
    'desk',
    'category',
    'priority',
    'reasonCategory',
    'orderOutcome',
    'sourceType',
    'mode',
    'productTitle',
    'title',
    'subject',
  ];

  for (const key of allowKeys) {
    const val = rec[key];
    if (typeof val === 'string') {
      const clean = val.replace(/\S+@\S+\.\S+/g, '').trim().slice(0, 80);
      if (clean) safeParts.push(`${key}:${clean}`);
    }
  }

  const category = typeof rec.category === 'string' ? rec.category.trim().slice(0, 80) : undefined;
  const rating =
    typeof rec.rating === 'number' && Number.isFinite(rec.rating) ? rec.rating : undefined;

  return {
    text: safeParts.join(' ').slice(0, 420),
    category,
    rating,
  };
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

export async function createServerApp(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Backend health & cold-start wake-up endpoint (no secrets exposed)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      backend: 'node-express',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
    });
  });

  // Universal Automatic Feature Auto-Training Hook:
  // Captures safe, non-PII operational telemetry from EVERY existing & future /api/* mutation
  // so any newly added feature automatically registers and trains the internal Python ML engine.
  app.use('/api', (req: Request, res: Response, next) => {
    const method = req.method.toUpperCase();
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      next();
      return;
    }
    const subPath = (req.path || '').trim();
    if (subPath.startsWith('/pymodel') || subPath.startsWith('/access')) {
      next();
      return;
    }

    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      const featureKey = resolveFeatureKeyFromApiPath(subPath);
      const normalizedEndpoint = `/api${subPath.replace(/\/[A-Za-z0-9_-]{12,}/g, '/:id')}`;
      const summary = buildSafeFeatureEventSummary(method, normalizedEndpoint, req.body);
      void runPythonModel({
        action: 'train',
        eventType: 'feature_event',
        featureKey,
        endpoint: `${method} ${normalizedEndpoint}`,
        actionName: `${featureKey}:${method.toLowerCase()}`,
        text: summary.text,
        category: summary.category || '',
        rating: summary.rating,
      }).catch(() => {
        // Non-blocking background training hook
      });
    });

    next();
  });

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
        featureKey?: string;
        rating?: number;
        userLabel?: string;
      };
      const eventType = String(body?.eventType || '').trim().toLowerCase();
      if (!['search', 'suggestion', 'feedback', 'activity', 'feature_event'].includes(eventType)) {
        res.status(400).json({ error: 'Invalid signal event type.' });
        return;
      }

      const rawFeatureKey =
        typeof body.featureKey === 'string'
          ? body.featureKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48)
          : '';

      const result = await runPythonModel({
        action: 'train',
        eventType,
        text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
        category: typeof body.category === 'string' ? body.category.slice(0, 80) : '',
        actionName: typeof body.action === 'string' ? body.action.slice(0, 60) : '',
        featureKey: rawFeatureKey,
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

  // 9B. Full-App Feature Scan & Retrain (Admin & Employee ONLY)
  app.post('/api/pymodel/sync-features', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Restricted to authorized Admin and Employee accounts.' });
        return;
      }

      const synced = await runPythonModel({
        action: 'sync_features',
        force: true,
      });
      res.json(synced);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sync app features.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 500;
      res.status(code).json({ error: msg });
    }
  });

  // 9C. Python Quick-Apply Agent for Service Suppliers (Available to all signed-in applicants)
  app.post('/api/pymodel/service-apply-agent', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as {
        prompt?: string;
        userName?: string;
        currentCity?: string;
        currentArea?: string;
        currentPostalCode?: string;
      };
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1000) : '';
      if (!prompt) {
        res.status(400).json({
          error:
            'Please describe your service, city, or PIN code (e.g. "Mobile & laptop technician in Hyderabad 500081, 4 years exp").',
        });
        return;
      }

      const pyResult = (await runPythonModel({
        action: 'assist_service_apply',
        prompt,
        userName:
          typeof body.userName === 'string' && body.userName.trim()
            ? body.userName.trim().slice(0, 80)
            : caller.name || '',
        currentCity:
          typeof body.currentCity === 'string' ? body.currentCity.trim().slice(0, 80) : '',
        currentArea:
          typeof body.currentArea === 'string' ? body.currentArea.trim().slice(0, 80) : '',
        currentPostalCode:
          typeof body.currentPostalCode === 'string'
            ? body.currentPostalCode.trim().slice(0, 16)
            : '',
      })) as {
        ok?: boolean;
        reply?: string;
        matchedCategories?: Array<{ category: string; confidence: number }>;
        draft?: {
          city?: string;
          areaName?: string;
          postalCode?: string;
          [key: string]: unknown;
        };
      };

      // Enrich extracted city/PIN with real GPS coordinates if available
      let coords: { lat: number; lng: number; hasCoords: boolean; source: string } | undefined;
      const draftCity = String(pyResult.draft?.city || '').trim();
      const draftArea = String(pyResult.draft?.areaName || '').trim();
      const draftPin = String(pyResult.draft?.postalCode || '').trim();

      if (draftPin || draftCity) {
        const queryStr = [draftArea !== draftCity ? draftArea : '', draftCity, draftPin]
          .filter(Boolean)
          .join(', ');
        const geo = queryStr ? await googleMapsForwardGeocode(queryStr) : null;
        if (geo && !geo.quotaExceeded && (Math.abs(geo.lat) > 0.001 || Math.abs(geo.lng) > 0.001)) {
          coords = {
            lat: geo.lat,
            lng: geo.lng,
            hasCoords: true,
            source: 'google_maps',
          };
          if (pyResult.draft) {
            if (!draftCity && geo.city) pyResult.draft.city = geo.city;
            if (!draftArea && (geo.areaName || geo.city)) {
              pyResult.draft.areaName = geo.areaName || geo.city;
            }
            if (!draftPin && geo.postalCode) pyResult.draft.postalCode = geo.postalCode;
          }
        } else {
          const fallback = resolveGeoCoordinates({
            city: draftCity,
            postalCode: draftPin,
          });
          if (fallback.coordsSource !== 'default') {
            coords = {
              lat: fallback.lat,
              lng: fallback.lng,
              hasCoords: true,
              source: fallback.coordsSource,
            };
          }
        }
      }

      res.json({ ...pyResult, coords });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to run Python apply agent.';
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

      const response = await generateContentWithRetry(ai, {
        model: GEMINI_PRIMARY_MODEL,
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
      const clean = formatCleanGeminiError(error);
      res.status(clean.status).json({ error: clean.message });
    }
  });

  // ==================== CUSTOMER SUPPORT & SLA VIOLATION ENGINE ====================

  const SUPPORT_TICKETS_PATH = path.resolve(DATA_DIR, 'support_tickets.json');
  const SUPPORT_ATTACHMENTS_DIR = path.resolve(DATA_DIR, 'support_attachments');
  const ASSISTED_ORDERS_PATH = path.resolve(DATA_DIR, 'assisted_orders.json');
  if (
    !SUPPORT_TICKETS_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !SUPPORT_ATTACHMENTS_DIR.startsWith(`${DATA_DIR}${path.sep}`) ||
    !ASSISTED_ORDERS_PATH.startsWith(`${DATA_DIR}${path.sep}`)
  ) {
    throw new Error('Invalid support storage paths.');
  }

  const ALLOWED_ATTACHMENT_MIMES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
  };
  const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB per file
  const MAX_ATTACHMENTS_PER_TICKET = 4;

  const SUPPORT_CATEGORIES = [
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
  const ASSISTED_ORDER_STATUSES = [
    'placed',
    'confirmed',
    'packed',
    'out_for_delivery',
    'delivered',
    'cancelled',
  ] as const;

  type ServerSupportPriority = (typeof SUPPORT_PRIORITIES)[number];
  type ServerSupportStatus = (typeof SUPPORT_STATUSES)[number];
  type ServerSupportCategory = (typeof SUPPORT_CATEGORIES)[number];
  type ServerOrderDesk = 'general' | 'medicines' | 'kirana';
  type ServerAssistedOrderStatus = (typeof ASSISTED_ORDER_STATUSES)[number];
  type ServerCallStatus =
    | 'not_required'
    | 'pending_call'
    | 'called_no_answer'
    | 'confirmed'
    | 'cancelled_by_customer';

  const SERVER_SLA_MINUTES: Record<
    ServerSupportPriority,
    { firstResponseMins: number; resolutionMins: number }
  > = {
    urgent: { firstResponseMins: 15, resolutionMins: 120 },
    high: { firstResponseMins: 60, resolutionMins: 360 },
    medium: { firstResponseMins: 240, resolutionMins: 1440 },
    low: { firstResponseMins: 480, resolutionMins: 2880 },
  };

  interface ServerSupportAttachment {
    attachmentId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageFile: string;
    uploadedAt: string;
  }

  interface ServerDeliveryDetails {
    phone: string;
    addressLine: string;
    city: string;
    postalCode: string;
    preferredPayment: 'UPI' | 'CARD' | 'COD';
  }

  interface ServerCallConfirmation {
    status: ServerCallStatus;
    attemptCount: number;
    lastCallAt: string | null;
    confirmedAt: string | null;
    confirmedByName: string;
    callNotes: string;
  }

  interface ServerAssistedOrderItem {
    itemId: string;
    productId?: string;
    title: string;
    brandOrPack: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }

  interface ServerAssistedOrder {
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
    paymentMethod: 'UPI' | 'CARD' | 'COD';
    items: ServerAssistedOrderItem[];
    subtotal: number;
    deliveryFee: number;
    totalAmount: number;
    status: ServerAssistedOrderStatus;
    trackingCode: string;
    fulfillmentNotes: string;
    placedByEmail: string;
    placedByName: string;
    createdAt: string;
    updatedAt: string;
  }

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
    orderDesk?: ServerOrderDesk;
    routedDeskLabel?: string;
    attachments?: ServerSupportAttachment[];
    deliveryDetails?: ServerDeliveryDetails;
    callConfirmation?: ServerCallConfirmation;
    assistedOrder?: ServerAssistedOrder | null;
    messages: ServerSupportMessage[];
    auditLog: ServerSupportAudit[];
    createdAt: string;
    updatedAt: string;
  }

  function readAssistedOrders(): ServerAssistedOrder[] {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (!fs.existsSync(ASSISTED_ORDERS_PATH)) {
        fs.writeFileSync(ASSISTED_ORDERS_PATH, JSON.stringify({ orders: [] }, null, 2), 'utf8');
        return [];
      }
      const parsed = JSON.parse(fs.readFileSync(ASSISTED_ORDERS_PATH, 'utf8')) as {
        orders?: ServerAssistedOrder[];
      };
      return Array.isArray(parsed.orders) ? parsed.orders : [];
    } catch {
      return [];
    }
  }

  function writeAssistedOrders(orders: ServerAssistedOrder[]): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${ASSISTED_ORDERS_PATH}.tmp`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ orders, updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
    fs.renameSync(tmpPath, ASSISTED_ORDERS_PATH);
  }

  function stripAttachmentInternals(ticket: ServerSupportTicket): ServerSupportTicket {
    return {
      ...ticket,
      attachments: (ticket.attachments || []).map(({ storageFile: _s, ...pub }) => ({
        ...pub,
        storageFile: '',
      })),
    };
  }

  function resolveDeskAndSpecialist(
    orderDesk: ServerOrderDesk,
    category: ServerSupportCategory
  ): {
    desk: ServerOrderDesk;
    routedDeskLabel: string;
    assignedToEmail: string;
    assignedToName: string;
  } {
    const effectiveDesk: ServerOrderDesk =
      orderDesk === 'medicines' || category === 'Medicine Prescription Order'
        ? 'medicines'
        : orderDesk === 'kirana' || category === 'Kirana Item List Order'
          ? 'kirana'
          : 'general';

    const routedDeskLabel =
      effectiveDesk === 'medicines'
        ? 'Pharmacy & Medicines Desk'
        : effectiveDesk === 'kirana'
          ? 'Kirana & Groceries Desk'
          : 'General Support Desk';

    if (effectiveDesk === 'general') {
      return { desk: 'general', routedDeskLabel, assignedToEmail: '', assignedToName: '' };
    }

    const reg = readAccessRegistry();
    const activeEmployees = reg.employees.filter((e) => e.status === 'active' && e.email);
    const deskRegex =
      effectiveDesk === 'medicines'
        ? /(pharma|medicine|medical|health|rx|chemist)/i
        : /(kirana|grocer|essential|mart|fresh|pantry)/i;

    const exactSpecialist = activeEmployees.find((e) =>
      deskRegex.test(`${e.roleTitle || ''} ${e.department || ''} ${e.fullName || ''}`)
    );
    const supportSpecialist = activeEmployees.find((e) =>
      /(customer support|operations|logistics)/i.test(`${e.department || ''} ${e.roleTitle || ''}`)
    );
    const chosen = exactSpecialist || supportSpecialist || activeEmployees[0] || null;

    if (chosen) {
      return {
        desk: effectiveDesk,
        routedDeskLabel,
        assignedToEmail: chosen.email.trim().toLowerCase(),
        assignedToName: chosen.fullName || chosen.email,
      };
    }

    const fallbackAdmin = reg.adminEmails[0] || PRIMARY_ADMIN_EMAIL;
    return {
      desk: effectiveDesk,
      routedDeskLabel,
      assignedToEmail: fallbackAdmin,
      assignedToName:
        effectiveDesk === 'medicines'
          ? 'Pharmacy Support Lead'
          : 'Kirana Support Lead',
    };
  }

  function saveUploadedAttachments(rawAttachments: unknown): ServerSupportAttachment[] {
    if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return [];
    fs.mkdirSync(SUPPORT_ATTACHMENTS_DIR, { recursive: true });
    const saved: ServerSupportAttachment[] = [];

    for (const raw of rawAttachments.slice(0, MAX_ATTACHMENTS_PER_TICKET)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as { fileName?: string; mimeType?: string; dataUrl?: string };
      const dataUrl = String(item.dataUrl || '').trim();
      const match = dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        throw new Error('Invalid attachment format. Please upload JPG, PNG, WebP, PDF, or TXT files.');
      }
      const mime = match[1].toLowerCase();
      const ext = ALLOWED_ATTACHMENT_MIMES[mime];
      if (!ext) {
        throw new Error('Unsupported attachment type. Allowed: JPG, PNG, WebP, PDF, or TXT.');
      }
      const base64Clean = match[2].replace(/\s+/g, '');
      const buf = Buffer.from(base64Clean, 'base64');
      if (buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) {
        throw new Error('Each attachment must be under 2 MB.');
      }

      const attachmentId = `att_${crypto.randomBytes(10).toString('hex')}`;
      const storageFile = `${attachmentId}.${ext}`;
      const targetPath = path.resolve(SUPPORT_ATTACHMENTS_DIR, storageFile);
      if (!targetPath.startsWith(`${SUPPORT_ATTACHMENTS_DIR}${path.sep}`)) {
        throw new Error('Unsafe attachment path.');
      }
      fs.writeFileSync(targetPath, buf);

      const safeFileName = String(item.fileName || `list.${ext}`)
        .replace(/[^a-zA-Z0-9._ -]/g, '_')
        .slice(0, 100);

      saved.push({
        attachmentId,
        fileName: safeFileName || `attachment.${ext}`,
        mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
        sizeBytes: buf.length,
        storageFile,
        uploadedAt: new Date().toISOString(),
      });
    }

    return saved;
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
    const clean = stripAttachmentInternals(ticket);
    return {
      ...clean,
      slaBreachReason: '',
      messages: clean.messages.filter((m) => !m.isInternal),
      auditLog: clean.auditLog.filter((a) => !a.action.toLowerCase().includes('internal')),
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
          tickets: allTickets.map(stripAttachmentInternals),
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
      const orderDeskRaw = String(body.orderDesk || 'general').trim().toLowerCase();
      const requestedDesk: ServerOrderDesk =
        orderDeskRaw === 'medicines' || orderDeskRaw === 'kirana' ? orderDeskRaw : 'general';

      let savedAttachments: ServerSupportAttachment[] = [];
      try {
        savedAttachments = saveUploadedAttachments(body.attachments);
      } catch (attErr) {
        res.status(400).json({
          error: attErr instanceof Error ? attErr.message : 'Invalid attachment upload.',
        });
        return;
      }

      const routing = resolveDeskAndSpecialist(requestedDesk, category);

      const rawDeliv =
        body.deliveryDetails && typeof body.deliveryDetails === 'object'
          ? (body.deliveryDetails as Record<string, unknown>)
          : null;
      const paymentRaw = String(rawDeliv?.preferredPayment || 'COD').trim().toUpperCase();
      const preferredPayment: 'UPI' | 'CARD' | 'COD' =
        paymentRaw === 'UPI' || paymentRaw === 'CARD' ? paymentRaw : 'COD';
      const deliveryDetails: ServerDeliveryDetails | undefined =
        routing.desk !== 'general' || rawDeliv
          ? {
              phone: String(rawDeliv?.phone || customerPhone || '').trim().slice(0, 24),
              addressLine: String(rawDeliv?.addressLine || '').trim().slice(0, 200),
              city: String(rawDeliv?.city || '').trim().slice(0, 80),
              postalCode: String(rawDeliv?.postalCode || '').trim().slice(0, 16),
              preferredPayment,
            }
          : undefined;

      let customerId = caller.uid;
      let customerName = caller.name || caller.email.split('@')[0] || 'D-Zone Customer';
      let customerEmail = caller.email;
      let createdByRole: 'customer' | 'employee' | 'admin' = 'customer';
      let assignedToEmail = routing.assignedToEmail;
      let assignedToName = routing.assignedToName;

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
        body:
          savedAttachments.length > 0
            ? `${description}\n\nAttached ${savedAttachments.length} file(s): ${savedAttachments.map((a) => a.fileName).join(', ')}`
            : description,
        isInternal: false,
        createdAt: nowIso,
      };

      const callConfirmation: ServerCallConfirmation = {
        status: routing.desk !== 'general' ? 'pending_call' : 'not_required',
        attemptCount: 0,
        lastCallAt: null,
        confirmedAt: null,
        confirmedByName: '',
        callNotes: '',
      };

      const newTicket: ServerSupportTicket = {
        ticketId,
        ticketNumber,
        customerId,
        customerName,
        customerEmail,
        customerPhone: deliveryDetails?.phone || customerPhone,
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
        orderDesk: routing.desk,
        routedDeskLabel: routing.routedDeskLabel,
        attachments: savedAttachments,
        deliveryDetails,
        callConfirmation,
        assistedOrder: null,
        messages: [initialMessage],
        auditLog: [
          {
            at: nowIso,
            actorName,
            actorRole: createdByRole,
            action:
              routing.desk !== 'general'
                ? `Routed to ${routing.routedDeskLabel}`
                : onBehalf
                  ? 'Ticket raised on behalf of customer'
                  : 'Ticket raised',
            note: `${category} · Priority ${priority.toUpperCase()}${assignedToName ? ` · Assigned to ${assignedToName}` : ''}${savedAttachments.length > 0 ? ` · ${savedAttachments.length} attachment(s)` : ''}`,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const tickets = readSupportTickets();
      tickets.unshift(newTicket);
      writeSupportTickets(tickets);

      // For Kirana orders, immediately notify nearby Kirana vendors (Rapido/Ola first-come-first-served).
      // If no vendor accepts within the timeframe, it auto-escalates to Employee Support & App Team delivery.
      if (routing.desk === 'kirana') {
        try {
          launchGeoBroadcastInternal({
            broadcastType: 'order',
            referenceId: newTicket.ticketId,
            referenceNumber: newTicket.ticketNumber,
            category: 'Groceries & Essentials',
            title: newTicket.subject || 'Kirana Grocery Order',
            itemSummary:
              savedAttachments.length > 0
                ? `${savedAttachments.length} list attachment(s) · ${description.slice(0, 110)}`
                : description.slice(0, 140),
            amount: 0,
            paymentMethod: deliveryDetails?.preferredPayment || 'COD',
            buyerId: newTicket.customerId,
            buyerName: newTicket.customerName,
            buyerPhone: newTicket.customerPhone,
            buyerAddress: deliveryDetails?.addressLine || '',
            buyerCity: deliveryDetails?.city || '',
            buyerPostalCode: deliveryDetails?.postalCode || '',
            existingSupportTicketId: newTicket.ticketId,
            existingSupportTicketNumber: newTicket.ticketNumber,
          });
        } catch {
          // Never fail ticket creation if geo-dispatch is unavailable
        }
      }

      res.status(201).json({
        ticket:
          access.isEmployee || access.isAdmin
            ? stripAttachmentInternals(newTicket)
            : sanitizeTicketForCustomer(newTicket),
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

      res.json({ ticket: stripAttachmentInternals(ticket) });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : 'Unauthorized',
      });
    }
  });

  // GET /api/support/attachments/:attachmentId (Strictly owner or verified staff/admin)
  app.get('/api/support/attachments/:attachmentId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const attachmentId = String(req.params.attachmentId || '').trim();
      if (!/^att_[a-f0-9]{20}$/.test(attachmentId)) {
        res.status(400).json({ error: 'Invalid attachment ID.' });
        return;
      }

      const tickets = readSupportTickets();
      let matchedTicket: ServerSupportTicket | null = null;
      let matchedAttachment: ServerSupportAttachment | null = null;
      for (const t of tickets) {
        const found = (t.attachments || []).find((a) => a.attachmentId === attachmentId);
        if (found) {
          matchedTicket = t;
          matchedAttachment = found;
          break;
        }
      }

      if (!matchedTicket || !matchedAttachment || !matchedAttachment.storageFile) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }

      const isStaff = access.isEmployee || access.isAdmin;
      if (!isStaff && !isTicketOwnedByCaller(matchedTicket, caller)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const filePath = path.resolve(SUPPORT_ATTACHMENTS_DIR, matchedAttachment.storageFile);
      if (!filePath.startsWith(`${SUPPORT_ATTACHMENTS_DIR}${path.sep}`) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Attachment file unavailable.' });
        return;
      }

      res.setHeader('Content-Type', matchedAttachment.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${matchedAttachment.fileName.replace(/"/g, '')}"`
      );
      res.sendFile(filePath);
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // POST /api/support/tickets/:ticketId/call-confirmation (Staff logs call & confirms customer order)
  app.post('/api/support/tickets/:ticketId/call-confirmation', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isEmployee && !access.isAdmin) {
        res.status(403).json({ error: 'Employee or Admin access required.' });
        return;
      }
      const ticketId = String(req.params.ticketId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(ticketId)) {
        res.status(400).json({ error: 'Invalid ticket ID.' });
        return;
      }

      const body = (req.body || {}) as { status?: string; callNotes?: string };
      const nextCallStatus = String(body.status || '').trim() as ServerCallStatus;
      if (
        !['pending_call', 'called_no_answer', 'confirmed', 'cancelled_by_customer'].includes(
          nextCallStatus
        )
      ) {
        res.status(400).json({ error: 'Invalid call confirmation status.' });
        return;
      }

      const tickets = readSupportTickets();
      const idx = tickets.findIndex((t) => t.ticketId === ticketId);
      if (idx === -1) {
        res.status(404).json({ error: 'Support ticket not found.' });
        return;
      }

      const ticket = tickets[idx];
      const nowIso = new Date().toISOString();
      const actorName = access.employeeRecord?.fullName || caller.name || caller.email;
      const actorRole: 'employee' | 'admin' = access.isAdmin ? 'admin' : 'employee';
      const callNotes = String(body.callNotes || '').trim().slice(0, 600);

      const prevCall = ticket.callConfirmation || {
        status: 'pending_call',
        attemptCount: 0,
        lastCallAt: null,
        confirmedAt: null,
        confirmedByName: '',
        callNotes: '',
      };

      const updatedCall: ServerCallConfirmation = {
        status: nextCallStatus,
        attemptCount: prevCall.attemptCount + 1,
        lastCallAt: nowIso,
        confirmedAt: nextCallStatus === 'confirmed' ? nowIso : prevCall.confirmedAt,
        confirmedByName: nextCallStatus === 'confirmed' ? actorName : prevCall.confirmedByName,
        callNotes: callNotes || prevCall.callNotes,
      };

      ticket.callConfirmation = updatedCall;
      if (!ticket.firstRespondedAt) ticket.firstRespondedAt = nowIso;
      if (!ticket.assignedToEmail) {
        ticket.assignedToEmail = caller.email;
        ticket.assignedToName = actorName;
      }
      if (nextCallStatus === 'confirmed' && ticket.status === 'open') {
        ticket.status = 'in_progress';
      } else if (nextCallStatus === 'called_no_answer') {
        ticket.status = 'waiting_customer';
      } else if (nextCallStatus === 'cancelled_by_customer') {
        ticket.status = 'closed';
        ticket.closedAt = nowIso;
      }

      const customerSummaryMsg =
        nextCallStatus === 'confirmed'
          ? `Call confirmed by ${actorName}. ${callNotes || 'Items, quantities, and delivery details verified with you on phone. Placing your order now.'}`
          : nextCallStatus === 'called_no_answer'
            ? `We tried reaching you on ${ticket.customerPhone || 'your phone'} to confirm your list (Attempt #${updatedCall.attemptCount}). ${callNotes || 'Please reply here with a good time to call back.'}`
            : `Order request cancelled per phone call with customer. ${callNotes}`;

      ticket.messages.push({
        messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
        senderId: caller.uid,
        senderName: actorName,
        senderEmail: caller.email,
        senderRole: actorRole,
        body: customerSummaryMsg,
        isInternal: false,
        createdAt: nowIso,
      });

      ticket.auditLog.push({
        at: nowIso,
        actorName,
        actorRole,
        action: `Call confirmation: ${nextCallStatus.replace(/_/g, ' ')}`,
        note: callNotes || `Attempt #${updatedCall.attemptCount}`,
      });
      ticket.updatedAt = nowIso;

      tickets[idx] = ticket;
      writeSupportTickets(tickets);
      res.json({ ticket: stripAttachmentInternals(ticket) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // POST /api/support/tickets/:ticketId/place-order (Support places confirmed Medicine/Kirana order)
  app.post('/api/support/tickets/:ticketId/place-order', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isEmployee && !access.isAdmin) {
        res.status(403).json({ error: 'Employee or Admin access required to place support orders.' });
        return;
      }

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
      if (ticket.callConfirmation?.status !== 'confirmed') {
        res.status(400).json({
          error: 'Please call and mark the customer order confirmed before placing the order.',
        });
        return;
      }
      if (ticket.assistedOrder && ticket.assistedOrder.status !== 'cancelled') {
        res.status(400).json({
          error: `Order ${ticket.assistedOrder.orderNumber} is already placed for this ticket.`,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 30) {
        res.status(400).json({ error: 'Add between 1 and 30 confirmed items before placing the order.' });
        return;
      }

      const cleanItems: ServerAssistedOrderItem[] = [];
      let subtotal = 0;
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object') continue;
        const it = raw as Record<string, unknown>;
        const title = String(it.title || '').trim().slice(0, 120);
        const brandOrPack = String(it.brandOrPack || 'Standard').trim().slice(0, 60);
        const quantity = Math.round(Number(it.quantity));
        const unitPrice = Math.round(Number(it.unitPrice) * 100) / 100;
        const productId = typeof it.productId === 'string' ? it.productId.trim().slice(0, 128) : undefined;
        if (title.length < 2 || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
          res.status(400).json({ error: 'Each item needs a valid name and quantity (1–100).' });
          return;
        }
        if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 250000) {
          res.status(400).json({ error: `Enter a valid unit price for "${title}".` });
          return;
        }
        const lineTotal = Math.round(quantity * unitPrice * 100) / 100;
        subtotal = Math.round((subtotal + lineTotal) * 100) / 100;
        cleanItems.push({
          itemId: `itm_${crypto.randomBytes(5).toString('hex')}`,
          ...(productId ? { productId } : {}),
          title,
          brandOrPack,
          quantity,
          unitPrice,
          lineTotal,
        });
      }

      const deliveryFee = Math.max(0, Math.min(5000, Math.round(Number(body.deliveryFee || 0) * 100) / 100));
      const totalAmount = Math.round((subtotal + deliveryFee) * 100) / 100;
      const shippingAddress = String(
        body.shippingAddress || ticket.deliveryDetails?.addressLine || ''
      )
        .trim()
        .slice(0, 200);
      const shippingCity = String(body.shippingCity || ticket.deliveryDetails?.city || '')
        .trim()
        .slice(0, 80);
      const shippingPostalCode = String(
        body.shippingPostalCode || ticket.deliveryDetails?.postalCode || ''
      )
        .trim()
        .slice(0, 16);
      const customerPhone = String(body.customerPhone || ticket.customerPhone || '')
        .trim()
        .slice(0, 24);
      const paymentRaw = String(body.paymentMethod || ticket.deliveryDetails?.preferredPayment || 'COD')
        .trim()
        .toUpperCase();
      const paymentMethod: 'UPI' | 'CARD' | 'COD' =
        paymentRaw === 'UPI' || paymentRaw === 'CARD' ? paymentRaw : 'COD';
      const fulfillmentNotes = String(body.fulfillmentNotes || '').trim().slice(0, 400);

      if (shippingAddress.length < 4 || shippingCity.length < 2) {
        res.status(400).json({ error: 'Confirmed delivery address and city are required.' });
        return;
      }

      const desk: 'medicines' | 'kirana' =
        ticket.orderDesk === 'medicines' || ticket.category === 'Medicine Prescription Order'
          ? 'medicines'
          : 'kirana';

      const nowIso = new Date().toISOString();
      const actorName = access.employeeRecord?.fullName || caller.name || caller.email;
      const actorRole: 'employee' | 'admin' = access.isAdmin ? 'admin' : 'employee';
      const orderId = `aord_${crypto.randomBytes(8).toString('hex')}`;
      const prefix = desk === 'medicines' ? 'ORD-MED' : 'ORD-KIR';
      const orderNumber = `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const newOrder: ServerAssistedOrder = {
        orderId,
        orderNumber,
        ticketId: ticket.ticketId,
        ticketNumber: ticket.ticketNumber,
        desk,
        customerId: ticket.customerId,
        customerName: ticket.customerName,
        customerEmail: ticket.customerEmail,
        customerPhone,
        shippingAddress,
        shippingCity,
        shippingPostalCode,
        paymentMethod,
        items: cleanItems,
        subtotal,
        deliveryFee,
        totalAmount,
        status: 'confirmed',
        trackingCode: '',
        fulfillmentNotes,
        placedByEmail: caller.email,
        placedByName: actorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const assistedOrders = readAssistedOrders();
      assistedOrders.unshift(newOrder);
      writeAssistedOrders(assistedOrders);

      ticket.assistedOrder = newOrder;
      ticket.referenceType = 'order';
      ticket.referenceId = newOrder.orderId;
      ticket.referenceLabel = `${newOrder.orderNumber} (${cleanItems.length} items · ₹${totalAmount})`;
      ticket.status = 'in_progress';
      ticket.updatedAt = nowIso;

      const itemsListText = cleanItems
        .map((it) => `• ${it.title} (${it.brandOrPack}) x${it.quantity} — ₹${it.lineTotal}`)
        .join('\n');

      ticket.messages.push({
        messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
        senderId: caller.uid,
        senderName: actorName,
        senderEmail: caller.email,
        senderRole: actorRole,
        body: `Order ${newOrder.orderNumber} has been placed on your behalf after phone confirmation!\n\n${itemsListText}\n\nTotal: ₹${totalAmount} (${paymentMethod})\nDeliver to: ${shippingAddress}, ${shippingCity} ${shippingPostalCode}\nYou can track live packing & delivery progress in your Orders tab.`,
        isInternal: false,
        createdAt: nowIso,
      });

      ticket.auditLog.push({
        at: nowIso,
        actorName,
        actorRole,
        action: `Support placed order ${newOrder.orderNumber}`,
        note: `${cleanItems.length} item(s) · ₹${totalAmount} · ${paymentMethod} · Sent to fulfillment`,
      });

      tickets[idx] = ticket;
      writeSupportTickets(tickets);

      // For Kirana assisted orders, also trigger nearby vendor Rapido/Ola dispatch if not already running
      if (desk === 'kirana') {
        try {
          launchGeoBroadcastInternal({
            broadcastType: 'order',
            referenceId: newOrder.orderId,
            referenceNumber: newOrder.orderNumber,
            category: 'Groceries & Essentials',
            title: cleanItems.map((it) => it.title).slice(0, 2).join(', ') || 'Kirana Order',
            itemSummary: `${cleanItems.length} item(s) · ${cleanItems
              .map((it) => `${it.title} x${it.quantity}`)
              .slice(0, 3)
              .join(', ')}`,
            amount: totalAmount,
            paymentMethod,
            buyerId: newOrder.customerId,
            buyerName: newOrder.customerName,
            buyerPhone: newOrder.customerPhone,
            buyerAddress: shippingAddress,
            buyerCity: shippingCity,
            buyerPostalCode: shippingPostalCode,
            existingSupportTicketId: ticket.ticketId,
            existingSupportTicketNumber: ticket.ticketNumber,
          });
        } catch {
          // Non-blocking
        }
      }

      res.status(201).json({
        ticket: stripAttachmentInternals(ticket),
        order: newOrder,
      });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // GET /api/support/assisted-orders?scope=mine|all
  app.get('/api/support/assisted-orders', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'mine').trim().toLowerCase();
      const allOrders = readAssistedOrders().sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );

      if (scope === 'all') {
        if (!access.isEmployee && !access.isAdmin) {
          res.status(403).json({ error: 'Staff access required.' });
          return;
        }
        res.json({ orders: allOrders });
        return;
      }

      const mine = allOrders.filter(
        (o) =>
          o.customerId === caller.uid ||
          (caller.email &&
            caller.emailVerified &&
            o.customerEmail &&
            o.customerEmail.toLowerCase() === caller.email.toLowerCase())
      );
      res.json({ orders: mine });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // PATCH /api/support/assisted-orders/:orderId (Advance fulfillment: confirmed -> packed -> out_for_delivery -> delivered)
  app.patch('/api/support/assisted-orders/:orderId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isEmployee && !access.isAdmin) {
        res.status(403).json({ error: 'Employee or Admin access required.' });
        return;
      }

      const orderId = String(req.params.orderId || '').trim();
      if (!/^aord_[a-f0-9]{16}$/.test(orderId)) {
        res.status(400).json({ error: 'Invalid assisted order ID.' });
        return;
      }

      const assistedOrders = readAssistedOrders();
      const oIdx = assistedOrders.findIndex((o) => o.orderId === orderId);
      if (oIdx === -1) {
        res.status(404).json({ error: 'Assisted order not found.' });
        return;
      }

      const order = assistedOrders[oIdx];
      const body = (req.body || {}) as {
        status?: string;
        trackingCode?: string;
        fulfillmentNotes?: string;
      };
      const nowIso = new Date().toISOString();
      const actorName = access.employeeRecord?.fullName || caller.name || caller.email;
      const actorRole: 'employee' | 'admin' = access.isAdmin ? 'admin' : 'employee';

      if (typeof body.status === 'string') {
        const nextStatus = body.status.trim().toLowerCase() as ServerAssistedOrderStatus;
        if (!ASSISTED_ORDER_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid fulfillment status.' });
          return;
        }
        order.status = nextStatus;
      }
      if (typeof body.trackingCode === 'string') {
        order.trackingCode = body.trackingCode.trim().slice(0, 48);
      }
      if (typeof body.fulfillmentNotes === 'string') {
        order.fulfillmentNotes = body.fulfillmentNotes.trim().slice(0, 400);
      }
      order.updatedAt = nowIso;
      assistedOrders[oIdx] = order;
      writeAssistedOrders(assistedOrders);

      // If an assisted Medicine/Kirana order is marked packed, auto-route to the Delivery Boy queue
      if (order.status === 'packed') {
        upsertDeliveryDispatchRecord({
          sourceType: 'assisted',
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          sellerId: `desk_${order.desk}`,
          storeName:
            order.desk === 'medicines' ? 'D-Zone Pharmacy Desk' : 'D-Zone Kirana & Groceries Desk',
          pickupCity: order.shippingCity || 'Local Hub',
          buyerId: order.customerId,
          buyerName: order.customerName,
          buyerPhone: order.customerPhone,
          shippingAddress: order.shippingAddress,
          shippingCity: order.shippingCity,
          shippingPostalCode: order.shippingPostalCode,
          productId: order.items[0]?.productId || order.orderId,
          productTitle:
            order.items.length === 1
              ? order.items[0].title
              : `${order.items[0]?.title || 'Assisted Order'} + ${order.items.length - 1} more`,
          productImage: '',
          itemSummary: order.items.map((it) => `${it.title} × ${it.quantity}`).join(', '),
          paymentMethod: order.paymentMethod,
          totalAmount: order.totalAmount,
          trackingCode: order.trackingCode,
        });
      }

      // Sync back to linked ticket
      const tickets = readSupportTickets();
      const tIdx = tickets.findIndex((t) => t.ticketId === order.ticketId);
      let updatedTicket: ServerSupportTicket | null = null;
      if (tIdx !== -1) {
        const ticket = tickets[tIdx];
        ticket.assistedOrder = order;
        ticket.updatedAt = nowIso;
        if (order.status === 'delivered') {
          ticket.status = 'resolved';
          ticket.resolvedAt = nowIso;
          ticket.resolutionSummary =
            ticket.resolutionSummary || `Assisted order ${order.orderNumber} delivered to customer.`;
        }
        ticket.messages.push({
          messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
          senderId: caller.uid,
          senderName: actorName,
          senderEmail: caller.email,
          senderRole: actorRole,
          body: `Order ${order.orderNumber} update: ${order.status.replace(/_/g, ' ').toUpperCase()}${order.trackingCode ? ` · Tracking/Delivery Ref: ${order.trackingCode}` : ''}${order.fulfillmentNotes ? ` · ${order.fulfillmentNotes}` : ''}`,
          isInternal: false,
          createdAt: nowIso,
        });
        ticket.auditLog.push({
          at: nowIso,
          actorName,
          actorRole,
          action: `Order ${order.orderNumber} -> ${order.status.replace(/_/g, ' ')}`,
          note: order.trackingCode || order.fulfillmentNotes || '',
        });
        tickets[tIdx] = ticket;
        writeSupportTickets(tickets);
        updatedTicket = stripAttachmentInternals(ticket);
      }

      res.json({ order, ticket: updatedTicket });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // ==================== DELIVERY BOY, CANCELLATIONS, REVIEWS & RETURNS ENGINE ====================

  const DELIVERY_DISPATCHES_PATH = path.resolve(DATA_DIR, 'delivery_dispatches.json');
  const ORDER_CANCELLATIONS_PATH = path.resolve(DATA_DIR, 'order_cancellations.json');
  const CUSTOMER_REVIEWS_PATH = path.resolve(DATA_DIR, 'customer_reviews.json');
  const RETURN_REQUESTS_PATH = path.resolve(DATA_DIR, 'return_requests.json');

  if (
    !DELIVERY_DISPATCHES_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !ORDER_CANCELLATIONS_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !CUSTOMER_REVIEWS_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !RETURN_REQUESTS_PATH.startsWith(`${DATA_DIR}${path.sep}`)
  ) {
    throw new Error('Invalid commerce ops storage paths.');
  }

  type ServerDeliveryStage = 'ready_for_pickup' | 'picked' | 'taken' | 'delivered';
  type ServerDeliverySource = 'marketplace' | 'assisted' | 'replacement' | 'return_pickup';

  interface ServerDeliveryDispatch {
    dispatchId: string;
    sourceType: ServerDeliverySource;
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
    paymentMethod: 'UPI' | 'CARD' | 'COD';
    totalAmount: number;
    stage: ServerDeliveryStage;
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

  interface ServerOrderCancellation {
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

  interface ServerReviewComment {
    commentId: string;
    authorRole: 'auto_system' | 'seller' | 'buyer' | 'support';
    authorName: string;
    body: string;
    isAutoReply: boolean;
    cancellationReasonUsed?: string;
    createdAt: string;
  }

  interface ServerCustomerReview {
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
    comments: ServerReviewComment[];
    createdAt: string;
    updatedAt: string;
  }

  type ServerReturnStatus =
    | 'requested'
    | 'approved'
    | 'pickup_scheduled'
    | 'picked_up'
    | 'replacement_packed'
    | 'replacement_out_for_delivery'
    | 'completed'
    | 'rejected';

  interface ServerReturnRequest {
    requestId: string;
    requestNumber: string;
    type: 'refund' | 'replacement';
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
    status: ServerReturnStatus;
    resolutionNote: string;
    dispatchId: string;
    createdAt: string;
    updatedAt: string;
  }

  const VALID_DELIVERY_STAGES: readonly ServerDeliveryStage[] = [
    'ready_for_pickup',
    'picked',
    'taken',
    'delivered',
  ];
  const VALID_DELIVERY_SOURCES: readonly ServerDeliverySource[] = [
    'marketplace',
    'assisted',
    'replacement',
    'return_pickup',
  ];
  const VALID_RETURN_STATUSES: readonly ServerReturnStatus[] = [
    'requested',
    'approved',
    'pickup_scheduled',
    'picked_up',
    'replacement_packed',
    'replacement_out_for_delivery',
    'completed',
    'rejected',
  ];

  function readJsonArray<T>(filePath: string): T[] {
    try {
      if (!fs.existsSync(filePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }

  function writeJsonArray<T>(filePath: string, data: T[]): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  function upsertDeliveryDispatchRecord(input: {
    sourceType: ServerDeliverySource;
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
    paymentMethod: 'UPI' | 'CARD' | 'COD';
    totalAmount: number;
    trackingCode?: string;
  }): ServerDeliveryDispatch {
    const dispatches = readJsonArray<ServerDeliveryDispatch>(DELIVERY_DISPATCHES_PATH);
    const nowIso = new Date().toISOString();
    const existingIdx = dispatches.findIndex(
      (d) =>
        d.orderId === input.orderId &&
        d.sourceType === input.sourceType &&
        (input.returnRequestId ? d.returnRequestId === input.returnRequestId : true)
    );
    if (existingIdx !== -1) {
      const existing = dispatches[existingIdx];
      existing.trackingCode =
        (input.trackingCode || existing.trackingCode || '').trim().slice(0, 48);
      existing.updatedAt = nowIso;
      dispatches[existingIdx] = existing;
      writeJsonArray(DELIVERY_DISPATCHES_PATH, dispatches);
      return existing;
    }

    const trackingDefault = `DLV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const created: ServerDeliveryDispatch = {
      dispatchId: `dlv_${crypto.randomBytes(8).toString('hex')}`,
      sourceType: input.sourceType,
      orderId: input.orderId.trim().slice(0, 128),
      orderNumber: input.orderNumber.trim().slice(0, 48),
      ...(input.returnRequestId
        ? { returnRequestId: input.returnRequestId.trim().slice(0, 64) }
        : {}),
      sellerId: input.sellerId.trim().slice(0, 128),
      storeName: input.storeName.trim().slice(0, 100) || 'D-Zone Seller',
      pickupCity: input.pickupCity.trim().slice(0, 80) || 'Seller Hub',
      buyerId: input.buyerId.trim().slice(0, 128),
      buyerName: input.buyerName.trim().slice(0, 80) || 'Customer',
      buyerPhone: input.buyerPhone.trim().slice(0, 24),
      shippingAddress: input.shippingAddress.trim().slice(0, 240),
      shippingCity: input.shippingCity.trim().slice(0, 80),
      shippingPostalCode: input.shippingPostalCode.trim().slice(0, 16),
      productId: input.productId.trim().slice(0, 128),
      productTitle: input.productTitle.trim().slice(0, 160),
      productImage: input.productImage.trim().slice(0, 500),
      itemSummary: input.itemSummary.trim().slice(0, 240),
      paymentMethod:
        input.paymentMethod === 'CARD' || input.paymentMethod === 'COD'
          ? input.paymentMethod
          : 'UPI',
      totalAmount: Math.max(0, Math.round(Number(input.totalAmount) || 0)),
      stage: 'ready_for_pickup',
      trackingCode: (input.trackingCode || trackingDefault).trim().slice(0, 48),
      deliveryBoyEmail: '',
      deliveryBoyName: '',
      packedAt: nowIso,
      pickedAt: null,
      takenAt: null,
      deliveredAt: null,
      deliveryNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    dispatches.unshift(created);
    writeJsonArray(DELIVERY_DISPATCHES_PATH, dispatches);
    return created;
  }

  function computeSellerScoresMap() {
    const reviews = readJsonArray<ServerCustomerReview>(CUSTOMER_REVIEWS_PATH);
    const cancellations = readJsonArray<ServerOrderCancellation>(ORDER_CANCELLATIONS_PATH);

    const sellerIds = new Set<string>();
    const storeNames: Record<string, string> = {};
    for (const r of reviews) {
      sellerIds.add(r.sellerId);
      if (r.storeName) storeNames[r.sellerId] = r.storeName;
    }
    for (const c of cancellations) {
      sellerIds.add(c.sellerId);
      if (c.storeName && !storeNames[c.sellerId]) storeNames[c.sellerId] = c.storeName;
    }

    const result: Record<
      string,
      {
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
    > = {};

    for (const sid of sellerIds) {
      const sellerReviews = reviews.filter((r) => r.sellerId === sid);
      const sellerCancelledCount = cancellations.filter(
        (c) => c.sellerId === sid && c.cancelledBy === 'seller'
      ).length;
      const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let sum = 0;
      let positiveReviews = 0;
      for (const r of sellerReviews) {
        const star = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
        breakdown[star] += 1;
        sum += star;
        if (star >= 4) positiveReviews += 1;
      }
      const totalReviews = sellerReviews.length;
      const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(2)) : 0;
      const positiveRate =
        totalReviews > 0 ? Math.round((positiveReviews / totalReviews) * 100) : 0;
      // Transparent score out of 100 directly driven by customer reviews (minus minor penalty for repeated seller cancellations)
      const baseScore = totalReviews > 0 ? Math.round((averageRating / 5) * 100) : 0;
      const cancelPenalty = totalReviews > 0 ? Math.min(15, sellerCancelledCount * 3) : 0;
      const sellerScore = totalReviews > 0 ? Math.max(0, Math.min(100, baseScore - cancelPenalty)) : 0;
      const tier =
        totalReviews === 0
          ? 'New Seller'
          : sellerScore >= 90
            ? 'Top Rated'
            : sellerScore >= 75
              ? 'Trusted Seller'
              : sellerScore >= 60
                ? 'Growing Seller'
                : 'Needs Attention';

      result[sid] = {
        sellerId: sid,
        storeName: storeNames[sid] || 'D-Zone Seller',
        averageRating,
        totalReviews,
        positiveReviews,
        positiveRate,
        sellerScore,
        tier,
        ratingBreakdown: breakdown,
        sellerCancelledCount,
      };
    }

    return result;
  }

  // 1. POST /api/delivery/dispatch (Seller packs order or Staff queues packed order for Delivery Boy)
  app.post('/api/delivery/dispatch', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const body = (req.body || {}) as Partial<ServerDeliveryDispatch>;

      const orderId = String(body.orderId || '').trim();
      const sellerId = String(body.sellerId || '').trim();
      const buyerId = String(body.buyerId || '').trim();
      if (!orderId || !sellerId || !buyerId) {
        res.status(400).json({ error: 'orderId, sellerId, and buyerId are required.' });
        return;
      }

      const isStaff = access.isEmployee || access.isAdmin;
      if (!isStaff && caller.uid !== sellerId) {
        res.status(403).json({ error: 'Only the order seller or D-Zone staff can dispatch to Delivery Boy.' });
        return;
      }

      const rawSource = String(body.sourceType || 'marketplace').trim() as ServerDeliverySource;
      const sourceType: ServerDeliverySource = VALID_DELIVERY_SOURCES.includes(rawSource)
        ? rawSource
        : 'marketplace';

      const dispatch = upsertDeliveryDispatchRecord({
        sourceType,
        orderId,
        orderNumber: String(body.orderNumber || orderId),
        returnRequestId: body.returnRequestId ? String(body.returnRequestId) : undefined,
        sellerId,
        storeName: String(body.storeName || 'D-Zone Seller'),
        pickupCity: String(body.pickupCity || body.shippingCity || 'Seller Hub'),
        buyerId,
        buyerName: String(body.buyerName || 'Customer'),
        buyerPhone: String(body.buyerPhone || ''),
        shippingAddress: String(body.shippingAddress || ''),
        shippingCity: String(body.shippingCity || ''),
        shippingPostalCode: String(body.shippingPostalCode || ''),
        productId: String(body.productId || ''),
        productTitle: String(body.productTitle || 'Order Package'),
        productImage: String(body.productImage || ''),
        itemSummary: String(body.itemSummary || body.productTitle || 'Packed item'),
        paymentMethod:
          body.paymentMethod === 'CARD' || body.paymentMethod === 'COD'
            ? body.paymentMethod
            : 'UPI',
        totalAmount: Number(body.totalAmount) || 0,
        trackingCode: typeof body.trackingCode === 'string' ? body.trackingCode : '',
      });

      res.status(201).json({ dispatch });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 2. GET /api/delivery/dispatches?scope=all|seller|buyer
  app.get('/api/delivery/dispatches', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'buyer').trim().toLowerCase();
      const dispatches = readJsonArray<ServerDeliveryDispatch>(DELIVERY_DISPATCHES_PATH).sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );

      if (scope === 'all') {
        const isDeliverySupplier = isAuthorizedDeliveryPartner(caller.uid);
        if (!access.isEmployee && !access.isAdmin && !isDeliverySupplier) {
          res.status(403).json({
            error:
              'Delivery Boy access requires an authorized Employee/Admin account or a Service Supplier with submitted Government Proof.',
          });
          return;
        }
        res.json({ dispatches });
        return;
      }

      if (scope === 'seller') {
        res.json({
          dispatches: dispatches.filter((d) => d.sellerId === caller.uid),
        });
        return;
      }

      res.json({
        dispatches: dispatches.filter((d) => d.buyerId === caller.uid),
      });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 3. PATCH /api/delivery/dispatches/:dispatchId (Employee / Verified Service Supplier Delivery Boy advances: picked -> taken -> delivered)
  app.patch('/api/delivery/dispatches/:dispatchId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const isDeliverySupplier = isAuthorizedDeliveryPartner(caller.uid);
      if (!access.isEmployee && !access.isAdmin && !isDeliverySupplier) {
        res.status(403).json({
          error:
            'Only authorized Employees, Admins, or Government-Proof verified Service Suppliers can update delivery stages.',
        });
        return;
      }

      const dispatchId = String(req.params.dispatchId || '').trim();
      if (!/^dlv_[a-f0-9]{16}$/.test(dispatchId)) {
        res.status(400).json({ error: 'Invalid dispatch ID.' });
        return;
      }

      const body = (req.body || {}) as {
        stage?: string;
        deliveryNote?: string;
        trackingCode?: string;
      };
      const nextStage = String(body.stage || '').trim().toLowerCase() as ServerDeliveryStage;
      if (!VALID_DELIVERY_STAGES.includes(nextStage)) {
        res.status(400).json({ error: 'Invalid delivery stage.' });
        return;
      }

      const dispatches = readJsonArray<ServerDeliveryDispatch>(DELIVERY_DISPATCHES_PATH);
      const idx = dispatches.findIndex((d) => d.dispatchId === dispatchId);
      if (idx === -1) {
        res.status(404).json({ error: 'Delivery shipment not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const riderName = access.employeeRecord?.fullName || caller.name || caller.email;
      const rec = dispatches[idx];

      rec.stage = nextStage;
      rec.deliveryBoyEmail = caller.email;
      rec.deliveryBoyName = riderName;
      if (typeof body.deliveryNote === 'string') {
        rec.deliveryNote = body.deliveryNote.trim().slice(0, 240);
      }
      if (typeof body.trackingCode === 'string' && body.trackingCode.trim()) {
        rec.trackingCode = body.trackingCode.trim().slice(0, 48);
      }
      if (nextStage === 'picked' && !rec.pickedAt) rec.pickedAt = nowIso;
      if (nextStage === 'taken') {
        if (!rec.pickedAt) rec.pickedAt = nowIso;
        if (!rec.takenAt) rec.takenAt = nowIso;
      }
      if (nextStage === 'delivered') {
        if (!rec.pickedAt) rec.pickedAt = nowIso;
        if (!rec.takenAt) rec.takenAt = nowIso;
        rec.deliveredAt = nowIso;
      }
      rec.updatedAt = nowIso;
      dispatches[idx] = rec;
      writeJsonArray(DELIVERY_DISPATCHES_PATH, dispatches);

      // Auto-sync Assisted Medicine/Kirana orders & linked Support Tickets
      if (rec.sourceType === 'assisted') {
        const assistedOrders = readAssistedOrders();
        const aIdx = assistedOrders.findIndex((o) => o.orderId === rec.orderId);
        if (aIdx !== -1) {
          const aOrder = assistedOrders[aIdx];
          if (nextStage === 'taken') aOrder.status = 'out_for_delivery';
          if (nextStage === 'delivered') aOrder.status = 'delivered';
          aOrder.trackingCode = rec.trackingCode || aOrder.trackingCode;
          aOrder.fulfillmentNotes =
            rec.deliveryNote ||
            (nextStage === 'delivered'
              ? `Delivered by ${riderName}`
              : nextStage === 'taken'
                ? `Taken for delivery by ${riderName}`
                : `Picked up by ${riderName}`);
          aOrder.updatedAt = nowIso;
          assistedOrders[aIdx] = aOrder;
          writeAssistedOrders(assistedOrders);

          const tickets = readSupportTickets();
          const tIdx = tickets.findIndex((t) => t.ticketId === aOrder.ticketId);
          if (tIdx !== -1) {
            const ticket = tickets[tIdx];
            ticket.assistedOrder = aOrder;
            ticket.updatedAt = nowIso;
            if (nextStage === 'delivered') {
              ticket.status = 'resolved';
              ticket.resolvedAt = nowIso;
              ticket.resolutionSummary =
                ticket.resolutionSummary ||
                `Order ${aOrder.orderNumber} delivered by ${riderName}.`;
            }
            ticket.messages.push({
              messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
              senderId: caller.uid,
              senderName: riderName,
              senderEmail: caller.email,
              senderRole: access.isAdmin ? 'admin' : 'employee',
              body: `Delivery update for ${aOrder.orderNumber}: ${
                nextStage === 'picked'
                  ? 'Picked up by delivery partner'
                  : nextStage === 'taken'
                    ? 'Taken out for delivery'
                    : 'Delivered to customer'
              }${rec.deliveryNote ? ` · ${rec.deliveryNote}` : ''}`,
              isInternal: false,
              createdAt: nowIso,
            });
            tickets[tIdx] = ticket;
            writeSupportTickets(tickets);
          }
        }
      }

      // Auto-sync Refund Pickup / Replacement Delivery requests
      if (
        (rec.sourceType === 'replacement' || rec.sourceType === 'return_pickup') &&
        rec.returnRequestId
      ) {
        const returns = readJsonArray<ServerReturnRequest>(RETURN_REQUESTS_PATH);
        const rIdx = returns.findIndex((r) => r.requestId === rec.returnRequestId);
        if (rIdx !== -1) {
          const reqItem = returns[rIdx];
          if (rec.sourceType === 'return_pickup') {
            if (nextStage === 'picked' || nextStage === 'taken') reqItem.status = 'picked_up';
            if (nextStage === 'delivered') {
              reqItem.status = reqItem.type === 'refund' ? 'completed' : 'picked_up';
              reqItem.resolutionNote =
                rec.deliveryNote ||
                (reqItem.type === 'refund'
                  ? `Return picked up & handed back by ${riderName}. Refund completed.`
                  : `Return item picked up by ${riderName}. Ready for replacement pack.`);
            }
          } else if (rec.sourceType === 'replacement') {
            if (nextStage === 'picked' || nextStage === 'taken') {
              reqItem.status = 'replacement_out_for_delivery';
            }
            if (nextStage === 'delivered') {
              reqItem.status = 'completed';
              reqItem.resolutionNote =
                rec.deliveryNote || `Replacement item delivered to customer by ${riderName}.`;
            }
          }
          reqItem.updatedAt = nowIso;
          returns[rIdx] = reqItem;
          writeJsonArray(RETURN_REQUESTS_PATH, returns);
        }
      }

      res.json({ dispatch: rec });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 4. POST /api/orders/cancellations (Mandatory reason recorded by Buyer or Seller on Cancel)
  app.post('/api/orders/cancellations', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const body = (req.body || {}) as Partial<ServerOrderCancellation>;

      const orderId = String(body.orderId || '').trim();
      const sellerId = String(body.sellerId || '').trim();
      const buyerId = String(body.buyerId || '').trim();
      const cancelledBy = body.cancelledBy === 'seller' ? 'seller' : 'buyer';
      const reasonCategory = String(body.reasonCategory || '').trim().slice(0, 100);
      const reasonDetail = String(body.reasonDetail || '').trim().slice(0, 320);

      if (!orderId || !sellerId || !buyerId) {
        res.status(400).json({ error: 'orderId, sellerId, and buyerId are required.' });
        return;
      }
      if (reasonCategory.length < 2 || reasonDetail.length < 4) {
        res.status(400).json({
          error: 'Please choose a cancellation reason and provide a short explanation.',
        });
        return;
      }

      if (cancelledBy === 'buyer' && caller.uid !== buyerId && !access.isAdmin) {
        res.status(403).json({ error: 'You can only record cancellations for your own orders.' });
        return;
      }
      if (cancelledBy === 'seller' && caller.uid !== sellerId && !access.isAdmin) {
        res.status(403).json({ error: 'Only the seller of this order can record a seller cancellation.' });
        return;
      }

      const cancellations = readJsonArray<ServerOrderCancellation>(ORDER_CANCELLATIONS_PATH);
      const nowIso = new Date().toISOString();
      const existingIdx = cancellations.findIndex((c) => c.orderId === orderId);
      const record: ServerOrderCancellation = {
        cancellationId:
          existingIdx !== -1
            ? cancellations[existingIdx].cancellationId
            : `cnl_${crypto.randomBytes(8).toString('hex')}`,
        orderId,
        orderNumber: String(body.orderNumber || orderId).trim().slice(0, 48),
        productId: String(body.productId || '').trim().slice(0, 128),
        productTitle: String(body.productTitle || 'Order Item').trim().slice(0, 140),
        sellerId,
        storeName: String(body.storeName || 'D-Zone Seller').trim().slice(0, 100),
        buyerId,
        buyerName: String(body.buyerName || caller.name || 'Customer').trim().slice(0, 80),
        cancelledBy,
        reasonCategory,
        reasonDetail,
        cancelledAt: nowIso,
      };

      if (existingIdx !== -1) {
        cancellations[existingIdx] = record;
      } else {
        cancellations.unshift(record);
      }
      writeJsonArray(ORDER_CANCELLATIONS_PATH, cancellations);

      res.status(201).json({ cancellation: record });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 5. GET /api/orders/cancellations?scope=buyer|seller|all
  app.get('/api/orders/cancellations', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'buyer').trim().toLowerCase();
      const list = readJsonArray<ServerOrderCancellation>(ORDER_CANCELLATIONS_PATH);

      if (scope === 'all') {
        if (!access.isEmployee && !access.isAdmin) {
          res.status(403).json({ error: 'Staff access required.' });
          return;
        }
        res.json({ cancellations: list });
        return;
      }

      if (scope === 'seller') {
        res.json({ cancellations: list.filter((c) => c.sellerId === caller.uid) });
        return;
      }

      res.json({ cancellations: list.filter((c) => c.buyerId === caller.uid) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 6. GET /api/reviews?productId=&sellerId=&buyerId= (Public non-PII reviews list)
  app.get('/api/reviews', (req: Request, res: Response) => {
    const productId = String(req.query.productId || '').trim();
    const sellerId = String(req.query.sellerId || '').trim();
    const buyerId = String(req.query.buyerId || '').trim();

    let list = readJsonArray<ServerCustomerReview>(CUSTOMER_REVIEWS_PATH);
    if (productId) list = list.filter((r) => r.productId === productId);
    if (sellerId) list = list.filter((r) => r.sellerId === sellerId);
    if (buyerId) list = list.filter((r) => r.buyerId === buyerId);

    list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    res.json({ reviews: list });
  });

  // 7. POST /api/reviews (Authenticated Buyer writes review; auto-replies with cancellation reason if cancelled!)
  app.post('/api/reviews', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as {
        orderId?: string;
        orderNumber?: string;
        productId?: string;
        productTitle?: string;
        sellerId?: string;
        storeName?: string;
        rating?: number;
        title?: string;
        comment?: string;
        orderOutcome?: 'delivered' | 'cancelled';
      };

      const orderId = String(body.orderId || '').trim();
      const productId = String(body.productId || '').trim();
      const sellerId = String(body.sellerId || '').trim();
      const ratingNum = Math.round(Number(body.rating));
      const title = String(body.title || '').trim().slice(0, 120);
      const comment = String(body.comment || '').trim().slice(0, 1000);

      if (!orderId || !productId || !sellerId) {
        res.status(400).json({ error: 'orderId, productId, and sellerId are required.' });
        return;
      }
      if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
        return;
      }
      if (comment.length < 4) {
        res.status(400).json({ error: 'Please write at least a short review comment.' });
        return;
      }

      const reviews = readJsonArray<ServerCustomerReview>(CUSTOMER_REVIEWS_PATH);
      if (reviews.some((r) => r.orderId === orderId && r.buyerId === caller.uid)) {
        res.status(409).json({ error: 'You have already submitted a review for this order.' });
        return;
      }

      // Look up any recorded cancellation reason for this order (or a cancelled order by this buyer on the same product)
      const cancellations = readJsonArray<ServerOrderCancellation>(ORDER_CANCELLATIONS_PATH);
      const matchedCancel =
        cancellations.find((c) => c.orderId === orderId) ||
        cancellations.find(
          (c) =>
            body.orderOutcome === 'cancelled' &&
            c.buyerId === caller.uid &&
            c.productId === productId
        ) ||
        null;

      const nowIso = new Date().toISOString();
      const storeName =
        String(body.storeName || matchedCancel?.storeName || 'D-Zone Seller').trim().slice(0, 100);
      const orderNumber = String(body.orderNumber || matchedCancel?.orderNumber || orderId)
        .trim()
        .slice(0, 48);
      const effectiveOutcome: 'delivered' | 'cancelled' =
        matchedCancel || body.orderOutcome === 'cancelled' ? 'cancelled' : 'delivered';

      const comments: ServerReviewComment[] = [];
      let fullCancelReason: string | undefined;

      if (matchedCancel) {
        fullCancelReason = `${matchedCancel.reasonCategory}: ${matchedCancel.reasonDetail}`;
        const autoBody =
          matchedCancel.cancelledBy === 'seller'
            ? `Auto-Reply (${storeName}): We sincerely apologize for the cancellation of order ${orderNumber}. Recorded seller cancellation reason — "${fullCancelReason}". Any payment adjustment is automatically processed, and we appreciate your feedback to improve fulfillment reliability.`
            : `Auto-Reply (${storeName}): Thank you for sharing your review on order ${orderNumber}. Our records show this order was cancelled by the customer with reason — "${fullCancelReason}". Please feel free to reorder anytime or contact D-Zone Support if you need help.`;

        comments.push({
          commentId: `rcmt_${crypto.randomBytes(6).toString('hex')}`,
          authorRole: 'auto_system',
          authorName: `${storeName} · Auto-Reply`,
          body: autoBody,
          isAutoReply: true,
          cancellationReasonUsed: fullCancelReason,
          createdAt: nowIso,
        });
      }

      const review: ServerCustomerReview = {
        reviewId: `rev_${crypto.randomBytes(8).toString('hex')}`,
        orderId,
        orderNumber,
        productId,
        productTitle: String(body.productTitle || matchedCancel?.productTitle || 'Product')
          .trim()
          .slice(0, 140),
        sellerId,
        storeName,
        buyerId: caller.uid,
        buyerName: (caller.name || caller.email.split('@')[0] || 'Verified Buyer').slice(0, 80),
        rating: ratingNum,
        title: title || (effectiveOutcome === 'cancelled' ? 'Cancelled Order Feedback' : 'Verified Purchase Review'),
        comment,
        orderOutcome: effectiveOutcome,
        ...(fullCancelReason ? { cancellationReason: fullCancelReason } : {}),
        ...(matchedCancel ? { cancelledBy: matchedCancel.cancelledBy } : {}),
        comments,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      reviews.unshift(review);
      writeJsonArray(CUSTOMER_REVIEWS_PATH, reviews);

      const allScores = computeSellerScoresMap();
      const sellerScore = allScores[sellerId] || {
        sellerId,
        storeName,
        averageRating: ratingNum,
        totalReviews: 1,
        positiveReviews: ratingNum >= 4 ? 1 : 0,
        positiveRate: ratingNum >= 4 ? 100 : 0,
        sellerScore: Math.round((ratingNum / 5) * 100),
        tier: 'Growing Seller' as const,
        ratingBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        sellerCancelledCount: 0,
      };

      res.status(201).json({ review, sellerScore });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 8. POST /api/reviews/:reviewId/reply (Seller or Admin adds reply comment)
  app.post('/api/reviews/:reviewId/reply', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const reviewId = String(req.params.reviewId || '').trim();
      if (!/^rev_[a-f0-9]{16}$/.test(reviewId)) {
        res.status(400).json({ error: 'Invalid review ID.' });
        return;
      }

      const replyBody = String((req.body as { body?: string })?.body || '').trim().slice(0, 600);
      if (replyBody.length < 2) {
        res.status(400).json({ error: 'Please write a reply message.' });
        return;
      }

      const reviews = readJsonArray<ServerCustomerReview>(CUSTOMER_REVIEWS_PATH);
      const idx = reviews.findIndex((r) => r.reviewId === reviewId);
      if (idx === -1) {
        res.status(404).json({ error: 'Review not found.' });
        return;
      }

      const rev = reviews[idx];
      const isSellerOwner = rev.sellerId === caller.uid;
      if (!isSellerOwner && !access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Only the store seller or D-Zone staff can reply to this review.' });
        return;
      }

      const nowIso = new Date().toISOString();
      rev.comments.push({
        commentId: `rcmt_${crypto.randomBytes(6).toString('hex')}`,
        authorRole: isSellerOwner ? 'seller' : 'support',
        authorName: isSellerOwner
          ? rev.storeName
          : `${access.employeeRecord?.fullName || caller.name || 'D-Zone Support'} · Support`,
        body: replyBody,
        isAutoReply: false,
        createdAt: nowIso,
      });
      rev.updatedAt = nowIso;
      reviews[idx] = rev;
      writeJsonArray(CUSTOMER_REVIEWS_PATH, reviews);

      res.json({ review: rev });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 9. GET /api/sellers/scores (Public live seller reputation scores computed from customer reviews)
  app.get('/api/sellers/scores', (_req: Request, res: Response) => {
    res.json({ scores: computeSellerScoresMap() });
  });

  // 10. POST /api/returns (Authenticated Buyer requests a Refund or Replacement order)
  app.post('/api/returns', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as Partial<ServerReturnRequest>;

      const type: 'refund' | 'replacement' =
        body.type === 'replacement' ? 'replacement' : 'refund';
      const orderSource: 'marketplace' | 'assisted' =
        body.orderSource === 'assisted' ? 'assisted' : 'marketplace';
      const orderId = String(body.orderId || '').trim();
      const sellerId = String(body.sellerId || '').trim();
      const reasonCategory = String(body.reasonCategory || '').trim().slice(0, 100);
      const reasonDetail = String(body.reasonDetail || '').trim().slice(0, 400);

      if (!orderId || !sellerId) {
        res.status(400).json({ error: 'orderId and sellerId are required.' });
        return;
      }
      if (reasonCategory.length < 2 || reasonDetail.length < 4) {
        res.status(400).json({ error: 'Please choose a reason and provide details for your request.' });
        return;
      }

      const requests = readJsonArray<ServerReturnRequest>(RETURN_REQUESTS_PATH);
      const duplicate = requests.find(
        (r) =>
          r.orderId === orderId &&
          r.buyerId === caller.uid &&
          r.status !== 'rejected' &&
          r.status !== 'completed'
      );
      if (duplicate) {
        res.status(409).json({
          error: `An active ${duplicate.type} request (${duplicate.requestNumber}) already exists for this order.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const prefix = type === 'refund' ? 'REF' : 'RPL';
      const requestNumber = `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const created: ServerReturnRequest = {
        requestId: `ret_${crypto.randomBytes(8).toString('hex')}`,
        requestNumber,
        type,
        orderSource,
        orderId: orderId.slice(0, 128),
        orderNumber: String(body.orderNumber || orderId).trim().slice(0, 48),
        productId: String(body.productId || orderId).trim().slice(0, 128),
        productTitle: String(body.productTitle || 'Order Item').trim().slice(0, 160),
        productImage: String(body.productImage || '').trim().slice(0, 500),
        size: String(body.size || 'Standard').trim().slice(0, 32),
        replacementSize: String(body.replacementSize || body.size || 'Standard')
          .trim()
          .slice(0, 32),
        quantity: Math.max(1, Math.min(20, Math.floor(Number(body.quantity) || 1))),
        refundAmount: Math.max(0, Math.round(Number(body.refundAmount) || 0)),
        refundMethod: String(body.refundMethod || 'Original Payment Method').trim().slice(0, 80),
        sellerId: sellerId.slice(0, 128),
        storeName: String(body.storeName || 'D-Zone Seller').trim().slice(0, 100),
        buyerId: caller.uid,
        buyerName: String(body.buyerName || caller.name || 'Customer').trim().slice(0, 80),
        buyerPhone: String(body.buyerPhone || '').trim().slice(0, 24),
        shippingAddress: String(body.shippingAddress || '').trim().slice(0, 240),
        shippingCity: String(body.shippingCity || '').trim().slice(0, 80),
        shippingPostalCode: String(body.shippingPostalCode || '').trim().slice(0, 16),
        reasonCategory,
        reasonDetail,
        status: 'requested',
        resolutionNote: '',
        dispatchId: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      requests.unshift(created);
      writeJsonArray(RETURN_REQUESTS_PATH, requests);
      res.status(201).json({ request: created });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 11. GET /api/returns?scope=buyer|seller|all
  app.get('/api/returns', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'buyer').trim().toLowerCase();
      const list = readJsonArray<ServerReturnRequest>(RETURN_REQUESTS_PATH).sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );

      if (scope === 'all') {
        if (!access.isEmployee && !access.isAdmin) {
          res.status(403).json({ error: 'Staff access required.' });
          return;
        }
        res.json({ requests: list });
        return;
      }

      if (scope === 'seller') {
        res.json({ requests: list.filter((r) => r.sellerId === caller.uid) });
        return;
      }

      res.json({ requests: list.filter((r) => r.buyerId === caller.uid) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 12. PATCH /api/returns/:requestId (Seller or Staff approves, schedules pickup, packs replacement -> auto-routes to Delivery Boy!)
  app.patch('/api/returns/:requestId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const requestId = String(req.params.requestId || '').trim();
      if (!/^ret_[a-f0-9]{16}$/.test(requestId)) {
        res.status(400).json({ error: 'Invalid return request ID.' });
        return;
      }

      const body = (req.body || {}) as { status?: string; resolutionNote?: string };
      const nextStatus = String(body.status || '').trim().toLowerCase() as ServerReturnStatus;
      if (!VALID_RETURN_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid refund/replacement status.' });
        return;
      }

      const requests = readJsonArray<ServerReturnRequest>(RETURN_REQUESTS_PATH);
      const idx = requests.findIndex((r) => r.requestId === requestId);
      if (idx === -1) {
        res.status(404).json({ error: 'Refund/replacement request not found.' });
        return;
      }

      const item = requests[idx];
      const isStaff = access.isEmployee || access.isAdmin;
      if (!isStaff && item.sellerId !== caller.uid) {
        res.status(403).json({ error: 'Only the seller or D-Zone staff can update this request.' });
        return;
      }

      const nowIso = new Date().toISOString();
      item.status = nextStatus;
      if (typeof body.resolutionNote === 'string') {
        item.resolutionNote = body.resolutionNote.trim().slice(0, 300);
      }

      let createdDispatch: ServerDeliveryDispatch | null = null;

      // Auto-route to Delivery Boy when pickup is scheduled OR replacement is packed!
      if (nextStatus === 'pickup_scheduled') {
        createdDispatch = upsertDeliveryDispatchRecord({
          sourceType: 'return_pickup',
          orderId: item.orderId,
          orderNumber: `${item.requestNumber} (Pickup)`,
          returnRequestId: item.requestId,
          sellerId: item.sellerId,
          storeName: item.storeName,
          pickupCity: item.shippingCity,
          buyerId: item.buyerId,
          buyerName: item.buyerName,
          buyerPhone: item.buyerPhone,
          shippingAddress: item.shippingAddress,
          shippingCity: item.shippingCity,
          shippingPostalCode: item.shippingPostalCode,
          productId: item.productId,
          productTitle: `Return Pickup · ${item.productTitle}`,
          productImage: item.productImage,
          itemSummary: `${item.type.toUpperCase()} pickup · ${item.size} × ${item.quantity}`,
          paymentMethod: 'UPI',
          totalAmount: item.refundAmount,
        });
        item.dispatchId = createdDispatch.dispatchId;
      } else if (nextStatus === 'replacement_packed') {
        createdDispatch = upsertDeliveryDispatchRecord({
          sourceType: 'replacement',
          orderId: item.orderId,
          orderNumber: item.requestNumber,
          returnRequestId: item.requestId,
          sellerId: item.sellerId,
          storeName: item.storeName,
          pickupCity: item.shippingCity,
          buyerId: item.buyerId,
          buyerName: item.buyerName,
          buyerPhone: item.buyerPhone,
          shippingAddress: item.shippingAddress,
          shippingCity: item.shippingCity,
          shippingPostalCode: item.shippingPostalCode,
          productId: item.productId,
          productTitle: `Replacement · ${item.productTitle}`,
          productImage: item.productImage,
          itemSummary: `Replacement (${item.replacementSize || item.size}) × ${item.quantity}`,
          paymentMethod: 'UPI',
          totalAmount: 0,
        });
        item.dispatchId = createdDispatch.dispatchId;
      }

      item.updatedAt = nowIso;
      requests[idx] = item;
      writeJsonArray(RETURN_REQUESTS_PATH, requests);

      res.json({ request: item, dispatch: createdDispatch });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // ============================================================================
  // GEO-PROXIMITY EXPANDING-RADIUS VENDOR DISPATCH (Services & Product Orders)
  // Notifies nearest online vendors first; if none respond within timeout or all
  // decline, automatically expands radius further (5 km -> 15 km -> 40 km -> 100 km -> All).
  // ============================================================================
  const VENDOR_LOCATIONS_PATH = path.resolve(DATA_DIR, 'vendor_locations.json');
  const VENDOR_BROADCASTS_PATH = path.resolve(DATA_DIR, 'vendor_broadcasts.json');
  if (
    !VENDOR_LOCATIONS_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !VENDOR_BROADCASTS_PATH.startsWith(`${DATA_DIR}${path.sep}`)
  ) {
    throw new Error('Geo-dispatch data paths must stay confined within DATA_DIR.');
  }

  const GEO_RINGS_KM = serverConfig.geoDispatch.ringsKm;
  const DEFAULT_RING_TIMEOUT_SECONDS = serverConfig.geoDispatch.defaultRingTimeoutSeconds;
  const DEFAULT_APP_TEAM_TIMEOUT_SECONDS = serverConfig.geoDispatch.defaultAppTeamTimeoutSeconds;

  interface ServerVendorLocation {
    vendorId: string;
    vendorType: 'seller' | 'service_provider';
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

  interface ServerVendorPing {
    vendorId: string;
    vendorName: string;
    vendorCity: string;
    vendorPostalCode: string;
    distanceKm: number;
    ringIndex: number;
    radiusKm: number;
    notifiedAt: string;
    respondedAt: string | null;
    status: 'pending' | 'accepted' | 'declined' | 'expired';
    declineReason?: string;
  }

  interface ServerEscalationEntry {
    ringIndex: number;
    radiusKm: number;
    radiusLabel: string;
    notifiedCount: number;
    reason: string;
    at: string;
  }

  interface ServerGeoBroadcast {
    broadcastId: string;
    broadcastType: 'order' | 'service';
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
    appTeamEscalateAt: string | null;
    escalatedToAppTeamAt: string | null;
    appTeamStatus: 'none' | 'queued' | 'claimed' | 'out_for_delivery' | 'delivered';
    appTeamAssigneeEmail: string;
    appTeamAssigneeName: string;
    appTeamNote: string;
    supportTicketId: string;
    supportTicketNumber: string;
    deliveryDispatchId: string;
    status: 'searching' | 'accepted' | 'escalated_to_app_team' | 'exhausted' | 'cancelled';
    acceptedByVendorId: string;
    acceptedByName: string;
    acceptedDistanceKm: number | null;
    acceptedRingIndex: number | null;
    pings: ServerVendorPing[];
    escalationLog: ServerEscalationEntry[];
    createdAt: string;
    updatedAt: string;
  }

  // Indian city & PIN-prefix coordinate resolver so real km distances work even without GPS permission
  const INDIA_CITY_COORDS: Record<string, [number, number]> = {
    hyderabad: [17.385, 78.4867],
    secunderabad: [17.4399, 78.4983],
    bengaluru: [12.9716, 77.5946],
    bangalore: [12.9716, 77.5946],
    mumbai: [19.076, 72.8777],
    thane: [19.2183, 72.9781],
    'navi mumbai': [19.033, 73.0297],
    pune: [18.5204, 73.8567],
    delhi: [28.6139, 77.209],
    'new delhi': [28.6139, 77.209],
    noida: [28.5355, 77.391],
    gurugram: [28.4595, 77.0266],
    gurgaon: [28.4595, 77.0266],
    faridabad: [28.4089, 77.3178],
    ghaziabad: [28.6692, 77.4538],
    chennai: [13.0827, 80.2707],
    kolkata: [22.5726, 88.3639],
    ahmedabad: [23.0225, 72.5714],
    surat: [21.1702, 72.8311],
    vadodara: [22.3072, 73.1812],
    jaipur: [26.9124, 75.7873],
    lucknow: [26.8467, 80.9462],
    kanpur: [26.4499, 80.3319],
    indore: [22.7196, 75.8577],
    bhopal: [23.2599, 77.4126],
    nagpur: [21.1458, 79.0882],
    visakhapatnam: [17.6868, 83.2185],
    vizag: [17.6868, 83.2185],
    vijayawada: [16.5062, 80.648],
    guntur: [16.3067, 80.4365],
    tirupati: [13.6288, 79.4192],
    warangal: [17.9689, 79.5941],
    karimnagar: [18.4386, 79.1288],
    khammam: [17.2473, 80.1514],
    nizamabad: [18.6725, 78.0941],
    kochi: [9.9312, 76.2673],
    cochin: [9.9312, 76.2673],
    thiruvananthapuram: [8.5241, 76.9366],
    coimbatore: [11.0168, 76.9558],
    madurai: [9.9252, 78.1198],
    mysuru: [12.2958, 76.6394],
    mysore: [12.2958, 76.6394],
    mangaluru: [12.9141, 74.856],
    chandigarh: [30.7333, 76.7794],
    ludhiana: [30.901, 75.8573],
    amritsar: [31.634, 74.8723],
    patna: [25.5941, 85.1376],
    ranchi: [23.3441, 85.3096],
    bhubaneswar: [20.2961, 85.8245],
    guwahati: [26.1445, 91.7362],
    dehradun: [30.3165, 78.0322],
    raipur: [21.2514, 81.6296],
    nashik: [19.9975, 73.7898],
    aurangabad: [19.8762, 75.3433],
    rajkot: [22.3039, 70.8022],
    jodhpur: [26.2389, 73.0243],
    udaipur: [24.5854, 73.7125],
    varanasi: [25.3176, 82.9739],
    agra: [27.1767, 78.0081],
    prayagraj: [25.4358, 81.8463],
    kakinada: [16.9891, 82.2475],
    yeleswaram: [17.2836, 82.1039],
    rajahmundry: [17.0005, 81.804],
    rajamahendravaram: [17.0005, 81.804],
    peddapuram: [17.0764, 82.1381],
    samalkot: [17.0531, 82.1695],
    nellore: [14.4426, 79.9865],
    eluru: [16.7107, 81.0952],
    kurnool: [15.8281, 78.0373],
    ongole: [15.5057, 80.0499],
  };

  const INDIA_PIN2_COORDS: Record<string, [number, number]> = {
    '11': [28.6139, 77.209],
    '12': [28.4595, 77.0266],
    '13': [29.6857, 76.9905],
    '14': [30.901, 75.8573],
    '16': [30.7333, 76.7794],
    '20': [28.5355, 77.391],
    '22': [26.8467, 80.9462],
    '24': [30.3165, 78.0322],
    '30': [26.9124, 75.7873],
    '38': [23.0225, 72.5714],
    '39': [21.1702, 72.8311],
    '40': [19.076, 72.8777],
    '41': [18.5204, 73.8567],
    '44': [21.1458, 79.0882],
    '45': [22.7196, 75.8577],
    '46': [23.2599, 77.4126],
    '49': [21.2514, 81.6296],
    '50': [17.385, 78.4867],
    '51': [14.4426, 79.9865],
    '52': [16.5062, 80.648],
    '53': [17.6868, 83.2185],
    '56': [12.9716, 77.5946],
    '57': [12.2958, 76.6394],
    '60': [13.0827, 80.2707],
    '62': [9.9252, 78.1198],
    '64': [11.0168, 76.9558],
    '68': [9.9312, 76.2673],
    '69': [8.5241, 76.9366],
    '70': [22.5726, 88.3639],
    '75': [20.2961, 85.8245],
    '78': [26.1445, 91.7362],
    '80': [25.5941, 85.1376],
    '83': [23.3441, 85.3096],
  };

  function resolveGeoCoordinates(input: {
    lat?: number;
    lng?: number;
    hasCoords?: boolean;
    city?: string;
    postalCode?: string;
  }): {
    lat: number;
    lng: number;
    hasGps: boolean;
    coordsSource: 'gps' | 'city_lookup' | 'pin_lookup' | 'default';
  } {
    const lat = Number(input.lat);
    const lng = Number(input.lng);
    const validGps =
      Boolean(input.hasCoords) &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) > 0.001 &&
      Math.abs(lng) > 0.001 &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;
    if (validGps) {
      return {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        hasGps: true,
        coordsSource: 'gps',
      };
    }

    const cleanPin = String(input.postalCode || '').replace(/\D/g, '');
    const cleanCity = String(input.city || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ');

    // Small deterministic jitter based on last 3 digits of PIN so different localities within the same city
    // get realistic local distance separation (~0.5–6 km) rather than collapsing to 0.0 km
    const pinSub = cleanPin.length >= 6 ? Number(cleanPin.slice(3, 6)) : 0;
    const pinLatOffset = cleanPin.length >= 6 ? (((pinSub % 29) - 14) * 0.0045) : 0;
    const pinLngOffset = cleanPin.length >= 6 ? ((((Math.floor(pinSub / 7)) % 29) - 14) * 0.0045) : 0;

    if (cleanCity) {
      for (const [cityKey, coords] of Object.entries(INDIA_CITY_COORDS)) {
        if (cleanCity === cityKey || cleanCity.includes(cityKey)) {
          return {
            lat: Number((coords[0] + pinLatOffset).toFixed(5)),
            lng: Number((coords[1] + pinLngOffset).toFixed(5)),
            hasGps: false,
            coordsSource: 'city_lookup',
          };
        }
      }
    }

    if (cleanPin.length >= 2) {
      const p2 = cleanPin.slice(0, 2);
      if (INDIA_PIN2_COORDS[p2]) {
        const coords = INDIA_PIN2_COORDS[p2];
        return {
          lat: Number((coords[0] + pinLatOffset).toFixed(5)),
          lng: Number((coords[1] + pinLngOffset).toFixed(5)),
          hasGps: false,
          coordsSource: 'pin_lookup',
        };
      }
    }

    // Center of India fallback
    return {
      lat: Number((17.385 + pinLatOffset).toFixed(5)),
      lng: Number((78.4867 + pinLngOffset).toFixed(5)),
      hasGps: false,
      coordsSource: 'default',
    };
  }

  function serverHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10;
  }

  function formatRingLabel(radiusKm: number): string {
    return radiusKm >= 5000 ? 'All-India Extended' : `Within ${radiusKm} km`;
  }

  function vendorMatchesBroadcastCategory(
    vendor: ServerVendorLocation,
    broadcastType: 'order' | 'service',
    category: string
  ): boolean {
    const expectedType = broadcastType === 'service' ? 'service_provider' : 'seller';
    if (vendor.vendorType !== expectedType) return false;
    if (!vendor.isOnline) return false;
    const normCat = category.trim().toLowerCase();
    if (!normCat || normCat === 'multi-category' || normCat === 'all') return true;
    const cats = Array.isArray(vendor.categories) ? vendor.categories : [];
    if (cats.length === 0) return true;
    return cats.some((c) => {
      const lc = c.trim().toLowerCase();
      return (
        lc === 'multi-category superstore' ||
        lc === 'all apparel' ||
        lc === normCat ||
        lc.includes(normCat) ||
        normCat.includes(lc)
      );
    });
  }

  function findEligibleVendorsWithDistance(
    vendors: ServerVendorLocation[],
    broadcast: Pick<
      ServerGeoBroadcast,
      'broadcastType' | 'category' | 'buyerId' | 'buyerLat' | 'buyerLng' | 'preferredVendorId'
    >
  ): Array<{ vendor: ServerVendorLocation; distanceKm: number }> {
    const eligible: Array<{ vendor: ServerVendorLocation; distanceKm: number }> = [];
    for (const v of vendors) {
      if (!vendorMatchesBroadcastCategory(v, broadcast.broadcastType, broadcast.category)) {
        // Still allow preferredVendorId if online & matching type so the original listed seller is included
        const expectedType = broadcast.broadcastType === 'service' ? 'service_provider' : 'seller';
        if (!(v.vendorId === broadcast.preferredVendorId && v.vendorType === expectedType && v.isOnline)) {
          continue;
        }
      }
      const dist = serverHaversineKm(broadcast.buyerLat, broadcast.buyerLng, v.lat, v.lng);
      eligible.push({ vendor: v, distanceKm: dist });
    }
    eligible.sort((a, b) => a.distanceKm - b.distanceKm);
    return eligible;
  }

  function escalateBroadcastToAppTeam(
    broadcast: ServerGeoBroadcast,
    reason: string,
    nowMs: number
  ): void {
    if (broadcast.status === 'accepted' || broadcast.status === 'cancelled') return;
    if (broadcast.status === 'escalated_to_app_team' && broadcast.supportTicketId) return;

    const nowIso = new Date(nowMs).toISOString();
    for (const p of broadcast.pings) {
      if (p.status === 'pending') {
        p.status = 'expired';
        p.respondedAt = nowIso;
      }
    }

    const isKirana =
      broadcast.broadcastType === 'order' &&
      /(kirana|grocer|essential|mart|pantry)/i.test(`${broadcast.category} ${broadcast.title}`);

    // 1. Link existing Support Ticket or auto-create a high-priority Employee Support Ticket
    const tickets = readSupportTickets();
    let linkedTicket = broadcast.supportTicketId
      ? tickets.find((t) => t.ticketId === broadcast.supportTicketId)
      : tickets.find(
          (t) => t.referenceId === broadcast.referenceId || t.ticketId === broadcast.referenceId
        );

    if (linkedTicket) {
      linkedTicket.status = 'escalated';
      linkedTicket.priority = 'high';
      linkedTicket.escalationReason = reason;
      linkedTicket.routedDeskLabel = 'App Team Direct Fulfillment Desk';
      linkedTicket.updatedAt = nowIso;
      linkedTicket.messages.push({
        messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
        senderId: 'system',
        senderName: 'D-Zone Dispatch System',
        senderEmail: 'dispatch@dzone.local',
        senderRole: 'admin',
        body: `No nearby vendor accepted ${broadcast.referenceNumber} within the acceptance window. Automatically escalated to Employee Support & D-Zone App Team for direct fulfillment.`,
        isInternal: true,
        createdAt: nowIso,
      });
      linkedTicket.auditLog.push({
        at: nowIso,
        actorName: 'D-Zone Auto-Dispatch',
        actorRole: 'system',
        action: 'Auto-escalated to Employee Support & App Team',
        note: reason,
      });
      writeSupportTickets(tickets);
      broadcast.supportTicketId = linkedTicket.ticketId;
      broadcast.supportTicketNumber = linkedTicket.ticketNumber;
      broadcast.appTeamAssigneeEmail = linkedTicket.assignedToEmail || '';
      broadcast.appTeamAssigneeName = linkedTicket.assignedToName || '';
    } else {
      const desk: ServerOrderDesk = isKirana ? 'kirana' : 'general';
      const category: ServerSupportCategory =
        broadcast.broadcastType === 'service'
          ? 'Home Service Issue'
          : isKirana
            ? 'Kirana Item List Order'
            : 'Delivery Delay';
      const routing = resolveDeskAndSpecialist(desk, category);
      const reg = readAccessRegistry();
      const firstActiveEmp = reg.employees.find((e) => e.status === 'active' && e.email);
      const assignedEmail = routing.assignedToEmail || firstActiveEmp?.email || PRIMARY_ADMIN_EMAIL;
      const assignedName =
        routing.assignedToName || firstActiveEmp?.fullName || 'D-Zone App Team Support';

      const sla = SERVER_SLA_MINUTES.high;
      const ticketId = `tkt_${crypto.randomBytes(8).toString('hex')}`;
      const ticketNumber = `TKT-APP-${Date.now().toString(36).toUpperCase().slice(-5)}${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const autoTicket: ServerSupportTicket = {
        ticketId,
        ticketNumber,
        customerId: broadcast.buyerId,
        customerName: broadcast.buyerName || 'D-Zone Customer',
        customerEmail: '',
        customerPhone: broadcast.buyerPhone || '',
        category,
        priority: 'high',
        status: 'escalated',
        subject: `App Team Fulfillment Needed: ${broadcast.title} (${broadcast.referenceNumber})`,
        description: `${reason}\n\nOrder / Booking Ref: ${broadcast.referenceNumber}\nCategory: ${broadcast.category}\nSummary: ${broadcast.itemSummary || broadcast.title}\nAmount: ₹${broadcast.amount} (${broadcast.paymentMethod})\nCustomer: ${broadcast.buyerName}${broadcast.buyerPhone ? ` · ${broadcast.buyerPhone}` : ''}\nDelivery Location: ${broadcast.buyerAddress || broadcast.buyerCity || 'See order'}, ${broadcast.buyerCity} ${broadcast.buyerPostalCode}\n\nAction Required: Employee Support & D-Zone App Team must claim and deliver/fulfill this order directly.`,
        referenceType: broadcast.broadcastType === 'service' ? 'service_booking' : 'order',
        referenceId: broadcast.referenceId,
        referenceLabel: `${broadcast.referenceNumber} · ${broadcast.title}`,
        createdByRole: 'admin',
        assignedToEmail: assignedEmail,
        assignedToName: assignedName,
        firstResponseDueAt: new Date(nowMs + sla.firstResponseMins * 60 * 1000).toISOString(),
        firstRespondedAt: null,
        resolutionDueAt: new Date(nowMs + sla.resolutionMins * 60 * 1000).toISOString(),
        resolvedAt: null,
        closedAt: null,
        slaBreachReason: '',
        escalationReason: reason,
        resolutionSummary: '',
        reopenCount: 0,
        customerRating: null,
        customerFeedback: '',
        orderDesk: desk,
        routedDeskLabel: 'App Team Direct Fulfillment Desk',
        attachments: [],
        deliveryDetails: {
          phone: broadcast.buyerPhone || '',
          addressLine: broadcast.buyerAddress || broadcast.buyerCity || 'Customer Address',
          city: broadcast.buyerCity || '',
          postalCode: broadcast.buyerPostalCode || '',
          preferredPayment:
            broadcast.paymentMethod === 'UPI' || broadcast.paymentMethod === 'CARD'
              ? broadcast.paymentMethod
              : 'COD',
        },
        callConfirmation: {
          status: 'not_required',
          attemptCount: 0,
          lastCallAt: null,
          confirmedAt: null,
          confirmedByName: '',
          callNotes: '',
        },
        assistedOrder: null,
        messages: [
          {
            messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
            senderId: 'system',
            senderName: 'D-Zone App Team',
            senderEmail: assignedEmail,
            senderRole: 'admin',
            body: `Your order ${broadcast.referenceNumber} is confirmed and has been assigned directly to the D-Zone App Team for priority fulfillment and delivery.`,
            isInternal: false,
            createdAt: nowIso,
          },
        ],
        auditLog: [
          {
            at: nowIso,
            actorName: 'D-Zone Auto-Dispatch',
            actorRole: 'system',
            action: 'Auto-escalated to Employee Support & App Team',
            note: `${reason} · Assigned to ${assignedName}`,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tickets.unshift(autoTicket);
      writeSupportTickets(tickets);
      broadcast.supportTicketId = autoTicket.ticketId;
      broadcast.supportTicketNumber = autoTicket.ticketNumber;
      broadcast.appTeamAssigneeEmail = assignedEmail;
      broadcast.appTeamAssigneeName = assignedName;
    }

    // 2. Also create a Delivery Dispatch record so Delivery Boys / App Team can fulfill immediately
    try {
      const dispatches = readJsonArray<ServerDeliveryDispatch>(DELIVERY_DISPATCHES_PATH);
      const existingDispatch = dispatches.find((d) => d.orderId === broadcast.referenceId);
      if (existingDispatch) {
        broadcast.deliveryDispatchId = existingDispatch.dispatchId;
      } else {
        const dispatchId = `dsp_${crypto.randomBytes(8).toString('hex')}`;
        const payMethod: 'UPI' | 'CARD' | 'COD' =
          broadcast.paymentMethod === 'UPI' || broadcast.paymentMethod === 'CARD'
            ? broadcast.paymentMethod
            : 'COD';
        const newDispatch: ServerDeliveryDispatch = {
          dispatchId,
          sourceType: isKirana ? 'assisted' : 'marketplace',
          orderId: broadcast.referenceId,
          orderNumber: broadcast.referenceNumber,
          sellerId: 'dzone_app_team',
          storeName: 'D-Zone App Team Fulfillment',
          pickupCity: broadcast.buyerCity || 'Local Hub',
          buyerId: broadcast.buyerId,
          buyerName: broadcast.buyerName || 'Customer',
          buyerPhone: broadcast.buyerPhone || '',
          shippingAddress: broadcast.buyerAddress || broadcast.buyerCity || 'Customer Address',
          shippingCity: broadcast.buyerCity || '',
          shippingPostalCode: broadcast.buyerPostalCode || '',
          productId: broadcast.referenceId,
          productTitle: broadcast.title,
          productImage: '',
          itemSummary:
            broadcast.itemSummary ||
            `${broadcast.category} · App Team Direct Fulfillment (${broadcast.supportTicketNumber})`,
          paymentMethod: payMethod,
          totalAmount: broadcast.amount,
          stage: 'ready_for_pickup',
          trackingCode: `DZ-APP-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          deliveryBoyEmail: '',
          deliveryBoyName: '',
          packedAt: nowIso,
          pickedAt: null,
          takenAt: null,
          deliveredAt: null,
          deliveryNote: `Escalated from vendor broadcast (${broadcast.supportTicketNumber}) — D-Zone App Team direct delivery`,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        dispatches.unshift(newDispatch);
        writeJsonArray(DELIVERY_DISPATCHES_PATH, dispatches);
        broadcast.deliveryDispatchId = dispatchId;
      }
    } catch {
      // Non-blocking if dispatch write fails
    }

    broadcast.status = 'escalated_to_app_team';
    broadcast.escalatedToAppTeamAt = nowIso;
    broadcast.appTeamStatus = 'queued';
    broadcast.nextEscalateAt = null;
    broadcast.updatedAt = nowIso;
    broadcast.escalationLog.push({
      ringIndex: broadcast.currentRingIndex,
      radiusKm: broadcast.currentRadiusKm,
      radiusLabel: 'D-Zone App Team',
      notifiedCount: 1,
      reason: `${reason} — Routed to Employee Support (${broadcast.supportTicketNumber}) & D-Zone App Team for direct delivery.`,
      at: nowIso,
    });
  }

  function dispatchNextAvailableRing(
    broadcast: ServerGeoBroadcast,
    vendors: ServerVendorLocation[],
    startRingIndex: number,
    triggerReason: string,
    nowMs: number
  ): boolean {
    const nowIso = new Date(nowMs).toISOString();
    const alreadyPingedIds = new Set(broadcast.pings.map((p) => p.vendorId));
    const eligible = findEligibleVendorsWithDistance(vendors, broadcast);

    let changed = false;
    for (let ringIdx = startRingIndex; ringIdx < broadcast.ringsKm.length; ringIdx += 1) {
      const radiusKm = broadcast.ringsKm[ringIdx];
      const candidates = eligible.filter(
        ({ vendor, distanceKm }) => !alreadyPingedIds.has(vendor.vendorId) && distanceKm <= radiusKm
      );

      broadcast.currentRingIndex = ringIdx;
      broadcast.currentRadiusKm = radiusKm;
      changed = true;

      if (candidates.length > 0) {
        for (const { vendor, distanceKm } of candidates.slice(0, 12)) {
          alreadyPingedIds.add(vendor.vendorId);
          broadcast.pings.push({
            vendorId: vendor.vendorId,
            vendorName: vendor.businessName,
            vendorCity: vendor.city || 'India',
            vendorPostalCode: vendor.postalCode || '',
            distanceKm,
            ringIndex: ringIdx,
            radiusKm,
            notifiedAt: nowIso,
            respondedAt: null,
            status: 'pending',
          });
        }
        broadcast.escalationLog.push({
          ringIndex: ringIdx,
          radiusKm,
          radiusLabel: formatRingLabel(radiusKm),
          notifiedCount: Math.min(12, candidates.length),
          reason: triggerReason,
          at: nowIso,
        });
        broadcast.nextEscalateAt = new Date(
          nowMs + broadcast.ringTimeoutSeconds * 1000
        ).toISOString();
        broadcast.updatedAt = nowIso;
        return true;
      }

      // No unnotified vendors in this ring — record and immediately expand further!
      broadcast.escalationLog.push({
        ringIndex: ringIdx,
        radiusKm,
        radiusLabel: formatRingLabel(radiusKm),
        notifiedCount: 0,
        reason:
          ringIdx === startRingIndex
            ? `${triggerReason} — 0 online vendors within ${formatRingLabel(radiusKm)}, expanding further`
            : `0 additional vendors within ${formatRingLabel(radiusKm)}, expanding further`,
        at: nowIso,
      });
    }

    // Reached widest ring with no additional vendors
    const hasPending = broadcast.pings.some((p) => p.status === 'pending');
    if (!hasPending) {
      escalateBroadcastToAppTeam(
        broadcast,
        'No nearby or extended vendors were available to accept this request',
        nowMs
      );
    } else {
      // Wait up to one final timeout window before escalating to App Team
      broadcast.nextEscalateAt = new Date(
        nowMs + broadcast.ringTimeoutSeconds * 1000
      ).toISOString();
    }
    broadcast.updatedAt = nowIso;
    return changed;
  }

  function evaluateAndEscalateBroadcasts(nowMs: number = Date.now()): ServerGeoBroadcast[] {
    const broadcasts = readJsonArray<ServerGeoBroadcast>(VENDOR_BROADCASTS_PATH);
    if (broadcasts.length === 0) return broadcasts;

    const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
    let dirty = false;

    for (const b of broadcasts) {
      if (b.status === 'exhausted') {
        // Upgrade any legacy exhausted broadcasts straight to Employee Support & App Team
        escalateBroadcastToAppTeam(
          b,
          'No vendor accepted in time — escalated to Employee Support & App Team',
          nowMs
        );
        dirty = true;
        continue;
      }
      if (b.status !== 'searching') continue;

      // Hard overall timeframe cap: if no vendor accepted by appTeamEscalateAt, escalate to Employee Support & App Team
      const hardDeadlineMs = b.appTeamEscalateAt
        ? Date.parse(b.appTeamEscalateAt)
        : Date.parse(b.createdAt) + DEFAULT_APP_TEAM_TIMEOUT_SECONDS * 1000;
      if (Number.isFinite(hardDeadlineMs) && nowMs >= hardDeadlineMs) {
        escalateBroadcastToAppTeam(
          b,
          'Vendor acceptance window elapsed with no partner confirming',
          nowMs
        );
        dirty = true;
        continue;
      }

      const currentRingPings = b.pings.filter((p) => p.ringIndex === b.currentRingIndex);
      const pendingCurrent = currentRingPings.filter((p) => p.status === 'pending');
      const allCurrentDeclined =
        currentRingPings.length > 0 &&
        pendingCurrent.length === 0 &&
        currentRingPings.every((p) => p.status === 'declined');

      const escalateAtMs = b.nextEscalateAt ? Date.parse(b.nextEscalateAt) : NaN;
      const timedOut = Number.isFinite(escalateAtMs) && nowMs >= escalateAtMs;

      if (!timedOut && !allCurrentDeclined) continue;

      const prevRadius = b.currentRadiusKm;
      const nextRingIndex = b.currentRingIndex + 1;

      if (timedOut) {
        for (const p of pendingCurrent) {
          p.status = 'expired';
          p.respondedAt = new Date(nowMs).toISOString();
        }
      }

      if (nextRingIndex >= b.ringsKm.length) {
        const anyPending = b.pings.some((p) => p.status === 'pending');
        if (!anyPending) {
          escalateBroadcastToAppTeam(
            b,
            'All nearby and extended vendor rings timed out with no acceptance',
            nowMs
          );
          dirty = true;
        }
        continue;
      }

      const reason = allCurrentDeclined
        ? `All notified vendors within ${formatRingLabel(prevRadius)} declined — expanded automatically to further vendors`
        : `No vendor responded within ${formatRingLabel(prevRadius)} after ${b.ringTimeoutSeconds}s — expanded automatically to further vendors`;

      if (dispatchNextAvailableRing(b, vendors, nextRingIndex, reason, nowMs)) {
        dirty = true;
      }
    }

    if (dirty) {
      writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);
    }
    return broadcasts;
  }

  function launchGeoBroadcastInternal(input: {
    broadcastType: 'order' | 'service';
    referenceId: string;
    referenceNumber: string;
    category: string;
    title: string;
    itemSummary?: string;
    amount?: number;
    paymentMethod?: string;
    preferredVendorId?: string;
    buyerId: string;
    buyerName: string;
    buyerPhone?: string;
    buyerAddress?: string;
    buyerCity?: string;
    buyerPostalCode?: string;
    buyerLat?: number;
    buyerLng?: number;
    buyerHasGps?: boolean;
    ringTimeoutSeconds?: number;
    existingSupportTicketId?: string;
    existingSupportTicketNumber?: string;
  }): ServerGeoBroadcast {
    const broadcasts = evaluateAndEscalateBroadcasts(Date.now());
    const existing = broadcasts.find(
      (b) =>
        b.referenceId === input.referenceId &&
        b.broadcastType === input.broadcastType &&
        b.buyerId === input.buyerId
    );
    if (existing) return existing;

    const buyerCity = String(input.buyerCity || '').trim().slice(0, 80);
    const buyerPostalCode = String(input.buyerPostalCode || '').trim().slice(0, 16);
    const resolved = resolveGeoCoordinates({
      lat: input.buyerLat,
      lng: input.buyerLng,
      hasCoords: input.buyerHasGps,
      city: buyerCity,
      postalCode: buyerPostalCode,
    });

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const ringTimeoutSeconds = Math.max(
      15,
      Math.min(180, Math.round(Number(input.ringTimeoutSeconds) || DEFAULT_RING_TIMEOUT_SECONDS))
    );
    const overallTimeoutSec = Math.max(DEFAULT_APP_TEAM_TIMEOUT_SECONDS, ringTimeoutSeconds * 2);

    const created: ServerGeoBroadcast = {
      broadcastId: `geo_${crypto.randomBytes(8).toString('hex')}`,
      broadcastType: input.broadcastType,
      referenceId: input.referenceId,
      referenceNumber: input.referenceNumber,
      category: String(input.category || 'Multi-Category').trim().slice(0, 80),
      title: String(input.title || 'Customer Request').trim().slice(0, 140),
      itemSummary: String(input.itemSummary || '').trim().slice(0, 200),
      amount: Math.max(0, Math.round(Number(input.amount) || 0)),
      paymentMethod: String(input.paymentMethod || 'UPI').trim().slice(0, 24),
      preferredVendorId: String(input.preferredVendorId || '').trim().slice(0, 128),
      buyerId: input.buyerId,
      buyerName: String(input.buyerName || 'Customer').trim().slice(0, 80),
      buyerPhone: String(input.buyerPhone || '').trim().slice(0, 24),
      buyerAddress: String(input.buyerAddress || '').trim().slice(0, 220),
      buyerCity,
      buyerPostalCode,
      buyerLat: resolved.lat,
      buyerLng: resolved.lng,
      buyerHasGps: resolved.hasGps,
      ringsKm: [...GEO_RINGS_KM],
      ringTimeoutSeconds,
      currentRingIndex: 0,
      currentRadiusKm: GEO_RINGS_KM[0],
      nextEscalateAt: null,
      appTeamEscalateAt: new Date(nowMs + overallTimeoutSec * 1000).toISOString(),
      escalatedToAppTeamAt: null,
      appTeamStatus: 'none',
      appTeamAssigneeEmail: '',
      appTeamAssigneeName: '',
      appTeamNote: '',
      supportTicketId: input.existingSupportTicketId || '',
      supportTicketNumber: input.existingSupportTicketNumber || '',
      deliveryDispatchId: '',
      status: 'searching',
      acceptedByVendorId: '',
      acceptedByName: '',
      acceptedDistanceKm: null,
      acceptedRingIndex: null,
      pings: [],
      escalationLog: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
    dispatchNextAvailableRing(
      created,
      vendors,
      0,
      `Instant vendor alert sent (${resolved.hasGps ? 'GPS exact' : buyerCity || buyerPostalCode || 'location'})`,
      nowMs
    );

    broadcasts.unshift(created);
    writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);
    return created;
  }

  // Background auto-escalation sweep every 5s so unaccepted orders/services expand automatically
  const geoEscalationTimer = setInterval(() => {
    try {
      evaluateAndEscalateBroadcasts(Date.now());
    } catch {
      // Ignore transient I/O errors
    }
  }, 5000);
  if (typeof geoEscalationTimer.unref === 'function') {
    geoEscalationTimer.unref();
  }

  // Google Maps Platform Geocoding REST API server-side proxy helpers (avoids browser CORS; CF1)
  // Doc: https://developers.google.com/maps/documentation/geocoding/requests-reverse-geocoding?utm_campaign=gmp_mcp_codeassist_v1_aistudio
  const GMP_SOLUTION_ID = serverConfig.maps.solutionId;

  interface ReverseGeoResult {
    lat: number;
    lng: number;
    city: string;
    postalCode: string;
    areaName: string;
    formattedAddress: string;
    source: 'google_maps' | 'nominatim' | 'city_lookup' | 'pin_lookup' | 'network_ip' | 'default';
    quotaExceeded?: boolean;
  }

  function extractIndianComponentsFromGoogle(
    components: Array<{
      longText?: string;
      shortText?: string;
      long_name?: string;
      short_name?: string;
      types?: string[];
    }>
  ): { city: string; postalCode: string; areaName: string } {
    const pick = (...targetTypes: string[]): string => {
      for (const t of targetTypes) {
        const match = components.find((c) => Array.isArray(c.types) && c.types.includes(t));
        const val = (match?.longText || match?.long_name || match?.shortText || match?.short_name || '').trim();
        if (val) return val;
      }
      return '';
    };

    const postalCode = pick('postal_code').replace(/[^0-9A-Za-z-]/g, '').slice(0, 16);
    const city = pick(
      'locality',
      'postal_town',
      'administrative_area_level_2',
      'administrative_area_level_3',
      'administrative_area_level_1'
    ).slice(0, 80);
    const areaName = pick(
      'sublocality_level_1',
      'sublocality',
      'neighborhood',
      'sublocality_level_2',
      'route'
    ).slice(0, 80);

    return { city, postalCode, areaName };
  }

  async function googleMapsReverseGeocode(
    lat: number,
    lng: number
  ): Promise<ReverseGeoResult | null> {
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) return null;

    // 1. Try Geocoding API v4 structured location endpoint with FieldMask & attribution header
    try {
      const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      v4Url.searchParams.set('location.latitude', String(lat));
      v4Url.searchParams.set('location.longitude', String(lng));
      v4Url.searchParams.set('languageCode', 'en');
      v4Url.searchParams.set('regionCode', 'IN');

      const v4Res = await fetch(v4Url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        },
        signal: AbortSignal.timeout(3500),
      });

      const v4Json = (await v4Res.json().catch(() => ({}))) as {
        results?: Array<{
          formattedAddress?: string;
          addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
        }>;
        error?: { status?: string; code?: number };
      };

      if (v4Res.status === 429 || v4Json.error?.status === 'RESOURCE_EXHAUSTED') {
        return {
          lat,
          lng,
          city: '',
          postalCode: '',
          areaName: '',
          formattedAddress: '',
          source: 'google_maps',
          quotaExceeded: true,
        };
      }

      if (v4Res.ok && Array.isArray(v4Json.results) && v4Json.results.length > 0) {
        let city = '';
        let postalCode = '';
        let areaName = '';
        for (const r of v4Json.results.slice(0, 4)) {
          const parsed = extractIndianComponentsFromGoogle(r.addressComponents || []);
          if (!postalCode && parsed.postalCode) postalCode = parsed.postalCode;
          if (!city && parsed.city) city = parsed.city;
          if (!areaName && parsed.areaName) areaName = parsed.areaName;
          if (city && postalCode && areaName) break;
        }
        return {
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          city,
          postalCode,
          areaName,
          formattedAddress: String(v4Json.results[0].formattedAddress || '').slice(0, 200),
          source: 'google_maps',
        };
      }
    } catch {
      // Fall through to standard Geocoding REST API JSON endpoint
    }

    // 2. Fallback to standard Google Maps Geocoding REST API JSON endpoint
    try {
      const restUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        `${lat},${lng}`
      )}&language=en&region=in&key=${encodeURIComponent(apiKey)}`;
      const restRes = await fetch(restUrl, {
        headers: { 'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID },
        signal: AbortSignal.timeout(3500),
      });
      const restJson = (await restRes.json().catch(() => ({}))) as {
        status?: string;
        results?: Array<{
          formatted_address?: string;
          address_components?: Array<{ long_name?: string; short_name?: string; types?: string[] }>;
        }>;
      };

      if (restRes.status === 429 || restJson.status === 'OVER_QUERY_LIMIT') {
        return {
          lat,
          lng,
          city: '',
          postalCode: '',
          areaName: '',
          formattedAddress: '',
          source: 'google_maps',
          quotaExceeded: true,
        };
      }

      if (
        restRes.ok &&
        restJson.status === 'OK' &&
        Array.isArray(restJson.results) &&
        restJson.results.length > 0
      ) {
        let city = '';
        let postalCode = '';
        let areaName = '';
        for (const r of restJson.results.slice(0, 4)) {
          const parsed = extractIndianComponentsFromGoogle(r.address_components || []);
          if (!postalCode && parsed.postalCode) postalCode = parsed.postalCode;
          if (!city && parsed.city) city = parsed.city;
          if (!areaName && parsed.areaName) areaName = parsed.areaName;
          if (city && postalCode && areaName) break;
        }
        return {
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          city,
          postalCode,
          areaName,
          formattedAddress: String(restJson.results[0].formatted_address || '').slice(0, 200),
          source: 'google_maps',
        };
      }
    } catch {
      // Non-fatal; caller falls back cleanly
    }

    return null;
  }

  async function googleMapsForwardGeocode(queryText: string): Promise<ReverseGeoResult | null> {
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey || !queryText.trim()) return null;

    try {
      const restUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        queryText.trim()
      )}&components=country:IN&language=en&region=in&key=${encodeURIComponent(apiKey)}`;
      const restRes = await fetch(restUrl, {
        headers: { 'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID },
        signal: AbortSignal.timeout(3500),
      });
      const restJson = (await restRes.json().catch(() => ({}))) as {
        status?: string;
        results?: Array<{
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
          address_components?: Array<{ long_name?: string; short_name?: string; types?: string[] }>;
        }>;
      };

      if (restRes.status === 429 || restJson.status === 'OVER_QUERY_LIMIT') {
        return {
          lat: 0,
          lng: 0,
          city: '',
          postalCode: '',
          areaName: '',
          formattedAddress: '',
          source: 'google_maps',
          quotaExceeded: true,
        };
      }

      const first = restJson.results?.[0];
      const lat = first?.geometry?.location?.lat;
      const lng = first?.geometry?.location?.lng;
      if (
        restRes.ok &&
        restJson.status === 'OK' &&
        first &&
        typeof lat === 'number' &&
        typeof lng === 'number'
      ) {
        const parsed = extractIndianComponentsFromGoogle(first.address_components || []);
        return {
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          city: parsed.city,
          postalCode: parsed.postalCode,
          areaName: parsed.areaName,
          formattedAddress: String(first.formatted_address || '').slice(0, 200),
          source: 'google_maps',
        };
      }
    } catch {
      // Non-fatal
    }
    return null;
  }

  async function nominatimReverseGeocode(lat: number, lng: number): Promise<ReverseGeoResult | null> {
    try {
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}`;
      const nomRes = await fetch(nomUrl, {
        headers: { 'User-Agent': 'DZoneMarketplace/1.0' },
        signal: AbortSignal.timeout(2800),
      });
      if (!nomRes.ok) return null;
      const data = (await nomRes.json()) as {
        display_name?: string;
        address?: {
          postcode?: string;
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          county?: string;
          suburb?: string;
          neighbourhood?: string;
          road?: string;
        };
      };
      const addr = data.address || {};
      const city = String(
        addr.city || addr.town || addr.village || addr.state_district || addr.county || ''
      )
        .trim()
        .slice(0, 80);
      const postalCode = String(addr.postcode || '')
        .replace(/[^0-9A-Za-z-]/g, '')
        .slice(0, 16);
      const areaName = String(addr.suburb || addr.neighbourhood || addr.road || '')
        .trim()
        .slice(0, 80);
      return {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        city,
        postalCode,
        areaName,
        formattedAddress: String(data.display_name || '').slice(0, 200),
        source: 'nominatim',
      };
    } catch {
      return null;
    }
  }

  // 0a. GET /api/geo-dispatch/reverse-geocode?lat=...&lng=... (Converts GPS coordinates -> Pincode, City, Area via Google Maps Geocoding API)
  app.get('/api/geo-dispatch/reverse-geocode', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        res.status(400).json({ error: 'Valid latitude and longitude are required.' });
        return;
      }

      const googleResult = await googleMapsReverseGeocode(lat, lng);
      if (googleResult?.quotaExceeded) {
        const nomFallback = await nominatimReverseGeocode(lat, lng);
        res.status(200).json({
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          city: nomFallback?.city || '',
          postalCode: nomFallback?.postalCode || '',
          areaName: nomFallback?.areaName || '',
          formattedAddress: nomFallback?.formattedAddress || '',
          source: nomFallback ? 'nominatim' : 'google_maps',
          quotaExceeded: true,
        });
        return;
      }

      if (googleResult && (googleResult.city || googleResult.postalCode || googleResult.areaName)) {
        res.json(googleResult);
        return;
      }

      const nomResult = await nominatimReverseGeocode(lat, lng);
      if (nomResult) {
        res.json(nomResult);
        return;
      }

      res.json({
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        city: '',
        postalCode: '',
        areaName: '',
        formattedAddress: '',
        source: 'default',
      });
    } catch {
      res.status(500).json({ error: 'Unable to reverse geocode coordinates right now.' });
    }
  });

  // 0b. GET /api/geo-dispatch/locate (Smart fallback when browser GPS is blocked in embedded iframe; uses Google Maps Geocoding API)
  app.get('/api/geo-dispatch/locate', async (req: Request, res: Response) => {
    try {
      const city = String(req.query.city || '').trim().slice(0, 80);
      const areaName = String(req.query.areaName || '').trim().slice(0, 80);
      const postalCode = String(req.query.postalCode || '')
        .replace(/[^0-9A-Za-z\s-]/g, '')
        .trim()
        .slice(0, 16);

      // 1. If user already typed City / Area / PIN, resolve exact coordinates + official City & PIN via Google Maps Geocoding API
      const queryParts = [areaName, city, postalCode].filter(Boolean);
      if (queryParts.length > 0) {
        const gmForward = await googleMapsForwardGeocode(queryParts.join(', '));
        if (gmForward && !gmForward.quotaExceeded && Math.abs(gmForward.lat) > 0.001) {
          const finalCity = gmForward.city || city;
          const finalPin = gmForward.postalCode || postalCode;
          const finalArea = gmForward.areaName || areaName;
          res.json({
            lat: gmForward.lat,
            lng: gmForward.lng,
            city: finalCity,
            postalCode: finalPin,
            areaName: finalArea,
            formattedAddress: gmForward.formattedAddress,
            source: 'google_maps',
            label: [finalArea, finalCity, finalPin].filter(Boolean).join(', ') || queryParts.join(', '),
          });
          return;
        }

        const quotaFlag = Boolean(gmForward?.quotaExceeded);

        // Fallback to OpenStreetMap Nominatim if Google Maps returned no match or quota reached
        try {
          const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=in&q=${encodeURIComponent(
            queryParts.join(', ')
          )}`;
          const geoRes = await fetch(nominatimUrl, {
            headers: { 'User-Agent': 'DZoneMarketplace/1.0' },
            signal: AbortSignal.timeout(2500),
          });
          if (geoRes.ok) {
            const items = (await geoRes.json()) as Array<{
              lat?: string;
              lon?: string;
              display_name?: string;
              address?: { postcode?: string; city?: string; town?: string; suburb?: string };
            }>;
            if (Array.isArray(items) && items.length > 0) {
              const lat = Number(items[0].lat);
              const lng = Number(items[0].lon);
              if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) > 0.001) {
                const finalCity =
                  city || items[0].address?.city || items[0].address?.town || '';
                const finalPin = postalCode || items[0].address?.postcode || '';
                const finalArea = areaName || items[0].address?.suburb || '';
                res.json({
                  lat: Number(lat.toFixed(5)),
                  lng: Number(lng.toFixed(5)),
                  city: finalCity,
                  postalCode: finalPin,
                  areaName: finalArea,
                  formattedAddress: String(items[0].display_name || '').slice(0, 200),
                  source: 'nominatim',
                  label: [finalCity, finalPin].filter(Boolean).join(', ') || queryParts.join(', '),
                  ...(quotaFlag ? { quotaExceeded: true } : {}),
                });
                return;
              }
            }
          }
        } catch {
          // Fall through to fast local City/PIN resolver
        }

        const local = resolveGeoCoordinates({ city, postalCode });
        res.json({
          lat: local.lat,
          lng: local.lng,
          city,
          postalCode,
          areaName,
          formattedAddress: queryParts.join(', '),
          source: local.coordsSource,
          label: queryParts.join(', '),
          ...(quotaFlag ? { quotaExceeded: true } : {}),
        });
        return;
      }

      // 2. If no City/PIN typed yet, detect approximate coordinates from client IP and enrich exact City & Pincode with Google Maps Reverse Geocoding
      const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const rawIp = xff || String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      const isPrivateIp =
        !rawIp ||
        rawIp === '127.0.0.1' ||
        rawIp === '::1' ||
        rawIp.startsWith('10.') ||
        rawIp.startsWith('192.168.') ||
        rawIp.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(rawIp);

      if (!isPrivateIp && /^[0-9a-fA-F:.]{3,45}$/.test(rawIp)) {
        try {
          const ipRes = await fetch(`https://ipwho.is/${encodeURIComponent(rawIp)}`, {
            signal: AbortSignal.timeout(2500),
          });
          if (ipRes.ok) {
            const ipData = (await ipRes.json()) as {
              success?: boolean;
              latitude?: number;
              longitude?: number;
              city?: string;
              postal?: string;
            };
            if (
              ipData.success &&
              typeof ipData.latitude === 'number' &&
              typeof ipData.longitude === 'number'
            ) {
              const gmRev = await googleMapsReverseGeocode(ipData.latitude, ipData.longitude);
              const finalCity =
                (gmRev && !gmRev.quotaExceeded && gmRev.city) ||
                String(ipData.city || '').slice(0, 80);
              const finalPin =
                (gmRev && !gmRev.quotaExceeded && gmRev.postalCode) ||
                String(ipData.postal || '').slice(0, 16);
              const finalArea = (gmRev && !gmRev.quotaExceeded && gmRev.areaName) || '';
              res.json({
                lat: Number(ipData.latitude.toFixed(5)),
                lng: Number(ipData.longitude.toFixed(5)),
                city: finalCity,
                postalCode: finalPin,
                areaName: finalArea,
                formattedAddress: gmRev?.formattedAddress || '',
                source: gmRev && !gmRev.quotaExceeded ? 'google_maps' : 'network_ip',
                label: [finalCity, finalPin].filter(Boolean).join(', ') || 'Network Location',
                ...(gmRev?.quotaExceeded ? { quotaExceeded: true } : {}),
              });
              return;
            }
          }
        } catch {
          // Fall through to default hub
        }
      }

      const fallback = resolveGeoCoordinates({ city: 'Hyderabad', postalCode: '500081' });
      res.json({
        lat: fallback.lat,
        lng: fallback.lng,
        city: 'Hyderabad',
        postalCode: '500081',
        areaName: 'Madhapur',
        formattedAddress: 'Madhapur, Hyderabad, Telangana 500081, India',
        source: 'default',
        label: 'Hyderabad (500081)',
      });
    } catch {
      res.status(500).json({ error: 'Unable to resolve location right now.' });
    }
  });

  // 1. POST /api/geo-dispatch/vendor-location (Seller or Service Provider registers/updates location & online status)
  app.post('/api/geo-dispatch/vendor-location', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as Partial<ServerVendorLocation>;
      const vendorType: 'seller' | 'service_provider' =
        body.vendorType === 'service_provider' ? 'service_provider' : 'seller';
      const businessName = String(body.businessName || caller.name || 'D-Zone Vendor')
        .trim()
        .slice(0, 100);
      const ownerName = String(body.ownerName || caller.name || '').trim().slice(0, 80);
      const city = String(body.city || '').trim().slice(0, 80);
      const areaName = String(body.areaName || '').trim().slice(0, 80);
      const postalCode = String(body.postalCode || '').trim().slice(0, 16);
      const categories = Array.isArray(body.categories)
        ? body.categories
            .map((c) => String(c || '').trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 15)
        : [];
      const baseRadiusKm = Math.max(2, Math.min(200, Math.round(Number(body.baseRadiusKm) || 15)));
      const isOnline = body.isOnline === undefined ? true : Boolean(body.isOnline);

      const rawLat = Number(body.lat);
      const rawLng = Number(body.lng);
      const hasExplicitGps =
        Boolean(body.hasCoords) &&
        Number.isFinite(rawLat) &&
        Number.isFinite(rawLng) &&
        Math.abs(rawLat) > 0.001 &&
        Math.abs(rawLng) > 0.001 &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        rawLng >= -180 &&
        rawLng <= 180;

      let resolvedLat = 0;
      let resolvedLng = 0;
      let resolvedHasCoords = false;
      let resolvedSource: ServerVendorLocation['coordsSource'] = 'default';

      if (hasExplicitGps) {
        resolvedLat = Number(rawLat.toFixed(5));
        resolvedLng = Number(rawLng.toFixed(5));
        resolvedHasCoords = true;
        resolvedSource = 'gps';
      } else {
        // Resolve accurate coordinates via Google Maps Forward Geocoding when PIN/City/Area is supplied
        const geoQuery = [areaName, city, postalCode].filter(Boolean).join(', ');
        const gGeo = geoQuery ? await googleMapsForwardGeocode(geoQuery) : null;
        if (gGeo && !gGeo.quotaExceeded && Math.abs(gGeo.lat) > 0.001) {
          resolvedLat = gGeo.lat;
          resolvedLng = gGeo.lng;
          resolvedHasCoords = true;
          resolvedSource = 'google_maps';
        } else {
          const fallback = resolveGeoCoordinates({
            lat: body.lat,
            lng: body.lng,
            hasCoords: false,
            city: city || areaName,
            postalCode,
          });
          // Also check areaName if city wasn't in the static lookup table
          const areaFallback =
            fallback.coordsSource === 'pin_lookup' || fallback.coordsSource === 'default'
              ? resolveGeoCoordinates({
                  hasCoords: false,
                  city: areaName,
                  postalCode,
                })
              : null;
          const chosen =
            areaFallback && areaFallback.coordsSource === 'city_lookup' ? areaFallback : fallback;
          resolvedLat = chosen.lat;
          resolvedLng = chosen.lng;
          resolvedHasCoords = chosen.coordsSource === 'city_lookup';
          resolvedSource = chosen.coordsSource;
        }
      }

      const nowIso = new Date().toISOString();
      const locations = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
      const idx = locations.findIndex(
        (v) => v.vendorId === caller.uid && v.vendorType === vendorType
      );

      const record: ServerVendorLocation = {
        vendorId: caller.uid,
        vendorType,
        businessName,
        ownerName,
        categories,
        city,
        areaName,
        postalCode,
        lat: resolvedLat,
        lng: resolvedLng,
        hasCoords: resolvedHasCoords,
        coordsSource: resolvedSource,
        baseRadiusKm,
        isOnline,
        updatedAt: nowIso,
      };

      if (idx >= 0) {
        locations[idx] = record;
      } else {
        locations.unshift(record);
      }
      writeJsonArray(VENDOR_LOCATIONS_PATH, locations);

      res.json({ location: record });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 1b. GET /api/geo-dispatch/online-vendors?vendorType=service_provider|seller (Public non-PII live map discovery)
  app.get('/api/geo-dispatch/online-vendors', async (req: Request, res: Response) => {
    try {
      const vendorType =
        String(req.query.vendorType || 'service_provider').trim() === 'seller'
          ? 'seller'
          : 'service_provider';
      const locations = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
      let mutated = false;
      let quotaExceeded = false;

      // Auto-upgrade any previously saved approximate pin_lookup/default coords via Google Maps Geocoding
      for (let i = 0; i < locations.length; i += 1) {
        const v = locations[i];
        if (!v.isOnline || v.vendorType !== vendorType) continue;
        if (v.coordsSource === 'pin_lookup' || v.coordsSource === 'default') {
          const q = [v.areaName, v.city, v.postalCode].filter(Boolean).join(', ');
          if (q && !quotaExceeded) {
            const gGeo = await googleMapsForwardGeocode(q);
            if (gGeo?.quotaExceeded) {
              quotaExceeded = true;
            } else if (gGeo && Math.abs(gGeo.lat) > 0.001) {
              locations[i] = {
                ...v,
                lat: gGeo.lat,
                lng: gGeo.lng,
                hasCoords: true,
                coordsSource: 'google_maps',
              };
              mutated = true;
              continue;
            }
          }
          // Static city/area upgrade if Google Maps key unavailable
          const cityTry = resolveGeoCoordinates({
            hasCoords: false,
            city: v.city,
            postalCode: v.postalCode,
          });
          const areaTry = resolveGeoCoordinates({
            hasCoords: false,
            city: v.areaName,
            postalCode: v.postalCode,
          });
          const better =
            cityTry.coordsSource === 'city_lookup'
              ? cityTry
              : areaTry.coordsSource === 'city_lookup'
                ? areaTry
                : null;
          if (better) {
            locations[i] = {
              ...v,
              lat: better.lat,
              lng: better.lng,
              hasCoords: true,
              coordsSource: better.coordsSource,
            };
            mutated = true;
          }
        }
      }

      if (mutated) {
        writeJsonArray(VENDOR_LOCATIONS_PATH, locations);
      }

      const online = locations.filter((v) => v.vendorType === vendorType && v.isOnline);
      res.json({
        vendors: online,
        ...(quotaExceeded ? { quotaExceeded: true } : {}),
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load online vendors',
      });
    }
  });

  // 2. GET /api/geo-dispatch/vendor-location?vendorType=seller|service_provider
  app.get('/api/geo-dispatch/vendor-location', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const vendorType =
        String(req.query.vendorType || 'seller').trim() === 'service_provider'
          ? 'service_provider'
          : 'seller';
      const locations = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
      const found = locations.find(
        (v) => v.vendorId === caller.uid && v.vendorType === vendorType
      );
      res.json({ location: found || null });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 3. GET /api/geo-dispatch/nearby-preview (Anonymized vendor count per distance ring, no PII)
  app.get('/api/geo-dispatch/nearby-preview', async (req: Request, res: Response) => {
    try {
      const broadcastType: 'order' | 'service' =
        String(req.query.type || 'order').trim() === 'service' ? 'service' : 'order';
      const category = String(req.query.category || '').trim().slice(0, 80);
      const city = String(req.query.city || '').trim().slice(0, 80);
      const postalCode = String(req.query.postalCode || '').trim().slice(0, 16);
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) > 0.001;

      const resolved = resolveGeoCoordinates({ lat, lng, hasCoords, city, postalCode });
      const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
      const eligible = findEligibleVendorsWithDistance(vendors, {
        broadcastType,
        category,
        buyerId: '',
        buyerLat: resolved.lat,
        buyerLng: resolved.lng,
        preferredVendorId: '',
      });

      const rings = GEO_RINGS_KM.map((radiusKm, ringIndex) => {
        const prevMax = ringIndex === 0 ? -1 : GEO_RINGS_KM[ringIndex - 1];
        const count = eligible.filter(
          (e) => e.distanceKm > prevMax && e.distanceKm <= radiusKm
        ).length;
        return {
          ringIndex,
          radiusKm,
          label: formatRingLabel(radiusKm),
          vendorCount: count,
        };
      });

      res.json({
        resolvedLat: resolved.lat,
        resolvedLng: resolved.lng,
        coordsSource: resolved.coordsSource,
        totalOnlineVendors: eligible.length,
        nearestDistanceKm: eligible.length > 0 ? eligible[0].distanceKm : null,
        rings,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Preview failed' });
    }
  });

  // 3B. POST /api/pymodel/smart-search (Python natural-language intent + nearby vendor ranking)
  app.post('/api/pymodel/smart-search', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        query?: string;
        mode?: 'service' | 'product';
        category?: string;
        city?: string;
        areaName?: string;
        postalCode?: string;
        lat?: number;
        lng?: number;
        hasCoords?: boolean;
      };

      const query = typeof body.query === 'string' ? body.query.trim().slice(0, 300) : '';
      const mode: 'service' | 'product' = body.mode === 'product' ? 'product' : 'service';
      const category = typeof body.category === 'string' ? body.category.trim().slice(0, 100) : '';

      const pyResult = (await runPythonModel({
        action: 'smart_search',
        query,
        mode,
        category,
      })) as {
        ok?: boolean;
        mode?: string;
        query?: string;
        primaryCategory?: string;
        matchedCategories?: Array<{ category: string; confidence: number }>;
        extractedKeywords?: string[];
        detectedMaxPrice?: number | null;
        detectedCity?: string;
        detectedPostalCode?: string;
        summary?: string;
      };

      const city =
        (typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '') ||
        String(pyResult.detectedCity || '').trim();
      const areaName = typeof body.areaName === 'string' ? body.areaName.trim().slice(0, 80) : '';
      const postalCode =
        (typeof body.postalCode === 'string' ? body.postalCode.trim().slice(0, 16) : '') ||
        String(pyResult.detectedPostalCode || '').trim();

      let lat = Number(body.lat);
      let lng = Number(body.lng);
      let hasCoords =
        Boolean(body.hasCoords) &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001);
      let resolvedCity = city;
      let resolvedArea = areaName;
      let resolvedPin = postalCode;
      let coordsSource = hasCoords ? 'gps' : 'default';

      if (!hasCoords && (postalCode || city || areaName)) {
        const queryStr = [areaName && areaName !== city ? areaName : '', city, postalCode]
          .filter(Boolean)
          .join(', ');
        const geo = queryStr ? await googleMapsForwardGeocode(queryStr) : null;
        if (geo && !geo.quotaExceeded && (Math.abs(geo.lat) > 0.001 || Math.abs(geo.lng) > 0.001)) {
          lat = geo.lat;
          lng = geo.lng;
          hasCoords = true;
          coordsSource = 'google_maps';
          if (!resolvedCity && geo.city) resolvedCity = geo.city;
          if (!resolvedArea && (geo.areaName || geo.city)) {
            resolvedArea = geo.areaName || geo.city;
          }
          if (!resolvedPin && geo.postalCode) resolvedPin = geo.postalCode;
        } else {
          const fallback = resolveGeoCoordinates({ city, postalCode });
          if (fallback.coordsSource !== 'default') {
            lat = fallback.lat;
            lng = fallback.lng;
            hasCoords = true;
            coordsSource = fallback.coordsSource;
          }
        }
      }

      const matchedCatNames = (pyResult.matchedCategories || []).map((m) => m.category);
      const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
      let nearbyVendorMatches: Array<{
        vendorId: string;
        businessName: string;
        city: string;
        areaName: string;
        postalCode: string;
        categories: string[];
        distanceKm: number;
      }> = [];

      if (hasCoords) {
        const eligible = findEligibleVendorsWithDistance(vendors, {
          broadcastType: mode === 'service' ? 'service' : 'order',
          category: matchedCatNames[0] || category || '',
          buyerId: '',
          buyerLat: lat,
          buyerLng: lng,
          preferredVendorId: '',
        });
        nearbyVendorMatches = eligible.slice(0, 20).map((e) => ({
          vendorId: e.vendor.vendorId,
          businessName: e.vendor.businessName,
          city: e.vendor.city,
          areaName: e.vendor.areaName,
          postalCode: e.vendor.postalCode,
          categories: e.vendor.categories || [],
          distanceKm: Number(e.distanceKm.toFixed(1)),
        }));
      }

      res.json({
        ok: true,
        mode,
        query,
        primaryCategory: pyResult.primaryCategory || '',
        matchedCategories: pyResult.matchedCategories || [],
        extractedKeywords: pyResult.extractedKeywords || [],
        detectedMaxPrice: pyResult.detectedMaxPrice ?? null,
        summary: pyResult.summary || 'Showing matching nearby options.',
        resolvedLocation: {
          city: resolvedCity,
          areaName: resolvedArea,
          postalCode: resolvedPin,
          lat: hasCoords ? lat : 0,
          lng: hasCoords ? lng : 0,
          hasCoords,
          coordsSource,
        },
        nearbyVendorMatches,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Python smart search failed.',
      });
    }
  });

  // 4. POST /api/geo-dispatch/broadcasts (Start an expanding-radius dispatch for an Order or Service Booking)
  app.post('/api/geo-dispatch/broadcasts', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as {
        broadcastType?: 'order' | 'service';
        referenceId?: string;
        referenceNumber?: string;
        category?: string;
        title?: string;
        itemSummary?: string;
        amount?: number;
        paymentMethod?: string;
        preferredVendorId?: string;
        buyerName?: string;
        buyerPhone?: string;
        buyerAddress?: string;
        buyerCity?: string;
        buyerPostalCode?: string;
        buyerLat?: number;
        buyerLng?: number;
        buyerHasGps?: boolean;
        ringTimeoutSeconds?: number;
      };

      const broadcastType: 'order' | 'service' =
        body.broadcastType === 'service' ? 'service' : 'order';
      const referenceId = String(body.referenceId || '').trim().slice(0, 128);
      const referenceNumber = String(body.referenceNumber || referenceId).trim().slice(0, 48);
      if (!referenceId) {
        res.status(400).json({ error: 'referenceId is required.' });
        return;
      }

      const created = launchGeoBroadcastInternal({
        broadcastType,
        referenceId,
        referenceNumber,
        category: String(body.category || 'Multi-Category'),
        title: String(body.title || 'Customer Request'),
        itemSummary: String(body.itemSummary || ''),
        amount: Number(body.amount) || 0,
        paymentMethod: String(body.paymentMethod || 'UPI'),
        preferredVendorId: String(body.preferredVendorId || ''),
        buyerId: caller.uid,
        buyerName: String(body.buyerName || caller.name || 'Customer'),
        buyerPhone: String(body.buyerPhone || ''),
        buyerAddress: String(body.buyerAddress || ''),
        buyerCity: String(body.buyerCity || ''),
        buyerPostalCode: String(body.buyerPostalCode || ''),
        buyerLat: body.buyerLat,
        buyerLng: body.buyerLng,
        buyerHasGps: body.buyerHasGps,
        ringTimeoutSeconds: body.ringTimeoutSeconds,
      });
      res.status(201).json({ broadcast: created });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 5. GET /api/geo-dispatch/broadcasts?scope=buyer|vendor|all&type=order|service
  app.get('/api/geo-dispatch/broadcasts', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'buyer').trim().toLowerCase();
      const typeFilter = String(req.query.type || '').trim().toLowerCase();

      const all = evaluateAndEscalateBroadcasts(Date.now()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );

      const filterByType = (list: ServerGeoBroadcast[]) =>
        typeFilter === 'order' || typeFilter === 'service'
          ? list.filter((b) => b.broadcastType === typeFilter)
          : list;

      if (scope === 'all') {
        if (!access.isEmployee && !access.isAdmin) {
          res.status(403).json({ error: 'Staff access required.' });
          return;
        }
        res.json({ broadcasts: filterByType(all) });
        return;
      }

      if (scope === 'vendor') {
        // Return broadcasts where this vendor was pinged or accepted (hide buyer full phone/address until accepted by this vendor!)
        const mine = filterByType(all)
          .filter(
            (b) =>
              b.acceptedByVendorId === caller.uid ||
              b.pings.some((p) => p.vendorId === caller.uid)
          )
          .map((b) => {
            if (b.acceptedByVendorId === caller.uid) return b;
            return {
              ...b,
              buyerPhone: '',
              buyerAddress: `${b.buyerCity || 'Nearby Area'}${b.buyerPostalCode ? ` · PIN ${b.buyerPostalCode}` : ''}`,
            };
          });
        res.json({ broadcasts: mine });
        return;
      }

      // Default: buyer's own broadcasts
      res.json({ broadcasts: filterByType(all).filter((b) => b.buyerId === caller.uid) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 6. POST /api/geo-dispatch/broadcasts/:broadcastId/respond (Pinged vendor accepts or declines)
  app.post('/api/geo-dispatch/broadcasts/:broadcastId/respond', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const broadcastId = String(req.params.broadcastId || '').trim();
      if (!/^geo_[a-f0-9]{16}$/.test(broadcastId)) {
        res.status(400).json({ error: 'Invalid broadcast ID.' });
        return;
      }

      const body = (req.body || {}) as { action?: 'accept' | 'decline'; declineReason?: string };
      const action = body.action === 'decline' ? 'decline' : 'accept';
      const declineReason = String(body.declineReason || '').trim().slice(0, 140);

      const broadcasts = evaluateAndEscalateBroadcasts(Date.now());
      const idx = broadcasts.findIndex((b) => b.broadcastId === broadcastId);
      if (idx === -1) {
        res.status(404).json({ error: 'Broadcast not found.' });
        return;
      }

      const broadcast = broadcasts[idx];
      const ping = broadcast.pings.find((p) => p.vendorId === caller.uid);
      if (!ping) {
        res.status(403).json({ error: 'This nearby dispatch was not assigned to your store.' });
        return;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (action === 'accept') {
        if (broadcast.status !== 'searching') {
          res.status(409).json({
            error:
              broadcast.status === 'accepted'
                ? `Already accepted by ${broadcast.acceptedByName}.`
                : `This request is currently ${broadcast.status}.`,
            broadcast,
          });
          return;
        }
        ping.status = 'accepted';
        ping.respondedAt = nowIso;
        for (const other of broadcast.pings) {
          if (other.vendorId !== caller.uid && other.status === 'pending') {
            other.status = 'expired';
            other.respondedAt = nowIso;
          }
        }
        broadcast.status = 'accepted';
        broadcast.acceptedByVendorId = caller.uid;
        broadcast.acceptedByName = ping.vendorName;
        broadcast.acceptedDistanceKm = ping.distanceKm;
        broadcast.acceptedRingIndex = ping.ringIndex;
        broadcast.nextEscalateAt = null;
        broadcast.updatedAt = nowIso;
        broadcast.escalationLog.push({
          ringIndex: ping.ringIndex,
          radiusKm: ping.radiusKm,
          radiusLabel: formatRingLabel(ping.radiusKm),
          notifiedCount: 1,
          reason: `Accepted by ${ping.vendorName} (${ping.distanceKm.toFixed(1)} km away)`,
          at: nowIso,
        });
        broadcasts[idx] = broadcast;
        writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);
        res.json({ broadcast });
        return;
      }

      // Decline: mark declined & if all current-ring pings declined, immediately expand to next further ring!
      if (ping.status === 'pending') {
        ping.status = 'declined';
        ping.respondedAt = nowIso;
        if (declineReason) ping.declineReason = declineReason;
        broadcast.updatedAt = nowIso;

        const currentRingPings = broadcast.pings.filter(
          (p) => p.ringIndex === broadcast.currentRingIndex
        );
        const allDeclined =
          currentRingPings.length > 0 && currentRingPings.every((p) => p.status === 'declined');
        if (allDeclined && broadcast.status === 'searching') {
          const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
          dispatchNextAvailableRing(
            broadcast,
            vendors,
            broadcast.currentRingIndex + 1,
            `${ping.vendorName} declined — immediately expanding search further`,
            nowMs
          );
        }
        broadcasts[idx] = broadcast;
        writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);
      }

      res.json({ broadcast });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 7. POST /api/geo-dispatch/broadcasts/:broadcastId/escalate (Buyer or Staff manually expands to next further ring now)
  app.post('/api/geo-dispatch/broadcasts/:broadcastId/escalate', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const broadcastId = String(req.params.broadcastId || '').trim();
      if (!/^geo_[a-f0-9]{16}$/.test(broadcastId)) {
        res.status(400).json({ error: 'Invalid broadcast ID.' });
        return;
      }

      const broadcasts = evaluateAndEscalateBroadcasts(Date.now());
      const idx = broadcasts.findIndex((b) => b.broadcastId === broadcastId);
      if (idx === -1) {
        res.status(404).json({ error: 'Broadcast not found.' });
        return;
      }

      const broadcast = broadcasts[idx];
      const isStaff = access.isEmployee || access.isAdmin;
      if (!isStaff && broadcast.buyerId !== caller.uid) {
        res.status(403).json({ error: 'Only the customer or staff can expand this search.' });
        return;
      }
      if (broadcast.status !== 'searching' && broadcast.status !== 'exhausted') {
        res.json({ broadcast });
        return;
      }

      const nowMs = Date.now();
      const body = (req.body || {}) as { forceAppTeam?: boolean };
      if (body.forceAppTeam) {
        escalateBroadcastToAppTeam(
          broadcast,
          isStaff
            ? 'Manually escalated by Staff to Employee Support & App Team'
            : 'Customer requested direct D-Zone App Team fulfillment',
          nowMs
        );
      } else {
        const vendors = readJsonArray<ServerVendorLocation>(VENDOR_LOCATIONS_PATH);
        const nextRingIndex =
          broadcast.status === 'exhausted'
            ? broadcast.ringsKm.length - 1
            : Math.min(broadcast.currentRingIndex + 1, broadcast.ringsKm.length - 1);

        broadcast.status = 'searching';
        dispatchNextAvailableRing(
          broadcast,
          vendors,
          nextRingIndex,
          'Manual expansion requested — notifying further vendors now',
          nowMs
        );
      }
      broadcasts[idx] = broadcast;
      writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);

      res.json({ broadcast });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 7b. PATCH /api/geo-dispatch/broadcasts/:broadcastId/app-team (Employee/Admin fulfills escalated order directly)
  app.patch('/api/geo-dispatch/broadcasts/:broadcastId/app-team', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isEmployee && !access.isAdmin) {
        res.status(403).json({ error: 'Employee or Admin access required.' });
        return;
      }

      const broadcastId = String(req.params.broadcastId || '').trim();
      if (!/^geo_[a-f0-9]{16}$/.test(broadcastId)) {
        res.status(400).json({ error: 'Invalid broadcast ID.' });
        return;
      }

      const body = (req.body || {}) as {
        appTeamStatus?: 'claimed' | 'out_for_delivery' | 'delivered';
        note?: string;
      };
      const nextStatus = body.appTeamStatus;
      if (
        nextStatus !== 'claimed' &&
        nextStatus !== 'out_for_delivery' &&
        nextStatus !== 'delivered'
      ) {
        res.status(400).json({ error: 'Invalid App Team fulfillment status.' });
        return;
      }
      const note = String(body.note || '').trim().slice(0, 220);

      const broadcasts = evaluateAndEscalateBroadcasts(Date.now());
      const idx = broadcasts.findIndex((b) => b.broadcastId === broadcastId);
      if (idx === -1) {
        res.status(404).json({ error: 'Broadcast not found.' });
        return;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const broadcast = broadcasts[idx];
      const actorName = access.employeeRecord?.fullName || caller.name || caller.email;

      if (broadcast.status === 'searching' || broadcast.status === 'exhausted') {
        escalateBroadcastToAppTeam(
          broadcast,
          `Claimed directly by ${actorName} (D-Zone App Team)`,
          nowMs
        );
      }

      broadcast.appTeamStatus = nextStatus;
      broadcast.appTeamAssigneeEmail = caller.email;
      broadcast.appTeamAssigneeName = actorName;
      if (note) broadcast.appTeamNote = note;
      broadcast.updatedAt = nowIso;

      const stageLabel =
        nextStatus === 'claimed'
          ? `Claimed by ${actorName} (D-Zone App Team) — preparing order`
          : nextStatus === 'out_for_delivery'
            ? `Out for delivery by D-Zone App Team (${actorName})`
            : `Delivered successfully by D-Zone App Team (${actorName})`;

      broadcast.escalationLog.push({
        ringIndex: broadcast.currentRingIndex,
        radiusKm: broadcast.currentRadiusKm,
        radiusLabel: 'D-Zone App Team',
        notifiedCount: 1,
        reason: note ? `${stageLabel} · ${note}` : stageLabel,
        at: nowIso,
      });

      broadcasts[idx] = broadcast;
      writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);

      // Sync linked Support Ticket
      if (broadcast.supportTicketId) {
        try {
          const tickets = readSupportTickets();
          const tIdx = tickets.findIndex((t) => t.ticketId === broadcast.supportTicketId);
          if (tIdx !== -1) {
            const ticket = tickets[tIdx];
            ticket.assignedToEmail = caller.email;
            ticket.assignedToName = actorName;
            if (!ticket.firstRespondedAt) ticket.firstRespondedAt = nowIso;
            if (nextStatus === 'delivered') {
              ticket.status = 'resolved';
              ticket.resolvedAt = nowIso;
              ticket.resolutionSummary =
                note || `Fulfilled and delivered directly by D-Zone App Team (${actorName}).`;
            } else {
              ticket.status = 'in_progress';
            }
            ticket.messages.push({
              messageId: `msg_${crypto.randomBytes(6).toString('hex')}`,
              senderId: caller.uid,
              senderName: actorName,
              senderEmail: caller.email,
              senderRole: access.isAdmin ? 'admin' : 'employee',
              body: note ? `${stageLabel}. ${note}` : stageLabel,
              isInternal: false,
              createdAt: nowIso,
            });
            ticket.auditLog.push({
              at: nowIso,
              actorName,
              actorRole: access.isAdmin ? 'admin' : 'employee',
              action: `App Team Fulfillment: ${nextStatus.replace(/_/g, ' ')}`,
              note: note || stageLabel,
            });
            ticket.updatedAt = nowIso;
            tickets[tIdx] = ticket;
            writeSupportTickets(tickets);
          }
        } catch {
          // Non-blocking
        }
      }

      // Sync linked Delivery Dispatch
      if (broadcast.deliveryDispatchId) {
        try {
          const dispatches = readJsonArray<ServerDeliveryDispatch>(DELIVERY_DISPATCHES_PATH);
          const dIdx = dispatches.findIndex((d) => d.dispatchId === broadcast.deliveryDispatchId);
          if (dIdx !== -1) {
            const d = dispatches[dIdx];
            d.deliveryBoyEmail = caller.email;
            d.deliveryBoyName = actorName;
            if (nextStatus === 'claimed') {
              d.stage = 'picked';
              d.pickedAt = d.pickedAt || nowIso;
            } else if (nextStatus === 'out_for_delivery') {
              d.stage = 'taken';
              d.pickedAt = d.pickedAt || nowIso;
              d.takenAt = d.takenAt || nowIso;
            } else if (nextStatus === 'delivered') {
              d.stage = 'delivered';
              d.pickedAt = d.pickedAt || nowIso;
              d.takenAt = d.takenAt || nowIso;
              d.deliveredAt = nowIso;
            }
            if (note) d.deliveryNote = note;
            d.updatedAt = nowIso;
            dispatches[dIdx] = d;
            writeJsonArray(DELIVERY_DISPATCHES_PATH, dispatches);
          }
        } catch {
          // Non-blocking
        }
      }

      res.json({ broadcast });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 8. POST /api/geo-dispatch/broadcasts/:broadcastId/cancel (Buyer cancels broadcast)
  app.post('/api/geo-dispatch/broadcasts/:broadcastId/cancel', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const broadcastId = String(req.params.broadcastId || '').trim();
      if (!/^geo_[a-f0-9]{16}$/.test(broadcastId)) {
        res.status(400).json({ error: 'Invalid broadcast ID.' });
        return;
      }
      const broadcasts = readJsonArray<ServerGeoBroadcast>(VENDOR_BROADCASTS_PATH);
      const idx = broadcasts.findIndex((b) => b.broadcastId === broadcastId);
      if (idx === -1) {
        res.status(404).json({ error: 'Broadcast not found.' });
        return;
      }
      const broadcast = broadcasts[idx];
      if (broadcast.buyerId !== caller.uid) {
        res.status(403).json({ error: 'Only the customer can cancel this broadcast.' });
        return;
      }
      const nowIso = new Date().toISOString();
      broadcast.status = 'cancelled';
      broadcast.nextEscalateAt = null;
      for (const p of broadcast.pings) {
        if (p.status === 'pending') {
          p.status = 'expired';
          p.respondedAt = nowIso;
        }
      }
      broadcast.updatedAt = nowIso;
      broadcasts[idx] = broadcast;
      writeJsonArray(VENDOR_BROADCASTS_PATH, broadcasts);
      res.json({ broadcast });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // ============================================================================
  // SELLER & SERVICE SUPPLIER GOVERNMENT PROOF (KYC) VERIFICATION
  // ============================================================================
  const VENDOR_KYC_PATH = path.resolve(DATA_DIR, 'vendor_kyc.json');
  const KYC_UPLOADS_DIR = path.resolve(DATA_DIR, 'kyc_uploads');
  if (
    !VENDOR_KYC_PATH.startsWith(`${DATA_DIR}${path.sep}`) ||
    !KYC_UPLOADS_DIR.startsWith(`${DATA_DIR}${path.sep}`)
  ) {
    throw new Error('KYC data paths must stay confined within DATA_DIR.');
  }

  const ALLOWED_KYC_PROOF_TYPES = new Set([
    'Aadhaar Card',
    'PAN Card',
    'Driving Licence',
    'Passport',
    'Voter ID',
    'GST / Udyam Registration',
  ]);

  const ALLOWED_KYC_MIME_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
  };

  interface ServerVendorKycRecord {
    kycId: string;
    userId: string;
    userEmail: string;
    vendorRole: 'seller' | 'service_supplier';
    businessName: string;
    legalName: string;
    proofType: string;
    proofNumberMasked: string;
    secondaryProofType?: string;
    secondaryProofNumberMasked?: string;
    documentId: string;
    documentFileName: string;
    documentMimeType: string;
    documentSizeBytes: number;
    storedFileName: string;
    status: 'pending_review' | 'verified' | 'rejected';
    reviewNote: string;
    reviewedByEmail: string;
    reviewedAt: string | null;
    submittedAt: string;
    updatedAt: string;
  }

  function isAuthorizedDeliveryPartner(uid: string): boolean {
    const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH);
    return records.some(
      (r) => r.userId === uid && r.vendorRole === 'service_supplier' && r.status !== 'rejected'
    );
  }

  function maskGovernmentId(raw: string): string {
    const clean = raw.replace(/\s+/g, '').toUpperCase();
    if (clean.length <= 4) return clean;
    if (clean.length === 12 && /^\d{12}$/.test(clean)) {
      return `XXXX-XXXX-${clean.slice(-4)}`;
    }
    return `${'*'.repeat(Math.max(2, clean.length - 4))}${clean.slice(-4)}`;
  }

  function verifyKycFileMagicBytes(buf: Buffer, mime: string): boolean {
    if (buf.length < 4) return false;
    if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (mime === 'image/png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (mime === 'image/webp') {
      return (
        buf.length >= 12 &&
        buf.slice(0, 4).toString('ascii') === 'RIFF' &&
        buf.slice(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (mime === 'application/pdf') {
      return buf.slice(0, 4).toString('ascii') === '%PDF';
    }
    return false;
  }

  function sanitizeKycForClient(r: ServerVendorKycRecord) {
    const { storedFileName: _hidden, ...safe } = r;
    return safe;
  }

  // 1. POST /api/kyc/submit (Seller or Service Supplier uploads Government ID proof)
  app.post('/api/kyc/submit', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as {
        vendorRole?: string;
        businessName?: string;
        legalName?: string;
        proofType?: string;
        proofNumber?: string;
        secondaryProofType?: string;
        secondaryProofNumber?: string;
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
      };

      const vendorRole: 'seller' | 'service_supplier' =
        body.vendorRole === 'service_supplier' ? 'service_supplier' : 'seller';
      const businessName = String(body.businessName || '').trim().slice(0, 100);
      const legalName = String(body.legalName || '').trim().slice(0, 80);
      const proofType = String(body.proofType || '').trim();
      const rawProofNumber = String(body.proofNumber || '').trim().slice(0, 40);
      const secondaryProofType = String(body.secondaryProofType || '').trim();
      const rawSecondaryNumber = String(body.secondaryProofNumber || '').trim().slice(0, 40);

      if (legalName.length < 2) {
        res.status(400).json({ error: 'Please enter the exact Legal Name printed on your Government ID.' });
        return;
      }
      if (!ALLOWED_KYC_PROOF_TYPES.has(proofType)) {
        res.status(400).json({ error: 'Please select a valid Government Proof type.' });
        return;
      }
      if (rawProofNumber.replace(/[^a-zA-Z0-9]/g, '').length < 6) {
        res.status(400).json({ error: 'Please enter a valid Government ID number (at least 6 characters).' });
        return;
      }

      const mimeType = String(body.mimeType || '').trim().toLowerCase();
      const ext = ALLOWED_KYC_MIME_EXT[mimeType];
      if (!ext) {
        res.status(400).json({ error: 'Government proof file must be JPG, PNG, WEBP, or PDF.' });
        return;
      }

      const rawBase64 = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!rawBase64) {
        res.status(400).json({ error: 'Please attach a clear photo or PDF of your Government ID proof.' });
        return;
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length < 64 || buffer.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'Government proof file must be under 6 MB.' });
        return;
      }
      if (!verifyKycFileMagicBytes(buffer, mimeType)) {
        res.status(400).json({ error: 'Uploaded file content does not match its declared image/PDF format.' });
        return;
      }

      fs.mkdirSync(KYC_UPLOADS_DIR, { recursive: true });
      const documentId = `kdoc_${crypto.randomBytes(8).toString('hex')}`;
      const storedFileName = `${documentId}${ext}`;
      const targetPath = path.resolve(KYC_UPLOADS_DIR, storedFileName);
      if (!targetPath.startsWith(`${KYC_UPLOADS_DIR}${path.sep}`)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);

      const safeFileName =
        String(body.fileName || `government-proof${ext}`)
          .replace(/[^a-zA-Z0-9._\-\s]/g, '')
          .trim()
          .slice(0, 120) || `government-proof${ext}`;

      const nowIso = new Date().toISOString();
      const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH);
      const existingIdx = records.findIndex(
        (r) => r.userId === caller.uid && r.vendorRole === vendorRole
      );

      const record: ServerVendorKycRecord = {
        kycId:
          existingIdx >= 0
            ? records[existingIdx].kycId
            : `kyc_${crypto.randomBytes(8).toString('hex')}`,
        userId: caller.uid,
        userEmail: caller.email,
        vendorRole,
        businessName: businessName || legalName,
        legalName,
        proofType,
        proofNumberMasked: maskGovernmentId(rawProofNumber),
        secondaryProofType:
          secondaryProofType && ALLOWED_KYC_PROOF_TYPES.has(secondaryProofType)
            ? secondaryProofType
            : '',
        secondaryProofNumberMasked: rawSecondaryNumber
          ? maskGovernmentId(rawSecondaryNumber)
          : '',
        documentId,
        documentFileName: safeFileName,
        documentMimeType: mimeType,
        documentSizeBytes: buffer.length,
        storedFileName,
        status: 'pending_review',
        reviewNote: '',
        reviewedByEmail: '',
        reviewedAt: null,
        submittedAt: nowIso,
        updatedAt: nowIso,
      };

      if (existingIdx >= 0) {
        records[existingIdx] = record;
      } else {
        records.unshift(record);
      }
      writeJsonArray(VENDOR_KYC_PATH, records);

      res.status(201).json({ kyc: sanitizeKycForClient(record) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 2. GET /api/kyc/me (Authenticated user's Seller & Service Supplier KYC records)
  app.get('/api/kyc/me', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH).filter(
        (r) => r.userId === caller.uid
      );
      const seller = records.find((r) => r.vendorRole === 'seller') || null;
      const serviceSupplier = records.find((r) => r.vendorRole === 'service_supplier') || null;
      res.json({
        seller: seller ? sanitizeKycForClient(seller) : null,
        serviceSupplier: serviceSupplier ? sanitizeKycForClient(serviceSupplier) : null,
      });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 3. GET /api/kyc/submissions (Admin or Employee only — lists all Government Proof submissions)
  app.get('/api/kyc/submissions', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Authorized Admin or Employee access required.' });
        return;
      }
      const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map(sanitizeKycForClient);
      res.json({ submissions: records });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 4. GET /api/kyc/document/:documentId (Owner OR Admin/Employee only — downloads proof file safely)
  app.get('/api/kyc/document/:documentId', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const documentId = String(req.params.documentId || '').trim();
      if (!/^kdoc_[a-f0-9]{16}$/.test(documentId)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH);
      const record = records.find((r) => r.documentId === documentId);
      if (!record) {
        res.status(404).json({ error: 'Proof document not found.' });
        return;
      }
      if (record.userId !== caller.uid && !access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Access denied to this Government Proof document.' });
        return;
      }
      const filePath = path.resolve(KYC_UPLOADS_DIR, path.basename(record.storedFileName));
      if (!filePath.startsWith(`${KYC_UPLOADS_DIR}${path.sep}`) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Stored document file is unavailable.' });
        return;
      }
      res.setHeader('Content-Type', record.documentMimeType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.sendFile(filePath);
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // 5. PATCH /api/kyc/:kycId/review (Admin or Employee verifies or rejects a submitted Government Proof)
  app.patch('/api/kyc/:kycId/review', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      if (!access.isAdmin && !access.isEmployee) {
        res.status(403).json({ error: 'Authorized Admin or Employee access required.' });
        return;
      }
      const kycId = String(req.params.kycId || '').trim();
      if (!/^kyc_[a-f0-9]{16}$/.test(kycId)) {
        res.status(400).json({ error: 'Invalid KYC ID.' });
        return;
      }
      const body = (req.body || {}) as { status?: string; reviewNote?: string };
      const status =
        body.status === 'verified'
          ? 'verified'
          : body.status === 'rejected'
            ? 'rejected'
            : null;
      if (!status) {
        res.status(400).json({ error: 'Status must be verified or rejected.' });
        return;
      }
      const reviewNote = String(body.reviewNote || '').trim().slice(0, 240);
      if (status === 'rejected' && reviewNote.length < 3) {
        res.status(400).json({ error: 'Please provide a brief rejection reason.' });
        return;
      }

      const records = readJsonArray<ServerVendorKycRecord>(VENDOR_KYC_PATH);
      const idx = records.findIndex((r) => r.kycId === kycId);
      if (idx === -1) {
        res.status(404).json({ error: 'KYC submission not found.' });
        return;
      }
      const nowIso = new Date().toISOString();
      records[idx].status = status;
      records[idx].reviewNote = reviewNote;
      records[idx].reviewedByEmail = caller.email;
      records[idx].reviewedAt = nowIso;
      records[idx].updatedAt = nowIso;
      writeJsonArray(VENDOR_KYC_PATH, records);

      res.json({ kyc: sanitizeKycForClient(records[idx]) });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // ==================== LIVE ONLINE PRODUCT CATALOG & PYTHON DAILY AUTO-REFRESH ====================

  const CATALOG_REFRESHER_SCRIPT_PATH = serverConfig.storage.catalogRefresherScriptPath;
  const LIVE_CATALOG_JSON_PATH = path.resolve(DATA_DIR, 'live_online_catalog.json');
  let catalogRefreshInFlight: Promise<Record<string, unknown>> | null = null;

  function execPythonCatalogRefresher(
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    if (IS_VERCEL) {
      return invokeVercelPythonBridge('catalog', payload, 45000);
    }
    return new Promise((resolve, reject) => {
      const child = spawn('python3', [CATALOG_REFRESHER_SCRIPT_PATH], {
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
          reject(new Error('Python catalog refresher timed out.'));
        }
      }, 50000);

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
          reject(new Error(`Unable to start Python catalog refresher: ${err.message}`));
        }
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        try {
          const parsed = JSON.parse(stdout.trim() || '{}') as Record<string, unknown>;
          if (code !== 0 || typeof parsed.error === 'string') {
            reject(
              new Error(String(parsed.error || stderr.trim() || 'Python catalog refresh failed.'))
            );
            return;
          }
          resolve(parsed);
        } catch {
          reject(new Error(stderr.trim() || 'Invalid JSON from Python catalog refresher.'));
        }
      });

      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  }

  async function discoverGroundedBrandLaunches(): Promise<Record<string, unknown>[]> {
    const apiKey = getGeminiApiKey();
    if (!apiKey) return [];
    try {
      const ai = getGenAIClient();
      const today = new Date().toISOString().slice(0, 10);
      const response = await generateContentWithRetry(ai, {
        model: GEMINI_PRIMARY_MODEL,
        contents: `As of ${today}, search official brand websites and recent India product launch news to list 10 real, newly launched or latest-generation commercial products currently officially available in India across smartphones, laptops/audio, TVs/appliances, fashion/shoes, beauty/skincare, home/kitchen, and groceries/wellness.
Return ONLY a raw JSON array (no markdown fences) where each object has exact keys:
"brand", "title" (official model/pack name), "category" (must be one of: ${PRODUCT_CATEGORIES.join(' | ')}), "subCategory", "mrp" (exact integer official Indian MRP in INR), "description" (1-2 factual sentences with key real specs), "detailLabel" (short spec summary), "sourceName" (official brand website or publication), "sourceUrl" (real https URL).`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const rawText = (response.text || '').trim();
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const startIdx = cleaned.indexOf('[');
      const endIdx = cleaned.lastIndexOf(']');
      if (startIdx === -1 || endIdx <= startIdx) return [];
      const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      return Array.isArray(parsed) ? parsed.slice(0, 14) : [];
    } catch {
      return [];
    }
  }

  async function runDailyCatalogSync(options: {
    force?: boolean;
    useWebGrounding?: boolean;
  }): Promise<Record<string, unknown>> {
    if (catalogRefreshInFlight) {
      return catalogRefreshInFlight;
    }
    catalogRefreshInFlight = (async () => {
      let extraProducts: Record<string, unknown>[] = [];
      if (options.useWebGrounding) {
        extraProducts = await discoverGroundedBrandLaunches();
      }
      return execPythonCatalogRefresher({
        action: 'refresh',
        force: Boolean(options.force),
        extraProducts,
      });
    })();
    try {
      return await catalogRefreshInFlight;
    } finally {
      catalogRefreshInFlight = null;
    }
  }

  // GET /api/catalog/online — returns today's real online brand catalog (auto-refreshes via Python once per day)
  app.get('/api/catalog/online', async (_req: Request, res: Response) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (fs.existsSync(LIVE_CATALOG_JSON_PATH)) {
        const cached = JSON.parse(fs.readFileSync(LIVE_CATALOG_JSON_PATH, 'utf8')) as Record<
          string,
          unknown
        >;
        if (
          cached &&
          Array.isArray(cached.products) &&
          cached.products.length > 0 &&
          cached.lastRefreshDate === today
        ) {
          res.json(cached);
          return;
        }
      }
      const fresh = await runDailyCatalogSync({ force: false, useWebGrounding: false });
      res.json(fresh);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load online brand catalog.',
      });
    }
  });

  // POST /api/catalog/refresh — runs live Python crawl of brand websites, India launch news, and optional web search grounding
  app.post('/api/catalog/refresh', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { useWebGrounding?: boolean };
      const fresh = await runDailyCatalogSync({
        force: true,
        useWebGrounding: body.useWebGrounding !== false,
      });
      res.json(fresh);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to refresh online catalog.',
      });
    }
  });

  // POST /api/catalog/auto-discover — searches public GitHub medicine/product datasets first, then supplements with web discovery and permanently saves new models to the backend catalog
  app.post('/api/catalog/auto-discover', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { query?: string; category?: string };
      const queryStr = String(body.query || '').trim().slice(0, 120);
      const categoryStr = String(body.category || '').trim().slice(0, 60);
      if (!queryStr && (!categoryStr || categoryStr === 'All')) {
        res.status(400).json({ error: 'Provide a search query or category to auto-add models.' });
        return;
      }

      // 1. Live search public GitHub open-source datasets (Indian medicines, groceries, smartphones, multi-category retail)
      let githubResult: Record<string, unknown> = { ok: true, addedCount: 0, addedProducts: [] };
      try {
        githubResult = await execPythonCatalogRefresher({
          action: 'search_github',
          query: queryStr,
          category: categoryStr,
          limit: 18,
        });
      } catch {
        githubResult = { ok: true, addedCount: 0, addedProducts: [] };
      }

      const githubAddedCount = Number(githubResult.addedCount || 0);
      const githubAddedProducts = Array.isArray(githubResult.addedProducts)
        ? (githubResult.addedProducts as Record<string, unknown>[])
        : [];

      const apiKey = getGeminiApiKey();
      if (githubAddedCount >= 8 || !apiKey) {
        res.json({
          ok: true,
          addedCount: githubAddedCount,
          addedProducts: githubAddedProducts,
          totalProducts: githubResult.totalProducts,
          catalog: githubResult.catalog,
        });
        return;
      }

      // 2. Supplement with web search discovery for newer models not in public GitHub CSVs
      let existingTitles: string[] = [];
      if (fs.existsSync(LIVE_CATALOG_JSON_PATH)) {
        try {
          const cached = JSON.parse(fs.readFileSync(LIVE_CATALOG_JSON_PATH, 'utf8')) as {
            products?: Array<{ title?: string; category?: string; brand?: string }>;
          };
          const qLower = queryStr.toLowerCase();
          existingTitles = (cached.products || [])
            .filter((p) => {
              if (categoryStr && categoryStr !== 'All' && p.category !== categoryStr) return false;
              if (qLower) {
                const hay = `${p.brand || ''} ${p.title || ''}`.toLowerCase();
                return hay.includes(qLower);
              }
              return true;
            })
            .slice(0, 60)
            .map((p) => String(p.title || ''));
        } catch {
          existingTitles = [];
        }
      }

      let discovered: Record<string, unknown>[] = [];
      try {
        const ai = getGenAIClient();
        const targetDesc = queryStr
          ? `matching "${queryStr}"${categoryStr && categoryStr !== 'All' ? ` in category "${categoryStr}"` : ''}`
          : `in the "${categoryStr}" category (across diverse popular & mid-range/flagship brands sold in India)`;
        const excludeSnippet =
          existingTitles.length > 0
            ? `\nDo NOT repeat any of these existing models: ${existingTitles.slice(0, 40).join('; ')}.`
            : '';

        const response = await generateContentWithRetry(ai, {
          model: GEMINI_PRIMARY_MODEL,
          contents: `Find 12 real, currently available commercial products or Indian medicines sold in India ${targetDesc}. Include diverse real brands/manufacturers, exact model/medicine names, active salt compositions (for medicines) or storage/pack variants, factual descriptions, and official Indian MRP in INR.${excludeSnippet}
Return ONLY a raw JSON array (no markdown fences) where each object has exact keys:
"brand", "title", "category" (must be one of: ${PRODUCT_CATEGORIES.join(' | ')}), "subCategory", "mrp" (exact positive integer official Indian MRP in INR), "description" (1-2 factual sentences with key real specs or medicine composition), "detailLabel" (short spec or pack/salt summary), "sourceName" (official brand name), "sourceUrl" (valid https brand URL).`,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const rawText = (response.text || '').trim();
        const cleaned = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const startIdx = cleaned.indexOf('[');
        const endIdx = cleaned.lastIndexOf(']');
        if (startIdx !== -1 && endIdx > startIdx) {
          const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
          if (Array.isArray(parsed)) discovered = parsed.slice(0, 16);
        }
      } catch {
        discovered = [];
      }

      if (discovered.length === 0) {
        res.json({
          ok: true,
          addedCount: githubAddedCount,
          addedProducts: githubAddedProducts,
          totalProducts: githubResult.totalProducts,
          catalog: githubResult.catalog,
        });
        return;
      }

      const upserted = await execPythonCatalogRefresher({
        action: 'upsert_products',
        products: discovered,
      });
      const extraAdded = Array.isArray(upserted.addedProducts)
        ? (upserted.addedProducts as Record<string, unknown>[])
        : [];
      res.json({
        ...upserted,
        addedCount: githubAddedCount + Number(upserted.addedCount || 0),
        addedProducts: [...githubAddedProducts, ...extraAdded],
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to auto-discover catalog products.',
      });
    }
  });

  // POST /api/catalog/resolve-images — lazily fetches and permanently caches real product photos for visible catalog items
  app.post('/api/catalog/resolve-images', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { productIds?: string[]; batchLimit?: number };
      const productIds = Array.isArray(body.productIds)
        ? body.productIds.map((x) => String(x)).slice(0, 48)
        : undefined;
      const result = await execPythonCatalogRefresher({
        action: 'resolve_images',
        productIds,
        batchLimit: body.batchLimit || 32,
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to resolve product images.',
      });
    }
  });

  // GET /api/catalog/health — quick catalog backend readiness check
  app.get('/api/catalog/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      backend: IS_VERCEL ? 'vercel-node-catalog' : 'node-python-catalog',
      timestamp: new Date().toISOString(),
    });
  });

  // ==================== REAL-TIME UPI & CARD PAYMENTS (RAZORPAY) ====================

  interface PaymentLedgerRecord {
    gateway: 'razorpay';
    gatewayOrderId: string;
    paymentId: string;
    receipt: string;
    buyerUid: string;
    buyerEmail: string;
    buyerName: string;
    buyerPhone: string;
    purpose: 'product_order' | 'service_booking';
    requestedMethod: 'UPI' | 'CARD';
    actualMethod: string;
    instrumentSummary: string;
    amountPaise: number;
    amountInr: number;
    currency: 'INR';
    status: 'created' | 'paid' | 'failed' | 'refunded';
    orderReferences: string[];
    createdAt: string;
    verifiedAt?: string;
    updatedAt: string;
  }

  const PAYMENTS_LEDGER_PATH = path.resolve(DATA_DIR, 'payments_ledger.json');

  function readPaymentsLedger(): PaymentLedgerRecord[] {
    try {
      if (!fs.existsSync(PAYMENTS_LEDGER_PATH)) return [];
      const parsed = JSON.parse(fs.readFileSync(PAYMENTS_LEDGER_PATH, 'utf8'));
      return Array.isArray(parsed) ? (parsed as PaymentLedgerRecord[]) : [];
    } catch {
      return [];
    }
  }

  function writePaymentsLedger(records: PaymentLedgerRecord[]): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const trimmed = records.slice(-1500);
      const tmp = `${PAYMENTS_LEDGER_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf8');
      fs.renameSync(tmp, PAYMENTS_LEDGER_PATH);
    } catch {
      // Non-fatal on ephemeral serverless invocations
    }
  }

  function buildRazorpayAuthHeader(keyId: string, keySecret: string): string {
    return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
  }

  function timingSafeHexEqual(expectedHex: string, actualHex: string): boolean {
    if (!expectedHex || !actualHex) return false;
    const a = Buffer.from(expectedHex.trim().toLowerCase(), 'utf8');
    const b = Buffer.from(actualHex.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  // GET /api/payments/config — returns non-secret payment gateway readiness & publishable keyId
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    res.json({
      gateway: 'razorpay',
      configured: cfg.configured,
      mode: cfg.mode,
      keyId: cfg.configured ? cfg.keyId : '',
      currency: 'INR',
      supportedMethods: ['UPI', 'CARD', 'COD'],
    });
  });

  // POST /api/payments/create-order — creates a real Razorpay order for UPI or Card checkout
  app.post('/api/payments/create-order', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const cfg = getRazorpayConfig();
      if (!cfg.configured) {
        res.status(503).json({
          code: 'GATEWAY_NOT_CONFIGURED',
          error:
            'Real-time UPI & Card gateway is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets (or Vercel Environment Variables).',
        });
        return;
      }

      const body = (req.body || {}) as {
        amountInr?: number;
        method?: string;
        purpose?: string;
        description?: string;
        customerName?: string;
        customerPhone?: string;
      };

      const rawAmount = Number(body.amountInr);
      if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
        res.status(400).json({ error: 'Invalid payment amount (must be between ₹1 and ₹5,00,000).' });
        return;
      }

      const method = String(body.method || '').trim().toUpperCase();
      if (method !== 'UPI' && method !== 'CARD') {
        res.status(400).json({ error: 'Real-time gateway supports UPI or CARD payments.' });
        return;
      }

      const purpose =
        body.purpose === 'service_booking' ? 'service_booking' : 'product_order';
      const amountPaise = Math.round(rawAmount * 100);
      const amountInr = Math.round(rawAmount * 100) / 100;
      const receipt = `dz_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const customerName = String(body.customerName || caller.email.split('@')[0] || 'Customer')
        .trim()
        .slice(0, 80);
      const customerPhone = String(body.customerPhone || '').trim().slice(0, 24);

      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: buildRazorpayAuthHeader(cfg.keyId, cfg.keySecret),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          payment_capture: 1,
          notes: {
            buyerUid: caller.uid,
            buyerEmail: caller.email,
            purpose,
            requestedMethod: method,
          },
        }),
      });

      const rzpData = (await rzpRes.json().catch(() => ({}))) as {
        id?: string;
        amount?: number;
        currency?: string;
        receipt?: string;
        error?: { description?: string; reason?: string };
      };

      if (!rzpRes.ok || !rzpData.id) {
        res.status(502).json({
          error:
            rzpData.error?.description ||
            'Unable to initialize real-time payment order with Razorpay.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const ledger = readPaymentsLedger();
      ledger.push({
        gateway: 'razorpay',
        gatewayOrderId: rzpData.id,
        paymentId: '',
        receipt,
        buyerUid: caller.uid,
        buyerEmail: caller.email,
        buyerName: customerName,
        buyerPhone: customerPhone,
        purpose,
        requestedMethod: method,
        actualMethod: method.toLowerCase(),
        instrumentSummary: method === 'UPI' ? 'UPI' : 'Card',
        amountPaise,
        amountInr,
        currency: 'INR',
        status: 'created',
        orderReferences: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      writePaymentsLedger(ledger);

      res.json({
        gateway: 'razorpay',
        mode: cfg.mode,
        keyId: cfg.keyId,
        razorpayOrderId: rzpData.id,
        amountPaise,
        amountInr,
        currency: 'INR',
        receipt,
        method,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to create payment order.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 500;
      res.status(code).json({ error: msg });
    }
  });

  // POST /api/payments/verify — verifies Razorpay HMAC-SHA256 signature & confirms live payment status
  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const cfg = getRazorpayConfig();
      if (!cfg.configured) {
        res.status(503).json({ error: 'Payment gateway is not configured on the server.' });
        return;
      }

      const body = (req.body || {}) as {
        razorpayOrderId?: string;
        razorpayPaymentId?: string;
        razorpaySignature?: string;
      };

      const razorpayOrderId = String(body.razorpayOrderId || '').trim();
      const razorpayPaymentId = String(body.razorpayPaymentId || '').trim();
      const razorpaySignature = String(body.razorpaySignature || '').trim();

      if (
        !/^order_[A-Za-z0-9]+$/.test(razorpayOrderId) ||
        !/^pay_[A-Za-z0-9]+$/.test(razorpayPaymentId) ||
        !/^[a-f0-9]{64}$/i.test(razorpaySignature)
      ) {
        res.status(400).json({ error: 'Invalid payment verification parameters.' });
        return;
      }

      // 1. Verify HMAC-SHA256 signature using server-only RAZORPAY_KEY_SECRET
      const expectedSig = crypto
        .createHmac('sha256', cfg.keySecret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      if (!timingSafeHexEqual(expectedSig, razorpaySignature)) {
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }

      // 2. Check ledger ownership if present
      const ledger = readPaymentsLedger();
      const existingIdx = ledger.findIndex((r) => r.gatewayOrderId === razorpayOrderId);
      const existing = existingIdx >= 0 ? ledger[existingIdx] : null;
      if (existing && existing.buyerUid !== caller.uid) {
        res.status(403).json({ error: 'Payment order does not belong to this account.' });
        return;
      }

      // 3. Confirm real-time payment capture directly with Razorpay REST API
      const authHeader = buildRazorpayAuthHeader(cfg.keyId, cfg.keySecret);
      const pmtRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`,
        {
          method: 'GET',
          headers: { Authorization: authHeader, Accept: 'application/json' },
        }
      );

      const pmtData = (await pmtRes.json().catch(() => ({}))) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        vpa?: string;
        card?: { network?: string; last4?: string; type?: string };
        notes?: { buyerUid?: string; purpose?: string; requestedMethod?: string };
        error?: { description?: string };
      };

      if (!pmtRes.ok || pmtData.order_id !== razorpayOrderId) {
        res.status(400).json({
          error: pmtData.error?.description || 'Unable to confirm payment with Razorpay.',
        });
        return;
      }

      if (pmtData.notes?.buyerUid && pmtData.notes.buyerUid !== caller.uid) {
        res.status(403).json({ error: 'Payment record mismatch for this account.' });
        return;
      }

      if (existing && typeof pmtData.amount === 'number' && pmtData.amount !== existing.amountPaise) {
        res.status(400).json({ error: 'Paid amount does not match the order total.' });
        return;
      }

      let liveStatus = String(pmtData.status || '').toLowerCase();
      if (liveStatus === 'authorized' && typeof pmtData.amount === 'number') {
        const capRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}/capture`,
          {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ amount: pmtData.amount, currency: 'INR' }),
          }
        );
        if (capRes.ok) {
          liveStatus = 'captured';
        }
      }

      if (liveStatus !== 'captured' && liveStatus !== 'authorized') {
        res.status(400).json({
          error: `Payment was not completed (gateway status: ${liveStatus || 'unknown'}).`,
        });
        return;
      }

      const actualMethod = String(pmtData.method || existing?.requestedMethod || 'upi').toLowerCase();
      let instrumentSummary = actualMethod.toUpperCase();
      if (actualMethod === 'upi' && pmtData.vpa) {
        instrumentSummary = `UPI (${String(pmtData.vpa).slice(0, 64)})`;
      } else if (actualMethod === 'card' && pmtData.card) {
        const net = pmtData.card.network || 'Card';
        const last4 = pmtData.card.last4 ? `•••• ${pmtData.card.last4}` : '';
        instrumentSummary = `${net} ${last4}`.trim();
      }

      const nowIso = new Date().toISOString();
      const amountPaise = Number(pmtData.amount || existing?.amountPaise || 0);
      const amountInr = Math.round(amountPaise) / 100;

      if (existing) {
        ledger[existingIdx] = {
          ...existing,
          paymentId: razorpayPaymentId,
          actualMethod,
          instrumentSummary,
          status: 'paid',
          verifiedAt: nowIso,
          updatedAt: nowIso,
        };
      } else {
        ledger.push({
          gateway: 'razorpay',
          gatewayOrderId: razorpayOrderId,
          paymentId: razorpayPaymentId,
          receipt: `dz_${razorpayOrderId.slice(-8)}`,
          buyerUid: caller.uid,
          buyerEmail: caller.email,
          buyerName: caller.email.split('@')[0] || 'Customer',
          buyerPhone: '',
          purpose:
            pmtData.notes?.purpose === 'service_booking' ? 'service_booking' : 'product_order',
          requestedMethod: actualMethod === 'card' ? 'CARD' : 'UPI',
          actualMethod,
          instrumentSummary,
          amountPaise,
          amountInr,
          currency: 'INR',
          status: 'paid',
          orderReferences: [],
          createdAt: nowIso,
          verifiedAt: nowIso,
          updatedAt: nowIso,
        });
      }
      writePaymentsLedger(ledger);

      res.json({
        verified: true,
        gateway: 'razorpay',
        gatewayOrderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        method: actualMethod === 'card' ? 'CARD' : 'UPI',
        instrumentSummary,
        amountInr,
        paidAt: nowIso,
        status: 'paid',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to verify payment.';
      const code = msg.includes('Authentication') || msg.includes('Token') ? 401 : 500;
      res.status(code).json({ error: msg });
    }
  });

  // POST /api/payments/attach-orders — links created Firestore order/booking numbers to a verified payment
  app.post('/api/payments/attach-orders', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const body = (req.body || {}) as { paymentId?: string; references?: string[] };
      const paymentId = String(body.paymentId || '').trim();
      const references = Array.isArray(body.references)
        ? body.references
            .map((r) => String(r || '').trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : [];
      if (!paymentId || references.length === 0) {
        res.status(400).json({ error: 'Provide paymentId and order references.' });
        return;
      }

      const ledger = readPaymentsLedger();
      const idx = ledger.findIndex((r) => r.paymentId === paymentId && r.buyerUid === caller.uid);
      if (idx >= 0) {
        const mergedRefs = Array.from(new Set([...ledger[idx].orderReferences, ...references]));
        ledger[idx] = {
          ...ledger[idx],
          orderReferences: mergedRefs,
          updatedAt: new Date().toISOString(),
        };
        writePaymentsLedger(ledger);
      }
      res.json({ ok: true });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // GET /api/payments/my — returns verified real-time payment receipts for signed-in buyer (or all for Admin)
  app.get('/api/payments/my', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req);
      const access = resolveCallerAccess(caller);
      const scope = String(req.query.scope || 'mine').toLowerCase();
      const ledger = readPaymentsLedger();
      const filtered =
        scope === 'all' && access.isAdmin
          ? ledger
          : ledger.filter((r) => r.buyerUid === caller.uid);
      res.json({
        payments: filtered.slice(-100).reverse(),
      });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized' });
    }
  });

  // POST /api/payments/webhook — real-time Razorpay webhook receiver (HMAC-SHA256 verified over raw body)
  app.post('/api/payments/webhook', (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.webhookSecret) {
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }

    const signature = String(req.headers['x-razorpay-signature'] || '').trim();
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!signature || !rawBody) {
      res.status(400).json({ error: 'Missing webhook signature or payload.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', cfg.webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!timingSafeHexEqual(expected, signature)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const eventName = String(req.body?.event || '');
    const entity = req.body?.payload?.payment?.entity as
      | {
          id?: string;
          order_id?: string;
          method?: string;
          vpa?: string;
          card?: { network?: string; last4?: string };
        }
      | undefined;

    if (entity?.order_id) {
      const ledger = readPaymentsLedger();
      const idx = ledger.findIndex((r) => r.gatewayOrderId === entity.order_id);
      if (idx >= 0) {
        const nowIso = new Date().toISOString();
        if (eventName === 'payment.captured') {
          ledger[idx] = {
            ...ledger[idx],
            paymentId: entity.id || ledger[idx].paymentId,
            status: 'paid',
            verifiedAt: ledger[idx].verifiedAt || nowIso,
            updatedAt: nowIso,
          };
        } else if (eventName === 'payment.failed') {
          ledger[idx] = {
            ...ledger[idx],
            paymentId: entity.id || ledger[idx].paymentId,
            status: 'failed',
            updatedAt: nowIso,
          };
        } else if (eventName === 'refund.processed') {
          ledger[idx] = {
            ...ledger[idx],
            status: 'refunded',
            updatedAt: nowIso,
          };
        }
        writePaymentsLedger(ledger);
      }
    }

    res.json({ ok: true });
  });

  // On Vercel serverless, static files and cron/background jobs are handled by Vercel CDN + Cron.
  if (IS_VERCEL) {
    return app;
  }

  // Background image warmer: gently resolves un-imaged catalog products in small chunks so all models have cached real photos
  let backgroundWarmTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleCatalogImageWarm = (delayMs: number) => {
    if (backgroundWarmTimer) clearTimeout(backgroundWarmTimer);
    backgroundWarmTimer = setTimeout(async () => {
      try {
        if (!fs.existsSync(LIVE_CATALOG_JSON_PATH)) return;
        const result = await execPythonCatalogRefresher({
          action: 'resolve_images',
          batchLimit: 28,
        });
        const remaining = Number(result.remainingWithoutImages || 0);
        if (remaining > 0) {
          scheduleCatalogImageWarm(8000);
        }
      } catch {
        // Ignore transient network failures during background warming
      }
    }, delayMs);
  };
  scheduleCatalogImageWarm(12000);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(process.cwd(), 'dist');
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
    // Automatically discover & train on all current + newly added app features on server boot
    void runPythonModel({ action: 'sync_features', force: false }).catch((err) => {
      console.warn('Initial Python ML feature sync skipped:', err instanceof Error ? err.message : err);
    });
    // Automatically refresh real online product catalog via Python on boot & once every day
    void runDailyCatalogSync({ force: false, useWebGrounding: true }).catch((err) => {
      console.warn('Initial Python online catalog sync skipped:', err instanceof Error ? err.message : err);
    });
    setInterval(() => {
      void runDailyCatalogSync({ force: false, useWebGrounding: true }).catch(() => {
        // Daily background catalog sync
      });
    }, 60 * 60 * 1000);
  });

  return app;
}

const isDirectEntryPoint = (() => {
  if (IS_VERCEL) return false;
  try {
    const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
    const current = path.resolve(fileURLToPath(import.meta.url));
    return entry === current;
  } catch {
    return false;
  }
})();

if (isDirectEntryPoint) {
  createServerApp().catch((err) => {
    console.error('Failed to start D-Zone server:', err);
    process.exit(1);
  });
}

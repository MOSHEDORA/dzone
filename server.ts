import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  * "subCategory": concise item type (e.g., "Kurta", "5G Smartphone", "Basmati Rice", "Earbuds").
  * "variants": pick matching sizes/weights/storage from [${PRODUCT_SIZES.join(', ')}] with exact integer quantities based on what the user says (clothing -> XS-XXL/Free Size; groceries -> 250g/500g/1 kg/5 kg/500 ml/1 L/Pack of 2/Pack of 4; mobiles -> 64 GB/128 GB/256 GB/512 GB; general -> Standard).
  * Craft a clean, factual "description" (at least 15 chars) from the user's answers.
  * If user gives only selling price, ask if there is a higher MRP or confirm using the same price as MRP.
  * If user hasn't given a brand yet, ask for the brand (you may offer their store name${storeName ? ` "${storeName}"` : ''} as a quick reply).
- Required details to collect directly in chat before publishing:
  1. Product title
  2. Brand / label
  3. Category & sub-category (auto-infer from product)
  4. Selling price & MRP (NEVER invent prices — always ask!)
  5. Available sizes/variants & stock quantities (NEVER invent stock — always ask!)
  6. Colour/finish & material/key specs (ask if not obvious from user's message)
  7. Description (draft cleanly from their answers)
  8. At least 1 real product photo (Currently attached photos: ${photoCount}).
- CRITICAL PHOTO RULE:
  * If Currently attached photos is 0: NEVER set readyToApply = true. Once you have the text/price/stock details (or on the final step), explicitly ask the seller to tap the "Attach Photo" button right below in the chat to upload at least 1 product photo!
  * If Currently attached photos >= 1 and all other required details are filled: set readyToApply = true and let the seller know everything is complete and they can click "Publish Product Now" right here.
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

    if (title.length < 2) missing.push('Product Title');
    if (brand.length < 2) missing.push('Brand');
    if (!category) missing.push('Category');
    if (subCategory.length < 2) missing.push('Sub-Category');
    if (!Number.isFinite(price) || price <= 0) missing.push('Selling Price');
    if (sizes.length === 0 || totalStock <= 0) missing.push('Sizes & Stock Quantity');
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

    if (Array.isArray(src.variants)) {
      const sizes: string[] = [];
      const sizeStock: Record<string, number> = {};
      for (const item of src.variants) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const sz = typeof rec.size === 'string' ? rec.size.trim() : '';
        const qty = Math.floor(Number(rec.quantity));
        if (
          (PRODUCT_SIZES as readonly string[]).includes(sz) &&
          Number.isFinite(qty) &&
          qty >= 0 &&
          sizes.length < 10 &&
          !sizes.includes(sz)
        ) {
          sizes.push(sz);
          sizeStock[sz] = Math.min(100000, Math.max(0, qty));
        }
      }
      if (sizes.length > 0) {
        out.sizes = sizes;
        out.sizeStock = sizeStock;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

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

      const draftSummary =
        body.currentDraft && Object.keys(body.currentDraft).length > 0
          ? `\nCurrent extracted draft JSON:\n${JSON.stringify(body.currentDraft)}`
          : '';

      const prompt = `${transcript}${draftSummary}\n\nUpdate the draft JSON with every detail provided so far, auto-categorize cleanly, and reply with the next short question (or confirm it is ready to apply).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: buildSystemInstruction(mode, body.context),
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
      const verifiedMissing = computeMissingFields(mode, mergedDraftForCheck, body.context);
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

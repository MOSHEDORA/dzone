import type {
  EmployeeDepartment,
  EmployeeStatus,
  FinanceAccount,
  FinanceCategory,
  FinanceEntryType,
  GarmentSize,
  ProductCategory,
  ServiceCategory,
  SizeStockMap,
} from '../types';

export type AgentIntakeMode = 'product' | 'service' | 'employee' | 'finance';

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProductAgentDraft {
  title?: string;
  brand?: string;
  category?: ProductCategory;
  subCategory?: string;
  description?: string;
  price?: number;
  mrp?: number;
  color?: string;
  fabric?: string;
  sizes?: GarmentSize[];
  sizeStock?: SizeStockMap;
  imageUrls?: string[];
}

export interface ServiceAgentDraft {
  category?: ServiceCategory;
  title?: string;
  description?: string;
  durationMins?: number;
  price?: number;
  mrp?: number;
  warrantyDays?: number;
  stock?: number;
}

export interface EmployeeAgentDraft {
  fullName?: string;
  email?: string;
  phone?: string;
  roleTitle?: string;
  department?: EmployeeDepartment;
  monthlySalary?: number;
  status?: EmployeeStatus;
  joinedDate?: string;
  notes?: string;
}

export interface FinanceAgentDraft {
  type?: FinanceEntryType;
  category?: FinanceCategory;
  amount?: number;
  accountName?: FinanceAccount;
  counterparty?: string;
  entryDate?: string;
  notes?: string;
}

export type AnyAgentDraft =
  | ProductAgentDraft
  | ServiceAgentDraft
  | EmployeeAgentDraft
  | FinanceAgentDraft;

export interface FetchedAgentImage {
  mimeType: string;
  base64: string;
}

export interface AgentIntakeResponse<TDraft extends AnyAgentDraft = AnyAgentDraft> {
  assistantMessage: string;
  quickReplies: string[];
  draft: TDraft;
  missingFields: string[];
  readyToApply: boolean;
  fetchedImage?: FetchedAgentImage;
}

function normalizeAgentErrorMessage(raw: unknown, status: number): string {
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as {
          error?: { code?: number; message?: string; status?: string };
          message?: string;
        };
        const code = parsed.error?.code;
        const apiStatus = parsed.error?.status;
        if (code === 503 || apiStatus === 'UNAVAILABLE') {
          return 'The AI model is experiencing a temporary spike in demand. Please retry in a few seconds.';
        }
        if (code === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
          return 'AI rate limit reached. Please try again in a moment.';
        }
        if (parsed.error?.message) return parsed.error.message;
        if (parsed.message) return parsed.message;
      } catch {
        // Fall through to raw string
      }
    }
    return trimmed;
  }
  if (status === 503) {
    return 'The AI model is experiencing a temporary spike in demand. Please retry in a few seconds.';
  }
  if (status === 429) {
    return 'Agent rate limit reached. Please try again in a moment.';
  }
  return 'Could not reach the Listing Agent. Please try again.';
}

export async function runIntakeAgent<TDraft extends AnyAgentDraft>(params: {
  mode: AgentIntakeMode;
  messages: AgentChatMessage[];
  currentDraft?: Record<string, unknown>;
  context?: Record<string, unknown>;
}): Promise<AgentIntakeResponse<TDraft>> {
  const response = await fetch('/api/agent/intake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AgentIntakeResponse<TDraft>> & {
    error?: string | { code?: number; message?: string; status?: string };
  };

  if (!response.ok) {
    const rawErr =
      typeof data.error === 'string'
        ? data.error
        : data.error && typeof data.error === 'object'
          ? JSON.stringify({ error: data.error })
          : undefined;
    throw new Error(normalizeAgentErrorMessage(rawErr, response.status));
  }

  return {
    assistantMessage: data.assistantMessage || 'Got it! Share any remaining details.',
    quickReplies: Array.isArray(data.quickReplies) ? data.quickReplies : [],
    draft: (data.draft || {}) as TDraft,
    missingFields: Array.isArray(data.missingFields) ? data.missingFields : [],
    readyToApply: Boolean(data.readyToApply),
    fetchedImage:
      data.fetchedImage &&
      typeof data.fetchedImage.base64 === 'string' &&
      typeof data.fetchedImage.mimeType === 'string'
        ? data.fetchedImage
        : undefined,
  };
}

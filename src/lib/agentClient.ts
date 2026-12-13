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
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error ||
        (response.status === 429
          ? 'Agent rate limit reached. Please try again in a moment.'
          : 'Could not reach the Listing Agent. Please try again.')
    );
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

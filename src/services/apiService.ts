import { Person, Expense, Week, GroupSettings, Bill, AuthResponse, GroupBrief, MyTrackerSummary, TrackerEntry } from '../types';

export const BASE_URL = (import.meta.env.VITE_API_URL as string) || 'http://127.0.0.1:8000/api';

export interface SplitMeta {
  paidByMap?: Record<string, number>;
  customShares?: Record<string, number>;
  splitType?: 'equal' | 'unequal' | 'custom' | 'itemized';
  isSettled?: boolean;
}

export function encodeNotesWithMeta(userNotes: string | undefined, meta: SplitMeta): string | undefined {
  const hasPaidMap = meta.paidByMap && Object.keys(meta.paidByMap).length > 0;
  const hasCustomShares = meta.customShares && Object.keys(meta.customShares).length > 0;
  const hasSplitType = !!meta.splitType;
  const hasIsSettled = meta.isSettled !== undefined;

  if (!hasPaidMap && !hasCustomShares && !hasSplitType && !hasIsSettled) {
    return userNotes || undefined;
  }

  const metaStr = JSON.stringify({
    paidByMap: meta.paidByMap,
    customShares: meta.customShares,
    splitType: meta.splitType,
    isSettled: meta.isSettled
  });

  const prefix = `[SPLIT_META:${metaStr}]`;
  const cleanUserNotes = (userNotes || '').replace(/\[SPLIT_META:.*?\]/g, '').trim();
  if (!cleanUserNotes) return prefix;
  return `${prefix} ${cleanUserNotes}`;
}

export function decodeNotesWithMeta(rawNotes: string | undefined): { notes?: string; meta?: SplitMeta } {
  if (!rawNotes) return { notes: undefined, meta: undefined };
  const match = rawNotes.match(/\[SPLIT_META:(.*?)\]/);
  if (!match) return { notes: rawNotes, meta: undefined };
  try {
    const meta: SplitMeta = JSON.parse(match[1]);
    const cleanNotes = rawNotes.replace(/\[SPLIT_META:.*?\]/g, '').trim() || undefined;
    return { notes: cleanNotes, meta };
  } catch (err) {
    return { notes: rawNotes, meta: undefined };
  }
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = localStorage.getItem('sharesplit_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const groupId = localStorage.getItem('sharesplit_active_group_id');
  if (groupId) {
    headers['X-Group-Id'] = groupId;
  }
  return headers;
}

export async function authFetch(url: string, init?: RequestInit): Promise<Response> {
  const authHeaders = getAuthHeaders();
  const mergedHeaders = {
    ...authHeaders,
    ...(init?.headers || {})
  };
  return fetch(url, {
    ...init,
    headers: mergedHeaders
  });
}

async function handleResponse(res: Response) {
  if (!res.ok) {
    let detail = 'API Request Failed';
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {}
    const error = new Error(detail) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  if (res.status === 204) {
    return null;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function parseExpenseFromApi(e: any): Expense {
  const { notes: decodedNotes, meta } = decodeNotesWithMeta(e.notes);

  return {
    id: e.id,
    description: e.description,
    category: e.category,
    date: e.date,
    type: meta?.splitType === 'unequal' || meta?.splitType === 'custom' ? 'custom' : e.type,
    splitType: meta?.splitType,
    paidByMap: meta?.paidByMap,
    customShares: meta?.customShares,
    isSettled: meta?.isSettled,
    source: e.source,
    paidBy: e.paid_by,
    totalAmount: e.total_amount,
    participants: e.participants
      ? e.participants.map((p: any) => (typeof p === 'string' ? p : p.member_id || p.id))
      : [],
    items: e.items
      ? e.items.map((i: any) => ({
          id: i.id,
          name: i.name,
          amount: i.amount,
          participants: i.participants
            ? i.participants.map((ip: any) => (typeof ip === 'string' ? ip : ip.member_id || ip.id))
            : []
        }))
      : undefined,
    notes: decodedNotes,
    billId: e.bill_id || null,
    createdAt: e.created_at,
    weekId: e.week_id
  };
}

function normalizeGroupBrief(g: any): GroupBrief {
  return {
    id: g.id,
    name: g.name,
    currency: g.currency || '₹',
    weekStartDay: g.week_start_day || g.weekStartDay || 'Monday',
    groupType: g.group_type || g.groupType || 'home',
    group_type: g.group_type || g.groupType || 'home',
    inviteCode: g.invite_code || g.inviteCode,
    role: g.role || 'member'
  };
}

const DIRECT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-flash-latest'
];

async function parseReceiptDirectlyWithGemini(imageBase64: string, apiKey: string): Promise<{
  storeName: string;
  category: string;
  date?: string;
  deliveryFee?: number;
  handlingFee?: number;
  discount?: number;
  items: { name: string; amount: number }[];
}> {
  let mimeType = 'image/jpeg';
  let rawB64 = imageBase64;
  if (imageBase64.includes(',')) {
    const [headerPart, dataPart] = imageBase64.split(',', 2);
    rawB64 = dataPart;
    const match = headerPart.match(/data:(.*?);base64/);
    if (match && match[1]) mimeType = match[1];
  }

  const prompt = `You are an expert receipt parser.
Analyze this receipt image (delivery app screenshot like Blinkit/Zepto/Instamart, or a paper slip).
Read all purchased items, individual item prices, extra delivery/surge charges, handling fees, and discounts accurately.

Extract:
1. storeName: Name of the merchant or store (e.g. Blinkit, Zepto, Swiggy Instamart, D-Mart, Supermarket, Restaurant).
2. category: One of "Blinkit", "Groceries", "Food", "Travel", "Household", "Other".
3. date: Receipt date in "YYYY-MM-DD" format (infer current year 2026 if not specified).
4. items: Array of purchased grocery or menu items.
   - For each item:
     "name": item title
     "amount": final price for that item as a float
   - CRITICAL: DO NOT include "Item Bill", "Subtotal", "Total Order Bill Details", "Bill Details", "Grand Total", or fee lines inside "items"!
5. deliveryFee: Sum of Delivery Fee and Demand Surge Fee if present (float). If none, 0.0.
6. handlingFee: Handling charge / fee / packaging charge / platform fee if present. If none, 0.0.
7. discount: Offer discount, coupon, or promotional savings as a positive float. If none, 0.0.

Format your output as strict JSON with this exact schema:
{
  "storeName": "Blinkit",
  "category": "Blinkit",
  "date": "2026-10-28",
  "deliveryFee": 46.0,
  "handlingFee": 7.0,
  "discount": 46.0,
  "items": [{ "name": "Item", "amount": 46.0 }]
}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: rawB64 } }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 4096,
      response_mime_type: 'application/json'
    }
  };

  let lastError = 'Gemini API request failed';
  for (const model of DIRECT_GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        const errJson = await resp.json().catch(() => null);
        lastError = errJson?.error?.message || `HTTP ${resp.status}`;
        continue;
      }

      const data = await resp.json();
      const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
      const textParts = parts.filter((p) => p?.text && !p?.thought).map((p) => p.text);
      let cleanText = (textParts[textParts.length - 1] || parts[0]?.text || '').trim();
      if (cleanText.startsWith('```json')) cleanText = cleanText.slice(7);
      else if (cleanText.startsWith('```')) cleanText = cleanText.slice(3);
      if (cleanText.endsWith('```')) cleanText = cleanText.slice(0, -3);
      const parsed = JSON.parse(cleanText.trim());

      return {
        storeName: parsed.storeName || 'Blinkit',
        category: parsed.category || 'Blinkit',
        date: parsed.date || undefined,
        deliveryFee: Number(parsed.deliveryFee) || 0,
        handlingFee: Number(parsed.handlingFee) || 0,
        discount: Number(parsed.discount) || 0,
        items: Array.isArray(parsed.items) ? parsed.items : []
      };
    } catch (e: any) {
      lastError = e?.message || lastError;
    }
  }
  throw new Error(lastError);
}

export const apiService = {
  auth: {
    async register(data: { email: string; password: string; name: string; group_name?: string; invite_code?: string }): Promise<AuthResponse> {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const dataRes = await handleResponse(res);
      if (dataRes.access_token) {
        localStorage.setItem('sharesplit_token', dataRes.access_token);
        if (dataRes.active_group_id) {
          localStorage.setItem('sharesplit_active_group_id', dataRes.active_group_id);
        }
      }
      if (dataRes.groups) {
        dataRes.groups = dataRes.groups.map(normalizeGroupBrief);
      }
      return dataRes;
    },

    async login(data: { email: string; password: string }): Promise<AuthResponse> {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const dataRes = await handleResponse(res);
      if (dataRes.access_token) {
        localStorage.setItem('sharesplit_token', dataRes.access_token);
        if (dataRes.active_group_id) {
          localStorage.setItem('sharesplit_active_group_id', dataRes.active_group_id);
        }
      }
      if (dataRes.groups) {
        dataRes.groups = dataRes.groups.map(normalizeGroupBrief);
      }
      return dataRes;
    },

    async resetPassword(data: { email: string; new_password: string }): Promise<AuthResponse> {
      const res = await fetch(`${BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const dataRes = await handleResponse(res);
      if (dataRes.access_token) {
        localStorage.setItem('sharesplit_token', dataRes.access_token);
        if (dataRes.active_group_id) {
          localStorage.setItem('sharesplit_active_group_id', dataRes.active_group_id);
        }
      }
      if (dataRes.groups) {
        dataRes.groups = dataRes.groups.map(normalizeGroupBrief);
      }
      return dataRes;
    },

    async sendResetOTP(email: string): Promise<{ status: string; message: string; dev_code?: string }> {
      const res = await fetch(`${BASE_URL}/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      return handleResponse(res);
    },

    async validateResetOTP(data: { email: string; otp_code: string }): Promise<{ status: string; message: string }> {
      const res = await fetch(`${BASE_URL}/auth/forgot-password/validate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      return handleResponse(res);
    },

    async verifyResetOTP(data: { email: string; otp_code: string; new_password: string }): Promise<AuthResponse> {

      const res = await fetch(`${BASE_URL}/auth/forgot-password/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const dataRes = await handleResponse(res);
      if (dataRes.access_token) {
        localStorage.setItem('sharesplit_token', dataRes.access_token);
        if (dataRes.active_group_id) {
          localStorage.setItem('sharesplit_active_group_id', dataRes.active_group_id);
        }
      }
      if (dataRes.groups) {
        dataRes.groups = dataRes.groups.map(normalizeGroupBrief);
      }
      return dataRes;
    },


    async getMe(): Promise<AuthResponse> {
      const res = await authFetch(`${BASE_URL}/auth/me`);
      const dataRes = await handleResponse(res);
      if (dataRes.groups) {
        dataRes.groups = dataRes.groups.map(normalizeGroupBrief);
      }
      return dataRes;
    },

    logout() {
      localStorage.removeItem('sharesplit_token');
      localStorage.removeItem('sharesplit_active_group_id');
      localStorage.removeItem('sharesplit_cached_data_v1');
    }
  },

  groups: {
    async create(name: string, currency = '₹', groupType: 'home' | 'trip' = 'home'): Promise<GroupBrief> {
      const res = await authFetch(`${BASE_URL}/groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, currency, group_type: groupType })
      });
      const data = await handleResponse(res);
      return normalizeGroupBrief(data);
    },

    async join(inviteCode: string): Promise<GroupBrief> {
      const res = await authFetch(`${BASE_URL}/groups/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite_code: inviteCode })
      });
      const data = await handleResponse(res);
      return normalizeGroupBrief(data);
    },

    async delete(groupId: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/groups/${groupId}`, {
        method: 'DELETE'
      });
      await handleResponse(res);
    }
  },

  members: {
    async getAll(includeInactive = true): Promise<Person[]> {
      const res = await authFetch(`${BASE_URL}/members?include_inactive=${includeInactive}`);
      const data = await handleResponse(res);
      return data.map((m: any) => ({
        id: m.id,
        name: m.name,
        nickname: m.nickname || '',
        avatar: m.avatar || '',
        color: m.color || 'bg-slate-500',
        joinedAt: m.joined_at,
        isActive: m.is_active
      }));
    },

    async create(name: string, nickname = '', color = 'bg-slate-500'): Promise<Person> {
      const res = await authFetch(`${BASE_URL}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, nickname, color })
      });
      const m = await handleResponse(res);
      return {
        id: m.id,
        name: m.name,
        nickname: m.nickname || '',
        avatar: m.avatar || '',
        color: m.color || 'bg-slate-500',
        joinedAt: m.joined_at,
        isActive: m.is_active
      };
    },

    async update(id: string, name: string, nickname: string, avatar: string, color: string): Promise<Person> {
      const res = await authFetch(`${BASE_URL}/members/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, nickname, avatar, color })
      });
      const m = await handleResponse(res);
      return {
        id: m.id,
        name: m.name,
        nickname: m.nickname || '',
        avatar: m.avatar || '',
        color: m.color || 'bg-slate-500',
        joinedAt: m.joined_at,
        isActive: m.is_active
      };
    },

    async reactivate(id: string): Promise<Person> {
      const res = await authFetch(`${BASE_URL}/members/${id}/reactivate`, { method: 'POST' });
      const m = await handleResponse(res);
      return {
        id: m.id,
        name: m.name,
        nickname: m.nickname || '',
        avatar: m.avatar || '',
        color: m.color || 'bg-slate-500',
        joinedAt: m.joined_at,
        isActive: m.is_active
      };
    },

    async deactivate(id: string): Promise<Person> {
      const res = await authFetch(`${BASE_URL}/members/${id}/deactivate`, { method: 'POST' });
      const m = await handleResponse(res);
      return {
        id: m.id,
        name: m.name,
        nickname: m.nickname || '',
        avatar: m.avatar || '',
        color: m.color || 'bg-slate-500',
        joinedAt: m.joined_at,
        isActive: m.is_active
      };
    },

    async delete(id: string, permanent: boolean = false): Promise<{ action: 'deleted' | 'deactivated' | 'permanently_deleted' }> {
      const url = permanent ? `${BASE_URL}/members/${id}?permanent=true` : `${BASE_URL}/members/${id}`;
      const res = await authFetch(url, { method: 'DELETE' });
      return handleResponse(res);
    }
  },

  expenses: {
    async getOne(id: string): Promise<Expense> {
      const res = await authFetch(`${BASE_URL}/expenses/${id}`);
      if (res.status === 404) {
        const errMsg = `Expense not found. Requested ID: ${id}, Endpoint: GET /api/expenses/${id}`;
        console.error(errMsg);
        throw new Error(errMsg);
      }
      const data = await handleResponse(res);
      return parseExpenseFromApi(data);
    },

    async getAll(): Promise<Expense[]> {
      const res = await authFetch(`${BASE_URL}/expenses`);
      const data = await handleResponse(res);
      return data.map(parseExpenseFromApi);
    },

    async create(expense: Expense): Promise<Expense> {
      const meta: SplitMeta = {
        paidByMap: expense.paidByMap,
        customShares: expense.customShares,
        splitType: expense.splitType || (expense.type === 'custom' ? 'unequal' : undefined),
        isSettled: expense.isSettled
      };

      const encodedNotes = encodeNotesWithMeta(expense.notes, meta);

      const payload = {
        description: expense.description,
        total_amount: expense.totalAmount,
        paid_by: expense.paidBy,
        category: expense.category,
        date: expense.date,
        type: expense.type === 'itemized' ? 'itemized' : 'simple',
        source: expense.source,
        notes: encodedNotes,
        participants: expense.participants,
        items: expense.items
          ? expense.items.map((i) => ({
              name: i.name,
              amount: i.amount,
              participants: i.participants
            }))
          : undefined,
        bill_id: expense.billId || undefined
      };

      const res = await authFetch(`${BASE_URL}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await handleResponse(res);
      return parseExpenseFromApi(data);
    },

    async update(id: string, expense: Partial<Expense>): Promise<Expense> {
      const meta: SplitMeta = {
        paidByMap: expense.paidByMap,
        customShares: expense.customShares,
        splitType: expense.splitType || (expense.type === 'custom' ? 'unequal' : undefined),
        isSettled: expense.isSettled
      };

      const encodedNotes = encodeNotesWithMeta(expense.notes, meta);

      const payload = {
        description: expense.description,
        total_amount: expense.totalAmount,
        paid_by: expense.paidBy,
        category: expense.category,
        date: expense.date,
        type: expense.type === 'itemized' ? 'itemized' : 'simple',
        source: expense.source,
        notes: encodedNotes,
        participants: expense.participants,
        items: expense.items
          ? expense.items.map((i) => ({
              name: i.name,
              amount: i.amount,
              participants: i.participants
            }))
          : undefined,
        bill_id: expense.billId || undefined
      };

      const res = await authFetch(`${BASE_URL}/expenses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await handleResponse(res);
      return parseExpenseFromApi(data);
    },

    async delete(id: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/expenses/${id}`, { method: 'DELETE' });
      await handleResponse(res);
    }
  },

  bills: {
    async getAll(): Promise<Bill[]> {
      const res = await authFetch(`${BASE_URL}/bills`);
      const data = await handleResponse(res);
      return data.map((b: any) => ({
        id: b.id,
        expenseId: b.expense_id || undefined,
        storeName: b.store_name || b.original_filename.replace(/\.[^/.]+$/, ''),
        fileName: b.original_filename,
        category: b.category || undefined,
        totalAmount: b.total_amount !== null && b.total_amount !== undefined ? Number(b.total_amount) : undefined,
        paidBy: b.paid_by || undefined,
        paidByName: b.paid_by_name || undefined,
        date: b.date || undefined,
        uploadedAt: b.uploaded_at,
        imageData: `${BASE_URL}/bills/${b.id}/image`
      }));
    },

    async upload(fileName: string, imageData: string): Promise<Bill> {
      const byteString = atob(imageData.split(',')[1]);
      const mimeString = imageData.split(',')[0].split(':')[1].split(';')[0];
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([ab], { type: mimeString });
      const file = new File([blob], fileName, { type: mimeString });

      const formData = new FormData();
      formData.append('files', file);

      const res = await authFetch(`${BASE_URL}/bills/upload`, {
        method: 'POST',
        body: formData
      });
      const data = await handleResponse(res);
      const saved = data[0];
      return {
        id: saved.id,
        expenseId: saved.expense_id || undefined,
        storeName: saved.original_filename.replace(/\.[^/.]+$/, ''),
        fileName: saved.original_filename,
        uploadedAt: saved.uploaded_at,
        imageData: `${BASE_URL}/bills/${saved.id}/image`
      };
    },

    async delete(id: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/bills/${id}`, { method: 'DELETE' });
      await handleResponse(res);
    },

    async parseAI(imageBase64: string, apiKey?: string): Promise<{
      storeName: string;
      category: string;
      date?: string;
      deliveryFee?: number;
      handlingFee?: number;
      discount?: number;
      items: { name: string; amount: number }[];
    }> {
      // If client has a Gemini API key, call Google Gemini directly from the browser first.
      // This uses the user's real device location (avoiding cloud server geo-blocks like Render EU) and cuts latency in half.
      const cleanKey = (apiKey || '').trim();
      if (cleanKey) {
        try {
          return await parseReceiptDirectlyWithGemini(imageBase64, cleanKey);
        } catch (directErr) {
          console.warn('Direct browser Gemini call failed, falling back to backend:', directErr);
        }
      }

      const res = await authFetch(`${BASE_URL}/bills/parse-ai`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cleanKey ? { 'X-Gemini-Key': cleanKey } : {})
        },
        body: JSON.stringify({
          image_base64: imageBase64,
          api_key: cleanKey || undefined
        })
      });
      return handleResponse(res);
    }
  },

  weeks: {
    async getAll(): Promise<Week[]> {
      const res = await authFetch(`${BASE_URL}/weeks`);
      const data = await handleResponse(res);
      return data.map((w: any) => ({
        id: w.id,
        startDate: w.start_date,
        endDate: w.end_date,
        status: w.status,
        closedAt: w.closed_at,
        totalSpent: w.total_expenses
      }));
    },

    async close(id: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/weeks/${id}/close`, { method: 'POST' });
      await handleResponse(res);
    },

    async reopen(id: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/weeks/${id}/reopen`, { method: 'POST' });
      await handleResponse(res);
    }
  },

  settings: {
    async get(): Promise<GroupSettings> {
      const res = await authFetch(`${BASE_URL}/settings`);
      const s = await handleResponse(res);
      const localTheme = localStorage.getItem('sharesplit_theme') as 'light' | 'dark' | 'system' || 'light';
      return {
        groupName: s.group_name,
        currency: s.currency,
        weekStartsOn: s.week_starts_on,
        defaultCategory: s.default_category || 'Groceries',
        theme: localTheme,
        groupType: s.group_type || 'home',
        geminiApiKey: s.gemini_api_key || undefined,
        inviteCode: s.invite_code || undefined
      };
    },

    async save(settings: GroupSettings): Promise<GroupSettings> {
      if (settings.theme) {
        localStorage.setItem('sharesplit_theme', settings.theme);
        if (settings.theme === 'dark') {
          document.documentElement.classList.add('dark');
        } else if (settings.theme === 'light') {
          document.documentElement.classList.remove('dark');
        }
      }
      const res = await authFetch(`${BASE_URL}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          group_name: settings.groupName,
          currency: settings.currency,
          week_starts_on: settings.weekStartsOn,
          default_category: settings.defaultCategory,
          gemini_api_key: settings.geminiApiKey || undefined
        })
      });
      await handleResponse(res);
      return settings;
    },

    async update(settings: GroupSettings): Promise<GroupSettings> {
      return this.save(settings);
    }
  },

  settlements: {
    async getDaily(date: string) {
      const res = await authFetch(`${BASE_URL}/settlements/daily?date=${date}`);
      return handleResponse(res);
    },
    async getWeekly(weekId: string) {
      const res = await authFetch(`${BASE_URL}/settlements/weekly/${weekId}`);
      return handleResponse(res);
    },
    async getCustom(fromDate: string, toDate: string) {
      const res = await authFetch(`${BASE_URL}/settlements/custom?from_date=${fromDate}&to_date=${toDate}`);
      return handleResponse(res);
    }
  },

  myTracker: {
    async getMonthly(month: string): Promise<MyTrackerSummary> {
      const res = await authFetch(`${BASE_URL}/my-tracker?month=${encodeURIComponent(month)}`);
      return handleResponse(res);
    },

    async addPersonal(data: {
      date: string;
      description: string;
      category: string;
      amount: number;
      notes?: string;
    }): Promise<TrackerEntry> {
      const res = await authFetch(`${BASE_URL}/my-tracker/personal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      return handleResponse(res);
    },

    async updatePersonal(
      id: string,
      data: {
        date?: string;
        description?: string;
        category?: string;
        amount?: number;
        notes?: string;
      }
    ): Promise<TrackerEntry> {
      const res = await authFetch(`${BASE_URL}/my-tracker/personal/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      return handleResponse(res);
    },

    async deletePersonal(id: string): Promise<void> {
      const res = await authFetch(`${BASE_URL}/my-tracker/personal/${id}`, {
        method: 'DELETE'
      });
      await handleResponse(res);
    }
  }
};

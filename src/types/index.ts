export type PredefinedExpenseCategory =
  | 'Rent'
  | 'Groceries'
  | 'Blinkit'
  | 'Food'
  | 'Drinks'
  | 'Travel'
  | 'Stay'
  | 'Food & Drinks'
  | 'Activities'
  | 'Shopping'
  | 'Electricity'
  | 'Internet'
  | 'Household'
  | 'Cleaning'
  | 'Entertainment'
  | 'Other';

export type ExpenseCategory = PredefinedExpenseCategory | (string & {});

export interface Person {
  id: string;
  groupId?: string;
  name: string;
  nickname?: string;
  avatar?: string;
  color?: string;
  isYou?: boolean;
  isActive: boolean;
  joinedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Bill {
  id: string;
  expenseId?: string;
  fileName: string;
  imageData?: string; // Base64 / DataUrl or IndexedDB key
  uploadedAt: string;
  storeName?: string;
  category?: ExpenseCategory;
  totalAmount?: number;
  paidBy?: string;
  paidByName?: string;
  date?: string;
}

export interface ItemizedExpenseItem {
  id: string;
  name: string;
  amount: number;
  participants: string[]; // personIds
}

export interface Expense {
  id: string;
  groupId?: string;
  weekId: string;
  date: string; // ISO "YYYY-MM-DD"
  description: string;
  category: ExpenseCategory;
  type: 'manual' | 'simple' | 'itemized' | 'custom';
  splitType?: 'equal' | 'unequal' | 'custom' | 'itemized';
  source: 'manual' | 'bill';
  paidBy: string; // primary personId
  paidByMap?: Record<string, number>; // personId -> amount paid
  customShares?: Record<string, number>; // personId -> custom share amount
  isSettled?: boolean; // True if settled mid-way (excluded from debt accounting)
  totalAmount: number;
  participants: string[]; // personIds
  items?: ItemizedExpenseItem[];
  notes?: string;
  billId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Week {
  id: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string; // "YYYY-MM-DD"
  status: 'active' | 'closed';
  closedAt?: string;
  totalSpent?: number;
  settlementSummary?: {
    netBalances: Record<string, number>;
    simplifiedTransactions: SimplifiedTransaction[];
  };
}

export interface SimplifiedTransaction {
  id: string;
  from: string; // personId
  to: string; // personId
  amount: number;
}

export interface GroupSettings {
  groupName: string;
  currency: string;
  weekStartsOn: 'Monday' | 'Sunday';
  defaultCategory: ExpenseCategory;
  theme: 'light' | 'dark' | 'system';
  groupType?: 'home' | 'trip';
  geminiApiKey?: string;
  inviteCode?: string;
}

export type NavSection =
  | 'dashboard'
  | 'expenses'
  | 'bills'
  | 'daily-settlement'
  | 'weekly-settlement'
  | 'history'
  | 'members'
  | 'settings'
  | 'my-tracker';

export interface TrackerEntry {
  id: string;
  source_type: 'group' | 'personal';
  date: string;
  description: string;
  category: string;
  my_share: number;
  total_amount: number;
  group_id?: string | null;
  group_name?: string | null;
  group_type?: string | null;
  paid_by_name?: string | null;
  i_paid: number;
  is_settled: boolean;
  split_type?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface TrackerCategoryBreakdown {
  category: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface MyTrackerSummary {
  month: string;
  currency: string;
  total_spent: number;
  group_share_total: number;
  personal_total: number;
  expense_count: number;
  category_breakdown: TrackerCategoryBreakdown[];
  entries: TrackerEntry[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  createdAt?: string;
}

export interface GroupBrief {
  id: string;
  name: string;
  currency: string;
  weekStartDay: string;
  group_type?: 'home' | 'trip';
  groupType?: 'home' | 'trip';
  inviteCode?: string;
  role: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
  groups: GroupBrief[];
  active_group_id: string;
}

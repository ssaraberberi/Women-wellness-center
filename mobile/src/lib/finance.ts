import { tirane } from '@/lib/format';

export interface FinanceSummary {
  month: string;
  revenue: { gross: number; refunded: number; net: number; count: number; byMethod: Record<string, number> };
  payouts: { total: number; count: number; byStaff: { staffId: string; staff: string; total: number; count: number }[] };
  expenses: { total: number; count: number; byCategory: { category: ExpenseCategory; total: number; count: number }[] };
  profit: number;
}

export const EXPENSE_CATEGORIES = ['RENT', 'ELECTRICITY', 'WATER', 'INTERNET', 'SUPPLIES', 'MAINTENANCE', 'TAXES', 'OTHER'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** The studio's fixed rate for costs paid in euros (the server uses the same). */
export const EUR_RATE = 85;

export interface ExpenseLine {
  id: string;
  category: ExpenseCategory;
  /** Always in lek. */
  amount: number;
  currency: 'ALL' | 'EUR';
  amountEur: number | null;
  eurRate: number | null;
  paidOn: string;
  method: 'CASH' | 'BANK';
  note: string | null;
  recordedBy: string | null;
}

export interface RevenueLine {
  kind: 'PAYMENT' | 'REFUND';
  id: string;
  at: string;
  amount: number;
  method: string;
  clientId: string;
  client: string;
  product: string | null;
  classAt: string | null;
  reference: string;
  note: string | null;
  recordedBy: string | null;
}

export interface PayoutLine {
  id: string;
  staffId: string;
  staff: string;
  role: 'INSTRUCTOR' | 'THERAPIST' | 'BOTH';
  amount: number;
  paidOn: string;
  method: 'CASH' | 'BANK';
  note: string | null;
  recordedBy: string | null;
  auto: boolean;
  classAt: string | null;
  className: string | null;
}

/** "2026-12" for the studio's current month. */
export const currentMonth = () => tirane(new Date()).iso.slice(0, 7);

/** This month and the 23 before it, newest first. */
export function recentMonths(n = 24) {
  const [y, m] = currentMonth().split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

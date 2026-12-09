import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Lock,
  Users,
  Sparkles,
  Pencil,
  Trash2,
  Calendar,
  RefreshCw,
  PieChart
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiService } from '../services/apiService';
import { MyTrackerSummary, TrackerEntry, ExpenseCategory } from '../types';
import { CategoryIcon, getCategoryBgColor } from '../components/common/CategoryIcon';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/EmptyState';
import { getTodayStr } from '../utils/dateUtils';

function formatDayHeader(dateStr: string): string {
  try {
    const d = new Date(dateStr + 'T00:00:00');
    return d
      .toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })
      .toUpperCase();
  } catch {
    return dateStr;
  }
}

const PERSONAL_CATEGORIES: ExpenseCategory[] = [
  'Food',
  'Drinks',
  'Groceries',
  'Travel',
  'Shopping',
  'Entertainment',
  'Rent',
  'Electricity',
  'Internet',
  'Household',
  'Cleaning',
  'Blinkit',
  'Other'
];

function getCurrentMonthStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  if (isNaN(d.getTime())) return monthStr;
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export const MyTrackerView: React.FC = () => {
  const { user, expenses: activeGroupExpenses, settings, showToast } = useApp();

  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthStr);
  const [summary, setSummary] = useState<MyTrackerSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'group' | 'personal'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modal state for Add / Edit Personal Expense
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingEntry, setEditingEntry] = useState<TrackerEntry | null>(null);
  const [formDate, setFormDate] = useState<string>(getTodayStr());
  const [formDescription, setFormDescription] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('Food');
  const [formCustomCategory, setFormCustomCategory] = useState<string>('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const fetchTracker = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiService.myTracker.getMonthly(selectedMonth);
      setSummary(data);
    } catch (err: any) {
      console.error('Failed to load My Tracker:', err);
      showToast(err.message || 'Could not load personal tracker data', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, showToast]);

  useEffect(() => {
    fetchTracker();
  }, [fetchTracker, activeGroupExpenses.length]);

  const currency = summary?.currency || settings.currency || '₹';
  const entries = summary?.entries || [];

  const filteredEntries = entries.filter((item) => {
    if (sourceFilter !== 'all' && item.source_type !== sourceFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const hit =
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.group_name || '').toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  // Group filtered entries by date (YYYY-MM-DD)
  const groupedByDate: Record<string, TrackerEntry[]> = {};
  filteredEntries.forEach((entry) => {
    if (!groupedByDate[entry.date]) groupedByDate[entry.date] = [];
    groupedByDate[entry.date].push(entry);
  });
  const sortedDates = Object.keys(groupedByDate).sort((a, b) => b.localeCompare(a));

  const openAddModal = () => {
    setEditingEntry(null);
    const today = getTodayStr();
    setFormDate(today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`);
    setFormDescription('');
    setFormCategory('Food');
    setFormCustomCategory('');
    setFormAmount('');
    setFormNotes('');
    setIsModalOpen(true);
  };

  const openEditModal = (entry: TrackerEntry) => {
    setEditingEntry(entry);
    setFormDate(entry.date);
    setFormDescription(entry.description);
    const savedCat = entry.category || 'Other';
    if (PERSONAL_CATEGORIES.includes(savedCat)) {
      setFormCategory(savedCat);
      setFormCustomCategory('');
    } else {
      setFormCategory('Other');
      setFormCustomCategory(savedCat);
    }
    setFormAmount(String(entry.my_share));
    setFormNotes(entry.notes || '');
    setIsModalOpen(true);
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(formAmount);
    if (!formDescription.trim()) {
      showToast('Please enter a description', 'error');
      return;
    }
    if (isNaN(numericAmount) || numericAmount <= 0) {
      showToast('Please enter a valid positive amount', 'error');
      return;
    }

    const resolvedCategory =
      formCategory === 'Other' ? (formCustomCategory.trim() || 'Other') : formCategory;

    setIsSaving(true);
    try {
      if (editingEntry) {
        await apiService.myTracker.updatePersonal(editingEntry.id, {
          date: formDate,
          description: formDescription.trim(),
          category: resolvedCategory,
          amount: numericAmount,
          notes: formNotes.trim() || ''
        });
        showToast('Personal expense updated', 'success');
      } else {
        await apiService.myTracker.addPersonal({
          date: formDate,
          description: formDescription.trim(),
          category: resolvedCategory,
          amount: numericAmount,
          notes: formNotes.trim() || undefined
        });
        showToast('Extra expense added to My Tracker', 'success');
      }
      setIsModalOpen(false);
      await fetchTracker();
    } catch (err: any) {
      showToast(err.message || 'Failed to save personal expense', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeletePersonal = async (entry: TrackerEntry) => {
    if (!window.confirm(`Delete personal expense "${entry.description}" (${currency}${entry.my_share})?`)) {
      return;
    }
    try {
      await apiService.myTracker.deletePersonal(entry.id);
      showToast('Personal expense deleted', 'info');
      await fetchTracker();
    } catch (err: any) {
      showToast(err.message || 'Could not delete expense', 'error');
    }
  };

  const totalSpent = summary?.total_spent || 0;
  const groupShareTotal = summary?.group_share_total || 0;
  const personalTotal = summary?.personal_total || 0;
  const groupPct = totalSpent > 0 ? Math.round((groupShareTotal / totalSpent) * 100) : 0;
  const personalPct = totalSpent > 0 ? Math.max(0, 100 - groupPct) : 0;
  const currentMonthStr = getCurrentMonthStr();

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* Clean Light/Adaptive Personal Header Card (Matching ShareSplit style) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-bold">
              <Lock className="w-3 h-3" />
              <span>Private Personal Ledger</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
              <Sparkles className="w-3 h-3 text-emerald-500" />
              <span>Auto-Synced</span>
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{user?.name ? `${user.name}'s Tracker` : 'My Expense Tracker'}</span>
          </h1>

          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl leading-relaxed">
            Combines your share from all group expenses (including rent &amp; settled bills) with your private extra spends.
          </p>
        </div>

        {/* Month Switcher & Add Extra Expense Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <div className="flex items-center justify-between gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonthStr)}
              className="px-2.5 py-1 text-xs font-extrabold text-slate-800 dark:text-slate-100 tracking-tight whitespace-nowrap hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
              title="Jump to current month"
            >
              {formatMonthLabel(selectedMonth)}
            </button>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Extra Expense</span>
          </button>
        </div>
      </div>

      {/* 3-Column Monthly Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Total Monthly Expense */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Monthly Spend
            </span>
            <Wallet className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {currency}{totalSpent.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.expense_count || 0} {(summary?.expense_count || 0) === 1 ? 'entry' : 'entries'} in {formatMonthLabel(selectedMonth)}
          </p>
        </div>

        {/* Card 2: Auto-Synced Group Shares */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Your Group Shares
            </span>
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
            {currency}{groupShareTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {groupPct}% of monthly spend • Auto-pulled from groups
          </p>
        </div>

        {/* Card 3: Private Extra Expenses */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Extra Personal Spends
            </span>
            <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 tracking-tight">
            {currency}{personalTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {personalPct}% of monthly spend • Visible only to you
          </p>
        </div>
      </div>

      {/* Category Breakdown */}
      {summary && summary.category_breakdown.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Spending by Category
              </h3>
            </div>
            <span className="text-[11px] text-slate-400 font-medium">
              Top {summary.category_breakdown.length} categories
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {summary.category_breakdown.slice(0, 6).map((cat) => (
              <div
                key={cat.category}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{cat.category}</span>
                  <span className="font-extrabold text-slate-900 dark:text-white shrink-0">
                    {currency}{cat.amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, cat.percentage))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                  <span>{cat.count} {cat.count === 1 ? 'item' : 'items'}</span>
                  <span>{cat.percentage}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200/60 dark:border-slate-700 text-xs font-bold self-start">
          {(
            [
              { id: 'all', label: 'All Expenses' },
              { id: 'group', label: 'Group Shares' },
              { id: 'personal', label: 'Personal Only' }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSourceFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                sourceFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search expense, group, or category..."
            className="w-full min-w-0 pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* Day-wise Timeline */}
      {loading ? (
        <div className="py-14 flex flex-col items-center justify-center text-slate-400 gap-2">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-500" />
          <p className="text-xs font-semibold">Syncing your monthly expenses...</p>
        </div>
      ) : sortedDates.length === 0 ? (
        <EmptyState
          title="No expenses for this view"
          description={`No group shares or extra personal expenses recorded for ${formatMonthLabel(selectedMonth)}.`}
          actionText="Add Extra Expense"
          onAction={openAddModal}
        />
      ) : (
        <div className="space-y-6">
          {sortedDates.map((dateStr) => {
            const dayEntries = groupedByDate[dateStr];
            const dayTotal = dayEntries.reduce((sum, e) => sum + e.my_share, 0);

            return (
              <div key={dateStr} className="space-y-2.5">
                {/* Day Header */}
                <div className="flex items-center justify-between px-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {formatDayHeader(dateStr)}
                    </h3>
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Day Total: {currency}{dayTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                </div>

                {/* Day Entry Cards */}
                <div className="space-y-2">
                  {dayEntries.map((entry) => {
                    const isPersonal = entry.source_type === 'personal';

                    return (
                      <div
                        key={`${entry.source_type}-${entry.id}`}
                        className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-3.5 sm:p-4 transition-all flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className={`p-2.5 sm:p-3 rounded-xl shrink-0 ${getCategoryBgColor(entry.category as ExpenseCategory)}`}>
                            <CategoryIcon category={entry.category as ExpenseCategory} className="w-4 h-4 sm:w-5 sm:h-5" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate max-w-full">
                                {entry.description}
                              </h4>

                              {isPersonal ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300 rounded-md border border-sky-200/70 dark:border-sky-800/60 shrink-0">
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Personal</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 rounded-md border border-emerald-200/70 dark:border-emerald-800/60 shrink-0">
                                  <Users className="w-2.5 h-2.5" />
                                  <span>{entry.group_name || 'Group'}</span>
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                              {isPersonal ? (
                                <span>
                                  {entry.category}
                                  {entry.notes ? ` • ${entry.notes}` : ''}
                                </span>
                              ) : (
                                <span>
                                  {entry.i_paid > 0
                                    ? `You paid ${currency}${entry.i_paid.toLocaleString('en-IN')}`
                                    : `Paid by ${entry.paid_by_name}`}
                                  {entry.total_amount !== entry.my_share
                                    ? ` • Total bill ${currency}${entry.total_amount.toLocaleString('en-IN')}`
                                    : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right: My Share Amount + Personal Edit/Delete */}
                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                              {currency}{entry.my_share.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </div>
                            {!isPersonal && entry.total_amount !== entry.my_share && (
                              <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                Your share
                              </div>
                            )}
                          </div>

                          {isPersonal && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(entry)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                                title="Edit personal expense"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePersonal(entry)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete personal expense"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Personal Expense Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingEntry ? 'Edit Personal Expense' : 'Add Extra Personal Expense'}
        subtitle="Private entry visible only in your personal tracker"
        maxWidth="md"
      >
        <form onSubmit={handleSavePersonal} className="space-y-4">
          <div className="min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Description *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Morning coffee, Auto ride, Mobile recharge"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                step="any"
                required
                min="0.01"
                placeholder="150"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                max={getTodayStr()}
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Category
            </label>
            <select
              value={formCategory}
              onChange={(e) => {
                const val = e.target.value;
                setFormCategory(val);
                if (val !== 'Other') setFormCustomCategory('');
              }}
              className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {PERSONAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {formCategory === 'Other' && (
              <input
                type="text"
                placeholder="Enter one-time category title (e.g. Medical)"
                value={formCustomCategory}
                onChange={(e) => setFormCustomCategory(e.target.value)}
                className="mt-2 w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            )}
          </div>

          <div className="min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Cash paid at metro station"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? 'Saving...' : editingEntry ? 'Save Changes' : 'Add Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

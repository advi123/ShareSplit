import React, { createContext, useContext, useState, useEffect } from 'react';
import { Expense, Person, Week, GroupSettings, NavSection, Bill, User, GroupBrief } from '../types';
import { storageService } from '../services/storageService';
import { apiService } from '../services/apiService';
import { getWeekInfoForDate } from '../utils/dateUtils';

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'info' | 'error';
}

interface AppContextType {
  // Auth & Multi-Group
  user: User | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  userGroups: GroupBrief[];
  activeGroupId: string;
  currentGroup: GroupBrief | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string, groupName?: string, inviteCode?: string) => Promise<void>;
  resetPassword: (email: string, newPassword: string) => Promise<void>;
  sendResetOTP: (email: string) => Promise<{ status: string; message: string; dev_code?: string }>;
  validateResetOTP: (email: string, otpCode: string) => Promise<{ status: string; message: string }>;
  verifyResetOTP: (email: string, otpCode: string, newPassword: string) => Promise<void>;
  logout: () => void;
  switchGroup: (groupId: string) => Promise<void>;
  createNewGroup: (name: string, currency?: string, groupType?: 'home' | 'trip') => Promise<void>;
  joinGroupWithCode: (inviteCode: string) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;

  // Data
  expenses: Expense[];
  members: Person[];
  bills: Bill[];
  currentWeek: Week;
  historicalWeeks: Week[];
  settings: GroupSettings;
  activeSection: NavSection;
  activeModal: string | null;
  selectedExpense: Expense | null;
  selectedMember: Person | null;
  selectedBill: Bill | null;
  pendingReopen: { expense: Expense; week: Week } | null;
  pendingRemoveMember: Person | null;
  pendingPastWeekSettlement: Week | null;
  showInactiveMembers: boolean;
  toast: Toast | null;

  // Navigation & UI state
  setActiveSection: (section: NavSection) => void;
  openModal: (modalName: string, payload?: any) => void;
  closeModal: () => void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  toggleShowInactiveMembers: () => void;

  // Data Actions
  loadAllData: () => Promise<void>;
  addOrUpdateExpense: (expense: Expense, forceReopen?: boolean, silentToast?: boolean) => Promise<void>;
  confirmReopenAndAddExpense: () => void;
  cancelReopenExpense: () => void;
  confirmPastWeekSettled: (weekId: string) => Promise<void>;
  dismissPastWeekSettledPrompt: (weekId: string) => void;
  deleteExpense: (id: string) => void;
  addMember: (name: string, nickname?: string, color?: string) => Promise<boolean>;
  updateMember: (member: Person) => void;
  requestRemoveMember: (id: string) => void;
  confirmRemoveMember: () => void;
  cancelRemoveMember: () => void;
  reactivateMember: (id: string) => void;
  permanentlyDeleteMember: (id: string) => Promise<void>;
  saveBill: (bill: Bill, imageData?: string) => Promise<Bill>;
  deleteBill: (billId: string, deleteRelatedExpense?: boolean) => Promise<void>;
  updateSettings: (newSettings: GroupSettings) => void;
  toggleTheme: () => void;
  closeCurrentWeek: () => void;
  resetAllData: () => void;
}

const CACHE_KEY = 'sharesplit_cache_v1';
const AUTH_CACHE_KEY = 'sharesplit_auth_cache_v1';

function getInitialCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

function getInitialAuthCache(): { user: User; groups: GroupBrief[]; activeGroupId: string } | null {
  try {
    const token = localStorage.getItem('sharesplit_token');
    if (!token) return null;
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.user) return parsed;
    }
  } catch {}
  return null;
}

const initialCache = getInitialCache();
const initialAuthCache = getInitialAuthCache();

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Auth state — hydrated immediately from local cache for 0ms startup when returning
  const [user, setUser] = useState<User | null>(initialAuthCache?.user || null);
  const [isInitializing, setIsInitializing] = useState<boolean>(!initialAuthCache);
  const [userGroups, setUserGroups] = useState<GroupBrief[]>(initialAuthCache?.groups || []);
  const [activeGroupId, setActiveGroupId] = useState<string>(
    localStorage.getItem('sharesplit_active_group_id') || initialAuthCache?.activeGroupId || 'default-group'
  );

  // Group Data state
  const [members, setMembers] = useState<Person[]>(initialCache?.members || []);
  const [expenses, setExpenses] = useState<Expense[]>(initialCache?.expenses || []);
  const [bills, setBills] = useState<Bill[]>(initialCache?.bills || []);
  const [currentWeek, setCurrentWeek] = useState<Week>(initialCache?.currentWeek || { id: '', startDate: '', endDate: '', status: 'active' });
  const [historicalWeeks, setHistoricalWeeks] = useState<Week[]>(initialCache?.historicalWeeks || []);
  const [settings, setSettings] = useState<GroupSettings>(() => {
    const savedTheme = (localStorage.getItem('sharesplit_theme') as 'light' | 'dark' | 'system') || 'light';
    const base = initialCache?.settings || {
      groupName: 'Home',
      currency: '₹',
      weekStartsOn: 'Monday',
      defaultCategory: 'Groceries',
      theme: savedTheme
    };
    return { ...base, theme: savedTheme || base.theme || 'light' };
  });

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [selectedMember, setSelectedMember] = useState<Person | null>(null);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [pendingReopen, setPendingReopen] = useState<{ expense: Expense; week: Week } | null>(null);
  const [pendingRemoveMember, setPendingRemoveMember] = useState<Person | null>(null);
  const [pendingPastWeekSettlement, setPendingPastWeekSettlement] = useState<Week | null>(null);
  const [showInactiveMembers, setShowInactiveMembers] = useState<boolean>(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const persistAuthCache = (u: User, grps: GroupBrief[], grpId: string) => {
    try {
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user: u, groups: grps, activeGroupId: grpId }));
    } catch {}
  };

  const persistDataCache = (partial: Partial<{
    members: Person[];
    expenses: Expense[];
    bills: Bill[];
    currentWeek: Week;
    historicalWeeks: Week[];
    settings: GroupSettings;
  }>) => {
    try {
      const existing = getInitialCache() || {};
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          members: partial.members ?? existing.members ?? members,
          expenses: partial.expenses ?? existing.expenses ?? expenses,
          bills: partial.bills ?? existing.bills ?? bills,
          currentWeek: partial.currentWeek ?? existing.currentWeek ?? currentWeek,
          historicalWeeks: partial.historicalWeeks ?? existing.historicalWeeks ?? historicalWeeks,
          settings: partial.settings ?? existing.settings ?? settings
        })
      );
    } catch {}
  };

  useEffect(() => {
    initApp();
  }, []);

  const initApp = async () => {
    const token = localStorage.getItem('sharesplit_token');
    if (token) {
      const savedGroupId = localStorage.getItem('sharesplit_active_group_id');
      try {
        if (savedGroupId) {
          // Run auth check and group data fetch in parallel to keep startup fast
          const [authData] = await Promise.all([
            apiService.auth.getMe(),
            loadAllData()
          ]);
          setUser(authData.user);
          setUserGroups(authData.groups);
          const resolvedGrpId =
            authData.groups.some((g) => g.id === savedGroupId)
              ? savedGroupId
              : authData.active_group_id || savedGroupId;
          persistAuthCache(authData.user, authData.groups, resolvedGrpId);
          if (resolvedGrpId !== savedGroupId) {
            setActiveGroupId(resolvedGrpId);
            localStorage.setItem('sharesplit_active_group_id', resolvedGrpId);
            await loadAllData();
          }
        } else {
          const authData = await apiService.auth.getMe();
          setUser(authData.user);
          setUserGroups(authData.groups);
          if (authData.active_group_id) {
            setActiveGroupId(authData.active_group_id);
            localStorage.setItem('sharesplit_active_group_id', authData.active_group_id);
          }
          persistAuthCache(authData.user, authData.groups, authData.active_group_id || 'default-group');
          await loadAllData();
        }
      } catch (err: any) {
        console.warn('Auto auth validation failed:', err);
        if (err?.status === 401 || err?.status === 403) {
          apiService.auth.logout();
          localStorage.removeItem(CACHE_KEY);
          localStorage.removeItem(AUTH_CACHE_KEY);
          setUser(null);
        }
      }
    } else {
      localStorage.removeItem(AUTH_CACHE_KEY);
      setUser(null);
    }
    setIsInitializing(false);
  };

  useEffect(() => {
    const savedTheme = localStorage.getItem('sharesplit_theme') || settings.theme || 'light';
    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [settings.theme]);

  const loadAllData = async () => {
    try {
      const data = await storageService.loadAllInitial();

      setMembers(data.members);
      setExpenses(data.expenses);
      setBills(data.bills);
      setCurrentWeek(data.currentWeek);
      setHistoricalWeeks(data.historicalWeeks);
      setSettings(data.settings);

      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          members: data.members,
          expenses: data.expenses,
          bills: data.bills,
          currentWeek: data.currentWeek,
          historicalWeeks: data.historicalWeeks,
          settings: data.settings
        }));
      } catch {}

      const immediatelyPrecedingWeek = data.historicalWeeks[0];
      if (
        immediatelyPrecedingWeek &&
        immediatelyPrecedingWeek.status !== 'closed' &&
        localStorage.getItem(`sharesplit_week_settled_${immediatelyPrecedingWeek.id}`) !== 'true' &&
        sessionStorage.getItem(`sharesplit_week_dismissed_${immediatelyPrecedingWeek.id}`) !== 'true'
      ) {
        setPendingPastWeekSettlement(immediatelyPrecedingWeek);
        setActiveModal((prev) => (prev ? prev : 'confirm-past-week-settled'));
      }
    } catch (err) {
      console.error('Failed to load data from API', err);
    }
  };

  // Auth Functions
  const login = async (email: string, password: string) => {
    const res = await apiService.auth.login({ email, password });
    setUser(res.user);
    setUserGroups(res.groups);
    setActiveGroupId(res.active_group_id);
    persistAuthCache(res.user, res.groups, res.active_group_id);
    closeModal();
    showToast(`Welcome back, ${res.user.name}!`, 'success');
    // Fetch workspace data right away without locking the login button spinner
    void loadAllData();
  };

  const register = async (email: string, password: string, name: string, groupName?: string, inviteCode?: string) => {
    const res = await apiService.auth.register({ email, password, name, group_name: groupName, invite_code: inviteCode });
    setUser(res.user);
    setUserGroups(res.groups);
    setActiveGroupId(res.active_group_id);
    persistAuthCache(res.user, res.groups, res.active_group_id);
    closeModal();
    showToast(`Welcome to ShareSplit, ${res.user.name}!`, 'success');
    void loadAllData();
  };

  const resetPassword = async (email: string, newPassword: string) => {
    const res = await apiService.auth.resetPassword({ email, new_password: newPassword });
    setUser(res.user);
    setUserGroups(res.groups);
    setActiveGroupId(res.active_group_id);
    persistAuthCache(res.user, res.groups, res.active_group_id);
    closeModal();
    showToast(`Password updated! Welcome back, ${res.user.name}!`, 'success');
    void loadAllData();
  };

  const sendResetOTP = async (email: string) => {
    return apiService.auth.sendResetOTP(email);
  };

  const validateResetOTP = async (email: string, otpCode: string) => {
    return apiService.auth.validateResetOTP({ email, otp_code: otpCode });
  };

  const verifyResetOTP = async (email: string, otpCode: string, newPassword: string) => {
    const res = await apiService.auth.verifyResetOTP({ email, otp_code: otpCode, new_password: newPassword });
    setUser(res.user);
    setUserGroups(res.groups);
    setActiveGroupId(res.active_group_id);
    persistAuthCache(res.user, res.groups, res.active_group_id);
    closeModal();
    showToast(`Password updated! Welcome back, ${res.user.name}!`, 'success');
    void loadAllData();
  };


  const logout = () => {
    apiService.auth.logout();
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(AUTH_CACHE_KEY);
    setUser(null);
    setUserGroups([]);
    setActiveGroupId('default-group');
    setMembers([]);
    setExpenses([]);
    setBills([]);
    showToast('Signed out successfully', 'info');
  };

  const switchGroup = async (groupId: string) => {
    localStorage.setItem('sharesplit_active_group_id', groupId);
    setActiveGroupId(groupId);
    const grp = userGroups.find((g) => g.id === groupId);
    showToast(`Switched to "${grp?.name || 'Group'}"`, 'info');
    await loadAllData();
  };

  const createNewGroup = async (name: string, currency = '₹', groupType: 'home' | 'trip' = 'home') => {
    const newGrp = await apiService.groups.create(name, currency, groupType);
    setUserGroups((prev) => [...prev, newGrp]);
    await switchGroup(newGrp.id);
    closeModal();
    const typeLabel = groupType === 'trip' ? 'Trip' : 'Flat';
    showToast(`Created ${typeLabel} "${name}"! Code: ${newGrp.inviteCode}`, 'success');
  };

  const deleteGroup = async (groupId: string) => {
    try {
      await apiService.groups.delete(groupId);
    } catch (err: any) {
      const msg = (err?.message || '').toLowerCase();
      // If already deleted or not found on server, treat as success locally
      if (!msg.includes('not found') && !msg.includes('404')) {
        throw err;
      }
    }
    const cleanId = (groupId || '').toLowerCase();
    const remaining = userGroups.filter(
      (g) => g.id.toLowerCase() !== cleanId && g.name.toLowerCase() !== cleanId
    );
    setUserGroups(remaining);
    showToast('Group deleted successfully', 'info');
    if (
      activeGroupId.toLowerCase() === cleanId ||
      userGroups.find((g) => g.id === activeGroupId)?.name.toLowerCase() === cleanId
    ) {
      const nextGroup = remaining[0];
      if (nextGroup) {
        await switchGroup(nextGroup.id);
      } else {
        await switchGroup('default-group');
      }
    }
  };

  const joinGroupWithCode = async (inviteCode: string) => {
    const joinedGrp = await apiService.groups.join(inviteCode);
    setUserGroups((prev) => {
      const exists = prev.some((g) => g.id === joinedGrp.id);
      return exists ? prev : [...prev, joinedGrp];
    });
    await switchGroup(joinedGrp.id);
    closeModal();
    showToast(`Joined group "${joinedGrp.name}"!`, 'success');
  };

  const currentGroup = userGroups.find((g) => g.id === activeGroupId) || null;

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Date.now().toString();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  };

  const openModal = (modalName: string, payload: any = null) => {
    if (modalName === 'expense-detail' || modalName === 'edit-expense') {
      setSelectedExpense(payload);
    } else if (modalName === 'member-detail' || modalName === 'edit-member') {
      setSelectedMember(payload);
    } else if (modalName === 'bill-viewer' || modalName === 'delete-bill-confirm') {
      setSelectedBill(payload);
    } else if (modalName === 'confirm-past-week-settled') {
      setPendingPastWeekSettlement(payload);
    }
    setActiveModal(modalName);
  };

  const closeModal = () => {
    setActiveModal(null);
  };

  const toggleShowInactiveMembers = () => {
    setShowInactiveMembers((prev) => !prev);
  };

  const confirmPastWeekSettled = async (weekId: string) => {
    localStorage.setItem(`sharesplit_week_settled_${weekId}`, 'true');
    localStorage.setItem(`sharesplit_week_dismissed_${weekId}`, 'true');
    sessionStorage.setItem(`sharesplit_week_dismissed_${weekId}`, 'true');
    try {
      await storageService.closeWeek(weekId);
    } catch (err) {
      console.error('Failed to close week in backend:', err);
    }
    setPendingPastWeekSettlement(null);
    closeModal();
    showToast('Past week settled! Clean fresh start for this week.', 'success');
    await loadAllData();
  };

  const dismissPastWeekSettledPrompt = (weekId: string) => {
    sessionStorage.setItem(`sharesplit_week_dismissed_${weekId}`, 'true');
    setPendingPastWeekSettlement(null);
    closeModal();
  };

  const addOrUpdateExpense = async (
    expense: Expense,
    forceReopen: boolean = false,
    silentToast: boolean = false
  ) => {
    const isEditingExisting = !!(expense.id && !expense.id.startsWith('new-') && !expense.id.startsWith('temp-'));
    const isTrip = currentGroup?.groupType === 'trip' || currentGroup?.group_type === 'trip';

    // Resolve week synchronously from in-memory weeks & settings (avoids 2 extra GET calls)
    const knownWeeks = [
      ...(currentWeek?.id ? [currentWeek] : []),
      ...historicalWeeks
    ];
    const weekInfo = getWeekInfoForDate(expense.date, settings.weekStartsOn || 'Monday');
    const matchedWeek = knownWeeks.find(
      (w) => (w.startDate === weekInfo.startDate && w.endDate === weekInfo.endDate) || w.id === weekInfo.weekId
    );
    const resolvedWeek: Week = matchedWeek || {
      id: weekInfo.weekId,
      startDate: weekInfo.startDate,
      endDate: weekInfo.endDate,
      status: 'active'
    };
    const isClosed = matchedWeek?.status === 'closed';

    if (!isTrip && isClosed && !forceReopen && !isEditingExisting) {
      setPendingReopen({ expense, week: resolvedWeek });
      openModal('reopen-week-confirm');
      return;
    }

    const preparedParticipants =
      expense.participants && expense.participants.length > 0
        ? expense.participants
        : members.filter((m) => m.isActive !== false).map((m) => m.id);

    const payloadExpense: Expense = {
      ...expense,
      participants: preparedParticipants,
      weekId: matchedWeek?.id || expense.weekId || resolvedWeek.id
    };

    const tempId = isEditingExisting ? payloadExpense.id : `temp-${Date.now()}`;
    const optimisticExpense: Expense = { ...payloadExpense, id: tempId };

    // Snapshot for rollback if backend request fails
    const prevExpenses = expenses;

    // 1. Instant Optimistic UI Update (0ms)
    setExpenses((prev) => {
      const next = isEditingExisting
        ? prev.map((e) => (e.id === payloadExpense.id ? optimisticExpense : e))
        : [optimisticExpense, ...prev];
      persistDataCache({ expenses: next });
      return next;
    });

    if (selectedExpense && selectedExpense.id === payloadExpense.id) {
      setSelectedExpense(optimisticExpense);
    }

    if (!silentToast) {
      showToast(`Expense "${payloadExpense.description}" saved!`, 'success');
    }
    if (activeModal === 'add-expense' || activeModal === 'edit-expense' || activeModal === 'reopen-week-confirm') {
      closeModal();
    }

    // 2. Sync to Backend cleanly without blocking UI
    void (async () => {
      try {
        if (!isTrip && isClosed && (forceReopen || isEditingExisting) && matchedWeek?.id) {
          await storageService.reopenWeek(matchedWeek.id);
          localStorage.removeItem(`sharesplit_week_settled_${matchedWeek.id}`);
          sessionStorage.removeItem(`sharesplit_week_dismissed_${matchedWeek.id}`);
          if (!silentToast) {
            showToast(`Week ${matchedWeek.startDate} to ${matchedWeek.endDate} reopened to log expense.`);
          }
        }

        const saved = await storageService.saveExpense(payloadExpense);
        setExpenses((prev) => {
          const next = prev.map((e) => (e.id === tempId ? saved : e));
          persistDataCache({ expenses: next });
          return next;
        });
        if (selectedExpense && selectedExpense.id === tempId) {
          setSelectedExpense(saved);
        }
      } catch (err: any) {
        console.error('Failed to save expense:', err);
        setExpenses(prevExpenses);
        persistDataCache({ expenses: prevExpenses });
        showToast(err.message || 'Error saving expense. Please try again.', 'error');
      }
    })();
  };

  const confirmReopenAndAddExpense = async () => {
    if (!pendingReopen) return;
    const { expense } = pendingReopen;
    setPendingReopen(null);
    await addOrUpdateExpense(expense, true);
  };

  const cancelReopenExpense = () => {
    setPendingReopen(null);
    closeModal();
  };

  const deleteExpense = async (id: string) => {
    const prevExpenses = expenses;
    // Instant Optimistic Removal (0ms)
    setExpenses((prev) => {
      const next = prev.filter((e) => e.id !== id);
      persistDataCache({ expenses: next });
      return next;
    });
    closeModal();
    showToast('Expense deleted', 'info');

    try {
      await storageService.deleteExpense(id);
    } catch (err: any) {
      console.error('Failed to delete expense:', err);
      setExpenses(prevExpenses);
      persistDataCache({ expenses: prevExpenses });
      showToast(err.message || 'Error deleting expense', 'error');
    }
  };

  const addMember = async (name: string, nickname = '', color = 'bg-slate-500'): Promise<boolean> => {
    const trimmed = name.trim();
    const existing = members.find(
      (m) => m.name.toLowerCase() === trimmed.toLowerCase() && m.isActive !== false
    );
    if (existing) {
      showToast(`Member "${trimmed}" is already active in this group.`, 'error');
      return false;
    }
    try {
      const created = await storageService.addMember(trimmed, nickname.trim(), color);
      setMembers((prev) => {
        const next = [...prev, created];
        persistDataCache({ members: next });
        return next;
      });
      showToast(`Added new member "${trimmed}"`, 'success');
      return true;
    } catch (err: any) {
      console.error('Failed to add member:', err);
      showToast(err.message || 'Error adding member', 'error');
      return false;
    }
  };

  const updateMember = async (updatedMember: Person) => {
    const prevMembers = members;
    setMembers((prev) => {
      const next = prev.map((m) => (m.id === updatedMember.id ? updatedMember : m));
      persistDataCache({ members: next });
      return next;
    });
    showToast(`Updated details for "${updatedMember.name}"`);
    try {
      const saved = await storageService.updateMember(updatedMember);
      setMembers((prev) => {
        const next = prev.map((m) => (m.id === saved.id ? saved : m));
        persistDataCache({ members: next });
        return next;
      });
    } catch (err: any) {
      console.error('Failed to update member:', err);
      setMembers(prevMembers);
      persistDataCache({ members: prevMembers });
      showToast(err.message || 'Error updating member', 'error');
    }
  };

  const requestRemoveMember = (id: string) => {
    const activeCount = members.filter((m) => m.isActive !== false).length;
    if (activeCount <= 1) {
      showToast('Group must have at least 1 active member.', 'error');
      return;
    }

    const target = members.find((m) => m.id === id);
    if (!target) return;

    setPendingRemoveMember(target);
    openModal('remove-member-confirm');
  };

  const confirmRemoveMember = async () => {
    if (pendingRemoveMember) {
      const target = pendingRemoveMember;
      setPendingRemoveMember(null);
      closeModal();
      setShowInactiveMembers(true);
      const prevMembers = members;
      setMembers((prev) => {
        const next = prev.map((m) => (m.id === target.id ? { ...m, isActive: false } : m));
        persistDataCache({ members: next });
        return next;
      });
      showToast(`Moved "${target.name}" to inactive zone.`, 'info');
      try {
        await storageService.removeOrDeactivateMember(target.id);
      } catch (err: any) {
        console.error('Failed to remove member:', err);
        setMembers(prevMembers);
        persistDataCache({ members: prevMembers });
        showToast(err.message || 'Error removing member', 'error');
      }
    }
  };

  const cancelRemoveMember = () => {
    setPendingRemoveMember(null);
    closeModal();
  };

  const permanentlyDeleteMember = async (id: string) => {
    const target = members.find((m) => m.id === id);
    const prevMembers = members;
    setMembers((prev) => {
      const next = prev.filter((m) => m.id !== id);
      persistDataCache({ members: next });
      return next;
    });
    showToast(`Permanently deleted "${target?.name || 'Member'}"`, 'info');
    try {
      await storageService.permanentlyDeleteMember(id);
    } catch (err: any) {
      console.error('Failed to permanently delete member:', err);
      setMembers(prevMembers);
      persistDataCache({ members: prevMembers });
      showToast(err.message || 'Error deleting member', 'error');
    }
  };

  const reactivateMember = async (id: string) => {
    const target = members.find((m) => m.id === id);
    const prevMembers = members;
    setMembers((prev) => {
      const next = prev.map((m) => (m.id === id ? { ...m, isActive: true } : m));
      persistDataCache({ members: next });
      return next;
    });
    showToast(`Reactivated "${target?.name || 'member'}"`);
    closeModal();
    try {
      await storageService.reactivateMember(id);
    } catch (err: any) {
      console.error('Failed to reactivate member:', err);
      setMembers(prevMembers);
      persistDataCache({ members: prevMembers });
      showToast(err.message || 'Error reactivating member', 'error');
    }
  };

  const saveBill = async (bill: Bill, imageData?: string): Promise<Bill> => {
    try {
      const savedBill = await storageService.saveBill(bill, imageData);
      setBills((prev) => {
        const next = [savedBill, ...prev];
        persistDataCache({ bills: next });
        return next;
      });
      return savedBill;
    } catch (err: any) {
      console.error('Failed to save bill:', err);
      showToast(err.message || 'Error saving bill', 'error');
      throw err;
    }
  };

  const deleteBill = async (billId: string, deleteRelatedExpense: boolean = false) => {
    const targetBill = bills.find((b) => b.id === billId);
    const prevBills = bills;
    const prevExpenses = expenses;

    setBills((prev) => {
      const next = prev.filter((b) => b.id !== billId);
      persistDataCache({ bills: next });
      return next;
    });
    if (deleteRelatedExpense && targetBill?.expenseId) {
      setExpenses((prev) => {
        const next = prev.filter((e) => e.id !== targetBill.expenseId);
        persistDataCache({ expenses: next });
        return next;
      });
    }
    showToast('Bill receipt deleted successfully');
    closeModal();

    try {
      await storageService.deleteBill(billId);
      if (deleteRelatedExpense && targetBill?.expenseId) {
        await storageService.deleteExpense(targetBill.expenseId);
      }
    } catch (err: any) {
      console.error('Failed to delete bill:', err);
      setBills(prevBills);
      setExpenses(prevExpenses);
      persistDataCache({ bills: prevBills, expenses: prevExpenses });
      showToast(err.message || 'Error deleting bill', 'error');
    }
  };

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.contains('dark') || settings.theme === 'dark';
    const next: 'light' | 'dark' = isDark ? 'light' : 'dark';
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('sharesplit_theme', next);
    const updated: GroupSettings = { ...settings, theme: next };
    setSettings(updated);
    storageService.saveSettings(updated).catch(() => {});
  };

  const updateSettings = async (newSettings: GroupSettings) => {
    if (newSettings.theme === 'dark') {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sharesplit_theme', 'dark');
    } else if (newSettings.theme === 'light') {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sharesplit_theme', 'light');
    }
    setSettings(newSettings);
    try {
      await storageService.saveSettings(newSettings);
      showToast('Group settings updated');
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      showToast('Saved locally, but API failed', 'info');
    }
  };

  const closeCurrentWeek = async () => {
    try {
      await storageService.closeWeek(currentWeek.id);
      await loadAllData();
      showToast('Week archived! Started new week', 'success');
      closeModal();
    } catch (err: any) {
      console.error('Failed to close week:', err);
      showToast(err.message || 'Error closing week', 'error');
    }
  };

  const resetAllData = async () => {
    try {
      await storageService.clearAllDataToFreshStart();
      await loadAllData();
      showToast('Fresh start: Cleared all expenses and reset to 0 balance', 'info');
    } catch (err: any) {
      console.error('Failed to reset data:', err);
      showToast('Reset failed', 'error');
    }
  };

  return (
    <AppContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isInitializing,
        userGroups,
        activeGroupId,
        currentGroup,
        login,
        register,
        resetPassword,
        sendResetOTP,
        validateResetOTP,
        verifyResetOTP,
        logout,
        switchGroup,
        createNewGroup,
        joinGroupWithCode,
        deleteGroup,
        loadAllData,
        expenses,
        members,
        bills,
        currentWeek,
        historicalWeeks,
        settings,
        activeSection,
        activeModal,
        selectedExpense,
        selectedMember,
        selectedBill,
        pendingReopen,
        pendingRemoveMember,
        pendingPastWeekSettlement,
        showInactiveMembers,
        toast,
        setActiveSection,
        openModal,
        closeModal,
        showToast,
        toggleShowInactiveMembers,
        addOrUpdateExpense,
        confirmReopenAndAddExpense,
        cancelReopenExpense,
        confirmPastWeekSettled,
        dismissPastWeekSettledPrompt,
        deleteExpense,
        addMember,
        updateMember,
        requestRemoveMember,
        confirmRemoveMember,
        cancelRemoveMember,
        reactivateMember,
        permanentlyDeleteMember,
        saveBill,
        deleteBill,
        updateSettings,
        toggleTheme,
        closeCurrentWeek,
        resetAllData
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

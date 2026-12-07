import React from 'react';
import {
  LayoutDashboard,
  Receipt,
  FileText,
  PlusCircle,
  CalendarDays,
  CalendarCheck,
  History,
  Users,
  Settings,
  Upload,
  Wallet
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NavSection } from '../../types';

export const Sidebar: React.FC = () => {
  const { activeSection, setActiveSection, openModal, settings, currentGroup } = useApp();

  const isTrip = currentGroup?.groupType === 'trip' || settings.groupType === 'trip';

  const homeNavItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'expenses', label: 'Expenses', icon: <Receipt className="w-4 h-4" /> },
    { id: 'bills', label: 'Bills Archive', icon: <FileText className="w-4 h-4" /> },
    { id: 'daily-settlement', label: 'Daily Settlement', icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'weekly-settlement', label: 'Weekly Settlement', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'history', label: 'Weekly History', icon: <History className="w-4 h-4" /> },
    { id: 'members', label: 'Group Members', icon: <Users className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> }
  ];

  const tripNavItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Trip Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'expenses', label: 'Expenses', icon: <Receipt className="w-4 h-4" /> },
    { id: 'members', label: 'Trip Members', icon: <Users className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> }
  ];

  const navItems = isTrip ? tripNavItems : homeNavItems;

  return (
    <aside className="hidden lg:flex flex-col w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 sticky top-0 h-screen self-start z-20">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {isTrip ? (
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center font-extrabold text-lg shadow-sm">
              ✈
            </div>
          ) : (
            <img
              src="/icon.png"
              alt="ShareSplit Icon"
              className="w-9 h-9 rounded-xl shadow-sm object-cover ring-1 ring-slate-900/10 dark:ring-white/10"
            />
          )}
          <div>
            {isTrip ? (
              <h1 className="font-black italic text-base tracking-tight text-slate-900 dark:text-slate-100 flex items-center">
                <span>Trip</span>
                <span className="text-emerald-500">Split</span>
              </h1>
            ) : (
              <div className="flex items-center">
                <img
                  src="/logo-text-light.png"
                  alt="ShareSplit"
                  className="h-5 w-auto object-contain dark:hidden"
                />
                <img
                  src="/logo-text-dark.png"
                  alt="ShareSplit"
                  className="h-5 w-auto object-contain hidden dark:block"
                />
              </div>
            )}
            <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1 mt-0.5">
              <span>{isTrip ? 'Trip:' : 'Flat:'}</span>
              <span className="truncate max-w-[120px]">{currentGroup?.name || settings.groupName}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Clean White / Neutral Action Buttons */}
      <div className="p-3.5 space-y-2 shrink-0">
        <button
          onClick={() => openModal('add-expense')}
          className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-all active:scale-[0.98] cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{isTrip ? 'Add Trip Expense' : 'Add Expense'}</span>
        </button>
        {!isTrip && (
          <button
            onClick={() => openModal('upload-bill')}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-slate-50 dark:bg-slate-850 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl border border-slate-200/80 dark:border-slate-800 transition-all cursor-pointer"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            <span>Upload Bill</span>
          </button>
        )}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 px-3 py-1.5 space-y-1 overflow-y-auto">
        <div className="px-3 pt-1 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
          Main Menu
        </div>
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 ${
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100 font-bold border border-slate-200 dark:border-slate-700 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span className={isActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* Personal Section */}
        <div className="px-3 pt-4 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
          Personal
        </div>
        <button
          onClick={() => setActiveSection('my-tracker')}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 ${
            activeSection === 'my-tracker'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800/60 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <span className={activeSection === 'my-tracker' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            <Wallet className="w-4 h-4" />
          </span>
          <span>My Tracker</span>
          <span
            className={`ml-auto px-1.5 py-0.5 text-[9px] font-bold rounded ${
              activeSection === 'my-tracker'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            Me
          </span>
        </button>
      </nav>
    </aside>
  );
};

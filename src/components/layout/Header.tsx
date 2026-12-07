import React from 'react';
import { Calendar, Moon, Sun, Settings as SettingsIcon, ChevronDown, User as UserIcon, LogOut, LogIn, Key, Copy, Check, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const Header: React.FC = () => {
  const {
    currentWeek,
    settings,
    toggleTheme,
    activeSection,
    setActiveSection,
    user,
    logout,
    openModal,
    currentGroup,
    showToast
  } = useApp();

  const [copied, setCopied] = React.useState(false);

  const formatDateRange = (start: string, end: string) => {
    if (!start || !end) return 'Current Week';
    try {
      const s = new Date(start);
      const e = new Date(end);
      if (isNaN(s.getTime()) || isNaN(e.getTime())) return 'Current Week';
      const sStr = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const eStr = e.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `${sStr} – ${eStr}`;
    } catch {
      return `${start} – ${end}`;
    }
  };

  const inviteCode = currentGroup?.inviteCode || settings.inviteCode;

  const handleCopyCode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (inviteCode) {
      navigator.clipboard.writeText(inviteCode);
      setCopied(true);
      showToast(`Group invite code ${inviteCode} copied!`, 'success');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const displayGroupName = currentGroup?.name || settings.groupName || 'Home';

  return (
    <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3">
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Group Switcher & Active Week */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {/* Mobile brand icon */}
          <img
            src="/icon.png"
            alt="ShareSplit"
            className="lg:hidden w-7 h-7 sm:w-8 sm:h-8 rounded-xl shadow-xs object-cover ring-1 ring-slate-900/10 dark:ring-white/10 shrink-0"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                onClick={() => openModal('group-switcher')}
                className="flex items-center gap-1 sm:gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 px-1.5 sm:px-2 py-0.5 -ml-1 sm:-ml-2 rounded-lg transition-colors group cursor-pointer min-w-0"
                title="Switch or create groups"
              >
                <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 truncate max-w-[105px] xs:max-w-[150px] sm:max-w-[220px]">
                  {displayGroupName}
                </h2>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0" />
              </button>

              {inviteCode && (
                <button
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/80 border border-emerald-200 dark:border-emerald-800 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer shrink-0"
                  title="Click to copy group invite code"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Key className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                  <span className="hidden xs:inline">{inviteCode}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{formatDateRange(currentWeek.startDate, currentWeek.endDate)}</span>
            </div>
          </div>
        </div>

        {/* Right: My Tracker (mobile quick shortcut), Settings, Theme & User Account+Logout at the far right end */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Mobile My Tracker shortcut */}
          <button
            onClick={() => setActiveSection('my-tracker')}
            className={`lg:hidden flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
              activeSection === 'my-tracker'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700'
            }`}
            title="My Personal Expense Tracker"
          >
            <Wallet className={`w-3.5 h-3.5 shrink-0 ${activeSection === 'my-tracker' ? 'text-emerald-600 dark:text-emerald-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span className="hidden xs:inline">My Tracker</span>
          </button>

          {/* Settings button */}
          <button
            onClick={() => setActiveSection('settings')}
            className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
              activeSection === 'settings'
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Settings"
          >
            <SettingsIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          {/* Theme toggle */}
          <button
            onClick={toggleTheme}
            className="p-1.5 sm:p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Toggle Theme (Instant)"
          >
            {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>

          {/* User Account & Logout section together at the far right end */}
          {user ? (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 sm:p-1 pl-2 sm:pl-2.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shrink-0">
              <div className="flex items-center gap-1 sm:gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                <UserIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-500 shrink-0" />
                <span className="max-w-[48px] xs:max-w-[70px] sm:max-w-[120px] truncate">{user.name}</span>
              </div>
              <button
                onClick={logout}
                className="p-1 sm:p-1.5 text-slate-400 hover:text-rose-500 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => openModal('auth')}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer ml-1"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

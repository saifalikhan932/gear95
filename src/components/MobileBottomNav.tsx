import React from 'react';
import { FolderOpen, Home, LayoutGrid, User } from 'lucide-react';

export type MobileTab = 'home' | 'tools' | 'files' | 'account';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

const TABS: Array<{
  id: MobileTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeColor: string;
  activeBg: string;
}> = [
  {
    id: 'home',
    label: 'Home',
    icon: Home,
    activeColor: 'text-rose-600 dark:text-rose-400',
    activeBg: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60',
  },
  {
    id: 'tools',
    label: 'Tools',
    icon: LayoutGrid,
    activeColor: 'text-[#2563EB] dark:text-blue-400',
    activeBg: 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60',
  },
  {
    id: 'files',
    label: 'Files',
    icon: FolderOpen,
    activeColor: 'text-emerald-600 dark:text-emerald-400',
    activeBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60',
  },
  {
    id: 'account',
    label: 'Account',
    icon: User,
    activeColor: 'text-purple-600 dark:text-purple-400',
    activeBg: 'bg-purple-50 text-purple-600 dark:bg-purple-950/60',
  },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white shadow-[0_-2px_12px_-4px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-[#0F172A]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center px-1.5">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`gpu-card flex flex-col items-center justify-center gap-1 rounded-xl py-1 transition-transform active:scale-95 ${
                isActive
                  ? tab.activeColor
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full ${
                  isActive ? tab.activeBg : ''
                }`}
              >
                <tab.icon className="h-[19px] w-[19px]" />
              </span>
              <span className="text-[11px] font-extrabold leading-none tracking-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

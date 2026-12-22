import React from 'react';
import { Clock, FolderOpen, LayoutGrid, Settings } from 'lucide-react';

export type MobileTab = 'files' | 'recents' | 'tools' | 'settings';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

const TABS: Array<{
  id: MobileTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'recents', label: 'Recents', icon: Clock },
  { id: 'tools', label: 'Tools', icon: LayoutGrid },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0F172A]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center px-2">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 ${
                isActive
                  ? 'text-[#2563EB] dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full ${
                  isActive ? 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400' : ''
                }`}
              >
                <tab.icon className="h-[19px] w-[19px]" />
              </span>
              <span className="text-[11px] font-bold leading-none tracking-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

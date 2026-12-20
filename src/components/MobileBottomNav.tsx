import React from 'react';
import { Crown, Grid2X2, Home, ScanLine } from 'lucide-react';

export type MobileTab = 'home' | 'tools' | 'scanner' | 'about';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const tabs: Array<{
    id: MobileTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'tools', label: 'All Tools', icon: Grid2X2 },
    { id: 'scanner', label: 'Scanner', icon: ScanLine },
    { id: 'about', label: 'Pro / Account', icon: Crown },
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-slate-800 dark:bg-[#0F172A]/95"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center px-1.5">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 transition-all active:scale-95 ${
                isActive
                  ? 'text-[#2563EB] dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-50 to-indigo-50 text-[#2563EB] dark:from-blue-950/80 dark:to-indigo-950/80'
                    : ''
                }`}
              >
                <tab.icon className="h-[19px] w-[19px]" />
              </span>
              <span className="text-[10.5px] font-extrabold leading-none tracking-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

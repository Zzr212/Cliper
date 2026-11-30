import React from 'react';
import { Moon, Sun } from 'lucide-react';

export type StudioTab = 'captions' | 'styles' | 'appearance' | 'export';

interface HeaderProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onExportClick: () => void;
  hasVideo: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

const NAV_ITEMS: { id: StudioTab; label: string }[] = [
  { id: 'captions', label: 'Titlovi' },
  { id: 'styles', label: '120+ Stilova' },
  { id: 'appearance', label: 'Izgled' },
  { id: 'export', label: 'Izvoz' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onExportClick,
  hasVideo,
  isDark,
  onToggleTheme,
}) => {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-black/[0.08] bg-white/80 backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#111113]/85">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        <a
          href="#top"
          className="font-ui text-lg font-bold tracking-tight text-[#1D1D1F] whitespace-nowrap shrink-0 dark:text-[#F5F5F7]"
        >
          KlipStudio
        </a>

        <nav
          aria-label="Studio sekcije"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#1D1D1F] dark:text-white font-semibold'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] rounded-full bg-[#0071E3] dark:bg-[#0A84FF]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Prebaci na svijetli režim' : 'Prebaci na tamni režim'}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] dark:border-white/[0.12] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E] cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onExportClick}
            disabled={!hasVideo}
            className="h-10 rounded-full bg-[#0071E3] px-5 text-sm font-semibold text-white transition-all hover:bg-[#0077ED] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#0A84FF] dark:hover:bg-[#1E8FFF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Izvezi video
          </button>
        </div>
      </div>
    </header>
  );
};

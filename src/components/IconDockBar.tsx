import React from 'react';
import {
  Aperture,
  Captions,
  Crop,
  EyeOff,
  FolderPlus,
  Music,
  SquareSplitHorizontal,
  Type,
} from 'lucide-react';

export type DockTab =
  | 'timeline'
  | 'media'
  | 'audio'
  | 'captions'
  | 'text'
  | 'blur'
  | 'video-edit'
  | 'filters';

export type DockOrientation = 'classic-bar' | 'desktop-rail' | 'mobile-bottom';

interface IconDockBarProps {
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
  orientation?: DockOrientation;
}

const DOCK_ITEMS: {
  id: DockTab;
  label: string;
  shortLabel: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'timeline', label: 'Timeline', shortLabel: 'Timeline', Icon: SquareSplitHorizontal },
  { id: 'media', label: 'Media', shortLabel: 'Media', Icon: FolderPlus },
  { id: 'audio', label: 'Audio', shortLabel: 'Audio', Icon: Music },
  { id: 'captions', label: 'Titles & VO', shortLabel: 'Titles', Icon: Captions },
  { id: 'text', label: 'Text', shortLabel: 'Text', Icon: Type },
  { id: 'blur', label: 'Blur', shortLabel: 'Blur', Icon: EyeOff },
  { id: 'video-edit', label: 'Edit', shortLabel: 'Edit', Icon: Crop },
  { id: 'filters', label: 'Filters', shortLabel: 'Filters', Icon: Aperture },
];

export const IconDockBar: React.FC<IconDockBarProps> = ({
  activeTab,
  onSelectTab,
  orientation = 'classic-bar',
}) => {
  if (orientation === 'desktop-rail') {
    return (
      <nav
        aria-label="Studio tools"
        data-testid="studio-desktop-rail"
        className="flex w-[74px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-white/[0.08] bg-[#16171A] px-1.5 py-2.5 text-white apple-scroll"
      >
        {DOCK_ITEMS.map(({ id, label, shortLabel, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`dock-tab-${id}`}
              aria-label={label}
              aria-pressed={active}
              title={label}
              onClick={() => onSelectTab(id)}
              className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-xl py-2.5 px-1 transition-all duration-150 cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#0A84FF]/20 text-white'
                  : 'text-white/55 hover:bg-white/[0.06] hover:text-white/90'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#0A84FF]"
                />
              )}
              <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#409CFF]' : ''}`} />
              <span className="text-[10px] font-medium leading-none tracking-tight">
                {shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    );
  }

  if (orientation === 'mobile-bottom') {
    return (
      <nav
        aria-label="Studio tools"
        data-testid="studio-mobile-dock"
        className="grid h-14 w-full shrink-0 grid-cols-8 items-center gap-0.5 border-t border-black/[0.09] bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      >
        {DOCK_ITEMS.map(({ id, label, shortLabel, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`dock-tab-${id}`}
              aria-label={label}
              aria-pressed={active}
              title={label}
              onClick={() => onSelectTab(id)}
              className={`relative flex h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 transition-all duration-150 cursor-pointer ${
                active
                  ? 'bg-[#0071E3] text-white shadow-xs shadow-[#0071E3]/30'
                  : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
              }`}
            >
              <Icon className="h-[16px] w-[16px] shrink-0" />
              <span className="truncate text-[9.5px] font-semibold leading-none">{shortLabel}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Studio tools"
      data-testid="studio-icon-dock"
      className="flex h-12 shrink-0 items-center justify-around border-y border-black/[0.08] bg-white/95 px-1.5 backdrop-blur-xl sm:justify-center sm:gap-2 overflow-x-auto"
    >
      {DOCK_ITEMS.map(({ id, label, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            data-testid={`dock-tab-${id}`}
            aria-label={label}
            aria-pressed={active}
            title={label}
            onClick={() => onSelectTab(id)}
            className={`relative flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 transition-all duration-150 sm:px-3.5 cursor-pointer shrink-0 ${
              active
                ? 'bg-[#0071E3] text-white shadow-sm shadow-[#0071E3]/30'
                : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
            }`}
          >
            <Icon className="h-[17px] w-[17px] shrink-0" />
            <span className="hidden text-[11.5px] font-semibold sm:inline">{label}</span>
          </button>
        );
      })}
    </nav>
  );
};

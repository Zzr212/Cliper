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

interface IconDockBarProps {
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
}

const DOCK_ITEMS: { id: DockTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'timeline', label: 'Timeline', Icon: SquareSplitHorizontal },
  { id: 'media', label: 'Media', Icon: FolderPlus },
  { id: 'audio', label: 'Audio', Icon: Music },
  { id: 'captions', label: 'Titles & VO', Icon: Captions },
  { id: 'text', label: 'Text', Icon: Type },
  { id: 'blur', label: 'Blur', Icon: EyeOff },
  { id: 'video-edit', label: 'Edit', Icon: Crop },
  { id: 'filters', label: 'Filters', Icon: Aperture },
];

export const IconDockBar: React.FC<IconDockBarProps> = ({ activeTab, onSelectTab }) => {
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

import React from 'react';
import {
  Aperture,
  Captions,
  Crop,
  Palette,
  SlidersHorizontal,
  Sparkles,
  SquareSplitHorizontal,
  Type,
} from 'lucide-react';

export type DockTab =
  | 'timeline'
  | 'captions'
  | 'text'
  | 'styles'
  | 'animations'
  | 'appearance'
  | 'video-edit'
  | 'filters';

interface IconDockBarProps {
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
}

const DOCK_ITEMS: { id: DockTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'timeline', label: 'Timeline', Icon: SquareSplitHorizontal },
  { id: 'captions', label: 'Captions', Icon: Captions },
  { id: 'text', label: 'Text Overlay', Icon: Type },
  { id: 'styles', label: 'Styles & Frames', Icon: Palette },
  { id: 'animations', label: 'Animations', Icon: Sparkles },
  { id: 'appearance', label: 'Appearance', Icon: SlidersHorizontal },
  { id: 'video-edit', label: 'Video Edit', Icon: Crop },
  { id: 'filters', label: 'Filters', Icon: Aperture },
];

export const IconDockBar: React.FC<IconDockBarProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Studio tools"
      data-testid="studio-icon-dock"
      className="flex h-12 shrink-0 items-center justify-around border-y border-black/[0.08] bg-white/95 px-1.5 backdrop-blur-xl sm:justify-center sm:gap-2"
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
            className={`relative flex h-9 w-10 items-center justify-center rounded-xl transition-all duration-150 sm:w-11 cursor-pointer ${
              active
                ? 'bg-[#0071E3] text-white shadow-sm shadow-[#0071E3]/30'
                : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
            }`}
          >
            <Icon className="h-[18px] w-[18px]" />
          </button>
        );
      })}
    </nav>
  );
};

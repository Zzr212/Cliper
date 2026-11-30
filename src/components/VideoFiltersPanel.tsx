import React, { useMemo, useState } from 'react';
import { Check, Layers, RotateCcw, Search } from 'lucide-react';
import {
  DEFAULT_VIDEO_EDIT,
  FILTER_CATEGORIES,
  VIDEO_FILTERS,
  buildCombinedVideoCssFilter,
} from '../data/videoFilters';
import type { FilterCategory, VideoFilterPreset } from '../types/studio';

interface VideoFiltersPanelProps {
  selectedFilterId: string;
  intensity: number;
  thumbnailUrl?: string;
  onSelectFilter: (filterId: string) => void;
  onChangeIntensity: (value: number) => void;
  /** Optional multi-clip scope toggle so users can apply filters to only the selected clip or all clips */
  clipCount?: number;
  selectedClipIndex?: number;
  filterScope?: 'clip' | 'all';
  onChangeFilterScope?: (scope: 'clip' | 'all') => void;
}

export const VideoFiltersPanel: React.FC<VideoFiltersPanelProps> = ({
  selectedFilterId,
  intensity,
  thumbnailUrl,
  onSelectFilter,
  onChangeIntensity,
  clipCount = 1,
  selectedClipIndex = 0,
  filterScope = 'all',
  onChangeFilterScope,
}) => {
  const [category, setCategory] = useState<FilterCategory | 'All'>('All');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VIDEO_FILTERS.filter((f) => {
      const catOk = category === 'All' || f.id === 'none' || f.category === category;
      const qOk =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, query]);

  const filterCount = VIDEO_FILTERS.length - 1;

  return (
    <div className="flex flex-col gap-3" data-testid="video-filters-panel">
      {/* Multi-Clip Target Scope Banner (when video is split into 2+ clips) */}
      {clipCount > 1 && onChangeFilterScope && (
        <div
          data-testid="filter-scope-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white px-3 py-2"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
            <Layers className="h-3.5 w-3.5 text-[#0071E3]" />
            <span>Apply filter to:</span>
          </div>
          <div className="inline-flex rounded-xl bg-black/[0.05] p-0.5">
            <button
              type="button"
              data-testid="filter-scope-clip"
              onClick={() => onChangeFilterScope('clip')}
              className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-all cursor-pointer ${
                filterScope === 'clip'
                  ? 'bg-[#0071E3] text-white shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Clip #{selectedClipIndex + 1} only
            </button>
            <button
              type="button"
              data-testid="filter-scope-all"
              onClick={() => onChangeFilterScope('all')}
              className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-all cursor-pointer ${
                filterScope === 'all'
                  ? 'bg-[#0071E3] text-white shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              All clips ({clipCount})
            </button>
          </div>
        </div>
      )}

      {/* Search + Intensity */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[170px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${filterCount} video filters...`}
            aria-label="Search video filters"
            className="h-9 w-full rounded-xl border border-black/[0.08] bg-white pl-8 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
          />
        </div>

        {selectedFilterId !== 'none' && (
          <div className="flex items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5">
            <span className="text-[11px] font-medium text-[#6E6E73]">Intensity</span>
            <input
              type="range"
              aria-label="Filter intensity"
              min={10}
              max={100}
              value={intensity}
              onChange={(e) => onChangeIntensity(Number(e.target.value))}
              className="w-24 accent-[#0071E3]"
            />
            <span className="w-8 text-right font-mono-tabular text-[11px] font-semibold text-[#1D1D1F]">
              {intensity}%
            </span>
            <button
              type="button"
              onClick={() => {
                onSelectFilter('none');
                onChangeIntensity(100);
              }}
              aria-label="Clear filter"
              title="Clear filter"
              className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Category Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 apple-scroll">
        {(['All', ...FILTER_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
              category === cat
                ? 'bg-[#1D1D1F] text-white'
                : 'border border-black/[0.08] bg-white text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Filter Swatch Grid */}
      <div
        data-testid="video-filters-grid"
        className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
      >
        {filtered.map((preset: VideoFilterPreset) => {
          const active = selectedFilterId === preset.id;
          const cssFilter = buildCombinedVideoCssFilter(DEFAULT_VIDEO_EDIT, preset, 100);
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`filter-card-${preset.id}`}
              onClick={() => onSelectFilter(preset.id)}
              className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                active
                  ? 'border-[#0071E3] ring-2 ring-[#0071E3]/25'
                  : 'border-black/[0.08] bg-white hover:border-black/25'
              }`}
            >
              <div className="relative h-16 w-full overflow-hidden bg-[#111113]">
                {thumbnailUrl ? (
                  <img
                    src={thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    style={{ filter: cssFilter === 'none' ? undefined : cssFilter }}
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={{
                      background: `linear-gradient(135deg, ${preset.swatchGradient[0]} 0%, ${preset.swatchGradient[1]} 52%, ${preset.swatchGradient[2]} 100%)`,
                      filter: cssFilter === 'none' ? undefined : cssFilter,
                    }}
                  />
                )}

                {preset.overlayColor && preset.overlayOpacity && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: preset.overlayColor,
                      opacity: preset.overlayOpacity,
                      mixBlendMode: preset.overlayBlend ?? 'soft-light',
                    }}
                  />
                )}

                {preset.vignette && preset.vignette > 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(circle, transparent 42%, rgba(0,0,0,${Math.min(0.75, preset.vignette / 70)}) 100%)`,
                    }}
                  />
                )}

                {active && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0071E3] text-white shadow">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>

              <div className="bg-white px-2 py-1.5">
                <p className="truncate text-[11px] font-semibold text-[#1D1D1F]">{preset.name}</p>
                <p className="truncate text-[9px] text-[#6E6E73]">{preset.category}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

import React from 'react';
import {
  FileText,
  Mic,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  TimeRange,
  TimelineAudioClip,
} from '../types/studio';
import { AppearancePanel } from './AppearancePanel';
import { StyleGallery } from './StyleGallery';
import { TranscriptPanel } from './TranscriptPanel';
import { VoiceOverPanel } from './VoiceOverPanel';

export type CaptionsSubTab = 'transcript' | 'voiceover' | 'styles' | 'animations' | 'appearance';

interface CaptionsHubPanelProps {
  subTab: CaptionsSubTab;
  onChangeSubTab: (next: CaptionsSubTab) => void;
  // Transcript props
  segments: CaptionSegment[];
  onUpdateSegments: (next: CaptionSegment[]) => void;
  currentTime: number;
  timeRange: TimeRange;
  generating: boolean;
  error: string | null;
  engine: 'ai' | 'local';
  onEngineChange: (next: 'ai' | 'local') => void;
  hasGroqKeyConfigured: boolean;
  hasUserGroqKey: boolean;
  onOpenGroqKeyModal: () => void;
  hasAiCaptions: boolean;
  lastDetectedLanguage: string | null;
  onLocalDetect: (opts: {
    pace: 'short' | 'medium' | 'sentence';
    language: string;
    scriptText: string;
    engine: 'ai' | 'local';
  }) => Promise<void>;
  onSeekTo: (time: number) => void;
  onRequestPlayFromStart: () => void;
  // Styles & Appearance props
  selectedStyleId: string;
  onSelectStyle: (preset: CaptionStylePreset) => void;
  stylePreset: CaptionStylePreset;
  position: CaptionPosition;
  onChangePosition: (next: CaptionPosition) => void;
  overrides: CaptionOverrides;
  onChangeOverrides: (next: CaptionOverrides) => void;
  onResetOverrides: () => void;
  // Voice Over & Cut Re-Sync props
  totalTimelineDuration: number;
  onAddVoiceOverAudioClip: (clip: TimelineAudioClip) => void;
  onResyncTitlesToCuts?: () => void;
  autoResyncedNotice?: string | null;
}

const SUB_TABS: Array<{
  id: CaptionsSubTab;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'transcript', label: 'Transcript & Titles', Icon: FileText },
  { id: 'voiceover', label: 'Voice Over', Icon: Mic },
  { id: 'styles', label: 'Styles & Frames', Icon: Palette },
  { id: 'animations', label: 'Animations', Icon: Sparkles },
  { id: 'appearance', label: 'Appearance', Icon: SlidersHorizontal },
];

export const CaptionsHubPanel: React.FC<CaptionsHubPanelProps> = ({
  subTab,
  onChangeSubTab,
  segments,
  onUpdateSegments,
  currentTime,
  timeRange,
  generating,
  error,
  engine,
  onEngineChange,
  hasGroqKeyConfigured,
  hasUserGroqKey,
  onOpenGroqKeyModal,
  hasAiCaptions,
  lastDetectedLanguage,
  onLocalDetect,
  onSeekTo,
  onRequestPlayFromStart,
  selectedStyleId,
  onSelectStyle,
  stylePreset,
  position,
  onChangePosition,
  overrides,
  onChangeOverrides,
  onResetOverrides,
  totalTimelineDuration,
  onAddVoiceOverAudioClip,
  onResyncTitlesToCuts,
  autoResyncedNotice,
}) => {
  return (
    <div data-testid="captions-hub-panel" className="flex flex-col gap-3">
      {/* Dedicated Secondary Sub-Navigation Bar for all Captions & Voice Over tools */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Caption settings navigation"
          data-testid="captions-subnav"
          className="flex flex-1 items-center gap-1 rounded-2xl border border-black/[0.08] bg-white p-1 overflow-x-auto apple-scroll"
        >
          {SUB_TABS.map(({ id, label, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`captions-subtab-${id}`}
                onClick={() => onChangeSubTab(id)}
                className={`flex h-8 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1D1D1F] text-white shadow-xs'
                    : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                {id === 'transcript' && segments.length > 0 && (
                  <span
                    className={`font-mono-tabular text-[10px] ${
                      active ? 'text-white/75' : 'text-[#86868B]'
                    }`}
                  >
                    {segments.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {segments.length > 0 && onResyncTitlesToCuts && (
          <button
            type="button"
            onClick={onResyncTitlesToCuts}
            data-testid="resync-titles-to-cuts-btn"
            title="Automatski uskladi titlove sa isječenim dijelovima videa na timeline-u"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/15 px-3 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 transition shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Re-Sync Titles na Rezove</span>
          </button>
        )}
      </div>

      {autoResyncedNotice && (
        <div
          data-testid="auto-resynced-titles-banner"
          className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300"
        >
          <span>{autoResyncedNotice}</span>
        </div>
      )}

      {/* Sub-tab workspace */}
      {subTab === 'transcript' && (
        <TranscriptPanel
          segments={segments}
          onUpdateSegments={onUpdateSegments}
          currentTime={currentTime}
          timeRange={timeRange}
          generating={generating}
          error={error}
          engine={engine}
          onEngineChange={onEngineChange}
          hasGroqKeyConfigured={hasGroqKeyConfigured}
          hasUserGroqKey={hasUserGroqKey}
          onOpenGroqKeyModal={onOpenGroqKeyModal}
          hasAiCaptions={hasAiCaptions}
          lastDetectedLanguage={lastDetectedLanguage}
          onLocalDetect={onLocalDetect}
          onSeekTo={onSeekTo}
          onRequestPlayFromStart={onRequestPlayFromStart}
        />
      )}

      {subTab === 'voiceover' && (
        <VoiceOverPanel
          segments={segments}
          currentTime={currentTime}
          totalTimelineDuration={totalTimelineDuration}
          onAddVoiceOverAudioClip={onAddVoiceOverAudioClip}
          onReplaceOrSyncCaptions={onUpdateSegments}
        />
      )}

      {subTab === 'styles' && (
        <StyleGallery
          selectedStyleId={selectedStyleId}
          onSelectStyle={onSelectStyle}
          activeStyle={stylePreset}
          activeFrameStyle={overrides.frameStyleOverride ?? stylePreset.frameStyle}
          activeAnimation={overrides.animation}
          onSelectFrameStyle={(frame) =>
            onChangeOverrides({ ...overrides, frameStyleOverride: frame })
          }
        />
      )}

      {subTab === 'animations' && (
        <AppearancePanel
          section="animations"
          stylePreset={stylePreset}
          position={position}
          onChangePosition={onChangePosition}
          overrides={overrides}
          onChangeOverrides={onChangeOverrides}
          onResetOverrides={onResetOverrides}
        />
      )}

      {subTab === 'appearance' && (
        <AppearancePanel
          section="appearance"
          stylePreset={stylePreset}
          position={position}
          onChangePosition={onChangePosition}
          overrides={overrides}
          onChangeOverrides={onChangeOverrides}
          onResetOverrides={onResetOverrides}
        />
      )}
    </div>
  );
};

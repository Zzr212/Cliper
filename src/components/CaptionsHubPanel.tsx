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
import type { ClipEditScope } from '../utils/clipScopeUtils';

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
  isSplit?: boolean;
  activeClipNumber?: number;
  captionScope?: ClipEditScope;
  onChangeCaptionScope?: (scope: ClipEditScope) => void;
  onApplyPositionToAllClips?: () => void;
}

const SUB_TABS: Array<{
  id: CaptionsSubTab;
  label: string;
  mobileLabel: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'transcript', label: 'Transcript & Titles', mobileLabel: 'Titles', Icon: FileText },
  { id: 'voiceover', label: 'Voice Over', mobileLabel: 'Voice', Icon: Mic },
  { id: 'styles', label: 'Styles & Frames', mobileLabel: 'Styles', Icon: Palette },
  { id: 'animations', label: 'Animations', mobileLabel: 'Motion', Icon: Sparkles },
  { id: 'appearance', label: 'Appearance', mobileLabel: 'Look', Icon: SlidersHorizontal },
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
  isSplit = false,
  activeClipNumber = 1,
  captionScope = 'clip',
  onChangeCaptionScope,
  onApplyPositionToAllClips,
}) => {
  return (
    <div data-testid="captions-hub-panel" className="flex flex-col gap-2.5 sm:gap-3">
      {/* Dedicated Secondary Sub-Navigation Bar for all Captions & Voice Over tools */}
      <div className="flex flex-col gap-2">
        <div
          role="tablist"
          aria-label="Caption settings navigation"
          data-testid="captions-subnav"
          className="grid w-full grid-cols-5 items-center gap-1 rounded-2xl border border-black/[0.08] bg-white p-1"
        >
          {SUB_TABS.map(({ id, label, mobileLabel, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                title={label}
                data-testid={`captions-subtab-${id}`}
                onClick={() => onChangeSubTab(id)}
                className={`flex h-8 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1D1D1F] text-white shadow-xs'
                    : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{mobileLabel}</span>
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
            title="Automatically align titles with your trimmed or cut clips on the timeline"
            className="inline-flex h-8 sm:h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#0071E3]/30 bg-[#0071E3]/10 px-3 text-[11px] font-bold text-[#0071E3] hover:bg-[#0071E3]/15 transition shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Re-Sync Titles to Cuts</span>
          </button>
        )}
      </div>

      {autoResyncedNotice && (
        <div
          data-testid="auto-resynced-titles-banner"
          className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-800"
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
          isSplit={isSplit}
          activeClipNumber={activeClipNumber}
          captionScope={captionScope}
          onChangeCaptionScope={onChangeCaptionScope}
          onApplyPositionToAllClips={onApplyPositionToAllClips}
        />
      )}
    </div>
  );
};

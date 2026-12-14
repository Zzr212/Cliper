import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture,
  ArrowLeft,
  ArrowRight,
  AudioWaveform,
  Captions,
  Copy,
  Film,
  Gauge,
  Image as ImageIcon,
  Layers,
  Music,
  Plus,
  Repeat,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getVideoFilterById } from '../data/videoFilters';
import type {
  CaptionSegment,
  OverlayMediaClip,
  TextOverlayItem,
  TimelineAudioClip,
  TimelineClipEffect,
  TimelineClipTransition,
  VideoSource,
  VideoTimelineClip,
} from '../types/studio';
import {
  TIMELINE_CLIP_EFFECTS,
  TIMELINE_CLIP_TRANSITIONS,
  TIMELINE_SPEED_PRESETS,
  type VfxCategory,
  getClipTimelineSpans,
  getTotalTimelineDuration,
  isOutroClip,
} from '../utils/timelineEngine';
import { formatTimecode } from '../utils/youtube';
import {
  buildTimelineRulerTicks,
  classifyTimelineGestureStart,
  computeTimelineTimeFromClientX,
  detectNearTrimEdge,
  resolvePendingTrackGesture,
  shouldTapSeekOnRelease,
  type PendingTrackResolution,
} from '../utils/timelineTouch';
import type { DockTab } from './IconDockBar';

interface TimelineTrackWorkspaceProps {
  source: VideoSource;
  clips: VideoTimelineClip[];
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onSplitAtPlayhead: () => void;
  onMoveClip: (clipId: string, direction: -1 | 1) => void;
  onReorderClips: (fromIndex: number, toIndex: number) => void;
  onUpdateClip: (clipId: string, patch: Partial<VideoTimelineClip>) => void;
  onTrimClipEdge: (clipId: string, edge: 'start' | 'end', deltaSourceSec: number) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  canUndo: boolean;
  onUndo: () => void;
  currentTime: number;
  onSeekTo: (time: number) => void;
  segments: CaptionSegment[];
  textOverlays: TextOverlayItem[];
  selectedTextId: string | null;
  onSelectText: (id: string) => void;
  onAddText: () => void;
  onUpdateText: (id: string, patch: Partial<TextOverlayItem>) => void;
  onOpenClipFilter: (clipId: string) => void;
  onJumpToTab: (tab: DockTab) => void;
  onQuickGenerateCaptions: () => void;
  generatingCaptions: boolean;
  overlayMediaClips: OverlayMediaClip[];
  selectedOverlayMediaId: string | null;
  onSelectOverlayMedia: (id: string) => void;
  onUpdateOverlayMedia: (id: string, patch: Partial<OverlayMediaClip>) => void;
  onDeleteOverlayMedia: (id: string) => void;
  audioClips?: TimelineAudioClip[];
  selectedAudioClipId?: string | null;
  onSelectAudioClip?: (id: string) => void;
  onUpdateAudioClip?: (id: string, patch: Partial<TimelineAudioClip>) => void;
  onDeleteAudioClip?: (id: string) => void;
  onOpenAudioLibrary?: () => void;
}

type ClipSubDrawer = 'none' | 'speed' | 'fx' | 'transition';

export const TimelineTrackWorkspace: React.FC<TimelineTrackWorkspaceProps> = ({
  source,
  clips,
  selectedClipId,
  onSelectClip,
  onSplitAtPlayhead,
  onMoveClip,
  onReorderClips,
  onUpdateClip,
  onTrimClipEdge,
  onDuplicateClip,
  onDeleteClip,
  canUndo,
  onUndo,
  currentTime,
  onSeekTo,
  segments,
  textOverlays,
  selectedTextId,
  onSelectText,
  onAddText,
  onUpdateText,
  onOpenClipFilter,
  onJumpToTab,
  onQuickGenerateCaptions,
  generatingCaptions,
  overlayMediaClips,
  selectedOverlayMediaId,
  onSelectOverlayMedia,
  onUpdateOverlayMedia,
  onDeleteOverlayMedia,
  audioClips = [],
  selectedAudioClipId = null,
  onSelectAudioClip,
  onUpdateAudioClip,
  onDeleteAudioClip,
  onOpenAudioLibrary,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const overlayTrackRef = useRef<HTMLDivElement>(null);
  const textTrackRef = useRef<HTMLDivElement>(null);
  const audioTrackRef = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState<ClipSubDrawer>('none');
  const [vfxCategory, setVfxCategory] = useState<VfxCategory>('All');
  const [isScrubbingPlayhead, setIsScrubbingPlayhead] = useState(false);
  const [activeTrimBadge, setActiveTrimBadge] = useState<{
    clipId: string;
    edge: 'start' | 'end';
  } | null>(null);
  const [dragReorderIdx, setDragReorderIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // Mutable ref-based interaction sessions so dragging NEVER tears down/re-attaches listeners mid-touch!
  const scrubPointerIdRef = useRef<number | null>(null);
  const trimSessionRef = useRef<{
    pointerId: number;
    kind: 'clip' | 'text' | 'overlay' | 'audio';
    id: string;
    edge: 'start' | 'end' | 'move';
    startX: number;
    origStart: number;
    origEnd: number;
    lastClientX: number;
  } | null>(null);
  const pendingTrackRef = useRef<{
    pointerId: number;
    clipId: string | null;
    startX: number;
    startY: number;
    resolution: PendingTrackResolution;
  } | null>(null);

  // Always-fresh callback & duration refs for 60fps pointer tracking without re-binding listeners
  const latestCallbacksRef = useRef({
    totalDuration: 1,
    onSeekTo,
    onSelectClip,
    onTrimClipEdge,
    onUpdateText,
    onUpdateOverlayMedia,
    onUpdateAudioClip,
  });

  const spans = useMemo(() => getClipTimelineSpans(clips), [clips]);
  const totalDuration = useMemo(() => Math.max(0.25, getTotalTimelineDuration(clips)), [clips]);
  const rulerTicks = useMemo(() => buildTimelineRulerTicks(totalDuration), [totalDuration]);

  latestCallbacksRef.current = {
    totalDuration,
    onSeekTo,
    onSelectClip,
    onTrimClipEdge,
    onUpdateText,
    onUpdateOverlayMedia,
    onUpdateAudioClip,
  };

  const activeClip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  const activeClipIndex = activeClip ? clips.findIndex((c) => c.id === activeClip.id) : 0;
  const activeClipIsOutro = isOutroClip(activeClip);
  const mainVideoClipCount = clips.filter((c) => !isOutroClip(c)).length;
  const canDeleteActiveClip = activeClip
    ? activeClipIsOutro || mainVideoClipCount > 1
    : false;

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const { totalDuration: dur, onSeekTo: seek } = latestCallbacksRef.current;
    seek(computeTimelineTimeFromClientX(clientX, rect.left, rect.width, dur));
  };

  // Start an exclusive trim/move session (100% blocks playhead scrubbing until released)
  const beginTrimSession = (
    e: React.PointerEvent,
    session: Omit<NonNullable<typeof trimSessionRef.current>, 'pointerId'>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    scrubPointerIdRef.current = null;
    pendingTrackRef.current = null;
    setIsScrubbingPlayhead(false);

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic tests
    }

    trimSessionRef.current = { ...session, pointerId: e.pointerId };
    if (session.kind === 'clip' && (session.edge === 'start' || session.edge === 'end')) {
      setActiveTrimBadge({ clipId: session.id, edge: session.edge });
    }
  };

  // Start an exclusive playhead scrub session (from Time Ruler OR Red Playhead Cap)
  const beginImmediateScrub = (e: React.PointerEvent) => {
    if (!e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    trimSessionRef.current = null;
    pendingTrackRef.current = null;
    setActiveTrimBadge(null);

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    scrubPointerIdRef.current = e.pointerId;
    setIsScrubbingPlayhead(true);
    seekFromClientX(e.clientX);
  };

  // Single persistent window pointer pipeline (zero listener churn during drags!)
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      // 1. Exclusive Trim / Move session (never interferes with playhead)
      const trim = trimSessionRef.current;
      if (trim && e.pointerId === trim.pointerId) {
        const host =
          trim.kind === 'clip'
            ? trackRef.current
            : trim.kind === 'overlay'
              ? overlayTrackRef.current
              : trim.kind === 'audio'
                ? audioTrackRef.current
                : textTrackRef.current;
        if (!host) return;
        const rect = host.getBoundingClientRect();
        const {
          totalDuration: dur,
          onTrimClipEdge: trimEdge,
          onUpdateOverlayMedia: updOverlay,
          onUpdateAudioClip: updAudio,
          onUpdateText: updText,
        } = latestCallbacksRef.current;
        const pxPerSec = Math.max(1, rect.width) / dur;

        if (trim.kind === 'clip') {
          const deltaPx = e.clientX - trim.lastClientX;
          const deltaSec = deltaPx / pxPerSec;
          if (Math.abs(deltaSec) >= 0.04) {
            trimEdge(trim.id, trim.edge as 'start' | 'end', deltaSec);
            trim.lastClientX = e.clientX;
          }
        } else {
          const totalDeltaSec = (e.clientX - trim.startX) / pxPerSec;
          const applyPatch =
            trim.kind === 'overlay'
              ? (patch: { start?: number; end?: number }) => updOverlay(trim.id, patch)
              : trim.kind === 'audio'
                ? (patch: { start?: number; end?: number }) => updAudio?.(trim.id, patch)
                : (patch: { start?: number; end?: number }) => updText(trim.id, patch);

          if (trim.edge === 'start') {
            const nextStart = Math.max(
              0,
              Math.min(trim.origEnd - 0.25, trim.origStart + totalDeltaSec)
            );
            applyPatch({ start: Math.round(nextStart * 100) / 100 });
          } else if (trim.edge === 'end') {
            const nextEnd = Math.min(
              dur,
              Math.max(trim.origStart + 0.25, trim.origEnd + totalDeltaSec)
            );
            applyPatch({ end: Math.round(nextEnd * 100) / 100 });
          } else {
            const len = trim.origEnd - trim.origStart;
            const nextStart = Math.max(
              0,
              Math.min(Math.max(0, dur - len), trim.origStart + totalDeltaSec)
            );
            applyPatch({
              start: Math.round(nextStart * 100) / 100,
              end: Math.round((nextStart + len) * 100) / 100,
            });
          }
        }
        return;
      }

      // 2. Active Playhead Scrub session (Ruler, Playhead Cap, or horizontal swipe)
      if (scrubPointerIdRef.current !== null && e.pointerId === scrubPointerIdRef.current) {
        seekFromClientX(e.clientX);
        return;
      }

      // 3. Pending Video Track Touch (decides between horizontal scrub vs vertical scroll vs clean tap)
      const pending = pendingTrackRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        const nextRes = resolvePendingTrackGesture(
          pending.startX,
          pending.startY,
          e.clientX,
          e.clientY
        );
        if (nextRes === 'scrub') {
          pendingTrackRef.current = null;
          scrubPointerIdRef.current = e.pointerId;
          setIsScrubbingPlayhead(true);
          seekFromClientX(e.clientX);
        } else if (nextRes === 'scroll') {
          pending.resolution = 'scroll';
        }
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (trimSessionRef.current && e.pointerId === trimSessionRef.current.pointerId) {
        trimSessionRef.current = null;
        setActiveTrimBadge(null);
      }

      if (scrubPointerIdRef.current !== null && e.pointerId === scrubPointerIdRef.current) {
        scrubPointerIdRef.current = null;
        setIsScrubbingPlayhead(false);
      }

      const pending = pendingTrackRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        pendingTrackRef.current = null;
        if (
          e.type === 'pointerup' &&
          shouldTapSeekOnRelease(
            pending.startX,
            pending.startY,
            e.clientX,
            e.clientY,
            pending.resolution
          )
        ) {
          if (pending.clipId) {
            latestCallbacksRef.current.onSelectClip(pending.clipId);
          }
          seekFromClientX(e.clientX);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, []);

  const handleVideoTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) {
      // Multi-touch cancels any pending track scrub
      pendingTrackRef.current = null;
      return;
    }

    const targetEl = e.target as HTMLElement;
    const isTrimHandle = Boolean(targetEl.closest('[data-trim-handle="true"]'));
    const isRulerOrPlayhead = Boolean(
      targetEl.closest('[data-playhead-handle="true"], [data-timeline-ruler="true"]')
    );
    const isInteractiveControl = Boolean(
      targetEl.closest('button:not([data-playhead-handle="true"])')
    );

    // Check if the user touched inside the protective edge zone right beside the selected clip's trim handles
    const clipEl = targetEl.closest('[data-clip-id]') as HTMLElement | null;
    const touchedClipId = clipEl?.getAttribute('data-clip-id') ?? null;
    let nearSelectedTrimEdge: 'start' | 'end' | null = null;
    let touchedClipObj: VideoTimelineClip | null = null;
    if (touchedClipId && activeClip && touchedClipId === activeClip.id && !activeClipIsOutro && clipEl) {
      const clipRect = clipEl.getBoundingClientRect();
      nearSelectedTrimEdge = detectNearTrimEdge(e.clientX, clipRect.left, clipRect.right);
      touchedClipObj = activeClip;
    }

    const gesture = classifyTimelineGestureStart({
      isRulerOrPlayhead,
      isTrimHandle,
      isInteractiveControl,
      isMultiTouch: !e.isPrimary,
      nearSelectedTrimEdge,
    });

    if (gesture === 'ignore') return;

    if (gesture === 'scrub') {
      beginImmediateScrub(e);
      return;
    }

    if (gesture === 'trim') {
      if (nearSelectedTrimEdge && touchedClipObj) {
        beginTrimSession(e, {
          kind: 'clip',
          id: touchedClipObj.id,
          edge: nearSelectedTrimEdge,
          startX: e.clientX,
          origStart: touchedClipObj.sourceStart,
          origEnd: touchedClipObj.sourceEnd,
          lastClientX: e.clientX,
        });
      }
      return;
    }

    // Track body touched -> pending:
    // - Clean tap (<8px move) -> selects clip + jumps red playhead to tapped time (TikTok style!)
    // - Horizontal swipe -> smoothly scrubs red playhead
    // - Vertical swipe -> yields smoothly to mobile vertical scroll
    pendingTrackRef.current = {
      pointerId: e.pointerId,
      clipId: touchedClipId,
      startX: e.clientX,
      startY: e.clientY,
      resolution: 'pending',
    };
  };

  const playheadPct = Math.max(0, Math.min(100, (currentTime / totalDuration) * 100));

  return (
    <div
      data-testid="timeline-workspace"
      className="relative flex w-full flex-col gap-2 py-2.5"
    >
      {/* Pro Non-Linear Timeline Action Toolbar */}
      <div
        data-testid="timeline-toolbar"
        className="flex items-center gap-1.5 overflow-x-auto px-2.5 pb-0.5 apple-scroll"
      >
        <button
          type="button"
          data-testid="timeline-split-btn"
          disabled={activeClipIsOutro}
          onClick={onSplitAtPlayhead}
          title="Split video clip at red playhead"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3 text-[11px] font-semibold text-white shadow-xs transition-all hover:bg-[#0077ED] active:scale-[0.97] disabled:opacity-40 cursor-pointer"
        >
          <Scissors className="h-3.5 w-3.5" />
          <span>Split</span>
        </button>

        {activeClip && (
          <>
            <div className="inline-flex shrink-0 items-center overflow-hidden rounded-xl border border-black/[0.08] bg-white">
              <button
                type="button"
                data-testid="timeline-move-left-btn"
                disabled={activeClipIndex <= 0 || activeClipIsOutro}
                onClick={() => onMoveClip(activeClip.id, -1)}
                title="Move clip left"
                aria-label="Move clip left"
                className="flex h-8 w-8 items-center justify-center text-[#1D1D1F] hover:bg-black/[0.05] disabled:opacity-35 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <span className="border-x border-black/[0.06] px-2 font-mono-tabular text-[10px] font-semibold text-[#6E6E73]">
                {activeClipIsOutro ? 'Outro' : `#${activeClipIndex + 1}/${clips.length}`}
              </span>
              <button
                type="button"
                data-testid="timeline-move-right-btn"
                disabled={activeClipIndex >= clips.length - 1 || activeClipIsOutro}
                onClick={() => onMoveClip(activeClip.id, 1)}
                title="Move clip right"
                aria-label="Move clip right"
                className="flex h-8 w-8 items-center justify-center text-[#1D1D1F] hover:bg-black/[0.05] disabled:opacity-35 cursor-pointer"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {!activeClipIsOutro && (
              <>
                <button
                  type="button"
                  data-testid="timeline-speed-btn"
                  onClick={() => setDrawer((d) => (d === 'speed' ? 'none' : 'speed'))}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    drawer === 'speed' || activeClip.speed !== 1
                      ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                  }`}
                >
                  <Gauge className="h-3.5 w-3.5" />
                  <span>{activeClip.speed}×</span>
                </button>

                <button
                  type="button"
                  data-testid="timeline-clip-filter-btn"
                  onClick={() => onOpenClipFilter(activeClip.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeClip.filterId && activeClip.filterId !== 'none'
                      ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                  }`}
                >
                  <Aperture className="h-3.5 w-3.5" />
                  <span>
                    {activeClip.filterId && activeClip.filterId !== 'none'
                      ? getVideoFilterById(activeClip.filterId).name
                      : 'Clip Filter'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="timeline-fx-btn"
                  onClick={() => setDrawer((d) => (d === 'fx' ? 'none' : 'fx'))}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    drawer === 'fx' || activeClip.effect !== 'none'
                      ? 'border-[#AF52DE]/45 bg-[#AF52DE]/12 text-[#8944AB]'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {activeClip.effect !== 'none'
                      ? TIMELINE_CLIP_EFFECTS.find((e) => e.id === activeClip.effect)?.badge || 'VFX'
                      : 'VFX (24)'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="timeline-transition-btn"
                  onClick={() => setDrawer((d) => (d === 'transition' ? 'none' : 'transition'))}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    drawer === 'transition' || activeClip.transition !== 'none'
                      ? 'border-[#FF9F0A]/50 bg-[#FF9F0A]/12 text-[#B25000]'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                  }`}
                >
                  <span>
                    {activeClip.transition !== 'none'
                      ? TIMELINE_CLIP_TRANSITIONS.find((t) => t.id === activeClip.transition)?.badge || 'Transition'
                      : 'Transitions (16)'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="timeline-mute-btn"
                  onClick={() => onUpdateClip(activeClip.id, { muted: !activeClip.muted })}
                  title={activeClip.muted ? 'Unmute selected clip' : 'Mute selected clip'}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                    activeClip.muted
                      ? 'border-red-500/35 bg-red-500/10 text-[#DC2626]'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                  }`}
                >
                  {activeClip.muted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  data-testid="timeline-duplicate-btn"
                  onClick={() => onDuplicateClip(activeClip.id)}
                  title="Duplicate selected clip"
                  aria-label="Duplicate selected clip"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  data-testid="timeline-delete-btn"
                  disabled={!canDeleteActiveClip}
                  onClick={() => onDeleteClip(activeClip.id)}
                  title="Delete selected clip"
                  aria-label="Delete selected clip"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#1D1D1F] transition-colors hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-35 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </>
        )}

        {canUndo && (
          <button
            type="button"
            data-testid="timeline-undo-btn"
            onClick={onUndo}
            title="Undo timeline edit"
            className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
        )}
      </div>

      {/* Inline Contextual Sub-Drawer (Speed / Per-Clip FX / Transition) */}
      {activeClip && drawer !== 'none' && (
        <div
          data-testid={`timeline-drawer-${drawer}`}
          className="mx-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 shadow-xs"
        >
          {drawer === 'speed' && (
            <>
              <span className="mr-1 text-[11px] font-semibold text-[#6E6E73]">
                Clip #{activeClipIndex + 1} Speed:
              </span>
              {TIMELINE_SPEED_PRESETS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  data-testid={`clip-speed-${spd}`}
                  onClick={() => onUpdateClip(activeClip.id, { speed: spd })}
                  className={`h-7 rounded-lg px-2.5 font-mono-tabular text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeClip.speed === spd
                      ? 'bg-[#0071E3] text-white'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </>
          )}

          {drawer === 'fx' && (
            <div className="w-full space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#1D1D1F]">
                  Pro VFX Special Effects (Clip #{activeClipIndex + 1}):
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      'All',
                      'Motion & Camera',
                      'Glitch & Cyber',
                      'Light & Flash',
                      'Cinema & Optics',
                    ] as VfxCategory[]
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setVfxCategory(cat)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                        vfxCategory === cat
                          ? 'bg-[#AF52DE] text-white'
                          : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {TIMELINE_CLIP_EFFECTS.filter(
                  (fx) => vfxCategory === 'All' || fx.id === 'none' || fx.category === vfxCategory
                ).map((fx) => (
                  <button
                    key={fx.id}
                    type="button"
                    data-testid={`clip-fx-${fx.id}`}
                    onClick={() =>
                      onUpdateClip(activeClip.id, { effect: fx.id as TimelineClipEffect })
                    }
                    className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      activeClip.effect === fx.id
                        ? 'bg-[#AF52DE] text-white shadow-xs'
                        : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                    }`}
                  >
                    {fx.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drawer === 'transition' && (
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#1D1D1F]">
                  Pro Video Transitions (Clip #{activeClipIndex + 1} · 16 Transitions):
                </span>
                <span className="text-[10px] text-[#6E6E73]">
                  Smooth · Kinetic Whip · Stylized Flash & Iris
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {TIMELINE_CLIP_TRANSITIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    data-testid={`clip-transition-${tr.id}`}
                    onClick={() =>
                      onUpdateClip(activeClip.id, { transition: tr.id as TimelineClipTransition })
                    }
                    className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      activeClip.transition === tr.id
                        ? 'bg-[#FF9F0A] text-white shadow-xs'
                        : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tracks & Ruler Stack (auto-sizes continuous red playhead line cleanly across all tracks) */}
      <div className="relative flex w-full flex-col gap-2 pr-2">
        {/* Continuous Red Playhead Needle spanning exact height from Time Ruler bottom to last Track bottom */}
        <div className="pointer-events-none absolute top-7 bottom-0 left-10 right-2 z-30">
          <div
            className="absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#FF3B30] shadow-[0_0_6px_rgba(255,59,48,0.45)]"
            style={{ left: `clamp(2px, ${playheadPct}%, calc(100% - 2px))` }}
          />
        </div>

        {/* TikTok / CapCut-Style Dedicated Time Ruler & Red Playhead Scrubbing Lane */}
        <div className="flex w-full items-end">
          <div
            aria-label="Current playhead time"
            className="flex h-7 w-10 shrink-0 items-center justify-center pr-1 font-mono-tabular text-[10px] font-bold text-[#FF3B30]"
          >
            {formatTimecode(currentTime, false)}
          </div>

          <div
            data-timeline-ruler="true"
            data-testid="timeline-ruler"
            onPointerDown={beginImmediateScrub}
            title="Tap or drag anywhere on the time ruler to scrub playhead"
            className="relative h-7 min-w-0 flex-1 select-none touch-none rounded-xl border border-black/[0.08] bg-black/[0.03] cursor-ew-resize"
          >
            {/* Ruler second ticks & time labels (clipped cleanly inside rounded ruler) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              {rulerTicks.map((tick) => (
                <div
                  key={`${tick.timeSec}-${tick.major ? 'M' : 'm'}`}
                  style={{ left: `${tick.pct}%` }}
                  className="pointer-events-none absolute bottom-0 flex flex-col items-start"
                >
                  {tick.major && tick.label && (
                    <span className="mb-0.5 pl-1 font-mono-tabular text-[9px] font-semibold leading-none text-[#6E6E73]">
                      {tick.label}
                    </span>
                  )}
                  <span
                    className={`block w-px ${
                      tick.major ? 'h-2 bg-black/25' : 'h-1.5 bg-black/15'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Red Playhead Cap Anchor (sits cleanly inside Time Ruler above clips so it NEVER collides with clip trim handles!) */}
            <div
              className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2 bg-[#FF3B30]"
              style={{ left: `clamp(2px, ${playheadPct}%, calc(100% - 2px))` }}
            >
              {/* Floating Live Timecode Pill while actively scrubbing (TikTok style) */}
              {isScrubbingPlayhead && (
                <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1D1D1F] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white shadow-md">
                  {formatTimecode(currentTime, true)}
                </div>
              )}

              {/* Large Ergonomic Touch Playhead Cap (44px invisible hit area, sleek red inverted shield visual) */}
              <button
                type="button"
                data-playhead-handle="true"
                data-testid="timeline-playhead-handle"
                aria-label="Drag playhead to scrub timeline"
                title="Drag to move playhead"
                onPointerDown={beginImmediateScrub}
                className={`pointer-events-auto absolute -top-1 left-1/2 flex h-9 w-11 -translate-x-1/2 touch-none items-start justify-center pt-0.5 cursor-ew-resize transition-transform ${
                  isScrubbingPlayhead ? 'scale-110' : 'hover:scale-105'
                }`}
              >
                <span
                  className={`flex h-5 w-3.5 flex-col items-center justify-center rounded-t-[5px] rounded-b-[9px] bg-[#FF3B30] ring-2 ring-white shadow-sm ${
                    isScrubbingPlayhead ? 'ring-[#FF3B30]/40 shadow-md' : ''
                  }`}
                >
                  <span className="h-2.5 w-[1.5px] rounded-full bg-white/90" />
                </span>
              </button>
            </div>
          </div>
        </div>

      {/* Track 1: Multi-Clip Non-Linear Video Track */}
      <div className="flex w-full items-center">
        <div
          title="Video track"
          aria-label="Video track"
          className="flex w-10 shrink-0 items-center justify-center text-[#0071E3]"
        >
          <Film className="h-4 w-4" />
        </div>

        <div
          ref={trackRef}
          data-testid="timeline-video-track"
          onPointerDown={handleVideoTrackPointerDown}
          className="relative flex h-14 min-w-0 flex-1 select-none touch-pan-y items-center gap-[2px] overflow-visible rounded-xl bg-black/[0.06] px-[2px]"
        >
          {spans.map((span) => {
            const { clip, index, duration } = span;
            const widthPct = (duration / totalDuration) * 100;
            const isSelected = activeClip?.id === clip.id;
            const clipIsOutro = isOutroClip(clip);
            const hasFilter = !clipIsOutro && Boolean(clip.filterId && clip.filterId !== 'none');
            const filterName = hasFilter ? getVideoFilterById(clip.filterId!).name : null;
            const hasFx = !clipIsOutro && clip.effect !== 'none';
            const isTrimmingThisClip = activeTrimBadge?.clipId === clip.id;

            if (clipIsOutro) {
              return (
                <div
                  key={clip.id}
                  data-clip-id={clip.id}
                  data-testid="timeline-outro-clip"
                  style={{ width: `${Math.max(10, widthPct)}%` }}
                  className={`relative flex h-12 min-w-[52px] shrink flex-col justify-between overflow-hidden rounded-lg px-2 py-1 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white ring-2 ring-[#0071E3] shadow-xs'
                      : 'bg-white/90 ring-1 ring-black/15 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 overflow-hidden">
                    <span className="inline-flex items-center gap-1 truncate text-[10px] font-bold text-[#0071E3]">
                      <Sparkles className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">End Scene</span>
                    </span>
                    <button
                      type="button"
                      data-trim-handle="true"
                      data-testid="timeline-delete-outro-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClip(clip.id);
                      }}
                      title="Delete End Scene"
                      aria-label="Delete End Scene"
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/[0.06] text-[#6E6E73] hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <span className="truncate font-mono-tabular text-[9px] font-medium text-[#6E6E73]">
                    ClipStudio · {formatTimecode(duration, false)}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={clip.id}
                data-clip-id={clip.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragReorderIdx !== null && dragReorderIdx !== index) {
                    setDragOverIdx(index);
                  }
                }}
                onDragLeave={() => setDragOverIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragReorderIdx !== null && dragReorderIdx !== index) {
                    onReorderClips(dragReorderIdx, index);
                  }
                  setDragReorderIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragReorderIdx(null);
                  setDragOverIdx(null);
                }}
                data-testid={`timeline-clip-${index}`}
                style={{ width: `${Math.max(4, widthPct)}%` }}
                className={`relative flex h-12 flex-col justify-between overflow-visible rounded-lg py-1 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#0071E3]/18 px-6 ring-2 ring-[#0071E3] shadow-xs'
                    : 'bg-[#0071E3]/10 px-2 ring-1 ring-black/15 hover:bg-[#0071E3]/15'
                } ${dragOverIdx === index ? 'ring-2 ring-[#FF9F0A]' : ''}`}
              >
                {/* Live Clip Trim Duration Tooltip (TikTok style) */}
                {isTrimmingThisClip && (
                  <div className="pointer-events-none absolute -top-7 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#0071E3] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white shadow-md">
                    {formatTimecode(duration, true)} ({formatTimecode(clip.sourceStart, false)}–{formatTimecode(clip.sourceEnd, false)})
                  </div>
                )}

                <div className="flex items-center justify-between gap-1 overflow-hidden">
                  <span className="truncate font-mono-tabular text-[10px] font-bold text-[#1D1D1F]">
                    #{index + 1} · {formatTimecode(duration, false)}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {clip.speed !== 1 && (
                      <span className="rounded bg-[#0071E3] px-1 font-mono-tabular text-[9px] font-bold text-white">
                        {clip.speed}×
                      </span>
                    )}
                    {clip.muted && (
                      <span className="rounded bg-red-500/85 px-1 text-[9px] font-bold text-white">
                        M
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 overflow-hidden">
                  {filterName && (
                    <span className="truncate rounded bg-black/70 px-1.5 py-[1px] text-[9px] font-semibold text-white">
                      {filterName}
                    </span>
                  )}
                  {hasFx && (
                    <span className="truncate rounded bg-[#AF52DE] px-1.5 py-[1px] text-[9px] font-semibold text-white">
                      {TIMELINE_CLIP_EFFECTS.find((e) => e.id === clip.effect)?.badge}
                    </span>
                  )}
                  {!filterName && !hasFx && (
                    <span className="truncate font-mono-tabular text-[9px] text-[#6E6E73]">
                      {formatTimecode(clip.sourceStart, false)}–{formatTimecode(clip.sourceEnd, false)}
                    </span>
                  )}
                </div>

                {/* TikTok/CapCut-Style Selected Clip Trim Brackets (Dedicated pointer-captured touch grips, zero playhead conflict) */}
                {isSelected && (
                  <>
                    <button
                      type="button"
                      data-trim-handle="true"
                      data-testid={`timeline-trim-start-${index}`}
                      aria-label={`Trim clip ${index + 1} start`}
                      onPointerDown={(e) =>
                        beginTrimSession(e, {
                          kind: 'clip',
                          id: clip.id,
                          edge: 'start',
                          startX: e.clientX,
                          origStart: clip.sourceStart,
                          origEnd: clip.sourceEnd,
                          lastClientX: e.clientX,
                        })
                      }
                      className={`absolute inset-y-0 left-0 z-20 flex w-5 touch-none items-center justify-center rounded-l-lg bg-[#0071E3] cursor-ew-resize transition-colors before:absolute before:-left-2.5 before:-right-2 before:inset-y-0 before:content-[''] ${
                        activeTrimBadge?.clipId === clip.id && activeTrimBadge.edge === 'start'
                          ? 'bg-[#005BB5] shadow-md'
                          : 'hover:bg-[#0077ED]'
                      }`}
                    >
                      <span className="flex gap-[2px]">
                        <span className="h-4 w-[2px] rounded-full bg-white/95" />
                        <span className="h-4 w-[2px] rounded-full bg-white/60" />
                      </span>
                    </button>
                    <button
                      type="button"
                      data-trim-handle="true"
                      data-testid={`timeline-trim-end-${index}`}
                      aria-label={`Trim clip ${index + 1} end`}
                      onPointerDown={(e) =>
                        beginTrimSession(e, {
                          kind: 'clip',
                          id: clip.id,
                          edge: 'end',
                          startX: e.clientX,
                          origStart: clip.sourceStart,
                          origEnd: clip.sourceEnd,
                          lastClientX: e.clientX,
                        })
                      }
                      className={`absolute inset-y-0 right-0 z-20 flex w-5 touch-none items-center justify-center rounded-r-lg bg-[#0071E3] cursor-ew-resize transition-colors before:absolute before:-left-2 before:-right-2.5 before:inset-y-0 before:content-[''] ${
                        activeTrimBadge?.clipId === clip.id && activeTrimBadge.edge === 'end'
                          ? 'bg-[#005BB5] shadow-md'
                          : 'hover:bg-[#0077ED]'
                      }`}
                    >
                      <span className="flex gap-[2px]">
                        <span className="h-4 w-[2px] rounded-full bg-white/60" />
                        <span className="h-4 w-[2px] rounded-full bg-white/95" />
                      </span>
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Track 1b: Additional Overlay Media Row (Videos & Images directly below main clip) */}
      <div className="flex w-full items-center" data-testid="timeline-overlay-media-track">
        <div
          title="Additional media track (videos & images)"
          aria-label="Additional media track"
          className="flex w-10 shrink-0 items-center justify-center text-[#0A84FF]"
        >
          <Layers className="h-4 w-4" />
        </div>

        {overlayMediaClips.length === 0 ? (
          <div className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-dashed border-black/[0.14] bg-black/[0.03] px-3">
            <span className="truncate text-xs text-[#6E6E73]">
              Extra video / image row
            </span>
            <button
              type="button"
              data-testid="timeline-quick-add-media-btn"
              onClick={() => onJumpToTab('media')}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#0A84FF] px-2.5 text-[11px] font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Add media</span>
            </button>
          </div>
        ) : (
          <div
            ref={overlayTrackRef}
            className="relative h-10 min-w-0 flex-1 touch-none select-none overflow-hidden rounded-xl bg-black/[0.05]"
          >
            {overlayMediaClips.map((item, idx) => {
              const leftPct = Math.max(0, (item.start / totalDuration) * 100);
              const widthPct = Math.max(4, ((item.end - item.start) / totalDuration) * 100);
              const isSelected = selectedOverlayMediaId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`timeline-overlay-media-bar-${idx}`}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button[data-overlay-action="true"]')) {
                      return;
                    }
                    onSelectOverlayMedia(item.id);
                    beginTrimSession(e, {
                      kind: 'overlay',
                      id: item.id,
                      edge: 'move',
                      startX: e.clientX,
                      origStart: item.start,
                      origEnd: item.end,
                      lastClientX: e.clientX,
                    });
                  }}
                  onDoubleClick={() => {
                    onSelectOverlayMedia(item.id);
                    onJumpToTab('media');
                  }}
                  style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                  className={`absolute inset-y-1 flex items-center gap-1 overflow-hidden rounded-lg px-3.5 text-[10px] font-semibold transition-colors cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-[#0A84FF] text-white ring-1 ring-white/60'
                      : 'bg-[#0A84FF]/22 text-[#1D1D1F] hover:bg-[#0A84FF]/35'
                  }`}
                >
                  <button
                    type="button"
                    data-overlay-action="true"
                    aria-label={`Trim overlay media ${idx + 1} start`}
                    onPointerDown={(e) => {
                      onSelectOverlayMedia(item.id);
                      beginTrimSession(e, {
                        kind: 'overlay',
                        id: item.id,
                        edge: 'start',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 left-0 flex w-3.5 touch-none items-center justify-center bg-black/25 cursor-ew-resize"
                  >
                    <span className="h-3 w-0.5 rounded-full bg-white/90" />
                  </button>

                  {item.kind === 'image' ? (
                    <ImageIcon className="h-3 w-3 shrink-0" />
                  ) : (
                    <Film className="h-3 w-3 shrink-0" />
                  )}
                  <span className="truncate">{item.title}</span>

                  {isSelected && (
                    <button
                      type="button"
                      data-overlay-action="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlayMedia(item.id);
                      }}
                      aria-label={`Remove ${item.title}`}
                      className="ml-auto mr-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/25 text-white hover:bg-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    data-overlay-action="true"
                    aria-label={`Trim overlay media ${idx + 1} end`}
                    onPointerDown={(e) => {
                      onSelectOverlayMedia(item.id);
                      beginTrimSession(e, {
                        kind: 'overlay',
                        id: item.id,
                        edge: 'end',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 right-0 flex w-3.5 touch-none items-center justify-center bg-black/25 cursor-ew-resize"
                  >
                    <span className="h-3 w-0.5 rounded-full bg-white/90" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Track 2: Text Overlays Track (Visual Timing & Trim Handles) */}
      <div className="flex w-full items-center" data-testid="timeline-text-track">
        <div
          title="Text overlays track"
          aria-label="Text overlays track"
          className="flex w-10 shrink-0 items-center justify-center text-[#AF52DE]"
        >
          <Type className="h-4 w-4" />
        </div>

        {textOverlays.length === 0 ? (
          <div className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-dashed border-black/[0.14] bg-black/[0.03] px-3">
            <span className="truncate text-xs text-[#6E6E73]">
              No text overlays yet
            </span>
            <button
              type="button"
              data-testid="timeline-quick-add-text-btn"
              onClick={onAddText}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#AF52DE] px-2.5 text-[11px] font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Add text</span>
            </button>
          </div>
        ) : (
          <div
            ref={textTrackRef}
            className="relative h-10 min-w-0 flex-1 touch-none select-none overflow-hidden rounded-xl bg-black/[0.05]"
          >
            {textOverlays.map((item, idx) => {
              const leftPct = Math.max(0, (item.start / totalDuration) * 100);
              const widthPct = Math.max(4, ((item.end - item.start) / totalDuration) * 100);
              const isSelected = selectedTextId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`timeline-text-bar-${idx}`}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button[data-text-trim="true"]')) return;
                    onSelectText(item.id);
                    beginTrimSession(e, {
                      kind: 'text',
                      id: item.id,
                      edge: 'move',
                      startX: e.clientX,
                      origStart: item.start,
                      origEnd: item.end,
                      lastClientX: e.clientX,
                    });
                  }}
                  onDoubleClick={() => {
                    onSelectText(item.id);
                    onJumpToTab('text');
                  }}
                  style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                  className={`absolute inset-y-1 flex items-center overflow-hidden rounded-lg px-3.5 text-[10px] font-semibold transition-colors cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-[#AF52DE] text-white ring-1 ring-white/60'
                      : 'bg-[#AF52DE]/25 text-[#1D1D1F] hover:bg-[#AF52DE]/40'
                  }`}
                >
                  <button
                    type="button"
                    data-text-trim="true"
                    aria-label={`Trim text ${idx + 1} start`}
                    onPointerDown={(e) => {
                      onSelectText(item.id);
                      beginTrimSession(e, {
                        kind: 'text',
                        id: item.id,
                        edge: 'start',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 left-0 flex w-3.5 touch-none items-center justify-center bg-black/25 cursor-ew-resize"
                  >
                    <span className="h-3 w-0.5 rounded-full bg-white/90" />
                  </button>

                  <span className="truncate">{item.text || `Text ${idx + 1}`}</span>

                  <button
                    type="button"
                    data-text-trim="true"
                    aria-label={`Trim text ${idx + 1} end`}
                    onPointerDown={(e) => {
                      onSelectText(item.id);
                      beginTrimSession(e, {
                        kind: 'text',
                        id: item.id,
                        edge: 'end',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 right-0 flex w-3.5 touch-none items-center justify-center bg-black/25 cursor-ew-resize"
                  >
                    <span className="h-3 w-0.5 rounded-full bg-white/90" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Track 3: Subtitles / Captions Track */}
      <div className="flex w-full items-center" data-testid="timeline-subtitles-track">
        <div
          title="Captions track"
          aria-label="Captions track"
          className="flex w-10 shrink-0 items-center justify-center text-[#248A3D]"
        >
          <Captions className="h-4 w-4" />
        </div>

        {segments.length === 0 ? (
          <div className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-dashed border-black/[0.14] bg-black/[0.03] px-3">
            <span className="truncate text-xs text-[#6E6E73]">
              Caption track empty
            </span>
            <button
              type="button"
              disabled={generatingCaptions}
              onClick={onQuickGenerateCaptions}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[#0071E3] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
            >
              <AudioWaveform className="h-3 w-3" />
              <span>{generatingCaptions ? 'Transcribing...' : 'Auto captions'}</span>
            </button>
          </div>
        ) : (
          <div className="relative h-10 min-w-0 flex-1 overflow-hidden rounded-xl bg-black/[0.05]">
            {segments.map((seg) => {
              const left = Math.max(0, (seg.start / Math.max(totalDuration, source.duration)) * 100);
              const width = ((seg.end - seg.start) / Math.max(totalDuration, source.duration)) * 100;
              const isActive = currentTime >= seg.start && currentTime <= seg.end;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => onSeekTo(seg.start)}
                  onDoubleClick={() => onJumpToTab('captions')}
                  title={seg.text}
                  style={{ left: `${left}%`, width: `${Math.max(3.5, width)}%` }}
                  className={`absolute inset-y-1 flex items-center overflow-hidden rounded-lg px-1.5 text-left text-[10px] font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#30D158] text-[#09090B] ring-1 ring-white/50'
                      : 'bg-[#30D158]/25 text-[#1D1D1F] hover:bg-[#30D158]/40'
                  }`}
                >
                  <span className="truncate">{seg.text}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Track 4: Audio, Music & SFX Track */}
      <div className="flex w-full items-center" data-testid="timeline-audio-track">
        <div
          title="Music & SFX track"
          aria-label="Music & SFX track"
          className="flex w-10 shrink-0 items-center justify-center text-[#FF9F0A]"
        >
          <Music className="h-4 w-4" />
        </div>

        {audioClips.length === 0 ? (
          <div className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-dashed border-black/[0.14] bg-black/[0.03] px-3">
            <span className="truncate text-xs text-[#6E6E73]">
              Music, melodies &amp; SFX track
            </span>
            <button
              type="button"
              data-testid="timeline-quick-add-audio-btn"
              onClick={() => (onOpenAudioLibrary ? onOpenAudioLibrary() : onJumpToTab('audio'))}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#FF9F0A] px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:brightness-105 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Add audio</span>
            </button>
          </div>
        ) : (
          <div
            ref={audioTrackRef}
            className="relative h-11 min-w-0 flex-1 touch-none select-none overflow-hidden rounded-xl bg-black/[0.05]"
          >
            {audioClips.map((item, idx) => {
              const leftPct = Math.max(0, (item.start / totalDuration) * 100);
              const widthPct = Math.max(4, ((item.end - item.start) / totalDuration) * 100);
              const isSelected = selectedAudioClipId === item.id;
              const overlapsOther = audioClips.some(
                (other, oIdx) =>
                  oIdx !== idx && item.start < other.end - 0.02 && item.end > other.start + 0.02
              );
              const lane =
                !overlapsOther
                  ? 'full'
                  : item.kind === 'sfx'
                  ? 'bottom'
                  : idx % 2 === 0
                  ? 'top'
                  : 'bottom';
              const laneClass =
                lane === 'full'
                  ? 'inset-y-1'
                  : lane === 'top'
                  ? 'top-1 h-[17px]'
                  : 'bottom-1 h-[17px]';
              return (
                <div
                  key={item.id}
                  data-testid={`timeline-audio-bar-${idx}`}
                  title={`${item.title} (${item.start.toFixed(1)}s – ${item.end.toFixed(1)}s)`}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button[data-audio-action="true"]')) return;
                    onSelectAudioClip?.(item.id);
                    beginTrimSession(e, {
                      kind: 'audio',
                      id: item.id,
                      edge: 'move',
                      startX: e.clientX,
                      origStart: item.start,
                      origEnd: item.end,
                      lastClientX: e.clientX,
                    });
                  }}
                  onDoubleClick={() => {
                    onSelectAudioClip?.(item.id);
                    onJumpToTab('audio');
                  }}
                  style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                  className={`absolute ${laneClass} flex items-center gap-1 overflow-hidden rounded-md px-3 text-[10px] font-semibold transition-colors cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'z-20 bg-[#FF9F0A] text-[#1D1D1F] ring-1 ring-black/25'
                      : 'z-10 bg-[#FF9F0A]/30 text-[#1D1D1F] hover:bg-[#FF9F0A]/45'
                  }`}
                >
                  <button
                    type="button"
                    data-audio-action="true"
                    aria-label={`Trim audio ${idx + 1} start`}
                    onPointerDown={(e) => {
                      onSelectAudioClip?.(item.id);
                      beginTrimSession(e, {
                        kind: 'audio',
                        id: item.id,
                        edge: 'start',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 left-0 flex w-3 touch-none items-center justify-center bg-black/20 cursor-ew-resize"
                  >
                    <span className="h-2.5 w-0.5 rounded-full bg-white/90" />
                  </button>

                  <Music className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{item.title}</span>
                  {item.loop && <Repeat className="h-2.5 w-2.5 shrink-0 opacity-75" />}
                  {item.muted && <VolumeX className="h-2.5 w-2.5 shrink-0 text-[#DC2626]" />}

                  {isSelected && onDeleteAudioClip && widthPct >= 11 && (
                    <button
                      type="button"
                      data-audio-action="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAudioClip(item.id);
                      }}
                      aria-label={`Remove ${item.title}`}
                      className="ml-auto mr-1.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded bg-black/20 text-[#1D1D1F] hover:bg-red-500 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    data-audio-action="true"
                    aria-label={`Trim audio ${idx + 1} end`}
                    onPointerDown={(e) => {
                      onSelectAudioClip?.(item.id);
                      beginTrimSession(e, {
                        kind: 'audio',
                        id: item.id,
                        edge: 'end',
                        startX: e.clientX,
                        origStart: item.start,
                        origEnd: item.end,
                        lastClientX: e.clientX,
                      });
                    }}
                    className="absolute inset-y-0 right-0 flex w-3 touch-none items-center justify-center bg-black/20 cursor-ew-resize"
                  >
                    <span className="h-2.5 w-0.5 rounded-full bg-white/90" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

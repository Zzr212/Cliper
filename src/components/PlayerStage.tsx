import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildCombinedVideoCssFilter,
  computeVideoClipPathCss,
  computeVideoTransformCss,
  getVideoFilterById,
} from '../data/videoFilters';
import type {
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  ExportPlatform,
  OverlayMediaClip,
  PlayerHeightMode,
  TextOverlayItem,
  TimeRange,
  VideoEditSettings,
  VideoFilterPreset,
  VideoFitMode,
  VideoSource,
  VideoTimelineClip,
  WatermarkSettings,
} from '../types/studio';
import { PLATFORM_SPECS } from '../utils/captionTiming';
import { nextPlayerHeightMode } from '../utils/localCaptions';
import {
  computeClipEffectStyle,
  getTotalTimelineDuration,
  mapTimelineTimeToClip,
  stepPlaybackFromVideoClock,
} from '../utils/timelineEngine';
import { formatTimecode } from '../utils/youtube';
import { CaptionOverlay } from './CaptionOverlay';
import { TextOverlayLayer } from './TextOverlayLayer';
import { WatermarkOverlay } from './WatermarkOverlay';

interface OverlayVideoItemProps {
  clip: OverlayMediaClip;
  currentTime: number;
  isPlaying: boolean;
  globalMuted: boolean;
}

const OverlayVideoElement: React.FC<OverlayVideoItemProps> = ({
  clip,
  currentTime,
  isPlaying,
  globalMuted,
}) => {
  const vidRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = vidRef.current;
    if (!v) return;
    v.muted = globalMuted || clip.muted;
    const desired = Math.max(0, clip.sourceOffset + (currentTime - clip.start));
    if (Math.abs(v.currentTime - desired) > (isPlaying ? 0.35 : 0.08)) {
      try {
        v.currentTime = desired;
      } catch {
        // Ignore seek before metadata loaded
      }
    }
    if (isPlaying) {
      if (v.paused && v.readyState >= 2) {
        void v.play().catch(() => {});
      }
    } else if (!v.paused) {
      v.pause();
    }
  }, [clip.muted, clip.sourceOffset, clip.start, currentTime, isPlaying, globalMuted]);

  return (
    <video
      ref={vidRef}
      src={clip.url}
      crossOrigin="anonymous"
      playsInline
      muted={globalMuted || clip.muted}
      preload="auto"
      className="h-full w-full object-cover pointer-events-none select-none"
    />
  );
};

interface PlayerStageProps {
  source: VideoSource;
  timeRange: TimeRange;
  timelineClips: VideoTimelineClip[];
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  segments: CaptionSegment[];
  activeStyle: CaptionStylePreset;
  position: CaptionPosition;
  overrides: CaptionOverrides;
  platform: ExportPlatform;
  fitMode: VideoFitMode;
  showSafeZones: boolean;
  seekRequest: { time: number; seq: number } | null;
  playFromStartSeq?: number;
  playerHeightMode: PlayerHeightMode;
  onChangePlayerHeightMode: (next: PlayerHeightMode) => void;
  videoEdit: VideoEditSettings;
  onChangeVideoEdit: (next: VideoEditSettings) => void;
  activeFilter: VideoFilterPreset;
  filterIntensity: number;
  textOverlays: TextOverlayItem[];
  selectedTextId: string | null;
  onSelectText: (id: string | null) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteText: (id: string) => void;
  syncingYtAudio?: boolean;
  onSyncYouTubeAudio?: () => void;
  overlayMediaClips?: OverlayMediaClip[];
  selectedOverlayMediaId?: string | null;
  onSelectOverlayMedia?: (id: string | null) => void;
  onUpdateOverlayMedia?: (id: string, patch: Partial<OverlayMediaClip>) => void;
  watermark?: WatermarkSettings;
  watermarkSelected?: boolean;
  onSelectWatermark?: (selected: boolean) => void;
  onChangeWatermark?: (patch: Partial<WatermarkSettings>) => void;
  onDeleteWatermark?: () => void;
  captionSelected?: boolean;
  onSelectCaption?: (selected: boolean) => void;
  onChangeCaptionPosition?: (next: CaptionPosition) => void;
  onChangeCaptionFontScale?: (nextScale: number) => void;
}

export const PlayerStage: React.FC<PlayerStageProps> = ({
  source,
  timeRange,
  timelineClips,
  currentTime,
  onTimeUpdate,
  segments,
  activeStyle,
  position,
  overrides,
  platform,
  fitMode,
  showSafeZones,
  seekRequest,
  playFromStartSeq = 0,
  playerHeightMode,
  onChangePlayerHeightMode,
  videoEdit,
  onChangeVideoEdit,
  activeFilter,
  filterIntensity,
  textOverlays,
  selectedTextId,
  onSelectText,
  onUpdateText,
  onDeleteText,
  syncingYtAudio = false,
  onSyncYouTubeAudio,
  overlayMediaClips = [],
  selectedOverlayMediaId = null,
  onSelectOverlayMedia,
  onUpdateOverlayMedia,
  watermark,
  watermarkSelected = false,
  onSelectWatermark,
  onChangeWatermark,
  onDeleteWatermark,
  captionSelected = false,
  onSelectCaption,
  onChangeCaptionPosition,
  onChangeCaptionFontScale,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const blurVideoRef = useRef<HTMLVideoElement>(null);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const frameElRef = useRef<HTMLDivElement>(null);
  const activePlayClipIndexRef = useRef<number>(0);
  const lastUiTimeEmitMsRef = useRef<number>(0);
  const lastBlurSyncMsRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 225,
    height: 400,
  });
  const [videoError, setVideoError] = useState<string | null>(null);
  const [pullDragPx, setPullDragPx] = useState(0);

  const pullGestureRef = useRef<{
    pointerId: number;
    startY: number;
    active: boolean;
  } | null>(null);

  const framePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const panStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  const videoEditRef = useRef(videoEdit);
  videoEditRef.current = videoEdit;

  const clipsRef = useRef(timelineClips);
  clipsRef.current = timelineClips;

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  const totalTimelineDuration = useMemo(
    () => Math.max(0.25, getTotalTimelineDuration(timelineClips)),
    [timelineClips]
  );

  const activeMapping = useMemo(
    () => mapTimelineTimeToClip(timelineClips, currentTime),
    [timelineClips, currentTime]
  );

  const activeClip = activeMapping?.clip ?? timelineClips[0];

  const platformSpec = PLATFORM_SPECS.find((p) => p.id === platform) ?? PLATFORM_SPECS[0];
  const targetRatio = platformSpec.ratioNum / platformSpec.ratioDen;

  // Compute exact pixel dimensions matching export aspect ratio inside the player viewport
  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el) return;

    const recalc = () => {
      const rect = el.getBoundingClientRect();
      const cs = window.getComputedStyle(el);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const availW = Math.max(100, rect.width - padX - 4);
      const availH = Math.max(100, rect.height - padY - 4);
      let w = availH * targetRatio;
      let h = availH;
      if (w > availW) {
        w = availW;
        h = availW / targetRatio;
      }
      setFrameSize({
        width: Math.max(100, Math.floor(w)),
        height: Math.max(100, Math.floor(h)),
      });
    };

    recalc();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(recalc);
    obs.observe(el);
    return () => obs.disconnect();
  }, [targetRatio, playerHeightMode]);

  const activeClipId = activeClip?.id ?? '';
  const activeClipSpeed = activeClip?.speed ?? 1;
  const activeClipVolume = activeClip?.volume ?? 100;
  const activeClipMuted = activeClip?.muted ?? false;

  // Keep <video> and optional synced YouTube audio speed/volume aligned WITHOUT thrashing unchanged properties
  useEffect(() => {
    const v = videoRef.current;
    if (!activeClipId) return;
    const combinedSpeed = Math.max(0.25, Math.min(4, activeClipSpeed * (videoEdit.speed || 1)));
    const combinedVol = Math.max(
      0,
      Math.min(1, (activeClipVolume / 100) * ((videoEdit.volume ?? 100) / 100))
    );
    const shouldMute = isMuted || activeClipMuted;
    if (v) {
      if (Math.abs(v.playbackRate - combinedSpeed) > 0.01) {
        v.playbackRate = combinedSpeed;
      }
      if (Math.abs(v.volume - combinedVol) > 0.01) {
        v.volume = combinedVol;
      }
      if (v.muted !== shouldMute) {
        v.muted = shouldMute;
      }
    }
    if (blurVideoRef.current && Math.abs(blurVideoRef.current.playbackRate - combinedSpeed) > 0.01) {
      blurVideoRef.current.playbackRate = combinedSpeed;
    }
  }, [
    activeClipId,
    activeClipSpeed,
    activeClipVolume,
    activeClipMuted,
    videoEdit.speed,
    videoEdit.volume,
    isMuted,
    source.id,
  ]);

  // External seek requests (timeline / transcript / text clicks)
  useEffect(() => {
    if (!seekRequest) return;
    const clampedTimeline = Math.max(0, Math.min(totalTimelineDuration, seekRequest.time));
    onTimeUpdate(clampedTimeline);
    currentTimeRef.current = clampedTimeline;
    const mapped = mapTimelineTimeToClip(clipsRef.current, clampedTimeline);
    if (mapped) {
      activePlayClipIndexRef.current = mapped.clipIndex;
    }
    if (mapped && videoRef.current) {
      videoRef.current.currentTime = mapped.sourceTime;
      if (blurVideoRef.current) {
        blurVideoRef.current.currentTime = mapped.sourceTime;
      }
    }
  }, [seekRequest, totalTimelineDuration, onTimeUpdate]);

  // External play-from-start trigger (e.g. Live listen)
  useEffect(() => {
    if (!playFromStartSeq) return;
    const mapped = mapTimelineTimeToClip(clipsRef.current, 0);
    onTimeUpdate(0);
    currentTimeRef.current = 0;
    activePlayClipIndexRef.current = 0;
    if (videoRef.current && mapped) {
      const combinedSpeed = Math.max(
        0.25,
        Math.min(4, (mapped.clip.speed || 1) * (videoEditRef.current.speed || 1))
      );
      const combinedVol = Math.max(
        0,
        Math.min(1, ((mapped.clip.volume ?? 100) / 100) * ((videoEditRef.current.volume ?? 100) / 100))
      );
      videoRef.current.playbackRate = combinedSpeed;
      videoRef.current.volume = combinedVol;
      videoRef.current.muted = isMuted || mapped.clip.muted;
      videoRef.current.currentTime = mapped.sourceTime;
      void videoRef.current.play().catch(() => {});
      if (blurVideoRef.current) {
        blurVideoRef.current.playbackRate = combinedSpeed;
        blurVideoRef.current.currentTime = mapped.sourceTime;
        void blurVideoRef.current.play().catch(() => {});
      }
    }
    setIsPlaying(true);
  }, [playFromStartSeq, onTimeUpdate, isMuted]);

  useEffect(() => {
    setVideoError(null);
    setIsPlaying(false);
    activePlayClipIndexRef.current = 0;
  }, [source.id]);

  // Pause preview cleanly if user switches to another browser tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && isPlaying) {
        setIsPlaying(false);
        videoRef.current?.pause();
        blurVideoRef.current?.pause();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isPlaying]);

  // Master hardware-clock playback loop:
  // Uses <video>.currentTime as the authoritative audio/video clock (ZERO mid-clip seeks!)
  // so mobile & desktop playback stays 100% smooth with uninterrupted hardware audio.
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    lastUiTimeEmitMsRef.current = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const clips = clipsRef.current;
      const vid = videoRef.current;

      if (!source.embedOnly && vid && clips.length > 0) {
        // Never fight the video decoder while a boundary seek is in flight
        if (!vid.seeking) {
          const step = stepPlaybackFromVideoClock(
            clips,
            activePlayClipIndexRef.current,
            vid.currentTime,
            vid.ended
          );

          activePlayClipIndexRef.current = step.activeClipIndex;
          currentTimeRef.current = step.timelineTime;

          const activeSeg = clips[step.activeClipIndex] ?? clips[0];
          const targetSpeed = Math.max(
            0.25,
            Math.min(4, (activeSeg.speed || 1) * (videoEditRef.current.speed || 1))
          );
          if (Math.abs(vid.playbackRate - targetSpeed) > 0.02) {
            vid.playbackRate = targetSpeed;
          }
          const combinedVol = Math.max(
            0,
            Math.min(1, ((activeSeg.volume ?? 100) / 100) * ((videoEditRef.current.volume ?? 100) / 100))
          );
          if (Math.abs(vid.volume - combinedVol) > 0.02) {
            vid.volume = combinedVol;
          }
          const shouldMute = isMuted || activeSeg.muted;
          if (vid.muted !== shouldMute) {
            vid.muted = shouldMute;
          }

          // ONLY seek <video> when crossing a non-contiguous clip seam or looping back to start
          if (step.seekVideoTo !== null) {
            vid.currentTime = step.seekVideoTo;
            if (vid.paused || vid.ended) {
              void vid.play().catch(() => {});
            }
            if (blurVideoRef.current) {
              blurVideoRef.current.playbackRate = targetSpeed;
              blurVideoRef.current.currentTime = step.seekVideoTo;
              if (blurVideoRef.current.paused || blurVideoRef.current.ended) {
                void blurVideoRef.current.play().catch(() => {});
              }
            }
          } else {
            // Keep optional background blur video loosely aligned without spamming seeks
            const bv = blurVideoRef.current;
            if (bv) {
              if (Math.abs(bv.playbackRate - targetSpeed) > 0.02) {
                bv.playbackRate = targetSpeed;
              }
              if (now - lastBlurSyncMsRef.current > 1500 && Math.abs(bv.currentTime - vid.currentTime) > 0.8) {
                lastBlurSyncMsRef.current = now;
                bv.currentTime = vid.currentTime;
              }
              if (bv.paused && bv.readyState >= 2 && !vid.paused) {
                void bv.play().catch(() => {});
              }
            }
          }

          // Throttle React UI state updates to ~20Hz (50ms) to keep mobile playback silky-smooth
          if (step.crossedClipBoundary || now - lastUiTimeEmitMsRef.current >= 50) {
            lastUiTimeEmitMsRef.current = now;
            onTimeUpdate(step.timelineTime);
          }
        }
      } else {
        // Fallback wall-clock advance ONLY for embedOnly mode (where no <video> element exists)
        const total = Math.max(0.25, getTotalTimelineDuration(clips));
        let nextTime = currentTimeRef.current + dt;
        if (nextTime >= total) nextTime = 0;
        currentTimeRef.current = nextTime;
        if (now - lastUiTimeEmitMsRef.current >= 50) {
          lastUiTimeEmitMsRef.current = now;
          onTimeUpdate(Math.round(nextTime * 100) / 100);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      if (blurVideoRef.current && !blurVideoRef.current.paused) {
        blurVideoRef.current.pause();
      }
    };
  }, [isPlaying, isMuted, source.embedOnly, onTimeUpdate]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      videoRef.current?.pause();
      blurVideoRef.current?.pause();
      return;
    }

    const mapped = mapTimelineTimeToClip(clipsRef.current, currentTimeRef.current);
    if (mapped) {
      activePlayClipIndexRef.current = mapped.clipIndex;
    }
    if (videoRef.current && mapped && !source.embedOnly) {
      const vid = videoRef.current;
      const combinedSpeed = Math.max(
        0.25,
        Math.min(4, (mapped.clip.speed || 1) * (videoEditRef.current.speed || 1))
      );
      const combinedVol = Math.max(
        0,
        Math.min(1, ((mapped.clip.volume ?? 100) / 100) * ((videoEditRef.current.volume ?? 100) / 100))
      );
      const shouldMute = isMuted || mapped.clip.muted;
      vid.playbackRate = combinedSpeed;
      vid.volume = combinedVol;
      vid.muted = shouldMute;

      const outOfBounds =
        vid.currentTime < mapped.clip.sourceStart - 0.1 ||
        vid.currentTime >= mapped.clip.sourceEnd - 0.08;
      if (outOfBounds || Math.abs(vid.currentTime - mapped.sourceTime) > 0.35) {
        vid.currentTime = mapped.sourceTime;
      }
      void vid.play().catch(() => {});

      if (blurVideoRef.current) {
        blurVideoRef.current.playbackRate = combinedSpeed;
        blurVideoRef.current.currentTime = vid.currentTime;
        void blurVideoRef.current.play().catch(() => {});
      }
    }
    setIsPlaying(true);
  };

  const seekToStart = () => {
    onTimeUpdate(0);
    currentTimeRef.current = 0;
    activePlayClipIndexRef.current = 0;
    const mapped = mapTimelineTimeToClip(clipsRef.current, 0);
    if (videoRef.current && mapped) {
      videoRef.current.currentTime = mapped.sourceTime;
      if (blurVideoRef.current) {
        blurVideoRef.current.currentTime = mapped.sourceTime;
      }
    }
  };

  // Side-margin drag handlers (outside video frame) for 50% -> 70% -> 100% & single pull up -> 50%
  const handleSidePullPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (frameElRef.current && frameElRef.current.contains(e.target as Node)) return;
    if ((e.target as HTMLElement).closest('button')) return;
    pullGestureRef.current = { pointerId: e.pointerId, startY: e.clientY, active: true };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handleSidePullPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = pullGestureRef.current;
    if (!g || !g.active || g.pointerId !== e.pointerId) return;
    const dy = e.clientY - g.startY;
    setPullDragPx(Math.max(-36, Math.min(48, dy * 0.35)));
  };

  const finishSidePull = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = pullGestureRef.current;
    if (!g || !g.active || g.pointerId !== e.pointerId) return;
    const dy = e.clientY - g.startY;
    pullGestureRef.current = null;
    setPullDragPx(0);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const next = nextPlayerHeightMode(playerHeightMode, dy, 40);
    if (next !== playerHeightMode) {
      onChangePlayerHeightMode(next);
    }
  };

  // Video Frame Touch Pinch-to-Zoom + Pan + Tap-to-Play (non-destructive zoom without cropping)
  const clampPan = (val: number, zoom: number) => {
    const maxPan = Math.max(0, Math.min(45, ((zoom - 1) / zoom) * 55));
    return Math.max(-maxPan, Math.min(maxPan, val));
  };

  const handleFramePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (source.embedOnly) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button')) return;
    if (targetEl.closest('[data-testid^="text-overlay-item-"]')) return;
    if (targetEl.closest('[data-testid="live-caption-overlay"]')) return;
    if (targetEl.closest('[data-testid="frame-watermark"]')) return;
    if (targetEl.closest('[data-testid^="overlay-media-frame-"]')) return;

    e.stopPropagation();
    onSelectText(null);
    onSelectCaption?.(false);
    onSelectWatermark?.(false);
    onSelectOverlayMedia?.(null);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    framePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (framePointersRef.current.size === 2) {
      const pts = Array.from(framePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist: Math.max(10, dist), zoom: videoEditRef.current.zoom };
      panStartRef.current = null;
    } else if (framePointersRef.current.size === 1) {
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: videoEditRef.current.panX,
        panY: videoEditRef.current.panY,
        moved: false,
      };
    }
  };

  const handleFramePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!framePointersRef.current.has(e.pointerId)) return;
    framePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (framePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(framePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scaleFactor = dist / pinchStartRef.current.dist;
      const nextZoom = Math.max(
        1,
        Math.min(3, Math.round(pinchStartRef.current.zoom * scaleFactor * 100) / 100)
      );
      onChangeVideoEdit({
        ...videoEditRef.current,
        zoom: nextZoom,
        panX: nextZoom <= 1.01 ? 0 : clampPan(videoEditRef.current.panX, nextZoom),
        panY: nextZoom <= 1.01 ? 0 : clampPan(videoEditRef.current.panY, nextZoom),
      });
      return;
    }

    if (framePointersRef.current.size === 1 && panStartRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      if (Math.hypot(dx, dy) > 6) {
        panStartRef.current.moved = true;
      }
      if (videoEditRef.current.zoom > 1.02 && panStartRef.current.moved) {
        const w = Math.max(120, frameSize.width);
        const h = Math.max(120, frameSize.height);
        const nextPanX = clampPan(
          panStartRef.current.panX + (dx / w) * 100,
          videoEditRef.current.zoom
        );
        const nextPanY = clampPan(
          panStartRef.current.panY + (dy / h) * 100,
          videoEditRef.current.zoom
        );
        onChangeVideoEdit({
          ...videoEditRef.current,
          panX: Math.round(nextPanX * 10) / 10,
          panY: Math.round(nextPanY * 10) / 10,
        });
      }
    }
  };

  const handleFramePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasSingleTap =
      framePointersRef.current.size === 1 && panStartRef.current && !panStartRef.current.moved;
    framePointersRef.current.delete(e.pointerId);
    if (framePointersRef.current.size < 2) pinchStartRef.current = null;
    if (framePointersRef.current.size === 0) panStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (wasSingleTap) {
      const now = Date.now();
      if (now - lastTapRef.current < 280 && videoEditRef.current.zoom > 1.02) {
        lastTapRef.current = 0;
        onChangeVideoEdit({ ...videoEditRef.current, zoom: 1, panX: 0, panY: 0 });
      } else {
        lastTapRef.current = now;
        togglePlay();
      }
    }
  };

  const handleFrameWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (source.embedOnly) return;
    const delta = -e.deltaY * 0.0022;
    const nextZoom = Math.max(
      1,
      Math.min(3, Math.round((videoEditRef.current.zoom + delta) * 100) / 100)
    );
    if (nextZoom !== videoEditRef.current.zoom) {
      onChangeVideoEdit({
        ...videoEditRef.current,
        zoom: nextZoom,
        panX: nextZoom <= 1.01 ? 0 : clampPan(videoEditRef.current.panX, nextZoom),
        panY: nextZoom <= 1.01 ? 0 : clampPan(videoEditRef.current.panY, nextZoom),
      });
    }
  };

  // Resolve effective per-clip filter & per-clip FX!
  const effectiveFilter =
    activeClip && activeClip.filterId !== null
      ? getVideoFilterById(activeClip.filterId)
      : activeFilter;
  const effectiveFilterIntensity =
    activeClip && activeClip.filterId !== null
      ? activeClip.filterIntensity
      : filterIntensity;

  const clipFxStyle = computeClipEffectStyle(
    activeClip?.effect ?? 'none',
    activeMapping?.clipLocalTime ?? 0,
    activeMapping?.clipDuration ?? 1
  );

  const baseCssFilter = buildCombinedVideoCssFilter(
    videoEdit,
    effectiveFilter,
    effectiveFilterIntensity
  );

  const fxFilterParts: string[] = [];
  if (baseCssFilter !== 'none') fxFilterParts.push(baseCssFilter);
  if (clipFxStyle.blurPx > 0.1) fxFilterParts.push(`blur(${clipFxStyle.blurPx}px)`);
  if (Math.abs(clipFxStyle.brightnessMult - 1) > 0.01) {
    fxFilterParts.push(`brightness(${clipFxStyle.brightnessMult.toFixed(2)})`);
  }
  if (Math.abs(clipFxStyle.saturateMult - 1) > 0.01) {
    fxFilterParts.push(`saturate(${clipFxStyle.saturateMult.toFixed(2)})`);
  }
  if (Math.abs(clipFxStyle.hueShiftDeg) > 0.5) {
    fxFilterParts.push(`hue-rotate(${Math.round(clipFxStyle.hueShiftDeg)}deg)`);
  }
  const combinedCssFilter = fxFilterParts.length > 0 ? fxFilterParts.join(' ') : 'none';

  const baseTransformCss = computeVideoTransformCss(videoEdit);
  const fxScale = clipFxStyle.scale * (activeMapping?.transitionScale ?? 1);
  const fxTx = (clipFxStyle.translateX / 1080) * frameSize.width;
  const fxTy = (clipFxStyle.translateY / 1080) * frameSize.height;
  const fxTransformParts: string[] = [];
  if (baseTransformCss !== 'none') fxTransformParts.push(baseTransformCss);
  if (Math.abs(fxTx) > 0.1 || Math.abs(fxTy) > 0.1) {
    fxTransformParts.push(`translate(${fxTx.toFixed(1)}px, ${fxTy.toFixed(1)}px)`);
  }
  if (Math.abs(fxScale - 1) > 0.004) {
    fxTransformParts.push(`scale(${fxScale.toFixed(3)})`);
  }
  const videoTransformCss = fxTransformParts.length > 0 ? fxTransformParts.join(' ') : 'none';

  const videoClipPathCss = computeVideoClipPathCss(videoEdit);
  const filterStrength =
    effectiveFilter.id === 'none'
      ? 0
      : Math.max(0, Math.min(1, effectiveFilterIntensity / 100));
  const totalVignette = Math.min(
    100,
    videoEdit.vignette +
      Math.round((effectiveFilter.vignette ?? 0) * filterStrength) +
      clipFxStyle.vignetteBoost
  );

  const embedStart = Math.max(0, Math.floor(source.clipStartOffset ?? timeRange.start));
  const embedEnd =
    source.clipEndOffset && source.clipEndOffset > embedStart
      ? Math.ceil(source.clipEndOffset)
      : undefined;

  return (
    <section
      aria-label="Video player"
      data-testid="player-stage-root"
      data-player-height={playerHeightMode}
      className="flex h-full w-full flex-col overflow-hidden bg-[#0E0E11] text-white"
    >
      {/* Upper Video Canvas with Side-Margin Pull-Down / Pull-Up Gesture */}
      <div
        ref={stageViewportRef}
        data-testid="player-stage-viewport"
        onPointerDown={handleSidePullPointerDown}
        onPointerMove={handleSidePullPointerMove}
        onPointerUp={finishSidePull}
        onPointerCancel={finishSidePull}
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 pt-12 pb-1 sm:pt-13 cursor-ns-resize"
      >
        {/* Subtle side-margin drag affordance indicators */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-2 top-1/2 hidden -translate-y-1/2 flex-col items-center gap-1 opacity-40 sm:flex"
        >
          <span className="h-9 w-1 rounded-full bg-white/45" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 flex-col items-center gap-1 opacity-40 sm:flex"
        >
          <span className="h-9 w-1 rounded-full bg-white/45" />
        </div>

        <div
          ref={frameElRef}
          data-testid="video-preview-stage"
          data-zoom={videoEdit.zoom.toFixed(2)}
          data-filter={effectiveFilter.id}
          data-clip-effect={activeClip?.effect ?? 'none'}
          onPointerDown={handleFramePointerDown}
          onPointerMove={handleFramePointerMove}
          onPointerUp={handleFramePointerUp}
          onPointerCancel={handleFramePointerUp}
          onWheel={handleFrameWheel}
          style={{
            width: `${frameSize.width}px`,
            height: `${frameSize.height}px`,
            transform: pullDragPx ? `translateY(${pullDragPx}px)` : undefined,
          }}
          className="relative overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-white/15 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] touch-none cursor-pointer"
        >
          {source.embedOnly && source.youtubeId ? (
            <iframe
              title={source.title}
              src={`https://www.youtube-nocookie.com/embed/${source.youtubeId}?start=${embedStart}${
                embedEnd ? `&end=${embedEnd}` : ''
              }&rel=0&modestbranding=1`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : (
            <div
              className="relative h-full w-full overflow-hidden"
              style={{
                clipPath: videoClipPathCss,
                opacity: activeMapping?.transitionOpacity ?? 1,
              }}
            >
              {fitMode === 'contain-blur' && source.streamUrl && (
                <video
                  key={`blur-${source.id}-${source.streamUrl}`}
                  ref={blurVideoRef}
                  src={source.streamUrl}
                  poster={source.thumbnailUrl}
                  crossOrigin="anonymous"
                  preload="auto"
                  muted
                  playsInline
                  aria-hidden="true"
                  style={{
                    filter: `blur(20px)${combinedCssFilter !== 'none' ? ` ${combinedCssFilter}` : ''}`,
                  }}
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-50"
                />
              )}
              <video
                key={`${source.id}-${source.streamUrl ?? ''}`}
                ref={videoRef}
                src={source.streamUrl}
                poster={source.thumbnailUrl}
                crossOrigin="anonymous"
                muted={isMuted || activeClip?.muted}
                playsInline
                preload="auto"
                style={{
                  transform: videoTransformCss === 'none' ? undefined : videoTransformCss,
                  filter: combinedCssFilter === 'none' ? undefined : combinedCssFilter,
                }}
                onLoadedData={(e) => {
                  const vid = e.currentTarget;
                  if (vid.paused && vid.currentTime === 0) {
                    const initialSrc = activeMapping?.sourceTime ?? 0.05;
                    const initialPaint = Math.min(
                      Math.max(0.05, initialSrc),
                      Math.max(0.05, (vid.duration || source.duration) - 0.1)
                    );
                    if (Number.isFinite(initialPaint) && initialPaint > 0) {
                      vid.currentTime = initialPaint;
                    }
                  }
                }}
                onError={() =>
                  setVideoError(
                    'This video could not be decoded in your browser. Please try uploading the file again.'
                  )
                }
                className={`relative z-10 h-full w-full transition-transform duration-75 ${
                  fitMode === 'contain-blur' ? 'object-contain' : 'object-cover'
                }`}
              />

              {/* Active Video Filter Color Tint Overlay */}
              {effectiveFilter.overlayColor && effectiveFilter.overlayOpacity && filterStrength > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[12]"
                  style={{
                    backgroundColor: effectiveFilter.overlayColor,
                    opacity: effectiveFilter.overlayOpacity * filterStrength,
                    mixBlendMode: effectiveFilter.overlayBlend ?? 'soft-light',
                  }}
                />
              )}

              {/* Per-Clip Flash Effect Overlay */}
              {clipFxStyle.flashAlpha > 0.01 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[13] bg-white"
                  style={{ opacity: clipFxStyle.flashAlpha }}
                />
              )}

              {/* Live Vignette Overlay */}
              {totalVignette > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[14]"
                  style={{
                    background: `radial-gradient(circle, transparent 42%, rgba(0,0,0,${Math.min(0.85, (totalVignette / 100) * 0.85)}) 100%)`,
                  }}
                />
              )}

              {videoError && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-4 text-center text-xs font-medium text-white">
                  {videoError}
                </div>
              )}
            </div>
          )}

          {/* Non-destructive Zoom Reset Badge */}
          {videoEdit.zoom > 1.02 && (
            <button
              type="button"
              data-testid="video-zoom-reset-badge"
              onClick={(e) => {
                e.stopPropagation();
                onChangeVideoEdit({ ...videoEdit, zoom: 1, panX: 0, panY: 0 });
              }}
              className="absolute right-2 top-2 z-30 inline-flex h-6 items-center gap-1 rounded-full bg-black/65 px-2 font-mono-tabular text-[10px] font-semibold text-white backdrop-blur-md hover:bg-black/85 cursor-pointer"
            >
              <span>{videoEdit.zoom.toFixed(2)}×</span>
              <span className="text-white/60">Reset</span>
            </button>
          )}

          {/* Overlay Media Layer (Additional Videos / Images below main clip) */}
          {overlayMediaClips
            .filter((clip) => currentTime >= clip.start - 0.02 && currentTime <= clip.end + 0.02)
            .map((clip) => {
              const isSelected = clip.id === selectedOverlayMediaId;
              const isCover = clip.fitMode === 'cover';
              return (
                <div
                  key={clip.id}
                  data-testid={`overlay-media-frame-${clip.id}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlayMedia?.(clip.id);
                    onSelectText(null);
                    onSelectCaption?.(false);
                    onSelectWatermark?.(false);
                    if (isCover || !onUpdateOverlayMedia) return;
                    const parent = frameElRef.current;
                    if (!parent) return;
                    const rect = parent.getBoundingClientRect();
                    const startClientX = e.clientX;
                    const startClientY = e.clientY;
                    const origX = clip.x;
                    const origY = clip.y;

                    const onMove = (ev: PointerEvent) => {
                      const nextX = Math.max(
                        10,
                        Math.min(90, origX + ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100)
                      );
                      const nextY = Math.max(
                        10,
                        Math.min(90, origY + ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100)
                      );
                      onUpdateOverlayMedia(clip.id, {
                        x: Math.round(nextX * 10) / 10,
                        y: Math.round(nextY * 10) / 10,
                      });
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                      window.removeEventListener('pointercancel', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                    window.addEventListener('pointercancel', onUp);
                  }}
                  style={
                    isCover
                      ? {
                          inset: 0,
                          opacity: clip.opacity,
                        }
                      : {
                          left: `${clip.x}%`,
                          top: `${clip.y}%`,
                          width: `${Math.max(18, Math.min(100, clip.widthPct))}%`,
                          aspectRatio: '16 / 10',
                          transform: 'translate(-50%, -50%)',
                          opacity: clip.opacity,
                          borderRadius: `${clip.borderRadius}px`,
                        }
                  }
                  className={`absolute z-[18] overflow-hidden select-none touch-none ${
                    isCover ? '' : 'shadow-xl cursor-grab active:cursor-grabbing'
                  } ${isSelected && !isCover ? 'ring-2 ring-[#0A84FF]' : ''}`}
                >
                  {clip.kind === 'image' ? (
                    <img
                      src={clip.url}
                      alt={clip.title}
                      draggable={false}
                      className="h-full w-full object-cover pointer-events-none select-none"
                    />
                  ) : (
                    <OverlayVideoElement
                      clip={clip}
                      currentTime={currentTime}
                      isPlaying={isPlaying}
                      globalMuted={isMuted}
                    />
                  )}
                </div>
              );
            })}

          {/* Interactive Draggable/Pinchable/Resizable Text Overlays */}
          <TextOverlayLayer
            items={textOverlays}
            currentTime={currentTime}
            selectedId={selectedTextId}
            onSelect={(id) => {
              onSelectText(id);
              if (id) {
                onSelectCaption?.(false);
                onSelectWatermark?.(false);
                onSelectOverlayMedia?.(null);
              }
            }}
            onUpdateItem={onUpdateText}
            onDeleteItem={onDeleteText}
            previewWidthPx={frameSize.width}
            previewHeightPx={frameSize.height}
          />

          <CaptionOverlay
            segments={segments}
            currentTime={currentTime}
            stylePreset={activeStyle}
            position={position}
            overrides={overrides}
            previewWidthPx={frameSize.width}
            previewHeightPx={frameSize.height}
            interactive={Boolean(onChangeCaptionPosition)}
            selected={captionSelected}
            onSelect={() => {
              onSelectCaption?.(true);
              onSelectText(null);
              onSelectWatermark?.(false);
              onSelectOverlayMedia?.(null);
            }}
            onChangePosition={onChangeCaptionPosition}
            onChangeFontScale={onChangeCaptionFontScale}
          />

          {/* Automatic Interactive ClipStudio Watermark (movable, resizable, deletable) */}
          {watermark && onChangeWatermark && onDeleteWatermark && (
            <WatermarkOverlay
              watermark={watermark}
              stageWidth={frameSize.width}
              selected={watermarkSelected}
              onSelect={() => {
                onSelectWatermark?.(true);
                onSelectText(null);
                onSelectCaption?.(false);
                onSelectOverlayMedia?.(null);
              }}
              onChange={onChangeWatermark}
              onDelete={onDeleteWatermark}
            />
          )}

          {showSafeZones && (
            <div className="pointer-events-none absolute inset-0 z-30 border-2 border-dashed border-amber-400/70">
              <div className="absolute inset-x-0 top-0 h-[12%] border-b border-dashed border-amber-400/50 bg-amber-400/10" />
              <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-amber-400/50 bg-amber-400/10" />
              <div className="absolute bottom-[24%] right-2 h-[32%] w-10 rounded-lg border border-dashed border-amber-400/50 bg-amber-400/10" />
            </div>
          )}
        </div>
      </div>

      {/* Slim Transport Strip */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          pullGestureRef.current = { pointerId: e.pointerId, startY: e.clientY, active: true };
        }}
        onPointerUp={finishSidePull}
        className="flex h-10 shrink-0 items-center justify-between gap-2 px-3 sm:px-5"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF] text-white transition-transform active:scale-95 cursor-pointer"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={seekToStart}
            aria-label="Jump to timeline start"
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {!source.embedOnly && (
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              {isMuted || source.hasAudio === false ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {source.hasAudio === false && (
            <div className="flex items-center gap-1.5">
              <span
                data-testid="no-audio-badge"
                className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-300"
              >
                No audio
              </span>
              {source.youtubeId && onSyncYouTubeAudio && (
                <button
                  type="button"
                  disabled={syncingYtAudio}
                  onClick={onSyncYouTubeAudio}
                  data-testid="sync-yt-audio-btn"
                  className="rounded-full bg-[#0A84FF] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#1E8FFF] disabled:opacity-50 cursor-pointer"
                >
                  {syncingYtAudio ? 'Syncing...' : 'Sync audio'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="font-mono-tabular text-[11px] font-medium text-white/90">
          <span>{formatTimecode(currentTime)}</span>
          <span className="mx-1 text-white/45">/</span>
          <span className="text-white/60">{formatTimecode(totalTimelineDuration)}</span>
        </div>

        {/* Accessible Height Step Toggle + Current Aspect Ratio */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="player-height-toggle-btn"
            aria-label={
              playerHeightMode === 'default'
                ? 'Expand player to 70%'
                : playerHeightMode === 'expanded70'
                ? 'Expand player to 100%'
                : 'Return player to default size'
            }
            title={
              playerHeightMode === 'full100'
                ? 'Swipe up or tap to return to default'
                : 'Drag down beside frame or tap to expand'
            }
            onClick={() =>
              onChangePlayerHeightMode(
                playerHeightMode === 'default'
                  ? 'expanded70'
                  : playerHeightMode === 'expanded70'
                  ? 'full100'
                  : 'default'
              )
            }
            className="inline-flex h-6 items-center gap-1 rounded-full bg-white/10 px-2 font-mono-tabular text-[10px] font-semibold text-white/80 hover:bg-white/18 cursor-pointer"
          >
            {playerHeightMode === 'full100' ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
            <span>
              {playerHeightMode === 'default'
                ? '50%'
                : playerHeightMode === 'expanded70'
                ? '70%'
                : '100%'}
            </span>
          </button>

          <span className="font-mono-tabular text-[10px] font-medium text-white/50">
            {platformSpec.aspectRatio}
          </span>
        </div>
      </div>
    </section>
  );
};

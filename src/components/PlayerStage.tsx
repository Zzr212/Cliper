import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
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
  TimelineAudioClip,
  VideoBlurMode,
  VideoBlurRegion,
  VideoEditSettings,
  VideoFilterPreset,
  VideoFitMode,
  VideoSource,
  VideoTimelineClip,
  WatermarkSettings,
} from '../types/studio';
import { interpolateBlurRegionAtTime } from '../utils/smartVideoBlur';
import {
  FULL_CROP,
  computeForegroundContainRect,
  drawBlurredBackdropOnCanvas,
  sampleVideoActiveContentCrop,
  type NormalizedCropRect,
} from '../utils/blurBackdrop';
import { PLATFORM_SPECS } from '../utils/captionTiming';
import {
  computeClipFadeOpacity,
  computeKenBurnsTransform,
  getLetterboxBarPct,
  resolveEffectiveCaptionPosition,
  resolveEffectiveClipEdit,
} from '../utils/clipScopeUtils';
import { nextPlayerHeightMode } from '../utils/localCaptions';
import { drawOutroFrameOnCanvas } from '../utils/outroRenderer';
import {
  createOutroAudioBuffer,
  getOutroPreviewWavUrl,
  getOutroStingerPcm,
} from '../utils/outroSound';
import {
  computeInitialOverlayBox,
  resizeOverlayHeight,
  resizeOverlayWidth,
  resolveOverlayHeightPct,
} from '../utils/overlayMediaLayout';
import {
  computeClipEffectStyle,
  getClipTimelineSpans,
  getTotalTimelineDuration,
  isOutroClip,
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
  onNaturalDimensions?: (width: number, height: number) => void;
}

const OverlayVideoElement: React.FC<OverlayVideoItemProps> = ({
  clip,
  currentTime,
  isPlaying,
  globalMuted,
  onNaturalDimensions,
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

  useEffect(() => {
    const v = vidRef.current;
    return () => {
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  return (
    <video
      ref={vidRef}
      src={clip.url}
      crossOrigin="anonymous"
      playsInline
      muted={globalMuted || clip.muted}
      preload="auto"
      onLoadedMetadata={(e) => {
        const vw = e.currentTarget.videoWidth;
        const vh = e.currentTarget.videoHeight;
        if (vw > 0 && vh > 0) onNaturalDimensions?.(vw, vh);
      }}
      className="h-full w-full object-cover pointer-events-none select-none"
    />
  );
};

interface TimelineAudioElementProps {
  clip: TimelineAudioClip;
  currentTime: number;
  isPlaying: boolean;
  globalMuted: boolean;
  masterVolume: number;
}

const TimelineAudioElement: React.FC<TimelineAudioElementProps> = ({
  clip,
  currentTime,
  isPlaying,
  globalMuted,
  masterVolume,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const isActive = currentTime >= clip.start - 0.02 && currentTime <= clip.end + 0.02;
    const shouldMute = globalMuted || clip.muted || !isActive;

    const localSec = Math.max(0, currentTime - clip.start);
    const clipDur = Math.max(0.1, clip.end - clip.start);
    let fadeMult = 1;
    if (clip.fadeInSec > 0.01 && localSec < clip.fadeInSec) {
      fadeMult = Math.min(fadeMult, Math.max(0, localSec / clip.fadeInSec));
    }
    if (clip.fadeOutSec > 0.01 && clipDur - localSec < clip.fadeOutSec) {
      fadeMult = Math.min(fadeMult, Math.max(0, (clipDur - localSec) / clip.fadeOutSec));
    }
    const targetVol = Math.max(
      0,
      Math.min(1, (clip.volume / 100) * (masterVolume / 100) * fadeMult)
    );
    a.muted = shouldMute;
    if (Math.abs(a.volume - targetVol) > 0.015) {
      a.volume = targetVol;
    }

    const srcDur = clip.sourceDuration > 0.05 ? clip.sourceDuration : 0;
    const rawPos = clip.sourceOffset + localSec;
    const desired =
      clip.loop && srcDur > 0.05
        ? rawPos % srcDur
        : Math.min(srcDur > 0.05 ? srcDur - 0.02 : rawPos, Math.max(0, rawPos));

    if (isActive && (!clip.loop && srcDur > 0.05 && rawPos >= srcDur)) {
      if (!a.paused) a.pause();
      return;
    }

    if (isActive && Math.abs(a.currentTime - desired) > (isPlaying ? 0.28 : 0.08)) {
      try {
        a.currentTime = desired;
      } catch {
        // Ignore seek before metadata loaded
      }
    }

    if (isPlaying && isActive && !shouldMute) {
      if (a.paused && a.readyState >= 1) {
        void a.play().catch(() => {});
      }
    } else if (!a.paused) {
      a.pause();
    }
  }, [
    clip.start,
    clip.end,
    clip.sourceOffset,
    clip.sourceDuration,
    clip.loop,
    clip.muted,
    clip.volume,
    clip.fadeInSec,
    clip.fadeOutSec,
    currentTime,
    isPlaying,
    globalMuted,
    masterVolume,
  ]);

  useEffect(() => {
    const a = audioRef.current;
    return () => {
      if (a) {
        try {
          a.pause();
          a.removeAttribute('src');
          a.load();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  return <audio ref={audioRef} src={clip.url} preload="auto" crossOrigin="anonymous" loop={clip.loop} />;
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
  onDeleteOverlayMedia?: (id: string) => void;
  watermark?: WatermarkSettings;
  watermarkSelected?: boolean;
  onSelectWatermark?: (selected: boolean) => void;
  onChangeWatermark?: (patch: Partial<WatermarkSettings>) => void;
  onDeleteWatermark?: () => void;
  captionSelected?: boolean;
  onSelectCaption?: (selected: boolean) => void;
  onChangeCaptionPosition?: (next: CaptionPosition) => void;
  onChangeCaptionFontScale?: (nextScale: number) => void;
  audioClips?: TimelineAudioClip[];
  blurRegions?: VideoBlurRegion[];
  selectedBlurId?: string | null;
  blurInteractiveEnabled?: boolean;
  activeBlurMode?: VideoBlurMode;
  onSelectBlurId?: (id: string | null) => void;
  onUpdateBlurRegion?: (id: string, patch: Partial<VideoBlurRegion>) => void;
  onConfirmBlurRegion?: (id: string) => void;
  onDeleteBlurRegion?: (id: string) => void;
  onHoldDetectObjectAtPoint?: (
    xPct: number,
    yPct: number,
    videoEl: HTMLVideoElement | null
  ) => void;
  onFinishLassoPoints?: (points: Array<{ x: number; y: number }>) => void;
  onCreateFrameZoneBox?: (xPct: number, yPct: number, wPct: number, hPct: number) => void;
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
  onDeleteOverlayMedia,
  watermark,
  watermarkSelected = false,
  onSelectWatermark,
  onChangeWatermark,
  onDeleteWatermark,
  captionSelected = false,
  onSelectCaption,
  onChangeCaptionPosition,
  onChangeCaptionFontScale,
  audioClips = [],
  blurRegions = [],
  selectedBlurId = null,
  blurInteractiveEnabled = false,
  activeBlurMode = 'detect',
  onSelectBlurId,
  onUpdateBlurRegion,
  onConfirmBlurRegion,
  onDeleteBlurRegion,
  onHoldDetectObjectAtPoint,
  onFinishLassoPoints,
  onCreateFrameZoneBox,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const blurCanvasRef = useRef<HTMLCanvasElement>(null);
  const blurScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const blurProbeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outroCanvasRef = useRef<HTMLCanvasElement>(null);
  const outroAudioElRef = useRef<HTMLAudioElement>(null);
  const outroAudioCtxRef = useRef<AudioContext | null>(null);
  const outroAudioBufRef = useRef<AudioBuffer | null>(null);
  const outroAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const outroAudioGainRef = useRef<GainNode | null>(null);
  const outroWallClockRef = useRef<{ startedAtMs: number; localOffset: number } | null>(null);
  const outroAudioUnlockedRef = useRef<boolean>(false);
  const outroHtmlAudioUnlockedRef = useRef<boolean>(false);
  const outroAudioActiveRef = useRef<boolean>(false);
  const outroAudioPlaySeqRef = useRef<number>(0);
  const outroWavUrl = useMemo(() => getOutroPreviewWavUrl(), []);
  const activeCropRef = useRef<NormalizedCropRect>(FULL_CROP);
  const lastCropProbeMsRef = useRef<number>(0);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const frameElRef = useRef<HTMLDivElement>(null);
  const activePlayClipIndexRef = useRef<number>(0);
  const lastUiTimeEmitMsRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 225,
    height: 400,
  });
  const [videoNaturalSize, setVideoNaturalSize] = useState<{ width: number; height: number } | null>(
    null
  );
  const [activeContentCrop, setActiveContentCrop] = useState<NormalizedCropRect>(FULL_CROP);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [pullDragPx, setPullDragPx] = useState(0);
  const [drawingLassoPts, setDrawingLassoPts] = useState<Array<{ x: number; y: number }>>([]);
  const [drawingZoneBox, setDrawingZoneBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const [holdDetectPulse, setHoldDetectPulse] = useState<{ x: number; y: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);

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

  const baseVideoEditRef = useRef(videoEdit);
  baseVideoEditRef.current = videoEdit;

  const videoEditRef = useRef(videoEdit);

  const clipsRef = useRef(timelineClips);
  clipsRef.current = timelineClips;

  const currentTimeRef = useRef(currentTime);
  if (!isPlaying) {
    currentTimeRef.current = currentTime;
  }

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  // Pre-warm End Scene PCM & WAV Blob URL off the critical playback transition path
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        getOutroStingerPcm();
        getOutroPreviewWavUrl();
      } catch {
        // Ignore pre-warm errors
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

  /** Synchronously creates & unlocks HTMLAudio + Web Audio inside user gestures so iOS/Android/Desktop always play End Scene sound (even with iPhone silent switch ON). */
  const unlockOutroAudioContext = useCallback(
    (fromUserGesture = false, skipHtmlPrime = false): AudioContext | null => {
      if (typeof window === 'undefined') return null;

      // Request iOS 17+ Safari media playback audio session so audio ignores the hardware silent switch
      try {
        const navWithSession = navigator as Navigator & {
          audioSession?: { type?: string };
        };
        if (navWithSession.audioSession && navWithSession.audioSession.type !== 'playback') {
          navWithSession.audioSession.type = 'playback';
        }
      } catch {
        // Ignore unsupported audioSession API
      }

      // Prime the mounted <audio> element inside user tap gesture so later RAF transitions into End Scene are never blocked by autoplay policy
      const audioEl = outroAudioElRef.current;
      if (
        fromUserGesture &&
        !skipHtmlPrime &&
        audioEl &&
        !outroHtmlAudioUnlockedRef.current &&
        !outroAudioActiveRef.current
      ) {
        try {
          audioEl.muted = true;
          audioEl.volume = 0;
          audioEl.currentTime = 0;
          const primePromise = audioEl.play();
          if (primePromise && typeof primePromise.then === 'function') {
            void primePromise
              .then(() => {
                outroHtmlAudioUnlockedRef.current = true;
                if (!outroAudioActiveRef.current) {
                  audioEl.pause();
                  audioEl.currentTime = 0;
                  audioEl.muted = false;
                }
              })
              .catch(() => {
                // Will retry on next gesture or fall back to Web Audio
              });
          } else {
            outroHtmlAudioUnlockedRef.current = true;
            if (!outroAudioActiveRef.current) {
              audioEl.pause();
              audioEl.currentTime = 0;
              audioEl.muted = false;
            }
          }
        } catch {
          // Ignore HTMLAudio prime errors
        }
      }

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) return null;
      try {
        if (!outroAudioCtxRef.current || outroAudioCtxRef.current.state === 'closed') {
          outroAudioCtxRef.current = new AudioCtxCtor();
          outroAudioBufRef.current = null;
          outroAudioUnlockedRef.current = false;
        }
        const ctx = outroAudioCtxRef.current;
        if (!outroAudioBufRef.current) {
          outroAudioBufRef.current = createOutroAudioBuffer(ctx);
        }
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent tick once inside a user gesture to permanently unlock WebKit Web Audio fallback
        if (fromUserGesture && !outroAudioUnlockedRef.current) {
          try {
            const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
            const tick = ctx.createBufferSource();
            tick.buffer = silent;
            tick.connect(ctx.destination);
            tick.start(0);
            outroAudioUnlockedRef.current = true;
          } catch {
            // Ignore unlock tick errors
          }
        }
        return ctx;
      } catch {
        return null;
      }
    },
    []
  );

  const stopOutroAudio = useCallback(() => {
    outroAudioPlaySeqRef.current += 1;
    outroAudioActiveRef.current = false;

    const audioEl = outroAudioElRef.current;
    if (audioEl) {
      try {
        if (!audioEl.paused) {
          audioEl.pause();
        }
      } catch {
        // Ignore pause errors
      }
    }

    const src = outroAudioSourceRef.current;
    const gain = outroAudioGainRef.current;
    const ctx = outroAudioCtxRef.current;
    outroAudioSourceRef.current = null;
    outroAudioGainRef.current = null;
    if (src) {
      try {
        if (gain && ctx && ctx.state === 'running') {
          const now = ctx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0, now + 0.012);
          src.stop(now + 0.015);
        } else {
          src.stop();
        }
      } catch {
        // Ignore already stopped source
      }
    }
  }, []);

  const startOutroWebAudioFallback = useCallback(
    (localSec: number, playSeq: number, fromUserGesture: boolean) => {
      const ctx = unlockOutroAudioContext(fromUserGesture, true);
      const buf = outroAudioBufRef.current;
      if (!ctx || !buf) return;
      const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.05), localSec));

      const launchBuffer = () => {
        if (outroAudioPlaySeqRef.current !== playSeq || !outroAudioActiveRef.current) return;
        const targetVol = isMutedRef.current
          ? 0
          : Math.max(0, Math.min(1, (videoEditRef.current.volume ?? 100) / 100));
        try {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const gain = ctx.createGain();
          const now = ctx.currentTime;
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(Math.max(0.0001, targetVol), now + 0.008);
          if (targetVol <= 0.0001) {
            gain.gain.setValueAtTime(0, now);
          }
          src.connect(gain);
          gain.connect(ctx.destination);
          src.start(now, safeOffset);
          outroAudioSourceRef.current = src;
          outroAudioGainRef.current = gain;
          src.onended = () => {
            if (outroAudioSourceRef.current === src) {
              outroAudioSourceRef.current = null;
              outroAudioGainRef.current = null;
            }
          };
        } catch {
          // Best-effort fallback
        }
      };

      if (ctx.state === 'running') {
        launchBuffer();
      } else {
        void ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') launchBuffer();
          })
          .catch(() => {});
      }
    },
    [unlockOutroAudioContext]
  );

  const startOutroAudioAt = useCallback(
    (localSec: number, fromUserGesture = false) => {
      stopOutroAudio();
      const playSeq = outroAudioPlaySeqRef.current;
      outroAudioActiveRef.current = true;

      const targetVol = isMutedRef.current
        ? 0
        : Math.max(0, Math.min(1, (videoEditRef.current.volume ?? 100) / 100));
      const audioEl = outroAudioElRef.current;

      // Primary path: HTMLAudioElement (WAV Blob URL) — plays cleanly through iOS Media Session even with hardware mute switch ON!
      if (audioEl && outroWavUrl) {
        try {
          const clipDur =
            Number.isFinite(audioEl.duration) && audioEl.duration > 0.2 ? audioEl.duration : 3.0;
          const safeOffset = Math.max(0, Math.min(Math.max(0, clipDur - 0.05), localSec));
          audioEl.playbackRate = 1;
          audioEl.muted = isMutedRef.current;
          audioEl.volume = targetVol;
          if (Math.abs((audioEl.currentTime || 0) - safeOffset) > 0.04) {
            try {
              audioEl.currentTime = safeOffset;
            } catch {
              // Ignore seek before metadata ready
            }
          }
          const playPromise = audioEl.play();
          if (playPromise && typeof playPromise.then === 'function') {
            void playPromise
              .then(() => {
                outroHtmlAudioUnlockedRef.current = true;
                if (outroAudioPlaySeqRef.current !== playSeq || !outroAudioActiveRef.current) {
                  audioEl.pause();
                }
              })
              .catch(() => {
                // HTMLAudio blocked or unavailable — seamlessly fall back to Web Audio
                if (outroAudioPlaySeqRef.current === playSeq && outroAudioActiveRef.current) {
                  startOutroWebAudioFallback(localSec, playSeq, fromUserGesture);
                }
              });
          } else {
            outroHtmlAudioUnlockedRef.current = true;
          }
          return;
        } catch {
          // Fall through to Web Audio fallback
        }
      }

      startOutroWebAudioFallback(localSec, playSeq, fromUserGesture);
    },
    [stopOutroAudio, outroWavUrl, startOutroWebAudioFallback]
  );

  // Clean up HTMLAudio, Web Audio, video decoders, and offscreen canvases on unmount
  useEffect(() => {
    return () => {
      outroWallClockRef.current = null;
      stopOutroAudio();
      const audioEl = outroAudioElRef.current;
      if (audioEl) {
        try {
          audioEl.pause();
        } catch {
          // Ignore teardown errors
        }
      }
      if (outroAudioCtxRef.current && outroAudioCtxRef.current.state !== 'closed') {
        void outroAudioCtxRef.current.close().catch(() => {});
        outroAudioCtxRef.current = null;
      }
      const v = videoRef.current;
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore teardown errors
        }
      }
      for (const c of [
        blurScratchCanvasRef.current,
        blurProbeCanvasRef.current,
        blurCanvasRef.current,
        outroCanvasRef.current,
      ]) {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      }
      blurScratchCanvasRef.current = null;
      blurProbeCanvasRef.current = null;
    };
  }, [stopOutroAudio]);

  const totalTimelineDuration = useMemo(
    () => Math.max(0.25, getTotalTimelineDuration(timelineClips)),
    [timelineClips]
  );

  const activeMapping = useMemo(
    () => mapTimelineTimeToClip(timelineClips, currentTime),
    [timelineClips, currentTime]
  );

  const activeClip = activeMapping?.clip ?? timelineClips[0];
  const activeIsOutro = isOutroClip(activeClip);

  const effectiveVideoEdit = useMemo(
    () => resolveEffectiveClipEdit(videoEdit, activeClip),
    [videoEdit, activeClip]
  );
  videoEditRef.current = effectiveVideoEdit;

  const effectiveCaptionPosition = useMemo(
    () => resolveEffectiveCaptionPosition(position, activeClip),
    [position, activeClip]
  );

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
    const combinedSpeed = Math.max(
      0.25,
      Math.min(4, activeClipSpeed * (effectiveVideoEdit.speed || 1))
    );
    const combinedVol = Math.max(
      0,
      Math.min(1, (activeClipVolume / 100) * ((effectiveVideoEdit.volume ?? 100) / 100))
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
    const outroVol = isMuted
      ? 0
      : Math.max(0, Math.min(1, (effectiveVideoEdit.volume ?? 100) / 100));
    const audioEl = outroAudioElRef.current;
    if (audioEl && outroAudioActiveRef.current) {
      audioEl.muted = isMuted;
      if (Math.abs(audioEl.volume - outroVol) > 0.01) {
        audioEl.volume = outroVol;
      }
    }
    const g = outroAudioGainRef.current;
    const ctx = outroAudioCtxRef.current;
    if (g && ctx && ctx.state === 'running') {
      g.gain.setTargetAtTime(outroVol, ctx.currentTime, 0.015);
    }
  }, [
    activeClipId,
    activeClipSpeed,
    activeClipVolume,
    activeClipMuted,
    effectiveVideoEdit.speed,
    effectiveVideoEdit.volume,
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
      if (isOutroClip(mapped.clip)) {
        if (!videoRef.current.paused) videoRef.current.pause();
        if (isPlayingRef.current) {
          outroWallClockRef.current = {
            startedAtMs: performance.now(),
            localOffset: mapped.clipLocalTime,
          };
          startOutroAudioAt(mapped.clipLocalTime);
        } else {
          outroWallClockRef.current = null;
          stopOutroAudio();
        }
      } else {
        outroWallClockRef.current = null;
        stopOutroAudio();
        videoRef.current.currentTime = mapped.sourceTime;
      }
    }
  }, [seekRequest, totalTimelineDuration, onTimeUpdate, startOutroAudioAt, stopOutroAudio]);

  // External play-from-start trigger (e.g. Live listen)
  useEffect(() => {
    if (!playFromStartSeq) return;
    unlockOutroAudioContext(true);
    outroWallClockRef.current = null;
    stopOutroAudio();
    const mapped = mapTimelineTimeToClip(clipsRef.current, 0);
    onTimeUpdate(0);
    currentTimeRef.current = 0;
    activePlayClipIndexRef.current = 0;
    if (videoRef.current && mapped && !isOutroClip(mapped.clip)) {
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
    }
    setIsPlaying(true);
  }, [playFromStartSeq, onTimeUpdate, isMuted, unlockOutroAudioContext, stopOutroAudio]);

  useEffect(() => {
    setVideoError(null);
    setIsPlaying(false);
    stopOutroAudio();
    setVideoNaturalSize(null);
    setActiveContentCrop(FULL_CROP);
    activeCropRef.current = FULL_CROP;
    lastCropProbeMsRef.current = 0;
    activePlayClipIndexRef.current = 0;
  }, [source.id, stopOutroAudio]);

  // Pause preview cleanly if user switches to another browser tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && isPlaying) {
        setIsPlaying(false);
        videoRef.current?.pause();
        stopOutroAudio();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isPlaying, stopOutroAudio]);

  const paintBlurBackdrop = useCallback(
    (forceProbe = false, extraFilterCss = 'none') => {
      const vid = videoRef.current;
      const canvas = blurCanvasRef.current;
      if (!vid || !canvas || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return;

      const now = performance.now();
      if (forceProbe || now - lastCropProbeMsRef.current > 1800) {
        lastCropProbeMsRef.current = now;
        if (!blurProbeCanvasRef.current && typeof document !== 'undefined') {
          blurProbeCanvasRef.current = document.createElement('canvas');
        }
        const detected = sampleVideoActiveContentCrop(vid, blurProbeCanvasRef.current);
        const prev = activeCropRef.current;
        if (
          Math.abs(detected.sx - prev.sx) > 0.025 ||
          Math.abs(detected.sy - prev.sy) > 0.025 ||
          Math.abs(detected.sw - prev.sw) > 0.025 ||
          Math.abs(detected.sh - prev.sh) > 0.025
        ) {
          activeCropRef.current = detected;
          setActiveContentCrop(detected);
        }
      }

      const cw = Math.max(120, Math.min(360, Math.round(frameSize.width)));
      const ch = Math.max(120, Math.min(640, Math.round(frameSize.height)));
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!blurScratchCanvasRef.current && typeof document !== 'undefined') {
        blurScratchCanvasRef.current = document.createElement('canvas');
      }

      drawBlurredBackdropOnCanvas({
        ctx,
        source: vid,
        srcW: vid.videoWidth,
        srcH: vid.videoHeight,
        dstW: cw,
        dstH: ch,
        crop: activeCropRef.current,
        extraFilter: extraFilterCss,
        blurPx: videoEditRef.current.blurBgStrength ?? 18,
        scratchCanvas: blurScratchCanvasRef.current,
      });
    },
    [frameSize.width, frameSize.height]
  );

  const paintOutroCanvas = useCallback(
    (localSec: number) => {
      const canvas = outroCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(1.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      const cw = Math.max(120, Math.round(frameSize.width * dpr));
      const ch = Math.max(120, Math.round(frameSize.height * dpr));
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawOutroFrameOnCanvas(ctx, cw, ch, localSec);
    },
    [frameSize.width, frameSize.height]
  );

  // Paint End Scene outro frame ONLY when scrubbed or paused (never fight the 60fps playback loop!)
  useEffect(() => {
    if (!activeIsOutro || isPlaying) return;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    paintOutroCanvas(activeMapping?.clipLocalTime ?? 0);
  }, [activeIsOutro, isPlaying, activeMapping?.clipLocalTime, paintOutroCanvas]);

  // Stable refs for playback callbacks/settings so resizing or muting NEVER tears down the active playback loop or cuts End Scene audio
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;
  const paintBlurBackdropRef = useRef(paintBlurBackdrop);
  paintBlurBackdropRef.current = paintBlurBackdrop;
  const paintOutroCanvasRef = useRef(paintOutroCanvas);
  paintOutroCanvasRef.current = paintOutroCanvas;
  const fitModeRef = useRef(fitMode);
  fitModeRef.current = fitMode;

  // Master hardware-clock playback loop (with seamless monotonic 60fps wall-clock handoff for End Scene outro clip)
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
      const activeIdx = Math.max(0, Math.min(clips.length - 1, activePlayClipIndexRef.current));
      const activeSegNow = clips[activeIdx];

      if (!source.embedOnly && vid && clips.length > 0 && isOutroClip(activeSegNow)) {
        // Playing the ClipStudio End Scene outro clip: drive visuals from a rock-solid monotonic wall clock
        // so animation NEVER stalls or freezes even if mobile audio steps coarsely.
        if (!vid.paused) vid.pause();
        const spans = getClipTimelineSpans(clips);
        const span = spans[activeIdx];

        let wallClock = outroWallClockRef.current;
        if (!wallClock) {
          const initialLocal = Math.max(
            0,
            Math.min(span.duration, currentTimeRef.current - span.timelineStart)
          );
          wallClock = { startedAtMs: now, localOffset: initialLocal };
          outroWallClockRef.current = wallClock;
          if (!outroAudioActiveRef.current && initialLocal < Math.max(0.2, span.duration - 0.15)) {
            startOutroAudioAt(initialLocal);
          }
        }

        const localSec = Math.max(
          0,
          wallClock.localOffset + (now - wallClock.startedAtMs) / 1000
        );
        const nextTime = span.timelineStart + localSec;

        if (localSec >= span.duration - 0.01) {
          outroWallClockRef.current = null;
          stopOutroAudio();
          const nextIdx = (activeIdx + 1) % spans.length;
          const nextSpan = spans[nextIdx];
          activePlayClipIndexRef.current = nextIdx;
          currentTimeRef.current = nextSpan.timelineStart;
          if (!isOutroClip(nextSpan.clip)) {
            vid.currentTime = nextSpan.clip.sourceStart;
            void vid.play().catch(() => {});
          }
          lastUiTimeEmitMsRef.current = now;
          onTimeUpdateRef.current(nextSpan.timelineStart);
        } else {
          currentTimeRef.current = nextTime;
          paintOutroCanvasRef.current(localSec);
          if (now - lastUiTimeEmitMsRef.current >= 50) {
            lastUiTimeEmitMsRef.current = now;
            onTimeUpdateRef.current(Math.round(nextTime * 100) / 100);
          }
        }
      } else if (!source.embedOnly && vid && clips.length > 0) {
        // Never fight the video decoder while a boundary seek is in flight
        if (!vid.seeking) {
          const nearMediaEnd =
            Number.isFinite(vid.duration) &&
            vid.duration > 0.2 &&
            vid.currentTime >= vid.duration - 0.04;
          const step = stepPlaybackFromVideoClock(
            clips,
            activePlayClipIndexRef.current,
            vid.currentTime,
            vid.ended || nearMediaEnd
          );

          activePlayClipIndexRef.current = step.activeClipIndex;
          currentTimeRef.current = step.timelineTime;

          const activeSeg = clips[step.activeClipIndex] ?? clips[0];
          if (isOutroClip(activeSeg)) {
            if (!vid.paused) vid.pause();
            outroWallClockRef.current = { startedAtMs: now, localOffset: 0 };
            paintOutroCanvasRef.current(0);
            startOutroAudioAt(0);
          } else {
            outroWallClockRef.current = null;
            if (outroAudioActiveRef.current) {
              stopOutroAudio();
            }
            const segEdit = resolveEffectiveClipEdit(baseVideoEditRef.current, activeSeg);
            const targetSpeed = Math.max(
              0.25,
              Math.min(4, (activeSeg.speed || 1) * (segEdit.speed || 1))
            );
            if (Math.abs(vid.playbackRate - targetSpeed) > 0.02) {
              vid.playbackRate = targetSpeed;
            }
            const combinedVol = Math.max(
              0,
              Math.min(1, ((activeSeg.volume ?? 100) / 100) * ((segEdit.volume ?? 100) / 100))
            );
            if (Math.abs(vid.volume - combinedVol) > 0.02) {
              vid.volume = combinedVol;
            }
            const shouldMute = isMutedRef.current || activeSeg.muted;
            if (vid.muted !== shouldMute) {
              vid.muted = shouldMute;
            }

            // ONLY seek <video> when crossing a non-contiguous clip seam or looping back to start
            if (step.seekVideoTo !== null) {
              vid.currentTime = step.seekVideoTo;
              if (vid.paused || vid.ended) {
                void vid.play().catch(() => {});
              }
            }

            if (fitModeRef.current === 'contain-blur') {
              paintBlurBackdropRef.current(false);
            }
          }

          // Throttle React UI state updates to ~20Hz (50ms) to keep mobile playback silky-smooth
          if (step.crossedClipBoundary || now - lastUiTimeEmitMsRef.current >= 50) {
            lastUiTimeEmitMsRef.current = now;
            onTimeUpdateRef.current(step.timelineTime);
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
          onTimeUpdateRef.current(Math.round(nextTime * 100) / 100);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      outroWallClockRef.current = null;
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      stopOutroAudio();
    };
  }, [isPlaying, source.embedOnly, startOutroAudioAt, stopOutroAudio]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      outroWallClockRef.current = null;
      videoRef.current?.pause();
      stopOutroAudio();
      return;
    }

    const mapped = mapTimelineTimeToClip(clipsRef.current, currentTimeRef.current);
    const startingOnOutro = Boolean(mapped && isOutroClip(mapped.clip));
    // Unlock HTMLAudio + Web Audio SYNCHRONOUSLY inside user tap gesture (skip silent prime when starting directly on End Scene)
    unlockOutroAudioContext(true, startingOnOutro);

    if (mapped) {
      activePlayClipIndexRef.current = mapped.clipIndex;
    }
    if (videoRef.current && mapped && !source.embedOnly) {
      if (startingOnOutro && mapped) {
        videoRef.current.pause();
        outroWallClockRef.current = {
          startedAtMs: performance.now(),
          localOffset: mapped.clipLocalTime,
        };
        paintOutroCanvas(mapped.clipLocalTime);
        startOutroAudioAt(mapped.clipLocalTime, true);
      } else {
        outroWallClockRef.current = null;
        stopOutroAudio();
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
      }
    }
    setIsPlaying(true);
  };

  const seekToStart = () => {
    outroWallClockRef.current = null;
    stopOutroAudio();
    onTimeUpdate(0);
    currentTimeRef.current = 0;
    activePlayClipIndexRef.current = 0;
    const mapped = mapTimelineTimeToClip(clipsRef.current, 0);
    if (videoRef.current && mapped && !isOutroClip(mapped.clip)) {
      videoRef.current.currentTime = mapped.sourceTime;
      if (isPlayingRef.current) {
        void videoRef.current.play().catch(() => {});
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

  const clipLocalTime = activeMapping?.clipLocalTime ?? 0;
  const clipDuration = activeMapping?.clipDuration ?? 1;
  const clipProgress01 = Math.max(0, Math.min(1, clipLocalTime / Math.max(0.01, clipDuration)));

  const clipFxStyle = computeClipEffectStyle(
    activeClip?.effect ?? 'none',
    clipLocalTime,
    clipDuration
  );

  const kenBurns = computeKenBurnsTransform(effectiveVideoEdit.kenBurns, clipProgress01);
  const clipFadeOpacity = computeClipFadeOpacity(
    clipLocalTime,
    clipDuration,
    effectiveVideoEdit.fadeInSec,
    effectiveVideoEdit.fadeOutSec
  );
  const letterboxBarPct = getLetterboxBarPct(effectiveVideoEdit.letterbox);

  const baseCssFilter = buildCombinedVideoCssFilter(
    effectiveVideoEdit,
    effectiveFilter,
    effectiveFilterIntensity
  );

  const totalBlurPx = clipFxStyle.blurPx + (activeMapping?.transitionBlurPx ?? 0);
  const totalHueDeg = clipFxStyle.hueShiftDeg + (activeMapping?.transitionHueDeg ?? 0);

  const fxFilterParts: string[] = [];
  if (baseCssFilter !== 'none') fxFilterParts.push(baseCssFilter);
  if (totalBlurPx > 0.1) fxFilterParts.push(`blur(${totalBlurPx.toFixed(1)}px)`);
  if (Math.abs(clipFxStyle.brightnessMult - 1) > 0.01) {
    fxFilterParts.push(`brightness(${clipFxStyle.brightnessMult.toFixed(2)})`);
  }
  if (Math.abs(clipFxStyle.contrastMult - 1) > 0.01) {
    fxFilterParts.push(`contrast(${clipFxStyle.contrastMult.toFixed(2)})`);
  }
  if (Math.abs(clipFxStyle.saturateMult - 1) > 0.01) {
    fxFilterParts.push(`saturate(${clipFxStyle.saturateMult.toFixed(2)})`);
  }
  if (Math.abs(totalHueDeg) > 0.5) {
    fxFilterParts.push(`hue-rotate(${Math.round(totalHueDeg)}deg)`);
  }
  const combinedCssFilter = fxFilterParts.length > 0 ? fxFilterParts.join(' ') : 'none';

  const baseTransformCss = computeVideoTransformCss(effectiveVideoEdit);
  const fxScale = clipFxStyle.scale * (activeMapping?.transitionScale ?? 1) * kenBurns.scaleMult;
  const totalTxRef = clipFxStyle.translateX + (activeMapping?.transitionTranslateX ?? 0);
  const totalTyRef = clipFxStyle.translateY + (activeMapping?.transitionTranslateY ?? 0);
  const totalRotDeg = clipFxStyle.rotationDeg + (activeMapping?.transitionRotateDeg ?? 0);
  const fxTx = (totalTxRef / 1080) * frameSize.width + (kenBurns.panXPctDelta / 100) * frameSize.width;
  const fxTy = (totalTyRef / 1080) * frameSize.height + (kenBurns.panYPctDelta / 100) * frameSize.height;
  const fxTransformParts: string[] = [];
  if (baseTransformCss !== 'none') fxTransformParts.push(baseTransformCss);
  if (Math.abs(fxTx) > 0.1 || Math.abs(fxTy) > 0.1) {
    fxTransformParts.push(`translate(${fxTx.toFixed(1)}px, ${fxTy.toFixed(1)}px)`);
  }
  if (Math.abs(totalRotDeg) > 0.1) {
    fxTransformParts.push(`rotate(${totalRotDeg.toFixed(1)}deg)`);
  }
  if (Math.abs(fxScale - 1) > 0.004) {
    fxTransformParts.push(`scale(${fxScale.toFixed(3)})`);
  }
  const videoTransformCss = fxTransformParts.length > 0 ? fxTransformParts.join(' ') : 'none';

  const baseClipPathCss = computeVideoClipPathCss(effectiveVideoEdit);
  const irisRadius = activeMapping?.transitionClipRadiusPct ?? 100;
  const videoClipPathCss =
    irisRadius < 99.5
      ? `circle(${irisRadius.toFixed(1)}% at 50% 50%)`
      : baseClipPathCss;
  const filterStrength =
    effectiveFilter.id === 'none'
      ? 0
      : Math.max(0, Math.min(1, effectiveFilterIntensity / 100));
  const totalVignette = Math.min(
    100,
    effectiveVideoEdit.vignette +
      Math.round((effectiveFilter.vignette ?? 0) * filterStrength) +
      clipFxStyle.vignetteBoost
  );

  const embedStart = Math.max(0, Math.floor(source.clipStartOffset ?? timeRange.start));
  const embedEnd =
    source.clipEndOffset && source.clipEndOffset > embedStart
      ? Math.ceil(source.clipEndOffset)
      : undefined;

  // Keep Blur BG canvas freshly painted whenever fitMode, frameSize, filter, blur strength, or paused currentTime changes
  useEffect(() => {
    if (fitMode !== 'contain-blur' || activeIsOutro) return;
    paintBlurBackdrop(true, combinedCssFilter);
  }, [
    fitMode,
    activeIsOutro,
    currentTime,
    combinedCssFilter,
    effectiveVideoEdit.blurBgStrength,
    frameSize.width,
    frameSize.height,
    paintBlurBackdrop,
  ]);

  // Exact fitted foreground box in Blur BG mode so WebKit never paints black <video> margins
  // and any baked-in letterbox bars are cropped cleanly out to expose the blurred video behind them
  const blurFgBox = useMemo(() => {
    if (fitMode !== 'contain-blur' || !videoNaturalSize) return null;
    return computeForegroundContainRect(
      videoNaturalSize.width,
      videoNaturalSize.height,
      frameSize.width,
      frameSize.height,
      activeContentCrop
    );
  }, [fitMode, videoNaturalSize, frameSize.width, frameSize.height, activeContentCrop]);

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
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 py-2 sm:py-2.5 cursor-ns-resize"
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
          data-zoom={effectiveVideoEdit.zoom.toFixed(2)}
          data-filter={effectiveFilter.id}
          data-clip-effect={activeClip?.effect ?? 'none'}
          data-caption-offset-y={effectiveCaptionPosition.offsetY}
          data-caption-offset-x={effectiveCaptionPosition.offsetX ?? 50}
          data-ken-burns={effectiveVideoEdit.kenBurns}
          data-letterbox={effectiveVideoEdit.letterbox}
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
                opacity: (activeMapping?.transitionOpacity ?? 1) * clipFadeOpacity,
                borderRadius:
                  (effectiveVideoEdit.cornerRadius ?? 0) > 0
                    ? `${Math.round(((effectiveVideoEdit.cornerRadius ?? 0) / 100) * Math.min(frameSize.width, frameSize.height) * 0.45)}px`
                    : undefined,
              }}
            >
              {fitMode === 'contain-blur' && source.streamUrl && (
                <canvas
                  ref={blurCanvasRef}
                  data-testid="player-bg-blur-video"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 h-full w-full"
                />
              )}
              {fitMode === 'contain-blur' && blurFgBox ? (
                <div
                  data-testid="player-blur-fg-wrapper"
                  style={{
                    position: 'absolute',
                    left: `${blurFgBox.dx}px`,
                    top: `${blurFgBox.dy}px`,
                    width: `${blurFgBox.dw}px`,
                    height: `${blurFgBox.dh}px`,
                    transform: videoTransformCss === 'none' ? undefined : videoTransformCss,
                    boxShadow: '0 10px 32px rgba(0,0,0,0.45)',
                  }}
                  className="z-10 overflow-hidden transition-transform duration-75"
                >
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
                      position: 'absolute',
                      left: `${-(activeContentCrop.sx / Math.max(0.01, activeContentCrop.sw)) * blurFgBox.dw}px`,
                      top: `${-(activeContentCrop.sy / Math.max(0.01, activeContentCrop.sh)) * blurFgBox.dh}px`,
                      width: `${blurFgBox.dw / Math.max(0.01, activeContentCrop.sw)}px`,
                      height: `${blurFgBox.dh / Math.max(0.01, activeContentCrop.sh)}px`,
                      maxWidth: 'none',
                      objectFit: 'fill',
                      filter: combinedCssFilter === 'none' ? undefined : combinedCssFilter,
                    }}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                        setVideoNaturalSize({ width: vid.videoWidth, height: vid.videoHeight });
                      }
                    }}
                    onLoadedData={(e) => {
                      const vid = e.currentTarget;
                      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                        setVideoNaturalSize({ width: vid.videoWidth, height: vid.videoHeight });
                      }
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
                      paintBlurBackdrop(true, combinedCssFilter);
                    }}
                    onSeeked={() => paintBlurBackdrop(true, combinedCssFilter)}
                    onError={() =>
                      setVideoError(
                        'This video could not be decoded in your browser. Please try uploading the file again.'
                      )
                    }
                  />
                </div>
              ) : (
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
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                      setVideoNaturalSize({ width: vid.videoWidth, height: vid.videoHeight });
                    }
                  }}
                  onLoadedData={(e) => {
                    const vid = e.currentTarget;
                    if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                      setVideoNaturalSize({ width: vid.videoWidth, height: vid.videoHeight });
                    }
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
                    if (fitMode === 'contain-blur') {
                      paintBlurBackdrop(true, combinedCssFilter);
                    }
                  }}
                  onSeeked={() => {
                    if (fitMode === 'contain-blur') {
                      paintBlurBackdrop(true, combinedCssFilter);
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
              )}

              {/* Active Video Filter Color Tint Overlay */}
              {!activeIsOutro &&
                effectiveFilter.overlayColor &&
                effectiveFilter.overlayOpacity &&
                filterStrength > 0 && (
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

              {/* Per-Clip Flash & Transition Flash Overlay */}
              {!activeIsOutro &&
                (clipFxStyle.flashAlpha > 0.01 ||
                  (activeMapping?.transitionFlashAlpha ?? 0) > 0.01) && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[13]"
                    style={{
                      backgroundColor:
                        (activeMapping?.transitionFlashAlpha ?? 0) > clipFxStyle.flashAlpha
                          ? activeMapping?.transitionFlashColor ?? '#ffffff'
                          : clipFxStyle.flashColor || '#ffffff',
                      opacity: Math.max(
                        clipFxStyle.flashAlpha,
                        activeMapping?.transitionFlashAlpha ?? 0
                      ),
                    }}
                  />
                )}

              {/* Pro VFX Overlays: Light Leak, RGB Split Halo, Scanlines, Pixelate, Mirror */}
              {!activeIsOutro && clipFxStyle.lightLeakAlpha > 0.01 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[13]"
                  style={{
                    background:
                      'linear-gradient(125deg, rgba(251,146,60,0.75) 0%, rgba(244,63,94,0.45) 38%, transparent 72%)',
                    mixBlendMode: 'screen',
                    opacity: clipFxStyle.lightLeakAlpha,
                  }}
                />
              )}

              {!activeIsOutro && clipFxStyle.rgbSplitPx > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[13]"
                  style={{
                    boxShadow: `inset ${clipFxStyle.rgbSplitPx}px 0 0 rgba(255,0,85,0.38), inset -${clipFxStyle.rgbSplitPx}px 0 0 rgba(0,229,255,0.38)`,
                  }}
                />
              )}

              {!activeIsOutro && clipFxStyle.scanlineAlpha > 0.01 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[13]"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(0deg, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 2px, transparent 2px, transparent 4px)',
                    opacity: clipFxStyle.scanlineAlpha,
                  }}
                />
              )}

              {!activeIsOutro && clipFxStyle.pixelateSize > 1 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[13]"
                  style={{
                    backdropFilter: `blur(${Math.min(12, clipFxStyle.pixelateSize * 0.5)}px)`,
                    WebkitBackdropFilter: `blur(${Math.min(12, clipFxStyle.pixelateSize * 0.5)}px)`,
                  }}
                />
              )}

              {!activeIsOutro && clipFxStyle.mirrorMode && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 z-[13] w-[2px] bg-white/35 shadow-[0_0_12px_rgba(255,255,255,0.6)]"
                />
              )}

              {/* Live Vignette Overlay */}
              {!activeIsOutro && totalVignette > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[14]"
                  style={{
                    background: `radial-gradient(circle, transparent 42%, rgba(0,0,0,${Math.min(0.85, (totalVignette / 100) * 0.85)}) 100%)`,
                  }}
                />
              )}

              {/* Cinema Letterbox Bars */}
              {!activeIsOutro && letterboxBarPct > 0 && (
                <>
                  <div
                    aria-hidden="true"
                    data-testid="cinema-letterbox-top"
                    className="pointer-events-none absolute inset-x-0 top-0 z-[15] bg-black"
                    style={{ height: `${letterboxBarPct}%` }}
                  />
                  <div
                    aria-hidden="true"
                    data-testid="cinema-letterbox-bottom"
                    className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] bg-black"
                    style={{ height: `${letterboxBarPct}%` }}
                  />
                </>
              )}

              {/* Smart Video Object & Region Blur Overlays (3 Modes: Hold-to-Detect, Lasso, Frame Zone) */}
              {!activeIsOutro &&
                blurRegions.map((reg) => {
                  const interp = interpolateBlurRegionAtTime(reg, currentTime);
                  if (!interp) return null;
                  const isSelected = reg.id === selectedBlurId;
                  const hasPoly =
                    reg.mode === 'lasso' &&
                    Array.isArray(reg.polygonPoints) &&
                    reg.polygonPoints.length >= 3;

                  const polyClipPath = hasPoly
                    ? `polygon(${reg
                        .polygonPoints!.map(
                          (pt) =>
                            `${Math.max(0, Math.min(100, pt.x + interp.deltaX)).toFixed(1)}% ${Math.max(0, Math.min(100, pt.y + interp.deltaY)).toFixed(1)}%`
                        )
                        .join(', ')})`
                    : undefined;

                  const blurPx = reg.confirmed
                    ? Math.max(6, reg.intensity)
                    : Math.max(4, Math.round(reg.intensity * 0.45));

                  if (hasPoly && polyClipPath) {
                    return (
                      <div
                        key={reg.id}
                        data-testid={`video-blur-region-${reg.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBlurId?.(reg.id);
                        }}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          clipPath: polyClipPath,
                          backdropFilter: `blur(${blurPx}px) ${
                            reg.style === 'frosted' ? 'saturate(1.4) brightness(1.08)' : ''
                          }`,
                          WebkitBackdropFilter: `blur(${blurPx}px)`,
                          backgroundColor:
                            reg.style === 'pixelate'
                              ? 'rgba(15,23,42,0.28)'
                              : reg.style === 'frosted'
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(0,0,0,0.06)',
                        }}
                        className={`z-[19] cursor-pointer ${
                          isSelected ? 'ring-2 ring-amber-400' : ''
                        }`}
                      />
                    );
                  }

                  return (
                    <div
                      key={reg.id}
                      data-testid={`video-blur-region-${reg.id}`}
                      data-blur-confirmed={reg.confirmed ? 'true' : 'false'}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        e.stopPropagation();
                        onSelectBlurId?.(reg.id);
                        if (!onUpdateBlurRegion || !frameElRef.current) return;
                        const rect = frameElRef.current.getBoundingClientRect();
                        const startX = e.clientX;
                        const startY = e.clientY;
                        const origX = reg.x;
                        const origY = reg.y;

                        const onMove = (ev: PointerEvent) => {
                          const nx = Math.max(
                            4,
                            Math.min(96, origX + ((ev.clientX - startX) / Math.max(1, rect.width)) * 100)
                          );
                          const ny = Math.max(
                            4,
                            Math.min(96, origY + ((ev.clientY - startY) / Math.max(1, rect.height)) * 100)
                          );
                          onUpdateBlurRegion(reg.id, {
                            x: Math.round(nx * 10) / 10,
                            y: Math.round(ny * 10) / 10,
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
                      style={{
                        position: 'absolute',
                        left: `${interp.x}%`,
                        top: `${interp.y}%`,
                        width: `${interp.widthPct}%`,
                        height: `${interp.heightPct}%`,
                        transform: 'translate(-50%, -50%)',
                        borderRadius: reg.shape === 'rect' ? '10px' : '16px',
                        backdropFilter: `blur(${blurPx}px) ${
                          reg.style === 'frosted' ? 'saturate(1.35) brightness(1.08)' : ''
                        }`,
                        WebkitBackdropFilter: `blur(${blurPx}px)`,
                        backgroundColor: !reg.confirmed
                          ? 'rgba(56, 189, 248, 0.16)'
                          : reg.style === 'pixelate'
                            ? 'rgba(15, 23, 42, 0.25)'
                            : reg.style === 'frosted'
                              ? 'rgba(255, 255, 255, 0.14)'
                              : 'rgba(0, 0, 0, 0.05)',
                        backgroundImage:
                          reg.style === 'pixelate'
                            ? 'repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 6px, transparent 6px, transparent 12px), repeating-linear-gradient(90deg, rgba(0,0,0,0.14) 0px, rgba(0,0,0,0.14) 6px, transparent 6px, transparent 12px)'
                            : undefined,
                      }}
                      className={`z-[21] select-none touch-none cursor-grab active:cursor-grabbing ${
                        !reg.confirmed
                          ? 'ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                          : isSelected
                            ? 'ring-2 ring-sky-400 shadow-lg'
                            : ''
                      }`}
                    >
                      {!reg.confirmed && (
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-950/95 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 border border-amber-400/50 shadow-lg">
                          <span className="hidden sm:inline">Detected</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onConfirmBlurRegion) {
                                onConfirmBlurRegion(reg.id);
                              } else {
                                onUpdateBlurRegion?.(reg.id, { confirmed: true });
                              }
                            }}
                            className="rounded bg-emerald-400 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 hover:bg-emerald-300 cursor-pointer"
                          >
                            ✓ Confirm &amp; Track
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteBlurRegion?.(reg.id);
                            }}
                            className="rounded bg-rose-500/30 px-1 py-0.5 text-[9.5px] text-rose-200 hover:bg-rose-500/50 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      )}

                      {/* Corner resize handle when selected or awaiting confirmation */}
                      {(isSelected || !reg.confirmed) && onUpdateBlurRegion && (
                        <button
                          type="button"
                          aria-label="Resize blur area"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (!frameElRef.current) return;
                            const rect = frameElRef.current.getBoundingClientRect();
                            const startX = e.clientX;
                            const startY = e.clientY;
                            const origW = reg.widthPct;
                            const origH = reg.heightPct;
                            const onMove = (ev: PointerEvent) => {
                              const dw = ((ev.clientX - startX) / Math.max(1, rect.width)) * 200;
                              const dh = ((ev.clientY - startY) / Math.max(1, rect.height)) * 200;
                              onUpdateBlurRegion(reg.id, {
                                widthPct: Math.round(Math.max(6, Math.min(92, origW + dw)) * 10) / 10,
                                heightPct: Math.round(Math.max(6, Math.min(92, origH + dh)) * 10) / 10,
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
                          className="absolute -bottom-2 -right-2 h-5 w-5 rounded-full border-2 border-white bg-[#0071E3] shadow-md cursor-nwse-resize"
                        />
                      )}
                    </div>
                  );
                })}

              {/* Interactive On-Frame Pointer Capture Layer when Blur Tool is active */}
              {!activeIsOutro && blurInteractiveEnabled && (
                <div
                  data-testid="interactive-blur-stage-overlay"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const el = e.currentTarget;
                    const rect = el.getBoundingClientRect();
                    const xPct = Math.max(
                      2,
                      Math.min(98, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)
                    );
                    const yPct = Math.max(
                      2,
                      Math.min(98, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100)
                    );

                    if (activeBlurMode === 'detect') {
                      setHoldDetectPulse({ x: xPct, y: yPct });
                      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
                      holdTimerRef.current = window.setTimeout(() => {
                        setHoldDetectPulse(null);
                        onHoldDetectObjectAtPoint?.(xPct, yPct, videoRef.current);
                      }, 320);

                      const clearHold = () => {
                        if (holdTimerRef.current) {
                          window.clearTimeout(holdTimerRef.current);
                          holdTimerRef.current = null;
                        }
                        setHoldDetectPulse(null);
                        window.removeEventListener('pointerup', clearHold);
                        window.removeEventListener('pointercancel', clearHold);
                      };
                      window.addEventListener('pointerup', clearHold);
                      window.addEventListener('pointercancel', clearHold);
                    } else if (activeBlurMode === 'lasso') {
                      const pts = [{ x: xPct, y: yPct }];
                      setDrawingLassoPts(pts);
                      const onMove = (ev: PointerEvent) => {
                        const nx = Math.max(
                          0,
                          Math.min(100, ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100)
                        );
                        const ny = Math.max(
                          0,
                          Math.min(100, ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100)
                        );
                        pts.push({ x: nx, y: ny });
                        setDrawingLassoPts([...pts]);
                      };
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                        window.removeEventListener('pointercancel', onUp);
                        setDrawingLassoPts([]);
                        if (pts.length >= 3) {
                          onFinishLassoPoints?.(pts);
                        }
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                      window.addEventListener('pointercancel', onUp);
                    } else if (activeBlurMode === 'frame-zone') {
                      setDrawingZoneBox({ x0: xPct, y0: yPct, x1: xPct, y1: yPct });
                      let lastX = xPct;
                      let lastY = yPct;
                      const onMove = (ev: PointerEvent) => {
                        lastX = Math.max(
                          0,
                          Math.min(100, ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100)
                        );
                        lastY = Math.max(
                          0,
                          Math.min(100, ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100)
                        );
                        setDrawingZoneBox({ x0: xPct, y0: yPct, x1: lastX, y1: lastY });
                      };
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                        window.removeEventListener('pointercancel', onUp);
                        setDrawingZoneBox(null);
                        const wPct = Math.max(12, Math.abs(lastX - xPct));
                        const hPct = Math.max(12, Math.abs(lastY - yPct));
                        const cx = (xPct + lastX) * 0.5;
                        const cy = (yPct + lastY) * 0.5;
                        onCreateFrameZoneBox?.(cx, cy, wPct, hPct);
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                      window.addEventListener('pointercancel', onUp);
                    }
                  }}
                  className="absolute inset-0 z-[20] cursor-crosshair"
                >
                  {/* Visual HUD badge showing active blur interaction mode */}
                  <div className="pointer-events-none absolute left-2 top-2 rounded-full bg-slate-950/85 px-2.5 py-1 text-[10px] font-bold text-sky-300 border border-sky-400/40 backdrop-blur-md">
                    {activeBlurMode === 'detect'
                      ? 'Mode 1: Click & hold on an object (e.g. vehicle)'
                      : activeBlurMode === 'lasso'
                        ? 'Mode 2: Circle the object with mouse or finger'
                        : 'Mode 3: Drag a rectangle across the frame area'}
                  </div>

                  {holdDetectPulse && (
                    <div
                      style={{
                        left: `${holdDetectPulse.x}%`,
                        top: `${holdDetectPulse.y}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="pointer-events-none absolute h-14 w-14 rounded-full border-2 border-sky-400 bg-sky-400/25 animate-ping"
                    />
                  )}

                  {drawingLassoPts.length >= 2 && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <polygon
                        points={drawingLassoPts.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="rgba(251, 191, 36, 0.22)"
                        stroke="#fbbf24"
                        strokeWidth="1.2"
                        strokeDasharray="2,2"
                      />
                    </svg>
                  )}

                  {drawingZoneBox && (
                    <div
                      style={{
                        left: `${Math.min(drawingZoneBox.x0, drawingZoneBox.x1)}%`,
                        top: `${Math.min(drawingZoneBox.y0, drawingZoneBox.y1)}%`,
                        width: `${Math.max(2, Math.abs(drawingZoneBox.x1 - drawingZoneBox.x0))}%`,
                        height: `${Math.max(2, Math.abs(drawingZoneBox.y1 - drawingZoneBox.y0))}%`,
                      }}
                      className="pointer-events-none absolute border-2 border-dashed border-emerald-400 bg-emerald-400/20 rounded-lg"
                    />
                  )}
                </div>
              )}

              {/* Live ClipStudio End Scene Outro Canvas (kept mounted for 0ms flicker-free handoff) */}
              <canvas
                ref={outroCanvasRef}
                data-testid="player-outro-canvas"
                data-outro-active={activeIsOutro ? 'true' : 'false'}
                data-outro-sound-engine="html-audio+webaudio"
                style={{ display: activeIsOutro ? 'block' : 'none' }}
                className="pointer-events-none absolute inset-0 z-[16] h-full w-full bg-white"
              />
              {outroWavUrl && (
                <audio
                  ref={outroAudioElRef}
                  src={outroWavUrl}
                  preload="auto"
                  playsInline
                  data-testid="outro-preview-audio"
                  className="hidden"
                />
              )}

              {videoError && !activeIsOutro && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-4 text-center text-xs font-medium text-white">
                  {videoError}
                </div>
              )}
            </div>
          )}

          {/* Non-destructive Zoom Reset Badge */}
          {effectiveVideoEdit.zoom > 1.02 && (
            <button
              type="button"
              data-testid="video-zoom-reset-badge"
              onClick={(e) => {
                e.stopPropagation();
                onChangeVideoEdit({ ...effectiveVideoEdit, zoom: 1, panX: 0, panY: 0 });
              }}
              className="absolute right-2 top-2 z-30 inline-flex h-6 items-center gap-1 rounded-full bg-black/65 px-2 font-mono-tabular text-[10px] font-semibold text-white backdrop-blur-md hover:bg-black/85 cursor-pointer"
            >
              <span>{effectiveVideoEdit.zoom.toFixed(2)}×</span>
              <span className="text-white/60">Reset</span>
            </button>
          )}

          {/* Overlay Media Layer (Additional Videos / Images below main clip, resolution-aware & resizable) */}
          {!activeIsOutro &&
            overlayMediaClips
              .filter((clip) => currentTime >= clip.start - 0.02 && currentTime <= clip.end + 0.02)
              .map((clip) => {
                const isSelected = clip.id === selectedOverlayMediaId;
                const isCover = clip.fitMode === 'cover';
                const stageRatio = frameSize.width / Math.max(1, frameSize.height);
                const resolvedHeightPct = resolveOverlayHeightPct(clip, stageRatio);

                const handleNaturalDimensions = (nw: number, nh: number) => {
                  if (!onUpdateOverlayMedia || (clip.naturalWidth === nw && clip.naturalHeight === nh)) {
                    return;
                  }
                  const hasExplicit = typeof clip.heightPct === 'number' && clip.heightPct > 0;
                  const nextBox = hasExplicit
                    ? {}
                    : computeInitialOverlayBox(nw, nh, stageRatio, clip.widthPct);
                  onUpdateOverlayMedia(clip.id, {
                    naturalWidth: nw,
                    naturalHeight: nh,
                    ...nextBox,
                  });
                };

                const startResize = (
                  e: React.PointerEvent<HTMLButtonElement>,
                  mode: 'corner' | 'width' | 'height'
                ) => {
                  e.stopPropagation();
                  if (!onUpdateOverlayMedia || !frameElRef.current) return;
                  const rect = frameElRef.current.getBoundingClientRect();
                  const startClientX = e.clientX;
                  const startClientY = e.clientY;
                  const origW = clip.widthPct;
                  const origH = resolvedHeightPct;

                  const onMove = (ev: PointerEvent) => {
                    const dwPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 200;
                    const dhPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 200;

                    if (mode === 'width') {
                      const nextBox = resizeOverlayWidth(
                        { ...clip, widthPct: origW, heightPct: origH },
                        origW + dwPct,
                        stageRatio
                      );
                      onUpdateOverlayMedia(clip.id, nextBox);
                    } else if (mode === 'height') {
                      const nextBox = resizeOverlayHeight(
                        { ...clip, widthPct: origW, heightPct: origH },
                        origH + dhPct,
                        stageRatio
                      );
                      onUpdateOverlayMedia(clip.id, nextBox);
                    } else {
                      // Corner drag scales smoothly along the dominant axis
                      const delta = Math.abs(dwPct) >= Math.abs(dhPct) ? dwPct : dhPct;
                      if (clip.lockAspect === false) {
                        onUpdateOverlayMedia(clip.id, {
                          widthPct: Math.round(Math.max(10, Math.min(100, origW + dwPct)) * 10) / 10,
                          heightPct: Math.round(Math.max(10, Math.min(100, origH + dhPct)) * 10) / 10,
                        });
                      } else {
                        const nextBox = resizeOverlayWidth(
                          { ...clip, widthPct: origW, heightPct: origH, lockAspect: true },
                          origW + delta,
                          stageRatio
                        );
                        onUpdateOverlayMedia(clip.id, nextBox);
                      }
                    }
                  };

                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                  window.addEventListener('pointercancel', onUp);
                };

                return (
                  <div
                    key={clip.id}
                    data-testid={`overlay-media-frame-${clip.id}`}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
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
                          5,
                          Math.min(95, origX + ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100)
                        );
                        const nextY = Math.max(
                          5,
                          Math.min(95, origY + ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100)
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
                            width: `${Math.max(10, Math.min(100, clip.widthPct))}%`,
                            height: `${Math.max(10, Math.min(100, resolvedHeightPct))}%`,
                            transform: 'translate(-50%, -50%)',
                            opacity: clip.opacity,
                            borderRadius: `${clip.borderRadius}px`,
                          }
                    }
                    className={`absolute z-[18] select-none touch-none ${
                      isCover ? 'overflow-hidden' : 'shadow-xl cursor-grab active:cursor-grabbing'
                    } ${isSelected && !isCover ? 'ring-2 ring-[#0A84FF]' : ''}`}
                  >
                    <div
                      className="h-full w-full overflow-hidden"
                      style={!isCover ? { borderRadius: `${clip.borderRadius}px` } : undefined}
                    >
                      {clip.kind === 'image' ? (
                        <img
                          src={clip.url}
                          alt={clip.title}
                          draggable={false}
                          onLoad={(e) => {
                            const nw = e.currentTarget.naturalWidth;
                            const nh = e.currentTarget.naturalHeight;
                            if (nw > 0 && nh > 0) handleNaturalDimensions(nw, nh);
                          }}
                          className="h-full w-full object-cover pointer-events-none select-none"
                        />
                      ) : (
                        <OverlayVideoElement
                          clip={clip}
                          currentTime={currentTime}
                          isPlaying={isPlaying}
                          globalMuted={isMuted}
                          onNaturalDimensions={handleNaturalDimensions}
                        />
                      )}
                    </div>

                    {/* Interactive On-Frame Resize & Delete Handles when selected */}
                    {isSelected && !isCover && (
                      <>
                        {onDeleteOverlayMedia && (
                          <button
                            type="button"
                            aria-label={`Delete ${clip.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteOverlayMedia(clip.id);
                            }}
                            className="absolute -right-2.5 -top-2.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF3B30] text-white shadow-md hover:scale-110 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Resize media width"
                          onPointerDown={(e) => startResize(e, 'width')}
                          className="absolute -right-1.5 top-1/2 z-30 h-6 w-3 -translate-y-1/2 rounded-full bg-[#0A84FF] ring-2 ring-white shadow-sm cursor-ew-resize"
                        />
                        <button
                          type="button"
                          aria-label="Resize media height"
                          onPointerDown={(e) => startResize(e, 'height')}
                          className="absolute -bottom-1.5 left-1/2 z-30 h-3 w-6 -translate-x-1/2 rounded-full bg-[#0A84FF] ring-2 ring-white shadow-sm cursor-ns-resize"
                        />
                        <button
                          type="button"
                          aria-label="Resize media proportionally"
                          onPointerDown={(e) => startResize(e, 'corner')}
                          className="absolute -bottom-2 -right-2 z-30 h-4 w-4 rounded-full bg-white ring-2 ring-[#0A84FF] shadow-md cursor-nwse-resize"
                        />
                      </>
                    )}
                  </div>
                );
              })}

          {/* Interactive Draggable/Pinchable/Resizable Text Overlays */}
          {!activeIsOutro && (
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
          )}

          {!activeIsOutro && (
            <CaptionOverlay
              segments={segments}
              currentTime={currentTime}
              stylePreset={activeStyle}
              position={effectiveCaptionPosition}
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
          )}

          {/* Automatic Interactive ClipStudio Watermark (movable, resizable, deletable) */}
          {!activeIsOutro && watermark && onChangeWatermark && onDeleteWatermark && (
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
              {isMuted || (source.hasAudio === false && audioClips.filter((c) => !c.muted).length === 0) ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {source.hasAudio === false && audioClips.filter((c) => !c.muted).length === 0 && (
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

      {/* Synchronized Timeline Music & SFX Audio Elements */}
      {!source.embedOnly &&
        audioClips.map((clip) => (
          <TimelineAudioElement
            key={clip.id}
            clip={clip}
            currentTime={currentTime}
            isPlaying={isPlaying}
            globalMuted={isMuted}
            masterVolume={effectiveVideoEdit.volume ?? 100}
          />
        ))}
    </section>
  );
};

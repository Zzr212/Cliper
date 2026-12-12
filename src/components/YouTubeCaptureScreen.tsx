import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Plus,
  Scissors,
  ShieldCheck,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  type CaptureFrameMode,
  MAX_YT_CLIP_SECONDS,
  type YouTubeRecordSegment,
  addYouTubeSegment,
  buildDisplayMediaOptions,
  buildStandaloneCaptureUrl,
  clampYouTubeWindow,
  classifyDisplayCaptureError,
  computeCaptureCropRect,
  computeCleanSwitchPreRoll,
  computeTimelinePointerStartSec,
  detectCalibrationBoxFromImageData,
  formatTimecode,
  getTotalSegmentsDuration,
  isIosPlatform,
  normalizeYouTubeSegments,
  removeYouTubeSegment,
  type CaptureCropRect,
} from '../utils/youtube';
import { ClipStudioLogo } from './ClipStudioLogo';
import { YouTubeAudioSyncModal } from './YouTubeAudioSyncModal';

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted?: () => boolean;
  setVolume: (volume: number) => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState: () => number;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality: string) => void;
  getAvailableQualityLevels?: () => string[];
  unloadModule?: (moduleName: string) => void;
  setOption?: (moduleName: string, option: string, value: unknown) => void;
  destroy: () => void;
}

interface YouTubeNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YouTubePlayerInstance }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      reject(new Error('YouTube player API did not load in time.'));
    }, 10000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (prevReady) prevReady();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube player is unavailable.'));
      }
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error('Failed to load YouTube player script.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

const FRAME_MODE_OPTIONS: Array<{
  id: CaptureFrameMode;
  label: string;
  glyphClass: string;
  boxClass: string;
}> = [
  { id: '16:9', label: '16:9', glyphClass: 'w-4 h-2.5', boxClass: 'inset-0' },
  {
    id: '9:16',
    label: '9:16 TikTok',
    glyphClass: 'w-2.5 h-4',
    boxClass: 'top-0 bottom-0 left-1/2 -translate-x-1/2 aspect-[9/16] h-full',
  },
  {
    id: '4:5',
    label: '4:5 IG',
    glyphClass: 'w-3 h-3.5',
    boxClass: 'top-0 bottom-0 left-1/2 -translate-x-1/2 aspect-[4/5] h-full',
  },
  {
    id: '1:1',
    label: '1:1',
    glyphClass: 'w-3.5 h-3.5',
    boxClass: 'top-0 bottom-0 left-1/2 -translate-x-1/2 aspect-square h-full',
  },
];

export interface YouTubeCaptureTarget {
  url: string;
  videoId: string;
  title: string;
  startSec: number;
  endSec: number;
  autoStart?: boolean;
  frameMode?: CaptureFrameMode;
}

export interface RecordedClipAudioMeta {
  youtubeVideoId: string;
  startSec: number;
  endSec: number;
  hasCapturedAudio: boolean;
  segments?: Array<{ startSec: number; endSec: number }>;
}

interface YouTubeCaptureScreenProps {
  target: YouTubeCaptureTarget;
  onCancel: () => void;
  onClipRecorded: (
    file: File,
    displayTitle: string,
    frameMode: CaptureFrameMode,
    audioMeta?: RecordedClipAudioMeta
  ) => Promise<void>;
}

type CaptureStatus = 'idle' | 'authorizing' | 'starting' | 'recording' | 'switching' | 'finalizing';

const SEGMENT_CHIP_COLORS = [
  { border: 'border-[#0071E3]', bg: 'bg-[#0071E3]/22', badge: 'bg-[#0071E3]', dot: 'bg-[#0071E3]' },
  { border: 'border-[#8B5CF6]', bg: 'bg-[#8B5CF6]/22', badge: 'bg-[#8B5CF6]', dot: 'bg-[#8B5CF6]' },
  { border: 'border-[#10B981]', bg: 'bg-[#10B981]/22', badge: 'bg-[#10B981]', dot: 'bg-[#10B981]' },
  { border: 'border-[#F59E0B]', bg: 'bg-[#F59E0B]/22', badge: 'bg-[#F59E0B]', dot: 'bg-[#F59E0B]' },
  { border: 'border-[#EC4899]', bg: 'bg-[#EC4899]/22', badge: 'bg-[#EC4899]', dot: 'bg-[#EC4899]' },
];

export const YouTubeCaptureScreen: React.FC<YouTubeCaptureScreenProps> = ({
  target,
  onCancel,
  onClipRecorded,
}) => {
  const captureRegionRef = useRef<HTMLDivElement>(null);
  const frameCropBoxRef = useRef<HTMLDivElement>(null);
  const playerHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytPlayingResolverRef = useRef<(() => void) | null>(null);
  const autoTriggeredRef = useRef(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const canvasCleanupRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const actualRecordStartSecRef = useRef<number>(target.startSec);
  const recordedElapsedSecRef = useRef<number>(0);
  const captureGateRef = useRef<boolean>(true);
  const recordingAbortedRef = useRef<boolean>(false);
  const recordedSegmentsRef = useRef<Array<{ startSec: number; endSec: number }>>([]);

  const isIosDevice = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      isIosPlatform(navigator.userAgent, navigator.maxTouchPoints || 0),
    []
  );

  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const timelineDragRef = useRef<{
    mode: 'window' | 'track';
    segmentId: string;
    pointerStartX: number;
    initialStartSec: number;
    segmentLenSec: number;
  } | null>(null);
  const lastSeekWallMsRef = useRef<number>(0);
  const probeAbortRef = useRef<AbortController | null>(null);
  const touchRippleTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const initialClipLen = Math.max(
    5,
    Math.min(MAX_YT_CLIP_SECONDS, Math.round((target.endSec - target.startSec || 60) * 10) / 10)
  );
  const [fullDurationSec, setFullDurationSec] = useState<number>(
    Math.max(MAX_YT_CLIP_SECONDS, target.endSec, 300)
  );
  const [resolvedTitle, setResolvedTitle] = useState<string>(target.title);

  // Multi-segment state (1 segment by default; users can add multiple segments on the timeline!)
  const [segments, setSegments] = useState<YouTubeRecordSegment[]>(() => [
    {
      id: 'seg-1',
      startSec: Math.max(0, Math.round(target.startSec * 10) / 10),
      endSec: Math.round((Math.max(0, target.startSec) + initialClipLen) * 10) / 10,
    },
  ]);
  const [activeSegmentId, setActiveSegmentId] = useState<string>('seg-1');

  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [activeRecSegIndex, setActiveRecSegIndex] = useState<number>(0);
  const [switchingLabel, setSwitchingLabel] = useState<string>('');
  const [calibratingFrame, setCalibratingFrame] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [frameMode, setFrameMode] = useState<CaptureFrameMode>(target.frameMode || '9:16');
  const [audioSource, setAudioSource] = useState<'tab' | 'none'>('none');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [touchRipple, setTouchRipple] = useState<{ xPct: number; yPct: number } | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isIframeBlocked, setIsIframeBlocked] = useState(false);
  const [awaitingNewTabTap, setAwaitingNewTabTap] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [serverAudioReady, setServerAudioReady] = useState<boolean | null>(null);
  const [authConnected, setAuthConnected] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const normalizedSegments = useMemo(
    () => normalizeYouTubeSegments(segments, fullDurationSec, MAX_YT_CLIP_SECONDS, 3),
    [segments, fullDurationSec]
  );

  const activeSegment = useMemo(
    () => normalizedSegments.find((s) => s.id === activeSegmentId) ?? normalizedSegments[0],
    [normalizedSegments, activeSegmentId]
  );

  const effectiveStartSec = activeSegment.startSec;
  const effectiveEndSec = activeSegment.endSec;
  const activeSegLenSec = Math.round(Math.max(3, effectiveEndSec - effectiveStartSec) * 10) / 10;
  const totalSelectedDurationSec = useMemo(
    () => getTotalSegmentsDuration(normalizedSegments),
    [normalizedSegments]
  );
  const durationSec = totalSelectedDurationSec;
  const otherSegmentsDuration = Math.max(0, totalSelectedDurationSec - activeSegLenSec);
  const maxActiveSegLen = Math.max(
    3,
    Math.min(
      Math.floor(fullDurationSec),
      Math.floor(MAX_YT_CLIP_SECONDS - otherSegmentsDuration)
    )
  );
  const canAddSegment = MAX_YT_CLIP_SECONDS - totalSelectedDurationSec >= 3 && normalizedSegments.length < 8;
  const activeFrameSpec =
    FRAME_MODE_OPTIONS.find((f) => f.id === frameMode) ?? FRAME_MODE_OPTIONS[0];

  const standaloneUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return buildStandaloneCaptureUrl(
      window.location.origin,
      window.location.pathname,
      target.videoId,
      normalizedSegments[0].startSec,
      normalizedSegments[0].endSec,
      { auto: true, frame: frameMode }
    );
  }, [target.videoId, normalizedSegments, frameMode]);

  const sendIframeCommand = useCallback((func: string, args: unknown[] = []) => {
    const iframe = playerHostRef.current?.querySelector('iframe');
    if (!iframe?.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage errors
    }
  }, []);

  // Strip YouTube's built-in closed captions so subtitles never burn into the recorded clip
  const disableYouTubeCaptions = useCallback(
    (player?: YouTubePlayerInstance | null) => {
      const targetPlayer = player ?? ytPlayerRef.current;
      try {
        targetPlayer?.unloadModule?.('captions');
        targetPlayer?.unloadModule?.('cc');
        targetPlayer?.setOption?.('captions', 'track', {});
        targetPlayer?.setOption?.('cc', 'track', {});
      } catch {
        // Ignore player module API errors
      }
      sendIframeCommand('unloadModule', ['captions']);
      sendIframeCommand('unloadModule', ['cc']);
      sendIframeCommand('setOption', ['captions', 'track', {}]);
      sendIframeCommand('setOption', ['cc', 'track', {}]);
    },
    [sendIframeCommand]
  );

  // Automatically pick crisp HD quality (preferring hd720/hd1080 — sharp without heavy 4K buffering)
  const enforceCrispHdQuality = useCallback(
    (player?: YouTubePlayerInstance | null) => {
      const targetPlayer = player ?? ytPlayerRef.current;
      let preferred = 'hd720';
      try {
        const levels = targetPlayer?.getAvailableQualityLevels?.() ?? [];
        if (levels.includes('hd1080')) {
          preferred = 'hd1080';
        } else if (levels.includes('hd720')) {
          preferred = 'hd720';
        } else if (levels.includes('large')) {
          preferred = 'large';
        }
        targetPlayer?.setPlaybackQualityRange?.('hd720', 'hd1080');
        targetPlayer?.setPlaybackQuality?.(preferred);
      } catch {
        // Ignore player API quality errors
      }
      sendIframeCommand('setPlaybackQualityRange', ['hd720', 'hd1080']);
      sendIframeCommand('setPlaybackQuality', [preferred]);
      disableYouTubeCaptions(targetPlayer);
    },
    [sendIframeCommand, disableYouTubeCaptions]
  );

  // Fetch full video duration & clean title from backend meta endpoint
  useEffect(() => {
    let active = true;
    setResolvedTitle(target.title);
    const metaUrl = `/api/youtube/meta?url=${encodeURIComponent(
      target.url || `https://www.youtube.com/watch?v=${target.videoId}`
    )}`;
    void fetch(metaUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { duration?: number; title?: string } | null) => {
        if (!active || !data) return;
        if (typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration >= 5) {
          setFullDurationSec(Math.round(data.duration));
        }
        if (data.title && data.title.trim()) {
          setResolvedTitle(data.title.trim());
        }
      })
      .catch(() => {
        // Fallback to YouTube IFrame player getDuration()
      });
    return () => {
      active = false;
    };
  }, [target.url, target.videoId, target.title]);

  const seekPlayerPreview = useCallback(
    (sec: number, force = false) => {
      const now = Date.now();
      if (!force && now - lastSeekWallMsRef.current < 160) return;
      lastSeekWallMsRef.current = now;
      try {
        ytPlayerRef.current?.seekTo?.(sec, true);
      } catch {
        // Ignore
      }
      sendIframeCommand('seekTo', [sec, true]);
    },
    [sendIframeCommand]
  );

  const updateSegmentById = useCallback(
    (segId: string, nextStart: number, nextLen: number) => {
      setSegments((prev) =>
        prev.map((seg) => {
          if (seg.id !== segId) return seg;
          const clamped = clampYouTubeWindow(nextStart, nextLen, fullDurationSec, MAX_YT_CLIP_SECONDS, 3);
          return { ...seg, startSec: clamped.startSec, endSec: clamped.endSec };
        })
      );
    },
    [fullDurationSec]
  );

  const handleAddSegment = useCallback(() => {
    if (status !== 'idle') return;
    const result = addYouTubeSegment(normalizedSegments, fullDurationSec, MAX_YT_CLIP_SECONDS, 3);
    if (!result) return;
    setSegments(result.segments);
    setActiveSegmentId(result.addedId);
    const added = result.segments.find((s) => s.id === result.addedId);
    if (added) {
      seekPlayerPreview(added.startSec, true);
    }
  }, [status, normalizedSegments, fullDurationSec, seekPlayerPreview]);

  const handleRemoveSegment = useCallback(
    (segId: string) => {
      if (status !== 'idle' || normalizedSegments.length <= 1) return;
      const next = removeYouTubeSegment(normalizedSegments, segId);
      setSegments(next);
      if (activeSegmentId === segId && next[0]) {
        setActiveSegmentId(next[0].id);
        seekPlayerPreview(next[0].startSec, true);
      }
    },
    [status, normalizedSegments, activeSegmentId, seekPlayerPreview]
  );

  const handleTimelinePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, mode: 'window' | 'track', segId?: string) => {
      if (status !== 'idle' || !timelineTrackRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const targetSeg =
        (segId ? normalizedSegments.find((s) => s.id === segId) : activeSegment) ?? activeSegment;
      setActiveSegmentId(targetSeg.id);
      const segLen = Math.max(3, targetSeg.endSec - targetSeg.startSec);
      const rect = timelineTrackRef.current.getBoundingClientRect();

      if (mode === 'track') {
        const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
        const nextStart = computeTimelinePointerStartSec(ratio, segLen, fullDurationSec);
        updateSegmentById(targetSeg.id, nextStart, segLen);
        seekPlayerPreview(nextStart, true);
        timelineDragRef.current = {
          mode: 'window',
          segmentId: targetSeg.id,
          pointerStartX: e.clientX,
          initialStartSec: nextStart,
          segmentLenSec: segLen,
        };
      } else {
        timelineDragRef.current = {
          mode: 'window',
          segmentId: targetSeg.id,
          pointerStartX: e.clientX,
          initialStartSec: targetSeg.startSec,
          segmentLenSec: segLen,
        };
      }
    },
    [status, normalizedSegments, activeSegment, fullDurationSec, updateSegmentById, seekPlayerPreview]
  );

  const handleTimelinePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = timelineDragRef.current;
      if (!drag || !timelineTrackRef.current) return;
      const rect = timelineTrackRef.current.getBoundingClientRect();
      const deltaSec = ((e.clientX - drag.pointerStartX) / Math.max(1, rect.width)) * fullDurationSec;
      const clamped = clampYouTubeWindow(
        drag.initialStartSec + deltaSec,
        drag.segmentLenSec,
        fullDurationSec,
        MAX_YT_CLIP_SECONDS,
        3
      );
      updateSegmentById(drag.segmentId, clamped.startSec, drag.segmentLenSec);
      seekPlayerPreview(clamped.startSec);
    },
    [fullDurationSec, updateSegmentById, seekPlayerPreview]
  );

  const handleTimelinePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!timelineDragRef.current) return;
      timelineDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      seekPlayerPreview(effectiveStartSec, true);
    },
    [effectiveStartSec, seekPlayerPreview]
  );

  const handleClipLengthChange = useCallback(
    (nextLen: number) => {
      if (status !== 'idle') return;
      const cappedLen = Math.max(3, Math.min(maxActiveSegLen, nextLen));
      updateSegmentById(activeSegment.id, activeSegment.startSec, cappedLen);
    },
    [status, maxActiveSegLen, activeSegment, updateSegmentById]
  );

  const cleanupRecordingHandles = useCallback(() => {
    recordingAbortedRef.current = true;
    captureGateRef.current = true;
    setCalibratingFrame(false);
    setSwitchingLabel('');
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (canvasCleanupRef.current) {
      canvasCleanupRef.current();
      canvasCleanupRef.current = null;
    }
    if (displayStreamRef.current) {
      displayStreamRef.current.getTracks().forEach((t) => t.stop());
      displayStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  // Mount YouTube IFrame Player API inside captureRegionRef
  useEffect(() => {
    let active = true;
    ytReadyRef.current = false;
    autoTriggeredRef.current = false;
    setPlayerReady(false);

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (!active || !playerHostRef.current) return;
        playerHostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        playerHostRef.current.appendChild(mountNode);

        ytPlayerRef.current = new YT.Player(mountNode, {
          videoId: target.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            start: Math.floor(target.startSec),
            vq: 'hd720',
            controls: 0,
            modestbranding: 1,
            rel: 0,
            fs: 0,
            cc_load_policy: 0,
            iv_load_policy: 3,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (!active) return;
              ytReadyRef.current = true;
              const playerDur = ev.target.getDuration?.();
              if (typeof playerDur === 'number' && Number.isFinite(playerDur) && playerDur >= 5) {
                setFullDurationSec(Math.round(playerDur));
              }
              enforceCrispHdQuality(ev.target);
              disableYouTubeCaptions(ev.target);
              setPlayerReady(true);
            },
            onStateChange: (ev) => {
              const playerDur = ev.target.getDuration?.();
              if (typeof playerDur === 'number' && Number.isFinite(playerDur) && playerDur >= 5) {
                setFullDurationSec((prev) =>
                  Math.abs(prev - Math.round(playerDur)) > 1 ? Math.round(playerDur) : prev
                );
              }
              if (
                ev.data === YT.PlayerState.PLAYING ||
                ev.data === YT.PlayerState.BUFFERING ||
                ev.data === YT.PlayerState.CUED
              ) {
                enforceCrispHdQuality(ev.target);
                disableYouTubeCaptions(ev.target);
              }
              if (ev.data === YT.PlayerState.PLAYING && ytPlayingResolverRef.current) {
                ytPlayingResolverRef.current();
                ytPlayingResolverRef.current = null;
              }
            },
          },
        });
      })
      .catch(() => {
        if (!active) return;
        setPlayerReady(true);
      });

    return () => {
      active = false;
      cleanupRecordingHandles();
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore teardown errors
      }
      ytPlayerRef.current = null;
    };
  }, [
    target.videoId,
    target.startSec,
    cleanupRecordingHandles,
    enforceCrispHdQuality,
    disableYouTubeCaptions,
  ]);

  const probeServerAudio = useCallback(async () => {
    probeAbortRef.current?.abort();
    const controller = new AbortController();
    probeAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 75_000);
    try {
      const r = await fetch('/api/export/probe-audio', {
        method: 'POST',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          youtubeId: target.videoId,
          clipStartOffset: 0,
          startTime: effectiveStartSec,
          endTime: effectiveEndSec,
        }),
      });
      const data = r.ok
        ? ((await r.json()) as { hasServerAudio?: boolean; authConnected?: boolean })
        : null;
      if (controller.signal.aborted) return;
      setServerAudioReady(Boolean(data?.hasServerAudio));
      setAuthConnected(Boolean(data?.authConnected));
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setServerAudioReady(false);
    } finally {
      window.clearTimeout(timeoutId);
      if (probeAbortRef.current === controller) {
        probeAbortRef.current = null;
      }
    }
  }, [target.videoId, effectiveStartSec, effectiveEndSec]);

  // Silently pre-warm server YouTube audio extraction (debounced while dragging timeline)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void probeServerAudio();
    }, 500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [probeServerAudio]);

  // Clear pending UI timers on unmount
  useEffect(() => {
    return () => {
      if (touchRippleTimerRef.current !== null) {
        window.clearTimeout(touchRippleTimerRef.current);
        touchRippleTimerRef.current = null;
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const stopRecordingNow = useCallback(() => {
    recordingAbortedRef.current = true;
    captureGateRef.current = false;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // Ignore
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      setStatus('finalizing');
      try {
        if (mr.state === 'paused') {
          mr.resume();
        }
      } catch {
        // Ignore
      }
      mr.stop();
    } else {
      cleanupRecordingHandles();
      setStatus('idle');
    }
  }, [cleanupRecordingHandles]);

  /**
   * Synchronously unlocks UNMUTED YouTube media playback inside the user's genuine touch/click
   * gesture so mobile Chrome/Safari keeps YouTube sound audible (never muted) during capture.
   */
  const primeYouTubeGestureSync = useCallback(() => {
    enforceCrispHdQuality();
    disableYouTubeCaptions();
    try {
      ytPlayerRef.current?.unMute?.();
      ytPlayerRef.current?.setVolume?.(100);
      ytPlayerRef.current?.seekTo?.(effectiveStartSec, true);
      ytPlayerRef.current?.playVideo?.();
    } catch {
      // Ignore
    }
    sendIframeCommand('unMute');
    sendIframeCommand('setVolume', [100]);
    sendIframeCommand('seekTo', [effectiveStartSec, true]);
    sendIframeCommand('playVideo');
  }, [effectiveStartSec, sendIframeCommand, enforceCrispHdQuality, disableYouTubeCaptions]);

  const handleTakeClip = useCallback(
    async (opts?: { isAutoAttempt?: boolean; tapPoint?: { xPct: number; yPct: number } }) => {
      if (status !== 'idle') return;
      setCaptureError(null);
      setIsIframeBlocked(false);
      setAwaitingNewTabTap(false);
      setCopiedLink(false);

      if (!opts?.isAutoAttempt) {
        // Immediate tactile touch feedback & synchronous gesture unlock
        setTouchRipple(opts?.tapPoint ?? { xPct: 50, yPct: 50 });
        if (touchRippleTimerRef.current !== null) {
          window.clearTimeout(touchRippleTimerRef.current);
        }
        touchRippleTimerRef.current = window.setTimeout(() => {
          setTouchRipple(null);
          touchRippleTimerRef.current = null;
        }, 340);
        primeYouTubeGestureSync();
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        setCaptureError(
          'Local capture is not supported in this browser. Use Chrome/Edge or Upload video.'
        );
        return;
      }

      setStatus('authorizing');

      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      const promptStartedAt = Date.now();

      let displayStream: MediaStream;
      try {
        const preferredOpts = buildDisplayMediaOptions() as unknown as DisplayMediaStreamOptions;

        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia(preferredOpts);
        } catch (firstErr) {
          const firstName = firstErr instanceof DOMException ? firstErr.name : '';
          if (firstName === 'TypeError' || firstName === 'OverconstrainedError') {
            displayStream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        setStatus('idle');
        try {
          ytPlayerRef.current?.pauseVideo?.();
        } catch {
          // Ignore
        }

        // If this was an automatic retry immediately on new-tab load and browser requires a fresh tap,
        // show a smooth continuation prompt instead of a red error.
        if (opts?.isAutoAttempt) {
          setAwaitingNewTabTap(true);
          return;
        }

        const elapsedMs = Date.now() - promptStartedAt;
        const errName =
          err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
        const errMsg = err instanceof Error ? err.message : String(err ?? '');
        const classified = classifyDisplayCaptureError(errName, errMsg, elapsedMs, inIframe);
        setIsIframeBlocked(classified.kind === 'iframe-blocked');
        setCaptureError(classified.message);
        return;
      }

      displayStreamRef.current = displayStream;
      const videoTrack = displayStream.getVideoTracks()[0];
      if (!videoTrack) {
        cleanupRecordingHandles();
        setStatus('idle');
        setCaptureError('No video track found for recording.');
        return;
      }

      // Strictly capture direct tab/system audio only — NEVER open device microphone
      const capturedAudioTracks: MediaStreamTrack[] = displayStream
        .getAudioTracks()
        .filter((t) => t.readyState === 'live');
      for (const track of capturedAudioTracks) {
        track.enabled = true;
      }
      setAudioSource(capturedAudioTracks.length > 0 ? 'tab' : 'none');
      setStatus('starting');

      const plannedSegments = [...normalizedSegments];
      const isMultiSegment = plannedSegments.length > 1;
      recordingAbortedRef.current = false;
      captureGateRef.current = false;
      recordedSegmentsRef.current = [];

      // Step 1: Strictly crop captured stream to the configured player record frame
      // (Works for BOTH desktop tab capture AND iPhone/Android screen capture!)
      const cropEl = frameCropBoxRef.current || captureRegionRef.current;
      let usingNativeCrop = false;
      const winWithCrop = window as unknown as {
        CropTarget?: { fromElement: (el: Element) => Promise<unknown> };
      };
      const trackWithCrop = videoTrack as unknown as {
        cropTo?: (cropTarget: unknown) => Promise<void>;
      };

      if (
        !isMultiSegment &&
        cropEl &&
        winWithCrop.CropTarget &&
        typeof trackWithCrop.cropTo === 'function'
      ) {
        try {
          const cropTarget = await winWithCrop.CropTarget.fromElement(cropEl);
          await trackWithCrop.cropTo(cropTarget);
          usingNativeCrop = true;
        } catch {
          usingNativeCrop = false;
        }
      }

      let recordStream: MediaStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...capturedAudioTracks,
      ]);

      if ((!usingNativeCrop || isMultiSegment) && cropEl) {
        const trackSettings = videoTrack.getSettings();
        try {
          const hiddenVideo = document.createElement('video');
          hiddenVideo.srcObject = new MediaStream([videoTrack]);
          hiddenVideo.muted = true;
          hiddenVideo.playsInline = true;
          await hiddenVideo.play();

          await new Promise<void>((resolve) => {
            if (hiddenVideo.videoWidth > 0) {
              resolve();
            } else {
              hiddenVideo.onloadedmetadata = () => resolve();
              window.setTimeout(resolve, 700);
            }
          });

          // Wait a tick for `status === 'starting'` layout changes (hiding timeline panel) to settle
          await new Promise((r) => window.setTimeout(r, 90));

          const computeFallbackCrop = (): CaptureCropRect => {
            const r = cropEl.getBoundingClientRect();
            const stageEl = captureRegionRef.current;
            const sr = stageEl ? stageEl.getBoundingClientRect() : null;
            return computeCaptureCropRect({
              videoWidth: hiddenVideo.videoWidth || window.innerWidth,
              videoHeight: hiddenVideo.videoHeight || window.innerHeight,
              viewportWidth: window.innerWidth,
              viewportHeight: window.innerHeight,
              targetRect: {
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              },
              stageRect: sr
                ? { left: sr.left, top: sr.top, width: sr.width, height: sr.height }
                : undefined,
              displaySurface: (trackSettings as { displaySurface?: string }).displaySurface,
              isIosSafari: isIosDevice,
            });
          };

          // Active Optical Frame Calibration: briefly display a pure-magenta target strictly inside
          // `frameCropBoxRef` BEFORE MediaRecorder starts, measure its exact pixel bounds in `hiddenVideo`,
          // then hide it and wait until it clears completely from the video feed.
          let lockedOpticalCrop: CaptureCropRect | null = null;
          let lockedDomRect: DOMRect | null = null;
          const probeCanvas = document.createElement('canvas');
          const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });

          const runOpticalProbe = (expectedAspect: number) => {
            if (!probeCtx || hiddenVideo.readyState < 2 || !hiddenVideo.videoWidth || !hiddenVideo.videoHeight) {
              return null;
            }
            const vw = hiddenVideo.videoWidth;
            const vh = hiddenVideo.videoHeight;
            const maxDim = 360;
            const scale = Math.min(1, maxDim / Math.max(vw, vh));
            const pw = Math.max(32, Math.round(vw * scale));
            const ph = Math.max(32, Math.round(vh * scale));
            if (probeCanvas.width !== pw) probeCanvas.width = pw;
            if (probeCanvas.height !== ph) probeCanvas.height = ph;
            probeCtx.drawImage(hiddenVideo, 0, 0, pw, ph);
            const img = probeCtx.getImageData(0, 0, pw, ph);
            return detectCalibrationBoxFromImageData({
              rgba: img.data,
              probeWidth: pw,
              probeHeight: ph,
              videoWidth: vw,
              videoHeight: vh,
              expectedAspect,
              insetVideoPx: 4,
            });
          };

          if (probeCtx) {
            const preRect = cropEl.getBoundingClientRect();
            const expectedAspect = preRect.width / Math.max(1, preRect.height);
            setCalibratingFrame(true);

            let bestMatch: ReturnType<typeof runOpticalProbe> = null;
            let stableHits = 0;
            const calStart = Date.now();
            while (Date.now() - calStart < 950 && displayStreamRef.current) {
              await new Promise((r) => window.setTimeout(r, 45));
              const detected = runOpticalProbe(expectedAspect);
              if (detected) {
                if (
                  bestMatch &&
                  Math.abs(detected.crop.sx - bestMatch.crop.sx) <= 10 &&
                  Math.abs(detected.crop.sy - bestMatch.crop.sy) <= 10 &&
                  Math.abs(detected.crop.sw - bestMatch.crop.sw) <= 12 &&
                  Math.abs(detected.crop.sh - bestMatch.crop.sh) <= 12
                ) {
                  stableHits += 1;
                } else {
                  stableHits = 1;
                }
                if (!bestMatch || detected.confidence >= bestMatch.confidence) {
                  bestMatch = detected;
                }
                if (stableHits >= 2) break;
              }
            }

            if (bestMatch) {
              lockedOpticalCrop = bestMatch.crop;
              lockedDomRect = cropEl.getBoundingClientRect();
            }

            // Hide calibration overlay and wait until ZERO magenta target frames remain in `hiddenVideo`
            setCalibratingFrame(false);
            const clearStart = Date.now();
            while (Date.now() - clearStart < 550 && displayStreamRef.current) {
              await new Promise((r) => window.setTimeout(r, 40));
              if (!runOpticalProbe(expectedAspect)) {
                break;
              }
            }
            await new Promise((r) => window.setTimeout(r, 60));
          }
          probeCanvas.width = 0;
          probeCanvas.height = 0;

          const getLiveCrop = (): CaptureCropRect => {
            if (lockedOpticalCrop && lockedDomRect) {
              const cur = cropEl.getBoundingClientRect();
              const vw = hiddenVideo.videoWidth || window.innerWidth;
              const vh = hiddenVideo.videoHeight || window.innerHeight;
              const pxScaleX = lockedOpticalCrop.sw / Math.max(1, lockedDomRect.width);
              const pxScaleY = lockedOpticalCrop.sh / Math.max(1, lockedDomRect.height);
              const dx = Math.round((cur.left - lockedDomRect.left) * pxScaleX);
              const dy = Math.round((cur.top - lockedDomRect.top) * pxScaleY);
              const sx = Math.max(0, Math.min(vw - 2, lockedOpticalCrop.sx + dx));
              const sy = Math.max(0, Math.min(vh - 2, lockedOpticalCrop.sy + dy));
              const sw = Math.max(2, Math.min(vw - sx, lockedOpticalCrop.sw));
              const sh = Math.max(2, Math.min(vh - sy, lockedOpticalCrop.sh));
              return {
                sx,
                sy,
                sw,
                sh,
                outWidth: Math.max(2, sw % 2 === 0 ? sw : sw - 1),
                outHeight: Math.max(2, sh % 2 === 0 ? sh : sh - 1),
              };
            }
            return computeFallbackCrop();
          };

          const initialCrop = getLiveCrop();
          const minShortSide = 720;
          const shortSide = Math.min(initialCrop.outWidth, initialCrop.outHeight);
          const qualityScale =
            shortSide > 0 && shortSide < minShortSide
              ? Math.min(2, minShortSide / shortSide)
              : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(2, Math.round((initialCrop.outWidth * qualityScale) / 2) * 2);
          canvas.height = Math.max(2, Math.round((initialCrop.outHeight * qualityScale) / 2) * 2);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
          }

          if (ctx) {
            const drawSingleFrame = () => {
              // Strictly gate drawing during segment switches so ZERO YouTube UI/title frames enter canvas
              if (!captureGateRef.current) return;
              if (hiddenVideo.readyState >= 2) {
                const live = getLiveCrop();
                ctx.drawImage(
                  hiddenVideo,
                  live.sx,
                  live.sy,
                  live.sw,
                  live.sh,
                  0,
                  0,
                  canvas.width,
                  canvas.height
                );
              }
            };
            let rafId = 0;
            const drawLoop = () => {
              drawSingleFrame();
              rafId = window.requestAnimationFrame(drawLoop);
            };
            rafId = window.requestAnimationFrame(drawLoop);

            const canvasStream = canvas.captureStream(30);
            recordStream = new MediaStream([
              ...canvasStream.getVideoTracks(),
              ...capturedAudioTracks,
            ]);
            canvasCleanupRef.current = () => {
              window.cancelAnimationFrame(rafId);
              canvasStream.getTracks().forEach((t) => t.stop());
              hiddenVideo.pause();
              hiddenVideo.srcObject = null;
              canvas.width = 0;
              canvas.height = 0;
            };
          }
        } catch {
          setCalibratingFrame(false);
          recordStream = displayStream;
        }
      }

      // Helper: wait until YouTube player enters PLAYING state
      const waitForStatePlaying = (timeoutMs: number) =>
        new Promise<boolean>((resolve) => {
          try {
            const st = ytPlayerRef.current?.getPlayerState?.();
            if (st === window.YT?.PlayerState.PLAYING) {
              resolve(true);
              return;
            }
          } catch {
            // Continue waiting
          }
          let settled = false;
          const timer = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            ytPlayingResolverRef.current = null;
            resolve(false);
          }, timeoutMs);

          ytPlayingResolverRef.current = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            ytPlayingResolverRef.current = null;
            resolve(true);
          };
        });

      /**
       * Seeks with a ~3.2s clean pre-roll while recording & canvas gate are PAUSED so
       * YouTube's title bar, channel avatar, buffering spinner, and bottom HUD completely
       * auto-hide BEFORE the target segment starts — ensuring zero YouTube UI leaks!
       */
      const prepareCleanSegmentStart = async (
        targetStartSec: number,
        isSwitch: boolean
      ): Promise<number> => {
        captureGateRef.current = false;
        for (const t of capturedAudioTracks) {
          t.enabled = false;
        }
        disableYouTubeCaptions();

        const preRoll = computeCleanSwitchPreRoll(targetStartSec, 3.2);
        const seekTarget = isSwitch || targetStartSec >= 3.2 ? preRoll.seekToSec : targetStartSec;

        try {
          // Mute YouTube during clean switch pre-roll so pre-roll audio doesn't disturb user
          if (isSwitch) ytPlayerRef.current?.mute?.();
          else {
            ytPlayerRef.current?.unMute?.();
            ytPlayerRef.current?.setVolume?.(100);
          }
          ytPlayerRef.current?.seekTo?.(seekTarget, true);
          ytPlayerRef.current?.playVideo?.();
        } catch {
          // Fallback below
        }
        sendIframeCommand(isSwitch ? 'mute' : 'unMute');
        if (!isSwitch) sendIframeCommand('setVolume', [100]);
        sendIframeCommand('seekTo', [seekTarget, true]);
        sendIframeCommand('playVideo');

        let started = await waitForStatePlaying(2600);
        if (!started && displayStreamRef.current && !recordingAbortedRef.current) {
          try {
            ytPlayerRef.current?.mute?.();
            ytPlayerRef.current?.playVideo?.();
          } catch {
            // Ignore
          }
          sendIframeCommand('mute');
          sendIframeCommand('playVideo');
          started = await waitForStatePlaying(1200);
        }

        // Let YouTube play through the pre-roll window until targetStartSec so all YouTube HUD fades out
        if (targetStartSec - seekTarget >= 0.4) {
          const maxWaitMs = Math.min(7000, Math.round((targetStartSec - seekTarget) * 1650 + 2000));
          const waitBegin = Date.now();
          while (
            Date.now() - waitBegin < maxWaitMs &&
            displayStreamRef.current &&
            !recordingAbortedRef.current
          ) {
            const cur = ytPlayerRef.current?.getCurrentTime?.();
            const st = ytPlayerRef.current?.getPlayerState?.();
            if (
              typeof cur === 'number' &&
              Number.isFinite(cur) &&
              cur >= targetStartSec - 0.08 &&
              st === window.YT?.PlayerState.PLAYING
            ) {
              break;
            }
            await new Promise((r) => window.setTimeout(r, 45));
          }
        } else if (preRoll.extraHudFadeMs > 0 && isSwitch) {
          // Segment starts near 0:00 — allow brief settle for HUD fade
          await new Promise((r) => window.setTimeout(r, Math.min(1800, preRoll.extraHudFadeMs)));
        }

        // Unmute & re-enable audio tracks right at clean segment entry
        disableYouTubeCaptions();
        try {
          ytPlayerRef.current?.unMute?.();
          ytPlayerRef.current?.setVolume?.(100);
        } catch {
          // Ignore
        }
        sendIframeCommand('unMute');
        sendIframeCommand('setVolume', [100]);
        for (const t of capturedAudioTracks) {
          t.enabled = true;
        }
        captureGateRef.current = true;

        let exactStart = targetStartSec;
        try {
          const curYt = ytPlayerRef.current?.getCurrentTime?.();
          if (
            typeof curYt === 'number' &&
            Number.isFinite(curYt) &&
            Math.abs(curYt - targetStartSec) <= 2.5
          ) {
            exactStart = Math.round(curYt * 100) / 100;
          }
        } catch {
          // Fallback
        }
        return exactStart;
      };

      // Prepare Segment 0 with clean HUD-free pre-roll
      setActiveRecSegIndex(0);
      setSwitchingLabel(
        isMultiSegment
          ? `Preparing Segment 1/${plannedSegments.length} (hiding YouTube UI)...`
          : `Starting cleanly from ${formatTimecode(plannedSegments[0].startSec, false)} (hiding YouTube UI)...`
      );
      const firstExactStart = await prepareCleanSegmentStart(plannedSegments[0].startSec, false);

      setTouchRipple(null);
      if (!displayStreamRef.current || recordingAbortedRef.current) {
        return;
      }

      // Step 3: Start MediaRecorder strictly for the chosen segment(s)
      const mimeCandidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1.4d401f,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
          : undefined;

      chunksRef.current = [];
      let recorder: MediaRecorder;
      try {
        if (supportedMime) {
          try {
            recorder = new MediaRecorder(recordStream, {
              mimeType: supportedMime,
              videoBitsPerSecond: 4_200_000,
              ...(capturedAudioTracks.length > 0 ? { audioBitsPerSecond: 128_000 } : {}),
            });
          } catch {
            recorder = new MediaRecorder(recordStream);
          }
        } else {
          recorder = new MediaRecorder(recordStream);
        }
      } catch {
        cleanupRecordingHandles();
        setStatus('idle');
        setCaptureError('Video recorder is not supported in this browser.');
        return;
      }

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const actualMime = recorder.mimeType || supportedMime || 'video/webm';
        const recordedBlob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];
        const hasCapturedAudio = capturedAudioTracks.some((t) => t.readyState === 'live');
        const startOffset = actualRecordStartSecRef.current;
        const recDur = Math.max(1, recordedElapsedSecRef.current || totalSelectedDurationSec);
        const capturedSegs =
          recordedSegmentsRef.current.length > 0
            ? [...recordedSegmentsRef.current]
            : [{ startSec: startOffset, endSec: Math.round((startOffset + recDur) * 100) / 100 }];
        cleanupRecordingHandles();

        if (recordedBlob.size < 2000) {
          setStatus('idle');
          setCaptureError('Recording was empty or too short. Please try again.');
          return;
        }

        const safeFileSlug = target.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
        const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
        const recordedFile = new File([recordedBlob], `yt-${safeFileSlug}.${ext}`, {
          type: actualMime,
        });
        void onClipRecorded(recordedFile, resolvedTitle || target.title, frameMode, {
          youtubeVideoId: target.videoId,
          startSec: capturedSegs[0].startSec,
          endSec: capturedSegs[capturedSegs.length - 1].endSec,
          hasCapturedAudio,
          ...(capturedSegs.length > 1 ? { segments: capturedSegs } : {}),
        });
      };

      videoTrack.onended = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          stopRecordingNow();
        }
      };

      actualRecordStartSecRef.current = firstExactStart;
      recordedElapsedSecRef.current = 0;
      setElapsedSec(0);
      setSwitchingLabel('');
      setStatus('recording');
      recorder.start(250);

      // Run sequential multi-segment recording loop with clean paused switches
      const runMultiSegmentLoop = async () => {
        let cumulativeRecordedSec = 0;
        let currentExactStart = firstExactStart;

        for (let segIdx = 0; segIdx < plannedSegments.length; segIdx++) {
          if (recordingAbortedRef.current || !displayStreamRef.current) break;
          const seg = plannedSegments[segIdx];
          const segDur = Math.max(1, seg.endSec - seg.startSec);
          setActiveRecSegIndex(segIdx);

          if (segIdx > 0) {
            // Pause recorder & freeze capture canvas gate so zero YouTube UI frames enter the recording!
            captureGateRef.current = false;
            try {
              if (recorder.state === 'recording') {
                recorder.pause();
              }
            } catch {
              // Ignore pause error
            }
            setStatus('switching');
            setSwitchingLabel(
              `Switching cleanly to Segment ${segIdx + 1}/${plannedSegments.length} (hiding YouTube UI)...`
            );

            currentExactStart = await prepareCleanSegmentStart(seg.startSec, true);
            if (recordingAbortedRef.current || !displayStreamRef.current) break;

            setSwitchingLabel('');
            setStatus('recording');
            try {
              if (recorder.state === 'paused') {
                recorder.resume();
              }
            } catch {
              // Ignore resume error
            }
          }

          // Record this segment for its exact duration
          const segStartWall = Date.now();
          let segElapsed = 0;
          await new Promise<void>((resolve) => {
            if (timerRef.current !== null) {
              window.clearInterval(timerRef.current);
            }
            timerRef.current = window.setInterval(() => {
              if (recordingAbortedRef.current || !displayStreamRef.current) {
                if (timerRef.current !== null) {
                  window.clearInterval(timerRef.current);
                  timerRef.current = null;
                }
                resolve();
                return;
              }
              segElapsed = (Date.now() - segStartWall) / 1000;
              const totalSoFar = cumulativeRecordedSec + Math.min(segDur, segElapsed);
              recordedElapsedSecRef.current = totalSoFar;
              setElapsedSec(Math.min(totalSelectedDurationSec, totalSoFar));

              if (segElapsed >= segDur) {
                if (timerRef.current !== null) {
                  window.clearInterval(timerRef.current);
                  timerRef.current = null;
                }
                resolve();
              }
            }, 80);
          });

          const actualCapturedDur = Math.max(0.5, Math.min(segDur, segElapsed));
          recordedSegmentsRef.current.push({
            startSec: currentExactStart,
            endSec: Math.round((currentExactStart + actualCapturedDur) * 100) / 100,
          });
          cumulativeRecordedSec += actualCapturedDur;
        }

        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          stopRecordingNow();
        }
      };

      void runMultiSegmentLoop();
    },
    [
      status,
      frameMode,
      normalizedSegments,
      totalSelectedDurationSec,
      isIosDevice,
      resolvedTitle,
      target.videoId,
      target.title,
      primeYouTubeGestureSync,
      disableYouTubeCaptions,
      sendIframeCommand,
      cleanupRecordingHandles,
      stopRecordingNow,
      onClipRecorded,
    ]
  );

  // When opened via "Otvori u novom tabu" (&auto=1), automatically cue and repeat Take clip!
  useEffect(() => {
    if (!target.autoStart || !playerReady || autoTriggeredRef.current || status !== 'idle') return;
    autoTriggeredRef.current = true;
    try {
      ytPlayerRef.current?.seekTo?.(effectiveStartSec, true);
    } catch {
      // Ignore
    }
    const timer = window.setTimeout(() => {
      void handleTakeClip({ isAutoAttempt: true });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [target.autoStart, effectiveStartSec, playerReady, status, handleTakeClip]);

  const handleTouchOverlayTrigger = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const yPct = Math.max(8, Math.min(92, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    void handleTakeClip({ tapPoint: { xPct, yPct } });
  };

  const progressPct = Math.min(100, Math.round((elapsedSec / Math.max(1, durationSec)) * 100));
  const hideGuidesForCleanCapture =
    status === 'recording' || status === 'starting' || status === 'switching';

  return (
    <div
      data-testid="yt-capture-screen"
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#F5F5F7] text-[#1D1D1F]"
    >
      {/* Top Minimal Header */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-black/[0.06] bg-white/85 px-3 backdrop-blur-xl sm:px-5">
        <button
          type="button"
          disabled={status === 'recording' || status === 'switching' || status === 'finalizing'}
          onClick={() => {
            cleanupRecordingHandles();
            onCancel();
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div className="min-w-0 px-3 text-center">
          <p className="truncate font-ui text-xs font-bold text-[#1D1D1F] sm:text-sm">
            {resolvedTitle}
          </p>
          <p className="font-mono-tabular text-[11px] text-[#6E6E73]">
            {normalizedSegments.length > 1
              ? `${normalizedSegments.length} segments · ${formatTimecode(durationSec, false)} total`
              : `${formatTimecode(effectiveStartSec, false)} – ${formatTimecode(effectiveEndSec, false)} · ${formatTimecode(durationSec, false)}`}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={status === 'recording' || status === 'switching' || status === 'finalizing'}
            onClick={() => setSyncModalOpen(true)}
            data-testid="yt-header-audio-sync-btn"
            aria-label={
              serverAudioReady || authConnected
                ? 'YouTube Audio Sync active'
                : 'Configure YouTube Audio Sync'
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
              serverAudioReady || authConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/15'
                : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {serverAudioReady || authConnected ? 'Audio Sync ON' : 'Audio Sync'}
            </span>
          </button>
          <ClipStudioLogo size={28} />
        </div>
      </header>

      {/* Center Clean YouTube Frame-Record Stage */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-3 py-3 sm:px-6">
        <div className="flex w-full max-w-[min(46rem,calc(40dvh*16/9))] flex-col items-center">
          {/* In-Webapp Record Frame Picker above the player (visually hidden during capture while preserving vertical layout) */}
          <div
            data-testid="yt-frame-selector"
            role="radiogroup"
            aria-label="Select capture frame inside player"
            className={`mb-2.5 flex flex-wrap items-center justify-center gap-1.5 transition-opacity duration-150 ${
              hideGuidesForCleanCapture ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
          >
            {FRAME_MODE_OPTIONS.map((opt) => {
              const selected = frameMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={status !== 'idle'}
                  data-testid={`yt-frame-opt-${opt.id}`}
                  onClick={() => setFrameMode(opt.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-all touch-manipulation cursor-pointer disabled:opacity-50 ${
                    selected
                      ? 'border-[#0071E3] bg-[#0071E3] text-white shadow-sm'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#EBEBF0]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`block rounded-[2px] border-[1.5px] ${opt.glyphClass} ${
                      selected ? 'border-white' : 'border-[#1D1D1F]/70'
                    }`}
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* YouTube Player Stage with Exact In-Player Frame Crop Box */}
          <div
            ref={captureRegionRef}
            data-testid="yt-capture-stage"
            className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-black/15"
          >
            <div ref={playerHostRef} className="h-full w-full" />

            {/* Exact Frame Record Target Box inside the player (guides hide during recording so frame stays 100% clean) */}
            <div
              ref={frameCropBoxRef}
              data-testid="yt-frame-record-box"
              className={`pointer-events-none absolute z-[5] transition-all duration-200 ${activeFrameSpec.boxClass} ${
                !hideGuidesForCleanCapture && frameMode !== '16:9'
                  ? 'border-2 border-[#0A84FF] shadow-[0_0_0_9999px_rgba(0,0,0,0.48)]'
                  : ''
              }`}
            >
              {calibratingFrame && (
                <div
                  data-testid="yt-optical-calibration-target"
                  aria-hidden="true"
                  className="absolute inset-0 z-[35] bg-[#FF00FF]"
                />
              )}
              {!hideGuidesForCleanCapture && frameMode !== '16:9' && (
                <span className="absolute left-1.5 top-1.5 rounded-md bg-[#0A84FF] px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-white shadow-sm">
                  {frameMode}
                </span>
              )}
            </div>

            {/* Optimized Touch-Click Overlay aligned over the YouTube player center */}
            {status === 'idle' && playerReady && (
              <button
                type="button"
                data-testid="yt-center-autoclick"
                aria-label="Tap to start video and record selected frame"
                title="Tap video center or Take clip to record the selected frame"
                onPointerUp={handleTouchOverlayTrigger}
                className="absolute inset-0 z-10 flex items-center justify-center bg-transparent touch-manipulation select-none cursor-pointer focus:outline-none"
              >
                <span className="sr-only">Take clip</span>
              </button>
            )}

            {/* Instant tactile touch ripple at the exact tap location (clears before recording) */}
            {touchRipple && status !== 'recording' && status !== 'switching' && (
              <div
                data-testid="yt-autoclick-pulse"
                aria-hidden="true"
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${touchRipple.xPct}%`, top: `${touchRipple.yPct}%` }}
              >
                <span className="block h-14 w-14 animate-ping rounded-full bg-[#0A84FF]/55" />
              </div>
            )}

            {!playerReady && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0E0E11] text-white">
                <ClipStudioLogo size={42} />
                <span className="text-xs font-medium text-white/75">
                  Loading YouTube video...
                </span>
              </div>
            )}
          </div>

          {/* Full-Video Multi-Segment Timeline + Add Segment + Duration Slider */}
          {status === 'idle' && (
            <div
              data-testid="yt-full-timeline-panel"
              className="mt-3.5 w-full rounded-2xl border border-black/[0.08] bg-white/95 p-3 shadow-xs backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1D1D1F]">
                    <Scissors className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>
                      {normalizedSegments.length > 1
                        ? `Recording ${normalizedSegments.length} segments`
                        : 'Clip window on full video'}
                    </span>
                  </span>
                  <button
                    type="button"
                    data-testid="yt-add-segment-btn"
                    disabled={!canAddSegment}
                    onClick={handleAddSegment}
                    title="Add another part of this YouTube video to record seamlessly"
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-[#0071E3]/10 px-2.5 text-[10px] font-bold text-[#0071E3] transition-colors hover:bg-[#0071E3]/18 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add segment</span>
                  </button>
                </div>

                <span className="font-mono-tabular font-semibold text-[#0071E3]">
                  Total: {formatTimecode(durationSec, false)}
                  <span className="ml-1 text-[#86868B]">
                    / {formatTimecode(fullDurationSec, false)}
                  </span>
                </span>
              </div>

              {/* Draggable Full-Video Timeline Track showing ALL selected segments */}
              <div
                ref={timelineTrackRef}
                data-testid="yt-full-timeline"
                onPointerDown={(e) => handleTimelinePointerDown(e, 'track')}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                className="relative mt-2.5 h-10 w-full cursor-pointer select-none overflow-hidden rounded-xl border border-black/[0.07] bg-[#F2F2F7] touch-none"
                aria-label="Full video clip segments timeline"
              >
                {/* Subtle timeline tick ruler */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 flex h-full items-end justify-between px-2 pb-1 opacity-35"
                >
                  {Array.from({ length: 17 }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-px rounded-full bg-[#1D1D1F] ${
                        idx % 4 === 0 ? 'h-3' : 'h-1.5'
                      }`}
                    />
                  ))}
                </div>

                {/* All Highlighted Draggable Clip Selection Segments */}
                {normalizedSegments.map((seg, idx) => {
                  const isActiveSeg = seg.id === activeSegment.id;
                  const segDur = Math.max(1, seg.endSec - seg.startSec);
                  const palette = SEGMENT_CHIP_COLORS[idx % SEGMENT_CHIP_COLORS.length];
                  return (
                    <div
                      key={seg.id}
                      data-testid={isActiveSeg ? 'yt-timeline-window' : `yt-timeline-seg-${idx}`}
                      onPointerDown={(e) => handleTimelinePointerDown(e, 'window', seg.id)}
                      onPointerMove={handleTimelinePointerMove}
                      onPointerUp={handleTimelinePointerUp}
                      onPointerCancel={handleTimelinePointerUp}
                      style={{
                        left: `${(seg.startSec / Math.max(1, fullDurationSec)) * 100}%`,
                        width: `${Math.max(3, (segDur / Math.max(1, fullDurationSec)) * 100)}%`,
                        zIndex: isActiveSeg ? 20 : 10 + idx,
                      }}
                      className={`absolute inset-y-0.5 flex cursor-grab items-center justify-center rounded-lg border-2 shadow-xs active:cursor-grabbing ${palette.border} ${palette.bg} ${
                        isActiveSeg ? 'ring-2 ring-[#0071E3]/35' : 'opacity-85 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`pointer-events-none truncate rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-white shadow-xs ${palette.badge}`}
                      >
                        {normalizedSegments.length > 1
                          ? `#${idx + 1}`
                          : formatTimecode(segDur, false)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Segment Selector Chips (always shown when >1 segment so user can jump, edit length, or remove) */}
              {normalizedSegments.length > 1 && (
                <div
                  data-testid="yt-segments-list"
                  className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 apple-scroll"
                >
                  {normalizedSegments.map((seg, idx) => {
                    const isActiveSeg = seg.id === activeSegment.id;
                    const palette = SEGMENT_CHIP_COLORS[idx % SEGMENT_CHIP_COLORS.length];
                    return (
                      <div
                        key={seg.id}
                        data-testid={`yt-segment-chip-${idx}`}
                        className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border pl-2 pr-1 text-[10px] font-semibold transition-all ${
                          isActiveSeg
                            ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                            : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSegmentId(seg.id);
                            seekPlayerPreview(seg.startSec, true);
                          }}
                          className="inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                          <span>#{idx + 1}</span>
                          <span className="font-mono-tabular">
                            {formatTimecode(seg.startSec, false)}–{formatTimecode(seg.endSec, false)}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid={`yt-remove-segment-${idx}`}
                          aria-label={`Remove segment ${idx + 1}`}
                          onClick={() => handleRemoveSegment(seg.id)}
                          className="flex h-5 w-5 items-center justify-center rounded-full text-[#6E6E73] hover:bg-black/10 hover:text-[#DC2626] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Active Segment Length Slider + Quick Presets */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-[170px] flex-1 items-center gap-2.5">
                  <label
                    htmlFor="yt-clip-len-slider"
                    className="shrink-0 text-[11px] font-semibold text-[#6E6E73]"
                  >
                    {normalizedSegments.length > 1
                      ? `Seg #${normalizedSegments.findIndex((s) => s.id === activeSegment.id) + 1} length`
                      : 'Clip length'}
                  </label>
                  <input
                    id="yt-clip-len-slider"
                    data-testid="yt-clip-length-slider"
                    type="range"
                    min={3}
                    max={maxActiveSegLen}
                    step={1}
                    value={Math.round(activeSegLenSec)}
                    onChange={(e) => handleClipLengthChange(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-[#0071E3]"
                  />
                  <span className="w-11 shrink-0 text-right font-mono-tabular text-[11px] font-bold text-[#1D1D1F]">
                    {formatTimecode(activeSegLenSec, false)}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {[10, 15, 30, 60, 120]
                    .filter((sec) => sec <= maxActiveSegLen || sec === 10)
                    .map((sec) => {
                      const active = Math.abs(activeSegLenSec - sec) < 1;
                      const label = sec >= 60 ? `${sec / 60}m` : `${sec}s`;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => handleClipLengthChange(sec)}
                          className={`rounded-lg px-2 py-1 font-mono-tabular text-[10px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0071E3] text-white'
                              : 'bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8E8ED] hover:text-[#1D1D1F]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {/* Controls Below Capture Frame — generous spacing & stable height keep crop 100% clean */}
          <div className="mt-4 flex min-h-[168px] w-full max-w-md flex-col items-center justify-start text-center">
            {status === 'recording' || status === 'switching' ? (
              <div data-testid="yt-recording-indicator" className="w-full">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span
                    className={`inline-flex items-center gap-2 ${
                      status === 'switching' ? 'text-[#0071E3]' : 'text-[#DC2626]'
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 animate-pulse rounded-full ${
                        status === 'switching' ? 'bg-[#0071E3]' : 'bg-[#FF3B30]'
                      }`}
                    />
                    <span>
                      {status === 'switching'
                        ? switchingLabel || `Switching cleanly to Segment ${activeRecSegIndex + 1}/${normalizedSegments.length}...`
                        : normalizedSegments.length > 1
                        ? `Recording Seg ${activeRecSegIndex + 1}/${normalizedSegments.length} (${frameMode})`
                        : `Recording (${frameMode}) ${formatTimecode(effectiveStartSec + elapsedSec, false)} → ${formatTimecode(effectiveEndSec, false)}`}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    Remaining: {formatTimecode(Math.max(0, durationSec - elapsedSec), false)}
                  </span>
                </div>
                <p className="mt-1 text-left text-[10px] font-medium text-[#6E6E73]">
                  {status === 'switching'
                    ? 'Capture paused during jump — YouTube title & UI auto-hide before recording resumes'
                    : audioSource === 'tab'
                    ? 'Audio: recording direct YouTube tab audio (microphone off)'
                    : serverAudioReady
                    ? 'Audio: microphone off — syncing clean YouTube audio automatically'
                    : 'Audio: no tab audio provided by browser — video-only capture'}
                </p>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#0071E3] transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <button
                  type="button"
                  onClick={stopRecordingNow}
                  className="mt-3.5 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#1D1D1F] px-6 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] touch-manipulation cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop & send to ClipStudio</span>
                </button>
              </div>
            ) : status === 'authorizing' || status === 'starting' || status === 'finalizing' ? (
              <div className="flex flex-col items-center gap-2">
                <ClipStudioLogo size={38} />
                <p className="text-xs font-semibold text-[#1D1D1F]">
                  {status === 'authorizing'
                    ? 'Confirm browser permission — only the selected player frame is recorded...'
                    : status === 'starting'
                    ? switchingLabel ||
                      `Starting playback cleanly from ${formatTimecode(normalizedSegments[0].startSec, false)} in ${frameMode} frame...`
                    : 'Finalizing recording and converting to MP4...'}
                </p>
              </div>
            ) : (
              <>
                {awaitingNewTabTap && (
                  <p
                    data-testid="yt-autostart-banner"
                    className="mb-2.5 rounded-full bg-[#0071E3]/10 px-3.5 py-1.5 text-[11px] font-semibold text-[#0071E3]"
                  >
                    New tab ready — tap Take clip or the video center to continue
                  </p>
                )}

                <button
                  type="button"
                  data-testid="take-clip-button"
                  onClick={() => void handleTakeClip()}
                  className={`inline-flex h-12 min-w-[210px] items-center justify-center gap-2.5 rounded-full bg-[#0071E3] px-8 text-sm font-semibold text-white shadow-lg shadow-[#0071E3]/25 transition-all hover:bg-[#0077ED] active:scale-[0.97] touch-manipulation cursor-pointer ${
                    awaitingNewTabTap ? 'ring-4 ring-[#0071E3]/30' : ''
                  }`}
                >
                  <Circle className="h-3.5 w-3.5 fill-[#FF453A] text-[#FF453A]" />
                  <span>
                    {normalizedSegments.length > 1
                      ? `Record ${normalizedSegments.length} segments`
                      : 'Take clip'}
                  </span>
                </button>

                <p className="mt-2 text-[11px] leading-relaxed text-[#6E6E73]">
                  Captures only the{' '}
                  <strong className="text-[#1D1D1F]">{frameMode} frame</strong> with YouTube titles & UI hidden ·{' '}
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {normalizedSegments.length > 1
                      ? `${normalizedSegments.length} parts (${formatTimecode(durationSec, false)})`
                      : `${formatTimecode(effectiveStartSec, false)} – ${formatTimecode(effectiveEndSec, false)}`}
                  </span>
                </p>

                {serverAudioReady === true ? (
                  <div
                    data-testid="yt-audio-capture-ready"
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/[0.09] px-3 py-1.5 text-[11px] font-semibold text-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>YouTube Audio Sync active — sound included automatically</span>
                  </div>
                ) : serverAudioReady === false ? (
                  <div
                    data-testid="yt-audio-capture-tip"
                    className="mt-2.5 flex w-full max-w-sm flex-col items-center gap-2 rounded-2xl border border-[#0071E3]/20 bg-[#0071E3]/[0.06] px-3.5 py-2.5 text-[11px] leading-snug text-[#1D1D1F]"
                  >
                    <p className="text-[#424245]">
                      {isIosDevice
                        ? 'Link your YouTube device once (10s) so your iPhone recording automatically includes original YouTube sound.'
                        : 'Link YouTube Audio Sync once (10s) for guaranteed sound, or check "Also share tab audio" in Chrome.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSyncModalOpen(true)}
                      data-testid="yt-connect-audio-btn"
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0077ED] cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        {authConnected ? 'Check YouTube Audio Sync' : 'Connect YouTube Audio (1-time)'}
                      </span>
                    </button>
                  </div>
                ) : null}
              </>
            )}

            {captureError && (
              <div
                role="alert"
                data-testid="yt-capture-error"
                className="mt-3 w-full rounded-2xl border border-red-500/20 bg-red-500/[0.08] p-3 text-left text-xs text-[#B91C1C]"
              >
                <p className="font-medium leading-relaxed">{captureError}</p>
                {isIframeBlocked && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <a
                      href={standaloneUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="yt-open-standalone-link"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0077ED]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open & continue in new tab</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(standaloneUrl).then(() => {
                          setCopiedLink(true);
                          if (copiedTimerRef.current !== null) {
                            window.clearTimeout(copiedTimerRef.current);
                          }
                          copiedTimerRef.current = window.setTimeout(() => {
                            setCopiedLink(false);
                            copiedTimerRef.current = null;
                          }, 2000);
                        });
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-[#1D1D1F] shadow-xs hover:bg-[#F5F5F7] cursor-pointer"
                    >
                      {copiedLink ? (
                        <Check className="h-3.5 w-3.5 text-[#30D158]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#6E6E73]" />
                      )}
                      <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onCancel}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/80 px-3 text-xs font-semibold text-[#6E6E73] hover:bg-white hover:text-[#1D1D1F] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#0071E3]" />
                      <span>Upload video</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <YouTubeAudioSyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        onConnected={probeServerAudio}
        onDisconnected={probeServerAudio}
      />
    </div>
  );
};

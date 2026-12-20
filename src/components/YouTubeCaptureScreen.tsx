import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  Scissors,
  Server,
  ShieldCheck,
  Volume2,
  X,
} from 'lucide-react';
import type { AutoClipFitMode, VideoSource } from '../types/studio';
import {
  type CaptureFrameMode,
  MAX_YT_CLIP_SECONDS,
  type YouTubeRecordSegment,
  addYouTubeSegment,
  clampYouTubeWindow,
  computeTimelinePointerStartSec,
  formatTimecode,
  getTotalSegmentsDuration,
  normalizeYouTubeSegments,
  removeYouTubeSegment,
} from '../utils/youtube';
import { ClipStudioLogo } from './ClipStudioLogo';
import { YouTubeAudioSyncModal } from './YouTubeAudioSyncModal';

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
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
      };
    }
  ) => YouTubePlayerInstance;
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
      reject(new Error('YouTube preview player timed out.'));
    }, 10000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (prevReady) prevReady();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube player unavailable.'));
      }
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error('Failed to load YouTube preview script.'));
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
  authToken?: string | null;
  onCancel: () => void;
  onVpsClipReady: (source: VideoSource, frameMode: CaptureFrameMode, jobId?: string) => void;
}

type VpsCaptureStatus = 'idle' | 'processing';

const SEGMENT_CHIP_COLORS = [
  { border: 'border-[#0071E3]', bg: 'bg-[#0071E3]/22', badge: 'bg-[#0071E3]', dot: 'bg-[#0071E3]' },
  { border: 'border-[#8B5CF6]', bg: 'bg-[#8B5CF6]/22', badge: 'bg-[#8B5CF6]', dot: 'bg-[#8B5CF6]' },
  { border: 'border-[#10B981]', bg: 'bg-[#10B981]/22', badge: 'bg-[#10B981]', dot: 'bg-[#10B981]' },
  { border: 'border-[#F59E0B]', bg: 'bg-[#F59E0B]/22', badge: 'bg-[#F59E0B]', dot: 'bg-[#F59E0B]' },
  { border: 'border-[#EC4899]', bg: 'bg-[#EC4899]/22', badge: 'bg-[#EC4899]', dot: 'bg-[#EC4899]' },
];

export const YouTubeCaptureScreen: React.FC<YouTubeCaptureScreenProps> = ({
  target,
  authToken,
  onCancel,
  onVpsClipReady,
}) => {
  const playerHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const timelineDragRef = useRef<{
    mode: 'window' | 'track';
    segmentId: string;
    pointerStartX: number;
    initialStartSec: number;
    segmentLenSec: number;
  } | null>(null);
  const lastSeekWallMsRef = useRef<number>(0);
  const pollTimerRef = useRef<number | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const unmountedRef = useRef<boolean>(false);

  const initialClipLen = Math.max(
    5,
    Math.min(MAX_YT_CLIP_SECONDS, Math.round((target.endSec - target.startSec || 35) * 10) / 10)
  );
  const [fullDurationSec, setFullDurationSec] = useState<number>(
    Math.max(MAX_YT_CLIP_SECONDS, target.endSec, 300)
  );
  const [resolvedTitle, setResolvedTitle] = useState<string>(target.title);

  // Multi-segment state (1 segment by default; users can add up to 8 segments, max 3 min total)
  const [segments, setSegments] = useState<YouTubeRecordSegment[]>(() => [
    {
      id: 'seg-1',
      startSec: Math.max(0, Math.round(target.startSec * 10) / 10),
      endSec: Math.round((Math.max(0, target.startSec) + initialClipLen) * 10) / 10,
    },
  ]);
  const [activeSegmentId, setActiveSegmentId] = useState<string>('seg-1');

  const [status, setStatus] = useState<VpsCaptureStatus>('idle');
  const [vpsProgressPct, setVpsProgressPct] = useState<number>(0);
  const [vpsStatusMsg, setVpsStatusMsg] = useState<string>('');
  const [playerReady, setPlayerReady] = useState(false);
  const [frameMode, setFrameMode] = useState<CaptureFrameMode>(target.frameMode || '9:16');
  const [fitMode, setFitMode] = useState<AutoClipFitMode>('blur');
  const [captureError, setCaptureError] = useState<string | null>(null);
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
  const otherSegmentsDuration = Math.max(0, totalSelectedDurationSec - activeSegLenSec);
  const maxActiveSegLen = Math.max(
    3,
    Math.min(
      Math.floor(fullDurationSec),
      Math.floor(MAX_YT_CLIP_SECONDS - otherSegmentsDuration)
    )
  );
  const canAddSegment =
    MAX_YT_CLIP_SECONDS - totalSelectedDurationSec >= 3 && normalizedSegments.length < 8;
  const activeFrameSpec =
    FRAME_MODE_OPTIONS.find((f) => f.id === frameMode) ?? FRAME_MODE_OPTIONS[0];

  // Fetch YouTube auth sync status cleanly
  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/auth/status');
      if (!res.ok) return;
      const data = (await res.json()) as { connected?: boolean };
      if (!unmountedRef.current) {
        setAuthConnected(Boolean(data.connected));
      }
    } catch {
      // Optional status indicator
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  // Fetch full video duration & title from backend meta endpoint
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
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [target.url, target.videoId, target.title]);

  // Mount interactive YouTube preview player so user can scrub & preview moments
  useEffect(() => {
    let cancelled = false;
    setPlayerReady(false);

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !playerHostRef.current) return;
        playerHostRef.current.innerHTML = '';
        const mountDiv = document.createElement('div');
        mountDiv.style.width = '100%';
        mountDiv.style.height = '100%';
        playerHostRef.current.appendChild(mountDiv);

        const player = new YT.Player(mountDiv, {
          videoId: target.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: Math.floor(Math.max(0, target.startSec)),
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              setPlayerReady(true);
              const d = e.target.getDuration?.();
              if (typeof d === 'number' && Number.isFinite(d) && d >= 5) {
                setFullDurationSec((prev) => (Math.abs(prev - d) > 2 ? Math.round(d) : prev));
              }
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setPlayerReady(true);
      });

    return () => {
      cancelled = true;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore teardown errors
      }
      ytPlayerRef.current = null;
    };
  }, [target.videoId, target.startSec]);

  // Clean up polling & abort active VPS job on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const seekPlayerPreview = useCallback((sec: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastSeekWallMsRef.current < 160) return;
    lastSeekWallMsRef.current = now;
    try {
      ytPlayerRef.current?.seekTo?.(sec, true);
    } catch {
      // Ignore
    }
  }, []);

  const updateSegmentById = useCallback(
    (segId: string, nextStart: number, nextLen: number) => {
      setSegments((prev) =>
        prev.map((seg) => {
          if (seg.id !== segId) return seg;
          const clamped = clampYouTubeWindow(
            nextStart,
            nextLen,
            fullDurationSec,
            MAX_YT_CLIP_SECONDS,
            3
          );
          return { ...seg, startSec: clamped.startSec, endSec: clamped.endSec };
        })
      );
    },
    [fullDurationSec]
  );

  const handleUseCurrentTimeAsStart = useCallback(() => {
    if (status !== 'idle') return;
    const t = ytPlayerRef.current?.getCurrentTime?.();
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) return;
    updateSegmentById(activeSegment.id, Math.round(t * 10) / 10, activeSegLenSec);
  }, [status, activeSegment.id, activeSegLenSec, updateSegmentById]);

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

      let startSecForDrag = targetSeg.startSec;
      if (mode === 'track') {
        const pointerRatio = (e.clientX - rect.left) / Math.max(1, rect.width);
        startSecForDrag = computeTimelinePointerStartSec(pointerRatio, segLen, fullDurationSec);
        updateSegmentById(targetSeg.id, startSecForDrag, segLen);
        seekPlayerPreview(startSecForDrag, true);
      } else {
        seekPlayerPreview(targetSeg.startSec, true);
      }

      timelineDragRef.current = {
        mode,
        segmentId: targetSeg.id,
        pointerStartX: e.clientX,
        initialStartSec: startSecForDrag,
        segmentLenSec: segLen,
      };
    },
    [status, normalizedSegments, activeSegment, fullDurationSec, updateSegmentById, seekPlayerPreview]
  );

  const handleTimelinePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = timelineDragRef.current;
      if (!drag || !timelineTrackRef.current) return;
      const rect = timelineTrackRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;

      let nextStart: number;
      if (drag.mode === 'window') {
        const dx = e.clientX - drag.pointerStartX;
        const deltaSec = (dx / rect.width) * fullDurationSec;
        nextStart = drag.initialStartSec + deltaSec;
      } else {
        const pointerRatio = (e.clientX - rect.left) / Math.max(1, rect.width);
        nextStart = computeTimelinePointerStartSec(
          pointerRatio,
          drag.segmentLenSec,
          fullDurationSec
        );
      }
      const clamped = clampYouTubeWindow(
        nextStart,
        drag.segmentLenSec,
        fullDurationSec,
        MAX_YT_CLIP_SECONDS,
        3
      );
      updateSegmentById(drag.segmentId, clamped.startSec, drag.segmentLenSec);
      seekPlayerPreview(clamped.startSec, false);
    },
    [fullDurationSec, updateSegmentById, seekPlayerPreview]
  );

  const handleTimelinePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!timelineDragRef.current) return;
    timelineDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  }, []);

  const handleClipLengthChange = useCallback(
    (nextLenRaw: number) => {
      if (status !== 'idle') return;
      const safeLen = Math.max(3, Math.min(maxActiveSegLen, Math.round(nextLenRaw)));
      updateSegmentById(activeSegment.id, activeSegment.startSec, safeLen);
    },
    [status, maxActiveSegLen, activeSegment.id, activeSegment.startSec, updateSegmentById]
  );

  const handleCancelVpsJob = useCallback(async () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    const jobId = activeJobIdRef.current;
    activeJobIdRef.current = null;
    if (jobId) {
      void fetch(`/api/youtube/vps-clip/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      }).catch(() => {});
    }
    setStatus('idle');
    setVpsProgressPct(0);
    setVpsStatusMsg('');
  }, []);

  const handleStartVpsClip = useCallback(async () => {
    if (status !== 'idle') return;
    setCaptureError(null);

    try {
      ytPlayerRef.current?.pauseVideo?.();
    } catch {
      // Ignore
    }

    setStatus('processing');
    setVpsProgressPct(5);
    setVpsStatusMsg('Starting cloud clip capture...');

    try {
      const startRes = await fetch('/api/youtube/vps-clip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          url: target.url || `https://www.youtube.com/watch?v=${target.videoId}`,
          videoId: target.videoId,
          title: resolvedTitle || target.title,
          frameMode,
          fitMode,
          segments: normalizedSegments.map((s) => ({
            startSec: s.startSec,
            endSec: s.endSec,
          })),
        }),
      });

      const startData = (await startRes.json().catch(() => ({}))) as {
        jobId?: string;
        progressPct?: number;
        message?: string;
        error?: string;
      };

      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'Could not start clip capture.');
      }

      const jobId = startData.jobId;
      activeJobIdRef.current = jobId;
      setVpsProgressPct(startData.progressPct ?? 8);
      setVpsStatusMsg(startData.message || 'Preparing YouTube video...');

      const pollJob = async () => {
        if (unmountedRef.current || activeJobIdRef.current !== jobId) return;
        try {
          const pollRes = await fetch(`/api/youtube/vps-clip/${encodeURIComponent(jobId)}`);
          const pollData = (await pollRes.json().catch(() => ({}))) as {
            status?: 'queued' | 'processing' | 'ready' | 'failed' | 'cancelled';
            progressPct?: number;
            message?: string;
            source?: VideoSource;
            error?: string;
          };

          if (unmountedRef.current || activeJobIdRef.current !== jobId) return;

          if (!pollRes.ok) {
            throw new Error(pollData.error || 'Lost connection to clip job.');
          }

          if (typeof pollData.progressPct === 'number') {
            setVpsProgressPct(pollData.progressPct);
          }
          if (pollData.message) {
            setVpsStatusMsg(pollData.message);
          }

          if (pollData.status === 'ready' && pollData.source) {
            activeJobIdRef.current = null;
            setStatus('idle');
            onVpsClipReady(pollData.source, frameMode, jobId);
            return;
          }

          if (pollData.status === 'failed') {
            activeJobIdRef.current = null;
            setStatus('idle');
            setCaptureError(pollData.error || pollData.message || 'Clip capture failed.');
            return;
          }

          if (pollData.status === 'cancelled') {
            activeJobIdRef.current = null;
            setStatus('idle');
            return;
          }

          pollTimerRef.current = window.setTimeout(() => {
            void pollJob();
          }, 1200);
        } catch (err) {
          if (unmountedRef.current || activeJobIdRef.current !== jobId) return;
          activeJobIdRef.current = null;
          setStatus('idle');
          setCaptureError(err instanceof Error ? err.message : 'Clip capture failed.');
        }
      };

      pollTimerRef.current = window.setTimeout(() => {
        void pollJob();
      }, 900);
    } catch (err) {
      activeJobIdRef.current = null;
      setStatus('idle');
      setCaptureError(err instanceof Error ? err.message : 'Could not start clip capture.');
    }
  }, [status, target.url, target.videoId, target.title, resolvedTitle, frameMode, fitMode, normalizedSegments, onVpsClipReady, authToken]);

  return (
    <div
      data-testid="yt-capture-screen"
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#F5F5F7] text-[#1D1D1F]"
    >
      {/* Top Minimal Header */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-black/[0.06] bg-white/85 px-3 backdrop-blur-xl sm:px-5">
        <button
          type="button"
          onClick={() => {
            void handleCancelVpsJob();
            onCancel();
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] cursor-pointer"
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
              ? `${normalizedSegments.length} segments · ${formatTimecode(totalSelectedDurationSec, false)} total`
              : `${formatTimecode(effectiveStartSec, false)} – ${formatTimecode(effectiveEndSec, false)} · ${formatTimecode(totalSelectedDurationSec, false)}`}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={status === 'processing'}
            onClick={() => setSyncModalOpen(true)}
            data-testid="yt-header-audio-sync-btn"
            aria-label={authConnected ? 'YouTube Audio Sync active' : 'Configure YouTube Audio Sync'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
              authConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/15'
                : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{authConnected ? 'Audio Sync ON' : 'Audio Sync'}</span>
          </button>
          <ClipStudioLogo size={28} />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-3 py-3 sm:px-6">
        <div className="flex w-full max-w-[min(46rem,calc(42dvh*16/9))] flex-col items-center">
          {/* Output Frame & Fit Mode Selector */}
          <div
            data-testid="yt-frame-selector"
            role="radiogroup"
            aria-label="Select output video aspect ratio"
            className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5"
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

            {frameMode !== '16:9' && (
              <button
                type="button"
                disabled={status !== 'idle'}
                data-testid="yt-fit-mode-toggle"
                onClick={() => setFitMode((m) => (m === 'blur' ? 'crop' : 'blur'))}
                className="inline-flex h-8 items-center rounded-full border border-black/[0.1] bg-white px-3 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#EBEBF0] disabled:opacity-50 cursor-pointer"
              >
                {fitMode === 'blur' ? 'Blur BG' : 'Crop Fill'}
              </button>
            )}
          </div>

          {/* Interactive YouTube Preview Stage */}
          <div
            data-testid="yt-capture-stage"
            className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-black/15"
          >
            <div ref={playerHostRef} className="h-full w-full" />

            {/* Subtle Crop Guide Overlay only when Crop Fill is selected on non-16:9 */}
            {frameMode !== '16:9' && fitMode === 'crop' && (
              <div
                data-testid="yt-frame-record-box"
                className={`pointer-events-none absolute z-[5] transition-all duration-200 border-2 border-[#0A84FF] shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] ${activeFrameSpec.boxClass}`}
              >
                <span className="absolute left-1.5 top-1.5 rounded-md bg-[#0A84FF] px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-white shadow-sm">
                  {frameMode} Crop
                </span>
              </div>
            )}

            {!playerReady && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0E0E11] text-white">
                <ClipStudioLogo size={42} />
                <span className="text-xs font-medium text-white/75">
                  Loading YouTube preview...
                </span>
              </div>
            )}
          </div>

          {/* Full-Video Multi-Segment Timeline Picker */}
          {status === 'idle' && (
            <div
              data-testid="yt-full-timeline-panel"
              className="mt-3.5 w-full rounded-2xl border border-black/[0.08] bg-white/95 p-3 shadow-xs backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1D1D1F]">
                    <Scissors className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>
                      {normalizedSegments.length > 1
                        ? `Capturing ${normalizedSegments.length} segments`
                        : 'Clip window on full video'}
                    </span>
                  </span>
                  <button
                    type="button"
                    data-testid="yt-set-start-here-btn"
                    onClick={handleUseCurrentTimeAsStart}
                    title="Set active segment start to current video playback time"
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-black/[0.05] px-2 text-[10px] font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] cursor-pointer"
                  >
                    <Clock className="h-3 w-3 text-[#0071E3]" />
                    <span>Start here</span>
                  </button>
                  <button
                    type="button"
                    data-testid="yt-add-segment-btn"
                    disabled={!canAddSegment}
                    onClick={handleAddSegment}
                    title="Add another segment of this YouTube video to stitch together"
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-[#0071E3]/10 px-2.5 text-[10px] font-bold text-[#0071E3] transition-colors hover:bg-[#0071E3]/18 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add segment</span>
                  </button>
                </div>

                <span className="font-mono-tabular font-semibold text-[#0071E3]">
                  Total: {formatTimecode(totalSelectedDurationSec, false)}
                  <span className="ml-1 text-[#86868B]">
                    / {formatTimecode(fullDurationSec, false)}
                  </span>
                </span>
              </div>

              {/* Draggable Full-Video Timeline Track */}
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

              {/* Segment Selector Chips */}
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

          {/* VPS Capture Action / Progress Area */}
          <div className="mt-4 flex min-h-[140px] w-full max-w-md flex-col items-center justify-start text-center">
            {status === 'processing' ? (
              <div
                data-testid="yt-vps-progress"
                className="w-full rounded-2xl border border-black/[0.08] bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="inline-flex items-center gap-2 text-[#0071E3]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Working…</span>
                  </span>
                  <span className="font-mono-tabular text-[#1D1D1F]">{vpsProgressPct}%</span>
                </div>
                <p className="mt-1.5 text-left text-[11px] text-[#6E6E73]">{vpsStatusMsg}</p>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#0071E3] transition-all duration-300"
                    style={{ width: `${Math.max(5, Math.min(100, vpsProgressPct))}%` }}
                  />
                </div>

                <p className="mt-2 text-left text-[11px] font-medium text-emerald-700">
                  Processing on server — you can safely leave this page and it will open automatically when you return.
                </p>

                <button
                  type="button"
                  data-testid="yt-vps-cancel-btn"
                  onClick={() => void handleCancelVpsJob()}
                  className="mt-3.5 inline-flex h-9 items-center justify-center rounded-full border border-black/[0.1] bg-[#F5F5F7] px-5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="take-clip-button"
                  onClick={() => void handleStartVpsClip()}
                  className="inline-flex h-12 min-w-[220px] items-center justify-center gap-2.5 rounded-full bg-[#0071E3] px-8 text-sm font-semibold text-white shadow-lg shadow-[#0071E3]/25 transition-all hover:bg-[#0077ED] active:scale-[0.97] touch-manipulation cursor-pointer"
                >
                  <Server className="h-4 w-4" />
                  <span>
                    {normalizedSegments.length > 1
                      ? `Create ${normalizedSegments.length}-part clip`
                      : 'Create clip'}
                  </span>
                </button>

                <p className="mt-2 text-[11px] leading-relaxed text-[#6E6E73]">
                  Processed in the cloud in{' '}
                  <strong className="text-[#1D1D1F]">
                    {frameMode}
                    {frameMode !== '16:9' ? ` · ${fitMode === 'blur' ? 'Blur BG' : 'Crop Fill'}` : ''}
                  </strong>{' '}
                  — clean HD source frame with no screen recording required.
                </p>

                {authConnected ? (
                  <div
                    data-testid="yt-audio-capture-ready"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/[0.09] px-3 py-1 text-[11px] font-semibold text-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>YouTube Audio Sync active</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSyncModalOpen(true)}
                    data-testid="yt-connect-audio-btn"
                    className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Connect YouTube Audio Sync (optional)</span>
                  </button>
                )}
              </>
            )}

            {captureError && (
              <div
                role="alert"
                data-testid="yt-capture-error"
                className="mt-3 w-full rounded-2xl border border-red-500/20 bg-red-500/[0.08] p-3 text-left text-xs text-[#B91C1C]"
              >
                <p className="font-medium leading-relaxed">{captureError}</p>
              </div>
            )}
          </div>
        </div>
      </main>

      <YouTubeAudioSyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        onConnected={refreshAuthStatus}
        onDisconnected={refreshAuthStatus}
      />
    </div>
  );
};

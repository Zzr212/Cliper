import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { AppearancePanel } from './components/AppearancePanel';
import { ClipStudioLogo } from './components/ClipStudioLogo';
import { FullscreenExportModal } from './components/FullscreenExportModal';
import { GroqApiKeyModal } from './components/GroqApiKeyModal';
import { IconDockBar, type DockTab } from './components/IconDockBar';
import { LandingScreen } from './components/LandingScreen';
import { PlayerFramePicker } from './components/PlayerFramePicker';
import { PlayerStage } from './components/PlayerStage';
import { StyleGallery } from './components/StyleGallery';
import { TextOverlayPanel } from './components/TextOverlayPanel';
import { TimelineTrackWorkspace } from './components/TimelineTrackWorkspace';
import { TranscriptPanel } from './components/TranscriptPanel';
import { VideoEditPanel } from './components/VideoEditPanel';
import { VideoFiltersPanel } from './components/VideoFiltersPanel';
import {
  type RecordedClipAudioMeta,
  YouTubeCaptureScreen,
  type YouTubeCaptureTarget,
} from './components/YouTubeCaptureScreen';
import { YouTubeAudioSyncModal } from './components/YouTubeAudioSyncModal';
import { CAPTION_STYLES, getStylePresetById } from './data/captionStyles';
import { createDefaultTextOverlay } from './data/textOverlays';
import { DEFAULT_VIDEO_EDIT, getVideoFilterById } from './data/videoFilters';
import type {
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  ExportSettings,
  PlayerHeightMode,
  SampleClip,
  TextOverlayItem,
  TimeRange,
  VideoEditSettings,
  VideoSource,
  VideoTimelineClip,
} from './types/studio';
import { generateSrt } from './utils/captionTiming';
import {
  exportClipWithSubtitles,
  type ExportProgressInfo,
} from './utils/canvasExporter';
import {
  createInitialTimelineClips,
  deleteTimelineClip,
  duplicateTimelineClip,
  getClipTimelineSpans,
  getTotalTimelineDuration,
  reorderTimelineClips,
  splitClipAtTimelineTime,
  trimTimelineClipEdge,
} from './utils/timelineEngine';
import {
  type CaptureFrameMode,
  MAX_YT_CLIP_SECONDS,
  clampTimeRange,
  extractYouTubeId,
} from './utils/youtube';

type StudioPhase = 'landing' | 'yt-capture' | 'uploading' | 'ready' | 'studio';

const GROQ_KEY_STORAGE_KEY = 'klipstudio_groq_api_key';

function readStoredGroqKey(): string {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(GROQ_KEY_STORAGE_KEY) ?? '' : '';
  } catch {
    return '';
  }
}

const DEFAULT_POSITION: CaptionPosition = {
  preset: 'bottom',
  offsetY: 78,
  align: 'center',
  maxWidthPct: 86,
};

function makeDefaultOverrides(preset: CaptionStylePreset): CaptionOverrides {
  return {
    fontSizeScale: 1,
    letterSpacingOffset: 0,
    bgOpacityOverride: null,
    borderRadiusOverride: null,
    paddingScale: 1,
    strokeWidthOverride: null,
    shadowIntensity: 1,
    textColorOverride: null,
    highlightColorOverride: null,
    bgColorOverride: null,
    forceUppercase: null,
    frameStyleOverride: null,
    animation: preset.defaultAnimation,
  };
}

export default function App() {
  const [studioPhase, setStudioPhase] = useState<StudioPhase>('landing');
  const [samples, setSamples] = useState<SampleClip[]>([]);
  const [source, setSource] = useState<VideoSource | null>(null);
  const [readySource, setReadySource] = useState<VideoSource | null>(null);
  const [ytCaptureTarget, setYtCaptureTarget] = useState<YouTubeCaptureTarget | null>(null);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{ pct: number; label: string } | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  const [timeRange, setTimeRange] = useState<TimeRange>({ start: 0, end: 15 });
  const [timelineClips, setTimelineClips] = useState<VideoTimelineClip[]>(() =>
    createInitialTimelineClips(0, 15)
  );
  const [timelineHistory, setTimelineHistory] = useState<VideoTimelineClip[][]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>('clip-1');

  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [playFromStartSeq, setPlayFromStartSeq] = useState(0);

  const [segments, setSegments] = useState<CaptionSegment[]>([]);
  const [generatingCaptions, setGeneratingCaptions] = useState(false);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [hasServerGroqKey, setHasServerGroqKey] = useState(false);
  const [userGroqKey, setUserGroqKey] = useState<string>(() => readStoredGroqKey());
  const [captionEngine, setCaptionEngine] = useState<'ai' | 'local'>(() =>
    readStoredGroqKey().trim() ? 'ai' : 'local'
  );
  const [groqModalOpen, setGroqModalOpen] = useState(false);
  const [groqModalError, setGroqModalError] = useState<string | null>(null);
  const [pendingAiCaptionOpts, setPendingAiCaptionOpts] = useState<{
    pace: 'short' | 'medium' | 'sentence';
    language: string;
    scriptText: string;
  } | null>(null);
  const [lastDetectedLanguage, setLastDetectedLanguage] = useState<string | null>(null);
  const hasGroqKeyConfigured = hasServerGroqKey || userGroqKey.trim().length > 0;
  const [ytSyncModalOpen, setYtSyncModalOpen] = useState(false);
  const [syncingYtAudio, setSyncingYtAudio] = useState(false);
  const [ytSyncError, setYtSyncError] = useState<string | null>(null);

  // Interactive Custom Text Overlays
  const [textOverlays, setTextOverlays] = useState<TextOverlayItem[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);

  const [selectedStyleId, setSelectedStyleId] = useState<string>(CAPTION_STYLES[0].id);
  const activeStyle = useMemo(() => getStylePresetById(selectedStyleId), [selectedStyleId]);
  const [position, setPosition] = useState<CaptionPosition>(DEFAULT_POSITION);
  const [overrides, setOverrides] = useState<CaptionOverrides>(() =>
    makeDefaultOverrides(CAPTION_STYLES[0])
  );

  // Player Height Expansion (50% -> 70% -> 100%), Video Edits, and 55+ Filters (Global or Per-Clip)
  const [playerHeightMode, setPlayerHeightMode] = useState<PlayerHeightMode>('default');
  const [videoEdit, setVideoEdit] = useState<VideoEditSettings>(DEFAULT_VIDEO_EDIT);
  const [selectedFilterId, setSelectedFilterId] = useState<string>('none');
  const [filterIntensity, setFilterIntensity] = useState<number>(100);
  const [filterScope, setFilterScope] = useState<'clip' | 'all'>('all');
  const activeFilter = useMemo(() => getVideoFilterById(selectedFilterId), [selectedFilterId]);

  const [activeDockTab, setActiveDockTab] = useState<DockTab>('timeline');
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const [exportSettings, setExportSettings] = useState<ExportSettings>({
    platform: 'tiktok',
    quality: '1080p',
    format: 'mp4',
    fps: 30,
    burnSubtitles: true,
    fitMode: 'cover',
  });

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressInfo | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [downloadResult, setDownloadResult] = useState<{
    url: string;
    filename: string;
    audioStatus?: 'included' | 'missing';
  } | null>(null);

  const totalTimelineDuration = useMemo(
    () => Math.max(0.5, getTotalTimelineDuration(timelineClips)),
    [timelineClips]
  );

  const selectedClipIndex = useMemo(() => {
    const idx = timelineClips.findIndex((c) => c.id === selectedClipId);
    return idx >= 0 ? idx : 0;
  }, [timelineClips, selectedClipId]);

  const selectedClip = timelineClips[selectedClipIndex] ?? timelineClips[0];

  const pushTimelineUpdate = useCallback((nextClips: VideoTimelineClip[]) => {
    setTimelineClips((prev) => {
      setTimelineHistory((hist) => [...hist.slice(-19), prev]);
      return nextClips;
    });
  }, []);

  const activateSource = useCallback((loaded: VideoSource) => {
    const initialRange = clampTimeRange(0, Math.min(loaded.duration, 180), loaded.duration, 1);
    const initialClips = createInitialTimelineClips(initialRange.start, initialRange.end);
    setSource(loaded);
    setTimeRange(initialRange);
    setTimelineClips(initialClips);
    setTimelineHistory([]);
    setSelectedClipId(initialClips[0].id);
    setCurrentTime(0);
    setSegments([]);
    setLastDetectedLanguage(null);
    setTextOverlays([]);
    setSelectedTextId(null);
    setCaptionError(null);
    setExportError(null);
    setDownloadResult(null);
    setPlayerHeightMode('default');
    setVideoEdit(DEFAULT_VIDEO_EDIT);
    setSelectedFilterId('none');
    setFilterIntensity(100);
    setFilterScope('all');
    setActiveDockTab('timeline');
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { hasGroqKey?: boolean; hasAiCaptions?: boolean } | null) => {
        if (!cancelled && data) {
          const serverKey = Boolean(data.hasGroqKey ?? data.hasAiCaptions);
          setHasServerGroqKey(serverKey);
          if (serverKey) {
            setCaptionEngine('ai');
          }
        }
      })
      .catch(() => {
        // Keep default
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoadSample = useCallback(
    async (sample: SampleClip) => {
      setSourceError(null);
      try {
        const res = await fetch(`/api/samples/${encodeURIComponent(sample.id)}/video`, {
          method: 'HEAD',
        });
        if (!res.ok) {
          throw new Error('Could not load sample clip.');
        }
        activateSource({
          id: sample.id,
          kind: 'sample',
          title: sample.title,
          author: sample.author,
          duration: sample.duration,
          streamUrl: `/api/samples/${encodeURIComponent(sample.id)}/video`,
          embedOnly: false,
          hasAudio: true,
        });
        setStudioPhase('studio');
      } catch (err) {
        setSourceError(err instanceof Error ? err.message : 'Failed to load sample clip.');
      }
    },
    [activateSource]
  );

  const handleClipYouTube = useCallback(
    (
      url: string,
      startSec: number,
      endSec: number,
      opts?: { autoStart?: boolean; frameMode?: CaptureFrameMode }
    ) => {
      const videoId = extractYouTubeId(url);
      if (!videoId) {
        setSourceError('Enter a valid YouTube link.');
        return;
      }

      setSourceError(null);
      setReadySource(null);
      setUploadStatus(null);
      setYtCaptureTarget({
        url,
        videoId,
        title: 'YouTube Video',
        startSec,
        endSec,
        autoStart: opts?.autoStart,
        frameMode: opts?.frameMode,
      });
      setStudioPhase('yt-capture');

      void fetch(`/api/youtube/meta?url=${encodeURIComponent(url)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((meta: { title?: string } | null) => {
          if (!meta?.title) return;
          setYtCaptureTarget((prev) =>
            prev && prev.videoId === videoId ? { ...prev, title: meta.title! } : prev
          );
        })
        .catch(() => {});
    },
    []
  );

  // Fetch sample list and support ?autostart=1 or ?yt=ID&start=S&end=E&auto=1&frame=9:16 deep links
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const ytParam = params.get('yt');
    if (ytParam) {
      const vid = extractYouTubeId(ytParam);
      const startNum = Number(params.get('start') ?? '0');
      const endNum = Number(params.get('end') ?? '30');
      const autoStart = params.get('auto') === '1';
      const rawFrame = params.get('frame');
      const validFrame: CaptureFrameMode | undefined =
        rawFrame === '16:9' || rawFrame === '9:16' || rawFrame === '4:5' || rawFrame === '1:1'
          ? rawFrame
          : undefined;
      if (
        vid &&
        Number.isFinite(startNum) &&
        Number.isFinite(endNum) &&
        startNum >= 0 &&
        endNum > startNum &&
        endNum - startNum <= MAX_YT_CLIP_SECONDS
      ) {
        handleClipYouTube(`https://www.youtube.com/watch?v=${vid}`, startNum, endNum, {
          autoStart,
          frameMode: validFrame,
        });
      }
    }

    fetch('/api/samples')
      .then((r) => r.json())
      .then((data: { samples?: SampleClip[] }) => {
        if (!active || !data.samples) return;
        setSamples(data.samples);
        if (!ytParam && params.get('autostart') === '1' && data.samples.length > 0) {
          void handleLoadSample(data.samples[0]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [handleLoadSample, handleClipYouTube]);

  async function safeJson<T>(res: Response): Promise<T> {
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      if (!res.ok) {
        throw new Error(`Server error (${res.status}). Please try again.`);
      }
      throw new Error('Unexpected server response.');
    }
  }

  const handleUploadFile = async (
    file: File,
    customTitle?: string,
    youtubeAudio?: RecordedClipAudioMeta
  ) => {
    setSourceError(null);
    setReadySource(null);
    setYtCaptureTarget(null);
    setUploadingFileName(customTitle || file.name || 'video.mp4');
    setStudioPhase('uploading');
    setUploadStatus({ pct: 4, label: 'Preparing video...' });

    try {
      const initRes = await fetch('/api/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name || 'video.mp4' }),
      });
      const initData = await safeJson<{ uploadId?: string; error?: string }>(initRes);
      if (!initRes.ok || !initData.uploadId) {
        throw new Error(initData.error || 'Could not initialize upload.');
      }

      // 512 KB chunks stay well below default 1 MB Nginx / reverse-proxy body limits (prevents HTTP 413)
      // Each chunk includes its exact byte offset and auto-retries up to 3x on transient mobile network drops
      const chunkSize = 512 * 1024;
      const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));

      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const slice = file.slice(start, end);
        const chunkBuf = await slice.arrayBuffer();

        let uploaded = false;
        let lastChunkErr: Error | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const chunkRes = await fetch(
              `/api/upload/chunk?uploadId=${encodeURIComponent(
                initData.uploadId
              )}&index=${i}&offset=${start}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: chunkBuf,
              }
            );
            const chunkData = await safeJson<{ ok?: boolean; bytes?: number; error?: string }>(
              chunkRes
            );
            if (chunkRes.ok && chunkData.ok) {
              uploaded = true;
              break;
            }
            const retriable = chunkRes.status === 502 || chunkRes.status === 503 || chunkRes.status === 504;
            lastChunkErr = new Error(chunkData.error || `Error uploading video chunk (${chunkRes.status}).`);
            if (!retriable) break;
          } catch (netErr) {
            lastChunkErr =
              netErr instanceof Error ? netErr : new Error('Network interrupted while uploading chunk.');
          }
          await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
        }
        if (!uploaded) {
          throw lastChunkErr || new Error('Error uploading video chunk.');
        }

        const pct = Math.min(82, Math.max(10, Math.round(((i + 1) / totalChunks) * 80)));
        setUploadStatus({ pct, label: `Uploading video (${pct}%)...` });
      }

      const defaultOptimizeLabel =
        youtubeAudio && !youtubeAudio.hasCapturedAudio
          ? 'Syncing clean YouTube audio & optimizing MP4...'
          : 'Optimizing video format on server...';

      setUploadStatus({
        pct: 86,
        label: defaultOptimizeLabel,
      });

      const completeRes = await fetch('/api/upload/complete?async=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId: initData.uploadId,
          filename: file.name || 'video.mp4',
          async: true,
          ...(youtubeAudio
            ? {
                youtubeAudio: {
                  videoId: youtubeAudio.youtubeVideoId,
                  startSec: youtubeAudio.startSec,
                  endSec: youtubeAudio.endSec,
                },
              }
            : {}),
        }),
      });
      const completeData = await safeJson<{
        source?: VideoSource;
        jobId?: string;
        status?: string;
        error?: string;
      }>(completeRes);
      if (!completeRes.ok || (!completeData.source && !completeData.jobId)) {
        throw new Error(completeData.error || 'Video format processing failed.');
      }

      let resolvedSource: VideoSource | undefined = completeData.source;

      // Poll async upload job so slow low-CPU servers never trigger 60s Nginx/Cloudflare 504 timeouts
      if (!resolvedSource && completeData.jobId) {
        const jobId = completeData.jobId;
        const pollStartedAt = Date.now();
        let consecutiveNetErrors = 0;
        let visualPct = 87;

        while (!resolvedSource) {
          if (Date.now() - pollStartedAt > 11 * 60 * 1000) {
            throw new Error('Video optimization took too long on the server. Please try a shorter clip.');
          }
          await new Promise((r) => window.setTimeout(r, 1500));

          let statusRes: Response;
          try {
            statusRes = await fetch(`/api/upload/status/${encodeURIComponent(jobId)}`, {
              cache: 'no-store',
            });
            consecutiveNetErrors = 0;
          } catch {
            consecutiveNetErrors += 1;
            if (consecutiveNetErrors >= 8) {
              throw new Error('Connection lost while optimizing video. Please try again.');
            }
            continue;
          }

          if (statusRes.status === 502 || statusRes.status === 503 || statusRes.status === 504) {
            consecutiveNetErrors += 1;
            if (consecutiveNetErrors >= 8) {
              throw new Error(`Server temporarily busy (${statusRes.status}). Please try again.`);
            }
            continue;
          }

          const statusData = await safeJson<{
            status?: 'queued' | 'processing' | 'ready' | 'error';
            progressPct?: number;
            message?: string;
            source?: VideoSource;
            error?: string;
          }>(statusRes);

          if (!statusRes.ok) {
            throw new Error(statusData.error || 'Video format processing failed.');
          }

          if (statusData.status === 'ready' && statusData.source) {
            resolvedSource = statusData.source;
            break;
          }
          if (statusData.status === 'error') {
            throw new Error(statusData.error || 'Video format processing failed.');
          }

          visualPct = Math.min(97, Math.max(visualPct + 1, statusData.progressPct ?? visualPct));
          setUploadStatus({
            pct: visualPct,
            label: statusData.message || defaultOptimizeLabel,
          });
        }
      }

      if (!resolvedSource) {
        throw new Error('Video format processing failed.');
      }

      const finalSource: VideoSource =
        customTitle && customTitle.trim()
          ? { ...resolvedSource, title: customTitle.trim() }
          : resolvedSource;

      setUploadStatus({ pct: 100, label: 'Ready' });
      setReadySource(finalSource);
      setStudioPhase('ready');
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to upload video.');
      setStudioPhase('landing');
      setUploadStatus(null);
    }
  };

  const handleEnterStudio = () => {
    if (!readySource) return;
    activateSource(readySource);
    setReadySource(null);
    setUploadStatus(null);
    setStudioPhase('studio');
  };

  const handleResetUpload = () => {
    setReadySource(null);
    setYtCaptureTarget(null);
    setUploadingFileName(null);
    setUploadStatus(null);
    setSourceError(null);
    setStudioPhase('landing');
  };

  // Multi-clip Timeline Actions
  const handleSplitAtPlayhead = useCallback(() => {
    const splitTime =
      currentTime <= 0.3 || currentTime >= totalTimelineDuration - 0.3
        ? Math.round((totalTimelineDuration / 2) * 100) / 100
        : currentTime;
    const { clips: next, newClipId } = splitClipAtTimelineTime(timelineClips, splitTime);
    if (!newClipId) return;
    pushTimelineUpdate(next);
    setSelectedClipId(newClipId);
  }, [currentTime, totalTimelineDuration, timelineClips, pushTimelineUpdate]);

  const handleMoveClip = useCallback(
    (fromIndex: number, toIndex: number) => {
      const next = reorderTimelineClips(timelineClips, fromIndex, toIndex);
      if (next === timelineClips) return;
      pushTimelineUpdate(next);
      const movedClip = next[toIndex];
      if (movedClip) {
        setSelectedClipId(movedClip.id);
        const spans = getClipTimelineSpans(next);
        const span = spans.find((s) => s.clip.id === movedClip.id);
        if (span) setSeekRequest({ time: span.timelineStart, seq: Date.now() });
      }
    },
    [timelineClips, pushTimelineUpdate]
  );

  const handleUpdateClip = useCallback(
    (clipId: string, patch: Partial<VideoTimelineClip>) => {
      pushTimelineUpdate(
        timelineClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      );
    },
    [timelineClips, pushTimelineUpdate]
  );

  const handleTrimClipEdge = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaSourceSec: number) => {
      const maxDur = source?.duration ?? 180;
      setTimelineClips((prev) => trimTimelineClipEdge(prev, clipId, edge, deltaSourceSec, maxDur));
    },
    [source?.duration]
  );

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      const { clips: next, duplicatedId } = duplicateTimelineClip(timelineClips, clipId);
      if (!duplicatedId) return;
      pushTimelineUpdate(next);
      setSelectedClipId(duplicatedId);
    },
    [timelineClips, pushTimelineUpdate]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      const next = deleteTimelineClip(timelineClips, clipId);
      if (next.length === timelineClips.length) return;
      pushTimelineUpdate(next);
      setSelectedClipId(next[0].id);
      const nextDur = getTotalTimelineDuration(next);
      if (currentTime > nextDur) {
        setSeekRequest({ time: Math.max(0, nextDur - 0.1), seq: Date.now() });
      }
    },
    [timelineClips, currentTime, pushTimelineUpdate]
  );

  const handleUndoTimeline = useCallback(() => {
    setTimelineHistory((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setTimelineClips(previous);
      setSelectedClipId(previous[0]?.id ?? 'clip-1');
      return hist.slice(0, -1);
    });
  }, []);

  const seekIntoClipIfOutside = useCallback(
    (clipId: string) => {
      const span = getClipTimelineSpans(timelineClips).find((s) => s.clip.id === clipId);
      if (!span) return;
      if (currentTime < span.timelineStart || currentTime > span.timelineEnd - 0.05) {
        setSeekRequest({ time: span.timelineStart, seq: Date.now() });
      }
    },
    [timelineClips, currentTime]
  );

  const handleOpenClipFilter = useCallback(
    (clipId: string) => {
      setSelectedClipId(clipId);
      setFilterScope('clip');
      setActiveDockTab('filters');
      seekIntoClipIfOutside(clipId);
    },
    [seekIntoClipIfOutside]
  );

  // Custom Text Overlay Actions (default spans entire video!)
  const handleAddTextOverlay = useCallback(() => {
    const nextItem = createDefaultTextOverlay(0, totalTimelineDuration, textOverlays.length);
    setTextOverlays((prev) => [...prev, nextItem]);
    setSelectedTextId(nextItem.id);
    setActiveDockTab('text');
  }, [totalTimelineDuration, textOverlays.length]);

  const handleUpdateTextOverlay = useCallback(
    (id: string, patch: Partial<TextOverlayItem>) => {
      setTextOverlays((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    },
    []
  );

  const handleDuplicateTextOverlay = useCallback((id: string) => {
    setTextOverlays((prev) => {
      const target = prev.find((i) => i.id === id);
      if (!target) return prev;
      const dup: TextOverlayItem = {
        ...target,
        id: `text-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        y: Math.min(86, target.y + 8),
      };
      setSelectedTextId(dup.id);
      return [...prev, dup];
    });
  }, []);

  const handleDeleteTextOverlay = useCallback((id: string) => {
    setTextOverlays((prev) => {
      const next = prev.filter((i) => i.id !== id);
      setSelectedTextId((curr) => (curr === id ? next[0]?.id ?? null : curr));
      return next;
    });
  }, []);

  // Speech-to-Text Captions: Groq-only AI mode (with key popout) and 100% Local Whisper Small
  const handleLocalDetectCaptions = async (opts: {
    pace: 'short' | 'medium' | 'sentence';
    language?: string;
    scriptText: string;
    engine?: 'ai' | 'local';
    groqKeyOverride?: string;
  }) => {
    if (!source) return;
    const requestedEngine = opts.engine ?? captionEngine;
    const useAiEngine = requestedEngine === 'ai' && !opts.scriptText.trim();
    const effectiveGroqKey = (opts.groqKeyOverride ?? userGroqKey).trim();

    if (useAiEngine && !hasServerGroqKey && !effectiveGroqKey) {
      setPendingAiCaptionOpts({
        pace: opts.pace,
        language: opts.language ?? 'auto',
        scriptText: opts.scriptText,
      });
      setGroqModalError(null);
      setGroqModalOpen(true);
      return;
    }

    setGeneratingCaptions(true);
    setCaptionError(null);
    setGroqModalError(null);
    setLastDetectedLanguage(null);

    try {
      const endpoint = useAiEngine ? '/api/captions/generate' : '/api/captions/local-detect';
      const payload = useAiEngine
        ? {
            videoId: source.id,
            kind: source.kind,
            title: source.title,
            youtubeId: source.youtubeId,
            clipStartOffset: source.clipStartOffset ?? 0,
            startTime: timeRange.start,
            endTime: timeRange.end,
            pace: opts.pace,
            language: opts.language ?? 'auto',
            transcriptHint: source.transcriptHint,
            ...(effectiveGroqKey ? { groqApiKey: effectiveGroqKey } : {}),
          }
        : {
            videoId: source.id,
            youtubeId: source.youtubeId,
            clipStartOffset: source.clipStartOffset ?? 0,
            startTime: timeRange.start,
            endTime: timeRange.end,
            pace: opts.pace,
            language: opts.language ?? 'auto',
            scriptText: opts.scriptText,
            transcriptHint: source.transcriptHint,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        segments?: CaptionSegment[];
        detectedLanguage?: string;
        hasAudio?: boolean;
        code?: string;
        error?: string;
      };

      if (
        useAiEngine &&
        (res.status === 401 ||
          data.code === 'GROQ_KEY_REQUIRED' ||
          data.code === 'GROQ_INVALID_KEY')
      ) {
        if (data.code === 'GROQ_INVALID_KEY') {
          setUserGroqKey('');
          try {
            window.localStorage.removeItem(GROQ_KEY_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
        }
        setPendingAiCaptionOpts({
          pace: opts.pace,
          language: opts.language ?? 'auto',
          scriptText: opts.scriptText,
        });
        setGroqModalError(data.error || 'Please enter a valid Groq API key.');
        setGroqModalOpen(true);
        return;
      }

      if (!res.ok || !data.segments || data.segments.length === 0) {
        throw new Error(
          data.error ||
            'No audio track was detected for captions. Export the video and upload it with sound (or paste a script / import an .SRT / .VTT file).'
        );
      }

      setSegments(data.segments);
      if (data.detectedLanguage) {
        setLastDetectedLanguage(data.detectedLanguage);
      }
      if (data.hasAudio) {
        setSource((prev) => (prev && !prev.hasAudio ? { ...prev, hasAudio: true } : prev));
      }
      setPendingAiCaptionOpts(null);
      setGroqModalOpen(false);
      setSeekRequest({ time: data.segments[0].start, seq: Date.now() });
    } catch (err) {
      setCaptionError(err instanceof Error ? err.message : 'Error transcribing audio.');
      setActiveDockTab('captions');
    } finally {
      setGeneratingCaptions(false);
    }
  };

  const handleSaveGroqKeyAndGenerate = (apiKey: string) => {
    const cleaned = apiKey.trim();
    setUserGroqKey(cleaned);
    try {
      window.localStorage.setItem(GROQ_KEY_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage errors
    }
    setCaptionEngine('ai');
    setGroqModalError(null);
    const nextOpts = pendingAiCaptionOpts ?? {
      pace: 'short' as const,
      language: 'auto',
      scriptText: '',
    };
    setGroqModalOpen(false);
    void handleLocalDetectCaptions({
      ...nextOpts,
      engine: 'ai',
      groqKeyOverride: cleaned,
    });
  };

  const handleClearGroqKey = () => {
    setUserGroqKey('');
    try {
      window.localStorage.removeItem(GROQ_KEY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setGroqModalError(null);
    if (!hasServerGroqKey) {
      setCaptionEngine('local');
    }
    setGroqModalOpen(false);
  };

  const handleSwitchGroqModalToLocal = () => {
    const fallbackOpts = pendingAiCaptionOpts;
    setPendingAiCaptionOpts(null);
    setGroqModalError(null);
    setGroqModalOpen(false);
    setCaptionEngine('local');
    if (fallbackOpts) {
      void handleLocalDetectCaptions({
        ...fallbackOpts,
        engine: 'local',
      });
    }
  };

  const handleSelectStyle = (preset: CaptionStylePreset) => {
    setSelectedStyleId(preset.id);
    setOverrides((prev) => ({
      ...prev,
      animation: preset.defaultAnimation,
      bgOpacityOverride: null,
      borderRadiusOverride: null,
      strokeWidthOverride: null,
      textColorOverride: null,
      highlightColorOverride: null,
      bgColorOverride: null,
      forceUppercase: null,
      frameStyleOverride: null,
    }));
  };

  // Filter selection respects scope ('clip' vs 'all')
  const displayedFilterId =
    filterScope === 'clip' && timelineClips.length > 1 && selectedClip
      ? selectedClip.filterId ?? selectedFilterId
      : selectedFilterId;
  const displayedFilterIntensity =
    filterScope === 'clip' && timelineClips.length > 1 && selectedClip && selectedClip.filterId !== null
      ? selectedClip.filterIntensity
      : filterIntensity;

  const handleSelectVideoFilter = (filterId: string) => {
    if (filterScope === 'clip' && timelineClips.length > 1 && selectedClip) {
      handleUpdateClip(selectedClip.id, { filterId, filterIntensity: displayedFilterIntensity });
    } else {
      setSelectedFilterId(filterId);
      // Clear per-clip overrides when user explicitly sets a filter for All clips
      if (timelineClips.some((c) => c.filterId !== null)) {
        setTimelineClips((prev) => prev.map((c) => ({ ...c, filterId: null })));
      }
    }
  };

  const handleChangeFilterIntensity = (val: number) => {
    if (filterScope === 'clip' && timelineClips.length > 1 && selectedClip) {
      handleUpdateClip(selectedClip.id, {
        filterId: selectedClip.filterId ?? selectedFilterId,
        filterIntensity: val,
      });
    } else {
      setFilterIntensity(val);
    }
  };

  const handleStartExport = async () => {
    if (!source || !source.streamUrl || source.embedOnly) return;
    setExporting(true);
    setExportError(null);
    setExportProgress({ phase: 'preparing', progressPct: 5, message: 'Preparing export...' });

    try {
      const { blob, filename, audioStatus } = await exportClipWithSubtitles({
        streamUrl: source.streamUrl,
        videoId: source.id,
        youtubeId: source.youtubeId,
        clipStartOffset: source.clipStartOffset,
        hasSourceAudio: source.hasAudio,
        startTime: timeRange.start,
        endTime: timeRange.end,
        timelineClips,
        textOverlays,
        segments,
        style: activeStyle,
        position,
        overrides,
        settings: exportSettings,
        videoEdit,
        videoFilter: activeFilter,
        filterIntensity,
        onProgress: setExportProgress,
      });

      const objectUrl = URL.createObjectURL(blob);
      setDownloadResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url: objectUrl, filename, audioStatus };
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSrt = () => {
    if (!segments.length) return;
    const srt = generateSrt(segments, 0);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clipstudio-captions.srt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const syncYouTubeAudioForTarget = useCallback(async (targetSource: VideoSource | null) => {
    if (!targetSource || !targetSource.youtubeId || targetSource.embedOnly) return false;
    setSyncingYtAudio(true);
    setYtSyncError(null);
    try {
      const res = await fetch(`/api/media/${encodeURIComponent(targetSource.id)}/sync-youtube-audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          youtubeId: targetSource.youtubeId,
          clipStartOffset: targetSource.clipStartOffset ?? 0,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        hasAudio?: boolean;
        streamUrl?: string;
        error?: string;
      };
      if (res.ok && data.hasAudio) {
        const nextStream = data.streamUrl || targetSource.streamUrl;
        setSource((prev) =>
          prev && prev.id === targetSource.id
            ? { ...prev, hasAudio: true, streamUrl: nextStream }
            : prev
        );
        setReadySource((prev) =>
          prev && prev.id === targetSource.id
            ? { ...prev, hasAudio: true, streamUrl: nextStream }
            : prev
        );
        setCaptionError(null);
        setSourceError(null);
        setYtSyncError(null);
        return true;
      }
      setYtSyncError(
        data.error ||
          'YouTube temporarily blocked audio extraction for this video. Try clicking Retry Sync Audio or Relink Device.'
      );
      return false;
    } catch {
      setYtSyncError('Could not connect to server to sync YouTube audio. Please try again.');
      return false;
    } finally {
      setSyncingYtAudio(false);
    }
  }, []);

  const handleRequestSyncYouTubeAudio = useCallback(async () => {
    const activeTarget = studioPhase === 'studio' ? source : readySource;
    if (!activeTarget?.youtubeId) return;
    try {
      const statusRes = await fetch('/api/youtube/auth/status');
      const statusData = statusRes.ok
        ? ((await statusRes.json()) as { connected?: boolean })
        : null;
      if (statusData?.connected) {
        const ok = await syncYouTubeAudioForTarget(activeTarget);
        if (ok) return;
      }
    } catch {
      // Fallback to opening modal
    }
    setYtSyncModalOpen(true);
  }, [studioPhase, source, readySource, syncYouTubeAudioForTarget]);

  // Phase 1b: Local YouTube "Take clip" Frame-Record Tool before ClipStudio
  if (studioPhase === 'yt-capture' && ytCaptureTarget) {
    return (
      <YouTubeCaptureScreen
        target={ytCaptureTarget}
        onCancel={handleResetUpload}
        onClipRecorded={(file, displayTitle, recordedFrame, audioMeta) => {
          const mappedPlatform =
            recordedFrame === '16:9'
              ? 'youtube-landscape'
              : recordedFrame === '4:5'
              ? 'instagram-post'
              : recordedFrame === '1:1'
              ? 'instagram-square'
              : 'tiktok';
          setExportSettings((prev) => ({ ...prev, platform: mappedPlatform }));
          return handleUploadFile(file, displayTitle, audioMeta);
        }}
      />
    );
  }

  // Phase 1-3: Zero-scroll Landing, Animated Upload Loading, and Ready ("Done")
  if (studioPhase !== 'studio' || !source) {
    const landingPhase =
      studioPhase === 'uploading'
        ? 'uploading'
        : studioPhase === 'ready'
        ? 'ready'
        : 'idle';

    return (
      <>
        <LandingScreen
          phase={landingPhase}
          uploadStatus={uploadStatus}
          uploadingFileName={uploadingFileName}
          readySource={readySource}
          error={sourceError}
          onUploadFile={handleUploadFile}
          onClipYouTube={handleClipYouTube}
          onEnterStudio={handleEnterStudio}
          onResetUpload={handleResetUpload}
          samples={samples}
          onLoadSample={handleLoadSample}
          syncingYtAudio={syncingYtAudio}
          onSyncYouTubeAudio={() => void handleRequestSyncYouTubeAudio()}
        />
        <YouTubeAudioSyncModal
          open={ytSyncModalOpen}
          onClose={() => {
            setYtSyncModalOpen(false);
            setYtSyncError(null);
          }}
          syncError={ytSyncError}
          syncing={syncingYtAudio}
          onRetrySync={async () => {
            const ok = await syncYouTubeAudioForTarget(readySource);
            if (ok) setYtSyncModalOpen(false);
          }}
          onConnected={async () => {
            await syncYouTubeAudioForTarget(readySource);
          }}
        />
      </>
    );
  }

  const playerHeightClass =
    playerHeightMode === 'full100'
      ? 'h-[100dvh]'
      : playerHeightMode === 'expanded70'
      ? 'h-[70dvh]'
      : 'h-[50dvh]';

  const dockWrapperClass =
    playerHeightMode === 'full100'
      ? 'max-h-0 opacity-0 pointer-events-none overflow-hidden'
      : 'max-h-12 opacity-100';

  const lowerHeightClass =
    playerHeightMode === 'full100'
      ? 'h-0 opacity-0 pointer-events-none overflow-hidden'
      : playerHeightMode === 'expanded70'
      ? 'h-[calc(30dvh-3rem)] opacity-100'
      : 'h-[calc(50dvh-3rem)] opacity-100';

  return (
    <div
      data-testid="clipstudio-workspace"
      data-player-height={playerHeightMode}
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#F5F5F7] text-[#1D1D1F]"
    >
      {/* Upper Player Container with Fluid Spring Height Expansion (50% -> 70% -> 100%) */}
      <div
        className={`relative w-full shrink-0 transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${playerHeightClass}`}
      >
        {/* Top-left floating intro: Clean transparent background */}
        <button
          key={`brand-${source.id}`}
          type="button"
          data-testid="studio-brand-intro"
          onClick={handleResetUpload}
          aria-label="ClipStudio — Back to upload"
          title="Back to upload a new video"
          className="absolute left-2.5 top-2 z-30 flex h-8 items-center bg-transparent px-1 text-white drop-shadow-[0_1px_8px_rgba(0,0,0,0.7)] transition-opacity hover:opacity-85 sm:left-3.5 sm:top-3 sm:h-9 cursor-pointer"
        >
          <span className="studio-intro-logo flex items-center justify-center">
            <ClipStudioLogo size={20} />
          </span>
          <span className="studio-intro-text font-ui text-xs font-bold tracking-tight sm:text-sm">
            ClipStudio
          </span>
        </button>

        {/* Top-center CSS Icon Frame Picker */}
        <PlayerFramePicker
          platform={exportSettings.platform}
          onSelectPlatform={(platform) =>
            setExportSettings((prev) => ({ ...prev, platform }))
          }
        />

        {/* Top-right CSS Export Button */}
        <button
          type="button"
          data-testid="top-export-button"
          onClick={() => setExportModalOpen(true)}
          className="absolute right-2 top-2 z-30 inline-flex h-8 items-center gap-1 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-3 text-[11px] font-semibold text-white shadow-[0_2px_12px_rgba(0,113,227,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all hover:brightness-110 active:scale-[0.97] sm:right-3 sm:top-3 sm:h-9 sm:gap-1.5 sm:px-4 sm:text-xs cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>

        <PlayerStage
          source={source}
          timeRange={timeRange}
          timelineClips={timelineClips}
          currentTime={currentTime}
          onTimeUpdate={setCurrentTime}
          segments={segments}
          activeStyle={activeStyle}
          position={position}
          overrides={overrides}
          platform={exportSettings.platform}
          fitMode={exportSettings.fitMode}
          showSafeZones={false}
          seekRequest={seekRequest}
          playFromStartSeq={playFromStartSeq}
          playerHeightMode={playerHeightMode}
          onChangePlayerHeightMode={setPlayerHeightMode}
          videoEdit={videoEdit}
          onChangeVideoEdit={setVideoEdit}
          activeFilter={activeFilter}
          filterIntensity={filterIntensity}
          textOverlays={textOverlays}
          selectedTextId={selectedTextId}
          onSelectText={setSelectedTextId}
          onUpdateText={handleUpdateTextOverlay}
          onDeleteText={handleDeleteTextOverlay}
          syncingYtAudio={syncingYtAudio}
          onSyncYouTubeAudio={() => void handleRequestSyncYouTubeAudio()}
        />
      </div>

      {/* Horizontal Icon-Only Navigation Dock */}
      <div
        className={`shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${dockWrapperClass}`}
      >
        <IconDockBar activeTab={activeDockTab} onSelectTab={setActiveDockTab} />
      </div>

      {/* Lower Workspace: Edge-to-edge Timeline & Contextual Panels */}
      <section
        aria-label="Timeline and tools"
        data-testid="lower-workspace"
        className={`shrink-0 overflow-y-auto apple-scroll bg-[#F5F5F7] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${lowerHeightClass}`}
      >
        {source.notice && activeDockTab === 'timeline' && (
          <p className="mx-3 mt-2 rounded-xl bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-900">
            {source.notice}
          </p>
        )}

        {activeDockTab === 'timeline' && (
          <TimelineTrackWorkspace
            source={source}
            clips={timelineClips}
            selectedClipId={selectedClip?.id ?? 'clip-1'}
            onSelectClip={setSelectedClipId}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onMoveClip={(clipId, direction) => {
              const idx = timelineClips.findIndex((c) => c.id === clipId);
              if (idx >= 0) handleMoveClip(idx, idx + direction);
            }}
            onReorderClips={handleMoveClip}
            onUpdateClip={handleUpdateClip}
            onTrimClipEdge={handleTrimClipEdge}
            onDuplicateClip={handleDuplicateClip}
            onDeleteClip={handleDeleteClip}
            canUndo={timelineHistory.length > 0}
            onUndo={handleUndoTimeline}
            currentTime={currentTime}
            onSeekTo={(t) => setSeekRequest({ time: t, seq: Date.now() })}
            segments={segments}
            textOverlays={textOverlays}
            selectedTextId={selectedTextId}
            onSelectText={setSelectedTextId}
            onAddText={handleAddTextOverlay}
            onUpdateText={handleUpdateTextOverlay}
            onOpenClipFilter={handleOpenClipFilter}
            onJumpToTab={setActiveDockTab}
            onQuickGenerateCaptions={() =>
              void handleLocalDetectCaptions({
                pace: 'short',
                language: 'auto',
                scriptText: '',
                engine: captionEngine,
              })
            }
            generatingCaptions={generatingCaptions}
          />
        )}

        {activeDockTab === 'captions' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <TranscriptPanel
              segments={segments}
              onUpdateSegments={setSegments}
              currentTime={currentTime}
              timeRange={{ start: 0, end: totalTimelineDuration }}
              generating={generatingCaptions}
              error={captionError}
              engine={captionEngine}
              onEngineChange={setCaptionEngine}
              hasGroqKeyConfigured={hasGroqKeyConfigured}
              hasUserGroqKey={userGroqKey.trim().length > 0}
              onOpenGroqKeyModal={() => {
                setGroqModalError(null);
                setGroqModalOpen(true);
              }}
              hasAiCaptions={hasGroqKeyConfigured}
              lastDetectedLanguage={lastDetectedLanguage}
              onLocalDetect={handleLocalDetectCaptions}
              onSeekTo={(t) => setSeekRequest({ time: t, seq: Date.now() })}
              onRequestPlayFromStart={() => setPlayFromStartSeq((n) => n + 1)}
            />
          </div>
        )}

        {activeDockTab === 'text' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <TextOverlayPanel
              items={textOverlays}
              selectedId={selectedTextId}
              totalDuration={totalTimelineDuration}
              onSelect={setSelectedTextId}
              onAdd={handleAddTextOverlay}
              onUpdate={handleUpdateTextOverlay}
              onDuplicate={handleDuplicateTextOverlay}
              onDelete={handleDeleteTextOverlay}
              onSeekTo={(t) => setSeekRequest({ time: t, seq: Date.now() })}
            />
          </div>
        )}

        {activeDockTab === 'styles' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <StyleGallery
              selectedStyleId={selectedStyleId}
              onSelectStyle={handleSelectStyle}
              activeStyle={activeStyle}
              activeFrameStyle={overrides.frameStyleOverride ?? activeStyle.frameStyle}
              activeAnimation={overrides.animation}
              onSelectFrameStyle={(frame) =>
                setOverrides((prev) => ({ ...prev, frameStyleOverride: frame }))
              }
            />
          </div>
        )}

        {(activeDockTab === 'animations' || activeDockTab === 'appearance') && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <AppearancePanel
              section={activeDockTab}
              stylePreset={activeStyle}
              position={position}
              onChangePosition={setPosition}
              overrides={overrides}
              onChangeOverrides={setOverrides}
              onResetOverrides={() => {
                setPosition(DEFAULT_POSITION);
                setOverrides(makeDefaultOverrides(activeStyle));
              }}
            />
          </div>
        )}

        {activeDockTab === 'video-edit' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <VideoEditPanel
              edit={videoEdit}
              onChangeEdit={setVideoEdit}
              onResetEdit={() => setVideoEdit(DEFAULT_VIDEO_EDIT)}
            />
          </div>
        )}

        {activeDockTab === 'filters' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <VideoFiltersPanel
              selectedFilterId={displayedFilterId}
              intensity={displayedFilterIntensity}
              thumbnailUrl={source.thumbnailUrl}
              onSelectFilter={handleSelectVideoFilter}
              onChangeIntensity={handleChangeFilterIntensity}
              clipCount={timelineClips.length}
              selectedClipIndex={selectedClipIndex}
              filterScope={filterScope}
              onChangeFilterScope={(scope) => {
                setFilterScope(scope);
                if (scope === 'clip' && selectedClip) {
                  seekIntoClipIfOutside(selectedClip.id);
                }
              }}
            />
          </div>
        )}
      </section>

      {/* Fullscreen Export Overlay */}
      <FullscreenExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        videoTitle={source.title}
        timeRange={{ start: 0, end: totalTimelineDuration }}
        captionCount={segments.length}
        settings={exportSettings}
        onChangeSettings={setExportSettings}
        canExportVideo={Boolean(source.streamUrl && !source.embedOnly)}
        hasSourceAudio={source.hasAudio !== false}
        hasCaptions={segments.length > 0}
        exporting={exporting}
        progress={exportProgress}
        exportError={exportError}
        downloadResult={downloadResult}
        onStartExport={handleStartExport}
        onDownloadSrt={handleDownloadSrt}
      />

      {/* Groq API Key Popout Modal */}
      <GroqApiKeyModal
        open={groqModalOpen}
        initialKey={userGroqKey}
        errorMessage={groqModalError}
        submitting={generatingCaptions}
        onClose={() => {
          setGroqModalOpen(false);
          setPendingAiCaptionOpts(null);
          setGroqModalError(null);
        }}
        onSaveAndContinue={handleSaveGroqKeyAndGenerate}
        onSwitchToLocal={handleSwitchGroqModalToLocal}
        onClearSavedKey={handleClearGroqKey}
      />

      {/* YouTube Audio Sync Modal */}
      <YouTubeAudioSyncModal
        open={ytSyncModalOpen}
        onClose={() => {
          setYtSyncModalOpen(false);
          setYtSyncError(null);
        }}
        syncError={ytSyncError}
        syncing={syncingYtAudio}
        onRetrySync={async () => {
          const ok = await syncYouTubeAudioForTarget(source);
          if (ok) setYtSyncModalOpen(false);
        }}
        onConnected={async () => {
          await syncYouTubeAudioForTarget(source);
        }}
      />
    </div>
  );
}

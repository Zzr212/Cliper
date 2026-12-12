import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import {
  AudioLibraryPanel,
  type CustomAudioAsset,
} from './components/AudioLibraryPanel';
import { AuthScreen } from './components/AuthScreen';
import { CaptionsHubPanel, type CaptionsSubTab } from './components/CaptionsHubPanel';
import { ClipStudioLogo } from './components/ClipStudioLogo';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { FullscreenExportModal } from './components/FullscreenExportModal';
import { GroqApiKeyModal } from './components/GroqApiKeyModal';
import { HomeLandingPage } from './components/HomeLandingPage';
import { IconDockBar, type DockTab } from './components/IconDockBar';
import { LandingScreen, type PendingAuthAction } from './components/LandingScreen';
import { MediaLibraryPanel } from './components/MediaLibraryPanel';
import { PlayerFramePicker } from './components/PlayerFramePicker';
import { PlayerStage } from './components/PlayerStage';
import { SupportModal } from './components/SupportModal';
import { TextOverlayPanel } from './components/TextOverlayPanel';
import { TimelineTrackWorkspace } from './components/TimelineTrackWorkspace';
import { VideoBlurPanel } from './components/VideoBlurPanel';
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
  AudioLibraryItem,
  AuthUser,
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  ExportSettings,
  OverlayMediaClip,
  PlayerHeightMode,
  ProjectMediaAsset,
  QueueStatusInfo,
  SampleClip,
  TextOverlayItem,
  TimeRange,
  TimelineAudioClip,
  VideoBlurMode,
  VideoBlurRegion,
  VideoEditSettings,
  VideoSource,
  VideoTimelineClip,
  WatermarkSettings,
} from './types/studio';
import {
  projectSourceCaptionsToTimeline,
  remapCaptionsAcrossTimelineEdit,
  unprojectTimelineCaptionsToSource,
} from './utils/captionTimelineMap';
import { PLATFORM_SPECS, generateSrt } from './utils/captionTiming';
import {
  createAbortError,
  isAbortError,
  uploadBlobInParallelChunks,
} from './utils/chunkedUpload';
import {
  exportClipWithSubtitles,
  type ExportProgressInfo,
} from './utils/canvasExporter';
import { computeInitialOverlayBox } from './utils/overlayMediaLayout';
import {
  computeLassoRegionFromPoints,
  createBlurRegion,
  detectObjectRegionFromRgba,
} from './utils/smartVideoBlur';
import {
  createInitialTimelineClipsWithOutro,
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

type StudioPhase =
  | 'home'
  | 'auth'
  | 'admin'
  | 'landing'
  | 'yt-capture'
  | 'uploading'
  | 'ready'
  | 'studio';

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
  offsetX: 50,
  align: 'center',
  maxWidthPct: 86,
};

const DEFAULT_WATERMARK: WatermarkSettings = {
  enabled: true,
  x: 26,
  y: 10.5,
  scale: 1,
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
  const [studioPhase, setStudioPhase] = useState<StudioPhase>('home');
  // In-memory auth session only (never stored in localStorage / sessionStorage)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authReturnPhase, setAuthReturnPhase] = useState<'home' | 'landing'>('home');
  const [pendingAuthAction, setPendingAuthAction] = useState<PendingAuthAction | null>(null);
  const [autoOpenFilePickerSignal, setAutoOpenFilePickerSignal] = useState(0);
  const [supportOpen, setSupportOpen] = useState(false);

  const [samples, setSamples] = useState<SampleClip[]>([]);
  const [source, setSource] = useState<VideoSource | null>(null);
  const [readySource, setReadySource] = useState<VideoSource | null>(null);
  const [ytCaptureTarget, setYtCaptureTarget] = useState<YouTubeCaptureTarget | null>(null);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{
    pct: number;
    label: string;
    queue?: QueueStatusInfo | null;
  } | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  // Track active upload / extra-media upload / export jobs so leaving, refreshing, or clicking Cancel
  // aborts browser work AND kills server FFmpeg/chunk sessions immediately via /api/jobs/cancel.
  type ActiveServerJobRef = {
    controller: AbortController;
    uploadId?: string;
    jobId?: string;
  };
  const activeUploadRef = useRef<ActiveServerJobRef | null>(null);
  const activeMediaUploadRef = useRef<ActiveServerJobRef | null>(null);
  const activeExportRef = useRef<ActiveServerJobRef | null>(null);
  const activeSyncRef = useRef<ActiveServerJobRef | null>(null);

  const notifyServerCancel = useCallback(
    (payload: { uploadId?: string; jobId?: string }, useBeacon = false) => {
      if (!payload.uploadId && !payload.jobId) return;
      const body = JSON.stringify({
        ...(payload.uploadId ? { uploadId: payload.uploadId } : {}),
        ...(payload.jobId ? { jobId: payload.jobId } : {}),
      });
      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          const sent = navigator.sendBeacon(
            '/api/jobs/cancel',
            new Blob([body], { type: 'application/json' })
          );
          if (sent) return;
        } catch {
          // Fall through to keepalive fetch
        }
      }
      void fetch('/api/jobs/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    },
    []
  );

  const abortAllActiveServerWork = useCallback(
    (useBeacon: boolean) => {
      for (const ref of [activeUploadRef, activeMediaUploadRef, activeExportRef, activeSyncRef]) {
        const current = ref.current;
        if (!current) continue;
        ref.current = null;
        try {
          current.controller.abort();
        } catch {
          // Ignore
        }
        notifyServerCancel(
          { uploadId: current.uploadId, jobId: current.jobId },
          useBeacon
        );
      }
    },
    [notifyServerCancel]
  );

  useEffect(() => {
    const handlePageLeave = () => {
      abortAllActiveServerWork(true);
    };
    window.addEventListener('pagehide', handlePageLeave);
    window.addEventListener('beforeunload', handlePageLeave);
    return () => {
      window.removeEventListener('pagehide', handlePageLeave);
      window.removeEventListener('beforeunload', handlePageLeave);
      abortAllActiveServerWork(true);
    };
  }, [abortAllActiveServerWork]);

  const [timeRange, setTimeRange] = useState<TimeRange>({ start: 0, end: 15 });
  const [timelineClips, setTimelineClips] = useState<VideoTimelineClip[]>(() =>
    createInitialTimelineClipsWithOutro(0, 15)
  );
  const [timelineHistory, setTimelineHistory] = useState<VideoTimelineClip[][]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>('clip-1');

  // Project Media Library & Additional Overlay Media Track Row (below main clip)
  const [projectMedia, setProjectMedia] = useState<ProjectMediaAsset[]>([]);
  const [overlayMediaClips, setOverlayMediaClips] = useState<OverlayMediaClip[]>([]);
  const [selectedOverlayMediaId, setSelectedOverlayMediaId] = useState<string | null>(null);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaUploadLabel, setMediaUploadLabel] = useState<string | null>(null);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);

  // Audio Library, Custom Imported Audio & Timeline Audio Track
  const [audioLibraryItems, setAudioLibraryItems] = useState<AudioLibraryItem[]>([]);
  const [audioLibraryLoading, setAudioLibraryLoading] = useState(false);
  const [audioLibraryError, setAudioLibraryError] = useState<string | null>(null);
  const [customAudioAssets, setCustomAudioAssets] = useState<CustomAudioAsset[]>([]);
  const [audioClips, setAudioClips] = useState<TimelineAudioClip[]>([]);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [audioUploadError, setAudioUploadError] = useState<string | null>(null);

  // Automatic Movable/Resizable/Deletable ClipStudio Watermark
  const [watermark, setWatermark] = useState<WatermarkSettings>(DEFAULT_WATERMARK);
  const [watermarkSelected, setWatermarkSelected] = useState(false);

  // Interactive Frame Caption Selection & Unified Captions Sub-Nav
  const [captionSelected, setCaptionSelected] = useState(false);
  const [captionsSubTab, setCaptionsSubTab] = useState<CaptionsSubTab>('transcript');

  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [playFromStartSeq, setPlayFromStartSeq] = useState(0);

  const [segments, setSegments] = useState<CaptionSegment[]>([]);
  const canonicalSourceSegmentsRef = useRef<CaptionSegment[] | null>(null);
  const [autoResyncedNotice, setAutoResyncedNotice] = useState<string | null>(null);
  const [generatingCaptions, setGeneratingCaptions] = useState(false);

  // Smart Video Object & Region Blur Tool (3 Modes: Hold-to-Detect, Lasso, Frame Zone)
  const [blurRegions, setBlurRegions] = useState<VideoBlurRegion[]>([]);
  const [selectedBlurId, setSelectedBlurId] = useState<string | null>(null);
  const [activeBlurMode, setActiveBlurMode] = useState<VideoBlurMode>('detect');
  const [blurInteractiveEnabled, setBlurInteractiveEnabled] = useState<boolean>(false);
  const [blurDefaultDurationSec, setBlurDefaultDurationSec] = useState<number>(3.0);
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

  const activeStageRatio = useMemo(() => {
    const spec = PLATFORM_SPECS.find((p) => p.id === exportSettings.platform) ?? PLATFORM_SPECS[0];
    return spec.ratioNum / spec.ratioDen;
  }, [exportSettings.platform]);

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

  const applyAutoRetitlingForTimelineChange = useCallback(
    (prevClips: VideoTimelineClip[], nextClips: VideoTimelineClip[]) => {
      setSegments((currSegments) => {
        if (currSegments.length === 0) return currSegments;
        const remapped = remapCaptionsAcrossTimelineEdit(
          currSegments,
          prevClips,
          nextClips,
          canonicalSourceSegmentsRef.current,
          source?.clipStartOffset ?? 0
        );
        if (remapped.updatedSourceSegments.length > 0 && !canonicalSourceSegmentsRef.current) {
          canonicalSourceSegmentsRef.current = remapped.updatedSourceSegments;
        }
        return remapped.timelineSegments;
      });
      setAutoResyncedNotice(
        'Titles were automatically re-synced to match your trimmed video cuts!'
      );
    },
    [source?.clipStartOffset]
  );

  const pushTimelineUpdate = useCallback(
    (nextClips: VideoTimelineClip[]) => {
      setTimelineClips((prev) => {
        setTimelineHistory((hist) => [...hist.slice(-19), prev]);
        applyAutoRetitlingForTimelineChange(prev, nextClips);
        return nextClips;
      });
    },
    [applyAutoRetitlingForTimelineChange]
  );

  const activateSource = useCallback((loaded: VideoSource) => {
    const initialRange = clampTimeRange(0, Math.min(loaded.duration, 180), loaded.duration, 1);
    const initialClips = createInitialTimelineClipsWithOutro(initialRange.start, initialRange.end);
    setSource(loaded);
    setTimeRange(initialRange);
    setTimelineClips(initialClips);
    setTimelineHistory([]);
    setSelectedClipId(initialClips[0].id);
    setProjectMedia([
      {
        id: loaded.id,
        kind: 'video',
        title: loaded.title,
        url: loaded.streamUrl ?? '',
        thumbnailUrl: loaded.thumbnailUrl,
        duration: loaded.duration,
        isPrimary: true,
        createdAt: Date.now(),
      },
    ]);
    setOverlayMediaClips([]);
    setSelectedOverlayMediaId(null);
    setMediaUploadError(null);
    setAudioClips([]);
    setSelectedAudioClipId(null);
    setAudioUploadError(null);
    setBlurRegions([]);
    setSelectedBlurId(null);
    setBlurInteractiveEnabled(false);
    setWatermark(DEFAULT_WATERMARK);
    setWatermarkSelected(false);
    setCaptionSelected(false);
    setCaptionsSubTab('transcript');
    setCurrentTime(0);
    setSegments([]);
    canonicalSourceSegmentsRef.current = loaded.transcriptHint ?? null;
    setAutoResyncedNotice(null);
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

  const loadAudioLibrary = useCallback(async () => {
    setAudioLibraryLoading(true);
    setAudioLibraryError(null);
    try {
      const res = await fetch('/api/audio/library');
      const data = (await res.json()) as { items?: AudioLibraryItem[]; error?: string };
      if (!res.ok || !data.items) {
        throw new Error(data.error || 'Could not load audio library.');
      }
      setAudioLibraryItems(data.items);
    } catch (err) {
      setAudioLibraryError(err instanceof Error ? err.message : 'Failed to load audio library.');
    } finally {
      setAudioLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (studioPhase === 'studio' && audioLibraryItems.length === 0 && !audioLibraryLoading) {
      void loadAudioLibrary();
    }
  }, [studioPhase, audioLibraryItems.length, audioLibraryLoading, loadAudioLibrary]);

  const handleMarkMessagesRead = useCallback(() => {
    if (!authToken) return;
    void fetch('/api/auth/messages/read', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: AuthUser } | null) => {
        if (data?.user) setAuthUser(data.user);
      })
      .catch(() => {});
  }, [authToken]);

  // Page visit telemetry, 15-second active time-spent heartbeat, cookie session restore & live role/ban sync
  useEffect(() => {
    const tz =
      typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
    const screenRes =
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : undefined;
    const language = typeof navigator !== 'undefined' ? navigator.language : undefined;
    const referrer = typeof document !== 'undefined' ? document.referrer : undefined;

    void fetch('/api/analytics/visit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        path: `/${studioPhase}`,
        timezone: tz,
        screenRes,
        language,
        referrer,
        incrementPageView: true,
      }),
      keepalive: true,
    }).catch(() => {});

    let active = true;
    const refreshMe = () => {
      void fetch('/api/auth/me', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      })
        .then(async (r) => {
          if (r.status === 401 && authToken) {
            if (active) {
              setAuthUser(null);
              setAuthToken(null);
            }
            return null;
          }
          return r.ok ? ((await r.json()) as { user?: AuthUser | null; token?: string }) : null;
        })
        .then((data) => {
          if (!active || !data) return;
          if (!data.user) {
            if (authToken) {
              setAuthUser(null);
              setAuthToken(null);
            }
            return;
          }
          setAuthUser(data.user);
          if (!authToken && data.token) {
            setAuthToken(data.token);
          }
        })
        .catch(() => {});
    };

    const sendHeartbeat = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetch('/api/analytics/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          path: `/${studioPhase}`,
          deltaSec: 15,
          timezone: tz,
          screenRes,
          language,
        }),
        keepalive: true,
      }).catch(() => {});
    };

    refreshMe();
    const meTimer = window.setInterval(refreshMe, 4500);
    const hbTimer = window.setInterval(sendHeartbeat, 15000);
    window.addEventListener('focus', refreshMe);
    document.addEventListener('visibilitychange', refreshMe);
    return () => {
      active = false;
      window.clearInterval(meTimer);
      window.clearInterval(hbTimer);
      window.removeEventListener('focus', refreshMe);
      document.removeEventListener('visibilitychange', refreshMe);
    };
  }, [studioPhase, authToken]);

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

  const handleCancelUpload = useCallback(() => {
    const current = activeUploadRef.current;
    activeUploadRef.current = null;
    if (current) {
      try {
        current.controller.abort();
      } catch {
        // Ignore
      }
      notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, false);
    }
    setUploadStatus(null);
    setUploadingFileName(null);
    setReadySource(null);
    setSourceError(null);
    setStudioPhase('landing');
  }, [notifyServerCancel]);

  const handleUploadFile = async (
    file: File,
    customTitle?: string,
    youtubeAudio?: RecordedClipAudioMeta
  ) => {
    // Cancel any previous in-flight upload cleanly before starting a new one
    if (activeUploadRef.current) {
      const prev = activeUploadRef.current;
      activeUploadRef.current = null;
      prev.controller.abort();
      notifyServerCancel({ uploadId: prev.uploadId, jobId: prev.jobId }, false);
    }

    if (!file || file.size <= 0) {
      setSourceError('Selected video file is empty. Please choose a valid video.');
      setStudioPhase('landing');
      return;
    }

    const controller = new AbortController();
    const signal = controller.signal;
    const jobState: ActiveServerJobRef = { controller };
    activeUploadRef.current = jobState;

    const sleepAbortable = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(createAbortError('Upload canceled.'));
          return;
        }
        const timer = window.setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(createAbortError('Upload canceled.'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      });

    setSourceError(null);
    setReadySource(null);
    setYtCaptureTarget(null);
    setUploadingFileName(customTitle || file.name || 'video.mp4');
    setStudioPhase('uploading');
    setUploadStatus({ pct: 4, label: 'Preparing video...' });

    try {
      // Initialize upload session with 15s timeout + automatic retry so it can never hang silently at 4%
      let uploadId: string | undefined;
      let initErr: Error | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (signal.aborted) throw createAbortError('Upload canceled.');
        const attemptCtrl = new AbortController();
        const onOuterAbort = () => attemptCtrl.abort();
        signal.addEventListener('abort', onOuterAbort, { once: true });
        const initTimer = window.setTimeout(() => attemptCtrl.abort(), 15_000);
        try {
          const initRes = await fetch('/api/upload/init', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name || 'video.mp4' }),
            signal: attemptCtrl.signal,
          });
          const initData = await safeJson<{ uploadId?: string; error?: string }>(initRes);
          if (!initRes.ok || !initData.uploadId) {
            throw new Error(initData.error || 'Could not initialize upload.');
          }
          uploadId = initData.uploadId;
          break;
        } catch (err) {
          if (signal.aborted) throw createAbortError('Upload canceled.');
          initErr =
            isAbortError(err)
              ? new Error('Server took too long to start upload. Please try again.')
              : err instanceof Error
              ? err
              : new Error('Could not initialize upload.');
          if (attempt === 0) await sleepAbortable(600);
        } finally {
          window.clearTimeout(initTimer);
          signal.removeEventListener('abort', onOuterAbort);
        }
      }
      if (!uploadId) {
        throw initErr || new Error('Could not initialize upload.');
      }
      jobState.uploadId = uploadId;
      setUploadStatus({ pct: 6, label: 'Uploading video (0%)...' });

      await uploadBlobInParallelChunks({
        blob: file,
        uploadId,
        signal,
        onProgress: (completedChunks, totalChunks, uploadedBytes, totalBytes) => {
          const fraction =
            totalBytes > 0
              ? uploadedBytes / totalBytes
              : completedChunks / Math.max(1, totalChunks);
          const clampedFrac = Math.max(0, Math.min(1, fraction));
          const displayUploadPct = Math.round(clampedFrac * 100);
          const pct = Math.min(82, Math.max(6, Math.round(6 + clampedFrac * 76)));
          setUploadStatus({ pct, label: `Uploading video (${displayUploadPct}%)...` });
        },
      });
      if (signal.aborted) throw createAbortError('Upload canceled.');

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
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        signal,
        body: JSON.stringify({
          uploadId,
          filename: file.name || 'video.mp4',
          async: true,
          ...(youtubeAudio
            ? {
                youtubeAudio: {
                  videoId: youtubeAudio.youtubeVideoId,
                  startSec: youtubeAudio.startSec,
                  endSec: youtubeAudio.endSec,
                  hasCapturedAudio: youtubeAudio.hasCapturedAudio,
                  ...(youtubeAudio.segments && youtubeAudio.segments.length > 1
                    ? { segments: youtubeAudio.segments }
                    : {}),
                },
              }
            : {}),
        }),
      });
      const completeData = await safeJson<{
        source?: VideoSource;
        jobId?: string;
        status?: string;
        queueWaiting?: boolean;
        queuePosition?: number;
        queueTotal?: number;
        error?: string;
      }>(completeRes);
      if (!completeRes.ok || (!completeData.source && !completeData.jobId)) {
        throw new Error(completeData.error || 'Video format processing failed.');
      }

      if (completeData.jobId) {
        jobState.jobId = completeData.jobId;
      }

      if (completeData.queueWaiting) {
        setUploadStatus({
          pct: 86,
          label: 'Waiting in queue...',
          queue: {
            waiting: true,
            position: Math.max(1, completeData.queuePosition ?? 1),
            total: Math.max(1, completeData.queueTotal ?? 1),
          },
        });
      }

      let resolvedSource: VideoSource | undefined = completeData.source;

      // Poll async upload job so slow low-CPU servers never trigger 60s Nginx/Cloudflare 504 timeouts
      if (!resolvedSource && completeData.jobId) {
        const jobId = completeData.jobId;
        const pollStartedAt = Date.now();
        let consecutiveNetErrors = 0;
        let visualPct = 87;

        while (!resolvedSource) {
          if (signal.aborted) throw createAbortError('Upload canceled.');
          if (Date.now() - pollStartedAt > 11 * 60 * 1000) {
            throw new Error('Video optimization took too long on the server. Please try a shorter clip.');
          }
          await sleepAbortable(1200);

          let statusRes: Response;
          try {
            statusRes = await fetch(`/api/upload/status/${encodeURIComponent(jobId)}`, {
              cache: 'no-store',
              signal,
            });
            consecutiveNetErrors = 0;
          } catch (err) {
            if (signal.aborted || isAbortError(err)) throw createAbortError('Upload canceled.');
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
            status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
            progressPct?: number;
            message?: string;
            queueWaiting?: boolean;
            queuePosition?: number;
            queueTotal?: number;
            source?: VideoSource;
            error?: string;
          }>(statusRes);

          if (statusData.status === 'canceled') {
            throw createAbortError(statusData.error || 'Upload canceled.');
          }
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

          const queueInfo: QueueStatusInfo | null = statusData.queueWaiting
            ? {
                waiting: true,
                position: Math.max(1, statusData.queuePosition ?? 1),
                total: Math.max(1, statusData.queueTotal ?? 1),
              }
            : null;

          visualPct = queueInfo
            ? visualPct
            : Math.min(97, Math.max(visualPct + 1, statusData.progressPct ?? visualPct));
          setUploadStatus({
            pct: visualPct,
            label: statusData.message || defaultOptimizeLabel,
            queue: queueInfo,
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

      if (activeUploadRef.current === jobState) {
        activeUploadRef.current = null;
      }
      setUploadStatus({ pct: 100, label: 'Ready' });
      setReadySource(finalSource);
      setStudioPhase('ready');
    } catch (err) {
      if (activeUploadRef.current === jobState) {
        activeUploadRef.current = null;
      }
      if (signal.aborted || isAbortError(err)) {
        // User intentionally canceled or navigated away — return cleanly without error banner
        setStudioPhase('landing');
        setUploadStatus(null);
        return;
      }
      if (jobState.uploadId || jobState.jobId) {
        notifyServerCancel({ uploadId: jobState.uploadId, jobId: jobState.jobId }, false);
      }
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
    if (activeUploadRef.current) {
      const prev = activeUploadRef.current;
      activeUploadRef.current = null;
      prev.controller.abort();
      notifyServerCancel({ uploadId: prev.uploadId, jobId: prev.jobId }, false);
    }
    if (activeSyncRef.current) {
      const prevSync = activeSyncRef.current;
      activeSyncRef.current = null;
      prevSync.controller.abort();
      notifyServerCancel({ jobId: prevSync.jobId }, false);
    }
    setReadySource(null);
    setYtCaptureTarget(null);
    setUploadingFileName(null);
    setUploadStatus(null);
    setSourceError(null);
    setStudioPhase('landing');
  };

  // Auth gate helpers (Full-screen cardless register/login before upload or YouTube capture)
  const handleSignOut = useCallback(() => {
    if (authToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthUser(null);
    setAuthToken(null);
  }, [authToken]);

  const handleRequireAuthForAction = useCallback(
    (action: PendingAuthAction): boolean => {
      if (authUser && authToken) return false;
      setPendingAuthAction(action);
      setAuthMode('register');
      setAuthReturnPhase('landing');
      setStudioPhase('auth');
      return true;
    },
    [authUser, authToken]
  );

  const handleAuthSuccess = useCallback(
    (user: AuthUser, token: string) => {
      setAuthUser(user);
      setAuthToken(token);
      const pending = pendingAuthAction;
      setPendingAuthAction(null);

      if (!pending) {
        setStudioPhase(authReturnPhase);
        return;
      }

      if (pending.kind === 'upload-file') {
        void handleUploadFile(pending.file);
      } else if (pending.kind === 'youtube-clip') {
        handleClipYouTube(pending.url, pending.startSec, pending.endSec);
      } else if (pending.kind === 'upload-click') {
        setStudioPhase('landing');
        setAutoOpenFilePickerSignal((s) => s + 1);
      }
    },
    [pendingAuthAction, authReturnPhase, handleClipYouTube]
  );

  // Probe local file's native pixel dimensions so overlays open with exact resolution aspect ratio
  const probeLocalMediaDimensions = useCallback(
    async (file: File, isImg: boolean): Promise<{ width?: number; height?: number }> => {
      if (typeof window === 'undefined' || typeof URL === 'undefined') return {};
      const objectUrl = URL.createObjectURL(file);
      try {
        if (isImg) {
          return await new Promise((resolve) => {
            const img = new Image();
            const timer = window.setTimeout(() => resolve({}), 2500);
            img.onload = () => {
              window.clearTimeout(timer);
              resolve(
                img.naturalWidth > 0 && img.naturalHeight > 0
                  ? { width: img.naturalWidth, height: img.naturalHeight }
                  : {}
              );
            };
            img.onerror = () => {
              window.clearTimeout(timer);
              resolve({});
            };
            img.src = objectUrl;
          });
        }
        return await new Promise((resolve) => {
          const vid = document.createElement('video');
          vid.preload = 'metadata';
          vid.muted = true;
          const timer = window.setTimeout(() => resolve({}), 3000);
          vid.onloadedmetadata = () => {
            window.clearTimeout(timer);
            resolve(
              vid.videoWidth > 0 && vid.videoHeight > 0
                ? { width: vid.videoWidth, height: vid.videoHeight }
                : {}
            );
          };
          vid.onerror = () => {
            window.clearTimeout(timer);
            resolve({});
          };
          vid.src = objectUrl;
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    },
    []
  );

  // Additional Project Media Upload & Overlay Track Actions
  const handleAddAssetToOverlayTrack = useCallback(
    (asset: ProjectMediaAsset, mode: 'at-playhead' | 'append') => {
      setOverlayMediaClips((prev) => {
        const lastEnd = prev.reduce((m, c) => Math.max(m, c.end), 0);
        const rawStart =
          mode === 'append'
            ? Math.min(Math.max(0, totalTimelineDuration - 0.8), lastEnd)
            : Math.min(Math.max(0, totalTimelineDuration - 0.8), currentTime);
        const clipLen =
          asset.kind === 'image'
            ? Math.min(4, Math.max(1, totalTimelineDuration - rawStart))
            : Math.min(
                Math.max(1, asset.duration || 4),
                Math.max(1, totalTimelineDuration - rawStart)
              );
        const initialBox = computeInitialOverlayBox(
          asset.naturalWidth,
          asset.naturalHeight,
          activeStageRatio,
          asset.kind === 'image' ? 54 : 56
        );
        const newClip: OverlayMediaClip = {
          id: `ov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          assetId: asset.id,
          kind: asset.kind,
          title: asset.title,
          url: asset.url,
          start: Math.round(rawStart * 100) / 100,
          end: Math.round(Math.min(totalTimelineDuration, rawStart + clipLen) * 100) / 100,
          sourceOffset: 0,
          sourceDuration: asset.kind === 'image' ? Math.max(4, totalTimelineDuration) : asset.duration || 4,
          x: 50,
          y: 34,
          widthPct: initialBox.widthPct,
          heightPct: initialBox.heightPct,
          naturalWidth: asset.naturalWidth,
          naturalHeight: asset.naturalHeight,
          lockAspect: true,
          opacity: 1,
          borderRadius: 14,
          fitMode: 'pip',
          muted: asset.kind === 'video',
        };
        setSelectedOverlayMediaId(newClip.id);
        return [...prev, newClip];
      });
    },
    [currentTime, totalTimelineDuration, activeStageRatio]
  );

  const handleUploadAdditionalMedia = useCallback(
    async (file: File) => {
      setMediaUploading(true);
      setMediaUploadError(null);
      const isImg =
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif)$/i.test(file.name || '');

      try {
        const naturalDims = await probeLocalMediaDimensions(file, isImg);

        if (isImg) {
          setMediaUploadLabel('Uploading image...');
          const buf = await file.arrayBuffer();
          const res = await fetch('/api/upload-image', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Filename': encodeURIComponent(file.name || 'image.png'),
            },
            body: buf,
          });
          const data = await safeJson<{
            asset?: Omit<ProjectMediaAsset, 'createdAt'>;
            error?: string;
          }>(res);
          if (!res.ok || !data.asset) {
            throw new Error(data.error || 'Could not upload image.');
          }
          const imgAsset: ProjectMediaAsset = {
            ...data.asset,
            naturalWidth: naturalDims.width,
            naturalHeight: naturalDims.height,
            createdAt: Date.now(),
          };
          setProjectMedia((prev) => [...prev, imgAsset]);
          handleAddAssetToOverlayTrack(imgAsset, 'at-playhead');
          return;
        }

        // Additional video upload via chunked pipeline with abort-on-leave tracking
        const mediaCtrl = new AbortController();
        const mediaJob: ActiveServerJobRef = { controller: mediaCtrl };
        activeMediaUploadRef.current = mediaJob;
        try {
          setMediaUploadLabel('Uploading additional video...');
          const initRes = await fetch('/api/upload/init', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name || 'clip.mp4' }),
            signal: mediaCtrl.signal,
          });
          const initData = await safeJson<{ uploadId?: string; error?: string }>(initRes);
          if (!initRes.ok || !initData.uploadId) {
            throw new Error(initData.error || 'Could not start video upload.');
          }
          mediaJob.uploadId = initData.uploadId;

          await uploadBlobInParallelChunks({
            blob: file,
            uploadId: initData.uploadId,
            signal: mediaCtrl.signal,
            onProgress: (completed, total, uploadedBytes, totalBytes) => {
              const frac =
                totalBytes > 0 ? uploadedBytes / totalBytes : completed / Math.max(1, total);
              setMediaUploadLabel(`Uploading (${Math.round(frac * 80)}%)...`);
            },
          });

          setMediaUploadLabel('Optimizing video...');
          const completeRes = await fetch('/api/upload/complete?async=1', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: mediaCtrl.signal,
            body: JSON.stringify({
              uploadId: initData.uploadId,
              filename: file.name || 'clip.mp4',
              async: true,
            }),
          });
          const comp = await safeJson<{
            source?: VideoSource;
            jobId?: string;
            queueWaiting?: boolean;
            queuePosition?: number;
            queueTotal?: number;
            error?: string;
          }>(completeRes);
          if (!completeRes.ok || (!comp.source && !comp.jobId)) {
            throw new Error(comp.error || 'Video optimization failed.');
          }
          if (comp.jobId) mediaJob.jobId = comp.jobId;

          let resolved = comp.source;
          if (!resolved && comp.jobId) {
            while (!resolved) {
              if (mediaCtrl.signal.aborted) throw createAbortError('Upload canceled.');
              await new Promise((r) => window.setTimeout(r, 1200));
              const stRes = await fetch(`/api/upload/status/${encodeURIComponent(comp.jobId)}`, {
                cache: 'no-store',
                signal: mediaCtrl.signal,
              });
              const st = await safeJson<{
                status?: string;
                source?: VideoSource;
                queueWaiting?: boolean;
                queuePosition?: number;
                queueTotal?: number;
                error?: string;
              }>(stRes);
              if (st.status === 'canceled') throw createAbortError('Upload canceled.');
              if (!stRes.ok || st.status === 'error') {
                throw new Error(st.error || 'Video optimization failed.');
              }
              if (st.status === 'ready' && st.source) {
                resolved = st.source;
                break;
              }
              if (st.queueWaiting) {
                setMediaUploadLabel(`Queue ${st.queuePosition ?? 1}/${st.queueTotal ?? 1}`);
              }
            }
          }
          if (!resolved) throw new Error('Video optimization failed.');

          const nextAsset: ProjectMediaAsset = {
            id: resolved.id,
            kind: 'video',
            title: resolved.title,
            url: resolved.streamUrl ?? '',
            thumbnailUrl: resolved.thumbnailUrl,
            duration: resolved.duration,
            naturalWidth: naturalDims.width,
            naturalHeight: naturalDims.height,
            isPrimary: false,
            createdAt: Date.now(),
          };
          setProjectMedia((prev) => [...prev, nextAsset]);
          handleAddAssetToOverlayTrack(nextAsset, 'at-playhead');
        } finally {
          if (activeMediaUploadRef.current === mediaJob) {
            activeMediaUploadRef.current = null;
          }
        }
      } catch (err) {
        if (!isAbortError(err)) {
          setMediaUploadError(err instanceof Error ? err.message : 'Could not upload media file.');
        }
      } finally {
        setMediaUploading(false);
        setMediaUploadLabel(null);
      }
    },
    [handleAddAssetToOverlayTrack, probeLocalMediaDimensions]
  );

  const handleUpdateOverlayMedia = useCallback(
    (id: string, patch: Partial<OverlayMediaClip>) => {
      setOverlayMediaClips((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
      );
    },
    []
  );

  const handleDeleteOverlayMedia = useCallback((id: string) => {
    setOverlayMediaClips((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSelectedOverlayMediaId((curr) => (curr === id ? next[0]?.id ?? null : curr));
      return next;
    });
  }, []);

  const handleRemoveProjectAsset = useCallback((assetId: string) => {
    setProjectMedia((prev) => prev.filter((a) => a.isPrimary || a.id !== assetId));
    setOverlayMediaClips((prev) => prev.filter((c) => c.assetId !== assetId));
  }, []);

  // Audio Library, Custom Audio Upload & Audio Timeline Actions
  const handleAddAudioSource = useCallback(
    (
      opts: {
        sourceId: string;
        kind: 'music' | 'sfx' | 'custom';
        title: string;
        genre?: string;
        url: string;
        durationSec: number;
        defaultVolume?: number;
      },
      mode: 'at-playhead' | 'full'
    ) => {
      const safeTotal = Math.max(0.5, totalTimelineDuration);
      const start = mode === 'full' ? 0 : Math.min(Math.max(0, currentTime), Math.max(0, safeTotal - 0.3));
      const desiredLen =
        mode === 'full'
          ? safeTotal
          : opts.kind === 'sfx'
          ? Math.min(Math.max(0.5, opts.durationSec), safeTotal - start)
          : Math.min(Math.max(1.5, opts.durationSec), safeTotal - start);
      const end = Math.round(Math.min(safeTotal, start + desiredLen) * 100) / 100;
      const shouldLoop = mode === 'full' && opts.kind !== 'sfx' && end - start > opts.durationSec;
      const newClip: TimelineAudioClip = {
        id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        sourceId: opts.sourceId,
        kind: opts.kind,
        title: opts.title,
        genre: opts.genre,
        url: opts.url,
        start: Math.round(start * 100) / 100,
        end: Math.max(Math.round((start + 0.3) * 100) / 100, end),
        sourceOffset: 0,
        sourceDuration: opts.durationSec,
        volume: opts.defaultVolume ?? (opts.kind === 'sfx' ? 85 : 55),
        muted: false,
        loop: shouldLoop,
        fadeInSec: opts.kind === 'sfx' ? 0 : 0.4,
        fadeOutSec: opts.kind === 'sfx' ? 0 : 0.6,
      };
      setAudioClips((prev) => [...prev, newClip]);
      setSelectedAudioClipId(newClip.id);
    },
    [currentTime, totalTimelineDuration]
  );

  const handleUploadCustomAudio = useCallback(
    async (file: File) => {
      setAudioUploading(true);
      setAudioUploadError(null);
      try {
        const buf = await file.arrayBuffer();
        const res = await fetch('/api/upload-audio', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(file.name || 'audio.mp3'),
          },
          body: buf,
        });
        const data = await safeJson<{ asset?: CustomAudioAsset; error?: string }>(res);
        if (!res.ok || !data.asset) {
          throw new Error(data.error || 'Could not import audio file.');
        }
        setCustomAudioAssets((prev) => [data.asset!, ...prev]);
        handleAddAudioSource(
          {
            sourceId: data.asset.sourceId,
            kind: 'custom',
            title: data.asset.title,
            url: data.asset.url,
            durationSec: data.asset.duration,
            defaultVolume: 65,
          },
          'at-playhead'
        );
      } catch (err) {
        setAudioUploadError(err instanceof Error ? err.message : 'Failed to import audio.');
      } finally {
        setAudioUploading(false);
      }
    },
    [handleAddAudioSource]
  );

  const handleUpdateAudioClip = useCallback((id: string, patch: Partial<TimelineAudioClip>) => {
    setAudioClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const handleDeleteAudioClip = useCallback((id: string) => {
    setAudioClips((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSelectedAudioClipId((curr) => (curr === id ? next[0]?.id ?? null : curr));
      return next;
    });
  }, []);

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
      setTimelineClips((prev) => {
        const next = trimTimelineClipEdge(prev, clipId, edge, deltaSourceSec, maxDur);
        applyAutoRetitlingForTimelineChange(prev, next);
        return next;
      });
    },
    [source?.duration, applyAutoRetitlingForTimelineChange]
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
      setTimelineClips((curr) => {
        applyAutoRetitlingForTimelineChange(curr, previous);
        return previous;
      });
      setSelectedClipId(previous[0]?.id ?? 'clip-1');
      return hist.slice(0, -1);
    });
  }, [applyAutoRetitlingForTimelineChange]);

  const handleResyncTitlesToCuts = useCallback(() => {
    const baseSource =
      canonicalSourceSegmentsRef.current && canonicalSourceSegmentsRef.current.length > 0
        ? canonicalSourceSegmentsRef.current
        : source?.transcriptHint && source.transcriptHint.length > 0
          ? source.transcriptHint
          : unprojectTimelineCaptionsToSource(segments, timelineClips);

    if (!baseSource || baseSource.length === 0) return;
    canonicalSourceSegmentsRef.current = baseSource;
    const projected = projectSourceCaptionsToTimeline(
      baseSource,
      timelineClips,
      source?.clipStartOffset ?? 0
    );
    setSegments(projected);
    setAutoResyncedNotice(
      `Titles (${projected.length}) have been accurately re-synced to your current video cuts!`
    );
  }, [segments, timelineClips, source?.transcriptHint, source?.clipStartOffset]);

  // Smart Video Blur Tool Actions (Mode 1 Hold-to-Detect, Mode 2 Lasso, Mode 3 Frame Zone)
  const handleHoldDetectObjectAtPoint = useCallback(
    (xPct: number, yPct: number, videoEl: HTMLVideoElement | null) => {
      let diagnosis = {
        x: xPct,
        y: yPct,
        widthPct: 26,
        heightPct: 20,
        confidence: 0.91,
        objectCategoryHint: 'Vehicle / Object in frame',
        dominantRgb: [120, 130, 140] as [number, number, number],
      };

      if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        try {
          const probeCanvas = document.createElement('canvas');
          probeCanvas.width = 64;
          probeCanvas.height = 64;
          const pCtx = probeCanvas.getContext('2d');
          if (pCtx) {
            pCtx.drawImage(videoEl, 0, 0, 64, 64);
            const imgData = pCtx.getImageData(0, 0, 64, 64);
            diagnosis = detectObjectRegionFromRgba(imgData.data, 64, 64, xPct, yPct);
          }
        } catch {
          // Cross-origin fallback uses geometric diagnosis around seed point
        }
      }

      const startSec = Math.round(currentTime * 100) / 100;
      const endSec = Math.round(
        Math.min(totalTimelineDuration, startSec + blurDefaultDurationSec) * 100
      ) / 100;

      const newRegion = createBlurRegion({
        mode: 'detect',
        style: 'gaussian',
        start: startSec,
        durationSec: blurDefaultDurationSec,
        maxTimelineDuration: totalTimelineDuration,
        x: diagnosis.x,
        y: diagnosis.y,
        widthPct: diagnosis.widthPct,
        heightPct: diagnosis.heightPct,
        intensity: 24,
        feather: 12,
        confirmed: false, // Ask user to confirm detection first!
        label: `${diagnosis.objectCategoryHint} (${Math.round(diagnosis.confidence * 100)}%)`,
        keyframes: [
          {
            time: startSec,
            x: diagnosis.x,
            y: diagnosis.y,
            widthPct: diagnosis.widthPct,
            heightPct: diagnosis.heightPct,
          },
          {
            time: endSec,
            x: diagnosis.x,
            y: diagnosis.y,
            widthPct: diagnosis.widthPct,
            heightPct: diagnosis.heightPct,
          },
        ],
      });

      setBlurRegions((prev) => [...prev, newRegion]);
      setSelectedBlurId(newRegion.id);
      setActiveDockTab('blur');
    },
    [currentTime, totalTimelineDuration, blurDefaultDurationSec]
  );

  const handleFinishLassoPoints = useCallback(
    (points: Array<{ x: number; y: number }>) => {
      const fitted = computeLassoRegionFromPoints(points);
      const newRegion = createBlurRegion({
        mode: 'lasso',
        style: 'gaussian',
        start: currentTime,
        durationSec: blurDefaultDurationSec,
        maxTimelineDuration: totalTimelineDuration,
        x: fitted.x,
        y: fitted.y,
        widthPct: fitted.widthPct,
        heightPct: fitted.heightPct,
        intensity: 24,
        feather: 14,
        confirmed: true,
        label: 'Circled Object (Lasso)',
        polygonPoints: fitted.polygonPoints,
      });
      setBlurRegions((prev) => [...prev, newRegion]);
      setSelectedBlurId(newRegion.id);
    },
    [currentTime, blurDefaultDurationSec, totalTimelineDuration]
  );

  const handleCreateFrameZoneBox = useCallback(
    (xPct: number, yPct: number, wPct: number, hPct: number) => {
      const newRegion = createBlurRegion({
        mode: 'frame-zone',
        style: 'gaussian',
        start: currentTime,
        durationSec: blurDefaultDurationSec,
        maxTimelineDuration: totalTimelineDuration,
        x: xPct,
        y: yPct,
        widthPct: wPct,
        heightPct: hPct,
        intensity: 26,
        feather: 8,
        confirmed: true,
        label: 'Frame Region (Frame Blur)',
      });
      setBlurRegions((prev) => [...prev, newRegion]);
      setSelectedBlurId(newRegion.id);
    },
    [currentTime, blurDefaultDurationSec, totalTimelineDuration]
  );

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

      // Store canonical source-time segments and project strictly onto active timeline cuts
      // so any trimmed-out or deleted sections of a YouTube or uploaded video are excluded!
      canonicalSourceSegmentsRef.current = data.segments;
      const projectedToCuts = projectSourceCaptionsToTimeline(
        data.segments,
        timelineClips,
        source.clipStartOffset ?? 0
      );
      const finalSegments = projectedToCuts.length > 0 ? projectedToCuts : data.segments;
      setSegments(finalSegments);
      if (data.detectedLanguage) {
        setLastDetectedLanguage(data.detectedLanguage);
      }
      if (data.hasAudio) {
        setSource((prev) => (prev && !prev.hasAudio ? { ...prev, hasAudio: true } : prev));
      }
      setPendingAiCaptionOpts(null);
      setGroqModalOpen(false);
      setSeekRequest({ time: finalSegments[0].start, seq: Date.now() });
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

  const handleCancelExport = useCallback(() => {
    const current = activeExportRef.current;
    activeExportRef.current = null;
    if (current) {
      try {
        current.controller.abort();
      } catch {
        // Ignore
      }
      notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, false);
    }
    setExporting(false);
    setExportProgress(null);
    setExportError(null);
  }, [notifyServerCancel]);

  const handleStartExport = async () => {
    if (!source || !source.streamUrl || source.embedOnly) return;
    if (activeExportRef.current) {
      handleCancelExport();
    }
    const controller = new AbortController();
    const jobState: ActiveServerJobRef = { controller };
    activeExportRef.current = jobState;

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
        overlayMediaClips,
        audioClips,
        blurRegions,
        textOverlays,
        watermark,
        segments,
        style: activeStyle,
        position,
        overrides,
        settings: exportSettings,
        videoEdit,
        videoFilter: activeFilter,
        filterIntensity,
        authToken,
        onProgress: setExportProgress,
        signal: controller.signal,
        onServerJobUpdate: (info) => {
          if (info.uploadId) jobState.uploadId = info.uploadId;
          if (info.jobId) jobState.jobId = info.jobId;
        },
      });

      const objectUrl = URL.createObjectURL(blob);
      setDownloadResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url: objectUrl, filename, audioStatus };
      });
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) {
        setExportError(null);
      } else {
        if (jobState.uploadId || jobState.jobId) {
          notifyServerCancel({ uploadId: jobState.uploadId, jobId: jobState.jobId }, false);
        }
        setExportError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      if (activeExportRef.current === jobState) {
        activeExportRef.current = null;
      }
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

  const syncYouTubeAudioForTarget = useCallback(
    async (targetSource: VideoSource | null) => {
      if (!targetSource || !targetSource.youtubeId || targetSource.embedOnly) return false;
      if (activeSyncRef.current) {
        const prevSync = activeSyncRef.current;
        activeSyncRef.current = null;
        try {
          prevSync.controller.abort();
        } catch {
          // Ignore
        }
        notifyServerCancel({ jobId: prevSync.jobId }, false);
      }

      const controller = new AbortController();
      const syncJobState: ActiveServerJobRef = { controller };
      activeSyncRef.current = syncJobState;

      setSyncingYtAudio(true);
      setYtSyncError(null);
      try {
        const spanFromOffsets =
          typeof targetSource.clipEndOffset === 'number' &&
          typeof targetSource.clipStartOffset === 'number' &&
          targetSource.clipEndOffset > targetSource.clipStartOffset
            ? targetSource.clipEndOffset - targetSource.clipStartOffset
            : 0;
        const effectiveClipDuration = Math.max(targetSource.duration || 0, spanFromOffsets, 5);
        const res = await fetch(
          `/api/media/${encodeURIComponent(targetSource.id)}/sync-youtube-audio?async=1`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              youtubeId: targetSource.youtubeId,
              clipStartOffset: targetSource.clipStartOffset ?? 0,
              clipDuration: effectiveClipDuration,
              async: true,
            }),
          }
        );
        const data = await safeJson<{
          ok?: boolean;
          jobId?: string;
          status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
          hasAudio?: boolean;
          streamUrl?: string;
          error?: string;
        }>(res);

        if (data.jobId) {
          syncJobState.jobId = data.jobId;
        }

        let finalHasAudio = Boolean(res.ok && data.hasAudio);
        let finalStreamUrl = data.streamUrl;
        let finalError = data.error;

        if (res.ok && data.jobId && !finalHasAudio) {
          const startedAt = Date.now();
          let netErrors = 0;
          while (Date.now() - startedAt < 3 * 60 * 1000) {
            if (controller.signal.aborted) return false;
            await new Promise((r) => window.setTimeout(r, 800));
            if (controller.signal.aborted) return false;
            let pollRes: Response;
            try {
              pollRes = await fetch(
                `/api/media/sync-status/${encodeURIComponent(data.jobId)}`,
                { cache: 'no-store', signal: controller.signal }
              );
              netErrors = 0;
            } catch (pollErr) {
              if (controller.signal.aborted || isAbortError(pollErr)) return false;
              netErrors += 1;
              if (netErrors >= 8) {
                finalError = 'Connection interrupted while syncing YouTube audio. Please try again.';
                break;
              }
              continue;
            }

            if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504) {
              netErrors += 1;
              if (netErrors >= 8) {
                finalError = `Server temporarily busy (${pollRes.status}). Please retry audio sync.`;
                break;
              }
              continue;
            }

            const pollData = await safeJson<{
              status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
              hasAudio?: boolean;
              streamUrl?: string;
              error?: string;
            }>(pollRes);

            if (pollData.status === 'canceled') {
              return false;
            }
            if (!pollRes.ok || pollData.status === 'error') {
              finalError =
                pollData.error ||
                'YouTube temporarily blocked audio extraction for this video. Try Relink Device and retry.';
              break;
            }
            if (pollData.status === 'ready' && pollData.hasAudio) {
              finalHasAudio = true;
              finalStreamUrl = pollData.streamUrl;
              break;
            }
          }
        }

        if (controller.signal.aborted) return false;

        if (finalHasAudio) {
          const nextStream = finalStreamUrl || targetSource.streamUrl;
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
          finalError ||
            'YouTube temporarily blocked audio extraction for this video. Try clicking Retry Sync Audio or Relink Device.'
        );
        return false;
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) {
          if (syncJobState.jobId) {
            notifyServerCancel({ jobId: syncJobState.jobId }, false);
          }
          return false;
        }
        setYtSyncError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not connect to server to sync YouTube audio. Please try again.'
        );
        return false;
      } finally {
        if (activeSyncRef.current === syncJobState) {
          activeSyncRef.current = null;
        }
        setSyncingYtAudio(false);
      }
    },
    [notifyServerCancel]
  );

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

  // Phase 0: Modern Minimal Multi-Hero Home Page
  if (studioPhase === 'home') {
    return (
      <>
        <HomeLandingPage
          onCreateClip={() => setStudioPhase('landing')}
          onOpenAuth={(mode) => {
            setPendingAuthAction(null);
            setAuthMode(mode);
            setAuthReturnPhase('home');
            setStudioPhase('auth');
          }}
          authUser={authUser}
          onSignOut={handleSignOut}
          onOpenSupport={() => setSupportOpen(true)}
          onOpenAdmin={authUser?.role === 'admin' ? () => setStudioPhase('admin') : undefined}
          onMarkMessagesRead={handleMarkMessagesRead}
        />
        <SupportModal
          open={supportOpen}
          onClose={() => setSupportOpen(false)}
          authUser={authUser}
          authToken={authToken}
        />
        <CookieConsentBanner
          onApplyPreferredPlatform={(platform) =>
            setExportSettings((prev) => ({ ...prev, platform }))
          }
        />
      </>
    );
  }

  // Phase 0a: Administrator Dashboard (strictly gated to role === 'admin')
  if (studioPhase === 'admin' && authUser?.role === 'admin' && authToken) {
    return (
      <AdminDashboard
        authUser={authUser}
        authToken={authToken}
        onBackHome={() => setStudioPhase('home')}
        onSignOut={() => {
          handleSignOut();
          setStudioPhase('home');
        }}
      />
    );
  }

  // Phase 0b: Full-Screen Cardless Registration / Sign In Screen
  if (studioPhase === 'auth') {
    const contextReason =
      pendingAuthAction?.kind === 'youtube-clip'
        ? 'Sign in or create your free ClipStudio account to clip and edit this YouTube video.'
        : pendingAuthAction?.kind === 'upload-file' || pendingAuthAction?.kind === 'upload-click'
        ? 'Sign in or create your free ClipStudio account to upload and edit your video.'
        : null;

    return (
      <AuthScreen
        initialMode={authMode}
        contextReason={contextReason}
        onSuccess={handleAuthSuccess}
        onBack={() => {
          setPendingAuthAction(null);
          setStudioPhase(authReturnPhase);
        }}
      />
    );
  }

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

  // Phase 1-3: Zero-scroll Landing, Animated Upload Loading (with Queue), and Ready ("Done")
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
          onCancelUpload={handleCancelUpload}
          syncingYtAudio={syncingYtAudio}
          onSyncYouTubeAudio={() => void handleRequestSyncYouTubeAudio()}
          authUser={authUser}
          onRequireAuth={handleRequireAuthForAction}
          onBackHome={() => setStudioPhase('home')}
          onSignOut={handleSignOut}
          onOpenSupport={() => setSupportOpen(true)}
          onOpenAdmin={authUser?.role === 'admin' ? () => setStudioPhase('admin') : undefined}
          autoOpenFilePickerSignal={autoOpenFilePickerSignal}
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
          onConnected={() => syncYouTubeAudioForTarget(readySource)}
        />
        <SupportModal
          open={supportOpen}
          onClose={() => setSupportOpen(false)}
          authUser={authUser}
          authToken={authToken}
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

        {/* Top-center CSS Icon Frame Picker + Background Blur Toggle */}
        <PlayerFramePicker
          platform={exportSettings.platform}
          onSelectPlatform={(platform) =>
            setExportSettings((prev) => ({ ...prev, platform }))
          }
          fitMode={exportSettings.fitMode}
          onChangeFitMode={(fitMode) =>
            setExportSettings((prev) => ({ ...prev, fitMode }))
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
          overlayMediaClips={overlayMediaClips}
          selectedOverlayMediaId={selectedOverlayMediaId}
          onSelectOverlayMedia={setSelectedOverlayMediaId}
          onUpdateOverlayMedia={handleUpdateOverlayMedia}
          onDeleteOverlayMedia={handleDeleteOverlayMedia}
          watermark={watermark}
          watermarkSelected={watermarkSelected}
          onSelectWatermark={setWatermarkSelected}
          onChangeWatermark={(patch) => setWatermark((prev) => ({ ...prev, ...patch }))}
          onDeleteWatermark={() => {
            setWatermark((prev) => ({ ...prev, enabled: false }));
            setWatermarkSelected(false);
          }}
          captionSelected={captionSelected}
          onSelectCaption={setCaptionSelected}
          onChangeCaptionPosition={setPosition}
          onChangeCaptionFontScale={(nextScale) =>
            setOverrides((prev) => ({ ...prev, fontSizeScale: nextScale }))
          }
          audioClips={audioClips}
          blurRegions={blurRegions}
          selectedBlurId={selectedBlurId}
          blurInteractiveEnabled={blurInteractiveEnabled || activeDockTab === 'blur'}
          activeBlurMode={activeBlurMode}
          onSelectBlurId={setSelectedBlurId}
          onUpdateBlurRegion={(id, patch) =>
            setBlurRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
          }
          onDeleteBlurRegion={(id) =>
            setBlurRegions((prev) => prev.filter((r) => r.id !== id))
          }
          onHoldDetectObjectAtPoint={handleHoldDetectObjectAtPoint}
          onFinishLassoPoints={handleFinishLassoPoints}
          onCreateFrameZoneBox={handleCreateFrameZoneBox}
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
            overlayMediaClips={overlayMediaClips}
            selectedOverlayMediaId={selectedOverlayMediaId}
            onSelectOverlayMedia={setSelectedOverlayMediaId}
            onUpdateOverlayMedia={handleUpdateOverlayMedia}
            onDeleteOverlayMedia={handleDeleteOverlayMedia}
            audioClips={audioClips}
            selectedAudioClipId={selectedAudioClipId}
            onSelectAudioClip={setSelectedAudioClipId}
            onUpdateAudioClip={handleUpdateAudioClip}
            onDeleteAudioClip={handleDeleteAudioClip}
            onOpenAudioLibrary={() => setActiveDockTab('audio')}
          />
        )}

        {activeDockTab === 'media' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <MediaLibraryPanel
              assets={projectMedia}
              overlayClips={overlayMediaClips}
              selectedOverlayId={selectedOverlayMediaId}
              stageRatio={activeStageRatio}
              uploading={mediaUploading}
              uploadLabel={mediaUploadLabel}
              uploadError={mediaUploadError}
              onUploadMediaFile={handleUploadAdditionalMedia}
              onAddAssetToTrack={handleAddAssetToOverlayTrack}
              onSelectOverlay={setSelectedOverlayMediaId}
              onUpdateOverlay={handleUpdateOverlayMedia}
              onDeleteOverlay={handleDeleteOverlayMedia}
              onRemoveAsset={handleRemoveProjectAsset}
            />
          </div>
        )}

        {activeDockTab === 'audio' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <AudioLibraryPanel
              libraryItems={audioLibraryItems}
              libraryLoading={audioLibraryLoading}
              libraryError={audioLibraryError}
              onRetryLoadLibrary={() => void loadAudioLibrary()}
              customAudioAssets={customAudioAssets}
              uploading={audioUploading}
              uploadError={audioUploadError}
              onUploadAudioFile={handleUploadCustomAudio}
              audioClips={audioClips}
              selectedAudioClipId={selectedAudioClipId}
              totalDuration={totalTimelineDuration}
              currentTime={currentTime}
              onSelectAudioClip={setSelectedAudioClipId}
              onAddLibraryTrack={(item, mode) =>
                handleAddAudioSource(
                  {
                    sourceId: `lib:${item.id}`,
                    kind: item.kind,
                    title: item.title,
                    genre: item.genre,
                    url: item.url,
                    durationSec: item.durationSec,
                    defaultVolume: item.defaultVolume,
                  },
                  mode
                )
              }
              onAddCustomAudio={(asset, mode) =>
                handleAddAudioSource(
                  {
                    sourceId: asset.sourceId,
                    kind: 'custom',
                    title: asset.title,
                    url: asset.url,
                    durationSec: asset.duration,
                    defaultVolume: 65,
                  },
                  mode
                )
              }
              onUpdateAudioClip={handleUpdateAudioClip}
              onDeleteAudioClip={handleDeleteAudioClip}
            />
          </div>
        )}

        {activeDockTab === 'captions' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <CaptionsHubPanel
              subTab={captionsSubTab}
              onChangeSubTab={setCaptionsSubTab}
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
              selectedStyleId={selectedStyleId}
              onSelectStyle={handleSelectStyle}
              stylePreset={activeStyle}
              position={position}
              onChangePosition={setPosition}
              overrides={overrides}
              onChangeOverrides={setOverrides}
              onResetOverrides={() => {
                setPosition(DEFAULT_POSITION);
                setOverrides(makeDefaultOverrides(activeStyle));
              }}
              totalTimelineDuration={totalTimelineDuration}
              onAddVoiceOverAudioClip={(clip) => {
                setAudioClips((prev) => [...prev, clip]);
                setSelectedAudioClipId(clip.id);
              }}
              onResyncTitlesToCuts={handleResyncTitlesToCuts}
              autoResyncedNotice={autoResyncedNotice}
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
              onOpenVoiceOverStudio={() => {
                setCaptionsSubTab('voiceover');
                setActiveDockTab('captions');
              }}
            />
          </div>
        )}

        {activeDockTab === 'blur' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <VideoBlurPanel
              blurRegions={blurRegions}
              selectedBlurId={selectedBlurId}
              activeBlurMode={activeBlurMode}
              blurInteractiveEnabled={blurInteractiveEnabled || activeDockTab === 'blur'}
              defaultDurationSec={blurDefaultDurationSec}
              currentTime={currentTime}
              totalTimelineDuration={totalTimelineDuration}
              onSelectBlurId={setSelectedBlurId}
              onChangeActiveBlurMode={setActiveBlurMode}
              onToggleBlurInteractive={setBlurInteractiveEnabled}
              onChangeDefaultDurationSec={setBlurDefaultDurationSec}
              onAddBlurRegion={(region) => setBlurRegions((prev) => [...prev, region])}
              onUpdateBlurRegion={(id, patch) =>
                setBlurRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteBlurRegion={(id) =>
                setBlurRegions((prev) => prev.filter((r) => r.id !== id))
              }
              onClearAllBlurRegions={() => {
                setBlurRegions([]);
                setSelectedBlurId(null);
              }}
              onTriggerAutoDetectAtCenter={() => handleHoldDetectObjectAtPoint(50, 52, null)}
              onSeekTimeline={(t) => setSeekRequest({ time: t, seq: Date.now() })}
            />
          </div>
        )}

        {activeDockTab === 'video-edit' && (
          <div className="mx-auto w-full max-w-4xl p-3 sm:p-4">
            <VideoEditPanel
              edit={videoEdit}
              onChangeEdit={setVideoEdit}
              onResetEdit={() => setVideoEdit(DEFAULT_VIDEO_EDIT)}
              fitMode={exportSettings.fitMode}
              onChangeFitMode={(fitMode) =>
                setExportSettings((prev) => ({ ...prev, fitMode }))
              }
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
        extraAudioCount={audioClips.filter((c) => !c.muted).length}
        hasCaptions={segments.length > 0}
        exporting={exporting}
        progress={exportProgress}
        exportError={exportError}
        downloadResult={downloadResult}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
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
        onConnected={() => syncYouTubeAudioForTarget(source)}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  Film,
  Keyboard,
  Library,
  Rows2,
  Scissors,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import {
  AudioLibraryPanel,
  type CustomAudioAsset,
} from './components/AudioLibraryPanel';
import { AuthScreen } from './components/AuthScreen';
import { CaptionsHubPanel, type CaptionsSubTab } from './components/CaptionsHubPanel';
import { ClipStudioLogo } from './components/ClipStudioLogo';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { CreatorLibraryScreen } from './components/CreatorLibraryScreen';
import { FullscreenExportModal } from './components/FullscreenExportModal';
import { GroqApiKeyModal } from './components/GroqApiKeyModal';
import { HomeLandingPage } from './components/HomeLandingPage';
import { IconDockBar, type DockTab } from './components/IconDockBar';
import { LandingScreen, type PendingAuthAction } from './components/LandingScreen';
import { MediaLibraryPanel } from './components/MediaLibraryPanel';
import { MyClipsPage } from './components/MyClipsPage';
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
  AutoClipBatchJob,
  AutoClipCreateRequest,
  AutoClipItem,
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  DesktopEditorLayoutMode,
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
import type { BackgroundJobClientView } from './utils/backgroundJobStore';
import { advanceResumedProgressPct } from './utils/ffmpegProgress';
import {
  compactSegmentsForHandoff,
  resolveUploadJobStatusUrl,
  selectPrimaryPendingJob,
  shouldPreserveUploadOnPageLeave,
  type CompactExportHandoffRecipe,
} from './utils/backgroundJobResume';
import {
  applyCaptionPositionWithScope,
  applyEditChangeWithScope,
  isTimelineSplit,
  resolveEffectiveCaptionPosition,
  resolveEffectiveClipEdit,
  type ClipEditScope,
} from './utils/clipScopeUtils';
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
  extractObjectTemplateFromRgba,
  trackObjectTemplateNccFromRgba,
} from './utils/smartVideoBlur';
import type {
  CreatorNotificationItem,
  CreatorVideoEntry,
  FavoriteYouTubeCreator,
} from './utils/creatorLibrary';
import {
  createInitialTimelineClipsWithOutro,
  deleteTimelineClip,
  duplicateTimelineClip,
  getClipTimelineSpans,
  getTotalTimelineDuration,
  isOutroClip,
  mapTimelineTimeToClip,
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
  | 'my-clips'
  | 'library'
  | 'landing'
  | 'yt-capture'
  | 'uploading'
  | 'ready'
  | 'studio';

const GROQ_KEY_STORAGE_KEY = 'klipstudio_groq_api_key';
const DESKTOP_LAYOUT_STORAGE_KEY = 'clipstudio_desktop_layout_mode';
const GUEST_OWNER_STORAGE_KEY = 'clipstudio_guest_owner_id';

function readStoredGroqKey(): string {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(GROQ_KEY_STORAGE_KEY) ?? '' : '';
  } catch {
    return '';
  }
}

function readStoredDesktopLayout(): DesktopEditorLayoutMode {
  try {
    const raw =
      typeof window !== 'undefined' ? window.localStorage.getItem(DESKTOP_LAYOUT_STORAGE_KEY) : null;
    return raw === 'classic-stack' ? 'classic-stack' : 'pro-split';
  } catch {
    return 'pro-split';
  }
}

function getOrCreateGuestOwnerId(): string {
  try {
    if (typeof window === 'undefined') return 'guest-server001';
    const existing = window.localStorage.getItem(GUEST_OWNER_STORAGE_KEY);
    if (existing && /^guest-[a-zA-Z0-9_-]{6,48}$/.test(existing)) return existing;
    const created = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(GUEST_OWNER_STORAGE_KEY, created);
    return created;
  } catch {
    return `guest-session-${Date.now().toString(36)}`;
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
  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authToken;
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authReturnPhase, setAuthReturnPhase] = useState<'home' | 'landing'>('home');
  const [pendingAuthAction, setPendingAuthAction] = useState<PendingAuthAction | null>(null);
  const [autoOpenFilePickerSignal, setAutoOpenFilePickerSignal] = useState(0);
  const [supportOpen, setSupportOpen] = useState(false);

  // My Clips (Auto-Clipper) & Favorite YouTube Creators Library State
  const [myClipsJobs, setMyClipsJobs] = useState<AutoClipBatchJob[]>([]);
  const [myClipsItems, setMyClipsItems] = useState<AutoClipItem[]>([]);
  const [myClipsLoading, setMyClipsLoading] = useState(false);
  const [myClipsReturnPhase, setMyClipsReturnPhase] = useState<'home' | 'landing' | 'studio'>('home');
  const [libraryCreators, setLibraryCreators] = useState<FavoriteYouTubeCreator[]>([]);
  const [libraryVideos, setLibraryVideos] = useState<CreatorVideoEntry[]>([]);
  const [libraryNotifications, setLibraryNotifications] = useState<CreatorNotificationItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryRefreshing, setLibraryRefreshing] = useState(false);
  const [libraryAdding, setLibraryAdding] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryReturnPhase, setLibraryReturnPhase] = useState<'home' | 'landing' | 'studio' | 'my-clips'>('home');
  const [desktopLayoutMode, setDesktopLayoutMode] = useState<DesktopEditorLayoutMode>(() =>
    readStoredDesktopLayout()
  );
  const [desktopTimelineExpanded, setDesktopTimelineExpanded] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DESKTOP_LAYOUT_STORAGE_KEY, desktopLayoutMode);
    } catch {
      // Ignore storage error
    }
  }, [desktopLayoutMode]);

  const [samples, setSamples] = useState<SampleClip[]>([]);
  const [source, setSource] = useState<VideoSource | null>(null);
  const [readySource, setReadySource] = useState<VideoSource | null>(null);
  const [ytCaptureTarget, setYtCaptureTarget] = useState<YouTubeCaptureTarget | null>(null);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{
    pct: number;
    label: string;
    queue?: QueueStatusInfo | null;
    uploadedToServer?: boolean;
  } | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  // Track active upload / extra-media upload / export jobs.
  // Explicit Cancel buttons kill server work via /api/jobs/cancel.
  // For signed-in users leaving/closing the page:
  // - Upload: once file bytes finish uploading to the server, server optimization continues in background!
  // - Export: server export continues in background (and mid-canvas browser renders hand off to /api/export-server?handoff=1)
  // Returning to the site (reload, login, tab switch, or BFCache) automatically opens the ready/progress screen!
  type ActiveServerJobRef = {
    controller: AbortController;
    uploadId?: string;
    jobId?: string;
    uploadedToServer?: boolean;
    handoffSent?: boolean;
    handoffId?: string;
  };
  const activeUploadRef = useRef<ActiveServerJobRef | null>(null);
  const activeMediaUploadRef = useRef<ActiveServerJobRef | null>(null);
  const activeExportRef = useRef<ActiveServerJobRef | null>(null);
  const activeSyncRef = useRef<ActiveServerJobRef | null>(null);
  const activeExportRecipeRef = useRef<CompactExportHandoffRecipe | null>(null);
  const resumedUploadJobIdRef = useRef<string | null>(null);
  const resumedExportJobIdRef = useRef<string | null>(null);
  const pendingCheckInFlightRef = useRef<boolean>(false);
  const resumePollTimerRef = useRef<number | null>(null);
  const exportHiddenHandoffTimerRef = useRef<number | null>(null);
  const appUnmountedRef = useRef<boolean>(false);
  const [resumedExportTitle, setResumedExportTitle] = useState<string | null>(null);

  const clearResumePollTimer = useCallback(() => {
    if (resumePollTimerRef.current !== null) {
      window.clearTimeout(resumePollTimerRef.current);
      resumePollTimerRef.current = null;
    }
  }, []);

  const acknowledgeBackgroundJob = useCallback((jobId: string | null | undefined) => {
    if (!jobId) return;
    const tok = authTokenRef.current;
    void fetch(`/api/jobs/${encodeURIComponent(jobId)}/ack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
      keepalive: true,
    }).catch(() => {});
  }, []);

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

  const dispatchExportServerHandoff = useCallback(
    (current: ActiveServerJobRef, useBeacon: boolean) => {
      if (current.jobId || current.handoffSent) return;
      const recipe = activeExportRecipeRef.current;
      const signedInToken = authTokenRef.current;
      const isSignedIn = Boolean(authUserRef.current || signedInToken);
      if (!recipe || !isSignedIn) return;

      current.handoffSent = true;
      const handoffPayload = JSON.stringify({
        ...recipe,
        ...(signedInToken ? { authToken: signedInToken } : {}),
        async: true,
        handoff: true,
      });

      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          const sent = navigator.sendBeacon(
            '/api/export-server?async=1&handoff=1',
            new Blob([handoffPayload], { type: 'text/plain;charset=UTF-8' })
          );
          if (sent) return;
        } catch {
          // Fall through to keepalive fetch
        }
      }

      void fetch('/api/export-server?async=1&handoff=1', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(signedInToken ? { Authorization: `Bearer ${signedInToken}` } : {}),
        },
        body: handoffPayload,
        keepalive: true,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json().catch(() => ({}))) as { jobId?: string };
          if (data.jobId) {
            current.jobId = data.jobId;
          }
        })
        .catch(() => {});
    },
    []
  );

  const handlePageLeaveContinuity = useCallback(
    (useBeacon: boolean) => {
      if (exportHiddenHandoffTimerRef.current !== null) {
        window.clearTimeout(exportHiddenHandoffTimerRef.current);
        exportHiddenHandoffTimerRef.current = null;
      }

      const isSignedIn = Boolean(authUserRef.current || authTokenRef.current);

      // 1. Primary Upload: only cancel while file bytes are still transferring to the server.
      // Once uploaded to server (or server job started), NEVER cancel — let it finish in background!
      if (activeUploadRef.current) {
        const current = activeUploadRef.current;
        const preserveOnServer = shouldPreserveUploadOnPageLeave({
          isSignedIn,
          uploadedToServer: Boolean(current.uploadedToServer),
          jobId: current.jobId,
        });
        activeUploadRef.current = null;
        if (!preserveOnServer) {
          try {
            current.controller.abort();
          } catch {
            // Ignore
          }
          notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, useBeacon);
        }
      }

      // 2. Primary Export: if signed-in user leaves mid-export, let server job finish OR hand off canvas export to server!
      if (activeExportRef.current) {
        const current = activeExportRef.current;
        activeExportRef.current = null;
        try {
          current.controller.abort();
        } catch {
          // Ignore
        }
        if (isSignedIn) {
          if (!current.jobId && activeExportRecipeRef.current) {
            dispatchExportServerHandoff(current, useBeacon);
          }
          activeExportRecipeRef.current = null;
        } else {
          notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, useBeacon);
        }
      }

      // 3. Auxiliary media / audio sync tasks clean up on page leave
      for (const ref of [activeMediaUploadRef, activeSyncRef]) {
        const current = ref.current;
        if (!current) continue;
        ref.current = null;
        try {
          current.controller.abort();
        } catch {
          // Ignore
        }
        notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, useBeacon);
      }
    },
    [notifyServerCancel, dispatchExportServerHandoff]
  );

  useEffect(() => {
    appUnmountedRef.current = false;
    const handlePageLeave = () => {
      handlePageLeaveContinuity(true);
    };
    // On mobile Safari / Android Chrome (and backgrounded desktop tabs), MediaRecorder pauses when hidden.
    // Proactively hand off an in-progress canvas export to /api/export-server so it finishes reliably on the server!
    const handleVisibilityHandoff = () => {
      if (document.visibilityState === 'visible') {
        if (exportHiddenHandoffTimerRef.current !== null) {
          window.clearTimeout(exportHiddenHandoffTimerRef.current);
          exportHiddenHandoffTimerRef.current = null;
        }
        return;
      }
      const currentExport = activeExportRef.current;
      const isSignedIn = Boolean(authUserRef.current || authTokenRef.current);
      if (!currentExport || !isSignedIn || currentExport.jobId || currentExport.handoffSent) return;
      if (!activeExportRecipeRef.current) return;

      const isMobileLike =
        typeof window !== 'undefined' &&
        (window.innerWidth < 1024 ||
          (typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches));
      const delayMs = isMobileLike ? 400 : 2500;
      if (exportHiddenHandoffTimerRef.current !== null) {
        window.clearTimeout(exportHiddenHandoffTimerRef.current);
      }
      exportHiddenHandoffTimerRef.current = window.setTimeout(() => {
        exportHiddenHandoffTimerRef.current = null;
        if (document.visibilityState !== 'hidden') return;
        const latestExport = activeExportRef.current;
        if (!latestExport || latestExport.jobId || latestExport.handoffSent) return;
        dispatchExportServerHandoff(latestExport, true);
        // Stop frozen browser canvas recording cleanly; returning to tab will auto-resume the server job!
        activeExportRef.current = null;
        activeExportRecipeRef.current = null;
        try {
          latestExport.controller.abort();
        } catch {
          // Ignore
        }
      }, delayMs);
    };

    window.addEventListener('pagehide', handlePageLeave);
    window.addEventListener('beforeunload', handlePageLeave);
    document.addEventListener('visibilitychange', handleVisibilityHandoff);
    return () => {
      appUnmountedRef.current = true;
      window.removeEventListener('pagehide', handlePageLeave);
      window.removeEventListener('beforeunload', handlePageLeave);
      document.removeEventListener('visibilitychange', handleVisibilityHandoff);
      if (exportHiddenHandoffTimerRef.current !== null) {
        window.clearTimeout(exportHiddenHandoffTimerRef.current);
        exportHiddenHandoffTimerRef.current = null;
      }
      clearResumePollTimer();
      handlePageLeaveContinuity(true);
    };
  }, [handlePageLeaveContinuity, dispatchExportServerHandoff, clearResumePollTimer]);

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
  const [ytAudioImporting, setYtAudioImporting] = useState(false);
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
  const blurRegionsRef = useRef<VideoBlurRegion[]>([]);
  useEffect(() => {
    blurRegionsRef.current = blurRegions;
  }, [blurRegions]);
  const [selectedBlurId, setSelectedBlurId] = useState<string | null>(null);
  const [activeBlurMode, setActiveBlurMode] = useState<VideoBlurMode>('detect');
  const [blurInteractiveEnabled, setBlurInteractiveEnabled] = useState<boolean>(false);
  const [blurDefaultDurationSec, setBlurDefaultDurationSec] = useState<number>(3.0);
  const [trackingBlurId, setTrackingBlurId] = useState<string | null>(null);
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
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [videoEdit, setVideoEdit] = useState<VideoEditSettings>(DEFAULT_VIDEO_EDIT);
  const [editScope, setEditScope] = useState<ClipEditScope>('clip');
  const [captionScope, setCaptionScope] = useState<ClipEditScope>('clip');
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
    backgroundResumed?: boolean;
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

  // Active video clip at current playhead (for per-split-clip caption placement & video editing)
  const timelineIsSplit = useMemo(() => isTimelineSplit(timelineClips), [timelineClips]);
  const activeClipAtPlayhead = useMemo(() => {
    const mapped = mapTimelineTimeToClip(timelineClips, currentTime);
    if (mapped && !isOutroClip(mapped.clip)) return mapped.clip;
    if (selectedClip && !isOutroClip(selectedClip)) return selectedClip;
    return timelineClips.find((c) => !isOutroClip(c)) ?? timelineClips[0];
  }, [timelineClips, currentTime, selectedClip]);

  const activeClipNumber = useMemo(() => {
    const videoClips = timelineClips.filter((c) => !isOutroClip(c));
    const idx = activeClipAtPlayhead
      ? videoClips.findIndex((c) => c.id === activeClipAtPlayhead.id)
      : 0;
    return idx >= 0 ? idx + 1 : 1;
  }, [timelineClips, activeClipAtPlayhead]);

  const effectiveSelectedVideoEdit = useMemo(
    () => resolveEffectiveClipEdit(videoEdit, activeClipAtPlayhead),
    [videoEdit, activeClipAtPlayhead]
  );

  const effectiveSelectedCaptionPosition = useMemo(
    () => resolveEffectiveCaptionPosition(position, activeClipAtPlayhead),
    [position, activeClipAtPlayhead]
  );

  const handleChangeVideoEditScoped = useCallback(
    (nextEdit: VideoEditSettings) => {
      const applied = applyEditChangeWithScope({
        globalEdit: videoEdit,
        clips: timelineClips,
        targetClipId: activeClipAtPlayhead?.id,
        scope: editScope,
        nextEdit,
      });
      setVideoEdit(applied.globalEdit);
      if (applied.clips !== timelineClips) {
        setTimelineClips(applied.clips);
      }
    },
    [videoEdit, timelineClips, activeClipAtPlayhead?.id, editScope]
  );

  const handleResetVideoEditScoped = useCallback(() => {
    handleChangeVideoEditScoped(DEFAULT_VIDEO_EDIT);
  }, [handleChangeVideoEditScoped]);

  const handleApplyEditToAllClips = useCallback(() => {
    setVideoEdit(effectiveSelectedVideoEdit);
    setTimelineClips((prev) => prev.map((c) => (c.edit ? { ...c, edit: null } : c)));
    setEditScope('all');
  }, [effectiveSelectedVideoEdit]);

  const handleChangeCaptionPositionScoped = useCallback(
    (nextPosition: CaptionPosition) => {
      const applied = applyCaptionPositionWithScope({
        globalPosition: position,
        clips: timelineClips,
        targetClipId: activeClipAtPlayhead?.id,
        scope: captionScope,
        nextPosition,
      });
      setPosition(applied.globalPosition);
      if (applied.clips !== timelineClips) {
        setTimelineClips(applied.clips);
      }
    },
    [position, timelineClips, activeClipAtPlayhead?.id, captionScope]
  );

  const handleApplyCaptionPositionToAllClips = useCallback(() => {
    setPosition(effectiveSelectedCaptionPosition);
    setTimelineClips((prev) =>
      prev.map((c) => (c.captionPosition ? { ...c, captionPosition: null } : c))
    );
    setCaptionScope('all');
  }, [effectiveSelectedCaptionPosition]);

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

  // Auto-resume any background upload or export when the user returns, signs in, or switches back to the tab
  const checkAndResumePendingJobs = useCallback(
    async (tokenOverride?: string | null) => {
      const tok = tokenOverride ?? authTokenRef.current;
      if (!authUserRef.current && !tok) return;
      // Don't interrupt an actively running upload or export in this tab
      if (activeUploadRef.current || activeExportRef.current) return;
      if (pendingCheckInFlightRef.current) return;
      pendingCheckInFlightRef.current = true;

      try {
        const res = await fetch('/api/jobs/pending', {
          cache: 'no-store',
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (!res.ok || appUnmountedRef.current) return;
        const data = (await res.json().catch(() => ({}))) as {
          jobs?: BackgroundJobClientView[];
        };
        const jobs = Array.isArray(data.jobs) ? data.jobs : [];
        const primary = selectPrimaryPendingJob(jobs);
        if (!primary || appUnmountedRef.current) return;

        if (primary.kind === 'export') {
          const alreadyShowingReady =
            resumedExportJobIdRef.current === primary.id &&
            primary.status === 'ready' &&
            exportModalOpen &&
            !exporting &&
            Boolean(downloadResult?.backgroundResumed);
          if (alreadyShowingReady) return;

          const alreadyPollingSameExport =
            resumedExportJobIdRef.current === primary.id &&
            (primary.status === 'queued' || primary.status === 'processing') &&
            exportModalOpen &&
            exporting &&
            resumePollTimerRef.current !== null;
          if (alreadyPollingSameExport) return;

          resumedExportJobIdRef.current = primary.id;
          setResumedExportTitle(primary.title || 'Exported Video');
          setExportError(null);
          setExportModalOpen(true);

          if (primary.status === 'ready' && primary.exportResult) {
            clearResumePollTimer();
            setExporting(false);
            setExportProgress({
              phase: 'done',
              progressPct: 100,
              message: 'Your video finished rendering in the background!',
              queue: null,
            });
            setDownloadResult({
              url: primary.exportResult.downloadUrl,
              filename: primary.exportResult.filename,
              audioStatus: primary.exportResult.audioStatus,
              backgroundResumed: true,
            });
            return;
          }

          if (primary.status === 'queued' || primary.status === 'processing') {
            let currentPct = Math.min(96, Math.max(12, Math.round(primary.progressPct || 18)));
            setExporting(true);
            setDownloadResult(null);
            setExportProgress({
              phase: 'encoding',
              progressPct: currentPct,
              message: primary.message || 'Resuming background export...',
              queue: primary.queueWaiting
                ? {
                    waiting: true,
                    position: Math.max(1, primary.queuePosition ?? 1),
                    total: Math.max(1, primary.queueTotal ?? 1),
                  }
                : null,
            });

            clearResumePollTimer();
            const pollResumedExport = async () => {
              if (appUnmountedRef.current || resumedExportJobIdRef.current !== primary.id) return;
              try {
                const liveTok = authTokenRef.current;
                const stRes = await fetch(
                  `/api/export/status/${encodeURIComponent(primary.id)}`,
                  {
                    cache: 'no-store',
                    headers: liveTok ? { Authorization: `Bearer ${liveTok}` } : {},
                  }
                );
                if (appUnmountedRef.current || resumedExportJobIdRef.current !== primary.id) return;
                const st = (await stRes.json().catch(() => ({}))) as {
                  status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
                  progressPct?: number;
                  message?: string;
                  downloadUrl?: string;
                  filename?: string;
                  audioStatus?: 'included' | 'missing';
                  queueWaiting?: boolean;
                  queuePosition?: number;
                  queueTotal?: number;
                  error?: string;
                };
                if (st.status === 'ready') {
                  clearResumePollTimer();
                  setExporting(false);
                  setExportProgress({
                    phase: 'done',
                    progressPct: 100,
                    message: 'Your video finished rendering in the background!',
                    queue: null,
                  });
                  setDownloadResult({
                    url: st.downloadUrl || `/api/export/download/${encodeURIComponent(primary.id)}`,
                    filename:
                      st.filename || primary.exportResult?.filename || 'clipstudio-export.mp4',
                    audioStatus: st.audioStatus === 'missing' ? 'missing' : 'included',
                    backgroundResumed: true,
                  });
                  return;
                }
                if (st.status === 'error' || st.status === 'canceled') {
                  clearResumePollTimer();
                  setExporting(false);
                  if (st.status === 'error') {
                    setExportError(st.error || 'Background export failed.');
                  }
                  acknowledgeBackgroundJob(primary.id);
                  resumedExportJobIdRef.current = null;
                  return;
                }
                currentPct = advanceResumedProgressPct({
                  currentPct,
                  serverPct: st.progressPct,
                  isQueued: Boolean(st.queueWaiting),
                  minPct: 12,
                  maxPct: 97,
                });
                setExportProgress({
                  phase: 'encoding',
                  progressPct: currentPct,
                  message: st.message || 'Finishing background export...',
                  queue: st.queueWaiting
                    ? {
                        waiting: true,
                        position: Math.max(1, st.queuePosition ?? 1),
                        total: Math.max(1, st.queueTotal ?? 1),
                      }
                    : null,
                });
              } catch {
                // Retry on transient network hiccup
              }
              resumePollTimerRef.current = window.setTimeout(() => void pollResumedExport(), 1200);
            };
            resumePollTimerRef.current = window.setTimeout(() => void pollResumedExport(), 700);
          }
          return;
        }

        // Background Upload / YouTube Clip Resume
        if (primary.kind === 'upload') {
          const alreadyShowingReady =
            resumedUploadJobIdRef.current === primary.id &&
            primary.status === 'ready' &&
            studioPhase === 'ready' &&
            Boolean(readySource);
          if (alreadyShowingReady) return;

          const alreadyPollingSameUpload =
            resumedUploadJobIdRef.current === primary.id &&
            (primary.status === 'queued' || primary.status === 'processing') &&
            studioPhase === 'uploading' &&
            resumePollTimerRef.current !== null;
          if (alreadyPollingSameUpload) return;

          resumedUploadJobIdRef.current = primary.id;
          setSourceError(null);
          setUploadingFileName(primary.title || 'Uploaded Video');

          if (primary.status === 'ready' && primary.uploadSource) {
            clearResumePollTimer();
            setReadySource(primary.uploadSource);
            setUploadStatus({ pct: 100, label: 'Ready', uploadedToServer: true });
            setStudioPhase('ready');
            return;
          }

          if (primary.status === 'queued' || primary.status === 'processing') {
            let currentPct = Math.min(96, Math.max(15, Math.round(primary.progressPct || 25)));
            setReadySource(null);
            setUploadStatus({
              pct: currentPct,
              label: primary.message || 'Finishing background processing on server...',
              uploadedToServer: true,
              queue: primary.queueWaiting
                ? {
                    waiting: true,
                    position: Math.max(1, primary.queuePosition ?? 1),
                    total: Math.max(1, primary.queueTotal ?? 1),
                  }
                : null,
            });
            setStudioPhase('uploading');

            const statusUrl = resolveUploadJobStatusUrl(primary.id);
            clearResumePollTimer();
            const pollResumedUpload = async () => {
              if (appUnmountedRef.current || resumedUploadJobIdRef.current !== primary.id) return;
              try {
                const liveTok = authTokenRef.current;
                const stRes = await fetch(statusUrl, {
                  cache: 'no-store',
                  headers: liveTok ? { Authorization: `Bearer ${liveTok}` } : {},
                });
                if (appUnmountedRef.current || resumedUploadJobIdRef.current !== primary.id) return;
                const st = (await stRes.json().catch(() => ({}))) as {
                  status?: string;
                  progressPct?: number;
                  message?: string;
                  source?: VideoSource;
                  queueWaiting?: boolean;
                  queuePosition?: number;
                  queueTotal?: number;
                  error?: string;
                };
                if (st.status === 'ready' && st.source) {
                  clearResumePollTimer();
                  setReadySource(st.source);
                  setUploadStatus({ pct: 100, label: 'Ready', uploadedToServer: true });
                  setStudioPhase('ready');
                  return;
                }
                if (
                  st.status === 'error' ||
                  st.status === 'failed' ||
                  st.status === 'canceled' ||
                  st.status === 'cancelled'
                ) {
                  clearResumePollTimer();
                  if (st.status === 'error' || st.status === 'failed') {
                    setSourceError(st.error || 'Background upload failed.');
                  }
                  setUploadStatus(null);
                  setStudioPhase('landing');
                  acknowledgeBackgroundJob(primary.id);
                  resumedUploadJobIdRef.current = null;
                  return;
                }
                currentPct = advanceResumedProgressPct({
                  currentPct,
                  serverPct: st.progressPct,
                  isQueued: Boolean(st.queueWaiting),
                  minPct: 15,
                  maxPct: 97,
                });
                setUploadStatus({
                  pct: currentPct,
                  label: st.message || 'Finishing background processing on server...',
                  uploadedToServer: true,
                  queue: st.queueWaiting
                    ? {
                        waiting: true,
                        position: Math.max(1, st.queuePosition ?? 1),
                        total: Math.max(1, st.queueTotal ?? 1),
                      }
                    : null,
                });
              } catch {
                // Retry on transient error
              }
              resumePollTimerRef.current = window.setTimeout(() => void pollResumedUpload(), 1200);
            };
            resumePollTimerRef.current = window.setTimeout(() => void pollResumedUpload(), 700);
          }
        }
      } catch {
        // Ignore transient network errors during pending-job probe
      } finally {
        pendingCheckInFlightRef.current = false;
      }
    },
    [
      acknowledgeBackgroundJob,
      clearResumePollTimer,
      downloadResult?.backgroundResumed,
      exportModalOpen,
      exporting,
      readySource,
      studioPhase,
    ]
  );

  // Trigger pending-job auto-resume on initial session hydration / sign-in
  useEffect(() => {
    if (!authUser?.id) return;
    void checkAndResumePendingJobs(authToken);
  }, [authUser?.id, authToken, checkAndResumePendingJobs]);

  // Also re-check whenever user returns to the tab (mobile Safari/Chrome switch, BFCache pageshow, window focus)
  useEffect(() => {
    if (!authUser?.id) return;
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        void checkAndResumePendingJobs();
      }
    };
    const onPageShow = () => {
      void checkAndResumePendingJobs();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onReturn);
    };
  }, [authUser?.id, checkAndResumePendingJobs]);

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
    clearResumePollTimer();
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
    if (resumedUploadJobIdRef.current) {
      const resumedId = resumedUploadJobIdRef.current;
      resumedUploadJobIdRef.current = null;
      if (resumedId.startsWith('ytclip-')) {
        const rawYtId = resumedId.slice('ytclip-'.length);
        void fetch(`/api/youtube/vps-clip/${encodeURIComponent(rawYtId)}/cancel`, {
          method: 'POST',
        }).catch(() => {});
      } else {
        notifyServerCancel({ jobId: resumedId }, false);
      }
      acknowledgeBackgroundJob(resumedId);
    }
    setUploadStatus(null);
    setUploadingFileName(null);
    setReadySource(null);
    setSourceError(null);
    setStudioPhase('landing');
  }, [notifyServerCancel, acknowledgeBackgroundJob, clearResumePollTimer]);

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
      setUploadStatus({
        pct: 6,
        label: 'Uploading video to server (0%)...',
        uploadedToServer: false,
      });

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
          setUploadStatus({
            pct,
            label: `Uploading video to server (${displayUploadPct}%)...`,
            uploadedToServer: false,
          });
        },
      });
      if (signal.aborted) throw createAbortError('Upload canceled.');

      // Video file is now 100% uploaded to the server — from this point onward, leaving the site
      // will NOT interrupt server processing!
      jobState.uploadedToServer = true;

      const defaultOptimizeLabel =
        youtubeAudio && !youtubeAudio.hasCapturedAudio
          ? 'Syncing clean YouTube audio & optimizing MP4...'
          : 'Optimizing video format on server...';

      setUploadStatus({
        pct: 86,
        label: defaultOptimizeLabel,
        uploadedToServer: true,
      });

      const liveAuthTok = authTokenRef.current;
      const completeRes = await fetch('/api/upload/complete?async=1', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(liveAuthTok ? { Authorization: `Bearer ${liveAuthTok}` } : {}),
        },
        keepalive: true,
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
          uploadedToServer: true,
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
            uploadedToServer: true,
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
      if (jobState.jobId) {
        resumedUploadJobIdRef.current = jobState.jobId;
      }
      setUploadStatus({ pct: 100, label: 'Ready', uploadedToServer: true });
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
      const preserveOnServer = shouldPreserveUploadOnPageLeave({
        isSignedIn: Boolean(authUserRef.current || authTokenRef.current),
        uploadedToServer: Boolean(jobState.uploadedToServer),
        jobId: jobState.jobId,
      });
      if (!preserveOnServer && (jobState.uploadId || jobState.jobId)) {
        notifyServerCancel({ uploadId: jobState.uploadId, jobId: jobState.jobId }, false);
      }
      setSourceError(err instanceof Error ? err.message : 'Failed to upload video.');
      setStudioPhase('landing');
      setUploadStatus(null);
    }
  };

  const handleEnterStudio = () => {
    if (!readySource) return;
    if (resumedUploadJobIdRef.current) {
      acknowledgeBackgroundJob(resumedUploadJobIdRef.current);
      resumedUploadJobIdRef.current = null;
    }
    activateSource(readySource);
    setReadySource(null);
    setUploadStatus(null);
    setStudioPhase('studio');
  };

  const handleResetUpload = () => {
    if (resumedUploadJobIdRef.current) {
      acknowledgeBackgroundJob(resumedUploadJobIdRef.current);
      resumedUploadJobIdRef.current = null;
    }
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
    clearResumePollTimer();
    resumedUploadJobIdRef.current = null;
    resumedExportJobIdRef.current = null;
    if (authToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    authUserRef.current = null;
    authTokenRef.current = null;
    setAuthUser(null);
    setAuthToken(null);
  }, [authToken, clearResumePollTimer]);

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

  // ── My Clips (Zero-Cost VPS YouTube Auto-Clipper) API Helpers ──
  const buildAutoClipHeaders = useCallback(
    (overrideToken?: string | null): Record<string, string> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-clipstudio-guest': getOrCreateGuestOwnerId(),
      };
      const tok = overrideToken ?? authToken;
      if (tok) headers.Authorization = `Bearer ${tok}`;
      return headers;
    },
    [authToken]
  );

  const refreshMyClips = useCallback(
    async (overrideToken?: string | null) => {
      setMyClipsLoading(true);
      try {
        const res = await fetch('/api/autoclips', {
          headers: buildAutoClipHeaders(overrideToken),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          jobs?: AutoClipBatchJob[];
          clips?: AutoClipItem[];
        };
        if (Array.isArray(data.jobs)) setMyClipsJobs(data.jobs);
        if (Array.isArray(data.clips)) setMyClipsItems(data.clips);
      } catch {
        // Ignore transient network errors
      } finally {
        setMyClipsLoading(false);
      }
    },
    [buildAutoClipHeaders]
  );

  const handleOpenMyClips = useCallback(
    (returnTo?: 'home' | 'landing' | 'studio') => {
      const fallbackReturn: 'home' | 'landing' | 'studio' =
        returnTo ??
        (studioPhase === 'studio'
          ? 'studio'
          : studioPhase === 'landing'
            ? 'landing'
            : 'home');
      setMyClipsReturnPhase(fallbackReturn);
      setStudioPhase('my-clips');
      void refreshMyClips();
    },
    [studioPhase, refreshMyClips]
  );

  // ── Favorite YouTube Creators Library (Alerts + Auto-Clipper Automation) ──
  const refreshCreatorLibrary = useCallback(
    async (overrideToken?: string | null) => {
      setLibraryLoading(true);
      setLibraryError(null);
      try {
        const res = await fetch('/api/library/creators', {
          headers: buildAutoClipHeaders(overrideToken),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          creators?: FavoriteYouTubeCreator[];
          videos?: CreatorVideoEntry[];
          notifications?: CreatorNotificationItem[];
        };
        if (Array.isArray(data.creators)) setLibraryCreators(data.creators);
        if (Array.isArray(data.videos)) setLibraryVideos(data.videos);
        if (Array.isArray(data.notifications)) setLibraryNotifications(data.notifications);
      } catch {
        // Ignore transient network errors
      } finally {
        setLibraryLoading(false);
      }
    },
    [buildAutoClipHeaders]
  );

  const handleOpenLibrary = useCallback(
    (returnTo?: 'home' | 'landing' | 'studio' | 'my-clips') => {
      const fallbackReturn: 'home' | 'landing' | 'studio' | 'my-clips' =
        returnTo ??
        (studioPhase === 'studio'
          ? 'studio'
          : studioPhase === 'my-clips'
            ? 'my-clips'
            : studioPhase === 'landing'
              ? 'landing'
              : 'home');
      setLibraryReturnPhase(fallbackReturn);
      setStudioPhase('library');
      void refreshCreatorLibrary();
    },
    [studioPhase, refreshCreatorLibrary]
  );

  const handleCheckNewCreatorVideos = useCallback(async () => {
    setLibraryRefreshing(true);
    setLibraryError(null);
    try {
      const res = await fetch('/api/library/refresh', {
        method: 'POST',
        headers: buildAutoClipHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        creators?: FavoriteYouTubeCreator[];
        videos?: CreatorVideoEntry[];
        notifications?: CreatorNotificationItem[];
        autoTriggeredJobs?: number;
        error?: string;
      };
      if (!res.ok) {
        setLibraryError(data.error || 'Could not check creator uploads.');
        return;
      }
      if (Array.isArray(data.creators)) setLibraryCreators(data.creators);
      if (Array.isArray(data.videos)) setLibraryVideos(data.videos);
      if (Array.isArray(data.notifications)) setLibraryNotifications(data.notifications);
      if ((data.autoTriggeredJobs ?? 0) > 0) {
        void refreshMyClips();
      }
    } catch {
      setLibraryError('Network error while checking for new videos.');
    } finally {
      setLibraryRefreshing(false);
    }
  }, [buildAutoClipHeaders, refreshMyClips]);

  const handleAddCreatorToLibrary = useCallback(
    async (input: string): Promise<{ ok: boolean; error?: string }> => {
      setLibraryAdding(true);
      setLibraryError(null);
      try {
        const res = await fetch('/api/library/creators', {
          method: 'POST',
          headers: buildAutoClipHeaders(),
          body: JSON.stringify({ input }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          creators?: FavoriteYouTubeCreator[];
          videos?: CreatorVideoEntry[];
          notifications?: CreatorNotificationItem[];
          error?: string;
        };
        if (!res.ok) {
          const msg = data.error || 'Could not add creator.';
          setLibraryError(msg);
          return { ok: false, error: msg };
        }
        if (Array.isArray(data.creators)) setLibraryCreators(data.creators);
        if (Array.isArray(data.videos)) setLibraryVideos(data.videos);
        if (Array.isArray(data.notifications)) setLibraryNotifications(data.notifications);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error adding creator.';
        setLibraryError(msg);
        return { ok: false, error: msg };
      } finally {
        setLibraryAdding(false);
      }
    },
    [buildAutoClipHeaders]
  );

  const handleUpdateCreatorSettings = useCallback(
    async (
      channelId: string,
      patch: Partial<Pick<FavoriteYouTubeCreator, 'autoClipEnabled' | 'autoClipCount' | 'autoClipDurationSec' | 'autoClipAspect' | 'autoClipFitMode'>>
    ) => {
      // Optimistic update
      setLibraryCreators((prev) =>
        prev.map((c) => (c.channelId === channelId ? { ...c, ...patch } : c))
      );
      try {
        const res = await fetch(`/api/library/creators/${encodeURIComponent(channelId)}`, {
          method: 'PATCH',
          headers: buildAutoClipHeaders(),
          body: JSON.stringify(patch),
        });
        const data = (await res.json().catch(() => ({}))) as {
          creators?: FavoriteYouTubeCreator[];
        };
        if (res.ok && Array.isArray(data.creators)) {
          setLibraryCreators(data.creators);
        }
      } catch {
        // Keep optimistic state; next refresh reconciles
      }
    },
    [buildAutoClipHeaders]
  );

  const handleRemoveCreator = useCallback(
    async (channelId: string) => {
      setLibraryCreators((prev) => prev.filter((c) => c.channelId !== channelId));
      setLibraryVideos((prev) => prev.filter((v) => v.channelId !== channelId));
      setLibraryNotifications((prev) => prev.filter((n) => n.channelId !== channelId));
      try {
        const res = await fetch(`/api/library/creators/${encodeURIComponent(channelId)}`, {
          method: 'DELETE',
          headers: buildAutoClipHeaders(),
        });
        const data = (await res.json().catch(() => ({}))) as {
          creators?: FavoriteYouTubeCreator[];
          videos?: CreatorVideoEntry[];
          notifications?: CreatorNotificationItem[];
        };
        if (res.ok) {
          if (Array.isArray(data.creators)) setLibraryCreators(data.creators);
          if (Array.isArray(data.videos)) setLibraryVideos(data.videos);
          if (Array.isArray(data.notifications)) setLibraryNotifications(data.notifications);
        }
      } catch {
        // Ignore
      }
    },
    [buildAutoClipHeaders]
  );

  const handleMarkLibraryNotificationsRead = useCallback(async () => {
    setLibraryNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await fetch('/api/library/notifications/read', {
        method: 'POST',
        headers: buildAutoClipHeaders(),
      });
    } catch {
      // Ignore
    }
  }, [buildAutoClipHeaders]);

  const libraryUnreadCount = useMemo(
    () => libraryNotifications.filter((n) => !n.read).length,
    [libraryNotifications]
  );

  const handleStartAutoClipBatch = useCallback(
    async (
      request: AutoClipCreateRequest,
      overrideToken?: string | null
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/autoclips/jobs', {
          method: 'POST',
          headers: buildAutoClipHeaders(overrideToken),
          body: JSON.stringify(request),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not start Auto-Clipper batch.' };
        }
        await refreshMyClips(overrideToken);
        setMyClipsReturnPhase(studioPhase === 'studio' ? 'studio' : 'landing');
        setStudioPhase('my-clips');
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error starting Auto-Clipper batch.',
        };
      }
    },
    [buildAutoClipHeaders, refreshMyClips, studioPhase]
  );

  const handleCancelAutoClipJob = useCallback(
    async (jobId: string) => {
      try {
        await fetch(`/api/autoclips/jobs/${encodeURIComponent(jobId)}/cancel`, {
          method: 'POST',
          headers: buildAutoClipHeaders(),
        });
        await refreshMyClips();
      } catch {
        // Ignore
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleRetryAutoClipJob = useCallback(
    async (jobId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/autoclips/jobs/${encodeURIComponent(jobId)}/retry`, {
          method: 'POST',
          headers: buildAutoClipHeaders(),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        await refreshMyClips();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not retry failed clips.' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Retry failed.' };
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleDeleteAutoClipJob = useCallback(
    async (jobId: string) => {
      try {
        await fetch(`/api/autoclips/jobs/${encodeURIComponent(jobId)}`, {
          method: 'DELETE',
          headers: buildAutoClipHeaders(),
        });
        await refreshMyClips();
      } catch {
        // Ignore
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleDeleteAutoClip = useCallback(
    async (clipId: string) => {
      try {
        await fetch(`/api/autoclips/clips/${encodeURIComponent(clipId)}`, {
          method: 'DELETE',
          headers: buildAutoClipHeaders(),
        });
        await refreshMyClips();
      } catch {
        // Ignore
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleSyncAutoClipAudio = useCallback(
    async (clipId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/autoclips/clips/${encodeURIComponent(clipId)}/sync-audio`, {
          method: 'POST',
          headers: buildAutoClipHeaders(),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        await refreshMyClips();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not sync YouTube audio.' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Sync failed.' };
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleSyncAllJobAudio = useCallback(
    async (jobId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/autoclips/jobs/${encodeURIComponent(jobId)}/sync-all-audio`, {
          method: 'POST',
          headers: buildAutoClipHeaders(),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        await refreshMyClips();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Batch audio sync failed.' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Batch sync failed.' };
      }
    },
    [buildAutoClipHeaders, refreshMyClips]
  );

  const handleOpenAutoClipInStudio = useCallback(
    (clip: AutoClipItem) => {
      if (!clip.streamUrl) return;
      const mappedPlatform =
        clip.aspect === '16:9'
          ? 'youtube-landscape'
          : clip.aspect === '4:5'
            ? 'instagram-post'
            : clip.aspect === '1:1'
              ? 'instagram-square'
              : 'tiktok';
      setExportSettings((prev) => ({
        ...prev,
        platform: mappedPlatform,
        fitMode: clip.fitMode === 'blur' ? 'contain-blur' : 'cover',
      }));
      const nextSource: VideoSource = {
        id: clip.id,
        kind: 'upload',
        title: `${clip.title} (${clip.sourceTitle})`,
        author: clip.sourceTitle || 'YouTube Auto-Clip',
        duration: Math.max(4, clip.durationSec),
        streamUrl: clip.streamUrl,
        thumbnailUrl: clip.thumbnailUrl ?? undefined,
        youtubeId: clip.youtubeId,
        clipStartOffset: clip.startSec,
        hasAudio: clip.hasAudio,
        embedOnly: false,
      };
      activateSource(nextSource);
      setStudioPhase('studio');
    },
    [activateSource]
  );

  // Initial load + live polling every 2.5s while any Auto-Clipper batch is active
  useEffect(() => {
    void refreshMyClips();
    void refreshCreatorLibrary();
  }, [authToken, refreshMyClips, refreshCreatorLibrary]);

  // Periodically check Creator Library badge count every 2 minutes
  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshCreatorLibrary();
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [refreshCreatorLibrary]);

  const hasActiveAutoClipJob = useMemo(
    () =>
      myClipsJobs.some(
        (j) => j.status === 'queued' || j.status === 'analyzing' || j.status === 'processing'
      ),
    [myClipsJobs]
  );

  useEffect(() => {
    if (!hasActiveAutoClipJob) return;
    if (studioPhase !== 'my-clips' && !(studioPhase === 'studio' && activeDockTab === 'media')) {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshMyClips();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveAutoClipJob, studioPhase, activeDockTab, refreshMyClips]);

  const handleAuthSuccess = useCallback(
    (user: AuthUser, token: string) => {
      authUserRef.current = user;
      authTokenRef.current = token;
      setAuthUser(user);
      setAuthToken(token);
      const pending = pendingAuthAction;
      setPendingAuthAction(null);

      if (!pending) {
        setStudioPhase(authReturnPhase);
        void checkAndResumePendingJobs(token);
        return;
      }

      if (pending.kind === 'upload-file') {
        void handleUploadFile(pending.file);
      } else if (pending.kind === 'youtube-clip') {
        handleClipYouTube(pending.url, pending.startSec, pending.endSec);
      } else if (pending.kind === 'youtube-autoclip') {
        void handleStartAutoClipBatch(pending.request, token);
      } else if (pending.kind === 'my-clips') {
        setStudioPhase('my-clips');
        void refreshMyClips(token);
      } else if (pending.kind === 'library') {
        setStudioPhase('library');
        void refreshCreatorLibrary(token);
      } else if (pending.kind === 'upload-click') {
        setStudioPhase('landing');
        setAutoOpenFilePickerSignal((s) => s + 1);
      }
    },
    [
      pendingAuthAction,
      authReturnPhase,
      checkAndResumePendingJobs,
      handleClipYouTube,
      handleStartAutoClipBatch,
      refreshMyClips,
      refreshCreatorLibrary,
    ]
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

  const handleImportYouTubeAudio = useCallback(
    async (opts: {
      url: string;
      startSec?: number;
      durationSec?: number;
    }): Promise<{ ok: boolean; error?: string }> => {
      setYtAudioImporting(true);
      setAudioUploadError(null);
      try {
        const res = await fetch('/api/audio/from-youtube', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: opts.url,
            startSec: opts.startSec ?? 0,
            durationSec: opts.durationSec ?? 60,
          }),
        });
        const data = await safeJson<{ asset?: CustomAudioAsset; error?: string }>(res);
        if (!res.ok || !data.asset) {
          const msg = data.error || 'Could not extract audio from YouTube link.';
          setAudioUploadError(msg);
          return { ok: false, error: msg };
        }
        setCustomAudioAssets((prev) => [data.asset!, ...prev]);
        handleAddAudioSource(
          {
            sourceId: data.asset.sourceId,
            kind: 'custom',
            title: data.asset.title,
            url: data.asset.url,
            durationSec: data.asset.duration,
            defaultVolume: 70,
          },
          'at-playhead'
        );
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to import YouTube audio.';
        setAudioUploadError(msg);
        return { ok: false, error: msg };
      } finally {
        setYtAudioImporting(false);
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
  // Real multi-frame NCC visual patch object tracker so blur stays locked onto moving vehicles/people/objects
  const handleTrackBlurRegionMotion = useCallback(
    async (regionId: string, overrideRegion?: VideoBlurRegion) => {
      const target =
        overrideRegion ?? blurRegionsRef.current.find((r) => r.id === regionId);
      if (!target || !source?.streamUrl) return;

      const duration = Math.max(0.4, target.end - target.start);
      const spans = getClipTimelineSpans(timelineClips);
      const mapTimelineToSourceSec = (tTimeline: number): number => {
        for (const sp of spans) {
          if (tTimeline >= sp.timelineStart - 0.01 && tTimeline <= sp.timelineEnd + 0.01) {
            if (sp.clip.kind === 'outro') return sp.clip.sourceStart;
            const local = Math.max(0, tTimeline - sp.timelineStart);
            return sp.clip.sourceStart + local * (sp.clip.speed || 1);
          }
        }
        return Math.max(0, tTimeline);
      };

      setTrackingBlurId(regionId);
      const offscreenVideo = document.createElement('video');
      offscreenVideo.muted = true;
      offscreenVideo.playsInline = true;
      offscreenVideo.crossOrigin = 'anonymous';
      offscreenVideo.preload = 'auto';
      offscreenVideo.src = source.streamUrl;

      const seekVideoTo = (sec: number): Promise<boolean> =>
        new Promise((resolve) => {
          const clamped = Math.max(
            0,
            Math.min(
              Number.isFinite(offscreenVideo.duration) && offscreenVideo.duration > 0
                ? offscreenVideo.duration - 0.05
                : sec,
              sec
            )
          );
          if (Math.abs(offscreenVideo.currentTime - clamped) < 0.04 && offscreenVideo.readyState >= 2) {
            resolve(true);
            return;
          }
          let done = false;
          const finish = (ok: boolean) => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            offscreenVideo.removeEventListener('seeked', onSeeked);
            offscreenVideo.removeEventListener('error', onErr);
            resolve(ok);
          };
          const onSeeked = () => finish(true);
          const onErr = () => finish(false);
          const timer = window.setTimeout(() => finish(false), 1800);
          offscreenVideo.addEventListener('seeked', onSeeked, { once: true });
          offscreenVideo.addEventListener('error', onErr, { once: true });
          try {
            offscreenVideo.currentTime = clamped;
          } catch {
            finish(false);
          }
        });

      try {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(new Error('timeout')), 5000);
          offscreenVideo.onloadeddata = () => {
            window.clearTimeout(timer);
            resolve();
          };
          offscreenVideo.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error('load error'));
          };
        });

        const probeW = 128;
        const probeH = 96;
        const canvas = document.createElement('canvas');
        canvas.width = probeW;
        canvas.height = probeH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        // Capture initial object appearance template at region.start
        const okStart = await seekVideoTo(mapTimelineToSourceSec(target.start));
        if (!okStart) return;
        ctx.drawImage(offscreenVideo, 0, 0, probeW, probeH);
        const startImg = ctx.getImageData(0, 0, probeW, probeH);

        let curX = target.x;
        let curY = target.y;
        const curW = target.widthPct;
        const curH = target.heightPct;
        let template = extractObjectTemplateFromRgba(startImg.data, probeW, probeH, {
          x: curX,
          y: curY,
          widthPct: curW,
          heightPct: curH,
        });
        if (!template) return;

        const maxSamples = 28;
        const stepSec = Math.max(0.28, duration / maxSamples);
        const sampleTimes: number[] = [target.start];
        for (let t = target.start + stepSec; t < target.end - 0.1; t += stepSec) {
          sampleTimes.push(Math.round(t * 100) / 100);
        }
        sampleTimes.push(Math.round(target.end * 100) / 100);

        const trackedKeyframes = [
          {
            time: sampleTimes[0],
            x: curX,
            y: curY,
            widthPct: curW,
            heightPct: curH,
          },
        ];

        let vx = 0;
        let vy = 0;

        for (let i = 1; i < sampleTimes.length; i += 1) {
          const tSample = sampleTimes[i];
          const sought = await seekVideoTo(mapTimelineToSourceSec(tSample));
          if (!sought) continue;
          ctx.drawImage(offscreenVideo, 0, 0, probeW, probeH);
          const frameData = ctx.getImageData(0, 0, probeW, probeH).data;

          const matched = trackObjectTemplateNccFromRgba(
            frameData,
            probeW,
            probeH,
            { x: curX, y: curY, widthPct: curW, heightPct: curH },
            template,
            tSample,
            { vx, vy }
          );

          if (matched.score >= 0.32) {
            curX = matched.keyframe.x;
            curY = matched.keyframe.y;
            vx = matched.velocityX;
            vy = matched.velocityY;

            // Gently adapt appearance template when match is strong (handles lighting/angle turns)
            if (matched.score >= 0.62) {
              const refreshed = extractObjectTemplateFromRgba(frameData, probeW, probeH, {
                x: curX,
                y: curY,
                widthPct: curW,
                heightPct: curH,
              });
              if (refreshed) template = refreshed;
            }
          } else {
            // Brief occlusion: damp velocity gently so blur stays near last known trajectory
            vx *= 0.35;
            vy *= 0.35;
          }

          trackedKeyframes.push({
            time: tSample,
            x: curX,
            y: curY,
            widthPct: curW,
            heightPct: curH,
          });
        }

        if (trackedKeyframes.length >= 2) {
          setBlurRegions((prev) =>
            prev.map((r) =>
              r.id === regionId
                ? {
                    ...r,
                    confirmed: true,
                    keyframes: trackedKeyframes,
                  }
                : r
            )
          );
        }
      } catch {
        // Cross-origin or stream seek fallback: keep static/existing keyframes cleanly
      } finally {
        offscreenVideo.pause();
        offscreenVideo.removeAttribute('src');
        offscreenVideo.load();
        setTrackingBlurId((curr) => (curr === regionId ? null : curr));
      }
    },
    [source?.streamUrl, timelineClips]
  );

  const handleConfirmBlurRegion = useCallback(
    (regionId: string) => {
      const existing = blurRegionsRef.current.find((r) => r.id === regionId);
      setBlurRegions((prev) =>
        prev.map((r) => (r.id === regionId ? { ...r, confirmed: true } : r))
      );
      if (existing) {
        void handleTrackBlurRegionMotion(regionId, { ...existing, confirmed: true });
      }
    },
    [handleTrackBlurRegionMotion]
  );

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
          const probeW = 128;
          const probeH = 96;
          probeCanvas.width = probeW;
          probeCanvas.height = probeH;
          const pCtx = probeCanvas.getContext('2d');
          if (pCtx) {
            pCtx.drawImage(videoEl, 0, 0, probeW, probeH);
            const imgData = pCtx.getImageData(0, 0, probeW, probeH);
            diagnosis = detectObjectRegionFromRgba(imgData.data, probeW, probeH, xPct, yPct);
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
        confirmed: false, // Ask user to confirm or adjust before locking motion track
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
        label: 'Circled Object (Tracked)',
        polygonPoints: fitted.polygonPoints,
      });
      setBlurRegions((prev) => [...prev, newRegion]);
      setSelectedBlurId(newRegion.id);
      // Automatically track circled objects across video motion
      void handleTrackBlurRegionMotion(newRegion.id, newRegion);
    },
    [currentTime, blurDefaultDurationSec, totalTimelineDuration, handleTrackBlurRegionMotion]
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
    activeExportRecipeRef.current = null;
    if (current) {
      try {
        current.controller.abort();
      } catch {
        // Ignore
      }
      notifyServerCancel({ uploadId: current.uploadId, jobId: current.jobId }, false);
    }
    if (resumedExportJobIdRef.current) {
      notifyServerCancel({ jobId: resumedExportJobIdRef.current }, false);
      acknowledgeBackgroundJob(resumedExportJobIdRef.current);
      resumedExportJobIdRef.current = null;
    }
    setExporting(false);
    setExportProgress(null);
    setExportError(null);
  }, [notifyServerCancel, acknowledgeBackgroundJob]);

  const handleCloseExportModal = useCallback(() => {
    setExportModalOpen(false);
    if (!exporting && resumedExportJobIdRef.current) {
      acknowledgeBackgroundJob(resumedExportJobIdRef.current);
      resumedExportJobIdRef.current = null;
    }
  }, [exporting, acknowledgeBackgroundJob]);

  const handleDownloadResumedExport = useCallback(() => {
    const jobId = resumedExportJobIdRef.current;
    if (!jobId) return;
    // Let the native <a href download> stream start immediately (critical on iOS Safari),
    // then acknowledge the background job so it won't keep re-opening on future visits.
    window.setTimeout(() => {
      if (resumedExportJobIdRef.current === jobId) {
        acknowledgeBackgroundJob(jobId);
        resumedExportJobIdRef.current = null;
      }
    }, 1500);
  }, [acknowledgeBackgroundJob]);

  const handleStartExport = async () => {
    if (!source || !source.streamUrl || source.embedOnly) return;
    if (activeExportRef.current) {
      handleCancelExport();
    }
    if (resumedExportJobIdRef.current) {
      acknowledgeBackgroundJob(resumedExportJobIdRef.current);
      resumedExportJobIdRef.current = null;
    }
    const handoffId = `h-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    const jobState: ActiveServerJobRef = { controller, handoffId };
    activeExportRef.current = jobState;

    // Save a compact server-export handoff recipe (< 12KB) so if a signed-in user closes the page or
    // switches apps on mobile during browser rendering, sendBeacon / keepalive hands off cleanly to /api/export-server!
    const audioVideoClipsForRecipe = timelineClips.filter((c) => !isOutroClip(c));
    const outroDurForRecipe = timelineClips
      .filter((c) => isOutroClip(c))
      .reduce((sum, c) => sum + Math.max(0.5, c.sourceEnd - c.sourceStart), 0);
    activeExportRecipeRef.current = {
      handoffId,
      videoId: source.id,
      videoTitle: source.title,
      youtubeId: source.youtubeId,
      clipStartOffset: Math.max(0, source.clipStartOffset || 0),
      startTime: timeRange.start,
      endTime: timeRange.end,
      timelineClips: audioVideoClipsForRecipe.map((c) => {
        const eff = resolveEffectiveClipEdit(videoEdit, c);
        return {
          sourceStart: c.sourceStart,
          sourceEnd: c.sourceEnd,
          speed: Math.max(0.25, Math.min(4, (c.speed || 1) * (eff.speed || 1))),
          volume: Math.round(
            Math.max(0, Math.min(200, ((c.volume ?? 100) * (eff.volume ?? 100)) / 100))
          ),
          muted: Boolean(c.muted),
        };
      }),
      outroSoundDurationSec: outroDurForRecipe,
      masterSpeed: 1,
      masterVolume: 100,
      platform: exportSettings.platform,
      quality: exportSettings.quality,
      format: exportSettings.format,
      fitMode: exportSettings.fitMode,
      fps: exportSettings.fps,
      burnSubtitles: exportSettings.burnSubtitles,
      segments: compactSegmentsForHandoff(segments),
      textColor: overrides.textColorOverride ?? activeStyle.textColor,
      highlightColor: overrides.highlightColorOverride ?? activeStyle.highlightColor,
      bgColor: overrides.bgColorOverride ?? activeStyle.bgColor,
      bgOpacity: overrides.bgOpacityOverride ?? activeStyle.bgOpacity,
      positionOffsetY: position.offsetY,
      watermark,
    };

    setResumedExportTitle(null);
    setExporting(true);
    setExportError(null);
    setExportProgress({ phase: 'preparing', progressPct: 5, message: 'Preparing export...' });

    try {
      const { blob, filename, audioStatus } = await exportClipWithSubtitles({
        streamUrl: source.streamUrl,
        videoId: source.id,
        videoTitle: source.title,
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

      if (jobState.jobId) {
        acknowledgeBackgroundJob(jobState.jobId);
      }
      const objectUrl = URL.createObjectURL(blob);
      setDownloadResult((prev) => {
        if (prev?.url && prev.url.startsWith('blob:')) URL.revokeObjectURL(prev.url);
        return { url: objectUrl, filename, audioStatus };
      });
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err) || jobState.handoffSent) {
        setExportError(null);
      } else {
        const isSignedIn = Boolean(authUserRef.current || authTokenRef.current);
        if (!(isSignedIn && jobState.jobId) && (jobState.uploadId || jobState.jobId)) {
          notifyServerCancel({ uploadId: jobState.uploadId, jobId: jobState.jobId }, false);
        }
        setExportError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      if (activeExportRef.current === jobState) {
        activeExportRef.current = null;
      }
      activeExportRecipeRef.current = null;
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
  // Insert a ready VPS Auto-Clip directly onto the Studio B-Roll overlay track at the playhead
  const handleInsertAutoClipAsBroll = useCallback(
    (clip: AutoClipItem) => {
      if (!clip.streamUrl) return;
      const asset: ProjectMediaAsset = {
        id: `broll-${clip.id}`,
        kind: 'video',
        title: `#${clip.index} ${clip.title}`,
        url: clip.streamUrl,
        thumbnailUrl: clip.thumbnailUrl ?? undefined,
        duration: Math.max(2, clip.durationSec),
        naturalWidth: clip.aspect === '16:9' ? 1280 : 720,
        naturalHeight:
          clip.aspect === '9:16'
            ? 1280
            : clip.aspect === '4:5'
              ? 900
              : 720,
        createdAt: clip.createdAt || Date.now(),
      };
      setProjectMedia((prev) => (prev.some((a) => a.id === asset.id) ? prev : [...prev, asset]));
      handleAddAssetToOverlayTrack(asset, 'at-playhead');
    },
    [handleAddAssetToOverlayTrack]
  );

  // Desktop Pro Keyboard Shortcuts inside Studio
  useEffect(() => {
    if (studioPhase !== 'studio' || !source) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (timelineHistory.length > 0) handleUndoTimeline();
        return;
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSplitAtPlayhead();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        setSeekRequest({ time: Math.max(0, currentTime - step), seq: Date.now() });
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        setSeekRequest({
          time: Math.min(totalTimelineDuration, currentTime + step),
          seq: Date.now(),
        });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedTextId) {
          e.preventDefault();
          handleDeleteTextOverlay(selectedTextId);
        } else if (selectedOverlayMediaId) {
          e.preventDefault();
          handleDeleteOverlayMedia(selectedOverlayMediaId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studioPhase,
    source,
    timelineHistory.length,
    handleUndoTimeline,
    shortcutsOpen,
    handleSplitAtPlayhead,
    currentTime,
    totalTimelineDuration,
    selectedTextId,
    handleDeleteTextOverlay,
    selectedOverlayMediaId,
    handleDeleteOverlayMedia,
  ]);

  const myClipsReadyCount = useMemo(
    () => myClipsItems.filter((c) => c.status === 'ready').length,
    [myClipsItems]
  );

  // Shared Fullscreen Export Modal (also opens automatically when a background export completes on return/login!)
  const sharedExportModal = (
    <FullscreenExportModal
      isOpen={exportModalOpen}
      onClose={handleCloseExportModal}
      videoTitle={resumedExportTitle || source?.title || 'ClipStudio Export'}
      timeRange={{ start: 0, end: totalTimelineDuration }}
      captionCount={segments.length}
      settings={exportSettings}
      onChangeSettings={setExportSettings}
      canExportVideo={Boolean(source?.streamUrl && !source?.embedOnly)}
      hasSourceAudio={source ? source.hasAudio !== false : true}
      extraAudioCount={audioClips.filter((c) => !c.muted).length}
      hasCaptions={segments.length > 0}
      exporting={exporting}
      progress={exportProgress}
      exportError={exportError}
      downloadResult={downloadResult}
      backgroundSupported={Boolean(authUser || authToken)}
      onDownloadResultClick={
        downloadResult?.url && !downloadResult.url.startsWith('blob:')
          ? handleDownloadResumedExport
          : undefined
      }
      onStartExport={handleStartExport}
      onCancelExport={handleCancelExport}
      onDownloadSrt={handleDownloadSrt}
    />
  );

  if (studioPhase === 'home') {
    return (
      <>
        <HomeLandingPage
          onCreateClip={() => setStudioPhase('landing')}
          onOpenMyClips={() => handleOpenMyClips('home')}
          onOpenLibrary={() => handleOpenLibrary('home')}
          libraryUnreadCount={libraryUnreadCount}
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
        {sharedExportModal}
      </>
    );
  }

  // Dedicated Favorite YouTube Creators Library (New Video Alerts & Unattended Auto-Clipper)
  if (studioPhase === 'library') {
    return (
      <>
        <CreatorLibraryScreen
          authUser={authUser}
          creators={libraryCreators}
          videos={libraryVideos}
          notifications={libraryNotifications}
          loading={libraryLoading}
          refreshing={libraryRefreshing}
          addingCreator={libraryAdding}
          error={libraryError}
          onBack={() =>
            setStudioPhase(
              libraryReturnPhase === 'studio' && source
                ? 'studio'
                : libraryReturnPhase === 'my-clips'
                  ? 'my-clips'
                  : libraryReturnPhase === 'landing'
                    ? 'landing'
                    : 'home'
            )
          }
          onOpenMyClips={() => handleOpenMyClips('home')}
          onOpenAuth={() => {
            setPendingAuthAction({ kind: 'library' });
            setAuthMode('login');
            setAuthReturnPhase('home');
            setStudioPhase('auth');
          }}
          onRefresh={handleCheckNewCreatorVideos}
          onAddCreator={handleAddCreatorToLibrary}
          onUpdateCreator={handleUpdateCreatorSettings}
          onRemoveCreator={handleRemoveCreator}
          onMarkNotificationsRead={handleMarkLibraryNotificationsRead}
          onTakeClipFromVideo={(video) => {
            handleClipYouTube(video.url, 0, 60);
          }}
          onStartAutoClipFromVideo={(req) => handleStartAutoClipBatch(req)}
        />
        {sharedExportModal}
      </>
    );
  }

  // Dedicated "My Clips" Auto-Clipper Library & Background Batch Queue
  if (studioPhase === 'my-clips') {
    return (
      <>
        <MyClipsPage
          currentUser={authUser}
          jobs={myClipsJobs}
          clips={myClipsItems}
          loading={myClipsLoading}
          onRefresh={() => void refreshMyClips()}
          onStartBatch={(req) => handleStartAutoClipBatch(req)}
          onCancelJob={handleCancelAutoClipJob}
          onRetryJob={handleRetryAutoClipJob}
          onDeleteJob={handleDeleteAutoClipJob}
          onDeleteClip={handleDeleteAutoClip}
          onSyncClipAudio={handleSyncAutoClipAudio}
          onSyncAllJobAudio={handleSyncAllJobAudio}
          onEditClipInStudio={handleOpenAutoClipInStudio}
          onBackHome={() =>
            setStudioPhase(
              myClipsReturnPhase === 'studio' && source ? 'studio' : myClipsReturnPhase === 'landing' ? 'landing' : 'home'
            )
          }
          onOpenStudio={() => setStudioPhase(source ? 'studio' : 'landing')}
          onOpenLibrary={() => handleOpenLibrary('my-clips')}
          libraryUnreadCount={libraryUnreadCount}
          onOpenAuth={() => {
            setPendingAuthAction({ kind: 'my-clips' });
            setAuthMode('login');
            setAuthReturnPhase('home');
            setStudioPhase('auth');
          }}
        />
        {sharedExportModal}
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
      pendingAuthAction?.kind === 'youtube-autoclip'
        ? 'Sign in or create your free ClipStudio account to generate clips and save them to My Clips.'
        : pendingAuthAction?.kind === 'youtube-clip'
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

  // Phase 1b: Cloud YouTube Clip Selector before ClipStudio
  if (studioPhase === 'yt-capture' && ytCaptureTarget) {
    return (
      <>
        <YouTubeCaptureScreen
          target={ytCaptureTarget}
          authToken={authToken}
          onCancel={handleResetUpload}
          onVpsClipReady={(loadedSource, recordedFrame, ytJobId) => {
            if (ytJobId) {
              acknowledgeBackgroundJob(`ytclip-${ytJobId}`);
            }
            const mappedPlatform =
              recordedFrame === '16:9'
                ? 'youtube-landscape'
                : recordedFrame === '4:5'
                ? 'instagram-post'
                : recordedFrame === '1:1'
                ? 'instagram-square'
                : 'tiktok';
            setExportSettings((prev) => ({ ...prev, platform: mappedPlatform }));
            setReadySource(loadedSource);
            setYtCaptureTarget(null);
            activateSource(loadedSource);
            setStudioPhase('studio');
          }}
        />
        {sharedExportModal}
      </>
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
          onStartAutoClipBatch={(req) => handleStartAutoClipBatch(req)}
          onOpenMyClips={() => handleOpenMyClips('landing')}
          onOpenLibrary={() => handleOpenLibrary('landing')}
          libraryUnreadCount={libraryUnreadCount}
          myClipsReadyCount={myClipsReadyCount}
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
        {sharedExportModal}
      </>
    );
  }

  // Shared Studio Sub-Renderers (Guarantees only ONE <PlayerStage /> is ever mounted!)
  const useDesktopProSplit = isDesktopViewport && desktopLayoutMode === 'pro-split';

  const playerStageElement = (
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
      showSafeZones={showSafeZones}
      seekRequest={seekRequest}
      playFromStartSeq={playFromStartSeq}
      playerHeightMode={playerHeightMode}
      onChangePlayerHeightMode={setPlayerHeightMode}
      videoEdit={videoEdit}
      onChangeVideoEdit={handleChangeVideoEditScoped}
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
      onChangeCaptionPosition={handleChangeCaptionPositionScoped}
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
      onConfirmBlurRegion={handleConfirmBlurRegion}
      onDeleteBlurRegion={(id) =>
        setBlurRegions((prev) => prev.filter((r) => r.id !== id))
      }
      onHoldDetectObjectAtPoint={handleHoldDetectObjectAtPoint}
      onFinishLassoPoints={handleFinishLassoPoints}
      onCreateFrameZoneBox={handleCreateFrameZoneBox}
    />
  );

  const timelineWorkspaceElement = (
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
  );

  const renderInspectorPanel = (tab: DockTab, forDesktopSplit: boolean) => {
    const wrapClass = forDesktopSplit ? 'w-full' : 'mx-auto w-full max-w-4xl p-3 sm:p-4';

    if (tab === 'timeline') {
      if (!forDesktopSplit) {
        return (
          <>
            {source.notice && (
              <p className="mx-3 mt-2 rounded-xl bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                {source.notice}
              </p>
            )}
            {timelineWorkspaceElement}
          </>
        );
      }

      // Desktop Pro Split: Timeline is always visible below, so inspector offers instant Clip Actions & Overview
      return (
        <div className="flex flex-col gap-3">
          {source.notice && (
            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-900">
              {source.notice}
            </p>
          )}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-3">
            <div>
              <h3 className="font-ui text-xs font-bold text-[#1D1D1F]">Clip Workspace</h3>
              <p className="text-[11px] text-[#6E6E73] mt-0.5 truncate">
                {source.title} · {timelineClips.length} clip{timelineClips.length === 1 ? '' : 's'} ·{' '}
                {totalTimelineDuration.toFixed(1)}s
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSplitAtPlayhead}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#111214] text-xs font-semibold text-white hover:bg-black/85 cursor-pointer"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Split (S)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDockTab('captions')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] text-xs font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Titles &amp; VO</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDockTab('media')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Media &amp; Clips</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDockTab('text')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
              >
                <span>Add Text</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
                Pro Shortcuts
              </span>
              <span className="text-[10.5px] text-[#86868B]">Timeline stays pinned below</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#1D1D1F]">
              <div className="flex items-center justify-between rounded-lg bg-[#F5F5F7] px-2.5 py-1.5">
                <span className="text-[#6E6E73]">Split clip</span>
                <kbd className="font-mono-tabular font-semibold">S</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F5F5F7] px-2.5 py-1.5">
                <span className="text-[#6E6E73]">Undo</span>
                <kbd className="font-mono-tabular font-semibold">Ctrl+Z</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F5F5F7] px-2.5 py-1.5">
                <span className="text-[#6E6E73]">Nudge 0.5s</span>
                <kbd className="font-mono-tabular font-semibold">← / →</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F5F5F7] px-2.5 py-1.5">
                <span className="text-[#6E6E73]">Delete item</span>
                <kbd className="font-mono-tabular font-semibold">Del</kbd>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (tab === 'media') {
      return (
        <div className={wrapClass}>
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
            autoClips={myClipsItems}
            autoClipsLoading={myClipsLoading}
            onRefreshAutoClips={() => void refreshMyClips()}
            onInsertAutoClipAsBroll={handleInsertAutoClipAsBroll}
            onOpenAutoClipAsMain={handleOpenAutoClipInStudio}
            onSyncAutoClipAudio={handleSyncAutoClipAudio}
            onOpenMyClipsPage={() => handleOpenMyClips('studio')}
            onOpenLibrary={() => handleOpenLibrary('studio')}
            libraryUnreadCount={libraryUnreadCount}
          />
        </div>
      );
    }

    if (tab === 'audio') {
      return (
        <div className={wrapClass}>
          <AudioLibraryPanel
            libraryItems={audioLibraryItems}
            libraryLoading={audioLibraryLoading}
            libraryError={audioLibraryError}
            onRetryLoadLibrary={() => void loadAudioLibrary()}
            customAudioAssets={customAudioAssets}
            uploading={audioUploading}
            ytAudioImporting={ytAudioImporting}
            uploadError={audioUploadError}
            onUploadAudioFile={handleUploadCustomAudio}
            onImportYouTubeAudio={handleImportYouTubeAudio}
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
      );
    }

    if (tab === 'captions') {
      return (
        <div className={wrapClass}>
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
            position={effectiveSelectedCaptionPosition}
            onChangePosition={handleChangeCaptionPositionScoped}
            overrides={overrides}
            onChangeOverrides={setOverrides}
            onResetOverrides={() => {
              handleChangeCaptionPositionScoped(DEFAULT_POSITION);
              setOverrides(makeDefaultOverrides(activeStyle));
            }}
            isSplit={timelineIsSplit}
            activeClipNumber={activeClipNumber}
            captionScope={captionScope}
            onChangeCaptionScope={setCaptionScope}
            onApplyPositionToAllClips={handleApplyCaptionPositionToAllClips}
            totalTimelineDuration={totalTimelineDuration}
            onAddVoiceOverAudioClip={(clip) => {
              setAudioClips((prev) => [...prev, clip]);
              setSelectedAudioClipId(clip.id);
            }}
            onResyncTitlesToCuts={handleResyncTitlesToCuts}
            autoResyncedNotice={autoResyncedNotice}
          />
        </div>
      );
    }

    if (tab === 'text') {
      return (
        <div className={wrapClass}>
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
      );
    }

    if (tab === 'blur') {
      return (
        <div className={wrapClass}>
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
            onConfirmBlurRegion={handleConfirmBlurRegion}
            onTrackBlurRegionMotion={(id) => void handleTrackBlurRegionMotion(id)}
            trackingBlurId={trackingBlurId}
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
      );
    }

    if (tab === 'video-edit') {
      return (
        <div className={wrapClass}>
          <VideoEditPanel
            edit={effectiveSelectedVideoEdit}
            onChange={handleChangeVideoEditScoped}
            fitMode={exportSettings.fitMode}
            onChangeFitMode={(fitMode) =>
              setExportSettings((prev) => ({ ...prev, fitMode }))
            }
            isSplit={timelineIsSplit}
            activeClipNumber={activeClipNumber}
            editScope={editScope}
            onChangeEditScope={setEditScope}
            onApplyEditToAllClips={handleApplyEditToAllClips}
            showSafeZones={showSafeZones}
            onToggleSafeZones={() => setShowSafeZones((v) => !v)}
          />
        </div>
      );
    }

    return (
      <div className={wrapClass}>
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
    );
  };

  const mobilePlayerHeightClass =
    playerHeightMode === 'full100'
      ? 'h-[calc(100dvh-2.75rem)]'
      : playerHeightMode === 'expanded70'
        ? 'h-[64dvh]'
        : 'h-[43dvh]';

  const classicPlayerHeightClass =
    playerHeightMode === 'full100'
      ? 'h-[calc(100dvh-3rem)]'
      : playerHeightMode === 'expanded70'
        ? 'h-[66dvh]'
        : 'h-[48dvh]';

  return (
    <div
      data-testid="clipstudio-workspace"
      data-player-height={playerHeightMode}
      data-editor-layout={useDesktopProSplit ? 'pro-split' : isDesktopViewport ? 'classic-stack' : 'mobile'}
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#F5F5F7] text-[#1D1D1F]"
    >
      {/* Unified Compact Dark Studio Top Bar (h-11 Mobile / h-12 Desktop) */}
      <header
        data-testid="studio-top-bar"
        className="flex h-11 lg:h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#111214] px-2.5 lg:px-3.5 text-white z-40"
      >
        {/* Left: Brand/Back + Clip Name on Desktop */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            key={`brand-${source.id}`}
            type="button"
            data-testid="studio-brand-intro"
            onClick={handleResetUpload}
            aria-label="ClipStudio — Back to upload"
            title="Back to upload a new video"
            className="flex h-8 items-center gap-1.5 rounded-lg px-1 text-white transition-opacity hover:opacity-85 cursor-pointer shrink-0"
          >
            <ClipStudioLogo size={20} />
            <span className="hidden sm:inline font-ui text-xs font-bold tracking-tight lg:text-sm">
              ClipStudio
            </span>
          </button>

          <span className="hidden xl:inline text-white/20">|</span>
          <span className="hidden xl:inline max-w-[180px] truncate text-xs text-white/65">
            {source.title}
          </span>
        </div>

        {/* Center: Frame Aspect & Blur BG Picker (+ Quick Undo/Split on Desktop) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={timelineHistory.length === 0}
            onClick={handleUndoTimeline}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-white/80 hover:bg-white/[0.12] disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSplitAtPlayhead}
            title="Split clip at playhead (S)"
            aria-label="Split clip"
            className="hidden lg:inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-medium text-white/85 hover:bg-white/[0.12] cursor-pointer"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Split</span>
          </button>

          <PlayerFramePicker
            inline
            platform={exportSettings.platform}
            onSelectPlatform={(platform) =>
              setExportSettings((prev) => ({ ...prev, platform }))
            }
            fitMode={exportSettings.fitMode}
            onChangeFitMode={(fitMode) =>
              setExportSettings((prev) => ({ ...prev, fitMode }))
            }
          />
        </div>

        {/* Right: Library, My Clips, Layout Switcher (Desktop), Shortcuts (Desktop), Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenLibrary('studio')}
            data-testid="studio-library-btn"
            title="Creator Library — Favorite YouTube Creators"
            aria-label="Open Creator Library"
            className="relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2 md:px-2.5 text-[11px] font-medium text-white/85 hover:bg-white/[0.12] cursor-pointer"
          >
            <Library className="h-3.5 w-3.5 text-[#409CFF]" />
            <span className="hidden md:inline">Library</span>
            {libraryUnreadCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0A84FF] px-1 font-mono-tabular text-[9.5px] font-bold text-white">
                {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleOpenMyClips('studio')}
            data-testid="studio-my-clips-btn"
            title="Open My Clips"
            className="hidden md:inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/85 hover:bg-white/[0.12] cursor-pointer"
          >
            <Film className="h-3.5 w-3.5 text-[#409CFF]" />
            <span>My Clips</span>
            {myClipsReadyCount > 0 && (
              <span className="font-mono-tabular text-[10px] text-[#409CFF]">
                ({myClipsReadyCount})
              </span>
            )}
          </button>

          {isDesktopViewport && (
            <button
              type="button"
              data-testid="studio-layout-toggle-btn"
              onClick={() =>
                setDesktopLayoutMode((m) => (m === 'pro-split' ? 'classic-stack' : 'pro-split'))
              }
              title={
                desktopLayoutMode === 'pro-split'
                  ? 'Switch to Classic Stacked Layout'
                  : 'Switch to Pro Split Workspace'
              }
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2 text-[11px] font-medium text-white/80 hover:bg-white/[0.12] cursor-pointer"
            >
              {desktopLayoutMode === 'pro-split' ? (
                <>
                  <Rows2 className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Classic</span>
                </>
              ) : (
                <>
                  <Columns2 className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Pro Split</span>
                </>
              )}
            </button>
          )}

          {isDesktopViewport && (
            <button
              type="button"
              onClick={() => setShortcutsOpen((v) => !v)}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/75 hover:bg-white/[0.12] cursor-pointer"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            data-testid="top-export-button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-3 text-[11px] font-semibold text-white shadow-[0_2px_10px_rgba(0,113,227,0.45)] transition-all hover:brightness-110 active:scale-[0.97] sm:px-3.5 sm:text-xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* BODY LAYOUT A: Desktop Pro Split Workspace (Left Rail + Inspector Sidebar | Right Live Video Stage + Always-Visible Bottom Multi-Track Timeline) */}
      {useDesktopProSplit ? (
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          {/* Upper Split: Tool Rail + Inspector + Live Player Stage */}
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {playerHeightMode !== 'full100' && (
              <IconDockBar
                orientation="desktop-rail"
                activeTab={activeDockTab}
                onSelectTab={setActiveDockTab}
              />
            )}

            {playerHeightMode !== 'full100' && (
              <aside
                aria-label="Tool inspector"
                data-testid="studio-desktop-inspector"
                className="w-[390px] xl:w-[440px] shrink-0 overflow-y-auto apple-scroll border-r border-black/[0.08] bg-[#F5F5F7] p-3"
              >
                {renderInspectorPanel(activeDockTab, true)}
              </aside>
            )}

            <main className="relative flex-1 min-w-0 bg-[#0B0C0E] overflow-hidden">
              {playerStageElement}
            </main>
          </div>

          {/* Bottom Always-Visible Collapsible Multi-Track Timeline */}
          {playerHeightMode !== 'full100' && (
            <section
              aria-label="Multi-track timeline"
              data-testid="studio-desktop-timeline"
              className="shrink-0 border-t border-black/[0.1] bg-[#F5F5F7] flex flex-col"
            >
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-black/[0.06] bg-white px-3 text-[11px]">
                <div className="flex items-center gap-2 text-[#1D1D1F] font-semibold">
                  <span>Multi-Track Timeline</span>
                  <span className="font-mono-tabular font-normal text-[#6E6E73]">
                    · {timelineClips.length} clip{timelineClips.length === 1 ? '' : 's'} ·{' '}
                    {totalTimelineDuration.toFixed(1)}s
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDesktopTimelineExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] cursor-pointer"
                >
                  {desktopTimelineExpanded ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span>Collapse</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span>Expand Timeline</span>
                    </>
                  )}
                </button>
              </div>

              {desktopTimelineExpanded && (
                <div className="h-[214px] overflow-y-auto apple-scroll">
                  {timelineWorkspaceElement}
                </div>
              )}
            </section>
          )}
        </div>
      ) : isDesktopViewport ? (
        /* BODY LAYOUT B: Desktop Classic Stacked Mode (Opt-in Toggle) */
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          <div
            className={`relative w-full shrink-0 transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${classicPlayerHeightClass}`}
          >
            {playerStageElement}
          </div>
          {playerHeightMode !== 'full100' && (
            <IconDockBar
              orientation="classic-bar"
              activeTab={activeDockTab}
              onSelectTab={setActiveDockTab}
            />
          )}
          {playerHeightMode !== 'full100' && (
            <section
              aria-label="Timeline and tools"
              data-testid="lower-workspace"
              className="flex-1 min-h-0 overflow-y-auto apple-scroll bg-[#F5F5F7]"
            >
              {renderInspectorPanel(activeDockTab, false)}
            </section>
          )}
        </div>
      ) : (
        /* BODY LAYOUT C: Mobile Touch-First Ergonomics (Compact Top Bar + Video + Scrollable Tool Panel + Bottom Thumb-Zone Dock <= 15% sticky height) */
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          <div
            className={`relative w-full shrink-0 transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${mobilePlayerHeightClass}`}
          >
            {playerStageElement}
          </div>

          {playerHeightMode !== 'full100' && (
            <section
              aria-label="Timeline and tools"
              data-testid="lower-workspace"
              className="flex-1 min-h-0 overflow-y-auto apple-scroll bg-[#F5F5F7]"
            >
              {renderInspectorPanel(activeDockTab, false)}
            </section>
          )}

          {playerHeightMode !== 'full100' && (
            <IconDockBar
              orientation="mobile-bottom"
              activeTab={activeDockTab}
              onSelectTab={setActiveDockTab}
            />
          )}
        </div>
      )}

      {/* Desktop Keyboard Shortcuts Overlay */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-black/[0.1] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.08]">
              <h3 className="font-ui text-sm font-bold text-[#1D1D1F]">Keyboard Shortcuts</h3>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="h-7 w-7 rounded-full hover:bg-black/5 flex items-center justify-center text-[#6E6E73] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {[
                ['Split clip at playhead', 'S'],
                ['Undo last timeline change', 'Ctrl / Cmd + Z'],
                ['Step playhead ±0.5s', '← / →'],
                ['Jump playhead ±2.0s', 'Shift + ← / →'],
                ['Delete selected Text or B-Roll', 'Delete / Backspace'],
                ['Toggle shortcuts menu', '?'],
              ].map(([label, key]) => (
                <div key={label} className="flex items-center justify-between py-1">
                  <span className="text-[#6E6E73]">{label}</span>
                  <kbd className="rounded-md border border-black/[0.1] bg-[#F5F5F7] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#1D1D1F]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Export Overlay */}
      {sharedExportModal}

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

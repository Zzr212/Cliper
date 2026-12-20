export type SourceKind = 'youtube' | 'upload' | 'sample';

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  words: CaptionWord[];
}

export interface VideoSource {
  id: string;
  kind: SourceKind;
  originalUrl?: string;
  youtubeId?: string;
  title: string;
  author: string;
  duration: number;
  thumbnailUrl?: string;
  streamUrl?: string;
  embedOnly: boolean;
  transcriptHint?: CaptionSegment[];
  notice?: string;
  clipStartOffset?: number;
  clipEndOffset?: number;
  hasAudio?: boolean;
}

export interface TimeRange {
  start: number;
  end: number;
}

export type PlayerHeightMode = 'default' | 'expanded70' | 'full100';

export type KenBurnsMode = 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';

export interface VideoEditSettings {
  zoom: number; // 1.0 to 3.0 (non-destructive frame zoom)
  panX: number; // -50 to 50 (% offset when zoomed)
  panY: number; // -50 to 50 (% offset when zoomed)
  cropTop: number; // 0 to 40 (%)
  cropRight: number; // 0 to 40 (%)
  cropBottom: number; // 0 to 40 (%)
  cropLeft: number; // 0 to 40 (%)
  rotation: 0 | 90 | 180 | 270;
  straighten: number; // -45 to 45 deg
  flipH: boolean;
  flipV: boolean;
  speed: number; // 0.25 to 3.0
  brightness: number; // 50 to 150 (%)
  contrast: number; // 50 to 150 (%)
  saturation: number; // 0 to 200 (%)
  warmth: number; // -50 to 50
  vignette: number; // 0 to 100 (%)
  volume: number; // 0 to 150 (%)
  exposure?: number; // -50 to 50
  hue?: number; // -180 to 180 deg
  fade?: number; // 0 to 60 (cinematic matte fade)
  sharpen?: number; // 0 to 100 (clarity boost)
  cornerRadius?: number; // 0 to 40 px
  fadeInSec?: number; // 0 to 3s video fade-in
  fadeOutSec?: number; // 0 to 3s video fade-out
  kenBurns?: KenBurnsMode; // smooth camera motion
  letterbox?: 0 | 1 | 2; // 0 = off, 1 = 2.00:1, 2 = 2.39:1 cinema bars
  blurBgStrength?: number; // 6 to 36 px when Blur BG is enabled
}

export type TextOverlayFillStyle =
  | 'solid'
  | 'hollow-outline'
  | 'frosted-glass'
  | 'multi-gradient'
  | 'multi-letter'
  | 'neon-hollow'
  | 'chrome-metal'
  | 'extrude-3d';

export type TextOverlayAnimation =
  | 'none'
  | 'typewriter'
  | 'letter-wave'
  | 'letter-drop'
  | 'letter-pop'
  | 'split-reveal'
  | 'kinetic-tracking'
  | 'fade'
  | 'pop'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'bounce'
  | 'blur-reveal'
  | 'glitch'
  | 'glow'
  | 'swing-3d'
  | 'karaoke-sweep';

export interface TextOverlayItem {
  id: string;
  text: string;
  start: number; // timeline seconds
  end: number; // timeline seconds
  x: number; // 5 to 95 (% from left)
  y: number; // 5 to 95 (% from top)
  scale: number; // 0.4 to 3.5
  rotation: number; // -180 to 180 deg
  fontFamily: string;
  fontWeight: number;
  fontSize: number; // base px on 1080px reference width (e.g. 54)
  color: string;
  fillStyle?: TextOverlayFillStyle;
  gradientColors?: string[];
  bgColor: string;
  bgOpacity: number; // 0 to 1
  strokeColor: string;
  strokeWidth: number; // 0 to 8
  opacity: number; // 0.1 to 1
  align: 'left' | 'center' | 'right';
  uppercase: boolean;
  animation: TextOverlayAnimation;
  animationDuration?: number; // seconds (0.5 to 3.0, default 1.2)
  animationLoop?: boolean; // continuous gentle motion while visible
  letterSpacing?: number; // em (-0.05 to 0.25)
  borderRadius?: number; // px (0 to 40)
  shadowIntensity?: number; // 0 to 2
}

export interface WatermarkSettings {
  enabled: boolean;
  x: number; // 5 to 95 (% from left)
  y: number; // 5 to 95 (% from top)
  scale: number; // 0.5 to 2.4
}

export interface AdminDirectMessage {
  id: string;
  title: string;
  body: string;
  senderName: string;
  createdAt: number;
  read: boolean;
}

export interface UserSecurityLogEntry {
  id: string;
  timestamp: number;
  userId?: string;
  email?: string;
  event:
    | 'register'
    | 'login_success'
    | 'login_failed'
    | 'login_blocked'
    | 'google_login'
    | 'google_auth_config'
    | 'role_change'
    | 'ban'
    | 'unban'
    | 'admin_message'
    | 'session_revoke'
    | 'stats_reset'
    | 'account_delete'
    | 'upload'
    | 'export';
  ip?: string;
  userAgent?: string;
  detail?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: number;
  role?: 'user' | 'admin';
  emailVerified?: boolean;
  authProvider?: 'password' | 'google';
  lastActiveAt?: number;
  uploadsCount?: number;
  exportsCount?: number;
  banned?: boolean;
  banReason?: string;
  bannedAt?: number;
  lastIp?: string;
  messages?: AdminDirectMessage[];
}

export interface QueueStatusInfo {
  waiting: boolean;
  position: number;
  total: number;
}

export interface ProjectMediaAsset {
  id: string;
  kind: 'video' | 'image';
  title: string;
  url: string;
  duration?: number; // seconds (for videos; images default to 4s when placed)
  thumbnailUrl?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  isPrimary?: boolean;
  createdAt: number;
}

export interface OverlayMediaClip {
  id: string;
  assetId: string;
  kind: 'video' | 'image';
  title: string;
  url: string;
  start: number; // timeline seconds
  end: number; // timeline seconds
  sourceOffset: number; // start offset inside source video (for video overlays)
  sourceDuration: number; // total available duration of source media
  x: number; // 5 to 95 (% from left)
  y: number; // 5 to 95 (% from top)
  widthPct: number; // 10 to 100 (% of frame width)
  heightPct?: number; // 10 to 100 (% of frame height, derived from natural resolution)
  naturalWidth?: number;
  naturalHeight?: number;
  lockAspect?: boolean; // default true: keep native resolution aspect ratio
  fitMode: 'pip' | 'cover'; // pip = floating movable overlay, cover = full-frame B-roll cutout
  opacity: number; // 0.1 to 1
  muted: boolean;
  borderRadius: number; // px
}

export type TimelineClipEffect =
  | 'none'
  | 'zoom-in'
  | 'zoom-out'
  | 'impact-punch'
  | 'whip-zoom'
  | 'shake'
  | 'earthquake'
  | 'pendulum'
  | 'glitch'
  | 'rgb-split'
  | 'vhs-retro'
  | 'pixel-mosaic'
  | 'night-vision'
  | 'flash'
  | 'strobe-beat'
  | 'light-leak'
  | 'warm-glow'
  | 'neon-aura'
  | 'lightning-strike'
  | 'blur-in'
  | 'dream-haze'
  | 'vignette-pulse'
  | 'film-damage'
  | 'mirror-split'
  | 'freeze-flash';

export type TimelineClipTransition =
  | 'none'
  | 'fade'
  | 'dip-black'
  | 'dip-white'
  | 'zoom'
  | 'zoom-out'
  | 'flash'
  | 'whip-left'
  | 'whip-right'
  | 'slide-up'
  | 'slide-down'
  | 'blur-dissolve'
  | 'spin-in'
  | 'glitch-cut'
  | 'film-burn'
  | 'iris-reveal';

export type VideoBlurMode = 'detect' | 'lasso' | 'frame-zone';
export type VideoBlurStyle = 'gaussian' | 'pixelate' | 'frosted';

export interface VideoBlurKeyframe {
  time: number; // timeline seconds
  x: number; // center % (0..100)
  y: number; // center % (0..100)
  widthPct: number; // 4..100
  heightPct: number; // 4..100
}

export interface VideoBlurRegion {
  id: string;
  label: string;
  mode: VideoBlurMode;
  style: VideoBlurStyle;
  start: number; // timeline seconds
  end: number; // timeline seconds
  x: number; // center % (0..100)
  y: number; // center % (0..100)
  widthPct: number; // % of frame width (4..100)
  heightPct: number; // % of frame height (4..100)
  intensity: number; // 6 to 45 px
  feather: number; // 0 to 30 px
  confirmed: boolean; // false while awaiting user confirmation in detect mode, true when active
  shape?: 'ellipse' | 'rect' | 'polygon';
  polygonPoints?: Array<{ x: number; y: number }>; // normalized 0..100 coordinates for lasso mode
  keyframes?: VideoBlurKeyframe[]; // tracked trajectory across start..end
}

export type VoiceOverEngineMode = 'gemini' | 'neural-hd';

export interface VoiceOverPreset {
  id: string;
  name: string;
  gender: 'male' | 'female';
  language: string;
  accentLabel: string;
  styleTag: string;
  description: string;
  f0Hz: number;
  formants: [number, number, number];
  warmth: number; // 0..1
  breathiness: number; // 0..1
  defaultSpeed: number; // 0.8..1.3
  speechLangCode: string;
  geminiVoiceName: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  geminiStylePrompt: string;
  edgeVoiceName: string;
  defaultPitchHz: number;
  previewSampleText: string;
}

export interface VideoTimelineClip {
  id: string;
  kind?: 'video' | 'outro';
  sourceStart: number; // seconds in source video
  sourceEnd: number; // seconds in source video
  speed: number; // 0.25 to 4.0
  volume: number; // 0 to 150 (%)
  muted: boolean;
  filterId: string | null; // null = inherit global filter, 'none' = force original, or specific filter id
  filterIntensity: number; // 0 to 100
  effect: TimelineClipEffect;
  transition: TimelineClipTransition;
  label?: string;
  /** Optional per-split-clip caption/title position override so moving titles on one split part stays scoped to that part. */
  captionPosition?: CaptionPosition | null;
  /** Optional per-split-clip video edit overrides (zoom, pan, color, crop, rotation, motion, fades, etc.). */
  edit?: Partial<VideoEditSettings> | null;
}

export type FilterCategory =
  | 'Cinema'
  | 'Film'
  | 'Vintage'
  | 'Moody'
  | 'Vivid'
  | 'Warm'
  | 'Cool'
  | 'B&W'
  | 'Portrait'
  | 'Cyber';

export interface VideoFilterPreset {
  id: string;
  name: string;
  category: FilterCategory | 'Original';
  /** Numeric filter deltas applied proportionally by intensity (0..100). */
  brightness?: number; // default 100
  contrast?: number; // default 100
  saturate?: number; // default 100
  sepia?: number; // 0..100
  grayscale?: number; // 0..100
  hueRotate?: number; // deg
  invert?: number; // 0..100
  overlayColor?: string;
  overlayOpacity?: number; // 0..0.45
  overlayBlend?: 'overlay' | 'soft-light' | 'multiply' | 'screen' | 'color';
  vignette?: number; // 0..60
  swatchGradient: [string, string, string];
}

export type AnimationCategory =
  | 'Kinetic & Pop'
  | 'Rhythm & Karaoke'
  | 'Slide & Motion'
  | 'Focus & Cinema'
  | '3D & Perspective'
  | 'Elastic & Wave'
  | 'Glow & Neon'
  | 'Type & Classic';

export type CaptionAnimation =
  // Kinetic & Pop (8)
  | 'word-pop'
  | 'pop-elastic'
  | 'stamp-drop'
  | 'punch-zoom'
  | 'snap-in'
  | 'scale-snap'
  | 'impact-slam'
  | 'micro-pulse'
  // Rhythm & Karaoke (12)
  | 'karaoke'
  | 'karaoke-glow'
  | 'karaoke-box'
  | 'word-underline'
  | 'beat-bounce'
  | 'rhythm-step'
  | 'spotlight-word'
  | 'cube-hop'
  | 'dot-bounce'
  | 'beam-slide'
  | 'ring-focus'
  | 'spark-jump'
  // Slide & Motion (10)
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'diagonal-rise'
  | 'glide-up'
  | 'curtain-up'
  | 'whip-left'
  | 'whip-right'
  | 'word-conveyor'
  // Focus & Cinema (7)
  | 'blur-reveal'
  | 'cinema-focus'
  | 'soft-bloom'
  | 'ghost-fade'
  | 'mist-in'
  | 'iris-open'
  | 'hollow-glass'
  // 3D & Perspective (6)
  | 'flip-x'
  | 'flip-y'
  | 'tilt-rise'
  | 'swing-in'
  | 'orbit-drop'
  | 'card-flip'
  // Elastic & Wave (6)
  | 'bounce'
  | 'spring-up'
  | 'rubber-band'
  | 'wave'
  | 'float-hover'
  | 'jello-pop'
  // Glow & Neon (7)
  | 'glow-beat'
  | 'neon-flicker'
  | 'cyber-pulse'
  | 'laser-sweep'
  | 'halo-flash'
  | 'prism-shift'
  | 'wavy-trail'
  // Type & Classic (6)
  | 'typewriter'
  | 'typewriter-cursor'
  | 'word-reveal'
  | 'wipe-right'
  | 'fade'
  | 'none';

export type CaptionFrameStyle =
  | 'none'
  | 'solid-card'
  | 'frosted-glass'
  | 'pill-capsule'
  | 'word-pills'
  | 'active-word-box'
  | 'active-word-underline'
  | 'broadcast-bar'
  | 'editorial-rules'
  | 'double-frame'
  | 'brutalist-offset'
  | 'neon-border'
  | 'gradient-ribbon'
  | 'spotlight-halo'
  | 'cinema-strip'
  | 'highlighter-tape'
  | 'corner-brackets'
  | 'split-badge'
  | 'bevel-dark'
  | 'glass-specular'
  | 'floating-shadow'
  | 'retro-arcade'
  | 'minimal-line'
  | 'accent-glow-card'
  | 'speech-bubble'
  | 'parallelogram-skew'
  | 'notched-cyber'
  | 'torn-ribbon'
  | 'ticket-stub'
  | 'sticker-offset'
  | 'glass-pill-rim'
  | 'underline-glass'
  | 'arch-capsule'
  | 'offset-glow-tag';

export type CaptionPositionPreset = 'top' | 'middle' | 'bottom';
export type CaptionAlign = 'left' | 'center' | 'right';

export interface CaptionPosition {
  preset: CaptionPositionPreset;
  offsetY: number; // 8 to 92 percentage from top
  offsetX?: number; // 10 to 90 percentage from left (default 50)
  align: CaptionAlign;
  maxWidthPct: number; // 55 to 94 percentage
}

export type StyleCategory =
  | 'Apple Classic'
  | 'TikTok Viral'
  | 'Reels'
  | 'Podcast'
  | 'Cinema'
  | 'Neon'
  | 'Minimal'
  | 'Bold'
  | 'Retro'
  | 'Contrast';

export interface CaptionStylePreset {
  id: string;
  name: string;
  category: StyleCategory;
  frameStyle: CaptionFrameStyle;
  fontFamily: string;
  fontWeight: number;
  fontSize: number; // base px on 1080px reference width (preview scales proportionally)
  italic?: boolean;
  textTransform: 'none' | 'uppercase' | 'lowercase';
  letterSpacing: number; // em
  lineHeight: number;
  textColor: string;
  highlightColor: string;
  highlightBgColor?: string;
  bgColor: string;
  bgOpacity: number; // 0 to 1
  borderRadius: number;
  paddingX: number;
  paddingY: number;
  strokeColor?: string;
  strokeWidth?: number;
  shadowCss: string;
  shadowCanvasColor?: string;
  shadowCanvasBlur?: number;
  backdropBlur?: number;
  borderColor?: string;
  borderWidth?: number;
  defaultAnimation: CaptionAnimation;
}

export interface CaptionOverrides {
  fontSizeScale: number; // 0.65 to 1.6
  letterSpacingOffset: number; // -0.05 to 0.2 em
  bgOpacityOverride: number | null; // null = use preset
  borderRadiusOverride: number | null;
  paddingScale: number; // 0.6 to 1.6
  strokeWidthOverride: number | null;
  shadowIntensity: number; // 0 to 2
  textColorOverride: string | null;
  highlightColorOverride: string | null;
  bgColorOverride: string | null;
  forceUppercase: boolean | null;
  frameStyleOverride: CaptionFrameStyle | null;
  animation: CaptionAnimation;
}

export type ExportPlatform =
  | 'tiktok'
  | 'instagram-reels'
  | 'instagram-post'
  | 'instagram-square'
  | 'youtube-shorts'
  | 'youtube-landscape';

export type ExportQuality = '1080p' | '720p' | '480p';
export type ExportFormat = 'mp4' | 'webm' | 'mov';
export type VideoFitMode = 'cover' | 'contain-blur';

export interface ExportSettings {
  platform: ExportPlatform;
  quality: ExportQuality;
  format: ExportFormat;
  fps: 30 | 60;
  burnSubtitles: boolean;
  fitMode: VideoFitMode;
}

export interface PlatformSpec {
  id: ExportPlatform;
  label: string;
  shortLabel: string;
  aspectRatio: string;
  ratioNum: number;
  ratioDen: number;
  description: string;
}

export interface SampleClip {
  id: string;
  title: string;
  author: string;
  duration: number;
  description: string;
  language: string;
}

export type AudioLibraryKind = 'music' | 'sfx';

export interface AudioLibraryItem {
  id: string;
  title: string;
  kind: AudioLibraryKind;
  genre: string;
  bpm?: number;
  durationSec: number;
  description: string;
  defaultVolume: number; // 0 to 150
  url: string;
}

export interface TimelineAudioClip {
  id: string;
  sourceId: string; // 'lib:<id>' for built-in library or 'media:<uploadAudioId>'
  kind: AudioLibraryKind | 'custom';
  title: string;
  genre?: string;
  url: string;
  start: number; // timeline start seconds
  end: number; // timeline end seconds
  sourceOffset: number; // offset within audio source
  sourceDuration: number; // total available audio duration
  volume: number; // 0 to 150 (%)
  muted: boolean;
  loop: boolean;
  fadeInSec: number; // 0 to 4
  fadeOutSec: number; // 0 to 4
}

export type SupportTicketStatus = 'open' | 'answered' | 'closed';
export type SupportTicketCategory = 'bug' | 'billing' | 'feature' | 'account' | 'other';

export interface SupportTicketMessage {
  id: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  body: string;
  createdAt: number;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  name: string;
  email: string;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  createdAt: number;
  updatedAt: number;
  messages: SupportTicketMessage[];
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  createdAt: number;
  lastActiveAt: number;
  uploadsCount: number;
  exportsCount: number;
  banned?: boolean;
  banReason?: string;
  bannedAt?: number;
  lastIp?: string;
  messages?: AdminDirectMessage[];
}

export interface VisitorTimelineEvent {
  timestamp: number;
  type: 'page_view' | 'heartbeat' | 'upload' | 'export' | 'login' | 'cookie_consent';
  path: string;
  detail?: string;
}

export interface AdminVisitorEntry {
  visitorHash: string;
  ipAddress?: string;
  firstSeenAt: number;
  lastSeenAt: number;
  visitsCount: number;
  totalDurationSec?: number;
  lastPath: string;
  deviceLabel: string;
  userAgent?: string;
  countryOrTz?: string;
  screenRes?: string;
  language?: string;
  referrer?: string;
  cookieConsent?: 'all' | 'essential' | 'custom';
  userId?: string;
  userName?: string;
  userEmail?: string;
  timeline?: VisitorTimelineEvent[];
}

export interface AdminDailyStat {
  date: string; // YYYY-MM-DD
  uniqueVisitors: number;
  pageViews: number;
  uploads: number;
  exports: number;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    adminUsers: number;
    bannedUsers?: number;
    totalUniqueVisitors: number;
    totalPageViews: number;
    activeVisitors24h: number;
    totalUploads: number;
    totalExports: number;
    totalYtSyncs: number;
    openTickets: number;
    totalTickets: number;
  };
  system: {
    uptimeSec: number;
    memoryUsedMb: number;
    memoryTotalMb: number;
    cpuLoad1m: number;
    queueActive: number;
    queuePending: number;
    ytAuthConnected: boolean;
    ytAuthMethod: string;
  };
  daily: AdminDailyStat[];
  recentVisitors: AdminVisitorEntry[];
}

// ============================================================================
// VPS Zero-Cost YouTube Auto-Clipper & "My Clips" Library
// ============================================================================

export type AutoClipAspect = '9:16' | '4:5' | '1:1' | '16:9';
export type AutoClipFitMode = 'blur' | 'crop' | 'cover';
export type AutoClipSelectionMode = 'auto' | 'manual';
export type AutoClipHighlightSignal =
  | 'heatmap'
  | 'transcript'
  | 'chapters'
  | 'audio-energy'
  | 'manual'
  | 'distributed';

export type AutoClipItemStatus =
  | 'queued'
  | 'processing'
  | 'ready'
  | 'failed';

export interface AutoClipManualSegmentInput {
  startSec: number;
  endSec: number;
  label?: string;
}

export interface AutoClipItem {
  id: string;
  jobId: string;
  userId: string;
  index: number; // 1-based clip number inside batch
  title: string;
  sourceTitle: string;
  youtubeId: string;
  sourceUrl?: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  aspect: AutoClipAspect;
  fitMode: AutoClipFitMode;
  signal: AutoClipHighlightSignal;
  signalLabel: string;
  score?: number;
  status: AutoClipItemStatus;
  progressPct?: number;
  error?: string | null;
  fileName?: string | null;
  streamUrl?: string | null;
  thumbnailUrl?: string | null;
  fileSizeBytes?: number;
  hasAudio: boolean;
  audioSyncError?: string | null;
  syncingAudio?: boolean;
  createdAt: number;
  completedAt?: number | null;
  expiresAt: number;
}

export type AutoClipBatchStatus =
  | 'queued'
  | 'analyzing'
  | 'processing'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export interface AutoClipBatchJob {
  id: string;
  userId: string;
  youtubeId: string;
  youtubeUrl?: string;
  sourceUrl?: string;
  sourceTitle: string;
  sourceAuthor?: string;
  sourceDurationSec?: number;
  sourceThumbnailUrl?: string;
  thumbnailUrl?: string;
  selectionMode: AutoClipSelectionMode;
  manualSegments?: AutoClipManualSegmentInput[];
  detectionSummary?: string;
  clipCount: number;
  requestedCount?: number;
  completedClips: number;
  failedClips: number;
  targetClipDurationSec: number;
  aspect: AutoClipAspect;
  fitMode: AutoClipFitMode;
  status: AutoClipBatchStatus;
  progressPct?: number;
  statusMessage: string;
  error?: string | null;
  createdAt: number;
  updatedAt: number;
  clips: AutoClipItem[];
}

export interface AutoClipCreateRequest {
  youtubeUrl: string;
  url?: string;
  clipCount: number; // 1..10
  targetClipDurationSec: number; // 15..90
  aspect: AutoClipAspect;
  fitMode: AutoClipFitMode;
  selectionMode: AutoClipSelectionMode;
  manualSegments?: AutoClipManualSegmentInput[];
}

export type DesktopEditorLayoutMode = 'pro-split' | 'classic-stack';

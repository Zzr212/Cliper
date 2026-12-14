import React, { useRef, useState } from 'react';
import {
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Library,
  Loader2,
  Lock,
  Maximize2,
  PictureInPicture2,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AutoClipItem, OverlayMediaClip, ProjectMediaAsset } from '../types/studio';
import {
  computeInitialOverlayBox,
  formatAspectRatioLabel,
  getOverlayUniformSizePct,
  resizeOverlayHeight,
  resizeOverlayWidth,
  resolveOverlayHeightPct,
  scaleOverlayUniform,
} from '../utils/overlayMediaLayout';
import { formatTimecode } from '../utils/youtube';

interface MediaLibraryPanelProps {
  assets: ProjectMediaAsset[];
  overlayClips: OverlayMediaClip[];
  selectedOverlayId: string | null;
  stageRatio: number;
  uploading: boolean;
  uploadLabel: string | null;
  uploadError: string | null;
  onUploadMediaFile: (file: File) => Promise<void>;
  onAddAssetToTrack: (asset: ProjectMediaAsset, mode: 'at-playhead' | 'append') => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayMediaClip>) => void;
  onDeleteOverlay: (id: string) => void;
  onRemoveAsset: (assetId: string) => void;
  autoClips?: AutoClipItem[];
  autoClipsLoading?: boolean;
  onRefreshAutoClips?: () => void;
  onInsertAutoClipAsBroll?: (clip: AutoClipItem) => void;
  onOpenAutoClipAsMain?: (clip: AutoClipItem) => void;
  onSyncAutoClipAudio?: (clipId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenMyClipsPage?: () => void;
  onOpenLibrary?: () => void;
  libraryUnreadCount?: number;
}

const ACCEPTED_MEDIA =
  'video/*,image/*,.mp4,.mov,.webm,.mkv,.png,.jpg,.jpeg,.webp,.gif';

export const MediaLibraryPanel: React.FC<MediaLibraryPanelProps> = ({
  assets,
  overlayClips,
  selectedOverlayId,
  stageRatio,
  uploading,
  uploadLabel,
  uploadError,
  onUploadMediaFile,
  onAddAssetToTrack,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onRemoveAsset,
  autoClips = [],
  autoClipsLoading = false,
  onRefreshAutoClips,
  onInsertAutoClipAsBroll,
  onOpenAutoClipAsMain,
  onSyncAutoClipAudio,
  onOpenMyClipsPage,
  onOpenLibrary,
  libraryUnreadCount = 0,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeSubTab, setActiveSubTab] = useState<'project' | 'my-clips'>('project');
  const [syncingIds, setSyncingIds] = useState<Record<string, boolean>>({});
  const readyAutoClips = autoClips.filter((c) => c.status === 'ready' && Boolean(c.streamUrl));
  const activeOverlay =
    overlayClips.find((c) => c.id === selectedOverlayId) ?? overlayClips[0] ?? null;
  const activeHeightPct = activeOverlay ? resolveOverlayHeightPct(activeOverlay, stageRatio) : 30;
  const activeUniformSizePct = activeOverlay
    ? getOverlayUniformSizePct(activeOverlay, stageRatio)
    : 50;
  const activeLocked = activeOverlay ? activeOverlay.lockAspect !== false : true;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      e.target.value = '';
      void onUploadMediaFile(file);
    }
  };

  const handleSyncClick = async (clipId: string) => {
    if (!onSyncAutoClipAudio) return;
    setSyncingIds((prev) => ({ ...prev, [clipId]: true }));
    try {
      await onSyncAutoClipAudio(clipId);
    } finally {
      setSyncingIds((prev) => ({ ...prev, [clipId]: false }));
    }
  };

  return (
    <div data-testid="media-library-panel" className="flex flex-col gap-3">
      {/* Sub-Tab Switcher: Project Media vs My Clips */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/[0.05] p-1">
        <button
          type="button"
          data-testid="media-subtab-project"
          onClick={() => setActiveSubTab('project')}
          className={`h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeSubTab === 'project'
              ? 'bg-white text-[#1D1D1F] shadow-xs'
              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
          }`}
        >
          Project Media ({assets.length})
        </button>
        <button
          type="button"
          data-testid="media-subtab-myclips"
          onClick={() => {
            setActiveSubTab('my-clips');
            onRefreshAutoClips?.();
          }}
          className={`h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeSubTab === 'my-clips'
              ? 'bg-white text-[#1D1D1F] shadow-xs'
              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
          }`}
        >
          My Clips {readyAutoClips.length > 0 ? `(${readyAutoClips.length})` : ''}
        </button>
      </div>

      {activeSubTab === 'my-clips' && (
        <div data-testid="media-myclips-view" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white p-3">
            <div className="min-w-0">
              <h3 className="font-ui text-xs font-bold text-[#1D1D1F]">My Clips Library</h3>
              <p className="text-[11px] text-[#6E6E73]">
                Auto-generated clips ready to insert as B-roll or open in Studio.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onRefreshAutoClips && (
                <button
                  type="button"
                  onClick={onRefreshAutoClips}
                  disabled={autoClipsLoading}
                  title="Refresh My Clips"
                  className="h-8 w-8 rounded-lg border border-black/[0.08] bg-[#F5F5F7] hover:bg-black/[0.06] flex items-center justify-center text-[#1D1D1F] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${autoClipsLoading ? 'animate-spin' : ''}`} />
                </button>
              )}
              {onOpenMyClipsPage && (
                <button
                  type="button"
                  onClick={onOpenMyClipsPage}
                  data-testid="media-open-myclips-page-btn"
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0071E3] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
                >
                  <span>Manage</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {onOpenLibrary && (
            <button
              type="button"
              onClick={onOpenLibrary}
              data-testid="media-open-library-btn"
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-black/[0.08] bg-white px-3 py-2.5 text-left hover:bg-black/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                  <Library className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[#1D1D1F]">Creator Library</span>
                    {libraryUnreadCount > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0071E3] px-1 font-mono-tabular text-[9.5px] font-bold text-white">
                        {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-[#6E6E73]">
                    Favorite YouTube creators, new uploads &amp; 1-tap clip
                  </p>
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#86868B]" />
            </button>
          )}

          {autoClips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/70 px-4 py-8 text-center">
              <Film className="mx-auto h-6 w-6 text-[#0071E3]/70 mb-2" />
              <p className="text-xs font-semibold text-[#1D1D1F]">Generate more Clips</p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">
                Start a YouTube Auto-Clipper batch to generate up to 10 clips automatically.
              </p>
              {onOpenMyClipsPage && (
                <button
                  type="button"
                  onClick={onOpenMyClipsPage}
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1D1D1F] px-3 text-[11px] font-semibold text-white hover:bg-black/85 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Open My Clips</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {autoClips.map((clip) => {
                const isReady = clip.status === 'ready' && Boolean(clip.streamUrl);
                const isSyncing = Boolean(syncingIds[clip.id]);
                return (
                  <div
                    key={clip.id}
                    className="flex flex-col gap-2 rounded-2xl border border-black/[0.08] bg-white p-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-[#111214] flex items-center justify-center">
                        {clip.thumbnailUrl ? (
                          <img
                            src={clip.thumbnailUrl}
                            alt={clip.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Film className="h-4 w-4 text-white/60" />
                        )}
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-mono-tabular text-white">
                          {Math.round(clip.durationSec)}s
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#1D1D1F]">
                          #{clip.index} · {clip.title}
                        </p>
                        <p className="text-[10.5px] text-[#6E6E73] font-mono-tabular">
                          {formatTimecode(clip.startSec, false)}–{formatTimecode(clip.endSec, false)} ·{' '}
                          {clip.aspect} · {clip.signalLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isReady ? (
                        <>
                          {onInsertAutoClipAsBroll && (
                            <button
                              type="button"
                              onClick={() => onInsertAutoClipAsBroll(clip)}
                              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0071E3] px-2 text-[11px] font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Add as B-Roll</span>
                            </button>
                          )}
                          {onOpenAutoClipAsMain && (
                            <button
                              type="button"
                              onClick={() => onOpenAutoClipAsMain(clip)}
                              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
                            >
                              <Scissors className="h-3 w-3" />
                              <span>Open as Main</span>
                            </button>
                          )}
                          {!clip.hasAudio && onSyncAutoClipAudio && (
                            <button
                              type="button"
                              disabled={isSyncing}
                              onClick={() => handleSyncClick(clip.id)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-50 px-2 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              {isSyncing ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Volume2 className="h-3 w-3" />
                              )}
                              <span>Sync Audio</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-[11px] text-[#6E6E73]">
                          {clip.status === 'processing' || clip.status === 'queued'
                            ? 'Processing clip...'
                            : clip.error || 'Clip unavailable'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'project' && (
        <>
      {/* Header + Upload CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white p-3">
        <div>
          <h3 className="font-ui text-xs font-bold text-[#1D1D1F]">Project Media</h3>
          <p className="text-[11px] text-[#6E6E73]">
            Upload extra videos or images and layer them below your main clip.
          </p>
        </div>

        <button
          type="button"
          disabled={uploading}
          data-testid="media-upload-btn"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-55 cursor-pointer"
        >
          {uploading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{uploadLabel || 'Uploading...'}</span>
            </>
          ) : (
            <>
              <Upload className="h-3.5 w-3.5" />
              <span>Add video / image</span>
            </>
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_MEDIA}
          onChange={handleFileChange}
          aria-label="Upload additional video or image"
          className="hidden"
        />
      </div>

      {uploadError && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-xs font-medium text-[#DC2626]"
        >
          {uploadError}
        </p>
      )}

      {/* Uploaded Project Media Grid */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {assets.map((asset) => (
          <div
            key={asset.id}
            data-testid={`media-asset-${asset.id}`}
            className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-2.5"
          >
            {/* Thumbnail */}
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#111214] flex items-center justify-center">
              {asset.kind === 'image' ? (
                <img
                  src={asset.url}
                  alt={asset.title}
                  className="h-full w-full object-cover"
                />
              ) : asset.thumbnailUrl ? (
                <img
                  src={asset.thumbnailUrl}
                  alt={asset.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Film className="h-5 w-5 text-white/70" />
              )}
              <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 py-[1px] text-[9px] font-semibold uppercase text-white">
                {asset.kind === 'image' ? 'IMG' : 'VID'}
              </span>
            </div>

            {/* Info & Actions */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-semibold text-[#1D1D1F]">{asset.title}</p>
                {asset.isPrimary && (
                  <span className="shrink-0 text-[10px] font-semibold text-[#0071E3]">
                    Main
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-mono-tabular text-[10.5px] text-[#6E6E73]">
                {asset.kind === 'video' && asset.duration
                  ? formatTimecode(asset.duration, false)
                  : 'Image · 4s default'}
                {asset.naturalWidth && asset.naturalHeight
                  ? ` · ${asset.naturalWidth}×${asset.naturalHeight}`
                  : ''}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid={`media-add-track-${asset.id}`}
                  onClick={() => onAddAssetToTrack(asset, 'at-playhead')}
                  className="inline-flex h-6 items-center gap-1 rounded-lg bg-[#F5F5F7] px-2 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-[#0071E3] hover:text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Insert at playhead</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddAssetToTrack(asset, 'append')}
                  className="inline-flex h-6 items-center gap-1 rounded-lg bg-[#F5F5F7] px-2 text-[10.5px] font-semibold text-[#6E6E73] hover:bg-[#E8E8ED] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                >
                  <Layers className="h-3 w-3" />
                  <span>Append</span>
                </button>
                {!asset.isPrimary && (
                  <button
                    type="button"
                    onClick={() => onRemoveAsset(asset.id)}
                    aria-label={`Remove ${asset.title} from project`}
                    className="ml-auto flex h-6 w-6 items-center justify-center rounded-lg text-[#86868B] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Selected Overlay Media Layer Inspector */}
      {activeOverlay && (
        <div
          data-testid="overlay-media-inspector"
          className="rounded-2xl border border-black/[0.08] bg-white p-3 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {activeOverlay.kind === 'image' ? (
                <ImageIcon className="h-4 w-4 shrink-0 text-[#0A84FF]" />
              ) : (
                <Film className="h-4 w-4 shrink-0 text-[#0A84FF]" />
              )}
              <span className="truncate text-xs font-bold text-[#1D1D1F]">
                Timeline Layer: {activeOverlay.title}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {overlayClips.length > 1 && (
                <select
                  value={activeOverlay.id}
                  onChange={(e) => onSelectOverlay(e.target.value)}
                  aria-label="Select overlay clip"
                  className="h-7 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 text-[11px] font-medium"
                >
                  {overlayClips.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      #{idx + 1} {c.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => onDeleteOverlay(activeOverlay.id)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-black/[0.08] text-[#6E6E73] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                title="Remove from timeline"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Layout Mode & Audio */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-[#F5F5F7] p-1">
              <button
                type="button"
                onClick={() => onUpdateOverlay(activeOverlay.id, { fitMode: 'pip' })}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeOverlay.fitMode === 'pip'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73]'
                }`}
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                <span>Floating PiP</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateOverlay(activeOverlay.id, { fitMode: 'cover' })}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeOverlay.fitMode === 'cover'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73]'
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Full Frame</span>
              </button>
            </div>

            {activeOverlay.fitMode === 'pip' && (
              <>
                <button
                  type="button"
                  data-testid="overlay-lock-aspect-btn"
                  aria-pressed={activeLocked}
                  onClick={() => {
                    const nextLocked = !activeLocked;
                    if (nextLocked) {
                      const snapped = resizeOverlayWidth(
                        { ...activeOverlay, lockAspect: true },
                        activeOverlay.widthPct,
                        stageRatio
                      );
                      onUpdateOverlay(activeOverlay.id, { lockAspect: true, ...snapped });
                    } else {
                      onUpdateOverlay(activeOverlay.id, {
                        lockAspect: false,
                        heightPct: activeHeightPct,
                      });
                    }
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeLocked
                      ? 'border-[#0071E3]/35 bg-[#0071E3]/10 text-[#0071E3]'
                      : 'border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73]'
                  }`}
                >
                  {activeLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  <span>{activeLocked ? 'Ratio Locked' : 'Free Size'}</span>
                </button>

                <button
                  type="button"
                  data-testid="overlay-reset-ratio-btn"
                  onClick={() => {
                    const nativeBox = computeInitialOverlayBox(
                      activeOverlay.naturalWidth,
                      activeOverlay.naturalHeight,
                      stageRatio,
                      56
                    );
                    onUpdateOverlay(activeOverlay.id, {
                      ...nativeBox,
                      lockAspect: true,
                    });
                  }}
                  title="Reset to native resolution ratio"
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Native</span>
                </button>

                <span
                  data-testid="overlay-resolution-badge"
                  className="ml-auto rounded-lg bg-[#F5F5F7] px-2 py-1 font-mono-tabular text-[10.5px] font-semibold text-[#6E6E73]"
                >
                  {activeOverlay.naturalWidth && activeOverlay.naturalHeight
                    ? `${activeOverlay.naturalWidth}×${activeOverlay.naturalHeight} · ${formatAspectRatioLabel(
                        activeOverlay.naturalWidth,
                        activeOverlay.naturalHeight
                      )}`
                    : formatAspectRatioLabel(activeOverlay.naturalWidth, activeOverlay.naturalHeight)}
                </span>
              </>
            )}

            {activeOverlay.kind === 'video' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateOverlay(activeOverlay.id, { muted: !activeOverlay.muted })
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold cursor-pointer ${
                  activeOverlay.muted
                    ? 'border-red-500/30 bg-red-500/10 text-[#DC2626]'
                    : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                {activeOverlay.muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span>{activeOverlay.muted ? 'Muted' : 'Audio ON'}</span>
              </button>
            )}
          </div>

          {/* Resolution-aware Size, Width & Height Sliders */}
          {activeOverlay.fitMode === 'pip' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
                <span className="flex justify-between">
                  <span>Size</span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    {activeUniformSizePct}%
                  </span>
                </span>
                <input
                  type="range"
                  data-testid="overlay-size-slider"
                  min={12}
                  max={100}
                  value={activeUniformSizePct}
                  onChange={(e) => {
                    const nextBox = scaleOverlayUniform(
                      activeOverlay,
                      Number(e.target.value),
                      stageRatio
                    );
                    onUpdateOverlay(activeOverlay.id, nextBox);
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
                <span className="flex justify-between">
                  <span>Width</span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    {Math.round(activeOverlay.widthPct)}%
                  </span>
                </span>
                <input
                  type="range"
                  data-testid="overlay-width-slider"
                  min={10}
                  max={100}
                  value={Math.round(activeOverlay.widthPct)}
                  onChange={(e) => {
                    const nextBox = resizeOverlayWidth(
                      activeOverlay,
                      Number(e.target.value),
                      stageRatio
                    );
                    onUpdateOverlay(activeOverlay.id, nextBox);
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
                <span className="flex justify-between">
                  <span>Height</span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    {Math.round(activeHeightPct)}%
                  </span>
                </span>
                <input
                  type="range"
                  data-testid="overlay-height-slider"
                  min={10}
                  max={100}
                  value={Math.round(activeHeightPct)}
                  onChange={(e) => {
                    const nextBox = resizeOverlayHeight(
                      activeOverlay,
                      Number(e.target.value),
                      stageRatio
                    );
                    onUpdateOverlay(activeOverlay.id, nextBox);
                  }}
                />
              </label>
            </div>
          )}

          {/* Opacity & Corners Sliders */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
              <span className="flex justify-between">
                <span>Opacity</span>
                <span className="font-mono-tabular text-[#1D1D1F]">
                  {Math.round(activeOverlay.opacity * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(activeOverlay.opacity * 100)}
                onChange={(e) =>
                  onUpdateOverlay(activeOverlay.id, { opacity: Number(e.target.value) / 100 })
                }
              />
            </label>

            {activeOverlay.fitMode === 'pip' && (
              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
                <span className="flex justify-between">
                  <span>Corners</span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    {activeOverlay.borderRadius}px
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={activeOverlay.borderRadius}
                  onChange={(e) =>
                    onUpdateOverlay(activeOverlay.id, { borderRadius: Number(e.target.value) })
                  }
                />
              </label>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};

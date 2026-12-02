import React, { useRef } from 'react';
import {
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  PictureInPicture2,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { OverlayMediaClip, ProjectMediaAsset } from '../types/studio';
import { formatTimecode } from '../utils/youtube';

interface MediaLibraryPanelProps {
  assets: ProjectMediaAsset[];
  overlayClips: OverlayMediaClip[];
  selectedOverlayId: string | null;
  uploading: boolean;
  uploadLabel: string | null;
  uploadError: string | null;
  onUploadMediaFile: (file: File) => Promise<void>;
  onAddAssetToTrack: (asset: ProjectMediaAsset, mode: 'at-playhead' | 'append') => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayMediaClip>) => void;
  onDeleteOverlay: (id: string) => void;
  onRemoveAsset: (assetId: string) => void;
}

const ACCEPTED_MEDIA =
  'video/*,image/*,.mp4,.mov,.webm,.mkv,.png,.jpg,.jpeg,.webp,.gif';

export const MediaLibraryPanel: React.FC<MediaLibraryPanelProps> = ({
  assets,
  overlayClips,
  selectedOverlayId,
  uploading,
  uploadLabel,
  uploadError,
  onUploadMediaFile,
  onAddAssetToTrack,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onRemoveAsset,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeOverlay =
    overlayClips.find((c) => c.id === selectedOverlayId) ?? overlayClips[0] ?? null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      e.target.value = '';
      void onUploadMediaFile(file);
    }
  };

  return (
    <div data-testid="media-library-panel" className="flex flex-col gap-3">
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

          {/* Sliders */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {activeOverlay.fitMode === 'pip' && (
              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#6E6E73]">
                <span className="flex justify-between">
                  <span>Size</span>
                  <span className="font-mono-tabular text-[#1D1D1F]">
                    {Math.round(activeOverlay.widthPct)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={18}
                  max={96}
                  value={activeOverlay.widthPct}
                  onChange={(e) =>
                    onUpdateOverlay(activeOverlay.id, { widthPct: Number(e.target.value) })
                  }
                />
              </label>
            )}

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
    </div>
  );
};

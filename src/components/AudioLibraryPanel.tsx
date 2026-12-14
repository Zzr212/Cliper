import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Link2,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioLibraryItem, TimelineAudioClip } from '../types/studio';
import { formatTimecode } from '../utils/youtube';

export interface CustomAudioAsset {
  id: string;
  sourceId: string;
  title: string;
  duration: number;
  url: string;
}

interface AudioLibraryPanelProps {
  libraryItems: AudioLibraryItem[];
  libraryLoading: boolean;
  libraryError: string | null;
  onRetryLoadLibrary: () => void;
  customAudioAssets: CustomAudioAsset[];
  uploading: boolean;
  uploadError: string | null;
  onUploadAudioFile: (file: File) => Promise<void>;
  onImportYouTubeAudio?: (params: {
    url: string;
    startSec?: number;
    durationSec?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  ytAudioImporting?: boolean;
  audioClips: TimelineAudioClip[];
  selectedAudioClipId: string | null;
  totalDuration: number;
  currentTime: number;
  onSelectAudioClip: (id: string | null) => void;
  onAddLibraryTrack: (item: AudioLibraryItem, mode: 'at-playhead' | 'full') => void;
  onAddCustomAudio: (asset: CustomAudioAsset, mode: 'at-playhead' | 'full') => void;
  onUpdateAudioClip: (id: string, patch: Partial<TimelineAudioClip>) => void;
  onDeleteAudioClip: (id: string) => void;
}

type AudioSubTab = 'music' | 'sfx' | 'import';

const ACCEPTED_AUDIO_TYPES = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,.opus';

export const AudioLibraryPanel: React.FC<AudioLibraryPanelProps> = ({
  libraryItems,
  libraryLoading,
  libraryError,
  onRetryLoadLibrary,
  customAudioAssets,
  uploading,
  uploadError,
  onUploadAudioFile,
  onImportYouTubeAudio,
  ytAudioImporting = false,
  audioClips,
  selectedAudioClipId,
  totalDuration,
  currentTime,
  onSelectAudioClip,
  onAddLibraryTrack,
  onAddCustomAudio,
  onUpdateAudioClip,
  onDeleteAudioClip,
}) => {
  const [subTab, setSubTab] = useState<AudioSubTab>('music');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [ytAudioUrl, setYtAudioUrl] = useState('');
  const [ytStartSec, setYtStartSec] = useState('0');
  const [ytDurationSec, setYtDurationSec] = useState('60');
  const [ytLocalError, setYtLocalError] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedClip =
    audioClips.find((c) => c.id === selectedAudioClipId) ?? audioClips[0] ?? null;

  useEffect(() => {
    setSelectedGenre('All');
  }, [subTab]);

  // Clean up preview audio element on unmount
  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
        previewAudioRef.current = null;
      }
    };
  }, []);

  const togglePreview = (id: string, url: string) => {
    if (previewId === id) {
      previewAudioRef.current?.pause();
      setPreviewId(null);
      return;
    }
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;
    audio.pause();
    audio.src = url;
    audio.currentTime = 0;
    audio.onended = () => setPreviewId(null);
    audio.onerror = () => setPreviewId(null);
    setPreviewId(id);
    void audio.play().catch(() => {
      setPreviewId(null);
    });
  };

  const activeCatalogKind = subTab === 'sfx' ? 'sfx' : 'music';

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const item of libraryItems) {
      if (item.kind === activeCatalogKind) set.add(item.genre);
    }
    return ['All', ...Array.from(set)];
  }, [libraryItems, activeCatalogKind]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (item.kind !== activeCatalogKind) return false;
      if (selectedGenre !== 'All' && item.genre !== selectedGenre) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.genre.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [libraryItems, activeCatalogKind, selectedGenre, searchQuery]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void onUploadAudioFile(file);
    }
  };

  const musicCount = useMemo(
    () => libraryItems.filter((item) => item.kind === 'music').length,
    [libraryItems]
  );
  const sfxCount = useMemo(
    () => libraryItems.filter((item) => item.kind === 'sfx').length,
    [libraryItems]
  );

  return (
    <div data-testid="audio-library-panel" className="flex flex-col gap-3">
      {/* Header + Mode Switcher + Quick Import */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white p-2.5">
        <div className="inline-flex items-center rounded-xl bg-[#F5F5F7] p-1">
          <button
            type="button"
            data-testid="audio-subtab-music"
            onClick={() => setSubTab('music')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'music' ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73]'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>Music &amp; Melodies</span>
            {musicCount > 0 && (
              <span className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#1D1D1F]">
                {musicCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="audio-subtab-sfx"
            onClick={() => setSubTab('sfx')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'sfx' ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Sound Effects</span>
            {sfxCount > 0 && (
              <span className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#1D1D1F]">
                {sfxCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="audio-subtab-import"
            onClick={() => setSubTab('import')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'import' ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import &amp; YouTube</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[11px] font-medium text-[#6E6E73]">
            Playhead: {formatTimecode(currentTime)} · {audioClips.length} track
            {audioClips.length === 1 ? '' : 's'}
          </span>
          {onImportYouTubeAudio && (
            <button
              type="button"
              data-testid="quick-yt-audio-btn"
              onClick={() => setSubTab('import')}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-[#0071E3]" />
              <span>YouTube Audio</span>
            </button>
          )}
          <button
            type="button"
            data-testid="quick-import-audio-btn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'Importing...' : 'Import MP3 / WAV'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_AUDIO_TYPES}
            onChange={handleFileChange}
            aria-label="Import custom audio file"
            className="hidden"
          />
        </div>
      </div>

      {uploadError && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-xs font-medium text-[#DC2626]"
        >
          {uploadError}
        </p>
      )}

      {/* Selected Timeline Audio Clip Inspector */}
      {selectedClip && (
        <div
          data-testid="selected-audio-clip-inspector"
          className="rounded-2xl border border-[#0071E3]/25 bg-white p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/[0.06]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                <Music className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#1D1D1F]">{selectedClip.title}</p>
                <p className="font-mono-tabular text-[10px] text-[#6E6E73]">
                  {formatTimecode(selectedClip.start)} – {formatTimecode(selectedClip.end)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {audioClips.length > 1 && (
                <select
                  aria-label="Select audio track item"
                  value={selectedClip.id}
                  onChange={(e) => onSelectAudioClip(e.target.value)}
                  className="h-7 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2 text-[11px] font-medium text-[#1D1D1F]"
                >
                  {audioClips.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      #{idx + 1} · {c.title}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => onUpdateAudioClip(selectedClip.id, { loop: !selectedClip.loop })}
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer ${
                  selectedClip.loop
                    ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                    : 'border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73]'
                }`}
                title="Loop audio for the duration of clip"
              >
                <Repeat className="h-3 w-3" />
                <span>Loop</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateAudioClip(selectedClip.id, { muted: !selectedClip.muted })}
                aria-label={selectedClip.muted ? 'Unmute audio clip' : 'Mute audio clip'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer ${
                  selectedClip.muted
                    ? 'border-red-500/35 bg-red-500/10 text-[#DC2626]'
                    : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                {selectedClip.muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                data-testid="delete-audio-clip-btn"
                onClick={() => onDeleteAudioClip(selectedClip.id)}
                aria-label="Remove audio clip"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-black/[0.08] bg-[#F5F5F7] text-[#DC2626] hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="flex justify-between font-medium text-[#6E6E73]">
                <span>Volume</span>
                <span className="font-mono-tabular text-[#1D1D1F]">{selectedClip.volume}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={150}
                step={5}
                value={selectedClip.volume}
                onChange={(e) =>
                  onUpdateAudioClip(selectedClip.id, { volume: Number(e.target.value) })
                }
                className="accent-[#0071E3]"
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="flex justify-between font-medium text-[#6E6E73]">
                <span>Fade In</span>
                <span className="font-mono-tabular text-[#1D1D1F]">
                  {selectedClip.fadeInSec.toFixed(1)}s
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.2}
                value={selectedClip.fadeInSec}
                onChange={(e) =>
                  onUpdateAudioClip(selectedClip.id, { fadeInSec: Number(e.target.value) })
                }
                className="accent-[#0071E3]"
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="flex justify-between font-medium text-[#6E6E73]">
                <span>Fade Out</span>
                <span className="font-mono-tabular text-[#1D1D1F]">
                  {selectedClip.fadeOutSec.toFixed(1)}s
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.2}
                value={selectedClip.fadeOutSec}
                onChange={(e) =>
                  onUpdateAudioClip(selectedClip.id, { fadeOutSec: Number(e.target.value) })
                }
                className="accent-[#0071E3]"
              />
            </label>

            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() =>
                  onUpdateAudioClip(selectedClip.id, {
                    start: 0,
                    end: Math.round(totalDuration * 100) / 100,
                  })
                }
                className="h-7 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
              >
                Span Full Video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Audio & YouTube Audio-Only Extractor View */}
      {subTab === 'import' ? (
        <div className="flex flex-col gap-3">
          {onImportYouTubeAudio && (
            <form
              data-testid="youtube-audio-import-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setYtLocalError(null);
                const cleanUrl = ytAudioUrl.trim();
                if (!cleanUrl) {
                  setYtLocalError('Paste a YouTube link to extract its audio track.');
                  return;
                }
                const startVal = Math.max(0, Number(ytStartSec) || 0);
                const durVal = Math.max(5, Math.min(240, Number(ytDurationSec) || 60));
                const res = await onImportYouTubeAudio({
                  url: cleanUrl,
                  startSec: startVal,
                  durationSec: durVal,
                });
                if (res.ok) {
                  setYtAudioUrl('');
                } else if (res.error) {
                  setYtLocalError(res.error);
                }
              }}
              className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                    <Link2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[#1D1D1F]">
                      Extract Audio Only from YouTube Link
                    </p>
                    <p className="text-[11px] text-[#6E6E73]">
                      Pull a song, beat, speech, or sound effect directly onto your audio track
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <input
                  type="url"
                  data-testid="youtube-audio-url-input"
                  value={ytAudioUrl}
                  onChange={(e) => {
                    setYtAudioUrl(e.target.value);
                    if (ytLocalError) setYtLocalError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                  disabled={ytAudioImporting}
                  className="h-9 w-full rounded-xl border border-black/[0.12] bg-[#F9F9FB] px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="flex items-center gap-1 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-2.5 h-9 text-[11px] text-[#6E6E73]">
                    <span>Start</span>
                    <input
                      type="number"
                      min={0}
                      max={7200}
                      step={1}
                      aria-label="YouTube audio start seconds"
                      value={ytStartSec}
                      onChange={(e) => setYtStartSec(e.target.value)}
                      className="w-10 bg-transparent font-mono-tabular font-semibold text-[#1D1D1F] focus:outline-none"
                    />
                    <span>s</span>
                  </label>
                  <label className="flex items-center gap-1 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-2.5 h-9 text-[11px] text-[#6E6E73]">
                    <span>Len</span>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      step={5}
                      aria-label="YouTube audio duration seconds"
                      value={ytDurationSec}
                      onChange={(e) => setYtDurationSec(e.target.value)}
                      className="w-10 bg-transparent font-mono-tabular font-semibold text-[#1D1D1F] focus:outline-none"
                    />
                    <span>s</span>
                  </label>
                  <button
                    type="submit"
                    data-testid="youtube-audio-extract-btn"
                    disabled={ytAudioImporting}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] px-3 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-55 cursor-pointer whitespace-nowrap"
                  >
                    {ytAudioImporting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Extracting...</span>
                      </>
                    ) : (
                      <>
                        <Music className="h-3.5 w-3.5" />
                        <span>Extract Audio</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {ytLocalError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3 py-1.5 text-[11px] font-medium text-[#DC2626]"
                >
                  {ytLocalError}
                </p>
              )}
            </form>
          )}

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-black/[0.18] bg-white py-6 px-4 text-center hover:border-[#0071E3] hover:bg-[#0071E3]/[0.02] transition-colors cursor-pointer disabled:opacity-50"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#1D1D1F]">
                {uploading ? 'Uploading & converting audio...' : 'Import your own melody, beat, or voiceover'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                Supports MP3, WAV, M4A, AAC, OGG, FLAC, and WebM up to 45 MB
              </p>
            </div>
          </button>

          {customAudioAssets.length > 0 && (
            <div className="rounded-2xl border border-black/[0.08] bg-white divide-y divide-black/[0.06]">
              {customAudioAssets.map((asset) => {
                const isPreviewing = previewId === asset.id;
                return (
                  <div
                    key={asset.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => togglePreview(asset.id, asset.url)}
                        aria-label={isPreviewing ? `Pause ${asset.title}` : `Preview ${asset.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#0071E3] hover:text-white transition-colors cursor-pointer"
                      >
                        {isPreviewing ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5 ml-0.5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#1D1D1F]">{asset.title}</p>
                        <p className="font-mono-tabular text-[10px] text-[#6E6E73]">
                          Custom Import · {formatTimecode(asset.duration, false)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddCustomAudio(asset, 'at-playhead')}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>At Playhead</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddCustomAudio(asset, 'full')}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#0071E3] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
                      >
                        <span>Full Clip</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Built-in Royalty-Free Music & SFX Catalog */
        <div className="flex flex-col gap-2.5">
          {/* Search + Genre Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  subTab === 'sfx'
                    ? 'Search whoosh, riser, pop, vinyl...'
                    : 'Search lofi, phonk, cinematic, ambient...'
                }
                className="h-8 w-full rounded-xl border border-black/[0.08] bg-white pl-8 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto apple-scroll">
              {genres.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedGenre(g)}
                  className={`h-8 shrink-0 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    selectedGenre === g
                      ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                      : 'border-black/[0.08] bg-white text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {libraryLoading ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-6 text-center text-xs text-[#6E6E73]">
              Loading free studio audio library...
            </div>
          ) : libraryError ? (
            <div className="flex items-center justify-between rounded-2xl border border-red-500/20 bg-white p-4 text-xs text-[#DC2626]">
              <span>{libraryError}</span>
              <button
                type="button"
                onClick={onRetryLoadLibrary}
                className="rounded-lg bg-[#1D1D1F] px-3 py-1.5 font-semibold text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredItems.map((item) => {
                const isPreviewing = previewId === item.id;
                const alreadyAdded = audioClips.some((c) => c.sourceId === `lib:${item.id}`);
                return (
                  <div
                    key={item.id}
                    data-testid={`audio-lib-card-${item.id}`}
                    className="flex items-center justify-between gap-2.5 rounded-2xl border border-black/[0.08] bg-white p-2.5 hover:border-black/[0.16] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        data-testid={`audio-preview-${item.id}`}
                        onClick={() => togglePreview(item.id, item.url)}
                        aria-label={isPreviewing ? `Pause ${item.title}` : `Preview ${item.title}`}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                          isPreviewing
                            ? 'bg-[#0071E3] text-white'
                            : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#0071E3]/15 hover:text-[#0071E3]'
                        }`}
                      >
                        {isPreviewing ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5 ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-bold text-[#1D1D1F]">{item.title}</p>
                          {alreadyAdded && (
                            <Check className="h-3 w-3 shrink-0 text-[#248A3D]" />
                          )}
                        </div>
                        <p className="truncate text-[10.5px] text-[#6E6E73]">
                          {item.genre} ·{' '}
                          <span className="font-mono-tabular">
                            {item.durationSec.toFixed(1)}s
                          </span>
                          {item.bpm ? (
                            <span className="font-mono-tabular"> · {item.bpm} BPM</span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`audio-add-playhead-${item.id}`}
                        onClick={() => onAddLibraryTrack(item, 'at-playhead')}
                        title="Add starting at playhead"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add</span>
                      </button>
                      {item.kind === 'music' && (
                        <button
                          type="button"
                          data-testid={`audio-add-full-${item.id}`}
                          onClick={() => onAddLibraryTrack(item, 'full')}
                          title="Loop across the entire video"
                          className="inline-flex h-7 items-center rounded-lg bg-[#0071E3] px-2 text-[10.5px] font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
                        >
                          Full
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredItems.length === 0 && (
                <p className="col-span-full rounded-2xl border border-black/[0.08] bg-white p-5 text-center text-xs text-[#6E6E73]">
                  No tracks matched your filter.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

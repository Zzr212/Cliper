import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileText,
  Loader2,
  Mic,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import type {
  CaptionSegment,
  TimelineAudioClip,
  VoiceOverEngineMode,
  VoiceOverPreset,
} from '../types/studio';
import {
  VOICE_OVER_PRESETS,
  buildSyncedCaptionsFromVoiceOver,
  computeVoiceOverWordTimings,
  getVoiceOverPresetById,
} from '../utils/voiceOverEngine';

interface VoiceOverPanelProps {
  segments: CaptionSegment[];
  currentTime: number;
  totalTimelineDuration: number;
  onAddVoiceOverAudioClip: (clip: TimelineAudioClip) => void;
  onReplaceOrSyncCaptions: (segments: CaptionSegment[]) => void;
}

const STARTER_SCRIPTS: Array<{ label: string; text: string }> = [
  {
    label: 'Viral Hook',
    text: 'Stop scrolling! Here is how you can turn any raw clip into a viral short video in just three seconds.',
  },
  {
    label: 'Motivation',
    text: 'Discipline is the bridge between your goals and your results. Every single day is a fresh chance to level up.',
  },
  {
    label: 'Storytelling',
    text: 'Nobody talks about this secret editing trick, yet top creators use it in every single short video.',
  },
  {
    label: 'Tech Review',
    text: 'This studio tool automatically syncs titles, neural voice over, and visual effects with millisecond precision.',
  },
];

export const VoiceOverPanel: React.FC<VoiceOverPanelProps> = ({
  segments,
  currentTime,
  totalTimelineDuration,
  onAddVoiceOverAudioClip,
  onReplaceOrSyncCaptions,
}) => {
  const [scriptText, setScriptText] = useState<string>(() => {
    if (segments.length > 0) {
      return segments.map((s) => s.text).join(' ');
    }
    return STARTER_SCRIPTS[0].text;
  });

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('vo-adam-us');
  const [engineMode, setEngineMode] = useState<VoiceOverEngineMode>('neural-hd');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [langFilter, setLangFilter] = useState<'all' | 'english' | 'balkan' | 'other'>('all');

  const [speed, setSpeed] = useState<number>(1.0);
  const [pitchShiftPct, setPitchShiftPct] = useState<number>(0);
  const [volume, setVolume] = useState<number>(110);
  const [placementMode, setPlacementMode] = useState<'start' | 'playhead'>('start');
  const [autoSyncTitles, setAutoSyncTitles] = useState<boolean>(true);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastGeneratedAudio, setLastGeneratedAudio] = useState<{
    url: string;
    voiceName: string;
    durationSec: number;
    engine: VoiceOverEngineMode;
  } | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);

  const selectedVoice = useMemo(
    () => getVoiceOverPresetById(selectedVoiceId),
    [selectedVoiceId]
  );

  const filteredVoices = useMemo(() => {
    return VOICE_OVER_PRESETS.filter((v) => {
      if (genderFilter !== 'all' && v.gender !== genderFilter) return false;
      if (langFilter === 'balkan' && !v.language.includes('Balkan')) return false;
      if (langFilter === 'english' && !v.language.includes('English')) return false;
      if (
        langFilter === 'other' &&
        (v.language.includes('Balkan') || v.language.includes('English'))
      ) {
        return false;
      }
      return true;
    });
  }, [genderFilter, langFilter]);

  const scriptMetrics = useMemo(() => {
    const timings = computeVoiceOverWordTimings(scriptText, speed);
    return {
      wordCount: timings.words.length,
      charCount: scriptText.trim().length,
      estimatedDurationSec: timings.totalDurationSec,
    };
  }, [scriptText, speed]);

  const stopPreview = () => {
    if (previewAbortRef.current) {
      previewAbortRef.current.abort();
      previewAbortRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current = null;
    }
    setLoadingPreviewId(null);
    setPreviewingVoiceId(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const handlePreviewVoice = async (preset: VoiceOverPreset) => {
    if (previewingVoiceId === preset.id || loadingPreviewId === preset.id) {
      stopPreview();
      return;
    }

    stopPreview();
    setErrorMessage(null);
    setLoadingPreviewId(preset.id);

    const controller = new AbortController();
    previewAbortRef.current = controller;

    const trimmedScript = scriptText.trim();
    const previewText =
      trimmedScript.length >= 6 ? trimmedScript.slice(0, 180) : preset.previewSampleText;

    try {
      const res = await fetch('/api/voiceover/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          scriptText: previewText,
          voiceId: preset.id,
          speed,
          pitchShiftPct,
          engine: engineMode,
          preview: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.audioUrl) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : 'Could not load voice preview. Please try again.'
        );
      }

      if (controller.signal.aborted) return;

      const audio = new Audio(data.audioUrl);
      audio.volume = Math.max(0.1, Math.min(1, volume / 120));
      previewAudioRef.current = audio;

      audio.onended = () => {
        setPreviewingVoiceId((curr) => (curr === preset.id ? null : curr));
      };
      audio.onerror = () => {
        setPreviewingVoiceId(null);
        setErrorMessage('Audio preview could not be played in this browser.');
      };

      setLoadingPreviewId(null);
      setPreviewingVoiceId(preset.id);
      await audio.play();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setLoadingPreviewId(null);
      setPreviewingVoiceId(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to play voice preview.'
      );
    }
  };

  const handleImportFromCaptions = () => {
    setErrorMessage(null);
    if (segments.length === 0) {
      setStatusMessage(
        'No active titles yet — pick a starter template or type your own script.'
      );
      return;
    }
    const combined = segments.map((s) => s.text).join(' ');
    setScriptText(combined);
    setStatusMessage(`Imported script from ${segments.length} caption segments.`);
  };

  const handleGenerateAndAdd = async () => {
    const cleanScript = scriptText.trim();
    if (!cleanScript) {
      setErrorMessage('Enter a script for the voice to narrate.');
      return;
    }

    setIsGenerating(true);
    setStatusMessage(null);
    setErrorMessage(null);
    stopPreview();

    const startOffset =
      placementMode === 'playhead'
        ? Math.max(
            0,
            Math.min(
              Math.max(0, totalTimelineDuration - 0.5),
              Math.round(currentTime * 100) / 100
            )
          )
        : 0;

    try {
      const res = await fetch('/api/voiceover/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scriptText: cleanScript,
          voiceId: selectedVoice.id,
          speed,
          pitchShiftPct,
          engine: engineMode,
          preview: false,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.audioUrl || !data.sourceId) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : 'Neural voice generation failed. Please try again.'
        );
      }

      const realDurationSec =
        typeof data.durationSec === 'number' && data.durationSec > 0.2
          ? data.durationSec
          : scriptMetrics.estimatedDurationSec;
      const usedEngine: VoiceOverEngineMode =
        data.engine === 'gemini' ? 'gemini' : 'neural-hd';

      const endSec = Math.round((startOffset + realDurationSec) * 100) / 100;
      const newAudioClip: TimelineAudioClip = {
        id: `vo-clip-${Date.now()}`,
        sourceId: String(data.sourceId),
        kind: 'custom',
        title: `VO: ${selectedVoice.name.split('—')[0].trim()}`,
        genre: `Voice Over (${selectedVoice.gender === 'male' ? 'Male' : 'Female'})`,
        url: String(data.audioUrl),
        start: startOffset,
        end: endSec,
        sourceOffset: 0,
        sourceDuration: realDurationSec,
        volume,
        muted: false,
        loop: false,
        fadeInSec: 0.04,
        fadeOutSec: 0.08,
      };

      onAddVoiceOverAudioClip(newAudioClip);

      if (autoSyncTitles) {
        const synced = buildSyncedCaptionsFromVoiceOver(
          cleanScript,
          startOffset,
          speed,
          5,
          realDurationSec
        );
        if (synced.segments.length > 0) {
          onReplaceOrSyncCaptions(synced.segments);
        }
      }

      setLastGeneratedAudio({
        url: String(data.audioUrl),
        voiceName: selectedVoice.name,
        durationSec: realDurationSec,
        engine: usedEngine,
      });

      const engineBadge =
        usedEngine === 'gemini' ? 'Gemini AI Neural' : 'HD Native Neural';
      const extraNote = data.fallbackNotice ? ` (${data.fallbackNotice})` : '';
      setStatusMessage(
        `${selectedVoice.name} [${engineBadge}] generated (${realDurationSec.toFixed(1)}s) and added to timeline${
          autoSyncTitles ? ' with synced titles!' : '!'
        }${extraNote}`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to generate Voice Over audio.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-3" data-testid="voiceover-studio-panel">
      {/* Header & Script Card */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3 sm:p-3.5 shadow-2xs">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3] border border-[#0071E3]/20">
              <Mic className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-[13px] font-bold text-[#1D1D1F] tracking-tight">
                Neural Voice Over Studio (24 Voices)
              </h3>
              <p className="truncate text-[11px] text-[#6E6E73]">
                Studio-grade neural narration · English, Balkan, DE & ES
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 sm:justify-end">
            {/* Engine Mode Selector */}
            <div
              role="group"
              aria-label="Voice Over AI engine"
              className="grid flex-1 grid-cols-2 rounded-xl border border-black/[0.08] bg-[#F5F5F7] p-0.5 sm:inline-flex sm:flex-none"
            >
              <button
                type="button"
                onClick={() => setEngineMode('neural-hd')}
                data-testid="vo-engine-neural-hd"
                className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition cursor-pointer whitespace-nowrap ${
                  engineMode === 'neural-hd'
                    ? 'bg-[#1D1D1F] text-white shadow-2xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                HD Neural
              </button>
              <button
                type="button"
                onClick={() => setEngineMode('gemini')}
                data-testid="vo-engine-gemini"
                className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition cursor-pointer whitespace-nowrap ${
                  engineMode === 'gemini'
                    ? 'bg-[#0071E3] text-white shadow-2xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Gemini AI
              </button>
            </div>

            <button
              type="button"
              onClick={handleImportFromCaptions}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.06] transition cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#0071E3]" />
              <span className="hidden xs:inline">Import</span>
              <span>Titles ({segments.length})</span>
            </button>
          </div>
        </div>

        {/* Script textarea */}
        <div className="mt-2.5">
          <textarea
            value={scriptText}
            onChange={(e) => {
              setScriptText(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            rows={2}
            placeholder="Type your script for natural neural voice narration..."
            data-testid="voiceover-script-input"
            className="w-full rounded-xl border border-black/[0.12] bg-[#F9F9FB] px-3 py-2 text-[12px] font-medium text-[#1D1D1F] placeholder-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none leading-relaxed"
          />
          <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-[11px] text-[#6E6E73]">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 apple-scroll">
              <span className="shrink-0 text-[#86868B] font-semibold">Templates:</span>
              {STARTER_SCRIPTS.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setScriptText(tpl.text);
                    setErrorMessage(null);
                  }}
                  className="shrink-0 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 py-0.5 text-[10.5px] font-medium text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] transition whitespace-nowrap cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-end gap-1.5 font-mono text-[10.5px] font-semibold text-[#0071E3] shrink-0">
              <span>{scriptMetrics.wordCount} words</span>
              <span>•</span>
              <span>~{scriptMetrics.estimatedDurationSec.toFixed(1)}s est.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Mobile-Friendly Filter Bar for 24 Male & Female Voices */}
      <div className="flex flex-col gap-1.5 rounded-2xl border border-black/[0.08] bg-white p-2 sm:flex-row sm:items-center sm:justify-between sm:px-3">
        <div className="grid grid-cols-3 gap-1 sm:flex sm:items-center">
          {(
            [
              { id: 'all', label: 'All (24)' },
              { id: 'male', label: 'Male (12)' },
              { id: 'female', label: 'Female (12)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGenderFilter(tab.id)}
              data-testid={`vo-filter-${tab.id}`}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                genderFilter === tab.id
                  ? 'bg-[#1D1D1F] text-white shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.04]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto apple-scroll">
          {(
            [
              { id: 'all', label: 'All Languages' },
              { id: 'english', label: 'English' },
              { id: 'balkan', label: 'Balkan' },
              { id: 'other', label: 'DE / ES' },
            ] as const
          ).map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => setLangFilter(lang.id)}
              className={`shrink-0 rounded-xl px-2.5 py-1 text-[10.5px] font-semibold transition cursor-pointer whitespace-nowrap ${
                langFilter === lang.id
                  ? 'bg-[#0071E3]/10 text-[#0071E3] border border-[#0071E3]/25'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </div>

      {/* Voice Presets Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-52 sm:max-h-48 overflow-y-auto pr-0.5 apple-scroll">
        {filteredVoices.map((preset) => {
          const isSelected = preset.id === selectedVoiceId;
          const isLoading = loadingPreviewId === preset.id;
          const isPreviewing = previewingVoiceId === preset.id;
          return (
            <div
              key={preset.id}
              onClick={() => setSelectedVoiceId(preset.id)}
              data-testid={`voice-card-${preset.id}`}
              className={`group cursor-pointer rounded-2xl border p-2.5 transition flex flex-col justify-between gap-1.5 ${
                isSelected
                  ? 'border-[#0071E3] bg-[#0071E3]/[0.06] ring-1 ring-[#0071E3]/30'
                  : 'border-black/[0.08] bg-white hover:border-black/[0.18]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                        preset.gender === 'male'
                          ? 'bg-[#0071E3]/12 text-[#0071E3]'
                          : 'bg-pink-500/12 text-pink-600'
                      }`}
                    >
                      {preset.gender === 'male' ? 'MALE' : 'FEMALE'}
                    </span>
                    <span className="truncate text-[11.5px] font-bold text-[#1D1D1F]">
                      {preset.name}
                    </span>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" />}
                </div>
                <p className="mt-1 line-clamp-2 text-[10.5px] text-[#6E6E73] leading-snug">
                  {preset.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-black/[0.06]">
                <div className="flex items-center gap-1 min-w-0 text-[9.5px]">
                  <span className="truncate rounded-md bg-[#F5F5F7] px-1.5 py-0.5 font-semibold text-[#1D1D1F]">
                    {preset.language}
                  </span>
                  <span className="truncate rounded-md bg-[#F5F5F7] px-1.5 py-0.5 text-[#6E6E73]">
                    {preset.styleTag}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label={`Preview voice ${preset.name}`}
                  data-testid={`preview-voice-${preset.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handlePreviewVoice(preset);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                    isPreviewing
                      ? 'bg-amber-500 text-white'
                      : isLoading
                        ? 'bg-[#0071E3] text-white'
                        : 'bg-[#1D1D1F] text-white hover:bg-[#0071E3]'
                  }`}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-2.5 w-2.5 animate-spin" /> Loading...
                    </>
                  ) : isPreviewing ? (
                    <>
                      <Pause className="h-2.5 w-2.5" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-2.5 w-2.5" /> Preview
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pro Voice Parameters & Action Bar */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3 sm:p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#1D1D1F]">
          <Sliders className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" />
          <span className="truncate">Voice Settings ({selectedVoice.name})</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
          {/* Speed */}
          <div>
            <div className="flex justify-between text-[10.5px] font-medium text-[#6E6E73] mb-1">
              <span>Reading Speed</span>
              <span className="font-mono font-bold text-[#0071E3]">{speed.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(parseFloat(e.target.value))}
              className="w-full accent-[#0071E3]"
            />
          </div>

          {/* Pitch */}
          <div>
            <div className="flex justify-between text-[10.5px] font-medium text-[#6E6E73] mb-1">
              <span>Tone / Pitch</span>
              <span className="font-mono font-bold text-[#0071E3]">
                {pitchShiftPct > 0 ? `+${pitchShiftPct}%` : `${pitchShiftPct}%`}
              </span>
            </div>
            <input
              type="range"
              min={-20}
              max={20}
              step={2}
              value={pitchShiftPct}
              onChange={(e) => setPitchShiftPct(parseInt(e.target.value, 10))}
              className="w-full accent-[#0071E3]"
            />
          </div>

          {/* Volume */}
          <div>
            <div className="flex justify-between text-[10.5px] font-medium text-[#6E6E73] mb-1">
              <span className="inline-flex items-center gap-1">
                <Volume2 className="h-3 w-3 text-[#0071E3]" /> Voice Volume
              </span>
              <span className="font-mono font-bold text-[#0071E3]">{volume}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              step={5}
              value={volume}
              onChange={(e) => setVolume(parseInt(e.target.value, 10))}
              className="w-full accent-[#0071E3]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5 pt-2 border-t border-black/[0.06] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            {/* Placement */}
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-[#6E6E73] font-medium shrink-0">Place at:</span>
              <button
                type="button"
                onClick={() => setPlacementMode('start')}
                className={`flex-1 sm:flex-none rounded-lg px-2 py-1 font-semibold transition cursor-pointer whitespace-nowrap ${
                  placementMode === 'start'
                    ? 'bg-[#0071E3] text-white'
                    : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Start (0:00)
              </button>
              <button
                type="button"
                onClick={() => setPlacementMode('playhead')}
                className={`flex-1 sm:flex-none rounded-lg px-2 py-1 font-semibold transition cursor-pointer whitespace-nowrap ${
                  placementMode === 'playhead'
                    ? 'bg-[#0071E3] text-white'
                    : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Playhead ({currentTime.toFixed(1)}s)
              </button>
            </div>

            {/* Auto-sync titles toggle */}
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-[#1D1D1F]">
              <input
                type="checkbox"
                checked={autoSyncTitles}
                onChange={(e) => setAutoSyncTitles(e.target.checked)}
                className="rounded accent-[#0071E3]"
              />
              <span>Auto-sync Titles with voice</span>
            </label>
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => void handleGenerateAndAdd()}
            data-testid="generate-voiceover-btn"
            className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-4 text-[12px] font-bold text-white shadow-sm hover:bg-[#0077ED] disabled:opacity-60 transition cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>
              {isGenerating
                ? 'Generating Neural Voice...'
                : 'Generate Voice Over & Add'}
            </span>
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            data-testid="voiceover-error-msg"
            className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-[11.5px] font-semibold text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div
            data-testid="voiceover-status-msg"
            className="flex flex-col gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[11.5px] font-semibold text-emerald-900"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{statusMessage}</span>
            </div>
            {lastGeneratedAudio && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-500/20">
                <audio
                  controls
                  src={lastGeneratedAudio.url}
                  data-testid="voiceover-generated-audio"
                  className="h-8 flex-1 min-w-[200px]"
                />
                <span className="rounded-lg bg-white/80 px-2 py-1 font-mono text-[10px] text-emerald-800 border border-emerald-500/20">
                  {lastGeneratedAudio.durationSec.toFixed(1)}s · 44.1kHz Stereo WAV
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

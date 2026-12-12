import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Cpu,
  FileUp,
  KeyRound,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import type { CaptionSegment, TimeRange } from '../types/studio';
import { distributeWordTimings } from '../utils/captionTiming';
import { parseSrtOrVtt } from '../utils/localCaptions';
import { formatTimecode } from '../utils/youtube';

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface TranscriptPanelProps {
  segments: CaptionSegment[];
  onUpdateSegments: (next: CaptionSegment[]) => void;
  currentTime: number;
  timeRange: TimeRange;
  generating: boolean;
  error: string | null;
  engine?: 'ai' | 'local';
  onEngineChange?: (next: 'ai' | 'local') => void;
  hasGroqKeyConfigured?: boolean;
  hasUserGroqKey?: boolean;
  onOpenGroqKeyModal?: () => void;
  hasAiCaptions?: boolean;
  lastDetectedLanguage?: string | null;
  onLocalDetect: (opts: {
    pace: 'short' | 'medium' | 'sentence';
    language: string;
    scriptText: string;
    engine: 'ai' | 'local';
  }) => Promise<void>;
  onSeekTo: (time: number) => void;
  onRequestPlayFromStart?: () => void;
}

const SPEECH_LANGUAGES = [
  { code: 'auto', label: 'Auto-detect language' },
  { code: 'bs-BA', label: 'Bosnian' },
  { code: 'hr-HR', label: 'Croatian' },
  { code: 'sr-RS', label: 'Serbian' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'de-DE', label: 'German' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'it-IT', label: 'Italian' },
  { code: 'tr-TR', label: 'Turkish' },
];

export const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  segments,
  onUpdateSegments,
  currentTime,
  timeRange,
  generating,
  error,
  engine: controlledEngine,
  onEngineChange,
  hasGroqKeyConfigured = true,
  hasUserGroqKey = false,
  onOpenGroqKeyModal,
  hasAiCaptions = true,
  lastDetectedLanguage = null,
  onLocalDetect,
  onSeekTo,
  onRequestPlayFromStart,
}) => {
  const [internalEngine, setInternalEngine] = useState<'ai' | 'local'>(
    hasAiCaptions ? 'ai' : 'local'
  );
  const engine = controlledEngine ?? internalEngine;
  const setEngineSafe = (next: 'ai' | 'local') => {
    setInternalEngine(next);
    onEngineChange?.(next);
  };
  const [speechLang, setSpeechLang] = useState('auto');
  const [pace, setPace] = useState<'short' | 'medium' | 'sentence'>('short');
  const [scriptDraft, setScriptDraft] = useState('');
  const [showScriptBox, setShowScriptBox] = useState(false);
  const [listening, setListening] = useState(false);
  const [liveInterim, setLiveInterim] = useState('');
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const listenStartRef = useRef<number>(0);
  const srtInputRef = useRef<HTMLInputElement>(null);
  const segmentsRef = useRef<CaptionSegment[]>(segments);
  segmentsRef.current = segments;

  const hasBrowserSpeech =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition
    );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore teardown errors
      }
    };
  }, []);

  const stopLiveSpeech = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;
    setListening(false);
    setLiveInterim('');
  };

  const startLiveSpeech = () => {
    setLocalNotice(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setLocalNotice(
        'Browser speech recognition is not available here. Use Auto-Detect Voice, Script Sync, or Import .SRT/.VTT.'
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang === 'auto' ? 'en-US' : speechLang;

    listenStartRef.current = Date.now();
    let phraseStartOffset = currentTime;

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = (res[0]?.transcript || '').trim();
        if (!transcript) continue;

        if (res.isFinal) {
          const elapsed = (Date.now() - listenStartRef.current) / 1000;
          const endSec = Math.min(
            timeRange.end,
            Math.max(phraseStartOffset + 0.5, timeRange.start + elapsed)
          );
          const startSec = Math.max(
            timeRange.start,
            Math.min(endSec - 0.4, phraseStartOffset)
          );

          const maxWords = pace === 'short' ? 4 : pace === 'medium' ? 6 : 10;
          const words = transcript.split(/\s+/).filter(Boolean);
          const chunks: string[] = [];
          for (let w = 0; w < words.length; w += maxWords) {
            chunks.push(words.slice(w, w + maxWords).join(' '));
          }

          const span = Math.max(0.4, endSec - startSec);
          const step = span / Math.max(1, chunks.length);
          const created: CaptionSegment[] = chunks.map((text, idx) => {
            const s = Math.round((startSec + idx * step) * 100) / 100;
            const e = Math.round((startSec + (idx + 1) * step) * 100) / 100;
            return {
              id: `speech-${Date.now()}-${idx}`,
              start: s,
              end: Math.max(s + 0.25, e),
              text,
              words: distributeWordTimings(text, s, Math.max(s + 0.25, e)),
            };
          });

          const merged = [...segmentsRef.current, ...created].sort((a, b) => a.start - b.start);
          onUpdateSegments(merged);
          phraseStartOffset = endSec;
        } else {
          interim += `${transcript} `;
        }
      }
      setLiveInterim(interim.trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setLocalNotice('Microphone permission was denied. Allow mic access or use Script Sync / SRT import.');
      }
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      setLiveInterim('');
    };

    try {
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      onRequestPlayFromStart?.();
    } catch {
      setLocalNotice('Could not start local speech listener. Try Auto-Detect Voice instead.');
      setListening(false);
    }
  };

  const handleImportSrt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalNotice(null);
    const raw = await file.text();
    const parsed = parseSrtOrVtt(raw);
    if (parsed.length === 0) {
      setLocalNotice('No valid subtitle cues found in that .SRT or .VTT file.');
      return;
    }
    onUpdateSegments(parsed);
    onSeekTo(parsed[0].start);
  };

  const handleEditSegmentText = (id: string, nextText: string) => {
    onUpdateSegments(
      segments.map((seg) =>
        seg.id === id
          ? {
              ...seg,
              text: nextText,
              words: distributeWordTimings(nextText, seg.start, seg.end),
            }
          : seg
      )
    );
  };

  const handleEditSegmentTime = (id: string, field: 'start' | 'end', rawVal: number) => {
    if (!Number.isFinite(rawVal)) return;
    onUpdateSegments(
      segments.map((seg) => {
        if (seg.id !== id) return seg;
        const start = field === 'start' ? Math.max(0, rawVal) : seg.start;
        const end = field === 'end' ? Math.max(start + 0.2, rawVal) : Math.max(start + 0.2, seg.end);
        return {
          ...seg,
          start: Math.round(start * 100) / 100,
          end: Math.round(end * 100) / 100,
          words: distributeWordTimings(seg.text, start, end),
        };
      })
    );
  };

  const handleDeleteSegment = (id: string) => {
    onUpdateSegments(segments.filter((s) => s.id !== id));
  };

  const handleAddManualSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : timeRange.start;
    const start = Math.min(timeRange.end - 0.5, Math.max(timeRange.start, lastEnd + 0.1));
    const end = Math.min(timeRange.end, start + 2.2);
    const text = 'New caption line';
    const nextSeg: CaptionSegment = {
      id: `manual-${Date.now()}`,
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      text,
      words: distributeWordTimings(text, start, end),
    };
    onUpdateSegments([...segments, nextSeg].sort((a, b) => a.start - b.start));
    onSeekTo(nextSeg.start);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="captions-panel">
      {/* Caption Engine Controls */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3 sm:p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          {/* Engine Mode Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="tablist"
              aria-label="Transcription engine"
              className="grid w-full grid-cols-2 items-center rounded-xl border border-black/[0.08] bg-[#F5F5F7] p-0.5 sm:inline-flex sm:w-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={engine === 'ai'}
                data-testid="caption-engine-ai-btn"
                onClick={() => {
                  setEngineSafe('ai');
                  if (!hasGroqKeyConfigured) {
                    onOpenGroqKeyModal?.();
                  }
                }}
                className={`inline-flex h-8 sm:h-7 items-center justify-center gap-1 rounded-[10px] px-2.5 text-[11px] font-semibold transition-all cursor-pointer ${
                  engine === 'ai'
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <Sparkles className="h-3 w-3 shrink-0 text-[#0071E3]" />
                <span className="truncate">AI (Groq)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={engine === 'local'}
                data-testid="caption-engine-local-btn"
                onClick={() => setEngineSafe('local')}
                className={`inline-flex h-8 sm:h-7 items-center justify-center gap-1 rounded-[10px] px-2.5 text-[11px] font-semibold transition-all cursor-pointer ${
                  engine === 'local'
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <Cpu className="h-3 w-3 shrink-0 text-emerald-600" />
                <span className="truncate">Local (No API)</span>
              </button>
            </div>

            {engine === 'ai' && onOpenGroqKeyModal && (
              <button
                type="button"
                data-testid="groq-key-manage-btn"
                onClick={onOpenGroqKeyModal}
                className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  hasGroqKeyConfigured
                    ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-800 hover:bg-emerald-500/15'
                    : 'border-[#0071E3]/30 bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15'
                }`}
              >
                <KeyRound className="h-3 w-3 shrink-0" />
                <span>
                  {!hasGroqKeyConfigured
                    ? 'Add Groq Key'
                    : hasUserGroqKey
                    ? 'Groq Key'
                    : 'Groq Ready'}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
            <select
              aria-label="Speech language"
              data-testid="caption-language-select"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="h-8 min-w-0 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 text-[11px] font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
            >
              {SPEECH_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Caption line pacing"
              value={pace}
              onChange={(e) => setPace(e.target.value as 'short' | 'medium' | 'sentence')}
              className="h-8 min-w-0 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2 text-[11px] font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
            >
              <option value="short">Short (2–4 words)</option>
              <option value="medium">Medium (4–6 words)</option>
              <option value="sentence">Full line</option>
            </select>
          </div>
        </div>

        {/* Primary Transcription Actions */}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            disabled={generating}
            data-testid="local-detect-captions-btn"
            onClick={() =>
              void onLocalDetect({
                pace,
                language: speechLang,
                scriptText: scriptDraft.trim(),
                engine,
              })
            }
            className="inline-flex h-10 w-full sm:w-auto sm:flex-1 sm:min-w-[160px] items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-3.5 text-xs font-semibold text-white transition-all hover:bg-[#0077ED] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : engine === 'ai' && !scriptDraft.trim() ? (
              <Sparkles className="h-3.5 w-3.5" />
            ) : (
              <AudioWaveform className="h-3.5 w-3.5" />
            )}
            <span>
              {generating
                ? engine === 'ai' && !scriptDraft.trim()
                  ? 'Transcribing with AI...'
                  : 'Transcribing locally...'
                : scriptDraft.trim()
                ? 'Sync script to voice'
                : 'Auto-transcribe speech'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1.5 sm:contents">
            {listening ? (
              <button
                type="button"
                data-testid="stop-live-speech-btn"
                onClick={stopLiveSpeech}
                className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-xl bg-[#FF3B30] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#E02D22] cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop listening</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="start-live-speech-btn"
                disabled={!hasBrowserSpeech}
                onClick={startLiveSpeech}
                title={
                  hasBrowserSpeech
                    ? 'Listen via browser speech recognition (zero API)'
                    : 'Web Speech API not supported in this browser'
                }
                className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] disabled:opacity-45 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" />
                <span>Live listen</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowScriptBox((v) => !v)}
              className={`inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                showScriptBox
                  ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                  : 'border-black/[0.1] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
              }`}
            >
              <Type className="h-3.5 w-3.5 shrink-0" />
              <span>Script</span>
            </button>

            <button
              type="button"
              onClick={() => srtInputRef.current?.click()}
              className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5 shrink-0" />
              <span>Import SRT</span>
            </button>
            <input
              ref={srtInputRef}
              type="file"
              accept=".srt,.vtt,text/plain"
              onChange={(e) => void handleImportSrt(e)}
              aria-label="Import SRT or VTT subtitle file"
              className="hidden"
            />

            <button
              type="button"
              onClick={handleAddManualSegment}
              className="inline-flex h-9 sm:h-10 items-center justify-center gap-1 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>Add line</span>
            </button>
          </div>
        </div>

        {showScriptBox && (
          <div className="mt-3">
            <textarea
              rows={3}
              value={scriptDraft}
              onChange={(e) => setScriptDraft(e.target.value)}
              placeholder="Paste or type your spoken script here, then click 'Sync script to voice' to auto-align captions to your video's speech pauses..."
              aria-label="Caption script text"
              className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] p-2.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
            />
          </div>
        )}

        {listening && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-red-500/[0.08] px-3 py-2 text-xs text-[#B91C1C]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF3B30]" />
            <span className="font-medium">
              {liveInterim || 'Listening locally via browser speech recognition...'}
            </span>
          </div>
        )}

        {lastDetectedLanguage && !generating && segments.length > 0 && (
          <p className="mt-2 text-[11px] font-medium text-[#6E6E73]">
            Language: <span className="text-[#1D1D1F]">{lastDetectedLanguage}</span>
          </p>
        )}

        {(error || localNotice) && (
          <p
            role="alert"
            className="mt-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2 text-xs text-amber-900"
          >
            {error || localNotice}
          </p>
        )}
      </div>

      {/* Editable Caption Rows */}
      <div className="flex flex-col gap-2">
        {segments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/70 px-4 py-6 text-center text-xs text-[#6E6E73]">
            Click <strong className="text-[#1D1D1F]">Auto-transcribe speech</strong> to transcribe your video automatically, use <strong className="text-[#1D1D1F]">Live listen</strong>, paste a script, or import an <strong className="text-[#1D1D1F]">.SRT / .VTT</strong> file.
          </div>
        ) : (
          segments.map((seg, index) => {
            const isActive = currentTime >= seg.start && currentTime <= seg.end;
            return (
              <div
                key={seg.id}
                data-testid={`caption-row-${index}`}
                className={`rounded-2xl border p-2.5 transition-colors ${
                  isActive
                    ? 'border-[#0071E3]/45 bg-[#0071E3]/[0.06]'
                    : 'border-black/[0.08] bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSeekTo(seg.start)}
                      className="rounded-md bg-[#F5F5F7] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/10 cursor-pointer"
                    >
                      {formatTimecode(seg.start)}
                    </button>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      aria-label={`Start time line ${index + 1}`}
                      value={seg.start}
                      onChange={(e) =>
                        handleEditSegmentTime(seg.id, 'start', Number(e.target.value))
                      }
                      className="w-15 rounded-md border border-black/[0.08] bg-[#F5F5F7] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#1D1D1F]"
                    />
                    <span className="text-[10px] text-[#86868B]">→</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      aria-label={`End time line ${index + 1}`}
                      value={seg.end}
                      onChange={(e) =>
                        handleEditSegmentTime(seg.id, 'end', Number(e.target.value))
                      }
                      className="w-15 rounded-md border border-black/[0.08] bg-[#F5F5F7] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#1D1D1F]"
                    />
                  </div>

                  <button
                    type="button"
                    aria-label={`Delete caption line ${index + 1}`}
                    onClick={() => handleDeleteSegment(seg.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#86868B] hover:bg-red-500/10 hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={seg.text}
                  onChange={(e) => handleEditSegmentText(seg.id, e.target.value)}
                  aria-label={`Caption text line ${index + 1}`}
                  className="mt-2 h-9 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

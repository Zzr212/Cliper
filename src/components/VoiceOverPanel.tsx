import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Mic,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { CaptionSegment, TimelineAudioClip, VoiceOverPreset } from '../types/studio';
import {
  VOICE_OVER_PRESETS,
  buildSyncedCaptionsFromVoiceOver,
  computeVoiceOverWordTimings,
  getVoiceOverPresetById,
  synthesizeFormantVoiceOverWav,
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
    label: 'Balkan Viral Hook',
    text: 'Zaustavi skrolanje! Evo kako u samo tri sekunde možeš pretvoriti običan video u viralni short klip.',
  },
  {
    label: 'Motivacija / Stoic',
    text: 'Disciplina je most između tvojih ciljeva i rezultata. Svaki dan je nova prilika da budeš bolji.',
  },
  {
    label: 'English Viral Story',
    text: 'Nobody talks about this secret editing trick, yet top creators use it in every single short video.',
  },
  {
    label: 'Tech & AI Review',
    text: 'Ovaj novi alat automatski sinhronizuje titlove, glas i specijalne efekte sa milisekundskom preciznošću.',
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

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('vo-marko-deep');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [langFilter, setLangFilter] = useState<'all' | 'balkan' | 'english' | 'other'>('all');

  const [speed, setSpeed] = useState<number>(1.0);
  const [pitchShiftPct, setPitchShiftPct] = useState<number>(0);
  const [volume, setVolume] = useState<number>(115);
  const [placementMode, setPlacementMode] = useState<'start' | 'playhead'>('start');
  const [autoSyncTitles, setAutoSyncTitles] = useState<boolean>(true);
  const [speakLiveWithBrowserTts, setSpeakLiveWithBrowserTts] = useState<boolean>(true);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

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
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setPreviewingVoiceId(null);
  };

  const triggerBrowserSpeechPreview = (text: string, preset: VoiceOverPreset) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = preset.speechLangCode;
      utter.rate = Math.max(0.7, Math.min(1.5, speed));
      const basePitch = preset.gender === 'male' ? 0.84 : 1.16;
      utter.pitch = Math.max(0.5, Math.min(1.8, basePitch * (1 + pitchShiftPct / 100)));
      utter.volume = Math.min(1, volume / 100);

      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const langPrefix = preset.speechLangCode.slice(0, 2).toLowerCase();
        const matchingLang = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (matchingLang.length > 0) {
          utter.voice = matchingLang[0];
        }
      }
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      return false;
    }
  };

  const handlePreviewVoice = (preset: VoiceOverPreset) => {
    if (previewingVoiceId === preset.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPreviewingVoiceId(preset.id);

    const sampleText =
      scriptText.trim().length > 0
        ? scriptText.trim().slice(0, 160)
        : preset.language.includes('Balkan')
          ? 'Dobrodošli u ClipStudio, vaš profesionalni studio za editovanje.'
          : 'Welcome to ClipStudio professional voice over studio.';

    if (speakLiveWithBrowserTts) {
      triggerBrowserSpeechPreview(sampleText, preset);
    }

    const { wavBytes } = synthesizeFormantVoiceOverWav({
      scriptText: sampleText,
      voiceId: preset.id,
      speed,
      pitchShiftPct,
    });
    const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = Math.min(1, (volume / 150) * 0.85);
    previewAudioRef.current = audio;
    audio.onended = () => {
      setPreviewingVoiceId((curr) => (curr === preset.id ? null : curr));
    };
    audio.play().catch(() => {
      setPreviewingVoiceId(null);
    });
  };

  const handleImportFromCaptions = () => {
    if (segments.length === 0) {
      setStatusMessage('Trenutno nema aktivnih titlova — koristi starter skriptu ili upiši tekst.');
      return;
    }
    const combined = segments.map((s) => s.text).join(' ');
    setScriptText(combined);
    setStatusMessage(`Uvezen tekst iz ${segments.length} titlova.`);
  };

  const handleGenerateAndAdd = async () => {
    const cleanScript = scriptText.trim();
    if (!cleanScript) {
      setStatusMessage('Upiši tekst skripte za Voice Over.');
      return;
    }

    setIsGenerating(true);
    setStatusMessage(null);
    stopPreview();

    const startOffset =
      placementMode === 'playhead'
        ? Math.max(0, Math.min(Math.max(0, totalTimelineDuration - 0.5), Math.round(currentTime * 100) / 100))
        : 0;

    try {
      let audioUrl = '';
      let sourceId = '';
      let durationSec = scriptMetrics.estimatedDurationSec;

      try {
        const res = await fetch('/api/voiceover/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scriptText: cleanScript,
            voiceId: selectedVoice.id,
            speed,
            pitchShiftPct,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.audioUrl && data.sourceId) {
            audioUrl = data.audioUrl;
            sourceId = data.sourceId;
            durationSec = data.durationSec || durationSec;
          }
        }
      } catch {
        // Fallback to client-side WAV synthesis if offline
      }

      if (!audioUrl) {
        const synth = synthesizeFormantVoiceOverWav({
          scriptText: cleanScript,
          voiceId: selectedVoice.id,
          speed,
          pitchShiftPct,
        });
        const blob = new Blob([synth.wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
        audioUrl = URL.createObjectURL(blob);
        sourceId = `vo-local:${selectedVoice.id}:${Date.now()}`;
        durationSec = synth.durationSec;
      }

      const endSec = Math.round((startOffset + durationSec) * 100) / 100;
      const newAudioClip: TimelineAudioClip = {
        id: `vo-clip-${Date.now()}`,
        sourceId,
        kind: 'custom',
        title: `VO: ${selectedVoice.name.split('—')[0].trim()}`,
        genre: `Voice Over (${selectedVoice.gender === 'male' ? 'Male' : 'Female'})`,
        url: audioUrl,
        start: startOffset,
        end: endSec,
        sourceOffset: 0,
        sourceDuration: durationSec,
        volume,
        muted: false,
        loop: false,
        fadeInSec: 0.05,
        fadeOutSec: 0.1,
      };

      onAddVoiceOverAudioClip(newAudioClip);

      if (autoSyncTitles) {
        const synced = buildSyncedCaptionsFromVoiceOver(cleanScript, startOffset, speed, 5);
        if (synced.segments.length > 0) {
          onReplaceOrSyncCaptions(synced.segments);
        }
      }

      if (speakLiveWithBrowserTts) {
        triggerBrowserSpeechPreview(cleanScript, selectedVoice);
      }

      setStatusMessage(
        `Voice Over (${selectedVoice.name}) generisan (${durationSec.toFixed(1)}s) i dodat na timeline${
          autoSyncTitles ? ' uz automatski sinhronizovane titlove!' : '!'
        }`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="voiceover-studio-panel">
      {/* Header & Script Card */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3] border border-[#0071E3]/20">
              <Mic className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-[13px] font-bold text-[#1D1D1F] tracking-tight">
                Pro Voice Over Studio (24 Muška & Ženska Glasa)
              </h3>
              <p className="text-[11px] text-[#6E6E73]">
                Upiši skriptu, odaberi glas i automatski sinhronizuj govor i titlove u videu
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleImportFromCaptions}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 py-1.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.06] transition cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#0071E3]" />
            Uvezi iz Titlova ({segments.length})
          </button>
        </div>

        {/* Script textarea */}
        <div className="mt-2.5">
          <textarea
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            rows={2}
            placeholder="Upiši tekst koji želiš da Voice Over glas pročita po skripti..."
            data-testid="voiceover-script-input"
            className="w-full rounded-xl border border-black/[0.12] bg-[#F9F9FB] px-3 py-2 text-[12px] font-medium text-[#1D1D1F] placeholder-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none leading-relaxed"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6E73]">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[#86868B] font-semibold">Predlošci:</span>
              {STARTER_SCRIPTS.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setScriptText(tpl.text)}
                  className="rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2.5 py-0.5 text-[10.5px] font-medium text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] transition whitespace-nowrap cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#0071E3]">
              <span>{scriptMetrics.wordCount} riječi</span>
              <span>•</span>
              <span>~{scriptMetrics.estimatedDurationSec.toFixed(1)}s trajanje</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar for 24 Male & Female Voices */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white px-3 py-2">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'all', label: 'Svi Glasovi (24)' },
              { id: 'male', label: 'Muški (12)' },
              { id: 'female', label: 'Ženski (12)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGenderFilter(tab.id)}
              data-testid={`vo-filter-${tab.id}`}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                genderFilter === tab.id
                  ? 'bg-[#1D1D1F] text-white shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.04]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: 'all', label: 'Svi Jezici' },
              { id: 'balkan', label: 'Balkan (BS/HR/SR)' },
              { id: 'english', label: 'English (US/UK)' },
              { id: 'other', label: 'DE / ES' },
            ] as const
          ).map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => setLangFilter(lang.id)}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
        {filteredVoices.map((preset) => {
          const isSelected = preset.id === selectedVoiceId;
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
                      className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${
                        preset.gender === 'male'
                          ? 'bg-[#0071E3]/12 text-[#0071E3]'
                          : 'bg-pink-500/12 text-pink-600'
                      }`}
                    >
                      {preset.gender === 'male' ? 'MUŠKI' : 'ŽENSKI'}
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
                <div className="flex items-center gap-1 text-[9.5px]">
                  <span className="rounded-md bg-[#F5F5F7] px-1.5 py-0.5 font-semibold text-[#1D1D1F]">
                    {preset.language}
                  </span>
                  <span className="rounded-md bg-[#F5F5F7] px-1.5 py-0.5 text-[#6E6E73]">
                    {preset.styleTag}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePreviewVoice(preset);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                    isPreviewing
                      ? 'bg-amber-500 text-white'
                      : 'bg-[#1D1D1F] text-white hover:bg-[#0071E3]'
                  }`}
                >
                  {isPreviewing ? (
                    <>
                      <Pause className="h-2.5 w-2.5" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-2.5 w-2.5" /> Poslušaj
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pro Voice Parameters & Action Bar */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#1D1D1F]">
          <Sliders className="h-3.5 w-3.5 text-[#0071E3]" />
          <span>Podešavanja Glasa ({selectedVoice.name})</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Speed */}
          <div>
            <div className="flex justify-between text-[10.5px] font-medium text-[#6E6E73] mb-1">
              <span>Brzina čitanja (Speed)</span>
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
              <span>Dubina / Ton (Pitch)</span>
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
                <Volume2 className="h-3 w-3 text-[#0071E3]" /> Jačina glasa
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
          <div className="flex flex-wrap items-center gap-3">
            {/* Placement */}
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-[#6E6E73] font-medium">Pozicija:</span>
              <button
                type="button"
                onClick={() => setPlacementMode('start')}
                className={`rounded-lg px-2 py-0.5 font-semibold transition cursor-pointer ${
                  placementMode === 'start'
                    ? 'bg-[#0071E3] text-white'
                    : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Od početka (0:00)
              </button>
              <button
                type="button"
                onClick={() => setPlacementMode('playhead')}
                className={`rounded-lg px-2 py-0.5 font-semibold transition cursor-pointer ${
                  placementMode === 'playhead'
                    ? 'bg-[#0071E3] text-white'
                    : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Od kursora ({currentTime.toFixed(1)}s)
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
              <span>Automatski kreiraj & sinhronizuj Titles sa glasom</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-[#6E6E73]">
              <input
                type="checkbox"
                checked={speakLiveWithBrowserTts}
                onChange={(e) => setSpeakLiveWithBrowserTts(e.target.checked)}
                className="rounded accent-[#0071E3]"
              />
              <span>Live TTS izgovor</span>
            </label>
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={handleGenerateAndAdd}
            data-testid="generate-voiceover-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0071E3] px-4 py-2 text-[12px] font-bold text-white shadow-sm hover:bg-[#0077ED] disabled:opacity-50 transition cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" />
            {isGenerating
              ? 'Generišem Voice Over...'
              : 'Generiši Voice Over & Dodaj u Video'}
          </button>
        </div>

        {statusMessage && (
          <div
            data-testid="voiceover-status-msg"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11.5px] font-semibold text-emerald-800"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export interface ExportAudioClipSpec {
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  volume: number;
  muted: boolean;
}

export interface ExportAudioPlan {
  videoId?: string;
  youtubeId?: string;
  clipStartOffset: number;
  masterSpeed: number;
  masterVolume: number;
  tailSilenceSec?: number;
  outroSoundDurationSec?: number;
  clips: ExportAudioClipSpec[];
}

export interface TimelineAudioFilterGraph {
  filterComplex: string;
  outputLabel: string;
  totalDurationSec: number;
  minSourceStart: number;
  maxSourceEnd: number;
}

/**
 * Splits any playback speed into a chain of FFmpeg `atempo` filters,
 * each strictly within FFmpeg's valid [0.5, 2.0] range.
 */
export function buildAtempoChain(rawSpeed: number): string[] {
  const speed = Number.isFinite(rawSpeed) ? Math.max(0.25, Math.min(4, rawSpeed)) : 1;
  if (Math.abs(speed - 1) < 0.005) return [];

  const filters: string[] = [];
  let remaining = speed;

  while (remaining > 2.001) {
    filters.push('atempo=2');
    remaining /= 2;
  }
  while (remaining < 0.499) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }

  if (Math.abs(remaining - 1) >= 0.005) {
    const rounded = Math.round(remaining * 1000) / 1000;
    filters.push(`atempo=${rounded}`);
  }

  return filters;
}

/**
 * Builds a deterministic FFmpeg `filter_complex` string that trims, time-scales,
 * adjusts per-clip & master volume/mute, resamples uniformly (44.1kHz stereo),
 * concatenates all timeline clips in order, optionally appends the End Scene stinger
 * audio input (`outroInputIndex`), and pads tail silence via `apad`
 * so `-shortest` always aligns cleanly with the rendered video duration.
 */
export function buildTimelineAudioFilterGraph(params: {
  clips: ExportAudioClipSpec[];
  masterSpeed?: number;
  masterVolume?: number;
  inputIndex?: number;
  baseOffsetSec?: number;
  padTail?: boolean;
  tailPadSec?: number;
  outroInputIndex?: number;
  outroDurationSec?: number;
}): TimelineAudioFilterGraph | null {
  const {
    clips,
    masterSpeed = 1,
    masterVolume = 100,
    inputIndex = 1,
    baseOffsetSec = 0,
    padTail = true,
    tailPadSec = 0.5,
    outroInputIndex,
    outroDurationSec = 0,
  } = params;

  if (!Array.isArray(clips) || clips.length === 0) return null;

  const safeMasterSpeed = Number.isFinite(masterSpeed)
    ? Math.max(0.25, Math.min(4, masterSpeed))
    : 1;
  const safeMasterVol = Number.isFinite(masterVolume)
    ? Math.max(0, Math.min(200, masterVolume))
    : 100;
  const safeBaseOffset = Number.isFinite(baseOffsetSec) ? Math.max(0, baseOffsetSec) : 0;

  const segmentFilters: string[] = [];
  const segmentLabels: string[] = [];
  let totalDurationSec = 0;
  let minSourceStart = Number.POSITIVE_INFINITY;
  let maxSourceEnd = 0;

  clips.forEach((rawClip, idx) => {
    const rawStart = Number.isFinite(rawClip.sourceStart) ? Math.max(0, rawClip.sourceStart) : 0;
    const rawEnd = Number.isFinite(rawClip.sourceEnd)
      ? Math.max(rawStart + 0.05, rawClip.sourceEnd)
      : rawStart + 0.5;

    minSourceStart = Math.min(minSourceStart, rawStart);
    maxSourceEnd = Math.max(maxSourceEnd, rawEnd);

    const relStart = Math.max(0, rawStart - safeBaseOffset);
    const relEnd = Math.max(relStart + 0.05, rawEnd - safeBaseOffset);

    const clipSpeed = Number.isFinite(rawClip.speed) ? rawClip.speed : 1;
    const effSpeed = Math.max(0.25, Math.min(4, clipSpeed * safeMasterSpeed));
    const clipVol = Number.isFinite(rawClip.volume) ? Math.max(0, Math.min(200, rawClip.volume)) : 100;
    const effVol = rawClip.muted ? 0 : Math.max(0, Math.min(2, (clipVol / 100) * (safeMasterVol / 100)));

    totalDurationSec += (relEnd - relStart) / effSpeed;

    const chainParts = [
      `atrim=start=${relStart.toFixed(3)}:end=${relEnd.toFixed(3)}`,
      'asetpts=PTS-STARTPTS',
      ...buildAtempoChain(effSpeed),
      `volume=${effVol.toFixed(3)}`,
      'aresample=44100',
      'aformat=sample_fmts=fltp:channel_layouts=stereo',
    ];

    const label = `[a${idx}]`;
    segmentFilters.push(`[${inputIndex}:a]${chainParts.join(',')}${label}`);
    segmentLabels.push(label);
  });

  if (segmentLabels.length === 0) return null;

  const hasOutroAudio =
    typeof outroInputIndex === 'number' &&
    Number.isInteger(outroInputIndex) &&
    outroInputIndex >= 0 &&
    Number.isFinite(outroDurationSec) &&
    outroDurationSec > 0.1;

  if (hasOutroAudio) {
    const safeOutroDur = Math.max(0.5, Math.min(10, outroDurationSec));
    const outroVol = Math.max(0, Math.min(1.5, safeMasterVol / 100));
    const outroLabel = '[aoutro]';
    segmentFilters.push(
      `[${outroInputIndex}:a]atrim=start=0.000:end=${safeOutroDur.toFixed(
        3
      )},asetpts=PTS-STARTPTS,volume=${outroVol.toFixed(
        3
      )},aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo${outroLabel}`
    );
    segmentLabels.push(outroLabel);
    totalDurationSec += safeOutroDur;
  }

  const outputLabel = '[aout]';
  let filterComplex: string;

  const safePadSec = Math.max(0.5, Math.min(20, Number.isFinite(tailPadSec) ? tailPadSec : 0.5));
  const padDurStr = Number.isInteger(safePadSec * 10) ? safePadSec.toFixed(1) : safePadSec.toFixed(2);

  if (segmentLabels.length === 1) {
    if (padTail) {
      filterComplex = `${segmentFilters[0]};${segmentLabels[0]}apad=pad_dur=${padDurStr}${outputLabel}`;
    } else {
      filterComplex = segmentFilters[0].replace(/\[a0\]$/, outputLabel);
    }
  } else {
    const joined = `${segmentLabels.join('')}concat=n=${segmentLabels.length}:v=0:a=1`;
    if (padTail) {
      filterComplex = `${segmentFilters.join(';')};${joined}[aconcat];[aconcat]apad=pad_dur=${padDurStr}${outputLabel}`;
    } else {
      filterComplex = `${segmentFilters.join(';')};${joined}${outputLabel}`;
    }
  }

  return {
    filterComplex,
    outputLabel,
    totalDurationSec: Math.round(totalDurationSec * 1000) / 1000,
    minSourceStart: Number.isFinite(minSourceStart) ? minSourceStart : 0,
    maxSourceEnd,
  };
}

/**
 * Parses `ffmpeg -af volumedetect` stderr output and returns `max_volume` in dB,
 * or `null` if no volume line was detected.
 */
export function parseMaxVolumeDb(ffmpegStderr: string): number | null {
  if (/max_volume:\s*-inf\s*dB/i.test(ffmpegStderr)) {
    return Number.NEGATIVE_INFINITY;
  }
  const match = ffmpegStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  if (!match) return null;
  const val = Number.parseFloat(match[1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * Encodes an ExportAudioPlan safely for transport in an HTTP header (`X-Export-Audio-Plan`).
 */
export function encodeExportAudioPlanHeader(plan: ExportAudioPlan): string {
  const json = JSON.stringify(plan);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(json, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decodes and strictly sanitizes an `X-Export-Audio-Plan` header payload.
 */
export function parseExportAudioPlanHeader(rawHeader: string | undefined): ExportAudioPlan | null {
  if (!rawHeader || typeof rawHeader !== 'string' || rawHeader.length > 32768) {
    return null;
  }

  try {
    let jsonStr: string;
    if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(rawHeader.trim(), 'base64').toString('utf8');
    } else {
      const binary = atob(rawHeader.trim());
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      jsonStr = new TextDecoder().decode(bytes);
    }

    const parsed = JSON.parse(jsonStr) as Partial<ExportAudioPlan>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawClips = Array.isArray(parsed.clips) ? parsed.clips.slice(0, 120) : [];
    const clips: ExportAudioClipSpec[] = [];
    for (const c of rawClips) {
      if (!c || typeof c !== 'object') continue;
      const start = Number(c.sourceStart);
      const end = Number(c.sourceEnd);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      clips.push({
        sourceStart: Math.max(0, start),
        sourceEnd: Math.max(start + 0.05, end),
        speed: Number.isFinite(Number(c.speed)) ? Math.max(0.25, Math.min(4, Number(c.speed))) : 1,
        volume: Number.isFinite(Number(c.volume)) ? Math.max(0, Math.min(200, Number(c.volume))) : 100,
        muted: Boolean(c.muted),
      });
    }

    const videoId =
      typeof parsed.videoId === 'string' && parsed.videoId.trim().length > 0
        ? parsed.videoId.trim().slice(0, 140)
        : undefined;
    const youtubeId =
      typeof parsed.youtubeId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(parsed.youtubeId.trim())
        ? parsed.youtubeId.trim()
        : undefined;

    return {
      videoId,
      youtubeId,
      clipStartOffset:
        Number.isFinite(Number(parsed.clipStartOffset)) && Number(parsed.clipStartOffset) >= 0
          ? Number(parsed.clipStartOffset)
          : 0,
      masterSpeed:
        Number.isFinite(Number(parsed.masterSpeed))
          ? Math.max(0.25, Math.min(4, Number(parsed.masterSpeed)))
          : 1,
      masterVolume:
        Number.isFinite(Number(parsed.masterVolume))
          ? Math.max(0, Math.min(200, Number(parsed.masterVolume)))
          : 100,
      tailSilenceSec:
        Number.isFinite(Number(parsed.tailSilenceSec)) && Number(parsed.tailSilenceSec) > 0
          ? Math.min(15, Number(parsed.tailSilenceSec))
          : 0,
      outroSoundDurationSec:
        Number.isFinite(Number(parsed.outroSoundDurationSec)) &&
        Number(parsed.outroSoundDurationSec) > 0
          ? Math.min(10, Number(parsed.outroSoundDurationSec))
          : 0,
      clips,
    };
  } catch {
    return null;
  }
}

export interface ExportAudioClipSpec {
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  volume: number;
  muted: boolean;
}

export interface ExportAudioTrackSpec {
  sourceId: string; // 'lib:<id>' or 'media:<uploadId>'
  start: number; // timeline start seconds
  end: number; // timeline end seconds
  sourceOffset: number; // offset within audio source
  volume: number; // 0 to 150
  muted: boolean;
  loop: boolean;
  fadeInSec: number; // 0 to 4
  fadeOutSec: number; // 0 to 4
}

export interface ExportAudioPlan {
  videoId?: string;
  youtubeId?: string;
  clipStartOffset: number;
  masterSpeed: number;
  masterVolume: number;
  tailSilenceSec?: number;
  outroSoundDurationSec?: number;
  audioDelayMs?: number;
  clips: ExportAudioClipSpec[];
  audioTracks?: ExportAudioTrackSpec[];
}

export interface TimelineAudioFilterGraph {
  filterComplex: string;
  outputLabel: string;
  totalDurationSec: number;
  minSourceStart: number;
  maxSourceEnd: number;
}

export interface ExtraAudioFilterInput {
  inputIndex: number;
  spec: ExportAudioTrackSpec;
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

function buildExtraTrackFilterChain(
  extra: ExtraAudioFilterInput,
  idx: number,
  masterVolMult: number
): { filter: string; label: string } {
  const { inputIndex, spec } = extra;
  const tlStart = Math.max(0, Number.isFinite(spec.start) ? spec.start : 0);
  const tlEnd = Math.max(tlStart + 0.05, Number.isFinite(spec.end) ? spec.end : tlStart + 1);
  const durSec = Math.max(0.05, tlEnd - tlStart);
  const srcOffset = Math.max(0, Number.isFinite(spec.sourceOffset) ? spec.sourceOffset : 0);
  const trackVol = spec.muted
    ? 0
    : Math.max(0, Math.min(2, ((Number(spec.volume) || 100) / 100) * masterVolMult));

  const fadeIn = Math.max(0, Math.min(durSec * 0.45, Number(spec.fadeInSec) || 0));
  const fadeOut = Math.max(0, Math.min(durSec * 0.45, Number(spec.fadeOutSec) || 0));

  const parts: string[] = [
    'aresample=44100',
    'aformat=sample_fmts=fltp:channel_layouts=stereo',
  ];

  if (spec.loop) {
    // Loop seamlessly up to 64 repeats (~16+ mins max) then slice exact duration from offset
    parts.push('aloop=loop=64:size=2147483647');
    parts.push(`atrim=start=${srcOffset.toFixed(3)}:duration=${durSec.toFixed(3)}`);
  } else {
    parts.push(`atrim=start=${srcOffset.toFixed(3)}:end=${(srcOffset + durSec).toFixed(3)}`);
  }

  parts.push('asetpts=PTS-STARTPTS');

  if (fadeIn > 0.02) {
    parts.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  }
  if (fadeOut > 0.02) {
    const outStart = Math.max(0, durSec - fadeOut);
    parts.push(`afade=t=out:st=${outStart.toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  }

  parts.push(`volume=${trackVol.toFixed(3)}`);

  const delayMs = Math.max(0, Math.round(tlStart * 1000));
  if (delayMs > 0) {
    parts.push(`adelay=${delayMs}|${delayMs}`);
  }
  // Pad to keep length uniform for amix longest=false without dropping early audio
  parts.push(`apad=pad_dur=0.25`);

  const label = `[amusic${idx}]`;
  return {
    filter: `[${inputIndex}:a]${parts.join(',')}${label}`,
    label,
  };
}

function appendAmixAndSync(params: {
  baseFilters: string[];
  baseLabel: string;
  extraTracks?: ExtraAudioFilterInput[];
  masterVolMult: number;
  padTail: boolean;
  padDurStr: string;
  audioDelayMs?: number;
}): { filterComplex: string; outputLabel: string } {
  const { baseFilters, baseLabel, extraTracks = [], masterVolMult, padTail, padDurStr, audioDelayMs = 0 } =
    params;

  const filters = [...baseFilters];
  let currentLabel = baseLabel;

  if (extraTracks.length > 0) {
    const extraLabels: string[] = [];
    extraTracks.forEach((track, i) => {
      const built = buildExtraTrackFilterChain(track, i, masterVolMult);
      filters.push(built.filter);
      extraLabels.push(built.label);
    });
    const mixInputs = [currentLabel, ...extraLabels];
    filters.push(
      `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:normalize=0:dropout_transition=0[amixed]`
    );
    currentLabel = '[amixed]';
  }

  const clampedShiftMs = Math.max(0, Math.min(2500, Math.round(audioDelayMs || 0)));
  const syncChainParts: string[] = [];
  if (clampedShiftMs > 0) {
    syncChainParts.push(`adelay=${clampedShiftMs}|${clampedShiftMs}`);
  }
  if (extraTracks.length > 0 || clampedShiftMs > 0) {
    syncChainParts.push('aresample=async=1:first_pts=0');
  }
  if (padTail) {
    syncChainParts.push(`apad=pad_dur=${padDurStr}`);
  }

  const outputLabel = '[aout]';
  if (syncChainParts.length === 0) {
    // Preserve exact clean label output for single-segment unit tests when no delay/extra tracks exist
    const lastIdx = filters.length - 1;
    filters[lastIdx] = filters[lastIdx].replace(
      new RegExp(`${currentLabel.replace('[', '\\[').replace(']', '\\]')}$`),
      outputLabel
    );
  } else {
    filters.push(`${currentLabel}${syncChainParts.join(',')}${outputLabel}`);
  }

  return {
    filterComplex: filters.join(';'),
    outputLabel,
  };
}

/**
 * Builds a deterministic FFmpeg `filter_complex` string that trims, time-scales,
 * adjusts per-clip & master volume/mute, resamples uniformly (44.1kHz stereo),
 * concatenates all timeline clips in order, optionally appends the End Scene stinger
 * audio input (`outroInputIndex`), optionally mixes multi-track Music/SFX inputs
 * (`extraTracks`), applies millisecond A/V sync offset (`audioDelayMs`), and pads tail silence via `apad`.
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
  extraTracks?: ExtraAudioFilterInput[];
  audioDelayMs?: number;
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
    extraTracks = [],
    audioDelayMs = 0,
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

  const safePadSec = Math.max(0.5, Math.min(20, Number.isFinite(tailPadSec) ? tailPadSec : 0.5));
  const padDurStr = Number.isInteger(safePadSec * 10) ? safePadSec.toFixed(1) : safePadSec.toFixed(2);

  let baseLabel: string;
  if (segmentLabels.length === 1) {
    baseLabel = segmentLabels[0];
  } else {
    baseLabel = '[aconcat]';
    segmentFilters.push(`${segmentLabels.join('')}concat=n=${segmentLabels.length}:v=0:a=1${baseLabel}`);
  }

  const mixed = appendAmixAndSync({
    baseFilters: segmentFilters,
    baseLabel,
    extraTracks,
    masterVolMult: Math.max(0, Math.min(2, safeMasterVol / 100)),
    padTail,
    padDurStr,
    audioDelayMs,
  });

  return {
    filterComplex: mixed.filterComplex,
    outputLabel: mixed.outputLabel,
    totalDurationSec: Math.round(totalDurationSec * 1000) / 1000,
    minSourceStart: Number.isFinite(minSourceStart) ? minSourceStart : 0,
    maxSourceEnd,
  };
}

/**
 * Builds an audio graph solely from imported/library Music/SFX tracks (plus optional Outro stinger)
 * when the base video clip has no original audio track or its original audio is missing.
 */
export function buildStandaloneExtraAudioFilterGraph(params: {
  extraTracks: ExtraAudioFilterInput[];
  masterVolume?: number;
  totalTimelineSec: number;
  outroInputIndex?: number;
  outroDurationSec?: number;
  mainDurationSec?: number;
  audioDelayMs?: number;
}): { filterComplex: string; outputLabel: string } | null {
  const {
    extraTracks,
    masterVolume = 100,
    totalTimelineSec,
    outroInputIndex,
    outroDurationSec = 0,
    mainDurationSec = totalTimelineSec,
    audioDelayMs = 0,
  } = params;

  const hasOutro =
    typeof outroInputIndex === 'number' &&
    Number.isInteger(outroInputIndex) &&
    outroInputIndex >= 0 &&
    outroDurationSec > 0.1;

  if (extraTracks.length === 0 && !hasOutro) return null;

  const safeMasterVol = Math.max(0, Math.min(2, (Number(masterVolume) || 100) / 100));
  const filters: string[] = [];
  const mixLabels: string[] = [];

  extraTracks.forEach((track, i) => {
    const built = buildExtraTrackFilterChain(track, i, safeMasterVol);
    filters.push(built.filter);
    mixLabels.push(built.label);
  });

  if (hasOutro) {
    const safeOutroDur = Math.max(0.5, Math.min(10, outroDurationSec));
    const outroDelayMs = Math.max(0, Math.round(mainDurationSec * 1000));
    const outroLabel = '[aoutro_st]';
    filters.push(
      `[${outroInputIndex}:a]atrim=start=0.000:end=${safeOutroDur.toFixed(
        3
      )},asetpts=PTS-STARTPTS,volume=${safeMasterVol.toFixed(
        3
      )},adelay=${outroDelayMs}|${outroDelayMs},aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo${outroLabel}`
    );
    mixLabels.push(outroLabel);
  }

  let currentLabel = mixLabels[0];
  if (mixLabels.length > 1) {
    filters.push(
      `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:normalize=0:dropout_transition=0[amixonly]`
    );
    currentLabel = '[amixonly]';
  }

  const clampedShiftMs = Math.max(0, Math.min(2500, Math.round(audioDelayMs || 0)));
  const tailChain: string[] = [];
  if (clampedShiftMs > 0) tailChain.push(`adelay=${clampedShiftMs}|${clampedShiftMs}`);
  tailChain.push('aresample=async=1:first_pts=0', 'apad=pad_dur=0.5');
  filters.push(`${currentLabel}${tailChain.join(',')}[aout]`);

  return { filterComplex: filters.join(';'), outputLabel: '[aout]' };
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

export function sanitizeExportAudioTrackList(rawTracks: unknown): ExportAudioTrackSpec[] {
  if (!Array.isArray(rawTracks)) return [];
  const out: ExportAudioTrackSpec[] = [];
  for (const t of rawTracks.slice(0, 24)) {
    if (!t || typeof t !== 'object') continue;
    const rec = t as Partial<ExportAudioTrackSpec>;
    const sourceId = typeof rec.sourceId === 'string' ? rec.sourceId.trim().slice(0, 120) : '';
    if (!/^(lib|media):[a-zA-Z0-9._-]+$/.test(sourceId)) continue;
    const start = Number(rec.start);
    const end = Number(rec.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    out.push({
      sourceId,
      start: Math.max(0, start),
      end: Math.max(start + 0.05, end),
      sourceOffset: Math.max(0, Number.isFinite(Number(rec.sourceOffset)) ? Number(rec.sourceOffset) : 0),
      volume: Number.isFinite(Number(rec.volume)) ? Math.max(0, Math.min(150, Number(rec.volume))) : 100,
      muted: Boolean(rec.muted),
      loop: Boolean(rec.loop),
      fadeInSec: Number.isFinite(Number(rec.fadeInSec))
        ? Math.max(0, Math.min(4, Number(rec.fadeInSec)))
        : 0,
      fadeOutSec: Number.isFinite(Number(rec.fadeOutSec))
        ? Math.max(0, Math.min(4, Number(rec.fadeOutSec)))
        : 0,
    });
  }
  return out;
}

/**
 * Decodes and strictly sanitizes an `X-Export-Audio-Plan` header payload.
 */
export function parseExportAudioPlanHeader(rawHeader: string | undefined): ExportAudioPlan | null {
  if (!rawHeader || typeof rawHeader !== 'string' || rawHeader.length > 65536) {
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

    const audioTracks = sanitizeExportAudioTrackList(parsed.audioTracks);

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
      audioDelayMs:
        Number.isFinite(Number(parsed.audioDelayMs)) && Number(parsed.audioDelayMs) > 0
          ? Math.min(2500, Math.round(Number(parsed.audioDelayMs)))
          : 0,
      clips,
      ...(audioTracks.length > 0 ? { audioTracks } : {}),
    };
  } catch {
    return null;
  }
}

import type {
  CaptionSegment,
  CaptionWord,
  ExportPlatform,
  ExportQuality,
  PlatformSpec,
} from '../types/studio';

export const PLATFORM_SPECS: PlatformSpec[] = [
  {
    id: 'tiktok',
    label: 'TikTok (9:16)',
    shortLabel: 'TikTok',
    aspectRatio: '9:16',
    ratioNum: 9,
    ratioDen: 16,
    description: 'Full-screen vertical for TikTok feed',
  },
  {
    id: 'instagram-reels',
    label: 'Instagram Reels (9:16)',
    shortLabel: 'Reels',
    aspectRatio: '9:16',
    ratioNum: 9,
    ratioDen: 16,
    description: 'Vertical format with Reels safe area',
  },
  {
    id: 'youtube-shorts',
    label: 'YouTube Shorts (9:16)',
    shortLabel: 'Shorts',
    aspectRatio: '9:16',
    ratioNum: 9,
    ratioDen: 16,
    description: 'Optimized for YouTube Shorts',
  },
  {
    id: 'instagram-post',
    label: 'Instagram Post (4:5)',
    shortLabel: 'IG 4:5',
    aspectRatio: '4:5',
    ratioNum: 4,
    ratioDen: 5,
    description: 'Portrait ratio for Instagram feed',
  },
  {
    id: 'instagram-square',
    label: 'Square (1:1)',
    shortLabel: '1:1',
    aspectRatio: '1:1',
    ratioNum: 1,
    ratioDen: 1,
    description: 'Classic square for feeds and ads',
  },
  {
    id: 'youtube-landscape',
    label: 'YouTube Video (16:9)',
    shortLabel: '16:9',
    aspectRatio: '16:9',
    ratioNum: 16,
    ratioDen: 9,
    description: 'Standard horizontal widescreen format',
  },
];

export interface ActiveCaptionState {
  segment: CaptionSegment | null;
  activeWordIndex: number;
  wordProgress: number; // 0 to 1 within current segment
}

export function getActiveCaptionState(
  segments: CaptionSegment[],
  currentTime: number
): ActiveCaptionState {
  if (!segments.length) {
    return { segment: null, activeWordIndex: -1, wordProgress: 0 };
  }

  const segment =
    segments.find((seg) => currentTime >= seg.start && currentTime <= seg.end) ?? null;

  if (!segment) {
    return { segment: null, activeWordIndex: -1, wordProgress: 0 };
  }

  const duration = Math.max(0.05, segment.end - segment.start);
  const wordProgress = Math.max(0, Math.min(1, (currentTime - segment.start) / duration));

  if (!segment.words.length) {
    return { segment, activeWordIndex: -1, wordProgress };
  }

  let activeWordIndex = segment.words.findIndex(
    (w) => currentTime >= w.start && currentTime <= w.end
  );

  if (activeWordIndex === -1) {
    // Pick last started word if between words inside the segment
    for (let i = segment.words.length - 1; i >= 0; i--) {
      if (currentTime >= segment.words[i].start) {
        activeWordIndex = i;
        break;
      }
    }
    if (activeWordIndex === -1) activeWordIndex = 0;
  }

  return { segment, activeWordIndex, wordProgress };
}

export function distributeWordTimings(
  text: string,
  start: number,
  end: number
): CaptionWord[] {
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!tokens.length) return [];

  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.2, end);
  const totalDuration = safeEnd - safeStart;

  // Weight slightly by word character length for natural speech pacing
  const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9čćžšđČĆŽŠĐ]/g, '').length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = safeStart;
  return tokens.map((word, idx) => {
    const share = (weights[idx] / totalWeight) * totalDuration;
    const wStart = cursor;
    const wEnd = idx === tokens.length - 1 ? safeEnd : Math.min(safeEnd, cursor + share);
    cursor = wEnd;
    return {
      word,
      start: Math.round(wStart * 100) / 100,
      end: Math.round(wEnd * 100) / 100,
    };
  });
}

export function computeExportDimensions(
  platform: ExportPlatform,
  quality: ExportQuality
): { width: number; height: number; aspectLabel: string; bitrate: string } {
  const spec = PLATFORM_SPECS.find((p) => p.id === platform) ?? PLATFORM_SPECS[0];

  const shortSideByQuality: Record<ExportQuality, number> = {
    '2160p': 2160,
    '1080p': 1080,
    '720p': 720,
    '480p': 480,
  };

  const bitrateByQuality: Record<ExportQuality, string> = {
    '2160p': '24M',
    '1080p': '8M',
    '720p': '4.5M',
    '480p': '2M',
  };

  const base = shortSideByQuality[quality];
  const makeEven = (n: number) => Math.round(n / 2) * 2;

  let width: number;
  let height: number;

  if (spec.ratioNum < spec.ratioDen) {
    // Portrait (9:16 or 4:5) -> short side is width
    width = base;
    height = makeEven((base * spec.ratioDen) / spec.ratioNum);
  } else if (spec.ratioNum > spec.ratioDen) {
    // Landscape (16:9) -> short side is height
    height = base;
    width = makeEven((base * spec.ratioNum) / spec.ratioDen);
  } else {
    width = base;
    height = base;
  }

  return {
    width,
    height,
    aspectLabel: spec.aspectRatio,
    bitrate: bitrateByQuality[quality],
  };
}

function toSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  const p = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

export function generateSrt(segments: CaptionSegment[], offsetStart = 0): string {
  return segments
    .map((seg, i) => {
      const s = Math.max(0, seg.start - offsetStart);
      const e = Math.max(s + 0.1, seg.end - offsetStart);
      return `${i + 1}\n${toSrtTimestamp(s)} --> ${toSrtTimestamp(e)}\n${seg.text.trim()}`;
    })
    .join('\n\n');
}

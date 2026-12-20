import type { FilterCategory, VideoEditSettings, VideoFilterPreset } from '../types/studio';

export const DEFAULT_VIDEO_EDIT: VideoEditSettings = {
  zoom: 1,
  panX: 0,
  panY: 0,
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
  rotation: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  speed: 1,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  vignette: 0,
  volume: 100,
  exposure: 0,
  hue: 0,
  fade: 0,
  sharpen: 0,
  cornerRadius: 0,
  fadeInSec: 0,
  fadeOutSec: 0,
  kenBurns: 'none',
  letterbox: 0,
  blurBgStrength: 20,
};

export const FILTER_CATEGORIES: FilterCategory[] = [
  'Cinema',
  'Film',
  'Vintage',
  'Moody',
  'Vivid',
  'Warm',
  'Cool',
  'B&W',
  'Portrait',
  'Cyber',
];

export const VIDEO_FILTERS: VideoFilterPreset[] = [
  {
    id: 'none',
    name: 'Original',
    category: 'Original',
    swatchGradient: ['#334155', '#64748b', '#94a3b8'],
  },
  // Cinema (6)
  {
    id: 'cinema-teal-orange',
    name: 'Teal & Orange',
    category: 'Cinema',
    contrast: 118,
    saturate: 122,
    sepia: 14,
    hueRotate: -8,
    overlayColor: '#0e7490',
    overlayOpacity: 0.14,
    overlayBlend: 'soft-light',
    vignette: 26,
    swatchGradient: ['#0f766e', '#1e293b', '#ea580c'],
  },
  {
    id: 'cinema-blockbuster',
    name: 'Blockbuster',
    category: 'Cinema',
    brightness: 98,
    contrast: 124,
    saturate: 112,
    hueRotate: -4,
    overlayColor: '#1d4ed8',
    overlayOpacity: 0.12,
    overlayBlend: 'overlay',
    vignette: 32,
    swatchGradient: ['#0c4a6e', '#1e3a8a', '#f59e0b'],
  },
  {
    id: 'cinema-anamorphic',
    name: 'Anamorphic',
    category: 'Cinema',
    brightness: 96,
    contrast: 116,
    saturate: 92,
    sepia: 10,
    overlayColor: '#0284c7',
    overlayOpacity: 0.14,
    overlayBlend: 'soft-light',
    vignette: 28,
    swatchGradient: ['#0f172a', '#0369a1', '#38bdf8'],
  },
  {
    id: 'cinema-dune-gold',
    name: 'Dune Gold',
    category: 'Cinema',
    brightness: 104,
    contrast: 115,
    saturate: 110,
    sepia: 34,
    hueRotate: -6,
    overlayColor: '#d97706',
    overlayOpacity: 0.16,
    overlayBlend: 'soft-light',
    vignette: 24,
    swatchGradient: ['#78350f', '#d97706', '#fde68a'],
  },
  {
    id: 'cinema-blade-dusk',
    name: 'Blade Dusk',
    category: 'Cinema',
    brightness: 94,
    contrast: 126,
    saturate: 108,
    hueRotate: -14,
    overlayColor: '#c2410c',
    overlayOpacity: 0.18,
    overlayBlend: 'overlay',
    vignette: 36,
    swatchGradient: ['#1c1917', '#9a3412', '#06b6d4'],
  },
  {
    id: 'cinema-a24-matte',
    name: 'A24 Matte',
    category: 'Cinema',
    brightness: 103,
    contrast: 92,
    saturate: 84,
    sepia: 12,
    overlayColor: '#3f6212',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    vignette: 18,
    swatchGradient: ['#365314', '#57534e', '#d6d3d1'],
  },

  // Film (6)
  {
    id: 'film-kodak-2383',
    name: 'Kodak 2383',
    category: 'Film',
    brightness: 102,
    contrast: 114,
    saturate: 116,
    sepia: 16,
    overlayColor: '#b45309',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    vignette: 18,
    swatchGradient: ['#451a03', '#b45309', '#fbbf24'],
  },
  {
    id: 'film-portra-400',
    name: 'Portra 400',
    category: 'Film',
    brightness: 106,
    contrast: 104,
    saturate: 108,
    sepia: 14,
    hueRotate: -3,
    overlayColor: '#fb7185',
    overlayOpacity: 0.08,
    overlayBlend: 'soft-light',
    swatchGradient: ['#9f1239', '#fb7185', '#fef3c7'],
  },
  {
    id: 'film-fuji-velvia',
    name: 'Fuji Velvia',
    category: 'Film',
    brightness: 102,
    contrast: 118,
    saturate: 138,
    hueRotate: 4,
    overlayColor: '#059669',
    overlayOpacity: 0.09,
    overlayBlend: 'soft-light',
    swatchGradient: ['#064e3b', '#10b981', '#ec4899'],
  },
  {
    id: 'film-cinestill-800t',
    name: 'CineStill 800T',
    category: 'Film',
    brightness: 98,
    contrast: 118,
    saturate: 115,
    hueRotate: -16,
    overlayColor: '#0891b2',
    overlayOpacity: 0.16,
    overlayBlend: 'soft-light',
    vignette: 24,
    swatchGradient: ['#164e63', '#06b6d4', '#f43f5e'],
  },
  {
    id: 'film-agfa-vista',
    name: 'Agfa Vista',
    category: 'Film',
    brightness: 105,
    contrast: 108,
    saturate: 122,
    sepia: 10,
    hueRotate: 6,
    swatchGradient: ['#1e40af', '#e11d48', '#facc15'],
  },
  {
    id: 'film-super-8',
    name: 'Super 8mm',
    category: 'Film',
    brightness: 101,
    contrast: 112,
    saturate: 90,
    sepia: 38,
    overlayColor: '#a16207',
    overlayOpacity: 0.15,
    overlayBlend: 'soft-light',
    vignette: 34,
    swatchGradient: ['#422006', '#a16207', '#fde047'],
  },

  // Vintage (6)
  {
    id: 'vintage-1970s',
    name: '1970s Fade',
    category: 'Vintage',
    brightness: 106,
    contrast: 90,
    saturate: 82,
    sepia: 42,
    overlayColor: '#ca8a04',
    overlayOpacity: 0.14,
    overlayBlend: 'soft-light',
    vignette: 22,
    swatchGradient: ['#713f12', '#ca8a04', '#fef08a'],
  },
  {
    id: 'vintage-vhs-90s',
    name: 'VHS 1994',
    category: 'Vintage',
    brightness: 102,
    contrast: 110,
    saturate: 118,
    sepia: 18,
    hueRotate: -12,
    overlayColor: '#7e22ce',
    overlayOpacity: 0.14,
    overlayBlend: 'screen',
    vignette: 26,
    swatchGradient: ['#3b0764', '#9333ea', '#22d3ee'],
  },
  {
    id: 'vintage-polaroid',
    name: 'Polaroid Instant',
    category: 'Vintage',
    brightness: 108,
    contrast: 94,
    saturate: 92,
    sepia: 26,
    hueRotate: -5,
    overlayColor: '#f59e0b',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    swatchGradient: ['#78350f', '#f59e0b', '#e0f2fe'],
  },
  {
    id: 'vintage-sepia-gold',
    name: 'Antique Sepia',
    category: 'Vintage',
    brightness: 100,
    contrast: 108,
    saturate: 65,
    sepia: 75,
    vignette: 30,
    swatchGradient: ['#451a03', '#92400e', '#fcd34d'],
  },
  {
    id: 'vintage-lomo',
    name: 'Lomo Cross',
    category: 'Vintage',
    brightness: 100,
    contrast: 128,
    saturate: 132,
    hueRotate: 14,
    overlayColor: '#047857',
    overlayOpacity: 0.12,
    overlayBlend: 'overlay',
    vignette: 38,
    swatchGradient: ['#065f46', '#059669', '#fde047'],
  },
  {
    id: 'vintage-faded-print',
    name: 'Faded Print',
    category: 'Vintage',
    brightness: 110,
    contrast: 84,
    saturate: 76,
    sepia: 22,
    overlayColor: '#64748b',
    overlayOpacity: 0.12,
    overlayBlend: 'screen',
    swatchGradient: ['#475569', '#94a3b8', '#f1f5f9'],
  },

  // Moody (6)
  {
    id: 'moody-dark-academia',
    name: 'Dark Academia',
    category: 'Moody',
    brightness: 90,
    contrast: 118,
    saturate: 74,
    sepia: 28,
    overlayColor: '#451a03',
    overlayOpacity: 0.2,
    overlayBlend: 'multiply',
    vignette: 36,
    swatchGradient: ['#1c1917', '#451a03', '#a16207'],
  },
  {
    id: 'moody-obsidian',
    name: 'Obsidian Night',
    category: 'Moody',
    brightness: 88,
    contrast: 126,
    saturate: 80,
    overlayColor: '#0f172a',
    overlayOpacity: 0.22,
    overlayBlend: 'multiply',
    vignette: 42,
    swatchGradient: ['#020617', '#1e293b', '#475569'],
  },
  {
    id: 'moody-forest-mist',
    name: 'Forest Mist',
    category: 'Moody',
    brightness: 94,
    contrast: 112,
    saturate: 82,
    hueRotate: 18,
    overlayColor: '#064e3b',
    overlayOpacity: 0.18,
    overlayBlend: 'soft-light',
    vignette: 28,
    swatchGradient: ['#022c22', '#065f46', '#6ee7b7'],
  },
  {
    id: 'moody-stormy-slate',
    name: 'Stormy Slate',
    category: 'Moody',
    brightness: 92,
    contrast: 120,
    saturate: 62,
    overlayColor: '#1e3a8a',
    overlayOpacity: 0.18,
    overlayBlend: 'soft-light',
    vignette: 34,
    swatchGradient: ['#0f172a', '#334155', '#64748b'],
  },
  {
    id: 'moody-velvet-plum',
    name: 'Velvet Plum',
    category: 'Moody',
    brightness: 93,
    contrast: 116,
    saturate: 90,
    hueRotate: -18,
    overlayColor: '#581c87',
    overlayOpacity: 0.2,
    overlayBlend: 'soft-light',
    vignette: 32,
    swatchGradient: ['#2e1065', '#581c87', '#c084fc'],
  },
  {
    id: 'moody-espresso',
    name: 'Espresso Matte',
    category: 'Moody',
    brightness: 92,
    contrast: 114,
    saturate: 78,
    sepia: 32,
    overlayColor: '#292524',
    overlayOpacity: 0.2,
    overlayBlend: 'multiply',
    vignette: 30,
    swatchGradient: ['#1c1917', '#44403c', '#a8a29e'],
  },

  // Vivid (6)
  {
    id: 'vivid-punch',
    name: 'Vivid Punch',
    category: 'Vivid',
    brightness: 104,
    contrast: 116,
    saturate: 148,
    swatchGradient: ['#ef4444', '#f59e0b', '#3b82f6'],
  },
  {
    id: 'vivid-tropical',
    name: 'Tropical Pop',
    category: 'Vivid',
    brightness: 106,
    contrast: 112,
    saturate: 155,
    hueRotate: 8,
    overlayColor: '#06b6d4',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    swatchGradient: ['#06b6d4', '#10b981', '#facc15'],
  },
  {
    id: 'vivid-hdr-crisp',
    name: 'HDR Crisp',
    category: 'Vivid',
    brightness: 102,
    contrast: 130,
    saturate: 136,
    swatchGradient: ['#1d4ed8', '#0ea5e9', '#f97316'],
  },
  {
    id: 'vivid-tokyo-day',
    name: 'Tokyo Pop',
    category: 'Vivid',
    brightness: 106,
    contrast: 114,
    saturate: 142,
    hueRotate: -6,
    overlayColor: '#ec4899',
    overlayOpacity: 0.09,
    overlayBlend: 'soft-light',
    swatchGradient: ['#ec4899', '#8b5cf6', '#38bdf8'],
  },
  {
    id: 'vivid-electric-summer',
    name: 'Summer Glow',
    category: 'Vivid',
    brightness: 108,
    contrast: 110,
    saturate: 145,
    sepia: 8,
    overlayColor: '#fb923c',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    swatchGradient: ['#f97316', '#facc15', '#38bdf8'],
  },
  {
    id: 'vivid-emerald-boost',
    name: 'Emerald Boost',
    category: 'Vivid',
    brightness: 103,
    contrast: 115,
    saturate: 140,
    hueRotate: 12,
    overlayColor: '#10b981',
    overlayOpacity: 0.11,
    overlayBlend: 'soft-light',
    swatchGradient: ['#047857', '#10b981', '#a3e635'],
  },

  // Warm (5)
  {
    id: 'warm-golden-hour',
    name: 'Golden Hour',
    category: 'Warm',
    brightness: 106,
    contrast: 108,
    saturate: 124,
    sepia: 26,
    overlayColor: '#f59e0b',
    overlayOpacity: 0.16,
    overlayBlend: 'soft-light',
    swatchGradient: ['#b45309', '#f59e0b', '#fef08a'],
  },
  {
    id: 'warm-sunset-coral',
    name: 'Sunset Coral',
    category: 'Warm',
    brightness: 104,
    contrast: 110,
    saturate: 122,
    sepia: 16,
    hueRotate: -8,
    overlayColor: '#f43f5e',
    overlayOpacity: 0.15,
    overlayBlend: 'soft-light',
    swatchGradient: ['#be123c', '#fb7185', '#fdba74'],
  },
  {
    id: 'warm-amber-honey',
    name: 'Amber Honey',
    category: 'Warm',
    brightness: 105,
    contrast: 106,
    saturate: 118,
    sepia: 36,
    overlayColor: '#d97706',
    overlayOpacity: 0.14,
    overlayBlend: 'soft-light',
    swatchGradient: ['#92400e', '#d97706', '#fde68a'],
  },
  {
    id: 'warm-california',
    name: 'California Sun',
    category: 'Warm',
    brightness: 110,
    contrast: 102,
    saturate: 118,
    sepia: 18,
    overlayColor: '#fb923c',
    overlayOpacity: 0.12,
    overlayBlend: 'screen',
    swatchGradient: ['#ea580c', '#fb923c', '#fef9c3'],
  },
  {
    id: 'warm-terracotta',
    name: 'Terracotta',
    category: 'Warm',
    brightness: 100,
    contrast: 114,
    saturate: 112,
    sepia: 30,
    hueRotate: -5,
    overlayColor: '#c2410c',
    overlayOpacity: 0.14,
    overlayBlend: 'soft-light',
    swatchGradient: ['#7c2d12', '#c2410c', '#fed7aa'],
  },

  // Cool (5)
  {
    id: 'cool-arctic',
    name: 'Arctic Blue',
    category: 'Cool',
    brightness: 104,
    contrast: 110,
    saturate: 94,
    hueRotate: -12,
    overlayColor: '#0284c7',
    overlayOpacity: 0.18,
    overlayBlend: 'soft-light',
    swatchGradient: ['#0c4a6e', '#0284c7', '#bae6fd'],
  },
  {
    id: 'cool-nordic',
    name: 'Nordic Crisp',
    category: 'Cool',
    brightness: 106,
    contrast: 106,
    saturate: 86,
    overlayColor: '#38bdf8',
    overlayOpacity: 0.12,
    overlayBlend: 'soft-light',
    swatchGradient: ['#1e3a8a', '#38bdf8', '#e0f2fe'],
  },
  {
    id: 'cool-glacier-mint',
    name: 'Glacier Mint',
    category: 'Cool',
    brightness: 105,
    contrast: 108,
    saturate: 96,
    hueRotate: 10,
    overlayColor: '#14b8a6',
    overlayOpacity: 0.15,
    overlayBlend: 'soft-light',
    swatchGradient: ['#115e59', '#14b8a6', '#ccfbf1'],
  },
  {
    id: 'cool-midnight-indigo',
    name: 'Midnight Indigo',
    category: 'Cool',
    brightness: 94,
    contrast: 118,
    saturate: 96,
    hueRotate: -18,
    overlayColor: '#3730a3',
    overlayOpacity: 0.2,
    overlayBlend: 'soft-light',
    vignette: 26,
    swatchGradient: ['#1e1b4b', '#4338ca', '#818cf8'],
  },
  {
    id: 'cool-oceanic',
    name: 'Oceanic Deep',
    category: 'Cool',
    brightness: 98,
    contrast: 114,
    saturate: 114,
    hueRotate: -8,
    overlayColor: '#0e7490',
    overlayOpacity: 0.18,
    overlayBlend: 'soft-light',
    swatchGradient: ['#164e63', '#0891b2', '#67e8f9'],
  },

  // B&W (5)
  {
    id: 'bw-noir-35mm',
    name: 'Noir 35mm',
    category: 'B&W',
    brightness: 96,
    contrast: 142,
    grayscale: 100,
    vignette: 38,
    swatchGradient: ['#09090b', '#3f3f46', '#e4e4e7'],
  },
  {
    id: 'bw-leica-mono',
    name: 'Leica Mono',
    category: 'B&W',
    brightness: 102,
    contrast: 126,
    grayscale: 100,
    vignette: 18,
    swatchGradient: ['#18181b', '#52525b', '#fafafa'],
  },
  {
    id: 'bw-silver-gelatin',
    name: 'Silver Gelatin',
    category: 'B&W',
    brightness: 105,
    contrast: 114,
    grayscale: 100,
    sepia: 12,
    swatchGradient: ['#27272a', '#71717a', '#f4f4f5'],
  },
  {
    id: 'bw-high-key',
    name: 'High Key B&W',
    category: 'B&W',
    brightness: 116,
    contrast: 112,
    grayscale: 100,
    swatchGradient: ['#52525b', '#a1a1aa', '#ffffff'],
  },
  {
    id: 'bw-charcoal-matte',
    name: 'Charcoal Matte',
    category: 'B&W',
    brightness: 94,
    contrast: 96,
    grayscale: 100,
    vignette: 26,
    swatchGradient: ['#18181b', '#3f3f46', '#a1a1aa'],
  },

  // Portrait (5)
  {
    id: 'portrait-soft-skin',
    name: 'Soft Studio',
    category: 'Portrait',
    brightness: 106,
    contrast: 98,
    saturate: 104,
    sepia: 8,
    overlayColor: '#fda4af',
    overlayOpacity: 0.08,
    overlayBlend: 'soft-light',
    swatchGradient: ['#be185d', '#fda4af', '#fff1f2'],
  },
  {
    id: 'portrait-peach-glow',
    name: 'Peach Glow',
    category: 'Portrait',
    brightness: 107,
    contrast: 104,
    saturate: 112,
    sepia: 12,
    overlayColor: '#fb923c',
    overlayOpacity: 0.1,
    overlayBlend: 'soft-light',
    swatchGradient: ['#c2410c', '#fdba74', '#fff7ed'],
  },
  {
    id: 'portrait-clean-editorial',
    name: 'Clean Editorial',
    category: 'Portrait',
    brightness: 104,
    contrast: 108,
    saturate: 96,
    swatchGradient: ['#334155', '#94a3b8', '#f8fafc'],
  },
  {
    id: 'portrait-cream-silk',
    name: 'Cream Silk',
    category: 'Portrait',
    brightness: 108,
    contrast: 94,
    saturate: 92,
    sepia: 16,
    overlayColor: '#fef3c7',
    overlayOpacity: 0.12,
    overlayBlend: 'soft-light',
    swatchGradient: ['#78716c', '#d6d3d1', '#fefce8'],
  },
  {
    id: 'portrait-rose-quartz',
    name: 'Rose Quartz',
    category: 'Portrait',
    brightness: 105,
    contrast: 102,
    saturate: 106,
    hueRotate: -5,
    overlayColor: '#f472b6',
    overlayOpacity: 0.12,
    overlayBlend: 'soft-light',
    swatchGradient: ['#9d174d', '#f472b6', '#fce7f3'],
  },

  // Cyber (5)
  {
    id: 'cyber-neon-tokyo',
    name: 'Neon Tokyo',
    category: 'Cyber',
    brightness: 98,
    contrast: 128,
    saturate: 148,
    hueRotate: -24,
    overlayColor: '#d946ef',
    overlayOpacity: 0.18,
    overlayBlend: 'overlay',
    vignette: 28,
    swatchGradient: ['#4a044e', '#d946ef', '#06b6d4'],
  },
  {
    id: 'cyber-synthwave',
    name: 'Synthwave 84',
    category: 'Cyber',
    brightness: 98,
    contrast: 124,
    saturate: 140,
    hueRotate: -32,
    overlayColor: '#7c3aed',
    overlayOpacity: 0.2,
    overlayBlend: 'soft-light',
    vignette: 26,
    swatchGradient: ['#2e1065', '#ec4899', '#facc15'],
  },
  {
    id: 'cyber-matrix',
    name: 'Matrix Green',
    category: 'Cyber',
    brightness: 96,
    contrast: 126,
    saturate: 112,
    hueRotate: 42,
    overlayColor: '#16a34a',
    overlayOpacity: 0.2,
    overlayBlend: 'soft-light',
    vignette: 32,
    swatchGradient: ['#052e16', '#16a34a', '#4ade80'],
  },
  {
    id: 'cyber-vapor-pink',
    name: 'Vaporwave',
    category: 'Cyber',
    brightness: 104,
    contrast: 112,
    saturate: 132,
    hueRotate: -18,
    overlayColor: '#f472b6',
    overlayOpacity: 0.2,
    overlayBlend: 'screen',
    swatchGradient: ['#312e81', '#f472b6', '#67e8f9'],
  },
  {
    id: 'cyber-infrared',
    name: 'Infrared Pulse',
    category: 'Cyber',
    brightness: 100,
    contrast: 132,
    saturate: 150,
    hueRotate: 145,
    overlayColor: '#e11d48',
    overlayOpacity: 0.16,
    overlayBlend: 'overlay',
    vignette: 24,
    swatchGradient: ['#4c0519', '#e11d48', '#fb7185'],
  },
];

export function getVideoFilterById(id: string): VideoFilterPreset {
  return VIDEO_FILTERS.find((f) => f.id === id) ?? VIDEO_FILTERS[0];
}

function lerp(base: number, target: number | undefined, t: number): number {
  if (target === undefined) return base;
  return base + (target - base) * t;
}

/**
 * Builds a single CSS / Canvas2D `filter` string combining manual video edit
 * adjustments with the active color filter preset scaled by intensity (0..100).
 */
export function buildCombinedVideoCssFilter(
  edit: VideoEditSettings,
  filter: VideoFilterPreset,
  intensityPct: number
): string {
  const t = filter.id === 'none' ? 0 : Math.max(0, Math.min(1, intensityPct / 100));

  const fBright = lerp(100, filter.brightness, t);
  const fContrast = lerp(100, filter.contrast, t);
  const fSat = lerp(100, filter.saturate, t);
  const fSepia = lerp(0, filter.sepia, t);
  const fGray = lerp(0, filter.grayscale, t);
  const fHue = lerp(0, filter.hueRotate, t);
  const fInvert = lerp(0, filter.invert, t);

  const warmthSepia = edit.warmth > 0 ? edit.warmth * 0.65 : 0;
  const warmthHue = edit.warmth < 0 ? edit.warmth * 0.45 : -edit.warmth * 0.12;
  const exposureFactor = 1 + ((edit.exposure ?? 0) / 100) * 0.85;
  const fadeVal = Math.max(0, Math.min(60, edit.fade ?? 0));
  const sharpenVal = Math.max(0, Math.min(100, edit.sharpen ?? 0));

  // Matte fade gently lifts brightness & lowers contrast; clarity/sharpen boosts micro-contrast & slight saturation
  const fadeBrightMult = 1 + (fadeVal / 100) * 0.16;
  const fadeContrastMult = 1 - (fadeVal / 100) * 0.34;
  const clarityContrastMult = 1 + (sharpenVal / 100) * 0.24;
  const claritySatMult = 1 + (sharpenVal / 100) * 0.1;

  const totalBrightness = Math.max(
    25,
    Math.min(220, Math.round((edit.brightness * fBright * exposureFactor * fadeBrightMult) / 100))
  );
  const totalContrast = Math.max(
    40,
    Math.min(220, Math.round((edit.contrast * fContrast * fadeContrastMult * clarityContrastMult) / 100))
  );
  const totalSat = Math.max(
    0,
    Math.min(260, Math.round((edit.saturation * fSat * claritySatMult) / 100))
  );
  const totalSepia = Math.min(100, Math.round(fSepia + warmthSepia + fadeVal * 0.08));
  const totalGray = Math.min(100, Math.round(fGray));
  const totalHue = Math.round(fHue + warmthHue + (edit.hue ?? 0));
  const totalInvert = Math.min(100, Math.round(fInvert));

  const parts: string[] = [];
  if (totalBrightness !== 100) parts.push(`brightness(${totalBrightness}%)`);
  if (totalContrast !== 100) parts.push(`contrast(${totalContrast}%)`);
  if (totalSat !== 100) parts.push(`saturate(${totalSat}%)`);
  if (totalSepia > 0) parts.push(`sepia(${totalSepia}%)`);
  if (totalGray > 0) parts.push(`grayscale(${totalGray}%)`);
  if (totalHue !== 0) parts.push(`hue-rotate(${totalHue}deg)`);
  if (totalInvert > 0) parts.push(`invert(${totalInvert}%)`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function computeVideoTransformCss(edit: VideoEditSettings): string {
  const totalAngle = edit.rotation + edit.straighten;
  const sx = edit.zoom * (edit.flipH ? -1 : 1);
  const sy = edit.zoom * (edit.flipV ? -1 : 1);
  const parts: string[] = [];
  if (edit.panX !== 0 || edit.panY !== 0) {
    parts.push(`translate(${edit.panX.toFixed(2)}%, ${edit.panY.toFixed(2)}%)`);
  }
  if (totalAngle !== 0) {
    parts.push(`rotate(${totalAngle}deg)`);
  }
  if (sx !== 1 || sy !== 1) {
    parts.push(`scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function computeVideoClipPathCss(edit: VideoEditSettings): string | undefined {
  if (
    edit.cropTop === 0 &&
    edit.cropRight === 0 &&
    edit.cropBottom === 0 &&
    edit.cropLeft === 0
  ) {
    return undefined;
  }
  return `inset(${edit.cropTop}% ${edit.cropRight}% ${edit.cropBottom}% ${edit.cropLeft}%)`;
}

export function hasActiveVideoEdits(edit: VideoEditSettings): boolean {
  return (
    edit.zoom !== 1 ||
    edit.panX !== 0 ||
    edit.panY !== 0 ||
    edit.cropTop !== 0 ||
    edit.cropRight !== 0 ||
    edit.cropBottom !== 0 ||
    edit.cropLeft !== 0 ||
    edit.rotation !== 0 ||
    edit.straighten !== 0 ||
    edit.flipH ||
    edit.flipV ||
    edit.speed !== 1 ||
    edit.brightness !== 100 ||
    edit.contrast !== 100 ||
    edit.saturation !== 100 ||
    edit.warmth !== 0 ||
    edit.vignette !== 0 ||
    edit.volume !== 100 ||
    (edit.exposure ?? 0) !== 0 ||
    (edit.hue ?? 0) !== 0 ||
    (edit.fade ?? 0) !== 0 ||
    (edit.sharpen ?? 0) !== 0 ||
    (edit.cornerRadius ?? 0) !== 0 ||
    (edit.fadeInSec ?? 0) !== 0 ||
    (edit.fadeOutSec ?? 0) !== 0 ||
    (edit.kenBurns ?? 'none') !== 'none' ||
    (edit.letterbox ?? 0) !== 0 ||
    (edit.blurBgStrength ?? 20) !== 20
  );
}

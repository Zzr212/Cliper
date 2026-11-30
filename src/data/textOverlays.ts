import type { TextOverlayAnimation, TextOverlayItem } from '../types/studio';

export interface TextFontOption {
  id: string;
  label: string;
  fontFamily: string;
  defaultWeight: number;
}

export const TEXT_FONT_OPTIONS: TextFontOption[] = [
  { id: 'inter', label: 'Inter Clean', fontFamily: '"Inter", system-ui, sans-serif', defaultWeight: 700 },
  { id: 'montserrat', label: 'Montserrat', fontFamily: '"Montserrat", sans-serif', defaultWeight: 800 },
  { id: 'oswald', label: 'Oswald Tall', fontFamily: '"Oswald", sans-serif', defaultWeight: 700 },
  { id: 'bebas', label: 'Bebas Impact', fontFamily: '"Bebas Neue", Impact, sans-serif', defaultWeight: 400 },
  { id: 'playfair', label: 'Playfair Serif', fontFamily: '"Playfair Display", Georgia, serif', defaultWeight: 700 },
  { id: 'space', label: 'Space Grotesk', fontFamily: '"Space Grotesk", sans-serif', defaultWeight: 700 },
  { id: 'syne', label: 'Syne Editorial', fontFamily: '"Syne", sans-serif', defaultWeight: 800 },
  { id: 'jakarta', label: 'Jakarta Bold', fontFamily: '"Plus Jakarta Sans", sans-serif', defaultWeight: 800 },
  { id: 'mono', label: 'JetBrains Mono', fontFamily: '"JetBrains Mono", monospace', defaultWeight: 700 },
  { id: 'georgia', label: 'Classic Serif', fontFamily: 'Georgia, serif', defaultWeight: 700 },
];

export const TEXT_COLOR_SWATCHES = [
  '#FFFFFF',
  '#09090B',
  '#FFE600',
  '#0A84FF',
  '#FF3B30',
  '#30D158',
  '#FF9F0A',
  '#AF52DE',
  '#FF2D55',
  '#64D2FF',
];

export const TEXT_BG_SWATCHES = [
  { label: 'None', color: '#000000', opacity: 0 },
  { label: 'Dark Glass', color: '#09090B', opacity: 0.72 },
  { label: 'Pure Black', color: '#000000', opacity: 0.92 },
  { label: 'White Pill', color: '#FFFFFF', opacity: 0.92 },
  { label: 'Apple Blue', color: '#0071E3', opacity: 0.9 },
  { label: 'Viral Yellow', color: '#FFE600', opacity: 0.94 },
  { label: 'Neon Red', color: '#FF3B30', opacity: 0.9 },
  { label: 'Purple', color: '#AF52DE', opacity: 0.88 },
];

export const TEXT_ANIMATION_OPTIONS: {
  id: TextOverlayAnimation;
  label: string;
  previewClass: string;
}[] = [
  { id: 'none', label: 'None', previewClass: '' },
  { id: 'fade', label: 'Fade In', previewClass: 'anim-fade' },
  { id: 'pop', label: 'Pop Elastic', previewClass: 'anim-pop-elastic' },
  { id: 'slide-up', label: 'Slide Up', previewClass: 'anim-slide-up' },
  { id: 'slide-down', label: 'Slide Down', previewClass: 'anim-slide-down' },
  { id: 'zoom-in', label: 'Punch Zoom', previewClass: 'anim-punch-zoom' },
  { id: 'bounce', label: 'Bounce', previewClass: 'anim-bounce' },
  { id: 'typewriter', label: 'Typewriter', previewClass: 'preview-loop-type' },
  { id: 'blur-reveal', label: 'Blur Reveal', previewClass: 'anim-blur-reveal' },
  { id: 'glitch', label: 'Neon Flicker', previewClass: 'anim-neon-flicker' },
  { id: 'glow', label: 'Glow Beat', previewClass: 'anim-glow-beat' },
];

export function createDefaultTextOverlay(
  timelineStart: number,
  timelineEnd: number,
  index = 0
): TextOverlayItem {
  const safeStart = Math.max(0, Math.round(timelineStart * 100) / 100);
  const safeEnd = Math.max(safeStart + 0.5, Math.round(timelineEnd * 100) / 100);
  return {
    id: `text-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    text: index === 0 ? 'Your Title Here' : `Text Layer ${index + 1}`,
    start: safeStart,
    end: safeEnd,
    x: 50,
    y: Math.min(72, 24 + (index % 4) * 14),
    scale: 1,
    rotation: 0,
    fontFamily: TEXT_FONT_OPTIONS[0].fontFamily,
    fontWeight: 800,
    fontSize: 56,
    color: '#FFFFFF',
    bgColor: '#09090B',
    bgOpacity: 0.65,
    strokeColor: '#000000',
    strokeWidth: 0,
    opacity: 1,
    align: 'center',
    uppercase: false,
    animation: 'pop',
  };
}

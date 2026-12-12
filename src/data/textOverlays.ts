import type { TextOverlayAnimation, TextOverlayItem } from '../types/studio';

export interface TextFontOption {
  id: string;
  label: string;
  fontFamily: string;
  defaultWeight: number;
}

export interface TextStylePreset {
  id: string;
  label: string;
  patch: Partial<TextOverlayItem>;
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

export const TEXT_STYLE_PRESETS: TextStylePreset[] = [
  {
    id: 'clean-glass',
    label: 'Clean Glass',
    patch: {
      fontFamily: '"Plus Jakarta Sans", sans-serif',
      fontWeight: 800,
      fillStyle: 'solid',
      color: '#FFFFFF',
      bgColor: '#09090B',
      bgOpacity: 0.62,
      strokeWidth: 0,
      borderRadius: 14,
      letterSpacing: -0.01,
      shadowIntensity: 1,
      uppercase: false,
    },
  },
  {
    id: 'hollow-outline',
    label: 'Hollow Outline',
    patch: {
      fontFamily: '"Montserrat", sans-serif',
      fontWeight: 800,
      fillStyle: 'hollow-outline',
      color: '#FFFFFF',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#FFFFFF',
      strokeWidth: 3,
      borderRadius: 0,
      letterSpacing: 0.05,
      shadowIntensity: 0.8,
      uppercase: true,
    },
  },
  {
    id: 'frosted-blur',
    label: 'Frosted Blur',
    patch: {
      fontFamily: '"Syne", sans-serif',
      fontWeight: 800,
      fillStyle: 'frosted-glass',
      color: '#FFFFFF',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#FFFFFF',
      strokeWidth: 2,
      borderRadius: 12,
      letterSpacing: 0.04,
      shadowIntensity: 1.1,
      uppercase: true,
    },
  },
  {
    id: 'rainbow-letters',
    label: 'Multi-Color',
    patch: {
      fontFamily: '"Montserrat", sans-serif',
      fontWeight: 800,
      fillStyle: 'multi-letter',
      gradientColors: ['#FF3B30', '#FF9F0A', '#FFE600', '#30D158', '#0A84FF', '#BF5AF2'],
      color: '#FFFFFF',
      bgColor: '#09090B',
      bgOpacity: 0,
      strokeColor: '#09090B',
      strokeWidth: 3,
      borderRadius: 12,
      letterSpacing: 0.02,
      shadowIntensity: 1.2,
      uppercase: true,
    },
  },
  {
    id: 'cyber-gradient',
    label: 'Cyber Gradient',
    patch: {
      fontFamily: '"Space Grotesk", sans-serif',
      fontWeight: 800,
      fillStyle: 'multi-gradient',
      gradientColors: ['#38BDF8', '#818CF8', '#F472B6'],
      color: '#38BDF8',
      bgColor: '#09090B',
      bgOpacity: 0.55,
      strokeColor: '#000000',
      strokeWidth: 0,
      borderRadius: 14,
      letterSpacing: 0.03,
      shadowIntensity: 1.3,
      uppercase: true,
    },
  },
  {
    id: 'neon-tube',
    label: 'Neon Hollow',
    patch: {
      fontFamily: '"Bebas Neue", Impact, sans-serif',
      fontWeight: 400,
      fillStyle: 'neon-hollow',
      color: '#38BDF8',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#38BDF8',
      strokeWidth: 3,
      borderRadius: 0,
      letterSpacing: 0.09,
      shadowIntensity: 1.8,
      uppercase: true,
    },
  },
  {
    id: 'liquid-chrome',
    label: 'Liquid Chrome',
    patch: {
      fontFamily: '"Syne", sans-serif',
      fontWeight: 800,
      fillStyle: 'chrome-metal',
      color: '#E2E8F0',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#0F172A',
      strokeWidth: 1,
      borderRadius: 0,
      letterSpacing: 0.05,
      shadowIntensity: 1.4,
      uppercase: true,
    },
  },
  {
    id: 'extrude-3d',
    label: '3D Block',
    patch: {
      fontFamily: '"Montserrat", sans-serif',
      fontWeight: 800,
      fillStyle: 'extrude-3d',
      color: '#FFE600',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#0F172A',
      strokeWidth: 2,
      borderRadius: 0,
      letterSpacing: 0.04,
      shadowIntensity: 1.4,
      uppercase: true,
    },
  },
  {
    id: 'viral-punch',
    label: 'Viral Yellow',
    patch: {
      fontFamily: '"Montserrat", sans-serif',
      fontWeight: 800,
      fillStyle: 'solid',
      color: '#09090B',
      bgColor: '#FFE600',
      bgOpacity: 0.96,
      strokeWidth: 0,
      borderRadius: 12,
      letterSpacing: 0.02,
      shadowIntensity: 1.2,
      uppercase: true,
    },
  },
  {
    id: 'cinema-outline',
    label: 'Bold Impact',
    patch: {
      fontFamily: '"Bebas Neue", Impact, sans-serif',
      fontWeight: 400,
      fillStyle: 'solid',
      color: '#FFFFFF',
      bgColor: '#000000',
      bgOpacity: 0,
      strokeColor: '#000000',
      strokeWidth: 4,
      borderRadius: 0,
      letterSpacing: 0.06,
      shadowIntensity: 1.5,
      uppercase: true,
    },
  },
  {
    id: 'editorial-serif',
    label: 'Editorial',
    patch: {
      fontFamily: '"Playfair Display", Georgia, serif',
      fontWeight: 700,
      fillStyle: 'solid',
      color: '#FFFFFF',
      bgColor: '#09090B',
      bgOpacity: 0.45,
      strokeWidth: 0,
      borderRadius: 6,
      letterSpacing: 0.02,
      shadowIntensity: 1.2,
      uppercase: false,
    },
  },
  {
    id: 'gold-luxury',
    label: 'Luxury Gold',
    patch: {
      fontFamily: '"Playfair Display", Georgia, serif',
      fontWeight: 700,
      fillStyle: 'multi-gradient',
      gradientColors: ['#FFF7CC', '#FACC15', '#D97706', '#FEF08A'],
      color: '#FACC15',
      bgColor: '#09090B',
      bgOpacity: 0.35,
      strokeColor: '#000000',
      strokeWidth: 0,
      borderRadius: 8,
      letterSpacing: 0.05,
      shadowIntensity: 1.4,
      uppercase: true,
    },
  },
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
  { label: 'Studio Blue', color: '#0071E3', opacity: 0.9 },
  { label: 'Viral Yellow', color: '#FFE600', opacity: 0.94 },
  { label: 'Neon Red', color: '#FF3B30', opacity: 0.9 },
  { label: 'Purple', color: '#AF52DE', opacity: 0.88 },
];

export const TEXT_ANIMATION_OPTIONS: {
  id: TextOverlayAnimation;
  label: string;
  previewClass: string;
  badge?: string;
}[] = [
  { id: 'none', label: 'None', previewClass: '' },
  { id: 'typewriter', label: 'Typewriter', previewClass: 'preview-loop-type', badge: 'Live' },
  { id: 'letter-wave', label: 'Letter Wave', previewClass: 'text-anim-wave', badge: 'New' },
  { id: 'letter-drop', label: 'Letter Drop', previewClass: 'text-anim-slide-down', badge: 'New' },
  { id: 'letter-pop', label: 'Letter Pop', previewClass: 'text-anim-pop', badge: 'New' },
  { id: 'karaoke-sweep', label: 'Karaoke Sweep', previewClass: 'text-anim-glow', badge: 'New' },
  { id: 'split-reveal', label: 'Split Reveal', previewClass: 'text-anim-split', badge: 'New' },
  { id: 'kinetic-tracking', label: 'Expand Track', previewClass: 'text-anim-blur-reveal', badge: 'New' },
  { id: 'swing-3d', label: '3D Flip Swing', previewClass: 'text-anim-swing3d', badge: 'New' },
  { id: 'fade', label: 'Fade In', previewClass: 'text-anim-fade' },
  { id: 'pop', label: 'Pop Elastic', previewClass: 'text-anim-pop' },
  { id: 'slide-up', label: 'Slide Up', previewClass: 'text-anim-slide-up' },
  { id: 'slide-down', label: 'Slide Down', previewClass: 'text-anim-slide-down' },
  { id: 'zoom-in', label: 'Punch Zoom', previewClass: 'text-anim-zoom-in' },
  { id: 'bounce', label: 'Bounce', previewClass: 'text-anim-bounce' },
  { id: 'blur-reveal', label: 'Blur Reveal', previewClass: 'text-anim-blur-reveal' },
  { id: 'glitch', label: 'Neon Flicker', previewClass: 'text-anim-glitch' },
  { id: 'glow', label: 'Glow Beat', previewClass: 'text-anim-glow' },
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
    fillStyle: 'solid',
    bgColor: '#09090B',
    bgOpacity: 0.65,
    strokeColor: '#000000',
    strokeWidth: 0,
    opacity: 1,
    align: 'center',
    uppercase: false,
    animation: 'pop',
    animationDuration: 1.2,
    animationLoop: true,
    letterSpacing: 0,
    borderRadius: 12,
    shadowIntensity: 1,
  };
}

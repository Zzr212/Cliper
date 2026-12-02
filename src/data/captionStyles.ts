import type {
  AnimationCategory,
  CaptionAnimation,
  CaptionFrameStyle,
  CaptionStylePreset,
  StyleCategory,
} from '../types/studio';

export const STYLE_CATEGORIES: StyleCategory[] = [
  'Apple Classic',
  'TikTok Viral',
  'Reels',
  'Podcast',
  'Cinema',
  'Neon',
  'Minimal',
  'Bold',
  'Retro',
  'Contrast',
];

export const ANIMATION_CATEGORIES: AnimationCategory[] = [
  'Kinetic & Pop',
  'Rhythm & Karaoke',
  'Slide & Motion',
  'Focus & Cinema',
  '3D & Perspective',
  'Elastic & Wave',
  'Glow & Neon',
  'Type & Classic',
];

export const ANIMATION_OPTIONS: {
  id: CaptionAnimation;
  label: string;
  category: AnimationCategory;
  desc: string;
}[] = [
  // Kinetic & Pop (8)
  { id: 'word-pop', label: 'Word Pop', category: 'Kinetic & Pop', desc: 'Each word pops in sync with speech' },
  { id: 'pop-elastic', label: 'Elastic Pop', category: 'Kinetic & Pop', desc: 'Snappy elastic bounce on entry' },
  { id: 'stamp-drop', label: 'Stamp Drop', category: 'Kinetic & Pop', desc: 'Bold stamp landing from enlarged scale' },
  { id: 'punch-zoom', label: 'Punch Zoom', category: 'Kinetic & Pop', desc: 'Fast punchy zoom onto focus words' },
  { id: 'snap-in', label: 'Snap In', category: 'Kinetic & Pop', desc: 'Crisp direct cut with zero lag' },
  { id: 'scale-snap', label: 'Scale Snap', category: 'Kinetic & Pop', desc: 'Dynamic settle down to size' },
  { id: 'impact-slam', label: 'Impact Slam', category: 'Kinetic & Pop', desc: 'High-energy slam with subtle tilt' },
  { id: 'micro-pulse', label: 'Micro Pulse', category: 'Kinetic & Pop', desc: 'Subtle studio pulse on each phrase' },

  // Rhythm & Karaoke (12)
  { id: 'cube-hop', label: 'Cube Hop', category: 'Rhythm & Karaoke', desc: 'A tiny glowing cube hops onto each spoken word' },
  { id: 'dot-bounce', label: 'Orb Bounce', category: 'Rhythm & Karaoke', desc: 'Bouncing luminous dot tracks speech rhythm' },
  { id: 'beam-slide', label: 'Laser Tracker', category: 'Rhythm & Karaoke', desc: 'Glowing beam glides beneath each spoken word' },
  { id: 'ring-focus', label: 'Focus Ring', category: 'Rhythm & Karaoke', desc: 'Pulsing target ring frames active speech' },
  { id: 'spark-jump', label: 'Diamond Jump', category: 'Rhythm & Karaoke', desc: 'Spinning star leaps across words as you speak' },
  { id: 'karaoke', label: 'Karaoke Fill', category: 'Rhythm & Karaoke', desc: 'Spoken words progressively light up' },
  { id: 'karaoke-glow', label: 'Karaoke Glow', category: 'Rhythm & Karaoke', desc: 'Glowing karaoke trail across speech' },
  { id: 'karaoke-box', label: 'Karaoke Box', category: 'Rhythm & Karaoke', desc: 'Highlight box tracks every word' },
  { id: 'word-underline', label: 'Word Underline', category: 'Rhythm & Karaoke', desc: 'Active word gets an accent underline' },
  { id: 'beat-bounce', label: 'Beat Bounce', category: 'Rhythm & Karaoke', desc: 'Active word bounces to the beat' },
  { id: 'rhythm-step', label: 'Rhythm Step', category: 'Rhythm & Karaoke', desc: 'Words illuminate step by step' },
  { id: 'spotlight-word', label: 'Spotlight Word', category: 'Rhythm & Karaoke', desc: 'Spotlight focus only on current word' },

  // Slide & Motion (10)
  { id: 'word-conveyor', label: 'Word Conveyor', category: 'Slide & Motion', desc: 'Words rise from below while previous fades upward' },
  { id: 'slide-up', label: 'Slide Up', category: 'Slide & Motion', desc: 'Smooth upward slide entrance' },
  { id: 'slide-down', label: 'Slide Down', category: 'Slide & Motion', desc: 'Clean downward drop entrance' },
  { id: 'slide-left', label: 'Slide Left', category: 'Slide & Motion', desc: 'Horizontal sweep in from right' },
  { id: 'slide-right', label: 'Slide Right', category: 'Slide & Motion', desc: 'Horizontal sweep in from left' },
  { id: 'diagonal-rise', label: 'Diagonal Rise', category: 'Slide & Motion', desc: 'Diagonal lift with gentle scale' },
  { id: 'glide-up', label: 'Glide Air', category: 'Slide & Motion', desc: 'Fluid airy tracking entrance' },
  { id: 'curtain-up', label: 'Curtain Reveal', category: 'Slide & Motion', desc: 'Masked upward curtain reveal' },
  { id: 'whip-left', label: 'Whip Left', category: 'Slide & Motion', desc: 'Fast inertial whip to the left' },
  { id: 'whip-right', label: 'Whip Right', category: 'Slide & Motion', desc: 'Fast inertial whip to the right' },

  // Focus & Cinema (7)
  { id: 'hollow-glass', label: 'Hollow Glass', category: 'Focus & Cinema', desc: 'Transparent blurred letter interior with crisp outlines' },
  { id: 'blur-reveal', label: 'Blur Reveal', category: 'Focus & Cinema', desc: 'Sharpens from a soft lens blur' },
  { id: 'cinema-focus', label: 'Cinema Focus', category: 'Focus & Cinema', desc: 'Cinematic rack-focus reveal' },
  { id: 'soft-bloom', label: 'Soft Bloom', category: 'Focus & Cinema', desc: 'Warm entry with delicate glow' },
  { id: 'ghost-fade', label: 'Ghost Fade', category: 'Focus & Cinema', desc: 'Translucent floating fade-in' },
  { id: 'mist-in', label: 'Mist In', category: 'Focus & Cinema', desc: 'Lateral emergence through soft mist' },
  { id: 'iris-open', label: 'Iris Open', category: 'Focus & Cinema', desc: 'Circular cinema iris reveal' },

  // 3D & Perspective (6)
  { id: 'flip-x', label: '3D Flip X', category: '3D & Perspective', desc: 'Vertical 3D perspective flip' },
  { id: 'flip-y', label: '3D Flip Y', category: '3D & Perspective', desc: 'Horizontal 3D card turn' },
  { id: 'tilt-rise', label: 'Tilt Rise', category: '3D & Perspective', desc: 'Rises while straightening level' },
  { id: 'swing-in', label: 'Swing In', category: '3D & Perspective', desc: 'Pendulum swing from top pivot' },
  { id: 'orbit-drop', label: 'Orbit Drop', category: '3D & Perspective', desc: 'Deep spatial drop into frame' },
  { id: 'card-flip', label: 'Card Flip', category: '3D & Perspective', desc: 'Fast 90° cover card flip' },

  // Elastic & Wave (6)
  { id: 'bounce', label: 'Bounce', category: 'Elastic & Wave', desc: 'Elastic bounce on phrase start' },
  { id: 'spring-up', label: 'Spring Up', category: 'Elastic & Wave', desc: 'Spring physics rise from below' },
  { id: 'rubber-band', label: 'Rubber Band', category: 'Elastic & Wave', desc: 'Elastic stretch across the frame' },
  { id: 'wave', label: 'Wave Flow', category: 'Elastic & Wave', desc: 'Flowing wave on active word' },
  { id: 'float-hover', label: 'Float Hover', category: 'Elastic & Wave', desc: 'Continuous gentle hover motion' },
  { id: 'jello-pop', label: 'Jello Pop', category: 'Elastic & Wave', desc: 'Playful skew-bounce jello pop' },

  // Glow & Neon (7)
  { id: 'wavy-trail', label: 'Wavy Trail', category: 'Glow & Neon', desc: 'Organic curving ribbon snakes nearby with fading tail' },
  { id: 'glow-beat', label: 'Glow Beat', category: 'Glow & Neon', desc: 'Pulsing luminance highlight' },
  { id: 'neon-flicker', label: 'Neon Flicker', category: 'Glow & Neon', desc: 'Realistic neon tube ignition' },
  { id: 'cyber-pulse', label: 'Cyber Pulse', category: 'Glow & Neon', desc: 'Continuous electric neon pulse' },
  { id: 'laser-sweep', label: 'Laser Sweep', category: 'Glow & Neon', desc: 'Fast light sweep from the left' },
  { id: 'halo-flash', label: 'Halo Flash', category: 'Glow & Neon', desc: 'Brief flash settling into focus' },
  { id: 'prism-shift', label: 'Prism Shift', category: 'Glow & Neon', desc: 'Spectral color shift entrance' },

  // Type & Classic (6)
  { id: 'typewriter', label: 'Typewriter', category: 'Type & Classic', desc: 'Word-by-word typing rhythm' },
  { id: 'typewriter-cursor', label: 'Terminal Cursor', category: 'Type & Classic', desc: 'Typed words with blinking cursor' },
  { id: 'word-reveal', label: 'Word Reveal', category: 'Type & Classic', desc: 'Words stay visible as spoken' },
  { id: 'wipe-right', label: 'Wipe Right', category: 'Type & Classic', desc: 'Smooth horizontal wipe reveal' },
  { id: 'fade', label: 'Cinema Fade', category: 'Type & Classic', desc: 'Clean understated film fade' },
  { id: 'none', label: 'Static (None)', category: 'Type & Classic', desc: 'Static caption with no motion' },
];

export const FRAME_STYLES: {
  id: CaptionFrameStyle;
  label: string;
  desc: string;
}[] = [
  { id: 'none', label: 'No Frame', desc: 'Clean text directly over video' },
  { id: 'solid-card', label: 'Studio Card', desc: 'Solid clean backdrop behind text' },
  { id: 'frosted-glass', label: 'Apple Glass', desc: 'Frosted glass with top specular edge' },
  { id: 'pill-capsule', label: 'Capsule Pill', desc: 'Rounded modern pill badge' },
  { id: 'speech-bubble', label: 'Speech Bubble', desc: 'Dialogue card with bottom pointer tail' },
  { id: 'notched-cyber', label: 'Notched Cyber', desc: 'Chamfered corner-cut polygon frame' },
  { id: 'parallelogram-skew', label: 'Velocity Skew', desc: 'Slanted high-speed sports banner' },
  { id: 'ticket-stub', label: 'Ticket Stub', desc: 'Cinema stub with side cutout notches' },
  { id: 'torn-ribbon', label: 'Paper Ribbon', desc: 'Organic jagged editorial paper strip' },
  { id: 'sticker-offset', label: 'Sticker Cutout', desc: 'Bold die-cut sticker rim & pop shadow' },
  { id: 'glass-pill-rim', label: 'Glass Rim Pill', desc: 'Frosted capsule with crisp specular ring' },
  { id: 'underline-glass', label: 'Frosted Accent Bar', desc: 'Frosted glass anchored by neon bar' },
  { id: 'arch-capsule', label: 'Arch Dome', desc: 'Sculpted top-arched dome card' },
  { id: 'offset-glow-tag', label: 'Glow Tag', desc: 'Stepped corner badge with ambient glow' },
  { id: 'word-pills', label: 'Word Pills', desc: 'Individual capsule behind each word' },
  { id: 'active-word-box', label: 'Focus Box', desc: 'High-contrast box on active word' },
  { id: 'active-word-underline', label: 'Underline Word', desc: 'Accent bar under active word' },
  { id: 'broadcast-bar', label: 'Broadcast Bar', desc: 'TV-style side accent strip' },
  { id: 'editorial-rules', label: 'Editorial Rules', desc: 'Refined top and bottom hairline rules' },
  { id: 'double-frame', label: 'Double Frame', desc: 'Inner and outer precision border' },
  { id: 'brutalist-offset', label: 'Brutalist Shadow', desc: 'Sharp offset 3D block shadow' },
  { id: 'neon-border', label: 'Neon Border', desc: 'Luminous glowing border frame' },
  { id: 'gradient-ribbon', label: 'Gradient Ribbon', desc: 'Rich multi-tone backdrop sweep' },
  { id: 'spotlight-halo', label: 'Spotlight Aura', desc: 'Soft radial light behind letters' },
  { id: 'cinema-strip', label: 'Cinema Strip', desc: 'Wide dark widescreen bar' },
  { id: 'highlighter-tape', label: 'Marker Tape', desc: 'Slanted highlighter tape badge' },
  { id: 'corner-brackets', label: 'Viewfinder', desc: 'Camera corner L-brackets' },
  { id: 'split-badge', label: 'Accent Badge', desc: 'Bottom color accent strip' },
  { id: 'bevel-dark', label: '3D Bevel', desc: 'Sculpted top and bottom bevel' },
  { id: 'glass-specular', label: 'Crystal Edge', desc: 'Translucent card with crisp rim' },
  { id: 'floating-shadow', label: 'Floating Card', desc: 'Deep soft shadow with no hard border' },
  { id: 'retro-arcade', label: 'Retro Arcade', desc: 'Stepped dual-contrast arcade border' },
  { id: 'minimal-line', label: 'Bottom Rule', desc: 'Thin clean line under full caption' },
  { id: 'accent-glow-card', label: 'Accent Glow', desc: 'Dark card with colored outer glow' },
];

interface StyleRecipe {
  name: string;
  frame?: CaptionFrameStyle;
  font: string;
  weight: number;
  size: number;
  italic?: boolean;
  upper?: boolean;
  ls?: number;
  text: string;
  hi: string;
  hiBg?: string;
  bg: string;
  bgOp: number;
  rad?: number;
  px?: number;
  py?: number;
  stroke?: string;
  sw?: number;
  shadow?: string;
  sColor?: string;
  sBlur?: number;
  blur?: number;
  border?: string;
  bw?: number;
  anim: CaptionAnimation;
}

const FONT = {
  jakarta: '"Plus Jakarta Sans", sans-serif',
  dm: '"DM Sans", sans-serif',
  outfit: '"Outfit", sans-serif',
  bricolage: '"Bricolage Grotesque", sans-serif',
  montserrat: '"Montserrat", sans-serif',
  oswald: '"Oswald", sans-serif',
  bebas: '"Bebas Neue", sans-serif',
  anton: '"Anton", sans-serif',
  syne: '"Syne", sans-serif',
  rubik: '"Rubik", sans-serif',
  playfair: '"Playfair Display", serif',
  fraunces: '"Fraunces", serif',
  mono: '"Space Mono", monospace',
  jetbrains: '"JetBrains Mono", monospace',
};

function inferDefaultFrame(r: StyleRecipe): CaptionFrameStyle {
  if (r.frame) return r.frame;
  if (r.hiBg) return 'active-word-box';
  if (r.bgOp <= 0.02) return 'none';
  if ((r.rad ?? 0) >= 900) return 'pill-capsule';
  if (r.blur && r.blur >= 10) return 'frosted-glass';
  if (r.border && r.bw && r.bw >= 2) return 'double-frame';
  return 'solid-card';
}

function buildCategory(
  category: StyleCategory,
  prefix: string,
  recipes: StyleRecipe[]
): CaptionStylePreset[] {
  return recipes.map((r, i) => ({
    id: `${prefix}-${String(i + 1).padStart(2, '0')}`,
    name: r.name,
    category,
    frameStyle: inferDefaultFrame(r),
    fontFamily: r.font,
    fontWeight: r.weight,
    fontSize: r.size,
    italic: Boolean(r.italic),
    textTransform: r.upper ? 'uppercase' : 'none',
    letterSpacing: r.ls ?? 0,
    lineHeight: 1.24,
    textColor: r.text,
    highlightColor: r.hi,
    highlightBgColor: r.hiBg,
    bgColor: r.bg,
    bgOpacity: r.bgOp,
    borderRadius: r.rad ?? 0,
    paddingX: r.px ?? 18,
    paddingY: r.py ?? 10,
    strokeColor: r.stroke,
    strokeWidth: r.sw,
    shadowCss: r.shadow ?? '0 4px 16px rgba(0,0,0,0.35)',
    shadowCanvasColor: r.sColor ?? 'rgba(0,0,0,0.45)',
    shadowCanvasBlur: r.sBlur ?? 12,
    backdropBlur: r.blur,
    borderColor: r.border,
    borderWidth: r.bw,
    defaultAnimation: r.anim,
  }));
}

const APPLE_CLASSIC: StyleRecipe[] = [
  { name: 'Cupertino Frosted', frame: 'frosted-glass', font: FONT.jakarta, weight: 700, size: 46, text: '#FFFFFF', hi: '#0A84FF', bg: '#1C1C1E', bgOp: 0.72, rad: 16, blur: 14, border: 'rgba(255,255,255,0.18)', bw: 1, anim: 'micro-pulse' },
  { name: 'Alabaster Glass', frame: 'glass-specular', font: FONT.jakarta, weight: 700, size: 45, text: '#1D1D1F', hi: '#0071E3', bg: '#FFFFFF', bgOp: 0.88, rad: 16, blur: 14, border: 'rgba(0,0,0,0.08)', bw: 1, anim: 'glide-up' },
  { name: 'SF Clean Pure', frame: 'none', font: FONT.dm, weight: 600, size: 46, text: '#FFFFFF', hi: '#64D2FF', bg: '#000000', bgOp: 0, rad: 0, shadow: '0 2px 12px rgba(0,0,0,0.8)', sBlur: 14, anim: 'fade' },
  { name: 'MacOS Pill Blue', frame: 'pill-capsule', font: FONT.jakarta, weight: 700, size: 44, text: '#FFFFFF', hi: '#FFD60A', bg: '#0071E3', bgOp: 0.92, rad: 999, px: 24, py: 10, anim: 'spring-up' },
  { name: 'Titanium Slate', frame: 'bevel-dark', font: FONT.outfit, weight: 600, size: 46, text: '#F5F5F7', hi: '#30D158', bg: '#2C2C2E', bgOp: 0.85, rad: 14, border: 'rgba(255,255,255,0.14)', bw: 1, anim: 'karaoke' },
  { name: 'Keynote Spotlight', frame: 'spotlight-halo', font: FONT.jakarta, weight: 800, size: 50, text: '#FFFFFF', hi: '#FF9F0A', bg: '#000000', bgOp: 0.55, rad: 20, blur: 12, anim: 'blur-reveal' },
  { name: 'Pro Display Dark', frame: 'active-word-box', font: FONT.dm, weight: 700, size: 46, text: '#E5E5EA', hi: '#FFFFFF', hiBg: '#0A84FF', bg: '#111113', bgOp: 0.9, rad: 12, anim: 'word-pop' },
  { name: 'iOS Note Highlight', frame: 'highlighter-tape', font: FONT.jakarta, weight: 700, size: 45, text: '#1D1D1F', hi: '#1D1D1F', hiBg: '#FFD60A', bg: '#F2F2F7', bgOp: 0.95, rad: 12, anim: 'karaoke-box' },
  { name: 'AirPods Minimal', frame: 'floating-shadow', font: FONT.outfit, weight: 500, size: 43, text: '#FFFFFF', hi: '#BF5AF2', bg: '#000000', bgOp: 0.45, rad: 999, blur: 10, px: 22, anim: 'soft-bloom' },
  { name: 'Graphite Precision', frame: 'split-badge', font: FONT.jakarta, weight: 700, size: 44, text: '#F5F5F7', hi: '#5E5CE6', bg: '#1C1C1E', bgOp: 0.94, rad: 10, border: 'rgba(255,255,255,0.18)', bw: 1, anim: 'slide-up' },
  { name: 'Silver Aluminum', frame: 'word-pills', font: FONT.dm, weight: 700, size: 44, text: '#1C1C1E', hi: '#007AFF', bg: '#E5E5EA', bgOp: 0.92, rad: 14, anim: 'rhythm-step' },
  { name: 'Deep Space Focus', frame: 'accent-glow-card', font: FONT.jakarta, weight: 800, size: 48, text: '#FFFFFF', hi: '#32ADE6', bg: '#09090B', bgOp: 0.84, rad: 18, blur: 16, anim: 'cinema-focus' },
];

const TIKTOK_VIRAL: StyleRecipe[] = [
  { name: 'Hormozi Gold', frame: 'none', font: FONT.montserrat, weight: 900, size: 54, upper: true, text: '#FFFFFF', hi: '#FFE600', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 6, shadow: '0 6px 0 #000000', sBlur: 4, anim: 'pop-elastic' },
  { name: 'Viral Emerald', frame: 'none', font: FONT.montserrat, weight: 900, size: 54, upper: true, text: '#FFFFFF', hi: '#00FF87', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 6, shadow: '0 5px 14px rgba(0,0,0,0.9)', anim: 'beat-bounce' },
  { name: 'Creator Box Lime', frame: 'brutalist-offset', font: FONT.rubik, weight: 800, size: 48, upper: true, text: '#09090B', hi: '#09090B', hiBg: '#A3E635', bg: '#FFFFFF', bgOp: 0.96, rad: 10, px: 18, py: 8, border: '#09090B', bw: 2, anim: 'punch-zoom' },
  { name: 'TikTok Red Hook', frame: 'none', font: FONT.anton, weight: 700, size: 58, upper: true, ls: 0.03, text: '#FFFFFF', hi: '#FF2D55', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 5, anim: 'stamp-drop' },
  { name: 'FYP Cyan Pop', frame: 'word-pills', font: FONT.bricolage, weight: 800, size: 50, text: '#FFFFFF', hi: '#00F0FF', bg: '#09090B', bgOp: 0.82, rad: 14, anim: 'bounce' },
  { name: 'Impact White Box', frame: 'solid-card', font: FONT.bebas, weight: 700, size: 60, upper: true, ls: 0.04, text: '#000000', hi: '#FF3B30', bg: '#FFFFFF', bgOp: 0.98, rad: 6, px: 20, py: 6, anim: 'impact-slam' },
  { name: 'Scroll Stopper', frame: 'double-frame', font: FONT.montserrat, weight: 800, size: 50, upper: true, text: '#FACC15', hi: '#FFFFFF', bg: '#18181B', bgOp: 0.9, rad: 12, border: '#FACC15', bw: 2, anim: 'snap-in' },
  { name: 'Beast Mode', frame: 'active-word-underline', font: FONT.anton, weight: 700, size: 58, upper: true, ls: 0.02, text: '#FFFFFF', hi: '#38BDF8', bg: '#000000', bgOp: 0, stroke: '#0F172A', sw: 7, shadow: '0 8px 0 #000000', anim: 'word-underline' },
  { name: 'Punchy Orange', frame: 'gradient-ribbon', font: FONT.rubik, weight: 800, size: 50, text: '#FFFFFF', hi: '#FF6B00', bg: '#09090B', bgOp: 0.82, rad: 14, stroke: '#000000', sw: 2, anim: 'whip-left' },
  { name: 'Trending Sticker', frame: 'highlighter-tape', font: FONT.outfit, weight: 800, size: 48, text: '#111827', hi: '#FFFFFF', hiBg: '#EF4444', bg: '#FEF08A', bgOp: 0.96, rad: 12, anim: 'jello-pop' },
  { name: 'Fast Cut Black', frame: 'broadcast-bar', font: FONT.montserrat, weight: 900, size: 50, upper: true, text: '#FFFFFF', hi: '#F43F5E', bg: '#000000', bgOp: 0.92, rad: 8, anim: 'whip-right' },
  { name: 'Dual Tone Flash', frame: 'spotlight-halo', font: FONT.syne, weight: 800, size: 48, text: '#FFFFFF', hi: '#FFE600', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 5, anim: 'glow-beat' },
];

const REELS_CREATORS: StyleRecipe[] = [
  { name: 'Aesthetic Cream', frame: 'frosted-glass', font: FONT.fraunces, weight: 700, size: 46, italic: true, text: '#FFFBEB', hi: '#FDE047', bg: '#1C1917', bgOp: 0.55, rad: 18, blur: 8, anim: 'blur-reveal' },
  { name: 'Warm Espresso', frame: 'editorial-rules', font: FONT.dm, weight: 700, size: 44, text: '#FEF3C7', hi: '#F59E0B', bg: '#292524', bgOp: 0.88, rad: 14, anim: 'diagonal-rise' },
  { name: 'IG Classic Type', frame: 'word-pills', font: FONT.jakarta, weight: 700, size: 44, text: '#18181B', hi: '#E11D48', bg: '#FFFFFF', bgOp: 0.95, rad: 10, px: 18, py: 8, anim: 'word-pop' },
  { name: 'Sunset Rose', frame: 'gradient-ribbon', font: FONT.outfit, weight: 700, size: 46, text: '#FFFFFF', hi: '#FB7185', bg: '#4C0519', bgOp: 0.8, rad: 16, blur: 10, anim: 'karaoke-glow' },
  { name: 'Storyteller Serif', frame: 'minimal-line', font: FONT.playfair, weight: 700, size: 48, text: '#FFFFFF', hi: '#FCD34D', bg: '#000000', bgOp: 0.42, rad: 14, anim: 'ghost-fade' },
  { name: 'Lifestyle Mint', frame: 'pill-capsule', font: FONT.bricolage, weight: 700, size: 45, text: '#064E3B', hi: '#059669', bg: '#ECFDF5', bgOp: 0.94, rad: 999, anim: 'slide-up' },
  { name: 'Soft Lavender', frame: 'floating-shadow', font: FONT.dm, weight: 700, size: 44, text: '#FFFFFF', hi: '#DDD6FE', bg: '#5B21B6', bgOp: 0.85, rad: 18, anim: 'tilt-rise' },
  { name: 'Daily Vlog Clean', frame: 'active-word-underline', font: FONT.outfit, weight: 600, size: 45, text: '#FFFFFF', hi: '#FBBF24', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 3, shadow: '0 4px 16px rgba(0,0,0,0.75)', anim: 'karaoke' },
  { name: 'Editorial Blush', frame: 'glass-specular', font: FONT.fraunces, weight: 600, size: 46, text: '#FFF1F2', hi: '#FDA4AF', bg: '#1F1215', bgOp: 0.78, rad: 14, anim: 'soft-bloom' },
  { name: 'Fit Coach Bold', frame: 'split-badge', font: FONT.oswald, weight: 700, size: 54, upper: true, ls: 0.03, text: '#FFFFFF', hi: '#84CC16', bg: '#09090B', bgOp: 0.86, rad: 8, anim: 'scale-snap' },
  { name: 'Travel Journal', frame: 'corner-brackets', font: FONT.jakarta, weight: 600, size: 44, text: '#F8FAFC', hi: '#38BDF8', bg: '#0F172A', bgOp: 0.65, rad: 16, blur: 12, anim: 'curtain-up' },
  { name: 'Golden Hour', frame: 'spotlight-halo', font: FONT.playfair, weight: 700, size: 48, italic: true, text: '#FEF08A', hi: '#FFFFFF', bg: '#000000', bgOp: 0.3, rad: 12, shadow: '0 4px 18px rgba(0,0,0,0.85)', anim: 'float-hover' },
];

const PODCAST_INTERVIEW: StyleRecipe[] = [
  { name: 'Studio Mic Dark', frame: 'broadcast-bar', font: FONT.jakarta, weight: 700, size: 45, text: '#F4F4F5', hi: '#F59E0B', bg: '#18181B', bgOp: 0.92, rad: 12, border: 'rgba(255,255,255,0.1)', bw: 1, anim: 'karaoke' },
  { name: 'Host & Guest Blue', frame: 'split-badge', font: FONT.dm, weight: 700, size: 45, text: '#FFFFFF', hi: '#60A5FA', bg: '#0F172A', bgOp: 0.9, rad: 12, anim: 'word-pop' },
  { name: 'Founder Talk', frame: 'bevel-dark', font: FONT.bricolage, weight: 700, size: 46, text: '#FAFAFA', hi: '#34D399', bg: '#111827', bgOp: 0.86, rad: 14, anim: 'slide-up' },
  { name: 'Broadcaster Crisp', frame: 'broadcast-bar', font: FONT.outfit, weight: 700, size: 44, text: '#111827', hi: '#2563EB', bg: '#F8FAFC', bgOp: 0.96, rad: 10, anim: 'karaoke-box' },
  { name: 'Deep Dive Gold', frame: 'double-frame', font: FONT.montserrat, weight: 700, size: 44, text: '#FFFFFF', hi: '#FBBF24', bg: '#000000', bgOp: 0.82, rad: 10, border: '#FBBF24', bw: 1, anim: 'flip-x' },
  { name: 'Documentary Clean', frame: 'cinema-strip', font: FONT.dm, weight: 500, size: 44, text: '#F1F5F9', hi: '#FFFFFF', bg: '#020617', bgOp: 0.78, rad: 8, anim: 'fade' },
  { name: 'Roundtable Red', frame: 'accent-glow-card', font: FONT.rubik, weight: 700, size: 45, text: '#FFFFFF', hi: '#F87171', bg: '#18181B', bgOp: 0.88, rad: 12, anim: 'karaoke' },
  { name: 'Clip Show Yellow', frame: 'active-word-box', font: FONT.jakarta, weight: 800, size: 46, text: '#FFFFFF', hi: '#000000', hiBg: '#FACC15', bg: '#09090B', bgOp: 0.85, rad: 10, anim: 'spotlight-word' },
  { name: 'Radio Desk', frame: 'corner-brackets', font: FONT.mono, weight: 700, size: 40, text: '#E2E8F0', hi: '#38BDF8', bg: '#0F172A', bgOp: 0.9, rad: 8, anim: 'typewriter-cursor' },
  { name: 'Insight Ivory', frame: 'editorial-rules', font: FONT.fraunces, weight: 600, size: 46, text: '#FAF5FF', hi: '#C084FC', bg: '#1E1B4B', bgOp: 0.8, rad: 14, anim: 'blur-reveal' },
  { name: 'Two-Word Punch', frame: 'solid-card', font: FONT.oswald, weight: 600, size: 52, upper: true, text: '#FFFFFF', hi: '#22D3EE', bg: '#000000', bgOp: 0.72, rad: 8, anim: 'slide-left' },
  { name: 'Voiceover Subtle', frame: 'pill-capsule', font: FONT.jakarta, weight: 600, size: 42, text: '#E4E4E7', hi: '#FFFFFF', bg: '#000000', bgOp: 0.55, rad: 999, px: 22, anim: 'word-reveal' },
];

const CINEMA_EDITORIAL: StyleRecipe[] = [
  { name: 'Anamorphic Gold', frame: 'none', font: FONT.playfair, weight: 600, size: 46, text: '#FDE68A', hi: '#FFFFFF', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 2, shadow: '0 2px 10px rgba(0,0,0,0.95)', anim: 'cinema-focus' },
  { name: 'Criterion Classic', frame: 'none', font: FONT.fraunces, weight: 600, size: 45, italic: true, text: '#FFFFFF', hi: '#E5E7EB', bg: '#000000', bgOp: 0, shadow: '0 2px 12px rgba(0,0,0,0.95)', anim: 'fade' },
  { name: 'Festival Subtitle', frame: 'cinema-strip', font: FONT.dm, weight: 500, size: 43, text: '#FFFBEB', hi: '#FCD34D', bg: '#000000', bgOp: 0.55, rad: 4, px: 16, py: 6, anim: 'ghost-fade' },
  { name: 'Noir Silver', frame: 'editorial-rules', font: FONT.playfair, weight: 700, size: 46, text: '#E5E5E5', hi: '#FFFFFF', bg: '#0A0A0A', bgOp: 0.85, rad: 4, border: 'rgba(255,255,255,0.2)', bw: 1, anim: 'mist-in' },
  { name: 'Director Cut', frame: 'corner-brackets', font: FONT.oswald, weight: 500, size: 48, upper: true, ls: 0.08, text: '#F8FAFC', hi: '#F59E0B', bg: '#000000', bgOp: 0.65, rad: 2, anim: 'iris-open' },
  { name: '35mm Warmth', frame: 'minimal-line', font: FONT.fraunces, weight: 700, size: 46, text: '#FED7AA', hi: '#FFFFFF', bg: '#1C1917', bgOp: 0.68, rad: 8, anim: 'fade' },
  { name: 'A24 Serif', frame: 'none', font: FONT.playfair, weight: 700, size: 47, text: '#FFFFFF', hi: '#A7F3D0', bg: '#000000', bgOp: 0, shadow: '0 4px 18px rgba(0,0,0,0.9)', anim: 'blur-reveal' },
  { name: 'IMAX Trailer', frame: 'spotlight-halo', font: FONT.montserrat, weight: 700, size: 46, upper: true, ls: 0.14, text: '#FFFFFF', hi: '#38BDF8', bg: '#000000', bgOp: 0, shadow: '0 4px 20px rgba(0,0,0,0.9)', anim: 'orbit-drop' },
  { name: 'Editorial Vogue', frame: 'editorial-rules', font: FONT.playfair, weight: 600, size: 48, italic: true, text: '#111827', hi: '#B91C1C', bg: '#FAF9F6', bgOp: 0.96, rad: 2, px: 20, py: 8, anim: 'curtain-up' },
  { name: 'Documentary Mono', frame: 'cinema-strip', font: FONT.jetbrains, weight: 600, size: 39, ls: 0.04, text: '#F1F5F9', hi: '#FACC15', bg: '#09090B', bgOp: 0.82, rad: 4, anim: 'typewriter' },
  { name: 'Arthouse Cream', frame: 'floating-shadow', font: FONT.fraunces, weight: 600, size: 45, text: '#FEF3C7', hi: '#FDE047', bg: '#000000', bgOp: 0.35, rad: 6, anim: 'soft-bloom' },
  { name: 'Widescreen White', frame: 'none', font: FONT.dm, weight: 600, size: 44, ls: 0.02, text: '#FFFFFF', hi: '#93C5FD', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 2, anim: 'wipe-right' },
];

const NEON_ELECTRIC: StyleRecipe[] = [
  { name: 'Cyber Cyan', frame: 'neon-border', font: FONT.syne, weight: 800, size: 48, text: '#ECFEFF', hi: '#00F5FF', bg: '#020617', bgOp: 0.78, rad: 12, border: '#06B6D4', bw: 1, shadow: '0 0 18px rgba(6,182,212,0.8)', sColor: '#06B6D4', sBlur: 16, anim: 'cyber-pulse' },
  { name: 'Laser Magenta', frame: 'neon-border', font: FONT.outfit, weight: 800, size: 48, text: '#FDF2F8', hi: '#FF2E93', bg: '#09090B', bgOp: 0.8, rad: 14, border: '#EC4899', bw: 1, shadow: '0 0 20px rgba(236,72,153,0.75)', sColor: '#EC4899', sBlur: 16, anim: 'neon-flicker' },
  { name: 'Acid Volt', frame: 'accent-glow-card', font: FONT.montserrat, weight: 900, size: 50, upper: true, text: '#FFFFFF', hi: '#CCFF00', bg: '#000000', bgOp: 0.85, rad: 10, shadow: '0 0 18px rgba(204,255,0,0.65)', sColor: '#CCFF00', sBlur: 14, anim: 'laser-sweep' },
  { name: 'Cobalt Pulse', frame: 'gradient-ribbon', font: FONT.bricolage, weight: 800, size: 48, text: '#EFF6FF', hi: '#3B82F6', bg: '#09090B', bgOp: 0.86, rad: 14, border: '#3B82F6', bw: 1, shadow: '0 0 18px rgba(59,130,246,0.7)', anim: 'halo-flash' },
  { name: 'Ultraviolet', frame: 'neon-border', font: FONT.rubik, weight: 800, size: 48, text: '#F5F3FF', hi: '#A855F7', bg: '#0F0720', bgOp: 0.86, rad: 14, border: '#A855F7', bw: 1, shadow: '0 0 20px rgba(168,85,247,0.75)', anim: 'glow-beat' },
  { name: 'Emerald Matrix', frame: 'corner-brackets', font: FONT.mono, weight: 700, size: 42, text: '#DCFCE7', hi: '#22C55E', bg: '#022C22', bgOp: 0.88, rad: 8, border: '#22C55E', bw: 1, anim: 'typewriter-cursor' },
  { name: 'Solar Flare', frame: 'spotlight-halo', font: FONT.anton, weight: 700, size: 54, upper: true, text: '#FFF7ED', hi: '#FF5E00', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 4, shadow: '0 0 18px rgba(255,94,0,0.85)', anim: 'prism-shift' },
  { name: 'Hyper Aqua', frame: 'glass-specular', font: FONT.outfit, weight: 800, size: 48, text: '#FFFFFF', hi: '#2DD4BF', bg: '#042F2E', bgOp: 0.78, rad: 16, border: '#2DD4BF', bw: 1, anim: 'karaoke-glow' },
  { name: 'Crimson Drift', frame: 'broadcast-bar', font: FONT.oswald, weight: 700, size: 52, upper: true, text: '#FFF1F2', hi: '#FF2A54', bg: '#09090B', bgOp: 0.86, rad: 10, shadow: '0 0 18px rgba(255,42,84,0.8)', anim: 'whip-left' },
  { name: 'Electric Indigo', frame: 'accent-glow-card', font: FONT.jakarta, weight: 800, size: 46, text: '#EEF2FF', hi: '#818CF8', bg: '#1E1B4B', bgOp: 0.85, rad: 14, border: '#6366F1', bw: 1, anim: 'glow-beat' },
  { name: 'Plasma Gold', frame: 'double-frame', font: FONT.syne, weight: 800, size: 48, text: '#FEFCE8', hi: '#FACC15', bg: '#09090B', bgOp: 0.78, rad: 12, shadow: '0 0 20px rgba(250,204,21,0.8)', anim: 'wave' },
  { name: 'Neon Outline', frame: 'none', font: FONT.montserrat, weight: 900, size: 50, upper: true, text: '#FFFFFF', hi: '#00F0FF', bg: '#000000', bgOp: 0, stroke: '#00F0FF', sw: 3, shadow: '0 0 14px rgba(0,240,255,0.8)', anim: 'neon-flicker' },
];

const MINIMAL_GLASS: StyleRecipe[] = [
  { name: 'Frosted Mist', frame: 'frosted-glass', font: FONT.dm, weight: 600, size: 44, text: '#FFFFFF', hi: '#93C5FD', bg: '#FFFFFF', bgOp: 0.16, rad: 16, blur: 16, border: 'rgba(255,255,255,0.28)', bw: 1, anim: 'blur-reveal' },
  { name: 'Smoke Veil', frame: 'floating-shadow', font: FONT.jakarta, weight: 600, size: 44, text: '#F4F4F5', hi: '#FFFFFF', bg: '#000000', bgOp: 0.42, rad: 14, blur: 12, anim: 'fade' },
  { name: 'Airy Sans', frame: 'none', font: FONT.outfit, weight: 500, size: 44, ls: 0.02, text: '#FFFFFF', hi: '#FDE68A', bg: '#000000', bgOp: 0, shadow: '0 2px 10px rgba(0,0,0,0.65)', anim: 'glide-up' },
  { name: 'Obsidian Sheer', frame: 'glass-specular', font: FONT.dm, weight: 600, size: 44, text: '#E4E4E7', hi: '#38BDF8', bg: '#09090B', bgOp: 0.55, rad: 12, blur: 10, border: 'rgba(255,255,255,0.14)', bw: 1, anim: 'karaoke' },
  { name: 'Pearl Whisper', frame: 'pill-capsule', font: FONT.jakarta, weight: 600, size: 43, text: '#18181B', hi: '#0071E3', bg: '#FFFFFF', bgOp: 0.78, rad: 999, blur: 14, px: 22, anim: 'soft-bloom' },
  { name: 'Hairline Box', frame: 'double-frame', font: FONT.outfit, weight: 600, size: 44, text: '#FFFFFF', hi: '#A5F3FC', bg: '#000000', bgOp: 0.28, rad: 10, border: 'rgba(255,255,255,0.45)', bw: 1, anim: 'fade' },
  { name: 'Nordic Light', frame: 'solid-card', font: FONT.dm, weight: 600, size: 43, text: '#0F172A', hi: '#0284C7', bg: '#F1F5F9', bgOp: 0.9, rad: 12, anim: 'slide-down' },
  { name: 'Zen Charcoal', frame: 'minimal-line', font: FONT.jakarta, weight: 500, size: 43, text: '#F8FAFC', hi: '#CBD5E1', bg: '#1E293B', bgOp: 0.75, rad: 12, anim: 'ghost-fade' },
  { name: 'Shadow Only', frame: 'none', font: FONT.bricolage, weight: 700, size: 47, text: '#FFFFFF', hi: '#FACC15', bg: '#000000', bgOp: 0, shadow: '0 4px 18px rgba(0,0,0,0.9)', sBlur: 18, anim: 'word-pop' },
  { name: 'Crystal Pill', frame: 'pill-capsule', font: FONT.outfit, weight: 600, size: 43, text: '#FFFFFF', hi: '#67E8F9', bg: '#0F172A', bgOp: 0.48, rad: 999, blur: 16, border: 'rgba(255,255,255,0.2)', bw: 1, px: 24, anim: 'karaoke' },
  { name: 'Soft Slate', frame: 'bevel-dark', font: FONT.dm, weight: 600, size: 44, text: '#E2E8F0', hi: '#F472B6', bg: '#334155', bgOp: 0.74, rad: 12, anim: 'slide-right' },
  { name: 'Paper Thin', frame: 'editorial-rules', font: FONT.jakarta, weight: 500, size: 42, ls: 0.03, text: '#27272A', hi: '#18181B', bg: '#FAFAFA', bgOp: 0.92, rad: 6, anim: 'fade' },
];

const BOLD_KINETIC: StyleRecipe[] = [
  { name: 'Brutalist Block', frame: 'brutalist-offset', font: FONT.anton, weight: 700, size: 58, upper: true, text: '#000000', hi: '#FFFFFF', hiBg: '#000000', bg: '#FACC15', bgOp: 1, rad: 0, px: 20, py: 6, border: '#000000', bw: 2, anim: 'impact-slam' },
  { name: 'Condensed Punch', frame: 'solid-card', font: FONT.oswald, weight: 700, size: 56, upper: true, text: '#FFFFFF', hi: '#EF4444', bg: '#000000', bgOp: 0.9, rad: 4, anim: 'punch-zoom' },
  { name: 'Street Poster', frame: 'brutalist-offset', font: FONT.bebas, weight: 700, size: 62, upper: true, ls: 0.04, text: '#FFFFFF', hi: '#22D3EE', bg: '#18181B', bgOp: 0.94, rad: 4, border: '#FFFFFF', bw: 2, anim: 'swing-in' },
  { name: 'Heavy Impact', frame: 'none', font: FONT.montserrat, weight: 900, size: 52, upper: true, text: '#FFFFFF', hi: '#FB923C', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 7, anim: 'pop-elastic' },
  { name: 'Syne Kinetic', frame: 'word-pills', font: FONT.syne, weight: 800, size: 50, upper: true, text: '#FFFFFF', hi: '#A3E635', bg: '#09090B', bgOp: 0.88, rad: 10, anim: 'rubber-band' },
  { name: 'Red Tape', frame: 'highlighter-tape', font: FONT.anton, weight: 700, size: 54, upper: true, text: '#FFFFFF', hi: '#FEF08A', bg: '#DC2626', bgOp: 0.96, rad: 4, px: 20, py: 6, anim: 'stamp-drop' },
  { name: 'Cobalt Slam', frame: 'split-badge', font: FONT.rubik, weight: 800, size: 50, upper: true, text: '#FFFFFF', hi: '#FACC15', bg: '#1D4ED8', bgOp: 0.94, rad: 8, anim: 'card-flip' },
  { name: 'Tall Titan', frame: 'active-word-underline', font: FONT.bebas, weight: 700, size: 64, upper: true, ls: 0.03, text: '#F8FAFC', hi: '#F43F5E', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 5, anim: 'word-pop' },
  { name: 'Bricolage Heavy', frame: 'double-frame', font: FONT.bricolage, weight: 800, size: 50, text: '#FFFFFF', hi: '#34D399', bg: '#09090B', bgOp: 0.88, rad: 14, border: '#34D399', bw: 2, anim: 'flip-y' },
  { name: 'Stamp Black', frame: 'retro-arcade', font: FONT.montserrat, weight: 900, size: 50, upper: true, text: '#09090B', hi: '#DC2626', bg: '#F4F4F5', bgOp: 0.98, rad: 6, border: '#09090B', bw: 3, anim: 'snap-in' },
  { name: 'Arena Shout', frame: 'broadcast-bar', font: FONT.oswald, weight: 700, size: 56, upper: true, text: '#FEF08A', hi: '#FFFFFF', bg: '#18181B', bgOp: 0.88, rad: 6, anim: 'word-pop' },
  { name: 'Power Stroke', frame: 'none', font: FONT.rubik, weight: 800, size: 52, upper: true, text: '#38BDF8', hi: '#FFFFFF', bg: '#000000', bgOp: 0, stroke: '#09090B', sw: 7, anim: 'glow-beat' },
];

const RETRO_ARCADE: StyleRecipe[] = [
  { name: 'Terminal 1984', frame: 'retro-arcade', font: FONT.jetbrains, weight: 700, size: 40, text: '#4ADE80', hi: '#FFFFFF', bg: '#052E16', bgOp: 0.92, rad: 6, border: '#22C55E', bw: 1, anim: 'typewriter-cursor' },
  { name: 'VHS Amber', frame: 'cinema-strip', font: FONT.mono, weight: 700, size: 42, upper: true, text: '#FBBF24', hi: '#FFFFFF', bg: '#1C1917', bgOp: 0.85, rad: 4, shadow: '2px 2px 0 #78350F', anim: 'typewriter' },
  { name: 'Synthwave 80s', frame: 'gradient-ribbon', font: FONT.syne, weight: 800, size: 48, italic: true, text: '#FDE047', hi: '#F472B6', bg: '#2E1065', bgOp: 0.85, rad: 10, border: '#EC4899', bw: 2, anim: 'neon-flicker' },
  { name: 'Arcade Coin', frame: 'retro-arcade', font: FONT.mono, weight: 700, size: 42, upper: true, text: '#FFFFFF', hi: '#FACC15', bg: '#1E1B4B', bgOp: 0.94, rad: 4, border: '#FACC15', bw: 2, anim: 'bounce' },
  { name: 'Comic Pop', frame: 'brutalist-offset', font: FONT.bricolage, weight: 800, size: 50, text: '#18181B', hi: '#EF4444', bg: '#FEF08A', bgOp: 1, rad: 12, border: '#18181B', bw: 3, shadow: '4px 4px 0 #18181B', anim: 'jello-pop' },
  { name: 'Camcorder OSD', frame: 'corner-brackets', font: FONT.jetbrains, weight: 600, size: 39, upper: true, ls: 0.06, text: '#FFFFFF', hi: '#EF4444', bg: '#000000', bgOp: 0.55, rad: 2, anim: 'typewriter' },
  { name: 'Cassette Cream', frame: 'split-badge', font: FONT.fraunces, weight: 700, size: 46, text: '#FEF3C7', hi: '#FB923C', bg: '#451A03', bgOp: 0.88, rad: 8, anim: 'slide-up' },
  { name: 'Pixel Cyan', frame: 'retro-arcade', font: FONT.mono, weight: 700, size: 41, text: '#67E8F9', hi: '#F472B6', bg: '#083344', bgOp: 0.92, rad: 4, border: '#22D3EE', bw: 2, anim: 'word-pop' },
  { name: '70s Groovy', frame: 'pill-capsule', font: FONT.fraunces, weight: 800, size: 48, text: '#FFEDD5', hi: '#F97316', bg: '#7C2D12', bgOp: 0.9, rad: 999, anim: 'wave' },
  { name: 'Newspaper Print', frame: 'editorial-rules', font: FONT.playfair, weight: 700, size: 46, text: '#111827', hi: '#991B1B', bg: '#F5F5F4', bgOp: 0.96, rad: 2, border: '#111827', bw: 1, anim: 'wipe-right' },
  { name: 'CRT Phosphor', frame: 'neon-border', font: FONT.jetbrains, weight: 700, size: 40, text: '#A7F3D0', hi: '#34D399', bg: '#020617', bgOp: 0.9, rad: 6, shadow: '0 0 12px rgba(52,211,153,0.7)', anim: 'typewriter-cursor' },
  { name: 'Retro Poster', frame: 'double-frame', font: FONT.oswald, weight: 700, size: 52, upper: true, text: '#FEF9C3', hi: '#FB7185', bg: '#312E81', bgOp: 0.9, rad: 8, anim: 'scale-snap' },
];

const HIGH_CONTRAST: StyleRecipe[] = [
  { name: 'Broadcast Box', frame: 'solid-card', font: FONT.jakarta, weight: 700, size: 45, text: '#FFFFFF', hi: '#FACC15', bg: '#000000', bgOp: 0.96, rad: 4, px: 20, py: 10, anim: 'none' },
  { name: 'BBC Yellow/Black', frame: 'broadcast-bar', font: FONT.dm, weight: 700, size: 45, text: '#FACC15', hi: '#FFFFFF', bg: '#000000', bgOp: 0.96, rad: 4, px: 20, py: 10, anim: 'fade' },
  { name: 'Paper Ink', frame: 'brutalist-offset', font: FONT.jakarta, weight: 700, size: 45, text: '#000000', hi: '#0055CC', bg: '#FFFFFF', bgOp: 0.98, rad: 8, border: '#000000', bw: 2, anim: 'karaoke' },
  { name: 'Accessible High', frame: 'double-frame', font: FONT.rubik, weight: 700, size: 46, ls: 0.02, text: '#FFFFFF', hi: '#38BDF8', bg: '#09090B', bgOp: 0.96, rad: 10, border: '#FFFFFF', bw: 2, anim: 'fade' },
  { name: 'Cobalt High', frame: 'bevel-dark', font: FONT.jakarta, weight: 700, size: 45, text: '#FFFFFF', hi: '#FEF08A', bg: '#0F172A', bgOp: 0.96, rad: 8, border: '#60A5FA', bw: 2, anim: 'karaoke' },
  { name: 'Signal Amber', frame: 'highlighter-tape', font: FONT.outfit, weight: 800, size: 46, text: '#000000', hi: '#B91C1C', bg: '#FDE047', bgOp: 0.98, rad: 8, anim: 'word-pop' },
  { name: 'Ultra Stroke White', frame: 'none', font: FONT.montserrat, weight: 800, size: 50, text: '#FFFFFF', hi: '#FDE047', bg: '#000000', bgOp: 0, stroke: '#000000', sw: 8, anim: 'karaoke' },
  { name: 'Subway Sign', frame: 'cinema-strip', font: FONT.jakarta, weight: 700, size: 44, text: '#FFFFFF', hi: '#4ADE80', bg: '#000000', bgOp: 1, rad: 0, border: 'rgba(255,255,255,0.35)', bw: 1, anim: 'slide-up' },
  { name: 'Inverse Mono', frame: 'solid-card', font: FONT.jetbrains, weight: 700, size: 41, text: '#09090B', hi: '#2563EB', bg: '#FFFFFF', bgOp: 0.98, rad: 6, anim: 'typewriter' },
  { name: 'Teal Contrast', frame: 'split-badge', font: FONT.dm, weight: 700, size: 45, text: '#FFFFFF', hi: '#FACC15', bg: '#134E4A', bgOp: 0.96, rad: 10, anim: 'karaoke' },
  { name: 'Studio Slate Pro', frame: 'accent-glow-card', font: FONT.outfit, weight: 700, size: 45, text: '#F8FAFC', hi: '#34D399', bg: '#020617', bgOp: 0.96, rad: 10, border: '#334155', bw: 1, anim: 'word-pop' },
  { name: 'Clarity Max', frame: 'active-word-box', font: FONT.jakarta, weight: 800, size: 48, text: '#FFFFFF', hi: '#FFFFFF', hiBg: '#0071E3', bg: '#000000', bgOp: 0.92, rad: 12, anim: 'karaoke-box' },
];

export const CAPTION_STYLES: CaptionStylePreset[] = [
  ...buildCategory('Apple Classic', 'apple', APPLE_CLASSIC),
  ...buildCategory('TikTok Viral', 'tiktok', TIKTOK_VIRAL),
  ...buildCategory('Reels', 'reels', REELS_CREATORS),
  ...buildCategory('Podcast', 'podcast', PODCAST_INTERVIEW),
  ...buildCategory('Cinema', 'cinema', CINEMA_EDITORIAL),
  ...buildCategory('Neon', 'neon', NEON_ELECTRIC),
  ...buildCategory('Minimal', 'minimal', MINIMAL_GLASS),
  ...buildCategory('Bold', 'bold', BOLD_KINETIC),
  ...buildCategory('Retro', 'retro', RETRO_ARCADE),
  ...buildCategory('Contrast', 'contrast', HIGH_CONTRAST),
];

export function getStylePresetById(id: string): CaptionStylePreset {
  return CAPTION_STYLES.find((s) => s.id === id) ?? CAPTION_STYLES[0];
}

export function getFrameStyleMeta(id: CaptionFrameStyle) {
  return FRAME_STYLES.find((f) => f.id === id) ?? FRAME_STYLES[0];
}

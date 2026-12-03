import React, { useEffect, useId, useRef, useState } from 'react';
import posterNeon from '../assets/images/logo_reel_neon_city_1796235508896.jpg';
import posterOcean from '../assets/images/logo_reel_ocean_wave_1796235510150.jpg';
import posterAlpine from '../assets/images/logo_reel_mountain_drone_1796235510823.jpg';

interface HeroAnimatedLogoProps {
  className?: string;
}

type LogoPhase =
  | { mode: 'logo'; facet: null }
  | { mode: 'video'; facet: 0 | 1 | 2 };

// Rhythmic sequence: living brand gradient -> facet 1 video -> gradient beat -> facet 2 video -> gradient beat -> facet 3 video
const SEQUENCE: Array<{ phase: LogoPhase; durationMs: number }> = [
  { phase: { mode: 'logo', facet: null }, durationMs: 1700 },
  { phase: { mode: 'video', facet: 0 }, durationMs: 2800 },
  { phase: { mode: 'logo', facet: null }, durationMs: 1350 },
  { phase: { mode: 'video', facet: 1 }, durationMs: 2800 },
  { phase: { mode: 'logo', facet: null }, durationMs: 1350 },
  { phase: { mode: 'video', facet: 2 }, durationMs: 2800 },
];

const FACET_REELS = [
  {
    src: '/assets/hero-clips/reel-neon.mp4',
    poster: posterNeon,
    // Upper-left play wing facet
    label: 'Neon city reel',
  },
  {
    src: '/assets/hero-clips/reel-ocean.mp4',
    poster: posterOcean,
    // Right curved fold facet
    label: 'Ocean wave reel',
  },
  {
    src: '/assets/hero-clips/reel-alpine.mp4',
    poster: posterAlpine,
    // Lower foreground ribbon facet
    label: 'Alpine sunrise reel',
  },
] as const;

// Exact ClipStudio brand geometry (viewBox 0 0 100 100)
const PATH_OUTER =
  'M 18 26 C 18 15 29 10 38 15 L 77 37 C 87 43 87 57 77 63 L 38 85 C 29 90 18 85 18 74 Z';
const PATH_RIGHT_FOLD =
  'M 77 37 C 66 31 56 37 51 45 C 46 53 45 72 34 86 L 38 85 L 77 63 C 87 57 87 43 77 37 Z';
const PATH_BOTTOM_RIBBON =
  'M 19 73 C 19 84 29 89 39 84 C 48 79 50 61 55 46 C 58 37 66 34 73 36 C 64 33 56 36 47 44 L 22 66 C 20 68 19 70 19 73 Z';
// Upper-left wing region (inside PATH_OUTER, above bottom ribbon & left of fold)
const PATH_UPPER_WING =
  'M 18 26 C 18 15 29 10 38 15 L 71 34 C 60 32 52 38 46 46 L 20 68 C 18 65 18 60 18 54 Z';

/**
 * Hero-scale ClipStudio emblem with living blue gradient animation that rhythmically
 * transforms individual geometric facets into live masked video displays with a soft
 * feathered blur seam blending into the rest of the logo.
 */
export const HeroAnimatedLogo: React.FC<HeroAnimatedLogoProps> = ({ className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const [stepIdx, setStepIdx] = useState(1); // Start right in a subtle first reveal so hero feels alive immediately
  const [loadedFacets, setLoadedFacets] = useState<[boolean, boolean, boolean]>([true, false, false]);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([null, null, null]);

  const currentPhase = SEQUENCE[stepIdx].phase;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStepIdx((prev) => (prev + 1) % SEQUENCE.length);
    }, SEQUENCE[stepIdx].durationMs);
    return () => window.clearTimeout(timer);
  }, [stepIdx]);

  // Lazily activate each facet's MP4 only when its reveal beat starts (prevents 3 parallel video downloads on mobile load)
  useEffect(() => {
    if (currentPhase.mode === 'video') {
      const idx = currentPhase.facet;
      setLoadedFacets((prev) => {
        if (prev[idx]) return prev;
        const next: [boolean, boolean, boolean] = [prev[0], prev[1], prev[2]];
        next[idx] = true;
        return next;
      });
    }
  }, [currentPhase]);

  // Only decode/play the currently visible facet video (and pause all when tab is backgrounded)
  useEffect(() => {
    const syncPlayback = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      const visibleFacet = currentPhase.mode === 'video' ? currentPhase.facet : null;
      videoRefs.current.forEach((v, idx) => {
        if (!v) return;
        if (!hidden && visibleFacet === idx) {
          if (v.paused) void v.play().catch(() => {});
        } else if (!v.paused) {
          v.pause();
        }
      });
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [currentPhase]);

  // On unmount (e.g., clicking "Create clip"), immediately abort all hero video sockets so iOS/mobile connections are free for Upload
  useEffect(() => {
    return () => {
      videoRefs.current.forEach((v) => {
        if (!v) return;
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore media teardown race
        }
      });
    };
  }, []);

  const activeFacet = currentPhase.mode === 'video' ? currentPhase.facet : null;

  return (
    <div
      data-testid="hero-animated-logo"
      data-active-facet={activeFacet === null ? 'logo' : String(activeFacet)}
      className={`relative aspect-square w-[210px] sm:w-[270px] lg:w-[320px] shrink-0 select-none ${className}`}
    >
      {/* Subtle optical ambient glow behind the sculpted logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full bg-[#0071E3]/16 blur-3xl transition-opacity duration-700"
        style={{ opacity: activeFacet !== null ? 0.95 : 0.65 }}
      />

      {/* Hidden SVG defining crisp outer silhouette clip + soft feathered facet masks */}
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        className="pointer-events-none absolute"
        viewBox="0 0 100 100"
      >
        <defs>
          {/* Outer ClipStudio logo silhouette in objectBoundingBox units (0..1) */}
          <clipPath id={`hero-logo-clip-${uid}`} clipPathUnits="objectBoundingBox">
            <path transform="scale(0.01)" d={PATH_OUTER} />
          </clipPath>

          {/* Soft feathered blur filter for organic blur transition between video facet & logo */}
          <filter id={`facet-blur-${uid}`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4.4" />
          </filter>

          <mask
            id={`facet-mask-0-${uid}`}
            maskUnits="objectBoundingBox"
            maskContentUnits="objectBoundingBox"
          >
            <rect width="1" height="1" fill="black" />
            <g transform="scale(0.01)">
              <path d={PATH_UPPER_WING} fill="white" filter={`url(#facet-blur-${uid})`} />
            </g>
          </mask>

          <mask
            id={`facet-mask-1-${uid}`}
            maskUnits="objectBoundingBox"
            maskContentUnits="objectBoundingBox"
          >
            <rect width="1" height="1" fill="black" />
            <g transform="scale(0.01)">
              <path d={PATH_RIGHT_FOLD} fill="white" filter={`url(#facet-blur-${uid})`} />
            </g>
          </mask>

          <mask
            id={`facet-mask-2-${uid}`}
            maskUnits="objectBoundingBox"
            maskContentUnits="objectBoundingBox"
          >
            <rect width="1" height="1" fill="black" />
            <g transform="scale(0.01)">
              <path d={PATH_BOTTOM_RIBBON} fill="white" filter={`url(#facet-blur-${uid})`} />
            </g>
          </mask>
        </defs>
      </svg>

      {/* Layer 1: Living animated ClipStudio brand emblem (same color rhythm as ClipStudioLogo) */}
      <svg
        viewBox="0 0 100 100"
        className="relative z-10 h-full w-full drop-shadow-[0_22px_38px_rgba(0,68,180,0.22)]"
        aria-label="ClipStudio animated logo"
      >
        <defs>
          <linearGradient id={`hero-base-${uid}`} x1="12%" y1="6%" x2="88%" y2="94%">
            <stop offset="0%" stopColor="#60C5FF">
              <animate
                attributeName="stop-color"
                values="#60C5FF;#1C94FF;#3B82F6;#60C5FF"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="52%" stopColor="#0071E3">
              <animate
                attributeName="stop-color"
                values="#0071E3;#004AD6;#0EA5E9;#0071E3"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#0038A8">
              <animate
                attributeName="stop-color"
                values="#0038A8;#002580;#0050C8;#0038A8"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>

          <linearGradient id={`hero-fold-${uid}`} x1="88%" y1="22%" x2="22%" y2="96%">
            <stop offset="0%" stopColor="#003EB5">
              <animate
                attributeName="stop-color"
                values="#003EB5;#002A8F;#0353CC;#003EB5"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#001D6E">
              <animate
                attributeName="stop-color"
                values="#001D6E;#001149;#00287D;#001D6E"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>

          <linearGradient id={`hero-ribbon-${uid}`} x1="16%" y1="88%" x2="82%" y2="28%">
            <stop offset="0%" stopColor="#0052CC">
              <animate
                attributeName="stop-color"
                values="#0052CC;#003AA8;#0284C7;#0052CC"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="58%" stopColor="#0A84FF">
              <animate
                attributeName="stop-color"
                values="#0A84FF;#38BDF8;#0071E3;#0A84FF"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#6AD0FF">
              <animate
                attributeName="stop-color"
                values="#6AD0FF;#A5E8FF;#38BDF8;#6AD0FF"
                dur="5.5s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>
        </defs>

        <path d={PATH_OUTER} fill={`url(#hero-base-${uid})`} />
        <path d={PATH_RIGHT_FOLD} fill={`url(#hero-fold-${uid})`} />
        <path d={PATH_BOTTOM_RIBBON} fill={`url(#hero-ribbon-${uid})`} />
      </svg>

      {/* Layer 2: Clipped to the exact logo silhouette — 3 feathered video facets that reveal rhythmically */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          clipPath: `url(#hero-logo-clip-${uid})`,
          WebkitClipPath: `url(#hero-logo-clip-${uid})`,
        }}
      >
        {FACET_REELS.map((reel, idx) => {
          const isVisible = activeFacet === idx;
          return (
            <div
              key={reel.src}
              aria-hidden="true"
              className="absolute inset-0 transition-all duration-700 ease-out"
              style={{
                maskImage: `url(#facet-mask-${idx}-${uid})`,
                WebkitMaskImage: `url(#facet-mask-${idx}-${uid})`,
                maskSize: '100% 100%',
                WebkitMaskSize: '100% 100%',
                opacity: isVisible ? 0.96 : 0,
                filter: isVisible ? 'blur(0px) saturate(1.12)' : 'blur(10px) saturate(0.9)',
                transform: isVisible ? 'scale(1.01)' : 'scale(1.08)',
              }}
            >
              <video
                ref={(el) => {
                  videoRefs.current[idx] = el;
                }}
                src={loadedFacets[idx] ? reel.src : undefined}
                poster={reel.poster}
                autoPlay={isVisible}
                muted
                loop
                playsInline
                preload={loadedFacets[idx] ? 'metadata' : 'none'}
                className="h-full w-full object-cover"
              />
              {/* Soft blue optical vignette along the seam so video merges naturally into the logo */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(10,132,255,0.06) 42%, rgba(0,74,214,0.42) 100%)',
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Layer 3: Subtle glass specular highlight rim on top of both logo & video displays */}
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 h-full w-full"
      >
        <path
          d={PATH_OUTER}
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="0.9"
        />
        <path
          d={PATH_BOTTOM_RIBBON}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="0.7"
        />
      </svg>
    </div>
  );
};

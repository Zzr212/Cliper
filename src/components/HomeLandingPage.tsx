import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, X } from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import { HeroAnimatedLogo } from './HeroAnimatedLogo';
import { RightMenuDrawer, TopMenuTriggerButton } from './RightMenuDrawer';
import type { AuthUser } from '../types/studio';

interface HomeLandingPageProps {
  onCreateClip: () => void;
  onOpenMyClips?: () => void;
  onOpenLibrary?: () => void;
  libraryUnreadCount?: number;
  onOpenAuth: (mode: 'login' | 'register') => void;
  authUser: AuthUser | null;
  onSignOut: () => void;
  onOpenSupport: () => void;
  onOpenAdmin?: () => void;
  onMarkMessagesRead?: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'What video sources and formats can I edit in ClipStudio?',
    a: 'Upload MP4, MOV, WebM, or MKV files directly from your computer or phone, or paste any YouTube link and drag the timeline selector to capture up to 3 minutes in clean HD.',
  },
  {
    q: 'Can I turn widescreen videos into vertical TikTok, Reels, or Shorts clips?',
    a: 'Yes. Switch between 9:16, 4:5, 1:1, and 16:9 directly inside the editor. Enable Background Blur to replace black top and bottom bars with a smooth blurred backdrop of your footage.',
  },
  {
    q: 'How do automatic captions and speech-tracking animations work?',
    a: 'Generate word-synced captions in Bosnian, Croatian, Serbian, English, German, and more. Choose from kinetic styles, speech-following motion trackers, frosted glass typography, and custom backdrop shapes—then drag or resize them directly on the video frame.',
  },
  {
    q: 'Can I layer extra videos, photos, and music over my main clip?',
    a: 'Yes. Open the Media tab to place B-roll clips or images on the overlay track, and use the Audio tab to import your own MP3/WAV melodies or pick from 64 built-in royalty-free music tracks and viral sound effects.',
  },
  {
    q: 'What export formats and resolutions are available?',
    a: 'Export finished clips in MP4, MOV, or WebM at 1080p, 720p, or 480p in 30 or 60 fps—or download standalone .SRT subtitle files whenever you need them.',
  },
];

export const HomeLandingPage: React.FC<HomeLandingPageProps> = ({
  onCreateClip,
  onOpenMyClips,
  onOpenLibrary,
  libraryUnreadCount = 0,
  onOpenAuth,
  authUser,
  onSignOut,
  onOpenSupport,
  onOpenAdmin,
  onMarkMessagesRead,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Smart Scroll-Aware Header: hides on scroll down, reveals on scroll up
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);

  // Scroll-reveal states for Hero 2 (5 items) and Hero 3 (4 workflow nodes)
  const [visibleHero2Items, setVisibleHero2Items] = useState<Record<number, boolean>>({ 0: true });
  const [visibleWorkflowNodes, setVisibleWorkflowNodes] = useState<Record<number, boolean>>({
    0: true,
  });
  const hero2Refs = useRef<Array<HTMLDivElement | null>>([]);
  const workflowRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY || 0;
      const prevY = lastScrollYRef.current;
      const delta = currentY - prevY;

      if (currentY <= 48) {
        setHeaderHidden(false);
      } else if (delta > 6) {
        setHeaderHidden(true);
      } else if (delta < -5) {
        setHeaderHidden(false);
      }
      lastScrollYRef.current = currentY;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setVisibleHero2Items({ 0: true, 1: true, 2: true, 3: true, 4: true });
      setVisibleWorkflowNodes({ 0: true, 1: true, 2: true, 3: true });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const h2Idx = entry.target.getAttribute('data-hero2-idx');
          if (h2Idx !== null) {
            const idx = Number(h2Idx);
            setVisibleHero2Items((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
          }
          const wfIdx = entry.target.getAttribute('data-wf-idx');
          if (wfIdx !== null) {
            const idx = Number(wfIdx);
            setVisibleWorkflowNodes((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
          }
        }
      },
      { threshold: 0.16, rootMargin: '0px 0px -40px 0px' }
    );

    for (const el of hero2Refs.current) {
      if (el) observer.observe(el);
    }
    for (const el of workflowRefs.current) {
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* Keyframes for Hero 1 Bottom-to-Top Interlocked Multi-Resolution Device Frames & Hero 3 Workflow */}
      <style>{`
        @keyframes heroMosaicRisePrimary {
          0% { transform: translate3d(0, 0px, 0); }
          100% { transform: translate3d(0, -240px, 0); }
        }
        @keyframes workflowDashFlow {
          to { stroke-dashoffset: -48; }
        }
      `}</style>

      {/* Smart Scroll-Aware Header: Retracts on scroll down, reveals on scroll up */}
      <header
        data-testid="home-smart-header"
        data-hidden={headerHidden ? 'true' : 'false'}
        className={`sticky top-0 z-40 h-16 bg-[#F5F5F7]/88 backdrop-blur-xl border-b border-black/[0.06] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          headerHidden
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <ClipStudioLogo size={26} />
            <span className="font-ui text-[16px] font-bold tracking-tight text-[#1D1D1F]">
              ClipStudio
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#6E6E73]">
            <a href="#showcase" className="hover:text-[#1D1D1F] transition-colors">
              Resolutions &amp; Tools
            </a>
            <a href="#workflow" className="hover:text-[#1D1D1F] transition-colors">
              Workflow
            </a>
            {onOpenMyClips && (
              <button
                type="button"
                onClick={onOpenMyClips}
                data-testid="home-nav-my-clips-btn"
                className="hover:text-[#1D1D1F] transition-colors cursor-pointer"
              >
                My Clips
              </button>
            )}
            {onOpenLibrary && (
              <button
                type="button"
                onClick={onOpenLibrary}
                data-testid="home-nav-library-btn"
                className="inline-flex items-center gap-1.5 hover:text-[#1D1D1F] transition-colors cursor-pointer"
              >
                <span>Library</span>
                {libraryUnreadCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0071E3] px-1 font-mono-tabular text-[10px] font-bold text-white">
                    {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
                  </span>
                )}
              </button>
            )}
            <a href="#faq" className="hover:text-[#1D1D1F] transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center">
            <TopMenuTriggerButton
              onClick={() => setMenuOpen(true)}
              authUser={authUser}
              extraUnreadCount={libraryUnreadCount}
              testId="top-menu-drawer-btn"
            />
          </div>
        </div>
      </header>

      <RightMenuDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        authUser={authUser}
        onOpenAuth={onOpenAuth}
        onSignOut={onSignOut}
        onOpenSupport={onOpenSupport}
        onOpenAdmin={onOpenAdmin}
        onCreateClip={onCreateClip}
        onOpenMyClips={onOpenMyClips}
        onOpenLibrary={onOpenLibrary}
        libraryUnreadCount={libraryUnreadCount}
        onOpenTerms={() => setShowTermsModal(true)}
        onMarkMessagesRead={onMarkMessagesRead}
        variant="home"
      />

      <main className="flex-1">
        {/* HERO 1: Animated Interlocked Multi-Resolution Device Frames Background Flowing Fluidly from Bottom to Top */}
        <section
          data-testid="home-hero-1"
          className="relative overflow-hidden min-h-[calc(100svh-4rem)] flex flex-col items-center justify-center px-5 sm:px-8 pt-14 sm:pt-20 pb-20 sm:pb-28"
        >
          {/* Background Layer: Pure Interlocked Device & Resolution Frames Mosaic (No Text, No Random Floating Layers) Rising from Bottom to Top */}
          <div
            data-testid="hero1-frames-bg"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none"
          >
            <div
              className="absolute inset-x-0 -top-[240px] -bottom-[240px]"
              style={{
                animation: 'heroMosaicRisePrimary 20s linear infinite',
              }}
            >
              <svg className="h-full w-full opacity-[0.17]" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern
                    id="cs-hero1-device-frames-mosaic"
                    width="240"
                    height="240"
                    patternUnits="userSpaceOnUse"
                  >
                    {/* 9:16 Vertical Phone Frame (Top-Left) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="12" y="12" width="56" height="98" rx="9" />
                      {/* Phone speaker & bottom home indicator */}
                      <line x1="33" y1="18" x2="47" y2="18" strokeLinecap="round" />
                      <line x1="32" y1="103" x2="48" y2="103" strokeLinecap="round" opacity="0.65" />
                      {/* Inner safe-zone dashed frame */}
                      <rect
                        x="18"
                        y="24"
                        width="44"
                        height="72"
                        rx="3.5"
                        strokeDasharray="2.5 2.5"
                        opacity="0.55"
                      />
                    </g>

                    {/* 16:9 Widescreen Monitor / Player Frame (Top-Right) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="80" y="12" width="148" height="82" rx="8" />
                      {/* Inner broadcast safe guide */}
                      <rect
                        x="88"
                        y="20"
                        width="132"
                        height="66"
                        rx="4"
                        strokeDasharray="3 3"
                        opacity="0.48"
                      />
                      {/* Corner crop ticks */}
                      <path d="M92 28 L92 23 L97 23 M216 28 L216 23 L211 23 M92 78 L92 83 L97 83 M216 78 L216 83 L211 83" />
                      {/* Monitor stand bar */}
                      <line x1="138" y1="99" x2="170" y2="99" strokeLinecap="round" opacity="0.55" />
                    </g>

                    {/* 4:5 Portrait Tablet / Feed Frame (Bottom-Left) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="12" y="122" width="84" height="106" rx="8" />
                      <rect
                        x="20"
                        y="130"
                        width="68"
                        height="90"
                        rx="4"
                        strokeDasharray="3 3"
                        opacity="0.5"
                      />
                      <path d="M24 138 L24 134 L28 134 M84 138 L84 134 L80 134 M24 212 L24 216 L28 216 M84 212 L84 216 L80 216" />
                    </g>

                    {/* 1:1 Square Frame (Middle-Center) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="108" y="108" width="72" height="72" rx="7" />
                      <rect
                        x="116"
                        y="116"
                        width="56"
                        height="56"
                        rx="3.5"
                        strokeDasharray="2.5 2.5"
                        opacity="0.5"
                      />
                    </g>

                    {/* Compact Vertical Mobile Frame (Middle-Right) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="192" y="108" width="36" height="72" rx="6" />
                      <line x1="205" y1="113" x2="215" y2="113" strokeLinecap="round" opacity="0.7" />
                      <rect
                        x="197"
                        y="118"
                        width="26"
                        height="54"
                        rx="2.5"
                        strokeDasharray="2 2"
                        opacity="0.48"
                      />
                    </g>

                    {/* 21:9 Ultra-Wide Cinema Frame (Bottom-Right) */}
                    <g stroke="#52525B" strokeWidth="1.2" fill="none">
                      <rect x="108" y="192" width="120" height="36" rx="6" />
                      <rect
                        x="115"
                        y="198"
                        width="106"
                        height="24"
                        rx="3"
                        strokeDasharray="2.5 2.5"
                        opacity="0.48"
                      />
                    </g>
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#cs-hero1-device-frames-mosaic)" />
              </svg>
            </div>

            {/* Smooth Top/Bottom & Radial Vignette Mask so frames emerge cleanly at the bottom, protect center text, and dissolve at the top */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(to top, rgba(245,245,247,0.92) 0%, rgba(245,245,247,0.12) 16%, rgba(245,245,247,0.12) 82%, rgba(245,245,247,0.95) 100%), radial-gradient(circle at 50% 48%, rgba(245,245,247,0.78) 0%, rgba(245,245,247,0.25) 46%, rgba(245,245,247,0.65) 100%)',
              }}
            />
          </div>

          {/* Foreground Hero 1 Content */}
          <div className="relative z-10 max-w-5xl mx-auto flex flex-col items-center">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-7 sm:gap-12 lg:gap-16">
              <HeroAnimatedLogo />

              <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
                <h1
                  data-testid="hero-stacked-slogan"
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="font-extrabold tracking-[-0.045em] leading-[0.9] text-[62px] sm:text-[82px] lg:text-[98px] text-[#1D1D1F] select-none"
                >
                  <span className="block">All</span>
                  <span className="block text-[#1D1D1F]/80">in</span>
                  <span className="block text-[#0071E3]">one</span>
                </h1>
                <p className="mt-5 max-w-[30ch] text-[15px] sm:text-[16px] leading-[1.55] text-[#6E6E73]">
                  Clip YouTube or raw footage, style kinetic captions, and export crisp vertical
                  videos in one browser studio.
                </p>
              </div>
            </div>

            <div className="mt-11 sm:mt-14 flex justify-center">
              <button
                type="button"
                onClick={onCreateClip}
                data-testid="home-create-clip-btn"
                className="h-13 px-9 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white text-[15.5px] font-semibold tracking-tight transition-all active:scale-[0.98] inline-flex items-center gap-2.5 shadow-[0_10px_28px_rgba(0,113,227,0.28)] cursor-pointer"
              >
                <span>Create clip</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* HERO 2: 5 Scroll-Revealed Architectural Graphic Showcases (All Resolutions, YT Record, Resolutions, Titles, Editor) */}
        <section
          id="showcase"
          data-testid="home-hero-2"
          className="bg-[#111214] text-white py-24 sm:py-32 border-t border-white/[0.07]"
        >
          <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-24 sm:space-y-32">
            {/* ITEM 1: ALL RESOLUTIONS */}
            <div
              ref={(el) => {
                hero2Refs.current[0] = el;
              }}
              data-hero2-idx="0"
              data-testid="hero2-item-0"
              className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visibleHero2Items[0]
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-12'
              }`}
            >
              {/* Left: Large Custom Vector Graphic for All Resolutions */}
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#17181C] p-6 sm:p-9 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <svg
                  viewBox="0 0 560 340"
                  fill="none"
                  className="w-full h-auto block"
                  aria-label="All resolutions multi-format graphic"
                >
                  {/* Subtle studio grid */}
                  <g stroke="rgba(255,255,255,0.05)" strokeWidth="1">
                    <line x1="0" y1="85" x2="560" y2="85" />
                    <line x1="0" y1="170" x2="560" y2="170" />
                    <line x1="0" y1="255" x2="560" y2="255" />
                    <line x1="140" y1="0" x2="140" y2="340" />
                    <line x1="280" y1="0" x2="280" y2="340" />
                    <line x1="420" y1="0" x2="420" y2="340" />
                  </g>

                  {/* 16:9 Widescreen Master Frame */}
                  <rect
                    x="44"
                    y="56"
                    width="472"
                    height="228"
                    rx="14"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="1.75"
                    strokeDasharray="6 6"
                  />
                  <text
                    x="60"
                    y="80"
                    fill="rgba(255,255,255,0.55)"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    16:9 WIDESCREEN
                  </text>

                  {/* 1:1 Square Frame */}
                  <rect
                    x="156"
                    y="46"
                    width="248"
                    height="248"
                    rx="14"
                    stroke="rgba(96,165,250,0.45)"
                    strokeWidth="1.75"
                  />
                  <text
                    x="352"
                    y="68"
                    fill="#60A5FA"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    1:1
                  </text>

                  {/* 4:5 Portrait Frame */}
                  <rect
                    x="184"
                    y="32"
                    width="192"
                    height="276"
                    rx="14"
                    stroke="rgba(56,189,248,0.55)"
                    strokeWidth="1.75"
                  />
                  <text
                    x="196"
                    y="54"
                    fill="#38BDF8"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    4:5
                  </text>

                  {/* 9:16 Dominant Vertical Short Frame */}
                  <rect
                    x="208"
                    y="16"
                    width="144"
                    height="308"
                    rx="18"
                    fill="rgba(0,113,227,0.12)"
                    stroke="#0071E3"
                    strokeWidth="2.5"
                  />
                  {/* Corner registration brackets on 9:16 */}
                  <path
                    d="M218 38 V26 H230 M342 38 V26 H330 M218 302 V314 H230 M342 302 V314 H330"
                    stroke="#60A5FA"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  {/* Center ClipStudio Outlined Play Triangle */}
                  <path
                    d="M268 148 L268 192 L302 170 Z"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  <text
                    x="252"
                    y="296"
                    fill="#FFFFFF"
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    9:16 SHORT
                  </text>
                </svg>
              </div>

              {/* Right: Concise English Keyword & Caption */}
              <div className="lg:col-span-5 space-y-4">
                <p className="font-mono-tabular text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#60A5FA]">
                  01 · MULTI-FORMAT ENGINE
                </p>
                <h2
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="text-[42px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-[0.95] text-white"
                >
                  All Resolutions
                </h2>
                <p className="text-[15px] leading-[1.6] text-white/65 max-w-[38ch]">
                  Switch seamlessly between 9:16 vertical, 4:5 portrait, 1:1 square, and 16:9
                  widescreen inside one adaptive canvas.
                </p>
              </div>
            </div>

            {/* ITEM 2: YT RECORD */}
            <div
              ref={(el) => {
                hero2Refs.current[1] = el;
              }}
              data-hero2-idx="1"
              data-testid="hero2-item-1"
              className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visibleHero2Items[1]
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-12'
              }`}
            >
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#17181C] p-6 sm:p-9 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <svg
                  viewBox="0 0 560 320"
                  fill="none"
                  className="w-full h-auto block"
                  aria-label="YouTube timeline range capture graphic"
                >
                  {/* Video Monitor Frame */}
                  <rect
                    x="48"
                    y="24"
                    width="464"
                    height="190"
                    rx="16"
                    fill="#111214"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1.75"
                  />
                  {/* Recording Indicator Pill */}
                  <rect
                    x="68"
                    y="42"
                    width="88"
                    height="24"
                    rx="12"
                    fill="rgba(239,68,68,0.16)"
                    stroke="#EF4444"
                    strokeWidth="1.2"
                  />
                  <circle cx="82" cy="54" r="4" fill="#EF4444" />
                  <text
                    x="94"
                    y="58"
                    fill="#FCA5A5"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    YT REC
                  </text>

                  {/* Center Play / Capture Reticle */}
                  <rect
                    x="212"
                    y="58"
                    width="136"
                    height="122"
                    rx="10"
                    stroke="#0071E3"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                  />
                  <path
                    d="M268 100 L268 138 L298 119 Z"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />

                  {/* Timeline Range Selector Bar (00:00 -> 03:00) */}
                  <rect
                    x="48"
                    y="236"
                    width="464"
                    height="56"
                    rx="12"
                    fill="#111214"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="1.5"
                  />
                  {/* Audio waveform bars inside timeline */}
                  <g stroke="rgba(255,255,255,0.22)" strokeWidth="2" strokeLinecap="round">
                    <line x1="76" y1="254" x2="76" y2="274" />
                    <line x1="92" y1="248" x2="92" y2="280" />
                    <line x1="108" y1="256" x2="108" y2="272" />
                    <line x1="124" y1="250" x2="124" y2="278" />
                    <line x1="420" y1="252" x2="420" y2="276" />
                    <line x1="436" y1="248" x2="436" y2="280" />
                    <line x1="452" y1="256" x2="452" y2="272" />
                    <line x1="468" y1="252" x2="468" y2="276" />
                  </g>

                  {/* Active Highlighted Capture Window */}
                  <rect
                    x="148"
                    y="236"
                    width="248"
                    height="56"
                    rx="10"
                    fill="rgba(0,113,227,0.2)"
                    stroke="#0071E3"
                    strokeWidth="2.5"
                  />
                  <g stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="172" y1="250" x2="172" y2="278" />
                    <line x1="188" y1="244" x2="188" y2="284" />
                    <line x1="204" y1="252" x2="204" y2="276" />
                    <line x1="220" y1="246" x2="220" y2="282" />
                    <line x1="236" y1="254" x2="236" y2="274" />
                    <line x1="252" y1="244" x2="252" y2="284" />
                    <line x1="268" y1="248" x2="268" y2="280" />
                    <line x1="284" y1="252" x2="284" y2="276" />
                    <line x1="300" y1="245" x2="300" y2="283" />
                    <line x1="316" y1="250" x2="316" y2="278" />
                    <line x1="332" y1="246" x2="332" y2="282" />
                    <line x1="348" y1="254" x2="348" y2="274" />
                    <line x1="364" y1="248" x2="364" y2="280" />
                  </g>
                  <text
                    x="224"
                    y="227"
                    fill="#60A5FA"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    00:42 ── 02:18 (SYNC AUDIO)
                  </text>
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <p className="font-mono-tabular text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#60A5FA]">
                  02 · TIMELINE CAPTURE
                </p>
                <h2
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="text-[42px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-[0.95] text-white"
                >
                  YT Record
                </h2>
                <p className="text-[15px] leading-[1.6] text-white/65 max-w-[38ch]">
                  Paste any YouTube link, slide the range window up to 3 minutes, and record clean
                  frames with synchronized original audio.
                </p>
              </div>
            </div>

            {/* ITEM 3: RESOLUTIONS (1080p 60fps & Live Blur-Fill Framing) */}
            <div
              ref={(el) => {
                hero2Refs.current[2] = el;
              }}
              data-hero2-idx="2"
              data-testid="hero2-item-2"
              className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visibleHero2Items[2]
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-12'
              }`}
            >
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#17181C] p-6 sm:p-9 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <svg
                  viewBox="0 0 560 320"
                  fill="none"
                  className="w-full h-auto block"
                  aria-label="Resolutions and live background blur graphic"
                >
                  {/* Vertical 1080x1920 Stage with Top/Bottom Blur Zones */}
                  <rect
                    x="196"
                    y="18"
                    width="168"
                    height="284"
                    rx="18"
                    fill="#111214"
                    stroke="#0071E3"
                    strokeWidth="2.2"
                  />
                  {/* Top Blur Zone */}
                  <rect
                    x="202"
                    y="24"
                    width="156"
                    height="76"
                    rx="12"
                    fill="rgba(96,165,250,0.12)"
                  />
                  <text
                    x="234"
                    y="66"
                    fill="rgba(255,255,255,0.48)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    AMBIENT BLUR FILL
                  </text>

                  {/* Center Uncropped 16:9 Source Frame inside Vertical Canvas */}
                  <rect
                    x="202"
                    y="104"
                    width="156"
                    height="112"
                    rx="6"
                    fill="rgba(0,113,227,0.24)"
                    stroke="#60A5FA"
                    strokeWidth="2"
                  />
                  <text
                    x="236"
                    y="164"
                    fill="#FFFFFF"
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    1080p · 60FPS
                  </text>

                  {/* Bottom Blur Zone */}
                  <rect
                    x="202"
                    y="220"
                    width="156"
                    height="76"
                    rx="12"
                    fill="rgba(96,165,250,0.12)"
                  />
                  <text
                    x="234"
                    y="262"
                    fill="rgba(255,255,255,0.48)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    AMBIENT BLUR FILL
                  </text>

                  {/* Left & Right Resolution Calibration Badges */}
                  <rect
                    x="44"
                    y="84"
                    width="120"
                    height="56"
                    rx="12"
                    stroke="rgba(255,255,255,0.18)"
                    fill="#111214"
                  />
                  <text
                    x="62"
                    y="108"
                    fill="#60A5FA"
                    fontSize="13"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    1080 × 1920
                  </text>
                  <text
                    x="62"
                    y="126"
                    fill="rgba(255,255,255,0.5)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    FULL HD VERTICAL
                  </text>

                  <rect
                    x="396"
                    y="180"
                    width="120"
                    height="56"
                    rx="12"
                    stroke="rgba(255,255,255,0.18)"
                    fill="#111214"
                  />
                  <text
                    x="416"
                    y="204"
                    fill="#38BDF8"
                    fontSize="13"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    720p / 480p
                  </text>
                  <text
                    x="416"
                    y="222"
                    fill="rgba(255,255,255,0.5)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    FAST RENDER
                  </text>
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <p className="font-mono-tabular text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#60A5FA]">
                  03 · PIXEL CALIBRATION &amp; BLUR FILL
                </p>
                <h2
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="text-[42px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-[0.95] text-white"
                >
                  Resolutions
                </h2>
                <p className="text-[15px] leading-[1.6] text-white/65 max-w-[38ch]">
                  Preserve full horizontal detail inside vertical feeds with live motion-blurred
                  backdrops and crisp 1080p 60fps output.
                </p>
              </div>
            </div>

            {/* ITEM 4: TITLES (Kinetic Speech-Synced Subtitles & 120+ Title Presets) */}
            <div
              ref={(el) => {
                hero2Refs.current[3] = el;
              }}
              data-hero2-idx="3"
              data-testid="hero2-item-3"
              className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visibleHero2Items[3]
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-12'
              }`}
            >
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#17181C] p-6 sm:p-9 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <svg
                  viewBox="0 0 560 320"
                  fill="none"
                  className="w-full h-auto block"
                  aria-label="Kinetic titles and speech-synced captions graphic"
                >
                  {/* Title Canvas Frame */}
                  <rect
                    x="44"
                    y="28"
                    width="472"
                    height="264"
                    rx="18"
                    fill="#111214"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1.5"
                  />

                  {/* Hopping Cube Tracker Arc above active word */}
                  <path
                    d="M150 96 Q215 54 278 92"
                    stroke="#60A5FA"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                  />
                  <rect
                    x="270"
                    y="76"
                    width="14"
                    height="14"
                    rx="3"
                    fill="#0071E3"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />

                  {/* Word-by-word Kinetic Caption Strip */}
                  <text
                    x="104"
                    y="138"
                    fill="rgba(255,255,255,0.55)"
                    fontSize="26"
                    fontFamily="Outfit, sans-serif"
                    fontWeight="800"
                  >
                    EVERY
                  </text>

                  {/* Active Word Highlight Box */}
                  <rect
                    x="208"
                    y="104"
                    width="142"
                    height="46"
                    rx="10"
                    fill="#0071E3"
                  />
                  <text
                    x="226"
                    y="137"
                    fill="#FFFFFF"
                    fontSize="26"
                    fontFamily="Outfit, sans-serif"
                    fontWeight="800"
                  >
                    SPOKEN
                  </text>

                  <text
                    x="368"
                    y="138"
                    fill="#FFFFFF"
                    fontSize="26"
                    fontFamily="Outfit, sans-serif"
                    fontWeight="800"
                  >
                    WORD
                  </text>

                  {/* Hollow Frosted Glass Stroked Title Showcase */}
                  <rect
                    x="96"
                    y="176"
                    width="368"
                    height="62"
                    rx="14"
                    fill="rgba(255,255,255,0.04)"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="138"
                    y="218"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    fontSize="28"
                    fontFamily="Outfit, sans-serif"
                    fontWeight="800"
                    letterSpacing="3"
                  >
                    HOLLOW GLASS
                  </text>

                  {/* Interactive Transform Handles */}
                  <circle cx="96" cy="176" r="4.5" fill="#60A5FA" />
                  <circle cx="464" cy="176" r="4.5" fill="#60A5FA" />
                  <circle cx="96" cy="238" r="4.5" fill="#60A5FA" />
                  <circle cx="464" cy="238" r="4.5" fill="#60A5FA" />
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <p className="font-mono-tabular text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#60A5FA]">
                  04 · KINETIC TYPOGRAPHY
                </p>
                <h2
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="text-[42px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-[0.95] text-white"
                >
                  Titles
                </h2>
                <p className="text-[15px] leading-[1.6] text-white/65 max-w-[38ch]">
                  Word-synced captions and custom title overlays with Cube Hop trackers, hollow
                  frosted glass lettering, and 120+ presets.
                </p>
              </div>
            </div>

            {/* ITEM 5: EDITOR (Multi-Track Timeline Studio) */}
            <div
              ref={(el) => {
                hero2Refs.current[4] = el;
              }}
              data-hero2-idx="4"
              data-testid="hero2-item-4"
              className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visibleHero2Items[4]
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-12'
              }`}
            >
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#17181C] p-6 sm:p-9 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <svg
                  viewBox="0 0 560 320"
                  fill="none"
                  className="w-full h-auto block"
                  aria-label="Multi-track timeline editor graphic"
                >
                  {/* Timeline Workspace Container */}
                  <rect
                    x="32"
                    y="24"
                    width="496"
                    height="272"
                    rx="16"
                    fill="#111214"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1.5"
                  />

                  {/* Lane 1: Main Video Cut & Color Grade */}
                  <rect
                    x="56"
                    y="52"
                    width="210"
                    height="42"
                    rx="8"
                    fill="rgba(0,113,227,0.28)"
                    stroke="#0071E3"
                    strokeWidth="1.75"
                  />
                  <rect
                    x="274"
                    y="52"
                    width="228"
                    height="42"
                    rx="8"
                    fill="rgba(0,113,227,0.18)"
                    stroke="#60A5FA"
                    strokeWidth="1.5"
                  />
                  <text
                    x="72"
                    y="77"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    VIDEO TRACK · CLIP 01
                  </text>

                  {/* Lane 2: B-Roll & PIP Media Overlays */}
                  <rect
                    x="116"
                    y="108"
                    width="250"
                    height="36"
                    rx="8"
                    fill="rgba(168,85,247,0.2)"
                    stroke="#A855F7"
                    strokeWidth="1.5"
                  />
                  <text
                    x="132"
                    y="130"
                    fill="#E9D5FF"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    B-ROLL &amp; PIP MEDIA OVERLAY
                  </text>

                  {/* Lane 3: Kinetic Titles & Subtitles */}
                  <rect
                    x="64"
                    y="158"
                    width="176"
                    height="34"
                    rx="8"
                    fill="rgba(56,189,248,0.18)"
                    stroke="#38BDF8"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="252"
                    y="158"
                    width="216"
                    height="34"
                    rx="8"
                    fill="rgba(56,189,248,0.18)"
                    stroke="#38BDF8"
                    strokeWidth="1.5"
                  />
                  <text
                    x="80"
                    y="179"
                    fill="#BAE6FD"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    KINETIC TITLES &amp; CAPTIONS
                  </text>

                  {/* Lane 4: 2-Lane Audio Mixer (Music + Viral SFX) */}
                  <rect
                    x="56"
                    y="206"
                    width="446"
                    height="36"
                    rx="8"
                    fill="rgba(34,197,94,0.16)"
                    stroke="#22C55E"
                    strokeWidth="1.5"
                  />
                  <text
                    x="72"
                    y="228"
                    fill="#BBF7D0"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    AUDIO MIXER · 64+ MELODIES &amp; SFX
                  </text>

                  {/* Vertical Playhead Scrubber Needle */}
                  <line
                    x1="270"
                    y1="34"
                    x2="270"
                    y2="276"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <polygon points="263,34 277,34 270,44" fill="#FFFFFF" />
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <p className="font-mono-tabular text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#60A5FA]">
                  05 · NON-LINEAR WORKSPACE
                </p>
                <h2
                  style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                  className="text-[42px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-[0.95] text-white"
                >
                  Editor
                </h2>
                <p className="text-[15px] leading-[1.6] text-white/65 max-w-[38ch]">
                  Split clips at the playhead, layer B-roll overlays, dial in 55+ color filters, and
                  mix two dedicated audio lanes with 64 built-in tracks.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* HERO 3: Scroll-Revealed Winding Dashed Workflow Path (Upload ⇢ Edit ⇢ Export ⇢ Publish) */}
        <section
          id="workflow"
          data-testid="home-hero-3"
          className="bg-[#F5F5F7] text-[#1D1D1F] py-24 sm:py-32 border-t border-black/[0.06]"
        >
          <div className="max-w-4xl mx-auto px-5 sm:px-8">
            <div className="text-center max-w-xl mx-auto mb-16">
              <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0071E3]">
                FROM SOURCE TO FEED
              </p>
              <h2
                style={{ fontFamily: '"Outfit", "Plus Jakarta Sans", sans-serif' }}
                className="mt-2 text-[34px] sm:text-[44px] font-extrabold tracking-[-0.035em] leading-[1.05]"
              >
                Four steps from raw clip to published short.
              </h2>
            </div>

            <div className="relative flex flex-col items-center">
              {/* STEP 1: UPLOAD */}
              <div
                ref={(el) => {
                  workflowRefs.current[0] = el;
                }}
                data-wf-idx="0"
                data-testid="workflow-step-upload"
                className={`w-full flex flex-col sm:flex-row items-center gap-6 sm:gap-10 transition-all duration-700 ${
                  visibleWorkflowNodes[0]
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-10'
                }`}
              >
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-black/[0.1] bg-white shadow-[0_14px_34px_rgba(0,0,0,0.06)]">
                  {/* Custom SVG Upload Icon */}
                  <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
                    <path
                      d="M21 27V11M21 11L14 18M21 11L28 18"
                      stroke="#0071E3"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9 26V31C9 32.6569 10.3431 34 12 34H30C31.6569 34 33 32.6569 33 31V26"
                      stroke="#1D1D1F"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <div className="text-center sm:text-left">
                  <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.16em] text-[#0071E3]">
                    STEP 01
                  </span>
                  <h3 className="mt-1 font-ui text-[26px] font-bold tracking-tight text-[#1D1D1F]">
                    Upload
                  </h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-[#6E6E73] max-w-[44ch]">
                    Drop any MP4, MOV, or WebM file—or capture a 3-minute YouTube segment directly
                    into the studio.
                  </p>
                </div>
              </div>

              {/* Curved Winding Dashed Connector Line 1: Upload ⇢ Edit */}
              <div className="w-full max-w-lg my-2" aria-hidden="true">
                <svg viewBox="0 0 400 110" fill="none" className="w-full h-24 overflow-visible">
                  <path
                    d="M 60 6 C 60 58, 340 52, 340 104"
                    stroke="#0071E3"
                    strokeWidth="2.5"
                    strokeDasharray="8 8"
                    strokeLinecap="round"
                    style={{ animation: 'workflowDashFlow 2.4s linear infinite' }}
                  />
                  <circle cx="60" cy="6" r="4" fill="#0071E3" />
                  <circle cx="340" cy="104" r="4" fill="#0071E3" />
                </svg>
              </div>

              {/* STEP 2: EDIT */}
              <div
                ref={(el) => {
                  workflowRefs.current[1] = el;
                }}
                data-wf-idx="1"
                data-testid="workflow-step-edit"
                className={`w-full flex flex-col sm:flex-row-reverse items-center gap-6 sm:gap-10 transition-all duration-700 ${
                  visibleWorkflowNodes[1]
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-10'
                }`}
              >
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-black/[0.1] bg-white shadow-[0_14px_34px_rgba(0,0,0,0.06)]">
                  {/* Custom SVG Edit Icon */}
                  <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
                    <circle cx="13" cy="14" r="4" stroke="#1D1D1F" strokeWidth="2.4" />
                    <circle cx="13" cy="28" r="4" stroke="#1D1D1F" strokeWidth="2.4" />
                    <path
                      d="M16.5 16.5L32 29M16.5 25.5L32 13"
                      stroke="#0071E3"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <div className="text-center sm:text-right">
                  <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.16em] text-[#0071E3]">
                    STEP 02
                  </span>
                  <h3 className="mt-1 font-ui text-[26px] font-bold tracking-tight text-[#1D1D1F]">
                    Edit
                  </h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-[#6E6E73] max-w-[44ch]">
                    Reframe to 9:16 with blur-fill, generate kinetic speech-synced titles, layer
                    B-roll, and mix royalty-free melodies &amp; SFX.
                  </p>
                </div>
              </div>

              {/* Curved Winding Dashed Connector Line 2: Edit ⇢ Export */}
              <div className="w-full max-w-lg my-2" aria-hidden="true">
                <svg viewBox="0 0 400 110" fill="none" className="w-full h-24 overflow-visible">
                  <path
                    d="M 340 6 C 340 58, 60 52, 60 104"
                    stroke="#0071E3"
                    strokeWidth="2.5"
                    strokeDasharray="8 8"
                    strokeLinecap="round"
                    style={{ animation: 'workflowDashFlow 2.4s linear infinite' }}
                  />
                  <circle cx="340" cy="6" r="4" fill="#0071E3" />
                  <circle cx="60" cy="104" r="4" fill="#0071E3" />
                </svg>
              </div>

              {/* STEP 3: EXPORT */}
              <div
                ref={(el) => {
                  workflowRefs.current[2] = el;
                }}
                data-wf-idx="2"
                data-testid="workflow-step-export"
                className={`w-full flex flex-col sm:flex-row items-center gap-6 sm:gap-10 transition-all duration-700 ${
                  visibleWorkflowNodes[2]
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-10'
                }`}
              >
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-black/[0.1] bg-white shadow-[0_14px_34px_rgba(0,0,0,0.06)]">
                  {/* Custom SVG Export Icon */}
                  <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
                    <rect
                      x="9"
                      y="8"
                      width="24"
                      height="26"
                      rx="5"
                      stroke="#1D1D1F"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M21 15V26M21 26L16 21M21 26L26 21"
                      stroke="#0071E3"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <div className="text-center sm:text-left">
                  <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.16em] text-[#0071E3]">
                    STEP 03
                  </span>
                  <h3 className="mt-1 font-ui text-[26px] font-bold tracking-tight text-[#1D1D1F]">
                    Export
                  </h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-[#6E6E73] max-w-[44ch]">
                    Render crisp 1080p 60fps MP4, MOV, or WebM with sample-accurate audio/video
                    synchronization and burned-in captions.
                  </p>
                </div>
              </div>

              {/* Curved Winding Dashed Connector Line 3: Export ⇢ Publish */}
              <div className="w-full max-w-lg my-2" aria-hidden="true">
                <svg viewBox="0 0 400 110" fill="none" className="w-full h-24 overflow-visible">
                  <path
                    d="M 60 6 C 60 58, 340 52, 340 104"
                    stroke="#0071E3"
                    strokeWidth="2.5"
                    strokeDasharray="8 8"
                    strokeLinecap="round"
                    style={{ animation: 'workflowDashFlow 2.4s linear infinite' }}
                  />
                  <circle cx="60" cy="6" r="4" fill="#0071E3" />
                  <circle cx="340" cy="104" r="4" fill="#0071E3" />
                </svg>
              </div>

              {/* STEP 4: PUBLISH */}
              <div
                ref={(el) => {
                  workflowRefs.current[3] = el;
                }}
                data-wf-idx="3"
                data-testid="workflow-step-publish"
                className={`w-full flex flex-col sm:flex-row-reverse items-center gap-6 sm:gap-10 transition-all duration-700 ${
                  visibleWorkflowNodes[3]
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-10'
                }`}
              >
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-[#0071E3]/30 bg-[#1D1D1F] text-white shadow-[0_16px_38px_rgba(0,113,227,0.2)]">
                  {/* Custom SVG Publish Icon */}
                  <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
                    <path
                      d="M33 9L19 23"
                      stroke="#60A5FA"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M33 9L24 33L19 23L9 18L33 9Z"
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <div className="text-center sm:text-right">
                  <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.16em] text-[#0071E3]">
                    STEP 04
                  </span>
                  <h3 className="mt-1 font-ui text-[26px] font-bold tracking-tight text-[#1D1D1F]">
                    Publish
                  </h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-[#6E6E73] max-w-[44ch]">
                    Share directly to TikTok, Instagram Reels, and YouTube Shorts with broadcast-grade
                    clarity and zero frame cropping surprises.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="bg-white border-t border-black/[0.06] py-20 sm:py-24">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <div className="mb-10">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0071E3] mb-2">
                FAQ
              </p>
              <h2 className="font-ui text-[30px] sm:text-[36px] font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Frequently asked questions
              </h2>
            </div>

            <div className="divide-y divide-black/[0.08] border-y border-black/[0.08]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="font-ui text-[15.5px] font-semibold text-[#1D1D1F]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#6E6E73] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#1D1D1F]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 pr-8 text-[14.5px] leading-[1.6] text-[#6E6E73]">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer with Terms of Use & Quick Links */}
      <footer className="bg-[#F5F5F7] border-t border-black/[0.08] py-10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <ClipStudioLogo size={22} />
            <div>
              <p className="font-ui text-[14px] font-bold tracking-tight text-[#1D1D1F]">
                ClipStudio
              </p>
              <p className="text-[12px] text-[#6E6E73]">
                © {new Date().getFullYear()} ClipStudio · www.clipperbalkan.com
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-[13px] font-medium text-[#6E6E73]">
            <button
              type="button"
              onClick={onCreateClip}
              className="hover:text-[#1D1D1F] transition-colors cursor-pointer"
            >
              Create clip
            </button>
            <a href="#showcase" className="hover:text-[#1D1D1F] transition-colors">
              Resolutions &amp; Tools
            </a>
            <a href="#workflow" className="hover:text-[#1D1D1F] transition-colors">
              Workflow
            </a>
            <a href="#faq" className="hover:text-[#1D1D1F] transition-colors">
              FAQ
            </a>
            <button
              type="button"
              data-testid="footer-support-btn"
              onClick={onOpenSupport}
              className="text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
            >
              Support
            </button>
            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              data-testid="footer-terms-btn"
              className="text-[#1D1D1F] hover:text-[#0071E3] transition-colors underline underline-offset-4 cursor-pointer"
            >
              Terms of Use
            </button>
          </div>
        </div>
        <div className="max-w-6xl mx-auto mt-4 pt-3 border-t border-black/[0.05] text-center sm:text-left text-[11.5px] text-[#86868B]">
          By visiting, accessing, or using ClipStudio (clipperbalkan.com), you confirm that you
          have read and agree to our{' '}
          <button
            type="button"
            onClick={() => setShowTermsModal(true)}
            className="text-[#4B4B52] underline underline-offset-2 hover:text-[#0071E3] cursor-pointer"
          >
            Terms of Use
          </button>
          .
        </div>
      </footer>

      {/* Terms of Use Modal */}
      {showTermsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Terms of Use"
          data-testid="terms-modal"
          className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border border-black/[0.08] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <div>
                <h3 className="font-ui text-[17px] font-bold text-[#1D1D1F]">
                  Terms of Use &amp; Privacy Commitment
                </h3>
                <p className="text-[11.5px] text-[#86868B]">
                  ClipStudio · clipperbalkan.com
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="w-8 h-8 rounded-lg hover:bg-black/[0.05] flex items-center justify-center text-[#6E6E73] cursor-pointer"
                aria-label="Close terms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 max-h-[72vh] overflow-y-auto space-y-4 text-[13.5px] leading-[1.68] text-[#4B4B52]">
              <p className="rounded-xl border border-[#0071E3]/20 bg-[#0071E3]/[0.04] px-4 py-3 text-[13px] text-[#1D1D1F]">
                <strong>1. Binding Acceptance by Visit &amp; Use.</strong> Merely visiting,
                browsing, registering on, or using any feature of ClipStudio
                (clipperbalkan.com) constitutes your full and binding acceptance of these Terms of
                Use. If you do not agree with any provision herein, you must immediately stop
                accessing and using the platform.
              </p>

              <p>
                <strong>2. Copyright Disclaimer &amp; User Responsibility for Content.</strong>{' '}
                ClipStudio operates strictly as a neutral technical editing and processing tool.
                We do not select, host, publish, verify, endorse, or distribute third-party media
                or copyrighted works. You are <strong>solely and exclusively responsible</strong>{' '}
                for all videos, audio tracks, images, subtitles, creator feeds, and external links
                (including YouTube URLs) that you import, cut, edit, or export. By processing any
                material through ClipStudio, you represent and warrant that you own the rights,
                hold a valid license, or have lawful authorization (such as fair use or creator
                permission) to do so. ClipStudio and its operators expressly disclaim all
                liability for copyright infringement, trademark claims, DMCA takedowns, or any
                unlawful use of third-party content performed by users.
              </p>

              <p>
                <strong>3. Encryption &amp; Protection of Personal Data.</strong> We are committed
                to safeguarding your personal account information. Passwords are protected with
                salted cryptographic hashing (scrypt) and never stored in plain text, and sensitive
                account records and integration credentials are encrypted at rest using strong
                authenticated encryption (AES-256-GCM). We never sell, rent, trade, or disclose
                your personal information to unauthorized third parties, except where strictly
                required by applicable law.
              </p>

              <p>
                <strong>4. Zero-Inspection Policy &amp; Media Confidentiality.</strong> ClipStudio
                has <strong>no manual access to, visibility into, or review of</strong> the
                videos, audio files, clips, or creative projects you upload or generate. All media
                operations (trimming, audio extraction, captions, rendering, and exports) execute
                strictly through automated, isolated processing pipelines solely to fulfill your
                requested action. We never claim ownership of your content, never inspect or
                monitor your private media, and automatically purge temporary processing files
                after expiration. Always save a local copy of your finished exports.
              </p>

              <p>
                <strong>5. Account Security &amp; Fair Usage.</strong> You are responsible for
                maintaining the confidentiality of your login credentials and all actions taken
                under your account. Heavy rendering, upload, and extraction tasks are managed
                through a shared server queue to ensure stability for all creators. Automated
                abuse, denial-of-service attempts, or circumvention of platform limits may result
                in immediate account suspension.
              </p>

              <p>
                <strong>6. Limitation of Liability &amp; Service Availability.</strong> ClipStudio
                is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranty of
                uninterrupted operation or third-party platform compatibility. To the maximum
                extent permitted by law, ClipStudio and its operators shall not be liable for any
                indirect, incidental, or consequential damages arising from your use of the
                service or any content you process.
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-black/[0.06] flex items-center justify-between gap-3 bg-[#FAFAFC]">
              <span className="text-[11.5px] text-[#6E6E73]">
                Continued use of ClipStudio confirms acceptance of these terms.
              </span>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="h-9 px-5 rounded-lg bg-[#1D1D1F] text-white text-[13px] font-semibold hover:bg-[#0071E3] transition-colors cursor-pointer shrink-0"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

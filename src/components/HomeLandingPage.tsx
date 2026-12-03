import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Layers,
  LifeBuoy,
  LogOut,
  Scissors,
  Shield,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import { HeroAnimatedLogo } from './HeroAnimatedLogo';
import type { AuthUser } from '../types/studio';
import verticalFramingImg from '../assets/images/landing_vertical_framing_1796235513233.jpg';
import creatorStudioImg from '../assets/images/landing_creator_studio_1796235512515.jpg';

interface HomeLandingPageProps {
  onCreateClip: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  authUser: AuthUser | null;
  onSignOut: () => void;
  onOpenSupport: () => void;
  onOpenAdmin?: () => void;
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
    q: 'Can I layer extra videos or photos over my main clip?',
    a: 'Yes. Open the Media tab inside ClipStudio to bring in additional clips or images and place them onto the overlay track below your main video, either full-frame or picture-in-picture.',
  },
  {
    q: 'What export formats and resolutions are available?',
    a: 'Export finished clips in MP4, MOV, or WebM at 1080p, 720p, or 480p in 30 or 60 fps—or download standalone .SRT subtitle files whenever you need them.',
  },
];

export const HomeLandingPage: React.FC<HomeLandingPageProps> = ({
  onCreateClip,
  onOpenAuth,
  authUser,
  onSignOut,
  onOpenSupport,
  onOpenAdmin,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const handleCopyId = () => {
    if (!authUser) return;
    try {
      void navigator.clipboard?.writeText(authUser.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* Minimal 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#F5F5F7]/85 backdrop-blur-xl border-b border-black/[0.06]">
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
            <a href="#framing" className="hover:text-[#1D1D1F] transition-colors">
              Framing
            </a>
            <a href="#captions" className="hover:text-[#1D1D1F] transition-colors">
              Captions
            </a>
            <a href="#export" className="hover:text-[#1D1D1F] transition-colors">
              Export
            </a>
            <a href="#faq" className="hover:text-[#1D1D1F] transition-colors">
              FAQ
            </a>
            <button
              type="button"
              data-testid="home-nav-support-btn"
              onClick={onOpenSupport}
              className="inline-flex items-center gap-1.5 text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>Support</span>
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSupport}
              aria-label="Open Support"
              className="md:hidden inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[12px] font-semibold text-[#1D1D1F] cursor-pointer"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>Support</span>
            </button>

            {authUser ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="home-account-id-badge"
                  onClick={handleCopyId}
                  title="Copy your Account ID"
                  className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 py-1 font-mono-tabular text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] cursor-pointer"
                >
                  <span>{authUser.id}</span>
                  {copiedId ? (
                    <Check className="w-3 h-3 text-[#248A3D]" />
                  ) : (
                    <Copy className="w-3 h-3 text-[#6E6E73]" />
                  )}
                </button>
                <span className="hidden lg:inline text-[13px] font-medium text-[#6E6E73] max-w-[120px] truncate">
                  {authUser.name}
                </span>
                {authUser.role === 'admin' && onOpenAdmin && (
                  <button
                    type="button"
                    data-testid="home-admin-btn"
                    onClick={onOpenAdmin}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0071E3]/30 bg-[#0071E3]/10 px-2.5 text-[12px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/15 cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Admin</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-[12.5px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="text-[13.5px] font-medium text-[#1D1D1F] hover:text-[#0071E3] transition-colors px-2 py-1 cursor-pointer"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={onCreateClip}
              className="h-9 px-4 rounded-lg bg-[#1D1D1F] hover:bg-[#323236] text-white text-[13px] font-semibold tracking-tight transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              Create clip
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO 1: Large Animated Video-Mask Logo (Left) + Stacked "All in one" Slogan (Right) + Single Create Clip CTA */}
        <section
          data-testid="home-hero-1"
          className="max-w-5xl mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-20 sm:pb-28 flex flex-col items-center justify-center min-h-[calc(100svh-4rem)]"
        >
          <div className="flex flex-col sm:flex-row items-center justify-center gap-7 sm:gap-12 lg:gap-16">
            {/* Large Animated Brand Logo with rhythmic soft-blurred video display facets */}
            <HeroAnimatedLogo />

            {/* Stacked Word-Below-Word Slogan */}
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

          {/* Single Primary CTA below logo + slogan */}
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
        </section>

        {/* HERO 2: Precision YouTube Timeline Capture & Vertical Blur-Fill Framing */}
        <section id="framing" className="bg-[#111214] text-white py-20 sm:py-28">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
                01 · CAPTURE & FRAMING
              </p>
              <h2 className="font-ui text-[32px] sm:text-[42px] font-bold leading-[1.06] tracking-[-0.03em]">
                Scrub the full timeline. Frame any shot for vertical feeds.
              </h2>
              <p className="text-[15.5px] leading-[1.62] text-white/65 max-w-[46ch]">
                Paste a YouTube link and slide your selection window anywhere across the full video
                timeline—up to 3 minutes—with built-in captions stripped out automatically. Turn
                widescreen footage into clean 9:16 clips with live blurred video backdrops instead
                of black bars.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="font-mono-tabular text-[13px] font-semibold text-[#60A5FA]">
                    00:00 → 03:00
                  </p>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-white">
                    Visual Range Scrubber
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-white/55">
                    Slide your clip duration and drag the highlight window right across the full
                    video before hitting record.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="font-mono-tabular text-[13px] font-semibold text-[#60A5FA]">
                    9:16 · 4:5 · 1:1
                  </p>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-white">
                    Live Background Blur
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-white/55">
                    Keep horizontal video uncropped inside a vertical canvas while filling top and
                    bottom edges with matching motion blur.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#1B1C20] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <img
                  src={verticalFramingImg}
                  alt="Minimal titanium smartphone mounted on precision aluminum creator rig"
                  className="w-full aspect-[16/10] object-cover block"
                />
              </div>
            </div>
          </div>
        </section>

        {/* HERO 3: Kinetic Subtitles, Speech Trackers & Multi-Track Editing (Asymmetric Bento) */}
        <section id="captions" className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <div className="max-w-2xl space-y-4 mb-12">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0071E3]">
              02 · KINETIC CAPTIONS & TIMELINE
            </p>
            <h2 className="font-ui text-[32px] sm:text-[42px] font-bold leading-[1.06] tracking-[-0.03em] text-[#1D1D1F]">
              Captions that move with every syllable.
            </h2>
            <p className="text-[15.5px] leading-[1.6] text-[#6E6E73]">
              Go far beyond static subtitles. Combine word-level timing with expressive motion
              trackers, frosted hollow glass lettering, custom backdrop shapes, and layered B-roll.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Marquee Wide Card (col-span-7) */}
            <div className="lg:col-span-7 rounded-3xl border border-black/[0.08] bg-white p-7 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="mt-5 font-ui text-[22px] font-bold tracking-tight text-[#1D1D1F]">
                  Speech-Synced Motion & Frosted Glass Type
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#6E6E73] max-w-[52ch]">
                  Track the active spoken word with hopping cube indicators, organic trailing waves,
                  rising vertical word conveyors, and transparent blurred hollow outlines—all
                  editable directly on the video frame.
                </p>
              </div>

              {/* Clean typographic capability strips */}
              <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-6 border-t border-black/[0.06]">
                <div className="rounded-xl bg-[#111214] px-3 py-3 text-center">
                  <span className="inline-block h-2 w-2 rounded-[2px] bg-[#0A84FF] mb-1" />
                  <p className="text-[11.5px] font-bold text-white">Cube Hop</p>
                </div>
                <div className="rounded-xl bg-[#111214] px-3 py-3 text-center">
                  <p
                    className="text-[13px] font-extrabold tracking-tight text-transparent"
                    style={{ WebkitTextStroke: '1px rgba(255,255,255,0.9)' }}
                  >
                    GLASS
                  </p>
                  <p className="text-[10.5px] font-medium text-white/65 mt-0.5">Hollow Blur</p>
                </div>
                <div className="rounded-xl bg-[#111214] px-3 py-3 text-center">
                  <p className="text-[11.5px] font-bold text-[#60A5FA]">↑ Rise Out</p>
                  <p className="text-[10.5px] font-medium text-white/65 mt-0.5">Word Conveyor</p>
                </div>
                <div className="rounded-xl bg-[#111214] px-3 py-3 text-center">
                  <p className="text-[11.5px] font-bold text-[#38BDF8]">〜 Wavy</p>
                  <p className="text-[10.5px] font-medium text-white/65 mt-0.5">Ribbon Trail</p>
                </div>
              </div>
            </div>

            {/* Right Stacked Cards (col-span-5) */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              <div className="rounded-3xl border border-black/[0.08] bg-white p-6 sm:p-7 flex-1">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1D1D1F] text-white">
                  <Layers className="w-4 h-4" />
                </div>
                <h3 className="mt-4 font-ui text-[18px] font-bold tracking-tight text-[#1D1D1F]">
                  Multi-Row B-Roll & Overlay Media
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#6E6E73]">
                  Drop extra videos or photos into your project Media library and place them on the
                  overlay row beneath your main cut as full-frame cutaways or picture-in-picture.
                </p>
              </div>

              <div className="rounded-3xl border border-black/[0.08] bg-white p-6 sm:p-7 flex-1">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                  <Scissors className="w-4 h-4" />
                </div>
                <h3 className="mt-4 font-ui text-[18px] font-bold tracking-tight text-[#1D1D1F]">
                  Cut, Grade & Re-Time Without Friction
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#6E6E73]">
                  Split clips at the playhead, dial in 50+ color grades per segment, pinch-zoom on
                  the canvas, and craft smooth animated titles in one workspace.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* HERO 4: Studio Export Showcase & Final Conversion */}
        <section id="export" className="bg-[#111214] text-white py-20 sm:py-28">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1">
              <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#1B1C20] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <img
                  src={creatorStudioImg}
                  alt="Minimalist obsidian video production desk with studio display and microphone"
                  className="w-full aspect-[16/10] object-cover block"
                />
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2 space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
                03 · FINISHED DELIVERY
              </p>
              <h2 className="font-ui text-[32px] sm:text-[42px] font-bold leading-[1.06] tracking-[-0.03em]">
                Sharp exports ready for every platform.
              </h2>
              <p className="text-[15.5px] leading-[1.62] text-white/65 max-w-[46ch]">
                Render crisp 1080p, 720p, or 480p clips in MP4, MOV, or WebM with burned-in kinetic
                captions, custom framing, and synchronized audio—or grab a clean .SRT file in one
                click.
              </p>

              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 max-w-md">
                <div>
                  <p className="font-mono-tabular text-[18px] font-bold text-white">1080p</p>
                  <p className="text-[12px] text-white/55 mt-0.5">Full HD output</p>
                </div>
                <div>
                  <p className="font-mono-tabular text-[18px] font-bold text-white">30 / 60</p>
                  <p className="text-[12px] text-white/55 mt-0.5">Smooth frame rate</p>
                </div>
                <div>
                  <p className="font-mono-tabular text-[18px] font-bold text-white">MP4 · MOV</p>
                  <p className="text-[12px] text-white/55 mt-0.5">Ready to publish</p>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onCreateClip}
                  className="h-12 px-7 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white text-[14.5px] font-semibold tracking-tight transition-all active:scale-[0.98] inline-flex items-center gap-2 cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Open ClipStudio</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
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
            <a href="#framing" className="hover:text-[#1D1D1F] transition-colors">
              Framing
            </a>
            <a href="#captions" className="hover:text-[#1D1D1F] transition-colors">
              Captions
            </a>
            <a href="#export" className="hover:text-[#1D1D1F] transition-colors">
              Export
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
      </footer>

      {/* Terms of Use Modal */}
      {showTermsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Terms of Use"
          data-testid="terms-modal"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            className="w-full max-w-xl bg-white rounded-2xl border border-black/[0.08] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="font-ui text-[17px] font-bold text-[#1D1D1F]">Terms of Use</h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="w-8 h-8 rounded-lg hover:bg-black/[0.05] flex items-center justify-center text-[#6E6E73] cursor-pointer"
                aria-label="Close terms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-4 text-[13.5px] leading-[1.65] text-[#4B4B52]">
              <p>
                <strong>1. Acceptable Content & Rights.</strong> You are solely responsible for all
                videos, images, audio, and external links you upload or edit through ClipStudio.
                Only process and export media you own or have permission to use.
              </p>
              <p>
                <strong>2. Temporary Project Media.</strong> Uploaded clips, overlay images, and
                rendered exports are handled temporarily for your active editing session and cleared
                automatically after expiration. Always download and keep a local copy of your
                finished videos.
              </p>
              <p>
                <strong>3. Account Responsibility.</strong> You are responsible for keeping your
                sign-in credentials private and for all activity performed under your account.
              </p>
              <p>
                <strong>4. Fair Usage.</strong> Please use ClipStudio responsibly and refrain from
                automated scraping, bulk abuse, or attempts to disrupt rendering capacity for other
                creators.
              </p>
              <p>
                <strong>5. Service Availability.</strong> ClipStudio is provided &ldquo;as is&rdquo;
                without warranty of uninterrupted availability.
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-black/[0.06] flex justify-end bg-[#FAFAFC]">
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="h-9 px-5 rounded-lg bg-[#1D1D1F] text-white text-[13px] font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

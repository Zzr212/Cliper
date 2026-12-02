import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Film,
  Layers,
  LogOut,
  Scissors,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import type { AuthUser } from '../types/studio';
import heroDeskImg from '../assets/images/hero_clipstudio_desk_1796197855268.jpg';
import featureStudioImg from '../assets/images/feature_timeline_studio_1796197853176.jpg';

interface HomeLandingPageProps {
  onCreateClip: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  authUser: AuthUser | null;
  onSignOut: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'What video formats can I upload to ClipStudio?',
    a: 'You can upload MP4, MOV, WebM, and MKV files from your computer or phone, or paste a YouTube link to capture the exact moment you need in crisp HD.',
  },
  {
    q: 'How do automatic captions and on-frame title controls work?',
    a: 'Generate synced captions in Bosnian, Croatian, Serbian, English, German, and more, then tap directly on the video frame to drag, resize, and restyle them live.',
  },
  {
    q: 'Can I layer extra videos or images onto my main clip?',
    a: 'Yes. Open the Media tab inside the editor to upload additional videos or images and drop them onto the dedicated overlay row right below your main clip.',
  },
  {
    q: 'Why does upload or export sometimes show a Queue position?',
    a: 'To keep video encoding fast and reliable for everyone, ClipStudio processes server jobs one by one in strict order. If someone is ahead of you, you will see your live queue position automatically.',
  },
  {
    q: 'Is my account information kept secure?',
    a: 'Yes. Account credentials are protected with strong password hashing and stored encrypted at rest directly on our server.',
  },
];

export const HomeLandingPage: React.FC<HomeLandingPageProps> = ({
  onCreateClip,
  onOpenAuth,
  authUser,
  onSignOut,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showTermsModal, setShowTermsModal] = useState(false);

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#F5F5F7]/85 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 text-left"
          >
            <ClipStudioLogo size={26} />
            <span className="font-ui text-[16px] font-bold tracking-tight text-[#1D1D1F]">
              ClipStudio
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#6E6E73]">
            <a href="#workflow" className="hover:text-[#1D1D1F] transition-colors">
              Workflow
            </a>
            <a href="#tools" className="hover:text-[#1D1D1F] transition-colors">
              Tools
            </a>
            <a href="#faq" className="hover:text-[#1D1D1F] transition-colors">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              className="hover:text-[#1D1D1F] transition-colors"
            >
              Terms of Use
            </button>
          </nav>

          <div className="flex items-center gap-3">
            {authUser ? (
              <div className="flex items-center gap-2.5">
                <span className="hidden sm:inline text-[13px] font-medium text-[#6E6E73] max-w-[140px] truncate">
                  {authUser.name}
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-[12.5px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] inline-flex items-center gap-1 transition-colors"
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
                className="text-[13.5px] font-medium text-[#1D1D1F] hover:text-[#0071E3] transition-colors px-2 py-1"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={onCreateClip}
              className="h-9 px-4 rounded-lg bg-[#1D1D1F] hover:bg-[#323236] text-white text-[13px] font-semibold tracking-tight transition-colors inline-flex items-center gap-1.5"
            >
              Create clip
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO 1: Primary Editorial Above-the-Fold */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-16 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0071E3]">
                SHORT-FORM VIDEO STUDIO
              </p>
              <h1 className="font-ui text-[40px] sm:text-[52px] font-bold leading-[1.04] tracking-[-0.035em] text-[#1D1D1F]">
                Short clips, cut with precision.
              </h1>
              <p className="text-[16px] sm:text-[17px] leading-[1.58] text-[#6E6E73] max-w-[42ch]">
                Turn raw footage or YouTube moments into sharp vertical stories. Layer B-roll,
                sync dynamic captions, sculpt typography directly on frame, and export crisp 1080p
                videos in minutes.
              </p>
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={onCreateClip}
                  data-testid="home-create-clip-btn"
                  className="h-12 px-7 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-[15px] font-semibold tracking-tight transition-colors inline-flex items-center gap-2 shadow-[0_6px_20px_rgba(0,113,227,0.22)]"
                >
                  Create clip
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#workflow"
                  className="h-12 px-5 rounded-xl border border-black/[0.10] hover:border-black/[0.22] text-[14.5px] font-medium text-[#1D1D1F] transition-colors inline-flex items-center"
                >
                  Explore workflow
                </a>
              </div>
              <div className="pt-4 border-t border-black/[0.07] grid grid-cols-3 gap-4 max-w-[390px]">
                <div>
                  <p className="font-mono text-[16px] font-semibold text-[#1D1D1F]">1080p</p>
                  <p className="text-[11.5px] text-[#6E6E73] mt-0.5">Clean HD export</p>
                </div>
                <div>
                  <p className="font-mono text-[16px] font-semibold text-[#1D1D1F]">9:16</p>
                  <p className="text-[11.5px] text-[#6E6E73] mt-0.5">Reels, Shorts, TikTok</p>
                </div>
                <div>
                  <p className="font-mono text-[16px] font-semibold text-[#1D1D1F]">Multi-row</p>
                  <p className="text-[11.5px] text-[#6E6E73] mt-0.5">Timeline layering</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative rounded-2xl overflow-hidden bg-[#E8E8ED] border border-black/[0.06] shadow-[0_24px_60px_rgba(0,0,0,0.08)]">
                <img
                  src={heroDeskImg}
                  alt="ClipStudio sunlit minimalist editing desk with studio display and vertical creator rig"
                  className="w-full aspect-[16/10] object-cover block"
                />
              </div>
            </div>
          </div>
        </section>

        {/* HERO 2: Dark Studio Band — Capture & Multi-Layer Timeline */}
        <section id="workflow" className="bg-[#111214] text-white py-20 sm:py-28">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1">
              <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#1B1C20]">
                <img
                  src={featureStudioImg}
                  alt="Vertical smartphone on aluminum creator stand with studio headphones"
                  className="w-full aspect-[4/3] object-cover block"
                />
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2 space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
                CAPTURE & LAYERED TIMELINE
              </p>
              <h2 className="font-ui text-[32px] sm:text-[42px] font-bold leading-[1.08] tracking-[-0.03em]">
                Capture in crisp HD. Stack B-roll below your cut.
              </h2>
              <p className="text-[15.5px] leading-[1.6] text-white/65 max-w-[46ch]">
                Grab sharp HD clips straight from YouTube or upload from your device. Bring
                additional videos and photos into your Media library and place them directly on the
                overlay track beneath your primary clip.
              </p>

              <div className="space-y-4 pt-2 border-t border-white/10">
                <div className="flex items-start gap-3.5">
                  <Film className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">Auto-HD YouTube Capture</h3>
                    <p className="text-[13.5px] text-white/60 mt-0.5">
                      Automatically locks the player to crisp HD resolution so recorded clips arrive
                      clean and sharp in the editor.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5">
                  <Layers className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">Dedicated Media Row</h3>
                    <p className="text-[13.5px] text-white/60 mt-0.5">
                      Add extra clips or still images anytime, trim them below the main track, and
                      position them full-frame or picture-in-picture.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5">
                  <Scissors className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">Non-Destructive Cutting</h3>
                    <p className="text-[13.5px] text-white/60 mt-0.5">
                      Split clips, adjust speed per segment, apply cinema filters, and fine-tune
                      audio balance without leaving your browser.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HERO 3: Captions, Typography & Interactive Frame Controls */}
        <section id="tools" className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <div className="max-w-2xl space-y-4 mb-14">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0071E3]">
              DIRECT ON-FRAME DESIGN
            </p>
            <h2 className="font-ui text-[32px] sm:text-[42px] font-bold leading-[1.08] tracking-[-0.03em] text-[#1D1D1F]">
              Every caption, title, and brand mark under your fingertips.
            </h2>
            <p className="text-[15.5px] leading-[1.6] text-[#6E6E73]">
              No buried settings. All subtitle styling, frame designs, and animations live inside
              one organized Captions hub—and you can drag or resize elements directly on the video
              frame.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-6 border-t border-black/[0.08]">
            <div className="space-y-3">
              <Sparkles className="w-5 h-5 text-[#0071E3]" />
              <h3 className="font-ui text-[18px] font-semibold tracking-tight text-[#1D1D1F]">
                Unified Captions Hub
              </h3>
              <p className="text-[14px] leading-[1.6] text-[#6E6E73]">
                Switch seamlessly between Transcript, Styles & Frames, Animations, and Appearance.
                Tap captions right on the video to move or scale them naturally.
              </p>
            </div>

            <div className="space-y-3">
              <Type className="w-5 h-5 text-[#0071E3]" />
              <h3 className="font-ui text-[18px] font-semibold tracking-tight text-[#1D1D1F]">
                Smooth Text Motion
              </h3>
              <p className="text-[14px] leading-[1.6] text-[#6E6E73]">
                Craft bold titles with refined typography presets, adjustable animation duration,
                and optional continuous motion that feels intentional—never rushed.
              </p>
            </div>

            <div className="space-y-3">
              <Film className="w-5 h-5 text-[#0071E3]" />
              <h3 className="font-ui text-[18px] font-semibold tracking-tight text-[#1D1D1F]">
                Smart Frame Watermark
              </h3>
              <p className="text-[14px] leading-[1.6] text-[#6E6E73]">
                Your animated ClipStudio mark appears cleanly inside the frame. Click it anytime to
                drag it into any corner, resize it, or remove it in one tap.
              </p>
            </div>
          </div>

          <div className="mt-14 pt-10 border-t border-black/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <h3 className="font-ui text-[22px] font-bold tracking-tight text-[#1D1D1F]">
                Ready to cut your next clip?
              </h3>
              <p className="text-[14px] text-[#6E6E73] mt-1">
                Start immediately from a local file or YouTube link.
              </p>
            </div>
            <button
              type="button"
              onClick={onCreateClip}
              className="h-11 px-6 rounded-xl bg-[#1D1D1F] hover:bg-[#323236] text-white text-[14px] font-semibold transition-colors inline-flex items-center gap-2 shrink-0"
            >
              Create clip
              <ArrowRight className="w-4 h-4" />
            </button>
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
                      className="w-full py-5 flex items-center justify-between gap-4 text-left"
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
                © {new Date().getFullYear()} ClipStudio. Precision short-form editing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-[13px] font-medium text-[#6E6E73]">
            <button
              type="button"
              onClick={onCreateClip}
              className="hover:text-[#1D1D1F] transition-colors"
            >
              Create clip
            </button>
            <a href="#workflow" className="hover:text-[#1D1D1F] transition-colors">
              Workflow
            </a>
            <a href="#tools" className="hover:text-[#1D1D1F] transition-colors">
              Tools
            </a>
            <a href="#faq" className="hover:text-[#1D1D1F] transition-colors">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              data-testid="footer-terms-btn"
              className="text-[#1D1D1F] hover:text-[#0071E3] transition-colors underline underline-offset-4"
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
                className="w-8 h-8 rounded-lg hover:bg-black/[0.05] flex items-center justify-center text-[#6E6E73]"
                aria-label="Close terms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-4 text-[13.5px] leading-[1.65] text-[#4B4B52]">
              <p>
                <strong>1. Acceptable Content & Rights.</strong> You are solely responsible for all
                videos, images, audio, and external links you upload or process through ClipStudio.
                Only edit and export media you own or have permission to use.
              </p>
              <p>
                <strong>2. Temporary Media Processing.</strong> Uploaded videos, images, and
                rendered exports are stored temporarily on the server strictly to process your edit
                and are automatically purged after processing expires.
              </p>
              <p>
                <strong>3. Account Security.</strong> You are responsible for keeping your account
                credentials confidential. ClipStudio encrypts stored account records and hashes
                passwords on the server.
              </p>
              <p>
                <strong>4. Fair Queue Usage.</strong> Server processing runs sequentially in a fair
                queue to maintain stability across all users. Automated abuse or attempts to bypass
                queue limits may result in restricted access.
              </p>
              <p>
                <strong>5. Service Availability.</strong> ClipStudio is provided &ldquo;as is&rdquo;
                without warranty of uninterrupted availability. Always keep a backup copy of your
                original footage and exported videos.
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-black/[0.06] flex justify-end bg-[#FAFAFC]">
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="h-9 px-5 rounded-lg bg-[#1D1D1F] text-white text-[13px] font-semibold"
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

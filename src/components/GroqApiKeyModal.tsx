import React, { useEffect, useState } from 'react';
import { Cpu, Eye, EyeOff, KeyRound, Loader2, Sparkles, X } from 'lucide-react';

interface GroqApiKeyModalProps {
  open: boolean;
  initialKey: string;
  errorMessage: string | null;
  submitting: boolean;
  onClose: () => void;
  onSaveAndContinue: (apiKey: string) => void;
  onSwitchToLocal: () => void;
  onClearSavedKey?: () => void;
}

export const GroqApiKeyModal: React.FC<GroqApiKeyModalProps> = ({
  open,
  initialKey,
  errorMessage,
  submitting,
  onClose,
  onSaveAndContinue,
  onSwitchToLocal,
  onClearSavedKey,
}) => {
  const [draftKey, setDraftKey] = useState(initialKey);
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraftKey(initialKey);
      setValidationError(null);
      setShowKey(false);
    }
  }, [open, initialKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const displayedError = validationError || errorMessage;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftKey.trim();
    if (!cleaned) {
      setValidationError('Enter your Groq API key to use AI captions.');
      return;
    }
    if (cleaned.length < 12) {
      setValidationError('That API key looks too short. Paste a valid Groq key (gsk_...).');
      return;
    }
    setValidationError(null);
    onSaveAndContinue(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="groq-modal-title"
      data-testid="groq-api-modal"
    >
      <div className="relative w-full max-w-md rounded-3xl border border-black/[0.08] bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="groq-modal-title"
                className="font-ui text-base font-bold tracking-tight text-[#1D1D1F]"
              >
                Groq API Key for AI Captions
              </h2>
              <p className="text-[11px] font-medium text-[#6E6E73]">
                AI captions run exclusively via Groq Whisper Large v3 Turbo
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close Groq API key dialog"
            data-testid="groq-modal-close-btn"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] transition-colors hover:bg-[#E8E8ED] hover:text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="groq-api-key-input"
                className="text-xs font-semibold text-[#1D1D1F]"
              >
                Groq API Key
              </label>
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-[#0071E3] hover:underline"
              >
                Get free key at console.groq.com
              </a>
            </div>

            <div className="relative mt-1.5">
              <input
                id="groq-api-key-input"
                data-testid="groq-api-key-input"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={draftKey}
                onChange={(e) => {
                  setDraftKey(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="gsk_..."
                className="h-11 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] pl-3.5 pr-10 font-mono-tabular text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] cursor-pointer"
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#6E6E73]">
              Stored only in this browser and sent securely over your app server when generating AI captions.
            </p>
          </div>

          {displayedError && (
            <p
              role="alert"
              data-testid="groq-modal-error"
              className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-xs font-medium text-[#B91C1C]"
            >
              {displayedError}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              data-testid="groq-modal-submit-btn"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white transition-all hover:bg-[#0077ED] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {submitting ? 'Generating AI captions...' : 'Save & Generate AI Captions'}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                data-testid="groq-modal-use-local-btn"
                onClick={onSwitchToLocal}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] disabled:opacity-50 cursor-pointer"
              >
                <Cpu className="h-3.5 w-3.5 text-emerald-600" />
                <span>Use Local (No API)</span>
              </button>

              {initialKey.trim() && onClearSavedKey && (
                <button
                  type="button"
                  disabled={submitting}
                  data-testid="groq-modal-clear-key-btn"
                  onClick={onClearSavedKey}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-red-500/12 disabled:opacity-50 cursor-pointer"
                >
                  Clear key
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

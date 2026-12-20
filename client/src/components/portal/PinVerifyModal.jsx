import { useCallback, useEffect, useState } from 'react';
import { Delete, KeyRound, ShieldCheck, X } from 'lucide-react';
import { IS_MOCK_MODE } from '../../services/portalApi';
import { useLanguage } from '../../context/LanguageContext';

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function PinVerifyDialogBody({ title, subtitle, demoPinHint, onClose, onConfirm }) {
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const triggerShake = useCallback((message) => {
    setError(message);
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
  }, []);

  const handleSubmit = useCallback(
    async (code) => {
      if (code.length !== 4 || submitting) return;
      setSubmitting(true);
      setError('');
      try {
        await onConfirm(code);
        onClose();
      } catch (err) {
        triggerShake(err?.message || t.pinWrongDefault);
        setPin('');
      } finally {
        setSubmitting(false);
      }
    },
    [onClose, onConfirm, submitting, t.pinWrongDefault, triggerShake]
  );

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
        setError('');
      } else if (/^\d$/.test(e.key)) {
        setPin((prev) => (prev.length < 4 ? prev + e.key : prev));
        setError('');
      } else if (e.key === 'Enter' && pin.length === 4 && !submitting) {
        handleSubmit(pin);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit, onClose, pin, submitting]);

  const handleDigit = (digit) => {
    if (pin.length >= 4 || submitting) return;
    setError('');
    setPin((prev) => prev + digit);
  };

  const handleBackspace = () => {
    if (submitting) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (submitting) return;
    setError('');
    setPin('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md"
    >
      <div className="glass-panel-warm w-full max-w-sm rounded-3xl p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/35 bg-amber-300/15 text-amber-200">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h3 id="pin-modal-title" className="text-lg font-extrabold text-white">
                {title || t.pinDefaultTitle}
              </h3>
              {subtitle && <p className="text-xs text-slate-300">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.pinCloseAria}
            className="glass-btn flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 transition hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mock-only Demo PIN Hint */}
        {IS_MOCK_MODE && demoPinHint && (
          <div className="mt-3 flex items-center justify-center">
            <span className="rounded-full border border-amber-300/35 bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">
              {t.pinDemoLabel}: {demoPinHint}
            </span>
          </div>
        )}

        {/* 4-Digit Display Boxes */}
        <div
          className={`mt-4 grid grid-cols-4 gap-3 ${shaking ? 'animate-shake' : ''}`}
          onAnimationEnd={() => setShaking(false)}
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = Boolean(pin[idx]);
            return (
              <div
                key={idx}
                className={`flex h-16 items-center justify-center rounded-2xl border-2 font-mono text-2xl font-extrabold tabular-nums transition ${
                  error
                    ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                    : filled
                    ? 'border-amber-300 bg-amber-300/15 text-white shadow-[0_0_20px_rgba(251,191,36,0.22)]'
                    : 'border-white/15 bg-white/5 text-slate-500'
                }`}
              >
                {pin[idx] || '•'}
              </div>
            );
          })}
        </div>

        {/* Inline Error */}
        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-400/45 bg-rose-500/20 px-3 py-2 text-center text-xs font-semibold text-rose-100"
          >
            {error}
          </p>
        )}

        {/* Numeric Keypad (>=56px keys) */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {KEYPAD_DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="glass-btn min-h-[58px] rounded-2xl font-mono text-xl font-bold text-white transition active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="glass-btn min-h-[58px] rounded-2xl text-sm font-bold text-slate-300 transition active:scale-95 hover:text-white"
          >
            {t.pinClear}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="glass-btn min-h-[58px] rounded-2xl font-mono text-xl font-bold text-white transition active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label={t.pinBackspaceAria}
            className="glass-btn flex min-h-[58px] items-center justify-center rounded-2xl text-slate-200 transition active:scale-95 hover:text-white"
          >
            <Delete className="h-6 w-6" />
          </button>
        </div>

        {/* Confirm CTA */}
        <button
          type="button"
          onClick={() => handleSubmit(pin)}
          disabled={pin.length !== 4 || submitting}
          className="mt-4 flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-400 text-base font-extrabold text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.35)] transition active:scale-[0.99] hover:from-amber-200 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ShieldCheck className="h-5 w-5" />
          <span>{submitting ? t.pinVerifying : t.pinConfirmCta}</span>
        </button>
      </div>
    </div>
  );
}

export default function PinVerifyModal(props) {
  if (!props.isOpen) return null;
  return <PinVerifyDialogBody {...props} />;
}

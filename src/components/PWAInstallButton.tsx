import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install EMOXX App"
          title="Install EMOXX App"
          className="h-9 px-2.5 rounded-full bg-gradient-to-r from-violet-600/80 to-sky-500/75 border border-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition-transform"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="btn-primary-glass w-full py-3 px-4 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[46px]"
        >
          <Smartphone className="w-4 h-4" />
          <span>{isInstallable ? 'Install EMOXX App' : 'Add to Home Screen'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-glass-in"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Install EMOXX App"
        >
          <div
            className="liquid-glass-strong rounded-3xl p-5 max-w-xs w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="EMOXX"
                  className="w-9 h-9 rounded-xl border border-white/20"
                />
                <h3 className="font-display text-base font-bold text-white">Install EMOXX</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              {isIOS ? (
                <>
                  1. Tap the <strong>Share</strong> icon in Safari.
                  <br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  <br />
                  3. Open <strong>EMOXX</strong> from your home screen in fullscreen app mode.
                </>
              ) : (
                <>
                  1. Open this link in <strong>Chrome</strong> on your Android phone.
                  <br />
                  2. Tap the menu (<strong>⋮</strong>) and choose <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                  <br />
                  3. Launch <strong>EMOXX</strong> like a native app with no browser bar.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-primary-glass w-full py-2.5 rounded-xl text-xs font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

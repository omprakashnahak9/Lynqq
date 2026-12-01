import React, {useEffect, useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'subtle' | 'solid' | 'landing';
  /** Called once the app has been installed (prompt accepted or appinstalled fired). */
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'subtle',
  onInstalled,
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // The browser can install the PWA outside our prompt (e.g. the address-bar
  // install icon), so react to the global event as well.
  useEffect(() => {
    if (!onInstalled) return;
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, [onInstalled]);

  const handleInstall = async () => {
    const accepted = await install();
    if (accepted) onInstalled?.();
  };

  if (isInstalled) {
    return null;
  }

  const baseClass =
    variant === 'solid'
      ? 'inline-flex items-center gap-2 rounded-full bg-[#0070FF] px-4 py-2 min-h-[40px] text-xs font-semibold text-white hover:bg-[#005CE0] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]'
      : variant === 'landing'
        ? 'inline-flex h-10 sm:h-11 items-center gap-2 rounded-full bg-white px-4 text-[13px] sm:gap-2.5 sm:px-5 sm:text-sm font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.04] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A131A] active:translate-y-0'
        : 'inline-flex items-center gap-1.5 rounded-full border border-[#0A131A]/40 dark:border-white/25 bg-white/95 dark:bg-white/10 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#0A131A] dark:text-white hover:bg-white dark:hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]';

  const iconClass = variant === 'landing' ? 'h-4 w-4' : 'w-3.5 h-3.5';

  if (isInstallable) {
    return (
      <button type="button" onClick={handleInstall} className={baseClass}>
        <Download className={iconClass} aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowGuide(true)} className={baseClass}>
          <Share className={iconClass} aria-hidden="true" />
          <span>Install App</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/45 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl border border-slate-100">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-lg font-bold text-[#0A131A]">
                  Install LINK on iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] min-w-[40px] -mr-2 -mt-2 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-[#0A131A] transition-colors"
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 leading-relaxed">
                <li>
                  1. Tap the <strong className="text-[#0A131A]">Share</strong> button in your Safari toolbar.
                </li>
                <li>
                  2. Scroll down and select <strong className="text-[#0A131A]">Add to Home Screen</strong>.
                </li>
                <li>
                  3. Tap <strong className="text-[#0A131A]">Add</strong> to launch LINK as a standalone app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-full bg-[#0A131A] py-2.5 text-sm font-medium text-white hover:bg-[#13202B] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

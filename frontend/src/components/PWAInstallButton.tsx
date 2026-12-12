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

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) onInstalled?.();
      return;
    }
    setShowGuide(true);
  };

  if (isInstalled) {
    return null;
  }

  // On the landing page, render a matching pill button with install icon + label
  // directly to the left of the Log in pill, always visible until installed.
  if (variant === 'landing') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          title="Install LYNQQ app"
          className="group inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 text-[12px] font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.05] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:bg-[#0D1526]/90 dark:text-white dark:shadow-[0_4px_18px_rgba(0,0,0,0.45)] dark:ring-white/12 dark:hover:bg-[#142038] sm:h-11 sm:gap-2.5 sm:px-5 sm:text-sm"
        >
          <Download className="h-3.5 w-3.5 stroke-[2] text-current sm:h-4 sm:w-4" aria-hidden="true" />
          <span className="hidden min-[420px]:inline">Install App</span>
        </button>

        {showGuide && (
          <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
        )}
      </>
    );
  }

  const baseClass =
    variant === 'solid'
      ? 'inline-flex items-center gap-2 rounded-full bg-[#0070FF] px-4 py-2 min-h-[40px] text-xs font-semibold text-white hover:bg-[#005CE0] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]'
      : 'inline-flex items-center gap-1.5 rounded-full border border-[#0A131A]/40 dark:border-white/25 bg-white/95 dark:bg-white/10 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#0A131A] dark:text-white hover:bg-white dark:hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]';

  if (isInstallable) {
    return (
      <button type="button" onClick={handleInstallClick} className={baseClass} aria-label="Install LYNQQ app">
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowGuide(true)} className={baseClass} aria-label="Install LYNQQ app">
          <Share className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Install App</span>
        </button>

        {showGuide && (
          <InstallGuideModal isIOS={true} onClose={() => setShowGuide(false)} />
        )}
      </>
    );
  }

  return null;
};

interface InstallGuideModalProps {
  isIOS: boolean;
  onClose: () => void;
}

const InstallGuideModal: React.FC<InstallGuideModalProps> = ({isIOS, onClose}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#030408]/55 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-slate-100 bg-white p-6 text-left shadow-xl dark:border-white/10 dark:bg-[#0C1322]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h3
            id="pwa-install-title"
            className="font-display text-lg font-bold text-[#0A131A] dark:text-white"
          >
            {isIOS ? 'Install LYNQQ on iOS' : 'Install LYNQQ App'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 -mt-2 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0A131A] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="Close install instructions"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Tap the <strong className="text-[#0A131A] dark:text-white">Share</strong> button in your Safari toolbar.
            </li>
            <li>
              2. Scroll down and select <strong className="text-[#0A131A] dark:text-white">Add to Home Screen</strong>.
            </li>
            <li>
              3. Tap <strong className="text-[#0A131A] dark:text-white">Add</strong> — opening LYNQQ from your home screen will launch straight into the welcome screen.
            </li>
          </ol>
        ) : (
          <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Open this app directly in Chrome, Edge, or your mobile browser.
            </li>
            <li>
              2. Click the <strong className="text-[#0A131A] dark:text-white">Install</strong> icon in the address bar (or open the browser menu and select <strong className="text-[#0A131A] dark:text-white">Install app</strong>).
            </li>
            <li>
              3. Launch <strong className="text-[#0A131A] dark:text-white">LYNQQ</strong> from your home screen or desktop — it opens directly to the welcome screen.
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-6 min-h-[44px] w-full rounded-full bg-[#0A131A] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#13202B] dark:bg-[#0070FF] dark:hover:bg-[#1980FF]"
        >
          Got it
        </button>
      </div>
    </div>
  );
};

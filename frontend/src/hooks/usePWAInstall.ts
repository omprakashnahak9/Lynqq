import {useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

// Capture beforeinstallprompt and appinstalled at module load so early browser
// events are never missed before components mount, and survive screen transitions.
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const promptListeners = new Set<() => void>();

function notifyListeners() {
  promptListeners.forEach((listener) => listener());
}

export function isRunningAsInstalledPWA(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return (
    params.get('source') === 'pwa' ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

if (typeof window !== 'undefined') {
  if (isRunningAsInstalledPWA()) {
    installedThisSession = true;
  }

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    // Deliberately NOT preventDefault(): deferring the prompt makes Chrome
    // log "Banner not shown: beforeinstallpromptevent.preventDefault()
    // called" on every load. Capturing the event still lets our custom
    // Install button call prompt() from a user gesture.
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    installedThisSession = true;
    cachedDeferredPrompt = null;
    notifyListeners();
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(
    () => installedThisSession || isRunningAsInstalledPWA()
  );
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const standalone = isRunningAsInstalledPWA();
      if (standalone) installedThisSession = true;
      setIsInstalled(standalone || installedThisSession);
      setDeferredPrompt(cachedDeferredPrompt);
    };

    syncState();

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    promptListeners.add(syncState);

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    standaloneQuery.addEventListener('change', syncState);

    return () => {
      promptListeners.delete(syncState);
      standaloneQuery.removeEventListener('change', syncState);
    };
  }, []);

  const install = async () => {
    const promptEvent = deferredPrompt ?? cachedDeferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
    } catch {
      // The browser may have already consumed this prompt via its native UI.
      return false;
    }
    const {outcome} = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installedThisSession = true;
      cachedDeferredPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      notifyListeners();
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

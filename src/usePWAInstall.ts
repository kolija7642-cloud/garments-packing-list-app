import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const POPUP_SEEN_KEY = 'gsw_install_popup_seen_v1';

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function checkIsInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function checkIsIOS(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' ? window.__deferredInstallPrompt ?? null : null
    );
  const [isInstalled, setIsInstalled] = useState<boolean>(checkIsStandalone);
  const [showFirstTimePopup, setShowFirstTimePopup] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (checkIsStandalone()) return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') === '1') return true;
    try {
      return localStorage.getItem(POPUP_SEEN_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [showInstallFallbackModal, setShowInstallFallbackModal] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);

  const isInIframe = checkIsInIframe();
  const isIOS = checkIsIOS();

  useEffect(() => {
    const syncPrompt = () => {
      if (window.__deferredInstallPrompt) {
        setDeferredPrompt(window.__deferredInstallPrompt);
        setShowInstallFallbackModal(false);
      }
    };

    syncPrompt();

    // Check Chrome installed related apps if supported
    const nav = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string }>>;
    };
    if (typeof nav.getInstalledRelatedApps === 'function') {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setIsInstalled(true);
            setShowFirstTimePopup(false);
          }
        })
        .catch(() => {});
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__deferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      setIsInstalled(false);
      setShowInstallFallbackModal(false);
    };

    const handleAppInstalled = () => {
      window.__deferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowFirstTimePopup(false);
      setShowInstallFallbackModal(false);
      try {
        localStorage.setItem(POPUP_SEEN_KEY, '1');
      } catch {
        // Ignore storage error
      }
    };

    const media = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        setIsInstalled(true);
        setShowFirstTimePopup(false);
        setShowInstallFallbackModal(false);
      }
    };

    window.addEventListener('pwa-prompt-ready', syncPrompt);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    media.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('pwa-prompt-ready', syncPrompt);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      media.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const dismissPopup = useCallback(() => {
    setShowFirstTimePopup(false);
    try {
      localStorage.setItem(POPUP_SEEN_KEY, '1');
    } catch {
      // Ignore storage error
    }
  }, []);

  const closeFallbackModal = useCallback(() => {
    setShowInstallFallbackModal(false);
  }, []);

  const waitForDeferredPrompt = (): Promise<BeforeInstallPromptEvent | null> =>
    new Promise((resolve) => {
      const existing = deferredPrompt ?? window.__deferredInstallPrompt ?? null;
      if (existing) {
        resolve(existing);
        return;
      }
      let settled = false;
      const done = (ev: BeforeInstallPromptEvent | null) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('pwa-prompt-ready', onReady);
        window.removeEventListener('beforeinstallprompt', onPrompt);
        window.clearTimeout(timer);
        resolve(ev);
      };
      const onReady = () => done(window.__deferredInstallPrompt ?? null);
      const onPrompt = (e: Event) => {
        e.preventDefault();
        const pe = e as BeforeInstallPromptEvent;
        window.__deferredInstallPrompt = pe;
        setDeferredPrompt(pe);
        done(pe);
      };
      window.addEventListener('pwa-prompt-ready', onReady);
      window.addEventListener('beforeinstallprompt', onPrompt);
      const timer = window.setTimeout(() => done(window.__deferredInstallPrompt ?? null), 650);
    });

  const triggerInstall = useCallback(async () => {
    if (isInstalled) {
      setShowFirstTimePopup(false);
      setShowInstallFallbackModal(false);
      return true;
    }

    setIsPrompting(true);
    try {
      const activePrompt = await waitForDeferredPrompt();
      if (activePrompt) {
        await activePrompt.prompt();
        const { outcome } = await activePrompt.userChoice;
        if (outcome === 'accepted') {
          window.__deferredInstallPrompt = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
          setShowFirstTimePopup(false);
          setShowInstallFallbackModal(false);
          try {
            localStorage.setItem(POPUP_SEEN_KEY, '1');
          } catch {
            // Ignore storage error
          }
          return true;
        }
        return false;
      }

      // Prompt not available directly (iframe, iOS Safari, or in-app WebView) -> show actionable 1-tap launcher modal
      setShowFirstTimePopup(false);
      setShowInstallFallbackModal(true);
      return false;
    } finally {
      setIsPrompting(false);
    }
  }, [deferredPrompt, isInstalled]);

  const standaloneInstallUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?install=1`
      : '/?install=1';

  return {
    isInstalled,
    isInstallable: Boolean(
      deferredPrompt ??
        (typeof window !== 'undefined' ? window.__deferredInstallPrompt : null)
    ),
    isInIframe,
    isIOS,
    isPrompting,
    standaloneInstallUrl,
    showFirstTimePopup,
    showInstallFallbackModal,
    dismissPopup,
    closeFallbackModal,
    triggerInstall,
  };
}

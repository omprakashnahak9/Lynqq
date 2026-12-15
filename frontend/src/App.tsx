/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { WelcomeOnboarding } from './components/WelcomeOnboarding';
import { AuthScreen } from './components/AuthScreen';
import {
  PostSignupOnboarding,
  type OnboardingProfile,
} from './components/PostSignupOnboarding';
import { LynqqWorkspace } from './components/LynqqWorkspace';
import { MentorWorkspace } from './components/MentorWorkspace';
import { AdminDashboard } from './components/AdminDashboard';
import { RecorderPage } from './components/RecorderPage';
import { OfflineIndicator } from './components/OfflineIndicator';
import { NotificationPermissionBanner } from './components/NotificationPermissionBanner';
import { PublicInfoPage } from './components/PublicInfoPage';
import {
  PUBLIC_INFO_PATHS,
  PUBLIC_INFO_TITLES,
  resolvePublicInfoPageFromPath,
  type PublicInfoPageId,
} from './data/siteInfo';
import { isRunningAsInstalledPWA } from './hooks/usePWAInstall';
import { AuthProvider, useAuth } from './auth/AuthContext';

export type ThemeMode = 'dark' | 'light';
type AppScreen = 'landing' | 'welcome' | 'auth' | 'onboarding' | 'workspace' | 'admin' | 'info';
interface InfoReturnTarget {
  screen: Exclude<AppScreen, 'info'>;
  path: string;
  scrollToFooter: boolean;
}
const DEFAULT_DOCUMENT_TITLE = 'LYNQQ — Expert Mentorship Network';

function syncSystemBarMeta(theme: ThemeMode) {
  const root = document.documentElement;
  const barColor = getComputedStyle(root).getPropertyValue('--lynqq-system-bar-color').trim();
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeMeta && barColor) {
    themeMeta.setAttribute('content', barColor);
  }
  const schemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (schemeMeta) {
    schemeMeta.setAttribute('content', theme);
  }
}

function resolveInitialScreen(): AppScreen {
  if (typeof window !== 'undefined') {
    if (resolvePublicInfoPageFromPath(window.location.pathname)) return 'info';
    if (window.location.pathname.replace(/\/+$/, '') === '/admin') return 'admin';
    const params = new URLSearchParams(window.location.search);
    // Auth links open the auth screen; the provider strips their tokens after
    // mount so they never linger in browser history.
    if (params.has('resetToken') || params.has('verifyEmail')) return 'auth';
  }
  return isRunningAsInstalledPWA() ? 'welcome' : 'landing';
}

export default function App() {
  if (
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/recorder'
  ) {
    return <RecorderPage />;
  }

  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

function AppShell() {
  const {
    user,
    status,
    login,
    signup,
    logout,
    forgotPassword,
    resetPassword,
    resendVerificationEmail,
    verifyEmail,
    updateProfile,
    uploadAvatar,
  } = useAuth();

  const [isPWA, setIsPWA] = useState<boolean>(() => isRunningAsInstalledPWA());

  useEffect(() => {
    const syncPWA = () => setIsPWA(isRunningAsInstalledPWA());
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    standaloneQuery.addEventListener('change', syncPWA);
    return () => standaloneQuery.removeEventListener('change', syncPWA);
  }, []);

  // The marketing landing page is only for the browser; the installed PWA
  // opens straight into the welcome flow.
  const [screen, setScreen] = useState<AppScreen | null>(null); // Start with null to avoid flash
  const [activeInfoPage, setActiveInfoPage] = useState<PublicInfoPageId | null>(() =>
    typeof window !== 'undefined' ? resolvePublicInfoPageFromPath(window.location.pathname) : null,
  );
  const [infoReturnTarget, setInfoReturnTarget] = useState<InfoReturnTarget | null>(null);
  const infoReturnTargetRef = useRef<InfoReturnTarget | null>(null);
  const [scrollToFooterOnLanding, setScrollToFooterOnLanding] = useState(false);
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved =
        window.localStorage.getItem('lynqq-theme') ??
        window.localStorage.getItem('link-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const bootstrapped = useRef(false);

  // Server-unreachable toast (dispatched by the API client after its own
  // cold-start retry also fails). Retry reloads — by then the server is up.
  const [showServerRetry, setShowServerRetry] = useState(false);
  useEffect(() => {
    let hideTimer: number | undefined;
    const onNetworkError = () => {
      setShowServerRetry(true);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setShowServerRetry(false), 30_000);
    };
    window.addEventListener('lynqq:network-error', onNetworkError);
    return () => {
      window.removeEventListener('lynqq:network-error', onNetworkError);
      window.clearTimeout(hideTimer);
    };
  }, []);

  // A returning user launching the installed app resumes their workspace,
  // unless they explicitly opened one of the public info/legal routes.
  useEffect(() => {
    if (status === 'loading' || bootstrapped.current) return;
    bootstrapped.current = true;

    const infoPageFromPath =
      typeof window !== 'undefined'
        ? resolvePublicInfoPageFromPath(window.location.pathname)
        : null;
    if (infoPageFromPath) {
      setActiveInfoPage(infoPageFromPath);
      setScreen('info');
      return;
    }

    if (status === 'authenticated') {
      if (user?.role === 'admin' && window.location.pathname.replace(/\/+$/, '') === '/admin') {
        setScreen('admin');
      } else if (user?.role === 'admin') {
        // Admin user not on /admin path
        setScreen(user?.onboardingCompleted ? 'workspace' : 'onboarding');
      } else {
        // Regular user or mentor
        setScreen(user?.onboardingCompleted ? 'workspace' : 'onboarding');
      }
    } else if (status === 'anonymous') {
      // Not authenticated - go to landing/welcome based on initial screen
      const initialScreen = resolveInitialScreen();
      setScreen(initialScreen);
    }
  }, [status, user?.role, user?.onboardingCompleted]);

  // Retry a photo upload that failed during onboarding (e.g. cold backend):
  // the data URL was stashed in localStorage; upload it now that we're
  // authenticated and the server is reachable. Cleared on success, and
  // whenever the account already has an avatar server-side.
  const pendingAvatarRetriedFor = useRef<string | null>(null);
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return;
    let pending: string | null = null;
    try {
      pending = window.localStorage.getItem('lynqq-pending-avatar');
    } catch {
      pending = null;
    }
    if (user.avatarUrl || !pending?.startsWith('data:')) {
      if (user.avatarUrl) {
        try {
          window.localStorage.removeItem('lynqq-pending-avatar');
        } catch {
          // Ignore.
        }
      }
      return;
    }
    if (pendingAvatarRetriedFor.current === user.id) return;
    pendingAvatarRetriedFor.current = user.id;
    const pendingDataUrl: string = pending;
    void (async () => {
      try {
        const blob = await (await fetch(pendingDataUrl)).blob();
        const extension =
          blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        const uploaded = await uploadAvatar(
          new File([blob], `avatar.${extension}`, { type: blob.type }),
        );
        try {
          window.localStorage.removeItem('lynqq-pending-avatar');
        } catch {
          // Ignore.
        }
        setOnboardingProfile((current) =>
          current ? { ...current, photoDataUrl: uploaded.avatarUrl ?? current.photoDataUrl } : current,
        );
      } catch {
        // Keep the pending photo; retry again on a future login.
      }
    })();
  }, [status, user?.id, user?.avatarUrl, uploadAvatar]);

  // Restore personalization from the server after login/refresh.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.onboardingCompleted) return;
    setOnboardingProfile((current) =>
      current ?? {
        role: user.persona ?? '',
        industries: user.industries ?? [],
        topics: user.topics ?? [],
        photoDataUrl: user.avatarUrl ?? null,
        language: user.language ?? 'English',
        location: user.location ?? '',
      },
    );
  }, [status, user]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('lynqq-theme', theme);
    if (screen === 'landing' || screen === 'info') {
      root.style.setProperty(
        '--lynqq-system-bar-color',
        theme === 'dark' ? '#030408' : '#F4F7FC'
      );
    } else {
      root.style.removeProperty('--lynqq-system-bar-color');
    }
    syncSystemBarMeta(theme);

    const observer = new MutationObserver(() => {
      syncSystemBarMeta(theme);
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-lynqq-surface'],
    });

    return () => observer.disconnect();
  }, [theme, screen]);

  useEffect(() => {
    if (screen === 'info' && activeInfoPage) {
      document.title = PUBLIC_INFO_TITLES[activeInfoPage];
    } else {
      document.title = DEFAULT_DOCUMENT_TITLE;
    }
  }, [screen, activeInfoPage]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const clearInfoReturnTarget = () => {
    infoReturnTargetRef.current = null;
    setInfoReturnTarget(null);
  };

  const openInfoPage = (page: PublicInfoPageId) => {
    if (screen && screen !== 'info') {
      const target: InfoReturnTarget = {
        screen,
        path: window.location.pathname || '/',
        scrollToFooter: screen === 'landing',
      };
      infoReturnTargetRef.current = target;
      setInfoReturnTarget(target);
    }
    const targetPath = PUBLIC_INFO_PATHS[page];
    if (window.location.pathname.replace(/\/+$/, '') !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActiveInfoPage(page);
    setScreen('info');
  };

  const navigateHomeFromInfo = () => {
    clearInfoReturnTarget();
    if (window.location.pathname.replace(/\/+$/, '') !== '') {
      window.history.pushState({}, '', '/');
    }
    setActiveInfoPage(null);
    setScrollToFooterOnLanding(false);
    setScreen(isPWA ? 'welcome' : 'landing');
  };

  const navigateBackFromInfo = () => {
    const target = infoReturnTargetRef.current;
    clearInfoReturnTarget();
    setActiveInfoPage(null);

    if (target) {
      const normalizedTarget = target.path.replace(/\/+$/, '') || '/';
      const normalizedCurrent = window.location.pathname.replace(/\/+$/, '') || '/';
      if (normalizedCurrent !== normalizedTarget) {
        window.history.replaceState({}, '', target.path);
      }
      setScrollToFooterOnLanding(target.scrollToFooter);
      setScreen(target.screen);
      return;
    }

    if (window.location.pathname.replace(/\/+$/, '') !== '') {
      window.history.replaceState({}, '', '/');
    }
    setScrollToFooterOnLanding(!isPWA);
    setScreen(isPWA ? 'welcome' : 'landing');
  };

  const handleSignOut = () => {
    void logout();
    setOnboardingProfile(null);
    setScreen('auth');
  };

  const handleAdminSignOut = () => {
    void logout();
    setOnboardingProfile(null);
    setScreen('admin');
  };

  const openAdminDashboard = () => {
    if (window.location.pathname.replace(/\/+$/, '') !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
    setScreen('admin');
  };

  // Authenticated users who have not finished onboarding must be sent back to
  // it, even if they arrive through the landing page or an installed launch.
  const continueAfterAuth = (anonymousScreen: AppScreen) => {
    clearInfoReturnTarget();
    if (resolvePublicInfoPageFromPath(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
    setActiveInfoPage(null);
    if (user?.role === 'admin') {
      openAdminDashboard();
      return;
    }
    if (user) {
      setScreen(user.onboardingCompleted ? 'workspace' : 'onboarding');
      return;
    }
    setScreen(anonymousScreen);
  };

  useEffect(() => {
    const handlePopState = () => {
      const infoPageFromPath = resolvePublicInfoPageFromPath(window.location.pathname);
      if (infoPageFromPath) {
        setActiveInfoPage(infoPageFromPath);
        setScreen('info');
        return;
      }
      setActiveInfoPage(null);
      const returnTarget = infoReturnTargetRef.current;
      if (returnTarget) {
        infoReturnTargetRef.current = null;
        setInfoReturnTarget(null);
        setScrollToFooterOnLanding(returnTarget.scrollToFooter);
        setScreen(returnTarget.screen);
        return;
      }
      const initialScreen = resolveInitialScreen();
      if (status === 'authenticated') {
        if (user?.role === 'admin' && initialScreen === 'admin') {
          setScreen('admin');
        } else {
          setScreen(user?.onboardingCompleted ? 'workspace' : 'onboarding');
        }
      } else {
        setScreen(initialScreen);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [status, user]);

  if (status === 'loading' || screen === null) {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center ${theme === 'dark' ? 'bg-[#030408] text-white' : 'bg-[#F4F7FC] text-[#0A131A]'
          }`}
      >
        <div className="flex flex-col items-center gap-3">
          <span className="font-display text-2xl font-bold tracking-tight">LYNQQ</span>
          <span
            className={`text-xs ${theme === 'dark' ? 'text-white/60' : 'text-[#0A131A]/60'}`}
          >
            Loading...
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      {screen === 'landing' && (
        <LandingPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogin={() => continueAfterAuth('welcome')}
          onInstalled={() => continueAfterAuth('welcome')}
          onOpenInfoPage={openInfoPage}
          scrollToFooter={scrollToFooterOnLanding}
          onDidScrollToFooter={() => setScrollToFooterOnLanding(false)}
        />
      )}

      {screen === 'info' && activeInfoPage && (
        <PublicInfoPage
          page={activeInfoPage}
          theme={theme}
          isAuthenticated={status === 'authenticated'}
          onToggleTheme={toggleTheme}
          onNavigateHome={navigateHomeFromInfo}
          onBackToFooter={navigateBackFromInfo}
          onNavigatePage={openInfoPage}
          onPrimaryAction={() => continueAfterAuth('welcome')}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeOnboarding
          onContinue={() => continueAfterAuth('auth')}
          onBackToLanding={!isPWA ? () => setScreen('landing') : undefined}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}

      {(screen === 'auth' ||
        (screen === 'admin' && !user) ||
        (screen === 'info' &&
          (infoReturnTarget?.screen === 'auth' ||
            (infoReturnTarget?.screen === 'admin' && !user)))) && (
        <AuthScreen
          theme={theme}
          adminOnly={
            screen === 'admin' || (screen === 'info' && infoReturnTarget?.screen === 'admin')
          }
          hidden={screen === 'info'}
          onToggleTheme={toggleTheme}
          onOpenInfoPage={openInfoPage}
          onBack={() => {
            if (screen === 'admin') {
              window.history.replaceState({}, '', '/');
              setScreen('landing');
            } else {
              setScreen('welcome');
            }
          }}
          onLogin={login}
          onSignup={signup}
          onResendVerificationEmail={resendVerificationEmail}
          onVerifyEmail={verifyEmail}
          onForgotPassword={forgotPassword}
          onResetPassword={resetPassword}
          onAuthenticated={async (authenticatedUser, isNewAccount) => {
            if (screen === 'admin' && authenticatedUser.role !== 'admin') {
              await logout();
              throw new Error('This account does not have administrator access.');
            }
            if (authenticatedUser.role === 'admin') {
              openAdminDashboard();
              return;
            }
            setScreen(
              isNewAccount || !authenticatedUser.onboardingCompleted
                ? 'onboarding'
                : 'workspace',
            );
          }}
        />
      )}

      {screen === 'onboarding' && (
        <PostSignupOnboarding
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackToAuth={() => setScreen('auth')}
          onComplete={async (profile) => {
            // Persist the onboarding answers first, then upload the optional
            // photo to Cloudinary through the API.
            await updateProfile({
              persona: profile.role,
              industries: profile.industries,
              topics: profile.topics,
              language: profile.language,
              location: profile.location || null,
            });

            let photoUrl = profile.photoDataUrl;
            if (photoUrl?.startsWith('data:')) {
              try {
                const blob = await (await fetch(photoUrl)).blob();
                const extension =
                  blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
                const uploaded = await uploadAvatar(
                  new File([blob], `avatar.${extension}`, { type: blob.type }),
                );
                photoUrl = uploaded.avatarUrl ?? null;
              } catch (error) {
                // The answers are already saved; a failed photo upload must not
                // trap the user on the onboarding screen. Keep the local
                // preview AND persist it so the upload is retried on the next
                // login (otherwise the photo silently vanishes after re-login
                // or mentor approval, which forces a fresh session).
                console.warn('Profile photo upload failed:', (error instanceof Error ? error.message : String(error)));
                try {
                  if (photoUrl) {
                    window.localStorage.setItem('lynqq-pending-avatar', photoUrl);
                  }
                } catch {
                  // Ignore storage errors.
                }
              }
            }

            setOnboardingProfile({ ...profile, photoDataUrl: photoUrl });
            setScreen('workspace');
          }}
        />
      )}

      {screen === 'workspace' &&
        (user?.role === 'mentor' ? (
          <MentorWorkspace
            user={user}
            onBackToWelcome={() => setScreen('welcome')}
            onSignOut={handleSignOut}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ) : (
          <LynqqWorkspace
            user={user}
            onboardingProfile={onboardingProfile}
            onBackToWelcome={() => setScreen('welcome')}
            onSignOut={handleSignOut}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ))}

      {(screen === 'workspace' || screen === 'admin') && user?.id && (
        <NotificationPermissionBanner userId={user.id} />
      )}

      {screen === 'admin' && user?.role === 'admin' && (
        <AdminDashboard
          theme={theme}
          onToggleTheme={toggleTheme}
          adminUser={user}
          onSignOut={handleAdminSignOut}
        />
      )}

      {screen === 'admin' && user && user.role !== 'admin' && (
        <main className="flex min-h-[100dvh] items-center justify-center px-6 text-center">
          <div className="max-w-md">
            <h1 className="font-display text-3xl font-bold">Admin access required</h1>
            <p className="mt-3 text-sm text-current/65">
              This dashboard is available only to accounts with the admin role.
            </p>
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="mt-6 min-h-11 cursor-pointer rounded-full bg-lynqq-cta-gradient px-5 text-sm font-semibold text-[#0A131A]"
            >
              Sign out and use another account
            </button>
          </div>
        </main>
      )}

      <OfflineIndicator />

      {showServerRetry && (
        <div
          role="alert"
          className="fixed inset-x-3 bottom-24 sm:inset-x-auto sm:right-6 sm:bottom-6 z-[90] flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-[#0B1020]/95 px-4 py-3 shadow-2xl backdrop-blur"
        >
          <span
            className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-white"
            aria-hidden="true"
          />
          <p className="text-sm text-white/85">
            Network is slow — we&apos;re retrying automatically. Please wait a moment.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[38px] shrink-0 rounded-full bg-[#0070FF] px-4 text-sm font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => setShowServerRetry(false)}
            aria-label="Dismiss"
            className="min-h-[38px] min-w-[38px] shrink-0 rounded-full text-white/60 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}

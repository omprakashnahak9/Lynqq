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
import { isRunningAsInstalledPWA } from './hooks/usePWAInstall';
import { AuthProvider, useAuth } from './auth/AuthContext';

export type ThemeMode = 'dark' | 'light';
type AppScreen = 'landing' | 'welcome' | 'auth' | 'onboarding' | 'workspace' | 'admin';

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

  // A returning user launching the installed app resumes their workspace.
  useEffect(() => {
    if (status === 'loading' || bootstrapped.current) return;
    bootstrapped.current = true;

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
    if (screen === 'landing') {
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

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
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

      {(screen === 'auth' || (screen === 'admin' && !user)) && (
        <AuthScreen
          theme={theme}
          adminOnly={screen === 'admin'}
          onToggleTheme={toggleTheme}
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
                // preview and let them retry from their profile later.
                console.warn('Profile photo upload failed:', (error instanceof Error ? error.message : String(error)));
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

      {screen === 'admin' && user?.role === 'admin' && (
        <AdminDashboard theme={theme} onSignOut={handleAdminSignOut} />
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
              className="mt-6 min-h-11 rounded-full bg-lynqq-cta-gradient px-5 text-sm font-semibold text-[#0A131A]"
            >
              Sign out and use another account
            </button>
          </div>
        </main>
      )}

      <OfflineIndicator />
    </>
  );
}

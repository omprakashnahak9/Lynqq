/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {LandingPage} from './components/LandingPage';
import {WelcomeOnboarding} from './components/WelcomeOnboarding';
import {AuthScreen} from './components/AuthScreen';
import {
  PostSignupOnboarding,
  type OnboardingProfile,
} from './components/PostSignupOnboarding';
import {LinkWorkspace} from './components/LinkWorkspace';
import {MentorWorkspace} from './components/MentorWorkspace';
import {OfflineIndicator} from './components/OfflineIndicator';
import {isRunningAsInstalledPWA} from './hooks/usePWAInstall';
import {AuthProvider, useAuth} from './auth/AuthContext';

export type ThemeMode = 'dark' | 'light';
type AppScreen = 'landing' | 'welcome' | 'auth' | 'onboarding' | 'workspace';

function syncSystemBarMeta(theme: ThemeMode) {
  const root = document.documentElement;
  const barColor = getComputedStyle(root).getPropertyValue('--link-system-bar-color').trim();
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
    const params = new URLSearchParams(window.location.search);
    // Reset and verification links open the auth screen. The provider strips
    // these params after mount so they never linger in browser history.
    if (params.has('resetToken') || params.has('verifyEmail')) return 'auth';
  }
  return isRunningAsInstalledPWA() ? 'welcome' : 'landing';
}

export default function App() {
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
  const [screen, setScreen] = useState<AppScreen>(() => resolveInitialScreen());
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('link-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const bootstrapped = useRef(false);

  // A returning user launching the installed app resumes their workspace.
  useEffect(() => {
    if (status === 'loading' || bootstrapped.current) return;
    bootstrapped.current = true;
    if (status === 'authenticated' && isPWA) {
      setScreen('workspace');
    }
  }, [status, isPWA]);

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
    window.localStorage.setItem('link-theme', theme);
    if (screen === 'landing') {
      root.style.setProperty(
        '--link-system-bar-color',
        theme === 'dark' ? '#030408' : '#F4F7FC'
      );
    } else {
      root.style.removeProperty('--link-system-bar-color');
    }
    syncSystemBarMeta(theme);

    const observer = new MutationObserver(() => {
      syncSystemBarMeta(theme);
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-link-surface'],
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

  if (status === 'loading' && screen !== 'landing') {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center ${
          theme === 'dark' ? 'bg-[#030408] text-white' : 'bg-[#F4F7FC] text-[#0A131A]'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <span className="font-display text-2xl font-bold tracking-tight">LINK</span>
          <span
            className={`text-xs ${theme === 'dark' ? 'text-white/60' : 'text-[#0A131A]/60'}`}
          >
            Loading your session…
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
          onLogin={() => setScreen(user ? 'workspace' : 'welcome')}
          onInstalled={() => setScreen(user ? 'workspace' : 'welcome')}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeOnboarding
          onContinue={() => setScreen(user ? 'workspace' : 'auth')}
          onBackToLanding={!isPWA ? () => setScreen('landing') : undefined}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}

      {screen === 'auth' && (
        <AuthScreen
          theme={theme}
          onToggleTheme={toggleTheme}
          onBack={() => setScreen('welcome')}
          onLogin={login}
          onSignup={signup}
          onForgotPassword={forgotPassword}
          onResetPassword={resetPassword}
          onAuthenticated={(_authUser, isNewAccount) => {
            setScreen(isNewAccount ? 'onboarding' : 'workspace');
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
                  new File([blob], `avatar.${extension}`, {type: blob.type}),
                );
                photoUrl = uploaded.avatarUrl ?? null;
              } catch (error) {
                // The answers are already saved; a failed photo upload must not
                // trap the user on the onboarding screen. Keep the local
                // preview and let them retry from their profile later.
                console.warn('Profile photo upload failed:', error);
              }
            }

            setOnboardingProfile({...profile, photoDataUrl: photoUrl});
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
          <LinkWorkspace
            user={user}
            onboardingProfile={onboardingProfile}
            onBackToWelcome={() => setScreen('welcome')}
            onSignOut={handleSignOut}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ))}

      <OfflineIndicator />
    </>
  );
}

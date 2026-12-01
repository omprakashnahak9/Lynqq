/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useLayoutEffect, useState} from 'react';
import {LandingPage} from './components/LandingPage';
import {WelcomeOnboarding} from './components/WelcomeOnboarding';
import {AuthScreen, type AuthUser} from './components/AuthScreen';
import {
  PostSignupOnboarding,
  type OnboardingProfile,
} from './components/PostSignupOnboarding';
import {LinkWorkspace} from './components/LinkWorkspace';
import {MentorWorkspace} from './components/MentorWorkspace';
import {OfflineIndicator} from './components/OfflineIndicator';
import {isRunningAsInstalledPWA} from './hooks/usePWAInstall';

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

export default function App() {
  const [isPWA, setIsPWA] = useState<boolean>(() => isRunningAsInstalledPWA());

  useEffect(() => {
    const syncPWA = () => setIsPWA(isRunningAsInstalledPWA());
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    standaloneQuery.addEventListener('change', syncPWA);
    return () => standaloneQuery.removeEventListener('change', syncPWA);
  }, []);

  // The marketing landing page is only for the browser; the installed PWA
  // opens straight into the welcome flow.
  const [screen, setScreen] = useState<AppScreen>(() =>
    isRunningAsInstalledPWA() ? 'welcome' : 'landing'
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('link-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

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

  return (
    <>
      {screen === 'landing' && (
        <LandingPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogin={() => setScreen('welcome')}
          onInstalled={() => setScreen('welcome')}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeOnboarding
          onContinue={() => setScreen('auth')}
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
          onAuthenticated={(authUser, isNewAccount) => {
            setUser(authUser);
            setScreen(isNewAccount ? 'onboarding' : 'workspace');
          }}
        />
      )}

      {screen === 'onboarding' && (
        <PostSignupOnboarding
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackToAuth={() => setScreen('auth')}
          onComplete={(profile) => {
            setOnboardingProfile(profile);
            setScreen('workspace');
          }}
        />
      )}

      {screen === 'workspace' &&
        (user?.role === 'mentor' ? (
          <MentorWorkspace
            user={user}
            onBackToWelcome={() => setScreen('welcome')}
            onSignOut={() => {
              setUser(null);
              setScreen('auth');
            }}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ) : (
          <LinkWorkspace
            user={user}
            onboardingProfile={onboardingProfile}
            onBackToWelcome={() => setScreen('welcome')}
            onSignOut={() => {
              setUser(null);
              setScreen('auth');
            }}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ))}

      <OfflineIndicator />
    </>
  );
}

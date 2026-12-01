/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useLayoutEffect, useState} from 'react';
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

function isInstalledApp() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

export default function App() {
  // The marketing landing page is only for the browser; the installed PWA
  // opens straight into the welcome flow.
  const [screen, setScreen] = useState<AppScreen>(() =>
    isInstalledApp() ? 'welcome' : 'landing'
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
    // The marketing landing page is always light; the saved preference is
    // reapplied the moment the visitor continues into the product.
    const effectiveTheme: ThemeMode = screen === 'landing' ? 'light' : theme;
    root.classList.toggle('dark', effectiveTheme === 'dark');
    if (screen === 'landing') {
      root.style.setProperty('--link-system-bar-color', '#F5F5F3');
    } else {
      root.style.removeProperty('--link-system-bar-color');
      window.localStorage.setItem('link-theme', theme);
    }
    syncSystemBarMeta(effectiveTheme);

    const observer = new MutationObserver(() => {
      syncSystemBarMeta(effectiveTheme);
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
          onLogin={() => setScreen('welcome')}
          onInstalled={() => setScreen('welcome')}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeOnboarding
          onContinue={() => setScreen('auth')}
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

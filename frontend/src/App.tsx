/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useState} from 'react';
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
type AppScreen = 'welcome' | 'auth' | 'onboarding' | 'workspace';

// The system bars (Android status bar / gesture bar) are painted with this
// color in standalone mode, so they must match the app's own background.
const THEME_STATUS_COLORS: Record<ThemeMode, string> = {
  dark: '#030408',
  light: '#ffffff',
};

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('welcome');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('link-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('link-theme', theme);
    // Keep the system bars painted with the app's own background so they blend
    // with the UI. Deliberately no media attribute: the value follows the
    // in-app theme toggle rather than the OS theme.
    document
      .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_STATUS_COLORS[theme]);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <>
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

import React, {useEffect, useState} from 'react';
import {ArrowLeft, Eye, EyeOff, Moon, Sun, X} from 'lucide-react';
import type {ThemeMode} from '../App';
import {ApiError} from '../lib/api';
import {takeAuthNotice} from '../lib/auth';
import type {
  AccountRole,
  AuthUser,
  ResendVerificationResult,
  SignupVerificationRequired,
} from '../lib/auth';
import {
  PHONE_COUNTRIES,
  guessPhoneCountryIso,
  phoneCountryByIso,
  validatePhoneNumber,
} from '../lib/phone';
import {LynqqLogo} from './LynqqLogo';
import {PWAInstallButton} from './PWAInstallButton';
import type {PublicInfoPageId} from '../data/siteInfo';

export type {AccountRole, AuthUser} from '../lib/auth';

// Demo credentials exist ONLY in development builds. In production the
// ternary folds to empty strings and the literals are eliminated from the
// bundle — no demo passwords ever ship to real users.
export const DEMO_ACCOUNTS = import.meta.env.DEV
  ? {
      user: {
        label: 'User',
        name: 'Alex Morgan',
        email: 'user@link.app',
        password: 'User@1234',
        role: 'user' as AccountRole,
      },
      mentor: {
        label: 'Mentor',
        name: 'Elena Rostova',
        email: 'mentor@link.app',
        password: 'Mentor@1234',
        role: 'mentor' as AccountRole,
        title: 'Product Advisor',
        company: 'Stripe',
      },
    }
  : {
      user: { label: 'User', name: '', email: '', password: '', role: 'user' as AccountRole },
      mentor: {
        label: 'Mentor',
        name: '',
        email: '',
        password: '',
        role: 'mentor' as AccountRole,
        title: '',
        company: '',
      },
    };

function resolveRoleFromEmail(email: string): AccountRole {
  const normalized = email.trim().toLowerCase();
  if (normalized === DEMO_ACCOUNTS.mentor.email) return 'mentor';
  if (normalized === DEMO_ACCOUNTS.user.email) return 'user';
  const [localPart = '', domainPart = ''] = normalized.split('@');
  if (
    /(^|[._-])(mentor|advisor|expert|coach|pro|partner)([._-]|$)/.test(localPart) ||
    domainPart.startsWith('mentor.') ||
    domainPart.startsWith('pro.')
  ) {
    return 'mentor';
  }
  return 'user';
}

function passwordProblem(value: string): string | null {
  if (value.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(value)) return 'Password must include a letter.';
  if (!/\d/.test(value)) return 'Password must include a number.';
  return null;
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details) {
      const first = Object.values(error.details).find((value) => typeof value === 'string');
      if (typeof first === 'string' && first.length > 0) return first;
    }
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}

interface AuthScreenProps {
  theme: ThemeMode;
  adminOnly?: boolean;
  onToggleTheme: () => void;
  onOpenInfoPage?: (page: PublicInfoPageId) => void;
  onBack: () => void;
  onAuthenticated: (user: AuthUser, isNewAccount: boolean) => void | Promise<void>;
  onLogin: (email: string, password: string) => Promise<AuthUser>;
  onSignup: (input: {
    name: string;
    email: string;
    password: string;
    role: AccountRole;
    phoneCountry: string;
    phoneNumber: string;
  }) => Promise<AuthUser | SignupVerificationRequired>;
  onResendVerificationEmail: (email: string) => Promise<ResendVerificationResult>;
  onVerifyEmail: (email: string, code: string) => Promise<AuthUser>;
  onForgotPassword: (email: string) => Promise<void>;
  onResetPassword: (token: string, password: string) => Promise<void>;
}

type AuthView =
  | 'login'
  | 'signup-email'
  | 'signup-password'
  | 'forgot'
  | 'reset'
  | 'verification-pending';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  adminOnly = false,
  onToggleTheme,
  onOpenInfoPage,
  onBack,
  onAuthenticated,
  onLogin,
  onSignup,
  onResendVerificationEmail,
  onVerifyEmail,
  onForgotPassword,
  onResetPassword,
}) => {
  const isDark = theme === 'dark';
  const [view, setView] = useState<AuthView>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneCountry, setPhoneCountry] = useState(() => guessPhoneCountryIso());
  const [phoneNumber, setPhoneNumber] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  // Password-reset links land on the app with a one-off token. The provider
  // stores it in sessionStorage and strips it from the URL.
  useEffect(() => {
    try {
      const token = window.sessionStorage.getItem('lynqq-reset-token');
      if (token) {
        setResetToken(token);
        setView('reset');
      }
    } catch {
      // Storage can be unavailable in hardened browsers; the link simply
      // will not prefill and the user can request a new one.
    }
    const noticeMessage = takeAuthNotice();
    if (noticeMessage) setNotice(noticeMessage);
  }, []);

  const switchView = (next: AuthView) => {
    if (adminOnly && (next === 'signup-email' || next === 'signup-password')) return;
    setErrorMsg('');
    setResetSent(false);
    setView(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setNotice('');

    const cleanEmail = email.trim();
    const normalizedEmail = cleanEmail.toLowerCase();

    if (view === 'forgot') {
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      setSubmitting(true);
      try {
        await onForgotPassword(normalizedEmail);
        setResetSent(true);
      } catch (error) {
        setErrorMsg(describeError(error));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (view === 'reset') {
      if (!resetToken) {
        setErrorMsg('This reset link is invalid. Request a new one.');
        return;
      }
      const problem = passwordProblem(password);
      if (problem) {
        setErrorMsg(problem);
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        await onResetPassword(resetToken, password);
        try {
          window.sessionStorage.removeItem('lynqq-reset-token');
        } catch {
          // Ignore storage failures; the token is single-use server-side.
        }
        setResetToken('');
        setPassword('');
        setConfirmPassword('');
        setView('login');
        setNotice('Password updated. Log in with your new password.');
      } catch (error) {
        setErrorMsg(describeError(error));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (view === 'signup-email') {
      if (adminOnly) {
        setView('login');
        return;
      }
      setView('signup-password');
      return;
    }

    const problem = passwordProblem(password);
    if (problem) {
      setErrorMsg(problem);
      return;
    }

    setSubmitting(true);

    try {
      if (view === 'login') {
        const authUser = await onLogin(normalizedEmail, password);
        await onAuthenticated(authUser, false);
        return;
      }

      if (adminOnly) {
        setErrorMsg('Administrator accounts must be provisioned by an authorized operator.');
        return;
      }

      if (!fullName.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }

      const phoneProblem = validatePhoneNumber(phoneCountry, phoneNumber);
      if (phoneProblem) {
        setErrorMsg(phoneProblem);
        return;
      }

      const authUser = await onSignup({
        name: fullName.trim(),
        email: normalizedEmail,
        password,
        role: resolveRoleFromEmail(normalizedEmail),
        phoneCountry,
        phoneNumber: phoneNumber.trim(),
      });
      if ('verificationRequired' in authUser) {
        setEmail(authUser.email);
        setPassword('');
        setVerificationCode('');
        setView('verification-pending');
        setNotice('');
        return;
      }
      onAuthenticated(authUser, true);
    } catch (error) {
      if (view === 'login' && error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        setPassword('');
        setVerificationCode('');
        setNotice('Check your email for a verification code. Any earlier code stays valid until it expires.');
        setView('verification-pending');
        setResendingVerification(true);
        try {
          const result = await onResendVerificationEmail(normalizedEmail);
          if (result.status === 'sent') {
            setNotice('A new verification code has been sent. Check your inbox and spam folder.');
          } else {
            setNotice(
              `Please wait ${result.retryAfterSeconds} seconds before requesting another code. An earlier code is still valid.`,
            );
          }
        } catch (resendError) {
          setErrorMsg(describeError(resendError));
        } finally {
          setResendingVerification(false);
        }
      } else {
        setErrorMsg(describeError(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = (account: typeof DEMO_ACCOUNTS.user | typeof DEMO_ACCOUNTS.mentor) => {
    setErrorMsg('');
    setEmail(account.email);
    setPassword(account.password);
  };

  const handleResendVerification = async () => {
    if (resendingVerification) return;
    setErrorMsg('');
    setNotice('');
    setResendingVerification(true);
    try {
      const result = await onResendVerificationEmail(email);
      if (result.status === 'cooldown') {
        setNotice(
          result.retryAfterSeconds === 1
            ? 'Please wait 1 second before requesting another code.'
            : `Please wait ${result.retryAfterSeconds} seconds before requesting another code.`,
        );
      } else {
        setNotice('A new verification code has been sent. Check your inbox and spam folder.');
      }
    } catch (error) {
      setErrorMsg(describeError(error));
    } finally {
      setResendingVerification(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingEmail || verificationCode.length !== 6) return;
    setErrorMsg('');
    setNotice('');
    setVerifyingEmail(true);
    try {
      const authUser = await onVerifyEmail(email, verificationCode);
      setPassword('');
      setVerificationCode('');
      // Verification now creates a session; continue into onboarding unless
      // the account already finished it.
      await onAuthenticated(authUser, !authUser.onboardingCompleted);
    } catch (error) {
      setErrorMsg(describeError(error));
    } finally {
      setVerifyingEmail(false);
    }
  };

  const inputSurfaceClass = isDark
    ? 'bg-[#12151E]/90 border border-white/[0.1] text-white placeholder:text-white/45 focus:border-[#73EBFF]/65'
    : 'bg-white border border-[#0A131A]/45 text-[#0A131A] placeholder:text-[#0A131A]/55 shadow-xs focus:border-[#0070FF] focus:ring-2 focus:ring-[#0070FF]/15';

  return (
    <div
      className={`min-h-[100dvh] w-full flex flex-col justify-between overflow-y-auto transition-colors duration-200 ${
        isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
      }`}
    >
      {/* Top Utility Row */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-6 pt-4 sm:pt-6 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to welcome"
          className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isDark
              ? 'text-white/85 hover:text-white hover:bg-white/10'
              : 'bg-white/90 border border-[#0A131A]/40 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/70 shadow-xs'
          }`}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDark
                ? 'bg-white/12 text-white hover:bg-white/20'
                : 'bg-white/90 border border-[#0A131A]/40 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/70 shadow-xs'
            }`}
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Centered Auth Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-4 w-full max-w-[420px] mx-auto">
        {/* Brand Lockup */}
        <div className="flex items-center justify-center mb-7 sm:mb-9">
          <LynqqLogo
            className={`h-7 sm:h-8 w-auto ${
              isDark ? 'text-white' : 'text-[#0A131A]'
            }`}
          />
        </div>

        {/* Heading & Subtitle */}
        <div className="text-center mb-6 sm:mb-7">
          <h1
            className={`font-display text-[1.85rem] sm:text-[2.1rem] font-bold tracking-[-0.025em] leading-tight ${
              isDark ? 'text-white' : 'text-[#0A131A]'
            }`}
          >
            {view === 'login' && (adminOnly ? 'Admin sign in' : 'Hi There!')}
            {(view === 'signup-email' || view === 'signup-password') && 'Create an Account'}
            {view === 'forgot' && 'Reset Password'}
            {view === 'reset' && 'Choose a New Password'}
            {view === 'verification-pending' && 'Check your email'}
          </h1>
          <p
            className={`mt-1.5 text-xs sm:text-sm leading-relaxed max-w-[280px] mx-auto ${
              isDark ? 'text-white/75' : 'text-[#0A131A]/75'
            }`}
          >
            {view === 'login' &&
              (adminOnly
                ? 'Sign in with your authorized administrator account.'
                : 'Please enter required details.')}
            {view === 'signup-email' &&
              'To create an account, enter your email, then set a password.'}
            {view === 'signup-password' && 'Set your display name and choose a password.'}
            {view === 'forgot' && 'Enter your email address to receive a password reset link.'}
            {view === 'reset' && 'Enter and confirm your new password.'}
            {view === 'verification-pending' &&
              `Enter the 6-digit code sent to ${email}. It expires in 10 minutes.`}
          </p>
        </div>

        {/* Form */}
        {view === 'verification-pending' ? (
          <section className="w-full space-y-3.5" aria-label="Email verification">
            {errorMsg && (
              <p role="alert" className={`text-xs font-medium text-center ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>
                {errorMsg}
              </p>
            )}
            {notice && (
              <p role="status" className={`text-xs font-medium text-center px-3 py-2 rounded-2xl ${isDark ? 'bg-white/10 text-[#73EBFF]' : 'bg-[#0070FF]/10 text-[#0070FF]'}`}>
                {notice}
              </p>
            )}
            <form onSubmit={handleVerifyEmail} className="space-y-3.5">
              <label htmlFor="auth-verification-code" className="sr-only">
                6-digit verification code
              </label>
              <input
                id="auth-verification-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={verificationCode}
                onChange={(event) =>
                  setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="000000"
                className={`w-full min-h-[52px] px-5 rounded-full text-lg tracking-[0.4em] text-center focus:outline-none transition-colors ${inputSurfaceClass}`}
              />
              <button
                type="submit"
                disabled={verifyingEmail || verificationCode.length !== 6}
                className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-sm font-semibold disabled:opacity-60"
              >
                {verifyingEmail ? 'Verifying…' : 'Verify email'}
              </button>
            </form>
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              disabled={resendingVerification}
              className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-sm font-semibold disabled:opacity-60"
            >
              {resendingVerification ? 'Sending…' : 'Send again'}
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setNotice('');
                setView('login');
              }}
              className={`w-full min-h-11 text-sm font-semibold hover:underline ${isDark ? 'text-white/80' : 'text-slate-600'}`}
            >
              Back to sign in
            </button>
          </section>
        ) : (
        <form onSubmit={handleSubmit} className="w-full space-y-3.5" noValidate>
          {view === 'signup-password' && (
            <div>
              <label htmlFor="auth-name" className="sr-only">
                Full name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className={`w-full min-h-[52px] px-5 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
              />
            </div>
          )}

          {view === 'signup-password' && (
            <div>
              <label htmlFor="auth-phone" className="sr-only">
                Phone number
              </label>
              <div className={`flex min-h-[52px] items-center rounded-full text-sm focus-within:outline-none transition-colors overflow-hidden ${inputSurfaceClass}`}>
                <select
                  aria-label="Country code"
                  value={phoneCountry}
                  onChange={(e) => setPhoneCountry(e.target.value)}
                  className="h-full shrink-0 bg-transparent pl-4 pr-1 text-sm font-semibold outline-none cursor-pointer [&>option]:text-black"
                >
                  {PHONE_COUNTRIES.map((country) => (
                    <option key={country.iso} value={country.iso}>
                      {country.dialCode} {country.name}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400" aria-hidden="true">
                  {phoneCountryByIso(phoneCountry)?.dialCode}
                </span>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Phone number"
                  className="min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:opacity-60"
                />
              </div>
              <p className="mt-1.5 px-2 text-[11px] opacity-60">
                Used for payment autofill — {phoneCountryByIso(phoneCountry)?.name} numbers are{' '}
                {phoneCountryByIso(phoneCountry)?.lengths[0] ===
                phoneCountryByIso(phoneCountry)?.lengths[1]
                  ? phoneCountryByIso(phoneCountry)?.lengths[0]
                  : `${phoneCountryByIso(phoneCountry)?.lengths[0]}–${phoneCountryByIso(phoneCountry)?.lengths[1]}`}{' '}
                digits.
              </p>
            </div>
          )}

          {view !== 'signup-password' && view !== 'reset' && (
            <div>
              <label htmlFor="auth-email" className="sr-only">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className={`w-full min-h-[52px] px-5 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
              />
            </div>
          )}

          {(view === 'login' || view === 'signup-password' || view === 'reset') && (
            <div className="relative">
              <label htmlFor="auth-password" className="sr-only">
                {view === 'reset' ? 'New password' : 'Password'}
              </label>
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={view === 'reset' ? 'New password' : 'Password'}
                className={`w-full min-h-[52px] pl-5 pr-12 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className={`absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isDark ? 'text-white/50 hover:text-white' : 'text-slate-400 hover:text-[#0A131A]'
                }`}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          )}

          {view === 'reset' && (
            <div>
              <label htmlFor="auth-confirm-password" className="sr-only">
                Confirm new password
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className={`w-full min-h-[52px] px-5 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
              />
            </div>
          )}

          {view === 'login' && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => switchView('forgot')}
                className={`text-xs font-semibold hover:underline cursor-pointer ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                Forgot Password?
              </button>
            </div>
          )}

          {errorMsg && (
            <p
              role="alert"
              className={`text-xs font-medium text-center px-2 ${
                isDark ? 'text-rose-300' : 'text-rose-600'
              }`}
            >
              {errorMsg}
            </p>
          )}

          {notice && (
            <p
              role="status"
              className={`text-xs font-medium text-center px-3 py-2 rounded-2xl ${
                isDark ? 'bg-white/10 text-[#73EBFF]' : 'bg-[#0070FF]/10 text-[#0070FF]'
              }`}
            >
              {notice}
            </p>
          )}

          {resetSent && view === 'forgot' && (
            <p
              role="status"
              className={`text-xs font-medium text-center px-3 py-2 rounded-2xl ${
                isDark ? 'bg-white/10 text-[#73EBFF]' : 'bg-[#0070FF]/10 text-[#0070FF]'
              }`}
            >
              If an account exists for {email}, reset instructions are on the way.
            </p>
          )}

          <div className="pt-1.5">
            <button
              type="submit"
              disabled={submitting}
              className={`w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-sm font-semibold hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                isDark
                  ? 'shadow-[0_6px_26px_rgba(115,235,255,0.25)]'
                  : 'border border-[#0A131A]/45 shadow-[0_6px_20px_rgba(10,19,26,0.12)]'
              }`}
            >
              {view === 'login' && (submitting ? 'Logging in…' : 'Log In')}
              {view === 'signup-email' && 'Continue'}
              {view === 'signup-password' && (submitting ? 'Creating account…' : 'Create Account')}
              {view === 'forgot' && (submitting ? 'Sending…' : 'Send Reset Link')}
              {view === 'reset' && (submitting ? 'Updating…' : 'Update Password')}
            </button>
          </div>
        </form>
        )}

        {/* Demo Account Credentials for User & Mentor (local development only) */}
        {!adminOnly && import.meta.env.DEV && view === 'login' && (
          <div className="w-full mt-4 grid grid-cols-2 gap-2.5">
            {[DEMO_ACCOUNTS.user, DEMO_ACCOUNTS.mentor].map((acc) => {
              const isSelected = email.trim().toLowerCase() === acc.email;
              return (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemoAccount(acc)}
                  className={`p-2.5 rounded-2xl text-left transition-all cursor-pointer border ${
                    isSelected
                      ? isDark
                        ? 'bg-white/15 border-[#73EBFF]/70 text-white'
                        : 'bg-[#0070FF]/10 border-[#0070FF] text-[#0A131A]'
                      : isDark
                        ? 'bg-white/[0.06] border-white/[0.12] text-white/85 hover:bg-white/[0.11]'
                        : 'bg-white/85 border-[#0A131A]/25 text-[#0A131A] hover:border-[#0A131A]/55 shadow-xs'
                  }`}
                >
                  <p className="text-[11px] font-bold tracking-tight flex items-center justify-between">
                    <span>{acc.label} Demo</span>
                    <span className="text-[10px] font-medium opacity-70">Tap to fill</span>
                  </p>
                  <p className="mt-1 text-[11px] font-medium truncate opacity-90">{acc.email}</p>
                  <p className="text-[10px] opacity-65 tabular-nums">{acc.password}</p>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom Switcher */}
        <div className="mt-5 text-center text-xs sm:text-sm">
          {!adminOnly && view === 'login' && (
            <p className={isDark ? 'text-white/70' : 'text-slate-600'}>
              Create an account?{' '}
              <button
                type="button"
                onClick={() => switchView('signup-email')}
                className={`font-bold hover:underline cursor-pointer ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                Sign Up
              </button>
            </p>
          )}

          {!adminOnly && (view === 'signup-email' || view === 'signup-password') && (
            <p className={isDark ? 'text-white/70' : 'text-slate-600'}>
              {view === 'signup-password' ? (
                <>
                  Using {email}?{' '}
                  <button
                    type="button"
                    onClick={() => switchView('signup-email')}
                    className={`font-bold hover:underline cursor-pointer ${
                      isDark ? 'text-white' : 'text-[#0A131A]'
                    }`}
                  >
                    Change email
                  </button>
                </>
              ) : (
                <>
                  Have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className={`font-bold hover:underline cursor-pointer ${
                      isDark ? 'text-white' : 'text-[#0A131A]'
                    }`}
                  >
                    Log In
                  </button>
                </>
              )}
            </p>
          )}

          {view === 'forgot' && (
            <button
              type="button"
              onClick={() => switchView('login')}
              className={`font-bold hover:underline cursor-pointer ${
                isDark ? 'text-white' : 'text-[#0A131A]'
              }`}
            >
              Back to Log In
            </button>
          )}

          {view === 'reset' && (
            <button
              type="button"
              onClick={() => switchView('login')}
              className={`font-bold hover:underline cursor-pointer ${
                isDark ? 'text-white' : 'text-[#0A131A]'
              }`}
            >
              Back to Log In
            </button>
          )}
        </div>
      </main>

      {/* Footer Legal Links */}
      <footer className="pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] text-center shrink-0">
        <div
          className={`inline-flex items-center gap-2 text-xs ${
            isDark ? 'text-white/75' : 'text-slate-600'
          }`}
        >
          <button
            type="button"
            onClick={() => (onOpenInfoPage ? onOpenInfoPage('terms') : setLegalDoc('terms'))}
            className="underline underline-offset-2 hover:opacity-80 cursor-pointer"
          >
            Terms &amp; Conditions
          </button>
          <span aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => (onOpenInfoPage ? onOpenInfoPage('privacy') : setLegalDoc('privacy'))}
            className="underline underline-offset-2 hover:opacity-80 cursor-pointer"
          >
            Privacy Policy
          </button>
        </div>
      </footer>

      {/* Legal Info Sheet */}
      {legalDoc && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#030408]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-title"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-xl border ${
              isDark
                ? 'bg-[#090E1C] border-slate-800 text-white'
                : 'bg-white border-slate-200 text-[#0A131A]'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 id="legal-title" className="font-display text-lg font-bold">
                {legalDoc === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                aria-label="Close legal details"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className={`mt-3 text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {legalDoc === 'terms'
                ? 'LYNQQ connects members with verified professionals, founders, and advisors for knowledge sharing, direct messaging, and 1-on-1 consultations.'
                : 'Your profile details, direct messages, and consultation bookings are kept private and used solely to facilitate mentorship connections on LYNQQ.'}
            </p>
            <button
              type="button"
              onClick={() => setLegalDoc(null)}
              className="mt-5 w-full min-h-[46px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

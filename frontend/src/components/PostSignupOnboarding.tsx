import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  MapPin,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import type {ThemeMode} from '../App';
import {
  allCities,
  getCities,
  getCountries,
  getStates,
  type LocationCities,
  type LocationCountry,
  type LocationState,
} from '../lib/locations';
import {LinkLogo} from './LinkLogo';
import {PWAInstallButton} from './PWAInstallButton';

export interface OnboardingProfile {
  role: string;
  industries: string[];
  topics: string[];
  photoDataUrl: string | null;
  language: string;
  location: string;
}

interface PostSignupOnboardingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToAuth: () => void;
  onComplete: (profile: OnboardingProfile) => Promise<void> | void;
}

const ROLE_OPTIONS = [
  'Student',
  'Entrepreneur / Founder',
  'Working Professional',
  'Freelancer',
  'Job Seeker',
  'Business Owner',
  'Investor',
  'Researcher',
  'Other',
];

const INDUSTRY_OPTIONS = [
  'Technology & AI',
  'Business & Entrepreneurship',
  'Finance & Fintech',
  'Marketing & Sales',
  'Design & Creative',
  'Healthcare',
  'Education',
  'Law',
  'Manufacturing',
  'Management & Operations',
  'Consulting',
  'Media & Entertainment',
  'Agriculture',
  'Other',
];

const TOPIC_OPTIONS = [
  'Startup Validation',
  'Business Strategy',
  'Fundraising',
  'Career Growth',
  'Interview Preparation',
  'Product Development',
  'Artificial Intelligence',
  'Software Development',
  'Marketing',
  'Branding',
  'Freelancing',
  'Networking',
  'Leadership',
  'Investment Knowledge',
  'Product Management',
  'Entrepreneurship',
];

const LANGUAGE_OPTIONS = ['English', 'Hindi', 'Odia', 'Other'];
const TOTAL_STEPS = 6;

export const PostSignupOnboarding: React.FC<PostSignupOnboardingProps> = ({
  theme,
  onToggleTheme,
  onBackToAuth,
  onComplete,
}) => {
  const isDark = theme === 'dark';
  const [step, setStep] = useState<number>(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [role, setRole] = useState<string>('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<string>('English');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [location, setLocation] = useState<string>('');
  const [locationCountries, setLocationCountries] = useState<LocationCountry[]>([]);
  const [locationStates, setLocationStates] = useState<LocationState[]>([]);
  const [locationCities, setLocationCities] = useState<LocationCities>({});
  const [locationCountry, setLocationCountry] = useState('');
  const [locationStateCode, setLocationStateCode] = useState('');
  const [locationCity, setLocationCity] = useState('');
  const [locationCustom, setLocationCustom] = useState(false);
  const [locationError, setLocationError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const toggleMulti = (
    item: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
  ) => {
    setErrorMsg('');
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg('');

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Choose a JPEG, PNG, or WebP image.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Profile photo must be 5 MB or smaller.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    let active = true;
    Promise.all([getCountries(), getStates()])
      .then(([countries, states]) => {
        if (!active) return;
        setLocationCountries(countries);
        setLocationStates(states);
      })
      .catch(() => {
        if (active) {
          setLocationError('Could not load locations. Type your location instead.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const countryStates = locationCountry
    ? locationStates.filter((state) => state.country === locationCountry)
    : [];
  const cityOptions =
    locationCountry && (countryStates.length === 0 || locationStateCode)
      ? locationStateCode
        ? (locationCities[locationStateCode] ?? [])
        : allCities(locationCities)
      : [];

  const handleCountryChange = (code: string) => {
    setLocationCountry(code);
    setLocationStateCode('');
    setLocationCity('');
    setLocationCities({});
    setLocationCustom(false);
    setLocation('');
    setLocationError('');
    if (!code) return;

    getCities(code)
      .then((data) => setLocationCities(data))
      .catch(() => setLocationError('Could not load cities for this country.'));
  };

  const handleStateChange = (code: string) => {
    setLocationStateCode(code);
    setLocationCity('');
    setLocationCustom(false);
    setLocation('');
  };

  const handleCityChange = (city: string) => {
    setLocationCity(city);
    setLocationCustom(false);
    if (!city) {
      setLocation('');
      return;
    }
    const stateName = countryStates.find((state) => state.code === locationStateCode)?.name;
    const countryName =
      locationCountries.find((country) => country.code === locationCountry)?.name ?? '';
    setLocation(
      stateName ? `${city}, ${stateName}, ${countryName}` : `${city}, ${countryName}`,
    );
  };

  const handleCustomLocationChange = (value: string) => {
    setLocationCustom(true);
    setLocation(value);
  };

  const handleBack = () => {
    setErrorMsg('');
    if (step === 1) {
      onBackToAuth();
    } else {
      setStep((prev) => prev - 1);
    }
  };

  const handleNext = () => {
    setErrorMsg('');
    if (step === 2 && !role) {
      setErrorMsg('Please select one option to continue.');
      return;
    }
    if (step === 3 && industries.length === 0) {
      setErrorMsg('Please select at least one industry to continue.');
      return;
    }
    if (step === 4 && topics.length === 0) {
      setErrorMsg('Please select at least one topic to continue.');
      return;
    }
    if (step < TOTAL_STEPS) {
      setStep((prev) => prev + 1);
    }
  };

  const handleFinish = async () => {
    if (submitting) return;

    setErrorMsg('');
    const resolvedLanguage =
      language === 'Other' && customLanguage.trim() ? customLanguage.trim() : language;

    setSubmitting(true);
    try {
      await onComplete({
        role,
        industries,
        topics,
        photoDataUrl,
        language: resolvedLanguage,
        location: location.trim(),
      });
    } catch (error) {
      setErrorMsg(
        error instanceof Error && error.message
          ? error.message
          : 'Could not save your details. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputSurfaceClass = isDark
    ? 'bg-[#12151E]/90 border border-white/[0.1] text-white placeholder:text-white/45 focus:border-[#73EBFF]/65'
    : 'bg-white border border-[#0A131A]/45 text-[#0A131A] placeholder:text-[#0A131A]/55 shadow-xs focus:border-[#0070FF] focus:ring-2 focus:ring-[#0070FF]/15';

  const getPillClass = (selected: boolean) => {
    if (isDark) {
      return selected
        ? 'bg-[#0070FF]/25 border border-[#73EBFF]/85 text-white shadow-[0_0_0_1px_rgba(115,235,255,0.28)]'
        : 'bg-white/[0.07] border border-white/[0.12] text-white/90 hover:bg-white/[0.14] hover:border-white/25';
    }
    return selected
      ? 'bg-[#0070FF]/12 border border-[#0070FF] text-[#0A131A] shadow-[0_0_0_1px_rgba(0,112,255,0.18)]'
      : 'bg-white border border-[#0A131A]/40 text-[#0A131A] hover:bg-slate-50 hover:border-[#0A131A]/75 shadow-xs';
  };

  const primaryCtaClass = `w-full min-h-[48px] sm:min-h-[52px] rounded-full bg-link-cta-gradient text-[#0A131A] font-display text-sm font-semibold hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer ${
    isDark
      ? 'shadow-[0_6px_26px_rgba(115,235,255,0.25)]'
      : 'border border-[#0A131A]/45 shadow-[0_6px_20px_rgba(10,19,26,0.12)]'
  }`;

  const ctaLabel =
    step === 1
      ? 'Get Started'
      : step === 5
        ? 'Finish Setup'
        : step === 6
          ? 'Explore LINK'
          : 'Continue';

  return (
    <div
      className={`h-[100dvh] w-full flex flex-col overflow-hidden transition-colors duration-200 ${
        isDark ? 'bg-link-hero-dark text-white' : 'bg-link-hero-light text-[#0A131A]'
      }`}
    >
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-6 pt-3.5 sm:pt-5 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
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

      {/* Clean Minimal Progress Bar */}
      <div className="w-full max-w-[420px] mx-auto px-6 pt-3 sm:pt-4 shrink-0">
        <div
          className="grid grid-cols-6 gap-1.5"
          role="progressbar"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
          aria-label={`Step ${step} of ${TOTAL_STEPS}`}
        >
          {Array.from({length: TOTAL_STEPS}, (_, idx) => {
            const filled = idx < step;
            return (
              <span
                key={idx}
                className={`h-1 rounded-full transition-all duration-200 ${
                  filled
                    ? 'bg-link-cta-gradient'
                    : isDark
                      ? 'bg-white/15'
                      : 'bg-[#0A131A]/15'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Main Centered Content Stage (internally scrollable on ultra-short viewports so CTA stays pinned) */}
      <main className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-2 sm:py-4 w-full max-w-[460px] mx-auto flex flex-col">
        <div className="my-auto w-full flex flex-col items-center">
        {/* SCREEN 1 — Welcome to LINK */}
        {step === 1 && (
          <div className="w-full flex flex-col items-center text-center">
            <div className="flex items-center justify-center mb-8">
              <LinkLogo
                className={`h-8 sm:h-9 w-auto ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              />
            </div>

            <h1
              className={`font-display text-[2rem] sm:text-[2.25rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                isDark ? 'text-white' : 'text-[#0A131A]'
              }`}
            >
              Welcome to LINK.
            </h1>

            <p
              className={`mt-2.5 text-sm sm:text-base font-medium ${
                isDark ? 'text-white/90' : 'text-[#0A131A]/90'
              }`}
            >
              Let&apos;s personalize your experience.
            </p>

            <p
              className={`mt-3 text-xs sm:text-sm leading-relaxed max-w-[330px] ${
                isDark ? 'text-white/70' : 'text-[#0A131A]/75'
              }`}
            >
              Discover professionals, explore ideas and connect with people who can help you move forward.
            </p>
          </div>
        )}

        {/* SCREEN 2 — Tell Us About Yourself */}
        {step === 2 && (
          <div className="w-full">
            <div className="text-center mb-5 sm:mb-7">
              <h1
                className={`font-display text-[1.5rem] sm:text-[1.95rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                What best describes you?
              </h1>
              <p
                className={`mt-1.5 text-xs sm:text-sm leading-relaxed ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                This helps us personalize your LINK experience.
              </p>
            </div>

            <div
              className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5"
              role="radiogroup"
              aria-label="What best describes you"
            >
              {ROLE_OPTIONS.map((option) => {
                const selected = role === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setRole(option);
                      setErrorMsg('');
                    }}
                    className={`min-h-[38px] sm:min-h-[42px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-[12.5px] sm:text-[13px] font-medium transition-all cursor-pointer ${getPillClass(
                      selected,
                    )}`}
                  >
                    <span>{option}</span>
                    {selected && (
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SCREEN 3 — Choose Your Interests */}
        {step === 3 && (
          <div className="w-full">
            <div className="text-center mb-4 sm:mb-6">
              <h1
                className={`font-display text-[1.45rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                What are you interested in?
              </h1>
              <p
                className={`mt-1.5 text-xs sm:text-sm leading-relaxed ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                Choose the industries you&apos;d like to explore.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              {INDUSTRY_OPTIONS.map((option) => {
                const selected = industries.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMulti(option, industries, setIndustries)}
                    className={`min-h-[36px] sm:min-h-[40px] px-3 sm:px-3.5 py-1 rounded-full inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium transition-all cursor-pointer ${getPillClass(
                      selected,
                    )}`}
                  >
                    <span>{option}</span>
                    {selected && (
                      <Check
                        className={`w-3 h-3 shrink-0 ${
                          isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SCREEN 4 — Topics You Want to Explore */}
        {step === 4 && (
          <div className="w-full">
            <div className="text-center mb-4 sm:mb-6">
              <h1
                className={`font-display text-[1.4rem] sm:text-[1.85rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                What would you like to learn or explore?
              </h1>
              <p
                className={`mt-1.5 text-xs sm:text-sm leading-relaxed ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                Select topics that matter to you.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              {TOPIC_OPTIONS.map((option) => {
                const selected = topics.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMulti(option, topics, setTopics)}
                    className={`min-h-[35px] sm:min-h-[40px] px-3 sm:px-3.5 py-1 rounded-full inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium transition-all cursor-pointer ${getPillClass(
                      selected,
                    )}`}
                  >
                    <span>{option}</span>
                    {selected && (
                      <Check
                        className={`w-3 h-3 shrink-0 ${
                          isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SCREEN 5 — Personal Preferences */}
        {step === 5 && (
          <div className="w-full max-w-[400px] mx-auto">
            <div className="text-center mb-4 sm:mb-6">
              <h1
                className={`font-display text-[1.55rem] sm:text-[1.95rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                A few final details.
              </h1>
              <p
                className={`mt-1.5 text-xs sm:text-sm leading-relaxed ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                Customize your experience on LINK.
              </p>
            </div>

            <div className="space-y-3.5 sm:space-y-4">
              {/* Optional Profile Photo Upload */}
              <div className="flex flex-col items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                  aria-label="Upload profile photo"
                />
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center overflow-hidden transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#12151E]/90 border border-white/20 text-white/80 hover:border-[#73EBFF]'
                        : 'bg-white border border-[#0A131A]/45 text-[#0A131A] hover:border-[#0070FF] shadow-xs'
                    }`}
                  >
                    {photoDataUrl ? (
                      <img
                        src={photoDataUrl}
                        alt="Profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                    )}
                  </button>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(null)}
                      aria-label="Remove profile photo"
                      className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                        isDark
                          ? 'bg-[#12151E] border border-white/25 text-white hover:bg-rose-500/80'
                          : 'bg-white border border-[#0A131A]/45 text-[#0A131A] hover:bg-rose-50'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`text-xs font-semibold hover:underline cursor-pointer ${
                    isDark ? 'text-white/80' : 'text-[#0A131A]'
                  }`}
                >
                  {photoDataUrl ? 'Change photo (optional)' : 'Add profile photo (optional)'}
                </button>
              </div>

              {/* Preferred Language */}
              <div>
                <span
                  className={`block text-xs font-semibold mb-1.5 ${
                    isDark ? 'text-white/80' : 'text-[#0A131A]'
                  }`}
                >
                  Preferred language
                </span>
                <div
                  className="grid grid-cols-4 gap-2"
                  role="radiogroup"
                  aria-label="Preferred language"
                >
                  {LANGUAGE_OPTIONS.map((lang) => {
                    const selected = language === lang;
                    return (
                      <button
                        key={lang}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setLanguage(lang)}
                        className={`min-h-[40px] sm:min-h-[44px] px-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${getPillClass(
                          selected,
                        )}`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>

                {language === 'Other' && (
                  <div className="mt-2">
                    <label htmlFor="custom-language" className="sr-only">
                      Specify preferred language
                    </label>
                    <input
                      id="custom-language"
                      type="text"
                      value={customLanguage}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      placeholder="Enter preferred language"
                      className={`w-full min-h-[46px] sm:min-h-[50px] px-5 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                  </div>
                )}
              </div>

              {/* Optional Location */}
              <div>
                <label
                  htmlFor="onboarding-location-country"
                  className={`block text-xs font-semibold mb-1.5 ${
                    isDark ? 'text-white/80' : 'text-[#0A131A]'
                  }`}
                >
                  Location (optional)
                </label>

                {locationCustom ? (
                  <div className="relative">
                    <MapPin
                      className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 ${
                        isDark ? 'text-white/45' : 'text-[#0A131A]/50'
                      }`}
                      aria-hidden="true"
                    />
                    <input
                      id="onboarding-location"
                      type="text"
                      value={location}
                      onChange={(e) => handleCustomLocationChange(e.target.value)}
                      placeholder="City, State, Country"
                      className={`w-full min-h-[46px] sm:min-h-[50px] pl-11 pr-5 rounded-full text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <select
                        id="onboarding-location-country"
                        value={locationCountry}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className={`w-full min-h-[46px] sm:min-h-[50px] pl-5 pr-10 rounded-full text-sm appearance-none focus:outline-none transition-colors cursor-pointer ${inputSurfaceClass}`}
                      >
                        <option value="">Select country</option>
                        {locationCountries.map((country) => (
                          <option key={country.code} value={country.code}>
                            {country.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className={`w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none ${
                          isDark ? 'text-white/45' : 'text-[#0A131A]/50'
                        }`}
                        aria-hidden="true"
                      />
                    </div>

                    {locationCountry && (
                      <div className="relative">
                        <select
                          id="onboarding-location-state"
                          value={locationStateCode}
                          onChange={(e) => handleStateChange(e.target.value)}
                          disabled={countryStates.length === 0}
                          className={`w-full min-h-[46px] sm:min-h-[50px] pl-5 pr-10 rounded-full text-sm appearance-none focus:outline-none transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${inputSurfaceClass}`}
                        >
                          <option value="">
                            {countryStates.length === 0
                              ? 'No states listed'
                              : 'Select state / region'}
                          </option>
                          {countryStates.map((state) => (
                            <option key={state.id} value={state.code}>
                              {state.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className={`w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none ${
                            isDark ? 'text-white/45' : 'text-[#0A131A]/50'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    )}

                    {locationCountry && (countryStates.length === 0 || locationStateCode) && (
                      <div className="relative">
                        <select
                          id="onboarding-location-city"
                          value={locationCity}
                          onChange={(e) => handleCityChange(e.target.value)}
                          className={`w-full min-h-[46px] sm:min-h-[50px] pl-5 pr-10 rounded-full text-sm appearance-none focus:outline-none transition-colors cursor-pointer ${inputSurfaceClass}`}
                        >
                          <option value="">Select city</option>
                          {cityOptions.map((city) => (
                            <option key={city} value={city}>
                              {city}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className={`w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none ${
                            isDark ? 'text-white/45' : 'text-[#0A131A]/50'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setLocationCustom((current) => !current);
                      setLocation('');
                      setLocationError('');
                    }}
                    className={`text-[11px] font-semibold underline underline-offset-2 cursor-pointer ${
                      isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                    }`}
                  >
                    {locationCustom ? 'Select from list' : 'Type instead'}
                  </button>
                  {location && (
                    <span
                      className={`text-[11px] truncate max-w-[65%] ${
                        isDark ? 'text-white/60' : 'text-[#0A131A]/60'
                      }`}
                    >
                      Saved: {location}
                    </span>
                  )}
                </div>

                {locationError && (
                  <p
                    role="alert"
                    className={`mt-1 text-[11px] ${
                      isDark ? 'text-rose-300' : 'text-rose-600'
                    }`}
                  >
                    {locationError}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 6 — Onboarding Completed */}
        {step === 6 && (
          <div className="w-full flex flex-col items-center text-center max-w-[380px] mx-auto">
            <div className="flex items-center justify-center mb-8">
              <LinkLogo
                className={`h-6 sm:h-7 w-auto ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              />
            </div>

            <div className="relative w-20 h-20 flex items-center justify-center mb-7">
              <span
                className={`absolute inset-0 rounded-full border ${
                  isDark ? 'border-[#73EBFF]/40 bg-[#0070FF]/15' : 'border-[#0070FF]/35 bg-[#0070FF]/10'
                }`}
                aria-hidden="true"
              />
              <div
                className={`w-14 h-14 rounded-full bg-link-cta-gradient text-[#0A131A] flex items-center justify-center ${
                  isDark
                    ? 'shadow-[0_6px_26px_rgba(115,235,255,0.3)]'
                    : 'border border-[#0A131A]/40 shadow-[0_6px_18px_rgba(10,19,26,0.12)]'
                }`}
              >
                <Check className="w-6 h-6 stroke-[2.5]" aria-hidden="true" />
              </div>
            </div>

            <h1
              className={`font-display text-[2rem] sm:text-[2.25rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                isDark ? 'text-white' : 'text-[#0A131A]'
              }`}
            >
              You&apos;re all set!
            </h1>

            <p
              className={`mt-2 text-sm sm:text-base font-medium ${
                isDark ? 'text-white/90' : 'text-[#0A131A]/90'
              }`}
            >
              Your LINK experience is ready.
            </p>

            <p
              className={`mt-3 text-xs sm:text-sm leading-relaxed max-w-[330px] ${
                isDark ? 'text-white/70' : 'text-[#0A131A]/75'
              }`}
            >
              Explore insights, discover professionals and find the connections that help you grow.
            </p>
          </div>
        )}

        {/* Inline Validation Prompt */}
        {errorMsg && (
          <p
            role="alert"
            className={`mt-3 text-xs font-medium text-center ${
              isDark ? 'text-rose-300' : 'text-rose-600'
            }`}
          >
            {errorMsg}
          </p>
        )}
        </div>
      </main>

      {/* Anchored Bottom CTA Area */}
      <footer className="w-full max-w-[420px] mx-auto px-5 sm:px-6 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shrink-0">
        <button
          type="button"
          onClick={step === 6 ? handleFinish : handleNext}
          disabled={submitting}
          aria-busy={submitting}
          className={`${primaryCtaClass} ${submitting ? 'opacity-70 cursor-wait' : ''}`}
        >
          {step === 6 && submitting ? 'Saving…' : ctaLabel}
        </button>
      </footer>
    </div>
  );
};

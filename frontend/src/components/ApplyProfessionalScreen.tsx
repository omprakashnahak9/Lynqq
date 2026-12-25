import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Clock,
  FileCheck2,
  FileText,
  Globe,
  Loader2,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {ThemeMode} from '../App';
import {ApiError, api} from '../lib/api';
import type {Sector} from '../data/lynqqCatalog';
import {LynqqLogo} from './LynqqLogo';

export type DocumentSlotId = 'gov_id' | 'role_proof' | 'certifications';

export interface UploadedApplicationDocument {
  id: DocumentSlotId;
  label: string;
  required: boolean;
  fileName: string;
  fileSize: string;
}

export interface ProfessionalApplication {
  roleTitle: string;
  company: string;
  headlineRole: string;
  sector: Sector;
  experienceYears: string;
  hourlyRate: number;
  perMinuteRatePaise?: number;
  perMinuteRate?: number;
  expertise: string[];
  availabilitySlots: string[];
  portfolioUrl: string;
  pitch: string;
  documents: UploadedApplicationDocument[];
  status: 'Pending Approval' | 'Approved' | 'Rejected';
  submittedAt: string;
}

interface ApplyProfessionalScreenProps {
  isOpen: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  userName: string;
  defaultRole: string;
  existingApplication: ProfessionalApplication | null;
  onSubmit: (
    application: ProfessionalApplication,
    documentFiles: Partial<Record<DocumentSlotId, File>>,
  ) => Promise<void>;
  onWithdraw: () => Promise<void>;
  applicationError?: string | null;
  onClose: () => void;
}

interface DocumentRequirement {
  id: DocumentSlotId;
  label: string;
  description: string;
  required: boolean;
}

const SECTORS: Sector[] = ['Product & AI', 'Venture', 'Design', 'Growth'];

const EXPERIENCE_OPTIONS = ['3–5 years', '5–8 years', '8–12 years', '12+ years'];

const RATE_PRESETS = [2, 3, 5, 8];

/** Proof-of-role document types — applicant picks the one that fits their situation. */
const ROLE_PROOF_TYPES = [
  'Employment Letter',
  'Payslip (last 3 months)',
  'Incorporation Certificate',
  'Degree / Certificate',
  'Professional License',
  'Work Sample / Portfolio',
] as const;

const DOCUMENT_REQUIREMENTS: DocumentRequirement[] = [
  {
    id: 'gov_id',
    label: 'Government-Issued ID',
    description: 'PAN Card, Passport, or Driver’s License · PDF, JPG, PNG (max 10 MB)',
    required: true,
  },
  {
    id: 'role_proof',
    label: 'Proof of Role or Experience',
    description: 'Pick the type that fits you, then upload it · PDF, JPG, PNG',
    required: true,
  },
];

const SECTOR_EXPERTISE_SUGGESTIONS: Record<Sector, string[]> = {
  'Product & AI': [
    'Product Strategy',
    'AI Product Architecture',
    'Pricing & Packaging',
    'Roadmap Prioritization',
    '0-to-1 Launches',
    'PLG Onboarding',
  ],
  Venture: [
    'Seed Fundraising',
    'Pitch Deck Review',
    'Investor Narrative',
    'Unit Economics',
    'Term Sheet Prep',
    'Founder Coaching',
  ],
  Design: [
    'Design Systems',
    'UX Critique',
    'B2B Activation Flows',
    'Brand Positioning',
    'User Research',
    'Design Leadership',
  ],
  Growth: [
    'Outbound GTM',
    'ICP & Positioning',
    'Retention & Lifecycle',
    'Enterprise Sales',
    'Content Distribution',
    'Paid Acquisition',
  ],
};

const FORM_STEPS = 6;
const STATUS_STEP = 7;
/** Resume upload + OCR pre-fill, shown after the intro (step 1) CTA. */
const RESUME_STEP = 8;

interface ResumeExtractedFields {
  roleTitle: string | null;
  company: string | null;
  sector: Sector | null;
  experienceYears: string | null;
  expertise: string[];
  portfolioUrl: string | null;
  pitch: string | null;
}

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const PORTFOLIO_URL_ERROR =
  'Enter a full URL starting with http:// or https:// (for example, https://linkedin.com/in/you).';

function isValidHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function describeApplicationError(error: unknown): string {
  if (error instanceof ApiError) {
    const details = error.details;
    if (details) {
      const first = Object.values(details).find(
        (value): value is string => typeof value === 'string' && value.trim().length > 0,
      );
      if (first) return first;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Could not submit your application.';
}

export const ApplyProfessionalScreen: React.FC<ApplyProfessionalScreenProps> = ({
  isOpen,
  theme,
  onToggleTheme,
  userName,
  defaultRole,
  existingApplication,
  onSubmit,
  onWithdraw,
  applicationError,
  onClose,
}) => {
  const isDark = theme === 'dark';

  const [step, setStep] = useState<number>(existingApplication ? STATUS_STEP : 1);
  const [roleTitle, setRoleTitle] = useState<string>(
    existingApplication?.roleTitle || defaultRole || '',
  );
  const [company, setCompany] = useState<string>(existingApplication?.company || '');
  const [sector, setSector] = useState<Sector>(existingApplication?.sector || 'Product & AI');
  const [experienceYears, setExperienceYears] = useState<string>(
    existingApplication?.experienceYears || '5–8 years',
  );
  const [perMinuteRate, setPerMinuteRate] = useState<string>(() => {
    const existing =
      existingApplication?.perMinuteRate ??
      (existingApplication?.perMinuteRatePaise
        ? existingApplication.perMinuteRatePaise / 100
        : existingApplication?.hourlyRate
          ? Number((existingApplication.hourlyRate / 60).toFixed(2))
          : 3);
    return String(existing);
  });
  const [expertise, setExpertise] = useState<string[]>(
    existingApplication?.expertise || [],
  );
  const [customTopic, setCustomTopic] = useState<string>('');
  const [portfolioUrl, setPortfolioUrl] = useState<string>(
    existingApplication?.portfolioUrl || '',
  );
  const [pitch, setPitch] = useState<string>(existingApplication?.pitch || '');
  const [documentsMap, setDocumentsMap] = useState<
    Partial<Record<DocumentSlotId, UploadedApplicationDocument>>
  >(() => {
    const initial: Partial<Record<DocumentSlotId, UploadedApplicationDocument>> = {};
    existingApplication?.documents?.forEach((doc) => {
      initial[doc.id] = doc;
    });
    return initial;
  });
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);
  const [resumeExtracting, setResumeExtracting] = useState(false);
  const [resumeFilledFields, setResumeFilledFields] = useState<string[]>([]);
  const resumeInputRef = useRef<HTMLInputElement | null>(null);
  const [roleProofType, setRoleProofType] = useState<(typeof ROLE_PROOF_TYPES)[number]>(
    ROLE_PROOF_TYPES[0],
  );

  const fileInputRefs = useRef<Partial<Record<DocumentSlotId, HTMLInputElement | null>>>({});
  const documentFiles = useRef<Partial<Record<DocumentSlotId, File>>>({});

  // Sync view when reopened
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (existingApplication) {
      setRoleTitle(existingApplication.roleTitle);
      setCompany(existingApplication.company);
      setSector(existingApplication.sector);
      setExperienceYears(existingApplication.experienceYears);
      setPerMinuteRate(
        String(
          existingApplication.perMinuteRate ??
            (existingApplication.perMinuteRatePaise
              ? existingApplication.perMinuteRatePaise / 100
              : Number((existingApplication.hourlyRate / 60).toFixed(2))),
        ),
      );
      setExpertise(existingApplication.expertise);
      setPortfolioUrl(existingApplication.portfolioUrl);
      setPitch(existingApplication.pitch);
      const nextDocs: Partial<Record<DocumentSlotId, UploadedApplicationDocument>> = {};
      existingApplication.documents?.forEach((doc) => {
        nextDocs[doc.id] = doc;
      });
      setDocumentsMap(nextDocs);
      setStep(STATUS_STEP);
    } else {
      setRoleTitle((prev) => prev || defaultRole || '');
      setResumeFileName(null);
      setResumeFilledFields([]);
      setResumeExtracting(false);
      setStep(1);
    }
  }, [isOpen, existingApplication, defaultRole]);

  useEffect(() => {
    if (isOpen && applicationError) setErrorMsg(applicationError);
  }, [applicationError, isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const suggestedTopics = useMemo(() => {
    const base = SECTOR_EXPERTISE_SUGGESTIONS[sector];
    const extras = expertise.filter((item) => !base.includes(item));
    return [...base, ...extras];
  }, [sector, expertise]);

  const attachedDocuments = useMemo(
    () =>
      DOCUMENT_REQUIREMENTS.map((req) => documentsMap[req.id]).filter(
        (doc): doc is UploadedApplicationDocument => Boolean(doc),
      ),
    [documentsMap],
  );

  const portfolioUrlError = useMemo(
    () => (isValidHttpUrl(portfolioUrl.trim()) ? '' : PORTFOLIO_URL_ERROR),
    [portfolioUrl],
  );

  if (!isOpen) return null;

  const parsedRate = Number(perMinuteRate);
  const perMinuteRatePaise =
    Number.isFinite(parsedRate) && parsedRate > 0 ? Math.round(parsedRate * 100) : 0;
  const hourlyEstimate =
    perMinuteRatePaise > 0 ? Math.round((perMinuteRatePaise / 100) * 60) : 0;

  const formattedHeadline = company.trim()
    ? `${roleTitle.trim()} · ${company.trim()}`
    : roleTitle.trim();

  const toggleExpertise = (topic: string) => {
    setErrorMsg('');
    setExpertise((prev) =>
      prev.includes(topic) ? prev.filter((item) => item !== topic) : [...prev, topic],
    );
  };

  const handleAddCustomTopic = () => {
    const trimmed = customTopic.trim();
    if (!trimmed) return;
    if (!expertise.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
      setExpertise((prev) => [...prev, trimmed]);
    }
    setCustomTopic('');
    setErrorMsg('');
  };

  const handleDocumentSelected = (
    req: DocumentRequirement,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(`"${file.name}" exceeds the 10 MB limit. Please upload a smaller file.`);
      event.target.value = '';
      return;
    }
    documentFiles.current[req.id] = file;
    setDocumentsMap((prev) => ({
      ...prev,
      [req.id]: {
        id: req.id,
        // Record which proof type was supplied so reviewers see it as-is.
        label: req.id === 'role_proof' ? `Proof of Role — ${roleProofType}` : req.label,
        required: req.required,
        fileName: file.name,
        fileSize: formatFileSize(file.size),
      },
    }));
    event.target.value = '';
  };

  const handleRemoveDocument = (slotId: DocumentSlotId) => {
    setErrorMsg('');
    delete documentFiles.current[slotId];
    setDocumentsMap((prev) => {
      const copy = {...prev};
      delete copy[slotId];
      return copy;
    });
  };

  const handleResumeSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(`"${file.name}" exceeds the 10 MB limit. Please upload a smaller resume.`);
      return;
    }
    setResumeFileName(file.name);
    setResumeFilledFields([]);
    setResumeExtracting(true);
    try {
      const form = new FormData();
      form.append('resume', file);
      const { fields } = await api.post<{ fields: ResumeExtractedFields }>(
        '/applications/resume/extract',
        form,
      );
      const filled: string[] = [];
      if (fields.roleTitle) { setRoleTitle(fields.roleTitle); filled.push('role'); }
      if (fields.company) { setCompany(fields.company); filled.push('company'); }
      if (fields.sector && SECTORS.includes(fields.sector)) { setSector(fields.sector); filled.push('sector'); }
      if (fields.experienceYears && EXPERIENCE_OPTIONS.includes(fields.experienceYears)) {
        setExperienceYears(fields.experienceYears);
        filled.push('experience');
      }
      if (fields.expertise.length > 0) {
        setExpertise((prev) => {
          const merged = [...prev];
          for (const topic of fields.expertise) {
            if (!merged.some((item) => item.toLowerCase() === topic.toLowerCase())) merged.push(topic);
          }
          return merged.slice(0, 12);
        });
        filled.push('expertise');
      }
      if (fields.portfolioUrl && isValidHttpUrl(fields.portfolioUrl)) {
        setPortfolioUrl(fields.portfolioUrl);
        filled.push('portfolio');
      }
      if (fields.pitch) { setPitch(fields.pitch); filled.push('pitch'); }
      setResumeFilledFields(filled);
      if (filled.length === 0) {
        setErrorMsg('We could not read details from this resume. Please fill the form manually.');
      } else {
        // Straight into the form with everything pre-filled (brief pause
        // so the user sees the "auto-filled" confirmation first).
        window.setTimeout(() => setStep(2), 900);
      }
    } catch (error) {
      setErrorMsg(
        error instanceof Error && error.message
          ? error.message
          : 'Could not read this resume. Please fill the form manually.',
      );
    } finally {
      setResumeExtracting(false);
    }
  };

  const handleBack = () => {
    setErrorMsg('');
    if (step === RESUME_STEP) {
      setStep(1);
    } else if (step === 1 || step === STATUS_STEP) {
      onClose();
    } else {
      setStep((prev) => prev - 1);
    }
  };

  const handleNext = () => {
    setErrorMsg('');
    if (step === 1) {
      setStep(RESUME_STEP);
      return;
    }
    if (step === RESUME_STEP) {
      if (resumeExtracting) return;
      // No upload yet: don't silently skip extraction — the user must
      // either upload a resume or explicitly choose the Skip link.
      if (resumeFilledFields.length === 0) {
        setErrorMsg('Please upload your resume to auto-fill the form, or tap "Skip — fill the form manually".');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!roleTitle.trim()) {
        setErrorMsg('Please enter your current role or title to continue.');
        return;
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (expertise.length === 0) {
        setErrorMsg('Select at least one expertise area to continue.');
        return;
      }
      if (!Number.isFinite(parsedRate) || parsedRate < 1) {
        setErrorMsg('Enter a per-minute charge of at least Rs 1.');
        return;
      }
      setStep(4);
      return;
    }
    if (step === 4) {
      if (portfolioUrlError) {
        setErrorMsg(portfolioUrlError);
        return;
      }
      if (pitch.trim().length < 20) {
        setErrorMsg('Please write at least 20 characters describing how you mentor clients.');
        return;
      }
      setStep(5);
      return;
    }
    if (step === 5) {
      const missingRequired = DOCUMENT_REQUIREMENTS.filter(
        (req) => req.required && !documentsMap[req.id],
      );
      if (missingRequired.length > 0) {
        setErrorMsg(
          `Please upload required verification documents: ${missingRequired
            .map((item) => item.label)
            .join(' and ')}.`,
        );
        return;
      }
      setStep(6);
    }
  };

  const handleSubmitApplication = async () => {
    setErrorMsg('');
    if (portfolioUrlError) {
      setErrorMsg(portfolioUrlError);
      setStep(4);
      return;
    }
    const application: ProfessionalApplication = {
      roleTitle: roleTitle.trim(),
      company: company.trim(),
      headlineRole: formattedHeadline,
      sector,
      experienceYears,
      hourlyRate: hourlyEstimate,
      perMinuteRatePaise,
      perMinuteRate: Number((perMinuteRatePaise / 100).toFixed(2)),
      expertise,
      availabilitySlots: [] as string[],
      portfolioUrl: portfolioUrl.trim(),
      pitch: pitch.trim(),
      documents: attachedDocuments,
      status: 'Pending Approval',
      submittedAt: 'Just now',
    };
    setIsSaving(true);
    try {
      await onSubmit(application, { ...documentFiles.current });
      setStep(STATUS_STEP);
    } catch (error) {
      setErrorMsg(describeApplicationError(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleWithdrawAndEdit = async () => {
    setErrorMsg('');
    setIsSaving(true);
    try {
      await onWithdraw();
      documentFiles.current = {};
      setDocumentsMap({});
      setStep(2);
    } catch (error) {
      setErrorMsg(describeApplicationError(error));
    } finally {
      setIsSaving(false);
    }
  };

  const inputSurfaceClass = isDark
    ? 'bg-[#12151E]/90 border border-white/[0.12] text-white placeholder:text-white/40 focus:border-[#73EBFF]/65'
    : 'bg-white border border-[#0A131A]/35 text-[#0A131A] placeholder:text-[#0A131A]/45 shadow-xs focus:border-[#0070FF] focus:ring-2 focus:ring-[#0070FF]/15';

  const getOptionButtonClass = (selected: boolean) => {
    if (isDark) {
      return selected
        ? 'bg-[#0070FF]/25 border border-[#73EBFF]/85 text-white shadow-[0_0_0_1px_rgba(115,235,255,0.28)]'
        : 'bg-white/[0.07] border border-white/[0.12] text-white/90 hover:bg-white/[0.13] hover:border-white/25';
    }
    return selected
      ? 'bg-[#0070FF]/12 border border-[#0070FF] text-[#0A131A] shadow-[0_0_0_1px_rgba(0,112,255,0.18)]'
      : 'bg-white border border-[#0A131A]/30 text-[#0A131A] hover:bg-slate-50 hover:border-[#0A131A]/65 shadow-xs';
  };

  const primaryCtaClass = `w-full min-h-[48px] sm:min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-sm font-semibold hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer ${
    isDark
      ? 'shadow-[0_6px_26px_rgba(115,235,255,0.25)]'
      : 'border border-[#0A131A]/45 shadow-[0_6px_20px_rgba(10,19,26,0.12)]'
  }`;

  const ctaLabel =
    step === RESUME_STEP
      ? resumeExtracting
        ? 'Reading your resume...'
        : resumeFilledFields.length > 0
          ? 'Continue to Application'
          : 'Upload Resume to Continue'
      : step === 1
      ? 'Start Application'
      : step === 5
        ? 'Review Application'
        : step === 6
          ? 'Submit for Approval'
          : step === STATUS_STEP
            ? 'Back to Profile'
            : 'Continue';

  const statusDocs = existingApplication?.documents || attachedDocuments;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Apply as a Professional"
      className={`safe-top fixed inset-0 z-[60] w-full flex flex-col overflow-hidden transition-colors duration-200 ${
        isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
      }`}
    >
      {/* Top Bar */}
      <header className="w-full max-w-4xl mx-auto px-5 sm:px-6 pt-3.5 sm:pt-5 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={handleBack}
          aria-label={step === 1 || step === STATUS_STEP ? 'Back to profile' : 'Previous step'}
          className={`min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isDark
              ? 'text-white/85 hover:text-white hover:bg-white/10'
              : 'bg-white/90 border border-[#0A131A]/35 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/65 shadow-xs'
          }`}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{step === 1 || step === STATUS_STEP ? 'Profile' : 'Back'}</span>
        </button>

        <div className="flex items-center gap-2.5 shrink-0">
          {step <= FORM_STEPS && (
            <span
              className={`text-xs font-semibold tabular-nums ${
                isDark ? 'text-white/65' : 'text-[#0A131A]/65'
              }`}
            >
              Step {step} of {FORM_STEPS}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDark
                ? 'bg-white/12 text-white hover:bg-white/20'
                : 'bg-white/90 border border-[#0A131A]/35 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/65 shadow-xs'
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

      {/* Progress Bar for Steps 1–6 */}
      {step <= FORM_STEPS && (
        <div className="w-full max-w-[460px] mx-auto px-6 pt-3 sm:pt-4 shrink-0">
          <div
            className="grid grid-cols-6 gap-1.5"
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={FORM_STEPS}
            aria-label={`Application step ${step} of ${FORM_STEPS}`}
          >
            {Array.from({length: FORM_STEPS}, (_, idx) => {
              const filled = idx < step;
              return (
                <span
                  key={idx}
                  className={`h-1 rounded-full transition-all duration-200 ${
                    filled
                      ? 'bg-lynqq-cta-gradient'
                      : isDark
                        ? 'bg-white/15'
                        : 'bg-[#0A131A]/15'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Main Scrollable Stage */}
      <main className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 w-full max-w-[500px] mx-auto flex flex-col">
        <div className="my-auto w-full flex flex-col">
          {/* SCREEN 1 — Overview */}
          {step === 1 && (
            <div className="w-full flex flex-col items-center text-center">
              <div className="mb-6">
                <LynqqLogo
                  className={`h-7 sm:h-8 w-auto ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                />
              </div>

              <div className="relative w-16 h-16 flex items-center justify-center mb-5">
                <span
                  className={`absolute inset-0 rounded-full border ${
                    isDark
                      ? 'border-[#73EBFF]/40 bg-[#0070FF]/15'
                      : 'border-[#0070FF]/30 bg-[#0070FF]/10'
                  }`}
                  aria-hidden="true"
                />
                <div
                  className={`w-12 h-12 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center ${
                    isDark ? 'shadow-[0_6px_22px_rgba(115,235,255,0.28)]' : 'border border-[#0A131A]/35'
                  }`}
                >
                  <BadgeCheck className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>

              <h1
                className={`font-display text-[1.75rem] sm:text-[2.1rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                Become a Verified Mentor.
              </h1>

              <p
                className={`mt-2.5 text-sm leading-relaxed max-w-[360px] ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                Apply to host 1-on-1 consultations, publish high-signal insights, and receive payouts in Rs via LYNQQ Wallet.
              </p>

              <div
                className={`mt-7 w-full rounded-3xl border text-left divide-y ${
                  isDark
                    ? 'border-white/[0.12] bg-[#0B1020]/75 divide-white/[0.08]'
                    : 'border-[#0A131A]/15 bg-white/90 divide-[#0A131A]/10 shadow-xs'
                }`}
              >
                <div className="p-4 flex items-start gap-3.5">
                  <span
                    className={`font-display text-xs font-bold tabular-nums mt-0.5 ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    01
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Role &amp; Primary Sector</p>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-white/65' : 'text-[#0A131A]/65'}`}>
                      Share your current leadership role, company, and years of experience.
                    </p>
                  </div>
                </div>
                <div className="p-4 flex items-start gap-3.5">
                  <span
                    className={`font-display text-xs font-bold tabular-nums mt-0.5 ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    02
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Expertise, Rate &amp; Availability</p>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-white/65' : 'text-[#0A131A]/65'}`}>
                      Pick your advisory topics, set your per-minute charge, and choose call windows.
                    </p>
                  </div>
                </div>
                <div className="p-4 flex items-start gap-3.5">
                  <span
                    className={`font-display text-xs font-bold tabular-nums mt-0.5 ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    03
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Required Verification Documents</p>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-white/65' : 'text-[#0A131A]/65'}`}>
                      Upload your government ID, proof of role, and advisory pitch for review.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* RESUME — Upload & auto-fill (OCR) */}
          {step === RESUME_STEP && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Upload your resume.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  We will read it and auto-fill the application for you — you can review and edit everything.
                </p>
              </div>

              <input
                ref={resumeInputRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => void handleResumeSelected(event)}
              />
              <button
                type="button"
                onClick={() => resumeInputRef.current?.click()}
                disabled={resumeExtracting}
                className={`w-full rounded-3xl border border-dashed p-6 text-center transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  isDark
                    ? 'border-white/25 bg-white/[0.04] hover:bg-white/[0.08]'
                    : 'border-[#0A131A]/30 bg-white/80 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full ${
                    isDark ? 'bg-white/10 text-white' : 'bg-[#0070FF]/10 text-[#0070FF]'
                  }`}
                >
                  {resumeExtracting ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-5 h-5" aria-hidden="true" />
                  )}
                </span>
                <span className="block text-sm font-semibold">
                  {resumeExtracting
                    ? 'Reading your resume...'
                    : resumeFileName
                      ? resumeFileName
                      : 'Choose resume file'}
                </span>
                <span
                  className={`mt-1 block text-xs ${isDark ? 'text-white/60' : 'text-slate-500'}`}
                >
                  PDF, JPG, PNG or WebP · max 10 MB · read only, never stored
                </span>
              </button>

              {resumeFilledFields.length > 0 && (
                <div
                  className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                    isDark
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                      : 'border-emerald-600/25 bg-emerald-50 text-emerald-700'
                  }`}
                  role="status"
                >
                  <span className="font-semibold">Resume read successfully.</span> Auto-filled:{' '}
                  {resumeFilledFields.join(', ')}. Please review on the next pages before submitting.
                </div>
              )}

              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={resumeExtracting}
                className={`w-full text-center text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50 ${
                  isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                }`}
              >
                Skip — fill the form manually
              </button>
            </div>
          )}

          {/* SCREEN 2 — Role & Sector */}
          {step === 2 && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Your professional background.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  Applicants applying as {userName} are reviewed on track record and sector fit.
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="apply-role-title"
                      className={`block text-xs font-semibold mb-1.5 ${
                        isDark ? 'text-white/80' : 'text-[#0A131A]'
                      }`}
                    >
                      Current Role / Title
                    </label>
                    <input
                      id="apply-role-title"
                      type="text"
                      value={roleTitle}
                      onChange={(e) => {
                        setRoleTitle(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="e.g., Head of Product"
                      className={`w-full min-h-[46px] px-4 rounded-2xl text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apply-company"
                      className={`block text-xs font-semibold mb-1.5 ${
                        isDark ? 'text-white/80' : 'text-[#0A131A]'
                      }`}
                    >
                      Company / Venture (optional)
                    </label>
                    <input
                      id="apply-company"
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="e.g., FinPulse"
                      className={`w-full min-h-[46px] px-4 rounded-2xl text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                  </div>
                </div>

                <div>
                  <span
                    className={`block text-xs font-semibold mb-2 ${
                      isDark ? 'text-white/80' : 'text-[#0A131A]'
                    }`}
                  >
                    Primary Sector
                  </span>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label="Primary sector"
                  >
                    {SECTORS.map((item) => {
                      const selected = sector === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSector(item)}
                          className={`min-h-[44px] px-4 rounded-2xl inline-flex items-center justify-between text-xs sm:text-sm font-medium transition-all cursor-pointer ${getOptionButtonClass(
                            selected,
                          )}`}
                        >
                          <span>{item}</span>
                          {selected && (
                            <Check
                              className={`w-4 h-4 shrink-0 ${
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

                <div>
                  <span
                    className={`block text-xs font-semibold mb-2 ${
                      isDark ? 'text-white/80' : 'text-[#0A131A]'
                    }`}
                  >
                    Years of Experience
                  </span>
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                    role="radiogroup"
                    aria-label="Years of experience"
                  >
                    {EXPERIENCE_OPTIONS.map((exp) => {
                      const selected = experienceYears === exp;
                      return (
                        <button
                          key={exp}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setExperienceYears(exp)}
                          className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold transition-all cursor-pointer ${getOptionButtonClass(
                            selected,
                          )}`}
                        >
                          {exp}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCREEN 3 — Expertise, Rate & Availability */}
          {step === 3 && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Expertise &amp; consultation rate.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  Choose topics for {sector} and set your 1-on-1 rate in Rs.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <span
                    className={`block text-xs font-semibold mb-2 ${
                      isDark ? 'text-white/80' : 'text-[#0A131A]'
                    }`}
                  >
                    Advisory Topics (select at least 1)
                  </span>
                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    {suggestedTopics.map((topic) => {
                      const selected = expertise.includes(topic);
                      return (
                        <button
                          key={topic}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleExpertise(topic)}
                          className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${getOptionButtonClass(
                            selected,
                          )}`}
                        >
                          <span>{topic}</span>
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

                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="text"
                      value={customTopic}
                      onChange={(e) => setCustomTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomTopic();
                        }
                      }}
                      placeholder="Add another topic..."
                      aria-label="Add custom expertise topic"
                      className={`flex-1 min-h-[44px] px-4 rounded-full text-xs sm:text-sm focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomTopic}
                      className={`min-h-[44px] px-4 rounded-full inline-flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-white/12 text-white hover:bg-white/20'
                          : 'bg-white border border-[#0A131A]/35 text-[#0A131A] hover:bg-slate-50'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="apply-rate-input"
                      className={`text-xs font-semibold ${
                        isDark ? 'text-white/80' : 'text-[#0A131A]'
                      }`}
                    >
                      Per-Minute Charge (Rs)
                    </label>
                    <span
                      className={`text-xs tabular-nums ${
                        isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                      }`}
                    >
                      ≈ Rs {hourlyEstimate}/hr
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mb-2.5">
                    {RATE_PRESETS.map((preset) => {
                      const selected = Number(perMinuteRate) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setPerMinuteRate(String(preset));
                            setErrorMsg('');
                          }}
                          className={`min-h-[44px] rounded-2xl text-xs font-semibold tabular-nums transition-all cursor-pointer ${getOptionButtonClass(
                            selected,
                          )}`}
                        >
                          Rs {preset}/min
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <span
                      className={`absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold ${
                        isDark ? 'text-white/60' : 'text-[#0A131A]/60'
                      }`}
                    >
                      Rs
                    </span>
                    <input
                      id="apply-rate-input"
                      type="number"
                      min={1}
                      step={0.5}
                      value={perMinuteRate}
                      onChange={(e) => {
                        setPerMinuteRate(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="3"
                      className={`w-full min-h-[46px] pl-10 pr-16 rounded-2xl text-sm font-semibold tabular-nums focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                    <span
                      className={`absolute right-4 top-1/2 -translate-y-1/2 text-xs ${
                        isDark ? 'text-white/50' : 'text-[#0A131A]/50'
                      }`}
                    >
                      / min
                    </span>
                  </div>
                  <p className={`mt-2 text-[11px] ${isDark ? 'text-white/50' : 'text-[#0A131A]/55'}`}>
                    Members are charged for every started minute while they are in the call.
                  </p>
                </div>

                <p className={`text-[11px] leading-relaxed ${isDark ? 'text-white/50' : 'text-[#0A131A]/55'}`}>
                  LYNQQ is instant-only: no schedules or slots. When you toggle Online in your
                  dashboard, members can connect with you right away.
                </p>
              </div>
            </div>
          )}

          {/* SCREEN 4 — Credentials & Advisory Pitch */}
          {step === 4 && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Advisory profile &amp; links.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  Share your public profile and describe how you help members on LYNQQ.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="apply-portfolio-url"
                    className={`block text-xs font-semibold mb-1.5 ${
                      isDark ? 'text-white/80' : 'text-[#0A131A]'
                    }`}
                  >
                    LinkedIn or Portfolio URL (optional)
                  </label>
                  <div className="relative">
                    <Globe
                      className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 ${
                        isDark ? 'text-white/45' : 'text-[#0A131A]/45'
                      }`}
                      aria-hidden="true"
                    />
                    <input
                      id="apply-portfolio-url"
                      type="url"
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/your-handle"
                      aria-invalid={Boolean(portfolioUrlError)}
                      aria-describedby={portfolioUrlError ? 'apply-portfolio-url-error' : undefined}
                      className={`w-full min-h-[46px] pl-11 pr-4 rounded-2xl text-sm focus:outline-none transition-colors aria-invalid:border-rose-400 aria-invalid:ring-1 aria-invalid:ring-rose-400 ${inputSurfaceClass}`}
                    />
                  </div>
                  {portfolioUrlError && (
                    <p
                      id="apply-portfolio-url-error"
                      role="alert"
                      className={`mt-1.5 text-xs font-medium ${
                        isDark ? 'text-rose-300' : 'text-rose-600'
                      }`}
                    >
                      {portfolioUrlError}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="apply-pitch-input"
                      className={`text-xs font-semibold ${
                        isDark ? 'text-white/80' : 'text-[#0A131A]'
                      }`}
                    >
                      Advisory Summary &amp; Track Record
                    </label>
                    <span
                      className={`text-[11px] tabular-nums ${
                        pitch.trim().length >= 20
                          ? isDark
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                          : isDark
                            ? 'text-white/50'
                            : 'text-[#0A131A]/50'
                      }`}
                    >
                      {pitch.trim().length} / 20 min chars
                    </span>
                  </div>
                  <textarea
                    id="apply-pitch-input"
                    rows={5}
                    value={pitch}
                    onChange={(e) => {
                      setPitch(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder="Share milestones you have led and the specific challenges founders or operators bring to your 1-on-1 calls..."
                    className={`w-full p-4 rounded-2xl text-sm leading-relaxed focus:outline-none transition-colors ${inputSurfaceClass}`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* SCREEN 5 — Required Documents */}
          {step === 5 && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Required documents.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  Upload verification documents so our team can approve your mentor profile.
                </p>
              </div>

              <div className="space-y-3">
                {DOCUMENT_REQUIREMENTS.map((req) => {
                  const uploaded = documentsMap[req.id];
                  return (
                    <div
                      key={req.id}
                      className={`rounded-3xl border p-4 transition-colors ${
                        uploaded
                          ? isDark
                            ? 'border-[#73EBFF]/45 bg-[#0070FF]/12'
                            : 'border-[#0070FF]/45 bg-[#0070FF]/[0.05]'
                          : isDark
                            ? 'border-white/[0.12] bg-[#0B1020]/75'
                            : 'border-[#0A131A]/18 bg-white/95 shadow-xs'
                      }`}
                    >
                      <input
                        ref={(el) => {
                          fileInputRefs.current[req.id] = el;
                        }}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => handleDocumentSelected(req, e)}
                        className="hidden"
                        aria-label={`Upload ${req.label}`}
                      />

                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                              uploaded
                                ? 'bg-lynqq-cta-gradient text-[#0A131A]'
                                : isDark
                                  ? 'bg-white/[0.08] text-white/75'
                                  : 'bg-slate-100 text-[#0A131A]/70'
                            }`}
                          >
                            {uploaded ? (
                              <FileCheck2 className="w-5 h-5" aria-hidden="true" />
                            ) : (
                              <FileText className="w-5 h-5" aria-hidden="true" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold">{req.label}</p>
                              <span
                                className={`text-[11px] font-semibold ${
                                  req.required
                                    ? isDark
                                      ? 'text-[#73EBFF]'
                                      : 'text-[#0070FF]'
                                    : isDark
                                      ? 'text-white/45'
                                      : 'text-[#0A131A]/45'
                                }`}
                              >
                                {req.required ? 'Required' : 'Optional'}
                              </span>
                            </div>

                            {uploaded ? (
                              <p
                                className={`mt-1 text-xs font-medium truncate ${
                                  isDark ? 'text-emerald-300' : 'text-emerald-700'
                                }`}
                              >
                                {uploaded.fileName} · {uploaded.fileSize}
                              </p>
                            ) : (
                              <p
                                className={`mt-0.5 text-xs leading-relaxed ${
                                  isDark ? 'text-white/60' : 'text-[#0A131A]/60'
                                }`}
                              >
                                {req.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {req.id === 'role_proof' && !uploaded && (
                        <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Proof of role type">
                          {ROLE_PROOF_TYPES.map((type) => {
                            const selected = roleProofType === type;
                            return (
                              <button
                                key={type}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => { setRoleProofType(type); setErrorMsg(''); }}
                                className={`min-h-[36px] px-3 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  selected
                                    ? isDark
                                      ? 'border-[#73EBFF] bg-[#0070FF]/20 text-[#73EBFF]'
                                      : 'border-[#0070FF] bg-[#0070FF]/10 text-[#0070FF]'
                                    : isDark
                                      ? 'border-white/[0.15] text-white/70 hover:border-white/40'
                                      : 'border-[#0A131A]/20 text-[#0A131A]/70 hover:border-[#0A131A]/50'
                                }`}
                              >
                                {type}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-3 flex items-center justify-end gap-2">
                        {uploaded ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(req.id)}
                              className={`min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                isDark
                                  ? 'text-rose-300 hover:bg-rose-500/15'
                                  : 'text-rose-600 hover:bg-rose-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => fileInputRefs.current[req.id]?.click()}
                              className={`min-h-[44px] px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                                isDark
                                  ? 'bg-white/12 text-white hover:bg-white/20'
                                  : 'bg-white border border-[#0A131A]/30 text-[#0A131A] hover:bg-slate-50'
                              }`}
                            >
                              Replace file
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => fileInputRefs.current[req.id]?.click()}
                            className={`w-full sm:w-auto min-h-[44px] px-4 rounded-full inline-flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                              isDark
                                ? 'bg-white/12 text-white hover:bg-white/20'
                                : 'bg-white border border-[#0A131A]/30 text-[#0A131A] hover:bg-slate-50 shadow-xs'
                            }`}
                          >
                            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Upload Document</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Portfolio as a link (not a file upload) — public proof the
                  review team can open directly; same field as step 4. */}
              <div
                className={`rounded-3xl border p-4 ${
                  isDark
                    ? 'border-white/[0.12] bg-[#0B1020]/75'
                    : 'border-[#0A131A]/18 bg-white/95 shadow-xs'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isDark ? 'bg-white/[0.08] text-white/75' : 'bg-slate-100 text-[#0A131A]/70'
                    }`}
                  >
                    <Globe className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">Portfolio or Certifications</p>
                      <span
                        className={`text-[11px] font-semibold ${
                          isDark ? 'text-white/45' : 'text-[#0A131A]/45'
                        }`}
                      >
                        Optional
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-xs leading-relaxed ${
                        isDark ? 'text-white/60' : 'text-[#0A131A]/60'
                      }`}
                    >
                      Link to your portfolio, LinkedIn, published work, or certifications page.
                    </p>
                    <input
                      id="mentor-portfolio-link"
                      type="url"
                      inputMode="url"
                      value={portfolioUrl}
                      onChange={(e) => {
                        setPortfolioUrl(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="https://linkedin.com/in/you or your portfolio page"
                      className={`mt-3 w-full min-h-[46px] px-4 rounded-full text-sm focus:outline-none transition-colors ${
                        isDark
                          ? 'bg-white/[0.06] border border-white/[0.14] text-white placeholder:text-white/40 focus:border-[#73EBFF]/60'
                          : 'bg-white border border-[#0A131A]/25 text-[#0A131A] placeholder:text-[#0A131A]/40 focus:border-[#0070FF]'
                      }`}
                    />
                    {portfolioUrl.trim() && portfolioUrlError && (
                      <p role="alert" className="mt-1.5 text-[11px] text-rose-500">
                        {portfolioUrlError}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <p
                className={`flex items-center justify-center gap-1.5 text-[11px] text-center ${
                  isDark ? 'text-white/55' : 'text-[#0A131A]/60'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Documents are stored as private files and used only for LYNQQ identity verification.</span>
              </p>
            </div>
          )}

          {/* SCREEN 6 — Review & Submit */}
          {step === 6 && (
            <div className="w-full space-y-5">
              <div className="text-center">
                <h1
                  className={`font-display text-[1.55rem] sm:text-[1.9rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                    isDark ? 'text-white' : 'text-[#0A131A]'
                  }`}
                >
                  Review your application.
                </h1>
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                  }`}
                >
                  Confirm your details and documents before submitting for approval.
                </p>
              </div>

              <div
                className={`rounded-3xl border divide-y text-xs sm:text-sm ${
                  isDark
                    ? 'border-white/[0.12] bg-[#0B1020]/82 divide-white/[0.08]'
                    : 'border-[#0A131A]/18 bg-white/95 divide-[#0A131A]/10 shadow-xs'
                }`}
              >
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-white/50' : 'text-[#0A131A]/50'}`}>
                      Role &amp; Sector
                    </p>
                    <p className="mt-1 font-semibold truncate">{formattedHeadline}</p>
                    <p className={`mt-0.5 text-xs ${isDark ? 'text-white/70' : 'text-[#0A131A]/70'}`}>
                      {sector} · {experienceYears}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className={`min-h-[36px] px-2 text-xs font-semibold shrink-0 cursor-pointer ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    Edit
                  </button>
                </div>

                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-white/50' : 'text-[#0A131A]/50'}`}>
                      Expertise &amp; Rate
                    </p>
                    <p className="mt-1 font-semibold tabular-nums">
                      Rs {parsedRate}/min · billed by the minute
                    </p>
                    <p className={`mt-0.5 text-xs ${isDark ? 'text-white/70' : 'text-[#0A131A]/70'}`}>
                      {expertise.join(' · ')}
                    </p>
                    <p className={`mt-1 text-xs ${isDark ? 'text-white/55' : 'text-[#0A131A]/55'}`}>
                      Instant sessions only — available when you toggle Online.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className={`min-h-[36px] px-2 text-xs font-semibold shrink-0 cursor-pointer ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    Edit
                  </button>
                </div>

                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-white/50' : 'text-[#0A131A]/50'}`}>
                      Advisory Profile
                    </p>
                    {portfolioUrl.trim() && (
                      <p className={`mt-1 text-xs truncate ${isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'}`}>
                        {portfolioUrl.trim()}
                      </p>
                    )}
                    <p className={`mt-1 text-xs leading-relaxed ${isDark ? 'text-white/80' : 'text-[#0A131A]/80'}`}>
                      {pitch.trim()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className={`min-h-[36px] px-2 text-xs font-semibold shrink-0 cursor-pointer ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    Edit
                  </button>
                </div>

                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-white/50' : 'text-[#0A131A]/50'}`}>
                      Verification Documents ({attachedDocuments.length})
                    </p>
                    <div className="mt-1.5 space-y-1">
                      {attachedDocuments.map((doc) => (
                        <p key={doc.id} className="text-xs truncate">
                          <span className="font-semibold">{doc.label}:</span>{' '}
                          <span className={isDark ? 'text-white/75' : 'text-[#0A131A]/75'}>
                            {doc.fileName} ({doc.fileSize})
                          </span>
                        </p>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className={`min-h-[36px] px-2 text-xs font-semibold shrink-0 cursor-pointer ${
                      isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                    }`}
                  >
                    Edit
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SCREEN 7 — Pending Approval Status Screen */}
          {step === STATUS_STEP && (
            <div className="w-full flex flex-col items-center text-center">
              <div className="relative w-20 h-20 flex items-center justify-center mb-5">
                <span
                  className="absolute inset-0 rounded-full border border-amber-400/40 bg-amber-500/15"
                  aria-hidden="true"
                />
                <div className="w-14 h-14 rounded-full bg-amber-400 text-[#0A131A] flex items-center justify-center shadow-[0_6px_22px_rgba(245,158,11,0.28)]">
                  <Clock className="w-7 h-7" aria-hidden="true" />
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                {existingApplication?.status || 'Pending Approval'}
              </span>

              <h1
                className={`mt-3 font-display text-[1.7rem] sm:text-[2.05rem] font-bold tracking-[-0.025em] leading-tight [text-wrap:balance] ${
                  isDark ? 'text-white' : 'text-[#0A131A]'
                }`}
              >
                Application under review.
              </h1>

              <p
                className={`mt-2 text-xs sm:text-sm leading-relaxed max-w-[360px] ${
                  isDark ? 'text-white/75' : 'text-[#0A131A]/75'
                }`}
              >
                Our verification team is reviewing your credentials and documents. Once approved, you will unlock the Mentor Workspace and payouts in Rs.
              </p>

              <div
                className={`mt-6 w-full rounded-3xl border text-left divide-y text-xs ${
                  isDark
                    ? 'border-white/[0.12] bg-[#0B1020]/82 divide-white/[0.08]'
                    : 'border-[#0A131A]/18 bg-white/95 divide-[#0A131A]/10 shadow-xs'
                }`}
              >
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-white/60' : 'text-[#0A131A]/60'}>
                    Applicant Role
                  </span>
                  <span className="font-semibold text-right truncate max-w-[62%]">
                    {existingApplication?.headlineRole || formattedHeadline}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-white/60' : 'text-[#0A131A]/60'}>
                    Sector &amp; Experience
                  </span>
                  <span className="font-semibold text-right">
                    {(existingApplication?.sector || sector)} · {(existingApplication?.experienceYears || experienceYears)}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-white/60' : 'text-[#0A131A]/60'}>
                    Proposed Rate
                  </span>
                  <span className="font-semibold tabular-nums">
                    Rs{' '}
                    {existingApplication?.perMinuteRate ??
                      (existingApplication
                        ? Number((existingApplication.hourlyRate / 60).toFixed(2))
                        : parsedRate)}
                    /min
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-white/60' : 'text-[#0A131A]/60'}>
                    Documents Submitted
                  </span>
                  <span className="font-semibold text-right truncate max-w-[62%]">
                    {statusDocs.length} attached ({statusDocs.map((d) => d.fileName).join(', ')})
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-white/60' : 'text-[#0A131A]/60'}>
                    Submitted
                  </span>
                  <span className="font-semibold">
                    {existingApplication?.submittedAt || 'Just now'}
                  </span>
                </div>
              </div>
            </div>
          )}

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
      <footer className="w-full max-w-[460px] mx-auto px-5 sm:px-6 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shrink-0 space-y-2">
        <button
          type="button"
          disabled={isSaving || (step === RESUME_STEP && resumeExtracting)}
          onClick={
            step === 6
              ? handleSubmitApplication
              : step === STATUS_STEP
                ? onClose
                : handleNext
          }
          className={primaryCtaClass}
        >
          {isSaving ? (step === STATUS_STEP ? 'Withdrawing...' : 'Submitting...') : ctaLabel}
        </button>

        {step === STATUS_STEP && (
          <button
            type="button"
            disabled={isSaving}
            onClick={handleWithdrawAndEdit}
            className={`w-full min-h-[44px] rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? 'text-rose-300 hover:bg-rose-500/10'
                : 'text-rose-600 hover:bg-rose-50'
            }`}
          >
            Withdraw &amp; Edit Application
          </button>
        )}
      </footer>
    </div>
  );
};

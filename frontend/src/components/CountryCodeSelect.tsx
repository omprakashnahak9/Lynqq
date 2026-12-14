import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  PHONE_COUNTRIES,
  filterPhoneCountries,
  phoneCountryByIso,
} from '../lib/phone';

interface CountryCodeSelectProps {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  isDark: boolean;
  disabled?: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  onSelectComplete?: () => void;
}

interface PanelPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export const CountryCodeSelect: React.FC<CountryCodeSelectProps> = ({
  id = 'country-code-select',
  value,
  onChange,
  isDark,
  disabled = false,
  anchorRef,
  onSelectComplete,
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [panelPosition, setPanelPosition] = useState<PanelPosition | null>(null);

  const selectedCountry = useMemo(
    () => phoneCountryByIso(value) ?? PHONE_COUNTRIES[0],
    [value],
  );

  const filteredCountries = useMemo(() => filterPhoneCountries(query), [query]);
  const activeCountry = filteredCountries[activeIndex] ?? null;

  useEffect(() => {
    if (!open) return;

    const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('mousedown', handleOutsidePointer);
    document.addEventListener('touchstart', handleOutsidePointer, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer);
      document.removeEventListener('touchstart', handleOutsidePointer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (query.trim()) {
      setActiveIndex(filteredCountries.length > 0 ? 0 : -1);
      return;
    }
    const idx = filteredCountries.findIndex((c) => c.iso === selectedCountry.iso);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, query, filteredCountries, selectedCountry.iso]);

  useEffect(() => {
    if (!open || !listRef.current || activeIndex < 0) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, filteredCountries]);

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const anchor = anchorRef?.current ?? triggerRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewportMargin = 12;
      const width = Math.min(
        Math.max(rect.width, 280),
        window.innerWidth - viewportMargin * 2,
      );
      const left = Math.min(
        Math.max(rect.left, viewportMargin),
        window.innerWidth - width - viewportMargin,
      );
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const openBelow = spaceBelow >= 220 || spaceBelow >= spaceAbove;
      const available = openBelow ? spaceBelow : spaceAbove;
      const maxHeight = Math.min(320, Math.max(180, available));

      if (openBelow) {
        setPanelPosition({
          top: rect.bottom + 8,
          left,
          width,
          maxHeight,
          placement: 'bottom',
        });
      } else {
        setPanelPosition({
          bottom: window.innerHeight - rect.top + 8,
          left,
          width,
          maxHeight,
          placement: 'top',
        });
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorRef]);

  const closeDropdown = (restoreTriggerFocus = false) => {
    setOpen(false);
    setQuery('');
    if (restoreTriggerFocus) {
      triggerRef.current?.focus();
    }
  };

  const selectCountry = (iso: string) => {
    onChange(iso);
    setOpen(false);
    setQuery('');
    if (onSelectComplete) {
      window.requestAnimationFrame(() => onSelectComplete());
    } else {
      triggerRef.current?.focus();
    }
  };

  const moveActive = (delta: number) => {
    setActiveIndex((prev) => {
      if (filteredCountries.length === 0) return -1;
      if (prev < 0) return 0;
      return Math.min(filteredCountries.length - 1, Math.max(0, prev + delta));
    });
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveActive(event.key === 'ArrowDown' ? 1 : -1);
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open && activeCountry) {
        selectCountry(activeCountry.iso);
      } else {
        setOpen((prev) => !prev);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeDropdown(true);
    }
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeCountry) {
        selectCountry(activeCountry.iso);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDropdown(true);
    } else if (event.key === 'Tab') {
      closeDropdown(false);
    }
  };

  const listboxId = `${id}-listbox`;
  const listMaxHeight = panelPosition ? Math.max(112, panelPosition.maxHeight - 68) : 240;

  const panelContent = (
    <AnimatePresence>
      {open && panelPosition && (
        <motion.div
          ref={panelRef}
          initial={{
            opacity: 0,
            y: panelPosition.placement === 'bottom' ? -6 : 6,
            scale: 0.98,
          }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{
            opacity: 0,
            y: panelPosition.placement === 'bottom' ? -6 : 6,
            scale: 0.98,
          }}
          transition={{ duration: 0.14 }}
          style={{
            position: 'fixed',
            top: panelPosition.top,
            bottom: panelPosition.bottom,
            left: panelPosition.left,
            width: panelPosition.width,
            maxHeight: panelPosition.maxHeight,
          }}
          className={`z-[80] flex flex-col overflow-hidden rounded-2xl border p-2 ${
            isDark
              ? 'border-white/15 bg-[#0D1119] text-white shadow-2xl shadow-black/75'
              : 'border-[#0A131A]/20 bg-white text-[#0A131A] shadow-xl shadow-slate-900/15'
          }`}
        >
          {/* Search input */}
          <div className="relative mb-2 shrink-0">
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                isDark ? 'text-white/50' : 'text-[#0A131A]/50'
              }`}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search country or code (e.g. India, +91)"
              aria-label="Search country name or dial code"
              aria-controls={listboxId}
              aria-activedescendant={
                activeCountry ? `${listboxId}-option-${activeCountry.iso}` : undefined
              }
              autoComplete="off"
              spellCheck={false}
              className={`w-full min-h-[40px] rounded-full border pl-9 pr-9 text-sm transition-colors focus:outline-none ${
                isDark
                  ? 'border-white/15 bg-[#161B28] text-white placeholder:text-white/45 focus:border-[#73EBFF]/70'
                  : 'border-[#0A131A]/20 bg-slate-50 text-[#0A131A] placeholder:text-[#0A131A]/45 focus:border-[#0070FF] focus:bg-white focus:ring-2 focus:ring-[#0070FF]/15'
              }`}
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className={`absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  isDark
                    ? 'text-white/55 hover:bg-white/10 hover:text-white'
                    : 'text-[#0A131A]/50 hover:bg-slate-200/70 hover:text-[#0A131A]'
                }`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Options list */}
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Country codes"
            style={{ maxHeight: listMaxHeight }}
            className="flex-1 space-y-0.5 overflow-y-auto overscroll-contain pr-0.5"
          >
            {filteredCountries.length === 0 ? (
              <div
                className={`px-4 py-6 text-center text-sm ${
                  isDark ? 'text-white/60' : 'text-[#0A131A]/60'
                }`}
              >
                No matching country or dial code.
              </div>
            ) : (
              filteredCountries.map((country, index) => {
                const isSelected = country.iso === selectedCountry.iso;
                const isActive = index === activeIndex;

                return (
                  <button
                    key={country.iso}
                    type="button"
                    id={`${listboxId}-option-${country.iso}`}
                    role="option"
                    aria-selected={isSelected}
                    data-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectCountry(country.iso)}
                    className={`flex w-full min-h-[42px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors cursor-pointer focus:outline-none ${
                      isSelected
                        ? isDark
                          ? 'border-[#73EBFF]/60 bg-[#0070FF]/25 text-white font-semibold'
                          : 'border-[#0070FF]/45 bg-[#0070FF]/10 text-[#0A131A] font-semibold'
                        : isActive
                          ? isDark
                            ? 'border-transparent bg-white/[0.09] text-white font-medium'
                            : 'border-transparent bg-slate-100 text-[#0A131A] font-medium'
                          : isDark
                            ? 'border-transparent bg-transparent text-white/90 font-medium hover:bg-white/[0.08]'
                            : 'border-transparent bg-transparent text-[#0A131A]/90 font-medium hover:bg-slate-100'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{country.name}</span>
                    <span
                      className={`shrink-0 tabular-nums text-xs font-semibold ${
                        isSelected
                          ? isDark
                            ? 'text-[#73EBFF]'
                            : 'text-[#0070FF]'
                          : isDark
                            ? 'text-white/65'
                            : 'text-[#0A131A]/60'
                      }`}
                    >
                      {country.dialCode}
                    </span>
                    {isSelected && (
                      <Check
                        className={`h-4 w-4 shrink-0 ${
                          isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-label={`Country code (${selectedCountry.name} ${selectedCountry.dialCode})`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeDropdown(false);
          } else {
            setOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex h-[50px] shrink-0 items-center gap-1.5 rounded-l-full pl-4 pr-2.5 text-sm font-semibold transition-colors cursor-pointer focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
          isDark
            ? 'text-white hover:bg-white/[0.06] focus-visible:bg-white/[0.08]'
            : 'text-[#0A131A] hover:bg-slate-900/[0.04] focus-visible:bg-slate-900/[0.06]'
        }`}
      >
        <span className="tabular-nums">{selectedCountry.dialCode}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          } ${isDark ? 'text-white/55' : 'text-[#0A131A]/55'}`}
          aria-hidden="true"
        />
      </button>
      {typeof document !== 'undefined' ? createPortal(panelContent, document.body) : null}
    </>
  );
};

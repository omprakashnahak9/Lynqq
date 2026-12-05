import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {Check, ChevronDown, Search} from 'lucide-react';
import {getCountryFlag} from '../lib/locations';

export interface OverlaySelectOption {
  value: string;
  label: string;
  flag?: string;
}

interface OverlaySelectProps {
  id?: string;
  options: OverlaySelectOption[];
  value: string;
  onChange: (value: string) => void;
  isDark: boolean;
  disabled?: boolean;
  placeholder?: string;
  emptyMessage?: string;
}

export const OverlaySelect: React.FC<OverlaySelectProps> = ({
  id = 'select',
  options,
  value,
  onChange,
  isDark,
  disabled = false,
  placeholder = 'Select...',
  emptyMessage = 'No options found.',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [panelPosition, setPanelPosition] = useState<{
    top: number;
    left: number;
    right: number;
    maxHeight: number;
  } | null>(null);

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  );
  const normalizedQuery = query.trim().toLowerCase();
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(normalizedQuery) ||
        option.value.toLowerCase() === normalizedQuery,
    );
  }, [options, normalizedQuery]);
  const activeOption = filteredOptions[activeIndex] ?? null;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    searchInputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (normalizedQuery) {
      setActiveIndex(0);
      return;
    }
    const index = filteredOptions.findIndex((option) => option.value === value);
    setActiveIndex(index >= 0 ? index : 0);
  }, [open, filteredOptions, value, normalizedQuery]);

  useEffect(() => {
    if (!open || !listRef.current || activeIndex < 0) return;
    const activeOptionEl = listRef.current.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    activeOptionEl?.scrollIntoView({block: 'nearest'});
  }, [open, activeIndex, filteredOptions]);

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const top = rect.bottom + 8;
      const maxHeight = Math.max(0, window.innerHeight - top - 16);
      setPanelPosition({top, left: rect.left, right: rect.right, maxHeight});
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [open]);

  const closeDropdown = () => setOpen(false);

  const closeDropdownWithFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openDropdown = () => setOpen(true);

  const selectOption = (optionValue: string) => {
    onChange(optionValue);
    setQuery('');
    setActiveIndex(0);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const moveActive = (direction: number) => {
    setActiveIndex((previous) => {
      if (filteredOptions.length === 0) return -1;
      const next =
        previous < 0
          ? 0
          : Math.min(filteredOptions.length - 1, Math.max(0, previous + direction));
      return next;
    });
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (open) {
        moveActive(1);
      } else {
        openDropdown();
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open) {
        moveActive(-1);
      } else {
        openDropdown();
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open) {
        const option = filteredOptions[activeIndex];
        if (option) {
          selectOption(option.value);
        }
      } else {
        openDropdown();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (open) {
        closeDropdown();
      }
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
      const option = filteredOptions[activeIndex];
      if (option) {
        selectOption(option.value);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDropdownWithFocus();
    }
  };

  const fieldClass = isDark
    ? 'relative flex w-full min-h-[46px] sm:min-h-[50px] items-center gap-2.5 rounded-full bg-[var(--lynqq-bg-base)] border border-current/10 pl-5 pr-10 text-left text-sm text-[var(--lynqq-fg)] shadow-xs transition-colors cursor-pointer focus:outline-none focus:border-[#73EBFF]/65 disabled:cursor-not-allowed disabled:opacity-60'
    : 'relative flex w-full min-h-[46px] sm:min-h-[50px] items-center gap-2.5 rounded-full bg-[var(--lynqq-bg-base)] border border-current/45 pl-5 pr-10 text-left text-sm text-[var(--lynqq-fg)] shadow-xs transition-colors cursor-pointer focus:outline-none focus:border-lynqq-blue focus:ring-2 focus:ring-lynqq-blue/15 disabled:cursor-not-allowed disabled:opacity-60';

  const panelClass = isDark
    ? 'rounded-2xl border border-current/10 bg-[var(--lynqq-panel-bg)] p-2 shadow-xl z-50'
    : 'rounded-2xl border border-current/45 bg-[var(--lynqq-panel-bg)] p-2 shadow-xl z-50';

  const searchInputClass = isDark
    ? 'w-full min-h-[40px] rounded-full border border-current/10 bg-[var(--lynqq-bg-base)] pl-9 pr-4 text-sm text-[var(--lynqq-fg)] placeholder:text-white/60 focus:outline-none focus:border-[#73EBFF]/65 disabled:cursor-not-allowed disabled:opacity-60'
    : 'w-full min-h-[40px] rounded-full border border-current/45 bg-[var(--lynqq-bg-base)] pl-9 pr-4 text-sm text-[var(--lynqq-fg)] placeholder:text-[#0A131A]/60 focus:outline-none focus:border-lynqq-blue focus:ring-2 focus:ring-lynqq-blue/15 disabled:cursor-not-allowed disabled:opacity-60';

  const listboxId = `${id}-listbox`;

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeOption ? `${listboxId}-option-${activeOption.value}` : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeDropdown();
          } else {
            openDropdown();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={fieldClass}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="text-base leading-none" aria-hidden="true">
            {selectedOption ? selectedOption.flag ?? getCountryFlag(selectedOption.value) : ''}
          </span>
          <span className="block truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          } ${isDark ? 'text-white/45' : 'text-[#0A131A]/50'}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{opacity: 0, y: -6}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -6}}
            transition={{duration: 0.14}}
            style={
              panelPosition
                ? {
                    position: 'fixed',
                    top: panelPosition.top,
                    left: panelPosition.left,
                    right: panelPosition.right,
                    maxHeight: panelPosition.maxHeight,
                  }
                : undefined
            }
            className={panelClass}
          >
            <div className="relative mb-2">
              <Search
                className={`absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
                  isDark ? 'text-white/45' : 'text-[#0A131A]/50'
                }`}
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Search..."
                aria-label="Search options"
                autoComplete="off"
                spellCheck={false}
                className={searchInputClass}
                onKeyDown={handleSearchKeyDown}
              />
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label="Options"
              className="overflow-y-auto"
              style={panelPosition ? {maxHeight: Math.max(0, panelPosition.maxHeight - 16)} : undefined}
            >
              {filteredOptions.length === 0 ? (
                <div className={`px-4 py-6 text-center text-sm ${
                  isDark ? 'text-white/70' : 'text-[#0A131A]/70'
                }`}>{emptyMessage}</div>
              ) : (
                filteredOptions.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      id={`${listboxId}-option-${option.value}`}
                      role="option"
                      aria-selected={isSelected}
                      data-index={index}
                      onClick={() => selectOption(option.value)}
                      className={`w-full min-h-[44px] rounded-2xl border px-3 text-left text-sm font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? isDark
                            ? 'border-[#73EBFF]/85 bg-[#0070FF]/25 text-white'
                            : 'border-[#0070FF] bg-[#0070FF]/12 text-[#0A131A]'
                          : isDark
                            ? 'border-transparent bg-transparent text-white/85 hover:bg-white/[0.08]'
                            : 'border-transparent bg-transparent text-[#0A131A]/85 hover:bg-slate-50'
                      } focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0070FF] dark:focus-visible:ring-[#73EBFF]/70`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="text-base leading-none" aria-hidden="true">
                          {option.flag ?? getCountryFlag(option.value)}
                        </span>
                        <span className="truncate">{option.label}</span>
                        {isSelected && (
                          <Check
                            className={`ml-auto h-4 w-4 shrink-0 ${
                              isDark ? 'text-[#73EBFF]' : 'text-[#0070FF]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

import { ChevronDown, Sparkles } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export interface SuggestionOption {
  value: string;
  label?: string;
  meta?: string;
  group?: string;
  keywords?: string[];
}

interface AutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: SuggestionOption) => void;
  suggestions: SuggestionOption[];
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  disabled?: boolean;
  ariaLabel?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  maxVisible?: number;
  showOnFocus?: boolean;
  showDropdownChevron?: boolean;
  emptyHint?: string;
}

function rankSuggestions(
  options: SuggestionOption[],
  query: string,
  maxVisible: number
): SuggestionOption[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return options.slice(0, maxVisible);
  }
  const tokens = q.split(/\s+/).filter(Boolean);

  const scored: Array<{ opt: SuggestionOption; score: number; idx: number }> = [];
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    const valueLower = opt.value.toLowerCase();
    const labelLower = (opt.label || opt.value).toLowerCase();
    const metaLower = (opt.meta || '').toLowerCase();
    const kwLower = (opt.keywords || []).join(' ').toLowerCase();
    const combined = `${valueLower} ${labelLower} ${metaLower} ${kwLower}`;

    let score = 0;
    if (valueLower === q || labelLower === q) {
      score = 120;
    } else if (valueLower.startsWith(q) || labelLower.startsWith(q)) {
      score = 95;
    } else if (
      valueLower.split(/[\s/&,-]+/).some((w) => w.startsWith(q)) ||
      labelLower.split(/[\s/&,-]+/).some((w) => w.startsWith(q))
    ) {
      score = 78;
    } else if (valueLower.includes(q) || labelLower.includes(q)) {
      score = 62;
    } else if (tokens.every((t) => combined.includes(t))) {
      score = 45;
    } else if (kwLower.includes(q) || metaLower.includes(q)) {
      score = 32;
    }

    if (score > 0) {
      scored.push({ opt, score, idx: i });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, maxVisible).map((s) => s.opt);
}

export function AutocompleteInput({
  value,
  onChange,
  onSelectOption,
  suggestions,
  placeholder,
  className = '',
  wrapperClassName = '',
  required,
  minLength,
  maxLength,
  disabled,
  ariaLabel,
  leftIcon,
  rightSlot,
  maxVisible = 10,
  showOnFocus = true,
  showDropdownChevron = false,
  emptyHint,
}: AutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const matches = useMemo(
    () => rankSuggestions(suggestions, value, maxVisible),
    [suggestions, value, maxVisible]
  );

  useEffect(() => {
    setHighlighted(0);
  }, [value, open]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const commitOption = (opt: SuggestionOption) => {
    onChange(opt.value);
    if (onSelectOption) onSelectOption(opt);
    setOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open || matches.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((prev) => (prev + 1) % matches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((prev) => (prev - 1 + matches.length) % matches.length);
    } else if (e.key === 'Enter' && matches[highlighted]) {
      e.preventDefault();
      commitOption(matches[highlighted]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showDropdown =
    open && !disabled && (matches.length > 0 || (Boolean(emptyHint) && value.trim().length > 0));

  return (
    <div ref={containerRef} className={`relative ${wrapperClassName}`}>
      {leftIcon && (
        <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 z-10 flex items-center">
          {leftIcon}
        </div>
      )}

      <input
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        autoComplete="off"
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          if (showOnFocus) setOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className={className}
      />

      {rightSlot && (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex items-center">
          {rightSlot}
        </div>
      )}

      {!rightSlot && showDropdownChevron && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle suggestions"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((prev) => !prev);
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 text-[#7A7168] hover:text-[#171514] p-1 cursor-pointer"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {showDropdown && (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 max-h-64 overflow-y-auto bg-white border border-[#D8D0C4] rounded-xl shadow-xl py-1"
        >
          {matches.length === 0 ? (
            <div className="px-3.5 py-2.5 text-xs text-[#6A625A]">{emptyHint}</div>
          ) : (
            matches.map((opt, idx) => {
              const isActive = idx === highlighted;
              return (
                <button
                  key={`${opt.group || 'g'}-${opt.value}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitOption(opt);
                  }}
                  onMouseEnter={() => setHighlighted(idx)}
                  className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#FAF5F6] text-[#9E1B32]'
                      : 'text-[#171514] hover:bg-[#FAF9F7]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <Sparkles
                      className={`w-3 h-3 shrink-0 ${
                        isActive ? 'text-[#9E1B32]' : 'text-[#C2B8AC]'
                      }`}
                    />
                    <span className="truncate font-medium">{opt.label || opt.value}</span>
                  </div>
                  {(opt.meta || opt.group) && (
                    <span className="shrink-0 text-[11px] text-[#7A7168] truncate max-w-[160px]">
                      {opt.meta || opt.group}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

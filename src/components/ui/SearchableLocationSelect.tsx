import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, MapPin, Search, X } from 'lucide-react';
import { normalizeLocationName } from '../../data/officialBusRoutes.ts';

interface SearchableLocationSelectProps {
  id: string;
  label: string;
  placeholder: string;
  chooseOptionLabel?: string;
  value: string;
  locations: readonly string[];
  onChange: (location: string) => void;
  disabled?: boolean;
  loading?: boolean;
  helperText?: string;
  errorText?: string;
  emptyMessage?: string;
}

export default function SearchableLocationSelect({
  id,
  label,
  placeholder,
  chooseOptionLabel,
  value,
  locations,
  onChange,
  disabled = false,
  loading = false,
  helperText,
  errorText,
  emptyMessage,
}: SearchableLocationSelectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState(value);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const defaultOptionText = chooseOptionLabel || placeholder;

  useEffect(() => {
    if (!open) {
      setSearchText(value);
    }
  }, [value, open, locations]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    const handlePointerOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        const norm = normalizeLocationName(searchText);
        if (!norm) {
          if (value) onChange('');
          setSearchText('');
        } else {
          const exact = locations.find((loc) => normalizeLocationName(loc) === norm);
          if (exact) {
            if (exact !== value) onChange(exact);
            setSearchText(exact);
          } else {
            setSearchText(value);
          }
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerOutside);
    return () => document.removeEventListener('pointerdown', handlePointerOutside);
  }, [locations, onChange, searchText, value]);

  const filteredLocations = useMemo(() => {
    const q = normalizeLocationName(searchText);
    if (!q || (value && normalizeLocationName(value) === q)) {
      return locations;
    }
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const loc of locations) {
      const normLoc = normalizeLocationName(loc);
      if (normLoc.startsWith(q)) {
        startsWith.push(loc);
      } else if (normLoc.includes(q)) {
        contains.push(loc);
      }
    }
    return [...startsWith, ...contains];
  }, [locations, searchText, value]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [filteredLocations.length, open]);

  const selectOption = (loc: string) => {
    onChange(loc);
    setSearchText(loc);
    setOpen(false);
    inputRef.current?.blur();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onChange('');
    setSearchText('');
    if (!disabled) {
      setOpen(true);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        filteredLocations.length === 0 ? 0 : (prev + 1) % filteredLocations.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        filteredLocations.length === 0
          ? 0
          : (prev - 1 + filteredLocations.length) % filteredLocations.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredLocations[highlightedIdx]) {
        selectOption(filteredLocations[highlightedIdx]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setSearchText(value);
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 mb-1.5">
        {label}
      </label>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          autoComplete="off"
          disabled={disabled}
          value={searchText}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onClick={() => {
            if (!disabled && !open) setOpen(true);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setSearchText(next);
            setOpen(true);
            if (value && normalizeLocationName(next) !== normalizeLocationName(value)) {
              onChange('');
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full pl-9 pr-16 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {(searchText || value) && !disabled && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClear}
              aria-label={`Clear ${label}`}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (disabled) return;
              const nextOpen = !open;
              setOpen(nextOpen);
              if (nextOpen) {
                inputRef.current?.focus();
              }
            }}
            aria-label={`Toggle ${label} dropdown`}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded disabled:opacity-50"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {errorText ? (
        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-red-700 font-medium">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>{errorText}</span>
        </div>
      ) : value ? (
        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
          <Check className="w-3 h-3 shrink-0" />
          <span>{helperText || `Selected: ${value}`}</span>
        </div>
      ) : (
        <div className="mt-1.5 text-[11px] text-slate-500">
          {helperText || 'Type to search and select a location'}
        </div>
      )}

      {open && !disabled && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto overscroll-contain bg-white border border-slate-300 rounded-lg shadow-xl divide-y divide-slate-100"
        >
          <li
            role="option"
            aria-selected={!value}
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => selectOption('')}
            className={`sticky top-0 z-10 px-3.5 py-2.5 text-xs font-medium cursor-pointer flex items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 ${
              !value ? 'text-[#0B1F3A]' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span>{defaultOptionText}</span>
            {!value && <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />}
          </li>

          {loading ? (
            <li className="px-3.5 py-3 text-xs text-slate-500">
              Loading available locations...
            </li>
          ) : filteredLocations.length === 0 ? (
            <li className="px-3.5 py-3 text-xs text-slate-500">
              {emptyMessage ||
                `No matching location found. Clear search to browse all ${locations.length} stops.`}
            </li>
          ) : (
            filteredLocations.map((loc, idx) => {
              const isSelected = loc === value;
              const isHighlighted = idx === highlightedIdx;
              return (
                <li
                  key={loc}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={() => selectOption(loc)}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={`px-3.5 py-2.5 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-[#0B1F3A]'
                      : isHighlighted
                        ? 'bg-slate-100 text-[#0B1F3A]'
                        : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#0891B2] shrink-0" />
                    <span className="truncate font-medium">{loc}</span>
                  </span>
                  {isSelected && <Check className="w-4 h-4 text-[#1D4ED8] shrink-0" />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DarkSelectOption<T extends string = string> {
  value: T;
  label: string;
  shortLabel?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface DarkSelectProps<T extends string = string> {
  value: T;
  onChange: (next: T) => void;
  options: ReadonlyArray<DarkSelectOption<T>>;
  ariaLabel: string;
  leadingIcon?: React.ReactNode;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
}

export function DarkSelect<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  leadingIcon,
  align = 'left',
  size = 'md',
  className,
  menuClassName
}: DarkSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selectedOption =
    options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const enabledOptions = options.filter((o) => !o.disabled);
    if (enabledOptions.length === 0) return;
    const currentIdx = enabledOptions.findIndex((o) => o.value === value);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const next = enabledOptions[(currentIdx + 1) % enabledOptions.length];
      if (next) onChange(next.value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const prev =
        enabledOptions[
          (currentIdx - 1 + enabledOptions.length) % enabledOptions.length
        ];
      if (prev) onChange(prev.value);
    }
  }

  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'group inline-flex items-center justify-between gap-2 rounded-xl border font-sans font-medium transition-all duration-150 outline-none cursor-pointer select-none',
          size === 'sm' ? 'h-7.5 px-2.5 text-[11px]' : 'h-8 px-2.5 text-xs',
          open
            ? 'border-violet-400/40 bg-[#111917] text-white shadow-[0_0_0_1px_rgba(139,92,246,0.18),0_8px_24px_-8px_rgba(0,0,0,0.8)]'
            : 'border-white/[0.07] bg-[#0B1110]/90 text-[#F4F7F6] hover:border-emerald-400/25 hover:bg-[#0F1715] hover:text-white focus-visible:border-violet-400/45'
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {(selectedOption?.icon || leadingIcon) && (
            <span
              className={cn(
                'shrink-0 transition-colors',
                open
                  ? 'text-emerald-300'
                  : 'text-[#94A39F] group-hover:text-emerald-300'
              )}
            >
              {selectedOption?.icon || leadingIcon}
            </span>
          )}
          <span className="truncate">
            {selectedOption?.shortLabel || selectedOption?.label || ''}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[#647470] transition-transform duration-200 group-hover:text-[#94A39F]',
            open && 'rotate-180 text-violet-300'
          )}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={cn(
            'absolute top-[calc(100%+6px)] z-50 min-w-[188px] overflow-hidden rounded-xl border border-white/[0.10] bg-[#0A100F]/96 p-1 shadow-[0_22px_50px_-12px_rgba(0,0,0,0.94),0_0_0_1px_rgba(16,185,129,0.06)] backdrop-blur-2xl',
            align === 'right' ? 'right-0' : 'left-0',
            menuClassName
          )}
        >
          <div className="max-h-64 space-y-0.5 overflow-y-auto [scrollbar-width:thin]">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left font-sans text-xs font-medium transition cursor-pointer',
                    opt.disabled && 'cursor-not-allowed opacity-45',
                    isSelected
                      ? 'border border-violet-400/25 bg-gradient-to-r from-violet-500/20 to-emerald-500/10 text-white'
                      : 'border border-transparent text-[#94A39F] hover:bg-white/[0.05] hover:text-[#F4F7F6]'
                  )}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {opt.icon && (
                      <span
                        className={cn(
                          'shrink-0',
                          isSelected ? 'text-emerald-300' : 'text-[#647470]'
                        )}
                      >
                        {opt.icon}
                      </span>
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface SegmentedPillOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

interface SegmentedPillsProps<T extends string = string> {
  value: T;
  onChange: (next: T) => void;
  options: ReadonlyArray<SegmentedPillOption<T>>;
  ariaLabel: string;
  className?: string;
}

export function SegmentedPills<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  className
}: SegmentedPillsProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-white/[0.07] bg-[#070B0A]/95 p-0.5',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 font-sans text-xs font-medium transition-all duration-150 cursor-pointer select-none',
              active
                ? 'border-violet-400/30 bg-gradient-to-b from-violet-500/22 to-emerald-500/10 text-white shadow-[0_2px_12px_-2px_rgba(124,58,237,0.3)]'
                : 'border-transparent text-[#94A39F] hover:bg-white/[0.04] hover:text-[#F4F7F6]'
            )}
          >
            {opt.icon && (
              <span
                className={cn(
                  'shrink-0 transition-colors',
                  active ? 'text-emerald-300' : 'text-[#647470]'
                )}
              >
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import Select, { type SingleValue, type StylesConfig } from 'react-select';
import type { SelectOption } from '../../../utils/types';
import './AppSelect.scss';

interface AppSelectProps<T extends string = string> {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'status';
  statusTone?: string;
  minWidth?: number;
  isSearchable?: boolean;
  placeholder?: string;
}

interface StatusVisuals {
  bg: string;
  border: string;
  text: string;
  indicator: string;
}

const DEFAULT_STATUS_VISUALS: StatusVisuals = {
  bg: 'var(--surface)',
  border: 'var(--border-strong)',
  text: 'var(--text)',
  indicator: 'var(--text-muted)',
};

const BRAND_STATUS_VISUALS: StatusVisuals = {
  bg: 'var(--brand-soft)',
  border: 'transparent',
  text: 'var(--brand-text)',
  indicator: 'var(--brand-text)',
};

const STATUS_TONE_MAP: Record<string, StatusVisuals> = {
  sent: BRAND_STATUS_VISUALS,
  replied: BRAND_STATUS_VISUALS,
  interview: BRAND_STATUS_VISUALS,
  to_contact: {
    bg: 'var(--blue-soft)',
    border: 'transparent',
    text: 'var(--blue)',
    indicator: 'var(--text-muted)',
  },
  ignored: {
    bg: 'var(--surface-subtle)',
    border: 'var(--border-strong)',
    text: 'var(--text-muted)',
    indicator: 'var(--text-muted)',
  },
};

function resolveStatusVisuals(variant: 'default' | 'status', statusTone?: string): StatusVisuals {
  if (variant !== 'status') return DEFAULT_STATUS_VISUALS;
  if (!statusTone) return DEFAULT_STATUS_VISUALS;
  return STATUS_TONE_MAP[statusTone] ?? DEFAULT_STATUS_VISUALS;
}

function resolveHeight(variant: 'default' | 'status', size: 'sm' | 'md'): number {
  if (variant === 'status') return 28;
  return size === 'sm' ? 32 : 36;
}

function resolveFontSize(variant: 'default' | 'status', size: 'sm' | 'md'): string {
  if (variant === 'status') return '0.74rem';
  return size === 'sm' ? '0.81rem' : '0.85rem';
}

function resolveOptionBackground(isSelected: boolean, isFocused: boolean): string {
  if (isSelected) return 'var(--brand)';
  if (isFocused) return 'var(--surface-subtle)';
  return 'transparent';
}

const NO_INDICATOR_SEPARATOR = { IndicatorSeparator: () => null };

export function AppSelect<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  variant = 'default',
  statusTone,
  minWidth,
  isSearchable = false,
  placeholder,
}: AppSelectProps<T>) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const dialogAncestor = wrapperRef.current?.closest('dialog');
    setPortalTarget(dialogAncestor instanceof HTMLElement ? dialogAncestor : document.body);
  }, []);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const customStyles = useMemo<StylesConfig<SelectOption<T>, false>>(() => {
    const height = resolveHeight(variant, size);
    const fontSize = resolveFontSize(variant, size);
    const visuals = resolveStatusVisuals(variant, statusTone);
    const isStatus = variant === 'status';

    return {
      container: (base) => ({
        ...base,
        minWidth: `min(${minWidth ?? (isStatus ? 124 : 150)}px, 100%)`,
        maxWidth: '100%',
      }),
      control: (base, state) => ({
        ...base,
        minHeight: height,
        height,
        borderRadius: isStatus ? 999 : 6,
        backgroundColor: visuals.bg,
        borderColor: state.isFocused ? 'var(--brand)' : visuals.border,
        boxShadow: state.isFocused ? '0 0 0 2px var(--brand-soft)' : 'none',
        cursor: 'pointer',
        fontSize,
        fontWeight: isStatus ? 600 : 400,
        '&:hover': {
          borderColor: state.isFocused ? 'var(--brand)' : 'var(--border-strong)',
        },
      }),
      valueContainer: (base) => ({
        ...base,
        height,
        padding: isStatus ? '0 0.2rem 0 0.65rem' : '0 0.35rem 0 0.6rem',
        alignItems: 'center',
      }),
      singleValue: (base) => ({
        ...base,
        margin: 0,
        color: visuals.text,
      }),
      input: (base) => ({
        ...base,
        margin: 0,
        padding: 0,
        color: 'var(--text)',
      }),
      placeholder: (base) => ({
        ...base,
        margin: 0,
        color: 'var(--text-muted)',
      }),
      indicatorsContainer: (base) => ({
        ...base,
        height,
      }),
      dropdownIndicator: (base, state) => ({
        ...base,
        padding: isStatus ? '0 0.45rem 0 0.15rem' : '0 0.5rem 0 0.25rem',
        color: visuals.indicator,
        transform: state.selectProps.menuIsOpen ? 'rotate(180deg)' : undefined,
        transition: 'transform 150ms ease, color 150ms ease',
        '&:hover': {
          color: 'var(--text)',
        },
      }),
      menuPortal: (base) => ({
        ...base,
        zIndex: 9999,
      }),
      menu: (base) => ({
        ...base,
        marginTop: 4,
        borderRadius: 8,
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--border-strong)',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
        overflow: 'hidden',
      }),
      menuList: (base) => ({
        ...base,
        padding: 4,
      }),
      option: (base, state) => ({
        ...base,
        borderRadius: 5,
        padding: '0.42rem 0.65rem',
        fontSize: '0.81rem',
        cursor: 'pointer',
        backgroundColor: resolveOptionBackground(state.isSelected, state.isFocused),
        color: state.isSelected ? '#ffffff' : 'var(--text)',
        fontWeight: state.isSelected ? 600 : 400,
        '&:active': {
          backgroundColor: 'var(--brand-soft)',
        },
      }),
    };
  }, [variant, size, statusTone, minWidth]);

  return (
    <div ref={wrapperRef}>
      <Select<SelectOption<T>, false>
        aria-label={ariaLabel}
        options={options}
        value={selectedOption}
        onChange={(opt: SingleValue<SelectOption<T>>) => {
          if (opt) onChange(opt.value);
        }}
        styles={customStyles}
        components={NO_INDICATOR_SEPARATOR}
        isSearchable={isSearchable}
        placeholder={placeholder}
        noOptionsMessage={() => 'Aucune option disponible'}
        menuPortalTarget={portalTarget}
        menuPosition="fixed"
        menuPlacement="auto"
      />
    </div>
  );
}

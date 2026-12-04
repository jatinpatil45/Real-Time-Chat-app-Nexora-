import React from 'react';
import { Info } from 'lucide-react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'brand' | 'subtle' | 'success' | 'warning';
}

const BADGE_VARIANTS: Record<NonNullable<BadgeProps['variant']>, React.CSSProperties> = {
  brand: {
    backgroundColor: 'var(--nx-brand)',
    color: 'var(--nx-on-brand)',
  },
  subtle: {
    backgroundColor: 'var(--nx-brand-container)',
    color: 'var(--nx-brand)',
  },
  success: {
    backgroundColor: 'rgba(22, 196, 127, 0.14)',
    color: 'var(--nx-online)',
  },
  warning: {
    backgroundColor: 'var(--nx-warning-bg)',
    color: 'var(--nx-warning)',
  },
};

export const Badge: React.FC<BadgeProps> = ({ children, variant = 'brand' }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 20,
      height: 20,
      padding: '0 7px',
      borderRadius: 'var(--nx-radius-pill)',
      fontSize: 11,
      fontWeight: 700,
      lineHeight: 1,
      ...BADGE_VARIANTS[variant],
    }}
  >
    {children}
  </span>
);

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    style={{
      position: 'relative',
      width: 44,
      height: 24,
      borderRadius: 999,
      border: 'none',
      padding: 0,
      backgroundColor: checked ? 'var(--nx-brand)' : 'var(--nx-border)',
      transition: 'background-color var(--nx-transition)',
      flexShrink: 0,
    }}
  >
    <span
      style={{
        position: 'absolute',
        top: 3,
        left: checked ? 23 : 3,
        width: 18,
        height: 18,
        borderRadius: '50%',
        backgroundColor: '#FFFFFF',
        transition: 'left var(--nx-transition)',
        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
      }}
    />
  </button>
);

interface PhaseBannerProps {
  title?: string;
  message: string;
}

export const PhaseBanner: React.FC<PhaseBannerProps> = ({
  title = 'Phase 1 UI Foundation',
  message,
}) => (
  <div
    role="status"
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      gap: 10,
      padding: '10px 14px',
      borderRadius: 'var(--nx-radius-md)',
      backgroundColor: 'var(--nx-brand-container)',
      border: '1px solid var(--nx-border)',
      color: 'var(--nx-text-primary)',
      fontSize: 12.5,
      lineHeight: 1.45,
    }}
  >
    <Info size={16} style={{ color: 'var(--nx-brand)', flexShrink: 0, marginTop: 2 }} />
    <div>
      <strong style={{ color: 'var(--nx-brand)', marginRight: 6 }}>{title}:</strong>
      <span style={{ color: 'var(--nx-text-secondary)' }}>{message}</span>
    </div>
  </div>
);

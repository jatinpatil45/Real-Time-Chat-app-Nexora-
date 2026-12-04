import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
}

const VARIANT_STYLES: Record<ButtonVariant, React.CSSProperties> = {
  primary: {
    backgroundColor: 'var(--nx-brand)',
    color: 'var(--nx-on-brand)',
    border: '1px solid transparent',
  },
  secondary: {
    backgroundColor: 'var(--nx-bg-elevated)',
    color: 'var(--nx-text-primary)',
    border: '1px solid var(--nx-border)',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--nx-text-secondary)',
    border: '1px solid transparent',
  },
  danger: {
    backgroundColor: 'var(--nx-danger-bg)',
    color: 'var(--nx-danger)',
    border: '1px solid transparent',
  },
};

const SIZE_STYLES: Record<ButtonSize, React.CSSProperties> = {
  sm: { height: 34, padding: '0 12px', fontSize: 13, borderRadius: 'var(--nx-radius-sm)' },
  md: { height: 42, padding: '0 16px', fontSize: 14, borderRadius: 'var(--nx-radius-md)' },
  lg: { height: 48, padding: '0 20px', fontSize: 15, borderRadius: 'var(--nx-radius-md)' },
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  leftIcon,
  style,
  children,
  disabled,
  ...rest
}) => {
  return (
    <button
      {...rest}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        fontWeight: 600,
        transition: 'background-color var(--nx-transition), opacity var(--nx-transition), transform var(--nx-transition)',
        width: fullWidth ? '100%' : undefined,
        opacity: disabled ? 0.55 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
        ...VARIANT_STYLES[variant],
        ...SIZE_STYLES[size],
        ...style,
      }}
    >
      {leftIcon}
      {children}
    </button>
  );
};

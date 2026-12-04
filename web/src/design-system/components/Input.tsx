import React, { useId } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
  trailingAction?: React.ReactNode;
  pill?: boolean;
}

export const Input: React.FC<InputProps> = ({
  label,
  helperText,
  error,
  leadingIcon,
  trailingAction,
  pill = false,
  id,
  style,
  ...rest
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      {label && (
        <label
          htmlFor={inputId}
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--nx-text-primary)',
          }}
        >
          {label}
        </label>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: pill ? 42 : 44,
          padding: pill ? '0 16px' : '0 14px',
          borderRadius: pill ? 'var(--nx-radius-pill)' : 'var(--nx-radius-md)',
          backgroundColor: 'var(--nx-bg-elevated)',
          border: `1px solid ${error ? 'var(--nx-danger)' : 'var(--nx-border)'}`,
          transition: 'border-color var(--nx-transition), background-color var(--nx-transition)',
        }}
      >
        {leadingIcon && (
          <span
            style={{
              display: 'inline-flex',
              color: 'var(--nx-text-secondary)',
              flexShrink: 0,
            }}
          >
            {leadingIcon}
          </span>
        )}
        <input
          id={inputId}
          {...rest}
          style={{
            width: '100%',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontSize: 14,
            color: 'var(--nx-text-primary)',
            ...style,
          }}
        />
        {trailingAction && (
          <span style={{ display: 'inline-flex', flexShrink: 0 }}>{trailingAction}</span>
        )}
      </div>
      {error ? (
        <span style={{ fontSize: 12, color: 'var(--nx-danger)' }}>{error}</span>
      ) : (
        helperText && (
          <span style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>{helperText}</span>
        )
      )}
    </div>
  );
};

import React, { useId } from 'react';

interface NexoraLogoProps {
  size?: number;
  showWordmark?: boolean;
  wordmarkClassName?: string;
  subtitle?: string;
}

export const NexoraLogo: React.FC<NexoraLogoProps> = ({
  size = 36,
  showWordmark = true,
  wordmarkClassName,
  subtitle,
}) => {
  const gradId = useId();

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, display: 'block' }}
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3B82F6" />
            <stop offset="1" stopColor="#1A56DB" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill={`url(#${gradId})`} />
        <path
          d="M12 28V12.8C12 12.1 12.8 11.7 13.4 12.1L24.8 22.8V12.5C24.8 11.7 25.4 11 26.2 11H26.6C27.4 11 28 11.7 28 12.5V27.2C28 27.9 27.2 28.3 26.6 27.9L15.2 17.2V27.5C15.2 28.3 14.6 29 13.8 29H13.4C12.6 29 12 28.3 12 28Z"
          fill="#FFFFFF"
        />
        <circle cx="30" cy="10" r="3" fill="#16C47F" stroke="#1A56DB" strokeWidth="1.5" />
      </svg>
      {showWordmark && (
        <div
          className={wordmarkClassName}
          style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}
        >
          <span
            style={{
              fontFamily: 'var(--nx-font-display)',
              fontWeight: 800,
              fontSize: size >= 40 ? 22 : 17,
              letterSpacing: '0.04em',
              color: 'var(--nx-text-primary)',
            }}
          >
            NEXORA
          </span>
          {subtitle && (
            <span style={{ fontSize: 11, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

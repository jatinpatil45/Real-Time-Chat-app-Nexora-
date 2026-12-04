import React, { useEffect, useState } from 'react';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #2563EB, #1D4ED8)',
  'linear-gradient(135deg, #0EA5E9, #2563EB)',
  'linear-gradient(135deg, #10B981, #059669)',
  'linear-gradient(135deg, #6366F1, #4F46E5)',
  'linear-gradient(135deg, #EC4899, #DB2777)',
  'linear-gradient(135deg, #F59E0B, #D97706)',
  'linear-gradient(135deg, #8B5CF6, #6D28D9)',
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h % AVATAR_GRADIENTS.length;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_MAP: Record<AvatarSize, { px: number; font: number; dot: number }> = {
  sm: { px: 34, font: 12, dot: 9 },
  md: { px: 44, font: 14, dot: 11 },
  lg: { px: 56, font: 18, dot: 13 },
  xl: { px: 84, font: 28, dot: 16 },
};

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: AvatarSize;
  online?: boolean;
  ringColor?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  photoUrl,
  size = 'md',
  online,
  ringColor = 'var(--nx-bg-panel)',
}) => {
  const dims = SIZE_MAP[size];
  const gradient = AVATAR_GRADIENTS[hashName(name)];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  return (
    <div
      style={{
        position: 'relative',
        width: dims.px,
        height: dims.px,
        flexShrink: 0,
      }}
    >
      {photoUrl && !imgFailed ? (
        <img
          src={photoUrl}
          alt={name}
          onError={() => setImgFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 'var(--nx-radius-pill)',
            objectFit: 'cover',
            display: 'block',
            border: '1px solid var(--nx-border)',
          }}
        />
      ) : (
        <div
          aria-label={name}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 'var(--nx-radius-pill)',
            background: gradient,
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: dims.font,
            letterSpacing: '0.02em',
            userSelect: 'none',
          }}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: dims.dot,
            height: dims.dot,
            borderRadius: '50%',
            backgroundColor: 'var(--nx-online)',
            border: `2px solid ${ringColor}`,
          }}
        />
      )}
    </div>
  );
};

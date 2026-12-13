import type React from 'react';
import type { UserChatPrefs, WallpaperType } from './types';

export interface SolidWallpaperOption {
  id: string;
  name: string;
  hex: string;
  isDarkSurface: boolean;
}

export interface GradientWallpaperOption {
  id: string;
  name: string;
  stops: [string, string, string];
  css: string;
  isDarkSurface: boolean;
}

export interface PresetWallpaperOption {
  id: string;
  name: string;
  baseColor: string;
  accentColor: string;
  patternCss: string;
  isDarkSurface: boolean;
}

export interface WallpaperDraft {
  wallpaperType: WallpaperType;
  wallpaperColor: string | null;
  wallpaperImageUrl: string | null;
}

/**
 * Canonical cross-platform solid wallpapers (identical hex values on Web & Android)
 */
export const SOLID_WALLPAPERS: SolidWallpaperOption[] = [
  { id: '#0F172A', name: 'Midnight Slate', hex: '#0F172A', isDarkSurface: true },
  { id: '#0C2D48', name: 'Deep Ocean', hex: '#0C2D48', isDarkSurface: true },
  { id: '#123524', name: 'Forest Pine', hex: '#123524', isDarkSurface: true },
  { id: '#2E1A47', name: 'Velvet Plum', hex: '#2E1A47', isDarkSurface: true },
  { id: '#1F242D', name: 'Warm Charcoal', hex: '#1F242D', isDarkSurface: true },
  { id: '#EFF4FB', name: 'Soft Cloud', hex: '#EFF4FB', isDarkSurface: false },
  { id: '#E6F7F0', name: 'Mint Mist', hex: '#E6F7F0', isDarkSurface: false },
  { id: '#FAF3E8', name: 'Warm Sand', hex: '#FAF3E8', isDarkSurface: false },
  { id: '#F2EEFF', name: 'Lavender Tint', hex: '#F2EEFF', isDarkSurface: false },
  { id: '#FCEEF2', name: 'Rose Blush', hex: '#FCEEF2', isDarkSurface: false },
];

/**
 * Canonical cross-platform gradient wallpapers (identical IDs & stops on Web & Android)
 */
export const GRADIENT_WALLPAPERS: GradientWallpaperOption[] = [
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    stops: ['#0F2027', '#203A43', '#2C5364'],
    css: 'linear-gradient(145deg, #0F2027 0%, #203A43 50%, #2C5364 100%)',
    isDarkSurface: true,
  },
  {
    id: 'twilight',
    name: 'Twilight Indigo',
    stops: ['#1A1B41', '#312E81', '#1E40AF'],
    css: 'linear-gradient(145deg, #1A1B41 0%, #312E81 52%, #1E40AF 100%)',
    isDarkSurface: true,
  },
  {
    id: 'emerald_mist',
    name: 'Emerald Mist',
    stops: ['#064E3B', '#047857', '#0D9488'],
    css: 'linear-gradient(145deg, #064E3B 0%, #047857 52%, #0D9488 100%)',
    isDarkSurface: true,
  },
  {
    id: 'sunset_glow',
    name: 'Sunset Glow',
    stops: ['#4C1D95', '#9D174D', '#EA580C'],
    css: 'linear-gradient(145deg, #4C1D95 0%, #9D174D 52%, #EA580C 100%)',
    isDarkSurface: true,
  },
  {
    id: 'midnight_indigo',
    name: 'Midnight Cobalt',
    stops: ['#0B1120', '#1E293B', '#1D4ED8'],
    css: 'linear-gradient(145deg, #0B1120 0%, #1E293B 55%, #1D4ED8 100%)',
    isDarkSurface: true,
  },
  {
    id: 'soft_sky',
    name: 'Soft Sky',
    stops: ['#DBEAFE', '#EFF6FF', '#E0E7FF'],
    css: 'linear-gradient(145deg, #DBEAFE 0%, #EFF6FF 50%, #E0E7FF 100%)',
    isDarkSurface: false,
  },
  {
    id: 'peach_dawn',
    name: 'Peach Dawn',
    stops: ['#FEF3C7', '#FCE7F3', '#E0E7FF'],
    css: 'linear-gradient(145deg, #FEF3C7 0%, #FCE7F3 52%, #E0E7FF 100%)',
    isDarkSurface: false,
  },
  {
    id: 'sage_breeze',
    name: 'Sage Breeze',
    stops: ['#D1FAE5', '#ECFDF5', '#E0F2FE'],
    css: 'linear-gradient(145deg, #D1FAE5 0%, #ECFDF5 50%, #E0F2FE 100%)',
    isDarkSurface: false,
  },
];

function svgPatternDataUrl(svgBody: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svgBody)}")`;
}

/**
 * Built-in vector pattern wallpapers (rendered purely locally — never stored as Base64 in Firestore!)
 * Only the short preset ID (e.g. "doodle_dark") is saved to Firestore.
 */
export const PRESET_WALLPAPERS: PresetWallpaperOption[] = [
  {
    id: 'doodle_dark',
    name: 'Classic Chat Dark',
    baseColor: '#0B141A',
    accentColor: '#1E313D',
    isDarkSurface: true,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><g fill="none" stroke="#223845" stroke-width="1.6" opacity="0.65"><rect x="10" y="12" width="22" height="14" rx="5"/><circle cx="64" cy="20" r="7"/><path d="M16 64l10-10 10 10-10 10z"/><path d="M58 58c4-6 14-6 18 0s-4 14-9 18c-5-4-13-12-9-18z"/><circle cx="82" cy="82" r="3" fill="#223845"/><circle cx="38" cy="40" r="2.5" fill="#223845"/></g></svg>',
    ),
  },
  {
    id: 'doodle_light',
    name: 'Classic Chat Warm',
    baseColor: '#ECE5DD',
    accentColor: '#D4C7B8',
    isDarkSurface: false,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><g fill="none" stroke="#CFC2B2" stroke-width="1.6" opacity="0.7"><rect x="10" y="12" width="22" height="14" rx="5"/><circle cx="64" cy="20" r="7"/><path d="M16 64l10-10 10 10-10 10z"/><path d="M58 58c4-6 14-6 18 0s-4 14-9 18c-5-4-13-12-9-18z"/><circle cx="82" cy="82" r="3" fill="#CFC2B2"/><circle cx="38" cy="40" r="2.5" fill="#CFC2B2"/></g></svg>',
    ),
  },
  {
    id: 'nexora_grid',
    name: 'NEXORA Blueprint',
    baseColor: '#0F172A',
    accentColor: '#2563EB',
    isDarkSurface: true,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><path d="M44 0H0v44" fill="none" stroke="#1E3A5F" stroke-width="1" opacity="0.55"/><circle cx="22" cy="22" r="1.5" fill="#3B82F6" opacity="0.45"/></svg>',
    ),
  },
  {
    id: 'topo_waves',
    name: 'Ocean Waves',
    baseColor: '#0B253A',
    accentColor: '#1E5F8A',
    isDarkSurface: true,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60"><path d="M0 20 Q30 4 60 20 T120 20 M0 46 Q30 30 60 46 T120 46" fill="none" stroke="#226896" stroke-width="1.5" opacity="0.5"/></svg>',
    ),
  },
  {
    id: 'botanical_mint',
    name: 'Botanical Mint',
    baseColor: '#E7F6F0',
    accentColor: '#86D5B4',
    isDarkSurface: false,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84"><g fill="none" stroke="#9ADBBF" stroke-width="1.6" opacity="0.75"><path d="M16 32 C16 14 34 14 34 32 C26 32 16 32 16 32 Z"/><path d="M52 68 C52 50 70 50 70 68 C62 68 52 68 52 68 Z"/><circle cx="62" cy="22" r="4"/><circle cx="22" cy="64" r="3"/></g></svg>',
    ),
  },
  {
    id: 'starlight',
    name: 'Starlight Night',
    baseColor: '#111827',
    accentColor: '#6366F1',
    isDarkSurface: true,
    patternCss: svgPatternDataUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g fill="#818CF8" opacity="0.45"><circle cx="14" cy="18" r="1.5"/><circle cx="68" cy="24" r="2"/><circle cx="42" cy="58" r="1.4"/><circle cx="84" cy="76" r="1.8"/><circle cx="22" cy="84" r="1.2"/><path d="M54 12l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" opacity="0.55"/></g></svg>',
    ),
  },
];

export function extractWallpaperDraft(prefs?: Partial<UserChatPrefs> | null): WallpaperDraft {
  return {
    wallpaperType: prefs?.wallpaperType ?? 'default',
    wallpaperColor: prefs?.wallpaperColor ?? null,
    wallpaperImageUrl: prefs?.wallpaperImageUrl ?? null,
  };
}

export interface ResolvedWallpaperAppearance {
  style: React.CSSProperties;
  hasCustomBackground: boolean;
  isDarkSurface: boolean | null;
  label: string;
}

export function resolveWallpaperAppearance(
  draft: WallpaperDraft | Partial<UserChatPrefs> | null | undefined,
): ResolvedWallpaperAppearance {
  const type: WallpaperType = draft?.wallpaperType ?? 'default';
  const color = draft?.wallpaperColor ?? null;
  const imageUrl = draft?.wallpaperImageUrl ?? null;

  if (type === 'solid' && color) {
    const match = SOLID_WALLPAPERS.find((s) => s.hex.toLowerCase() === color.toLowerCase());
    return {
      style: { backgroundColor: color },
      hasCustomBackground: true,
      isDarkSurface: match ? match.isDarkSurface : isHexDark(color),
      label: match?.name ?? color,
    };
  }

  if (type === 'gradient' && color) {
    const match = GRADIENT_WALLPAPERS.find((g) => g.id === color);
    if (match) {
      return {
        style: { backgroundImage: match.css },
        hasCustomBackground: true,
        isDarkSurface: match.isDarkSurface,
        label: match.name,
      };
    }
  }

  if (type === 'preset' && color) {
    const match = PRESET_WALLPAPERS.find((p) => p.id === color);
    if (match) {
      return {
        style: {
          backgroundColor: match.baseColor,
          backgroundImage: match.patternCss,
          backgroundRepeat: 'repeat',
        },
        hasCustomBackground: true,
        isDarkSurface: match.isDarkSurface,
        label: match.name,
      };
    }
  }

  if (type === 'custom' && imageUrl && /^https?:\/\/.+/.test(imageUrl)) {
    return {
      style: {
        backgroundImage: `linear-gradient(rgba(10, 16, 28, 0.34), rgba(10, 16, 28, 0.34)), url("${imageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      },
      hasCustomBackground: true,
      isDarkSurface: true,
      label: 'Custom Photo',
    };
  }

  return {
    style: {},
    hasCustomBackground: false,
    isDarkSurface: null,
    label: 'Default',
  };
}

function isHexDark(hex: string): boolean {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return true;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.55;
}

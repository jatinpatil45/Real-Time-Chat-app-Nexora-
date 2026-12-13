import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Button } from '../design-system/components';
import { uploadChatWallpaperWithProgress } from '../firebase/mediaService';
import {
  extractWallpaperDraft,
  GRADIENT_WALLPAPERS,
  PRESET_WALLPAPERS,
  resolveWallpaperAppearance,
  SOLID_WALLPAPERS,
  type WallpaperDraft,
} from '../firebase/wallpapers';
import { resetChatWallpaper, updateChatWallpaper } from '../firebase/chatService';
import type { UserChatPrefs } from '../firebase/types';

type WallpaperTab = 'solids' | 'gradients' | 'gallery' | 'custom';

interface ChatWallpaperPanelProps {
  currentUid: string;
  chatId: string;
  chatTitle: string;
  chatPrefs: UserChatPrefs | undefined;
  onClose: () => void;
}

export const ChatWallpaperPanel: React.FC<ChatWallpaperPanelProps> = ({
  currentUid,
  chatId,
  chatTitle,
  chatPrefs,
  onClose,
}) => {
  const [draft, setDraft] = useState<WallpaperDraft>(() => extractWallpaperDraft(chatPrefs));
  const [activeTab, setActiveTab] = useState<WallpaperTab>(() => {
    const initial = chatPrefs?.wallpaperType;
    if (initial === 'gradient') return 'gradients';
    if (initial === 'preset') return 'gallery';
    if (initial === 'custom') return 'custom';
    return 'solids';
  });
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const effectivePreviewDraft: WallpaperDraft =
    draft.wallpaperType === 'custom' && localPreviewUrl
      ? {
          wallpaperType: 'custom',
          wallpaperColor: null,
          wallpaperImageUrl: localPreviewUrl,
        }
      : draft;

  const previewAppearance =
    effectivePreviewDraft.wallpaperType === 'custom' && localPreviewUrl
      ? {
          style: {
            backgroundImage: `linear-gradient(rgba(10, 16, 28, 0.34), rgba(10, 16, 28, 0.34)), url("${localPreviewUrl}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
          } as React.CSSProperties,
          hasCustomBackground: true,
          isDarkSurface: true,
          label: pendingFile?.name || 'Custom Photo',
        }
      : resolveWallpaperAppearance(effectivePreviewDraft);

  const handlePickCustomImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setError('Wallpaper image must be 10 MB or smaller.');
      return;
    }

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    const objUrl = URL.createObjectURL(file);
    setPendingFile(file);
    setLocalPreviewUrl(objUrl);
    setDraft({
      wallpaperType: 'custom',
      wallpaperColor: null,
      wallpaperImageUrl: null,
    });
    setActiveTab('custom');
  };

  const selectNonCustom = (next: WallpaperDraft) => {
    setError(null);
    setPendingFile(null);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
    setDraft(next);
  };

  const handleApply = async () => {
    setSaving(true);
    setError(null);
    try {
      let nextImageUrl = draft.wallpaperImageUrl;
      if (draft.wallpaperType === 'custom' && pendingFile) {
        setUploadPercent(0);
        nextImageUrl = await uploadChatWallpaperWithProgress({
          uid: currentUid,
          chatId,
          file: pendingFile,
          onProgress: (pct) => setUploadPercent(pct),
        });
      }

      if (draft.wallpaperType === 'custom' && !nextImageUrl) {
        setError('Please select an image from your device before applying.');
        setSaving(false);
        return;
      }

      await updateChatWallpaper(currentUid, chatId, chatPrefs, {
        wallpaperType: draft.wallpaperType,
        wallpaperColor: draft.wallpaperColor,
        wallpaperImageUrl: draft.wallpaperType === 'custom' ? nextImageUrl : null,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save wallpaper. If uploading a custom photo, verify Firebase Storage is enabled.',
      );
    } finally {
      setSaving(false);
      setUploadPercent(null);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setError(null);
    try {
      await resetChatWallpaper(currentUid, chatId, chatPrefs);
      selectNonCustom({
        wallpaperType: 'default',
        wallpaperColor: null,
        wallpaperImageUrl: null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset wallpaper.');
    } finally {
      setSaving(false);
    }
  };

  const previewChipColor =
    previewAppearance.isDarkSurface === true
      ? 'rgba(15, 23, 42, 0.72)'
      : previewAppearance.isDarkSurface === false
        ? 'rgba(255, 255, 255, 0.85)'
        : 'var(--nx-bg-elevated)';
  const previewChipText =
    previewAppearance.isDarkSurface === true
      ? '#F8FAFC'
      : previewAppearance.isDarkSurface === false
        ? '#0F172A'
        : 'var(--nx-text-secondary)';

  return (
    <section className="nx-subview-panel" aria-label="Chat Wallpaper Settings">
      {/* Header */}
      <header className="nx-subview-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={onClose}
            aria-label="Back to conversation"
          >
            <ArrowLeft size={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: 'var(--nx-text-primary)' }}>
              Chat Wallpaper
            </h2>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Only visible to you in {chatTitle}
            </div>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          disabled={saving}
          leftIcon={<RotateCcw size={14} />}
          onClick={handleReset}
        >
          Reset Default
        </Button>
      </header>

      <div className="nx-subview-body">
        {/* Live Interactive Preview */}
        <div className="nx-wp-preview-box" style={previewAppearance.style}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                backgroundColor: previewChipColor,
                color: previewChipText,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              Preview · {previewAppearance.label}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div
                style={{
                  maxWidth: '78%',
                  padding: '9px 13px',
                  borderRadius: '16px 16px 16px 4px',
                  backgroundColor: 'var(--nx-bubble-in)',
                  color: 'var(--nx-bubble-in-text)',
                  fontSize: 13.5,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                }}
              >
                <div>Hey! How does this chat background look?</div>
                <div style={{ fontSize: 10.5, opacity: 0.7, textAlign: 'right', marginTop: 3 }}>
                  10:24 AM
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <div
                style={{
                  maxWidth: '78%',
                  padding: '9px 13px',
                  borderRadius: '16px 16px 4px 16px',
                  backgroundColor: 'var(--nx-bubble-out)',
                  color: 'var(--nx-bubble-out-text)',
                  fontSize: 13.5,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.16)',
                }}
              >
                <div>Super clean and easy to read! Only I can see it.</div>
                <div style={{ fontSize: 10.5, opacity: 0.8, textAlign: 'right', marginTop: 3 }}>
                  10:25 AM ✓✓
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Default Quick Option */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 14px',
            borderRadius: 'var(--nx-radius-md)',
            backgroundColor: 'var(--nx-bg-panel)',
            border:
              draft.wallpaperType === 'default'
                ? '1.5px solid var(--nx-brand)'
                : '1px solid var(--nx-border)',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--nx-text-primary)' }}>
              Default Theme Background
            </div>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Automatically adapts to NEXORA Light and Dark themes
            </div>
          </div>
          <Button
            variant={draft.wallpaperType === 'default' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() =>
              selectNonCustom({
                wallpaperType: 'default',
                wallpaperColor: null,
                wallpaperImageUrl: null,
              })
            }
          >
            {draft.wallpaperType === 'default' ? 'Selected' : 'Use Default'}
          </Button>
        </div>

        {/* Category Tabs */}
        <div className="nx-tab-strip" role="tablist" aria-label="Wallpaper categories">
          {(
            [
              { id: 'solids', label: 'Solid Colours', Icon: Palette },
              { id: 'gradients', label: 'Gradients', Icon: Sparkles },
              { id: 'gallery', label: 'Gallery', Icon: ImageIcon },
              { id: 'custom', label: 'Custom Photo', Icon: Upload },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className="nx-tab-btn"
              data-active={activeTab === id}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        {activeTab === 'solids' && (
          <div className="nx-wp-grid">
            {SOLID_WALLPAPERS.map((solid) => {
              const selected =
                draft.wallpaperType === 'solid' &&
                draft.wallpaperColor?.toLowerCase() === solid.hex.toLowerCase();
              return (
                <button
                  key={solid.id}
                  type="button"
                  className="nx-wp-tile"
                  data-selected={selected}
                  onClick={() =>
                    selectNonCustom({
                      wallpaperType: 'solid',
                      wallpaperColor: solid.hex,
                      wallpaperImageUrl: null,
                    })
                  }
                  style={{ backgroundColor: solid.hex }}
                  aria-label={`Select solid color ${solid.name}`}
                >
                  {selected && (
                    <span className="nx-wp-check">
                      <Check size={14} />
                    </span>
                  )}
                  <span
                    className="nx-wp-tile-label"
                    style={{ color: solid.isDarkSurface ? '#F8FAFC' : '#0F172A' }}
                  >
                    {solid.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'gradients' && (
          <div className="nx-wp-grid">
            {GRADIENT_WALLPAPERS.map((grad) => {
              const selected =
                draft.wallpaperType === 'gradient' && draft.wallpaperColor === grad.id;
              return (
                <button
                  key={grad.id}
                  type="button"
                  className="nx-wp-tile"
                  data-selected={selected}
                  onClick={() =>
                    selectNonCustom({
                      wallpaperType: 'gradient',
                      wallpaperColor: grad.id,
                      wallpaperImageUrl: null,
                    })
                  }
                  style={{ backgroundImage: grad.css }}
                  aria-label={`Select gradient ${grad.name}`}
                >
                  {selected && (
                    <span className="nx-wp-check">
                      <Check size={14} />
                    </span>
                  )}
                  <span
                    className="nx-wp-tile-label"
                    style={{ color: grad.isDarkSurface ? '#F8FAFC' : '#0F172A' }}
                  >
                    {grad.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'gallery' && (
          <div className="nx-wp-grid">
            {PRESET_WALLPAPERS.map((preset) => {
              const selected =
                draft.wallpaperType === 'preset' && draft.wallpaperColor === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="nx-wp-tile"
                  data-selected={selected}
                  onClick={() =>
                    selectNonCustom({
                      wallpaperType: 'preset',
                      wallpaperColor: preset.id,
                      wallpaperImageUrl: null,
                    })
                  }
                  style={{
                    backgroundColor: preset.baseColor,
                    backgroundImage: preset.patternCss,
                    backgroundRepeat: 'repeat',
                  }}
                  aria-label={`Select gallery wallpaper ${preset.name}`}
                >
                  {selected && (
                    <span className="nx-wp-check">
                      <Check size={14} />
                    </span>
                  )}
                  <span
                    className="nx-wp-tile-label"
                    style={{
                      color: preset.isDarkSurface ? '#F8FAFC' : '#0F172A',
                      backgroundColor: preset.isDarkSurface
                        ? 'rgba(15, 23, 42, 0.55)'
                        : 'rgba(255, 255, 255, 0.72)',
                      padding: '2px 7px',
                      borderRadius: 6,
                    }}
                  >
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'custom' && (
          <div
            className="nx-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              textAlign: 'center',
              padding: 24,
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePickCustomImage}
              style={{ display: 'none' }}
              aria-label="Choose custom wallpaper image"
            />
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                backgroundColor: 'var(--nx-brand-container)',
                color: 'var(--nx-brand)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Upload size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--nx-text-primary)' }}>
                Upload a photo from your device
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginTop: 4 }}>
                Supports JPEG, PNG, or WebP up to 10 MB. Stored privately in Firebase Storage—only
                visible on your devices.
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ImageIcon size={15} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {pendingFile ? `Selected: ${pendingFile.name}` : 'Choose Image from Gallery'}
            </Button>

            {uploadPercent !== null && (
              <div style={{ width: '100%', maxWidth: 320 }}>
                <div style={{ fontSize: 12, color: 'var(--nx-brand)', fontWeight: 600, marginBottom: 4 }}>
                  Uploading wallpaper... {uploadPercent}%
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    backgroundColor: 'var(--nx-bg-elevated)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${uploadPercent}%`,
                      height: '100%',
                      backgroundColor: 'var(--nx-brand)',
                      transition: 'width 120ms ease',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor: 'var(--nx-danger-bg)',
              color: 'var(--nx-danger)',
              fontSize: 13,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <footer className="nx-subview-footer">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={handleApply} disabled={saving}>
          {saving
            ? uploadPercent !== null
              ? `Uploading ${uploadPercent}%...`
              : 'Applying...'
            : 'Apply Wallpaper'}
        </Button>
      </footer>
    </section>
  );
};

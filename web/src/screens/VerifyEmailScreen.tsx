import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Send,
  Sun,
} from 'lucide-react';
import { Badge, Button, NexoraLogo } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import {
  getVerificationEmailState,
  mapFirebaseError,
  resendEmailVerification,
  subscribeVerificationEmailState,
} from '../firebase/authService';

interface VerifyEmailScreenProps {
  onContinueUnverified: () => void;
}

const RESEND_COOLDOWN_SECONDS = 30;

export const VerifyEmailScreen: React.FC<VerifyEmailScreenProps> = ({ onContinueUnverified }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, isEmulatorMode, refreshVerificationStatus, logout } = useAuth();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(() => {
    const initial = getVerificationEmailState();
    if (initial.error) {
      return { kind: 'error', text: initial.error };
    }
    if (initial.sentAt) {
      return {
        kind: 'success',
        text: `Verification email sent to ${initial.email ?? 'your inbox'}. Open the link to verify your account.`,
      };
    }
    return null;
  });

  // Subscribe to async verification email completion (when registerUser finishes sending)
  useEffect(() => {
    return subscribeVerificationEmailState((state) => {
      if (state.error) {
        setStatusMessage({ kind: 'error', text: state.error });
      } else if (state.sentAt) {
        setStatusMessage({
          kind: 'success',
          text: `Verification email sent to ${state.email ?? user?.email ?? 'your inbox'}. Check Inbox, Spam, or Promotions.`,
        });
      }
    });
  }, [user?.email]);

  // Countdown timer for Resend button cooldown
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  // Poll gently while this verification screen is visible (AuthContext handles mount + tab focus)
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshVerificationStatus().catch(() => {});
      }
    }, 6000);

    return () => window.clearInterval(interval);
  }, [refreshVerificationStatus]);

  const handleCheckVerified = async () => {
    setChecking(true);
    setStatusMessage(null);
    try {
      const verified = await refreshVerificationStatus();
      if (!verified) {
        setStatusMessage({
          kind: 'info',
          text: 'Your email is not verified yet. Click the verification link in your inbox, then tap this button again.',
        });
      }
    } catch (err) {
      setStatusMessage({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setStatusMessage(null);
    try {
      await resendEmailVerification();
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStatusMessage({
        kind: 'success',
        text: `A fresh verification link was sent to ${user?.email ?? 'your email'}. Check Spam or Promotions if you don't see it within a minute.`,
      });
    } catch (err) {
      setStatusMessage({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="nx-auth-page">
      <header className="nx-auth-topbar">
        <NexoraLogo size={36} showWordmark />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Badge variant={isEmulatorMode ? 'subtle' : 'success'}>
            {isEmulatorMode ? 'Firebase Emulator' : 'Firebase Cloud'}
          </Badge>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            style={{ backgroundColor: 'var(--nx-bg-panel)', border: '1px solid var(--nx-border)' }}
          >
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      <main className="nx-auth-center">
        <div className="nx-auth-card" style={{ maxWidth: 468 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 'var(--nx-radius-lg)',
                backgroundColor: 'var(--nx-brand-container)',
                color: 'var(--nx-brand)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MailCheck size={26} />
            </div>

            <div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: 'var(--nx-font-display)',
                  fontSize: 24,
                  fontWeight: 700,
                  color: 'var(--nx-text-primary)',
                }}
              >
                Verify your email
              </h1>
              <p
                style={{
                  margin: '8px 0 0',
                  color: 'var(--nx-text-secondary)',
                  fontSize: 14,
                  lineHeight: 1.55,
                }}
              >
                We sent a verification email to{' '}
                <strong style={{ color: 'var(--nx-text-primary)' }}>
                  {user?.email ?? 'your email address'}
                </strong>
                . Open the link in that email to confirm your account—this page will unlock
                automatically once verified.
              </p>
            </div>
          </div>

          {statusMessage && (
            <div
              role={statusMessage.kind === 'error' ? 'alert' : 'status'}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor:
                  statusMessage.kind === 'error'
                    ? 'var(--nx-danger-bg)'
                    : statusMessage.kind === 'success'
                      ? 'rgba(22, 196, 127, 0.14)'
                      : 'var(--nx-brand-container)',
                color:
                  statusMessage.kind === 'error'
                    ? 'var(--nx-danger)'
                    : statusMessage.kind === 'success'
                      ? 'var(--nx-online)'
                      : 'var(--nx-brand)',
                fontSize: 13,
                lineHeight: 1.45,
              }}
            >
              {statusMessage.kind === 'success' ? (
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              disabled={checking}
              onClick={handleCheckVerified}
            >
              <RefreshCw size={16} />
              <span>{checking ? 'Checking status...' : "I've Verified My Email"}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              disabled={resending || cooldown > 0}
              onClick={handleResend}
            >
              <Send size={15} />
              <span>
                {resending
                  ? 'Sending verification email...'
                  : cooldown > 0
                    ? `Resend available in ${cooldown}s`
                    : 'Resend Verification Email'}
              </span>
            </Button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              paddingTop: 12,
              borderTop: '1px solid var(--nx-border)',
              fontSize: 13,
            }}
          >
            <button
              type="button"
              onClick={onContinueUnverified}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--nx-text-secondary)',
                fontWeight: 500,
                padding: '4px 0',
              }}
            >
              Continue to app for now
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--nx-brand)',
                fontWeight: 600,
                padding: '4px 0',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

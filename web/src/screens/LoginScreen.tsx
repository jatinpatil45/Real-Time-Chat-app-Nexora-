import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, Moon, Sun } from 'lucide-react';
import { Badge, Button, Input, NexoraLogo } from '../design-system/components';
import { AuthDivider, GoogleAuthButton } from '../components/GoogleAuthButton';
import { useTheme } from '../design-system/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import {
  continueWithGoogle,
  loginUser,
  mapFirebaseError,
  requestPasswordReset,
  validateEmail,
  validatePassword,
} from '../firebase/authService';
import type { AppSection } from '../navigation/useAppRoute';

interface LoginScreenProps {
  onNavigate: (section: AppSection) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onNavigate }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isEmulatorMode } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Password reset mode
  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    const eErr = validateEmail(email) ?? '';
    const pErr = validatePassword(password) ?? '';
    setEmailError(eErr);
    setPasswordError(pErr);
    setFormError(null);

    if (eErr || pErr) return;

    setSubmitting(true);
    try {
      await loginUser(email, password);
      onNavigate('messages');
    } catch (err) {
      setFormError(mapFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setFormError(null);
    setGoogleLoading(true);
    try {
      await continueWithGoogle();
      onNavigate('messages');
    } catch (err) {
      setFormError(mapFirebaseError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handlePasswordReset = async (event: React.FormEvent) => {
    event.preventDefault();
    const targetEmail = resetEmail.trim() || email.trim();
    const err = validateEmail(targetEmail);
    setResetError(err);
    setResetSuccess(null);
    if (err) return;

    setResetting(true);
    try {
      await requestPasswordReset(targetEmail);
      setResetSuccess(
        `Password reset email sent to ${targetEmail}. Check your inbox (or Firebase Emulator logs in local mode).`,
      );
    } catch (e) {
      setResetError(mapFirebaseError(e));
    } finally {
      setResetting(false);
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
        <div className="nx-auth-card">
          {!resetMode ? (
            <>
              <div>
                <h1
                  style={{
                    margin: 0,
                    fontFamily: 'var(--nx-font-display)',
                    fontSize: 26,
                    fontWeight: 700,
                    color: 'var(--nx-text-primary)',
                  }}
                >
                  Welcome back
                </h1>
                <p style={{ margin: '6px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
                  Sign in with Google or your NEXORA email and password.
                </p>
              </div>

              <GoogleAuthButton
                onClick={handleGoogleLogin}
                loading={googleLoading}
                disabled={submitting}
              />

              <AuthDivider text="or continue with email" />

              <form
                onSubmit={handleLogin}
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <Input
                  label="Email address"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={emailError}
                  leadingIcon={<Mail size={16} />}
                  autoComplete="email"
                />

                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={passwordError}
                  leadingIcon={<Lock size={16} />}
                  autoComplete="current-password"
                  trailingAction={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--nx-text-secondary)',
                        display: 'inline-flex',
                      }}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  }
                />

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -6 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setResetError(null);
                      setResetSuccess(null);
                      setResetMode(true);
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--nx-brand)',
                      fontSize: 13,
                      fontWeight: 600,
                      padding: 0,
                    }}
                  >
                    Forgot password?
                  </button>
                </div>

                {formError && (
                  <div
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--nx-radius-md)',
                      backgroundColor: 'var(--nx-danger-bg)',
                      color: 'var(--nx-danger)',
                      fontSize: 13,
                    }}
                  >
                    <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{formError}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={submitting || googleLoading}
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </Button>
              </form>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 13.5,
                  color: 'var(--nx-text-secondary)',
                  paddingTop: 8,
                  borderTop: '1px solid var(--nx-border)',
                }}
              >
                <span>New to NEXORA?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--nx-brand)',
                    fontWeight: 600,
                    padding: '6px 0',
                  }}
                >
                  Create an account
                </button>
              </div>
            </>
          ) : (
            <>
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
                  Reset your password
                </h1>
                <p style={{ margin: '6px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
                  Enter your account email and we will send a Firebase password reset link.
                </p>
              </div>

              <form
                onSubmit={handlePasswordReset}
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <Input
                  label="Account email"
                  type="email"
                  placeholder="name@company.com"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  leadingIcon={<KeyRound size={16} />}
                  autoComplete="email"
                />

                {resetError && (
                  <div
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--nx-radius-md)',
                      backgroundColor: 'var(--nx-danger-bg)',
                      color: 'var(--nx-danger)',
                      fontSize: 13,
                    }}
                  >
                    <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{resetError}</span>
                  </div>
                )}

                {resetSuccess && (
                  <div
                    role="status"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--nx-radius-md)',
                      backgroundColor: 'rgba(22, 196, 127, 0.14)',
                      color: 'var(--nx-online)',
                      fontSize: 13,
                    }}
                  >
                    <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{resetSuccess}</span>
                  </div>
                )}

                <Button type="submit" variant="primary" size="lg" fullWidth disabled={resetting}>
                  {resetting ? 'Sending reset link...' : 'Send Reset Email'}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => setResetMode(false)}
                >
                  Back to Sign In
                </Button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
};

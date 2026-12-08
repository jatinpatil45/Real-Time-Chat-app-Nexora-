import React, { useState } from 'react';
import { AlertCircle, AtSign, Eye, EyeOff, Lock, Mail, Moon, Sun, User } from 'lucide-react';
import { Badge, Button, Input, NexoraLogo } from '../design-system/components';
import { AuthDivider, GoogleAuthButton } from '../components/GoogleAuthButton';
import { useTheme } from '../design-system/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import {
  continueWithGoogle,
  mapFirebaseError,
  registerUser,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../firebase/authService';
import type { AppSection } from '../navigation/useAppRoute';

interface RegisterScreenProps {
  onNavigate: (section: AppSection) => void;
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({ onNavigate }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isEmulatorMode } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogleSignUp = async () => {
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

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    const nameErr = validateDisplayName(displayName);
    const unameErr = validateUsername(username);
    const emailErr = validateEmail(email);
    const passErr = validatePassword(password);

    if (nameErr) nextErrors.displayName = nameErr;
    if (unameErr) nextErrors.username = unameErr;
    if (emailErr) nextErrors.email = emailErr;
    if (passErr) nextErrors.password = passErr;
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await registerUser({
        displayName,
        username,
        email,
        password,
      });
      onNavigate('messages');
    } catch (err) {
      setFormError(mapFirebaseError(err));
    } finally {
      setSubmitting(false);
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
              Create your account
            </h1>
            <p style={{ margin: '6px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
              Continue with Google or register with email—we&apos;ll send a verification mail to confirm your address.
            </p>
          </div>

          <GoogleAuthButton
            onClick={handleGoogleSignUp}
            loading={googleLoading}
            disabled={submitting}
          />

          <AuthDivider text="or register with email" />

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Input
              label="Full name"
              placeholder="Alex Mercer"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              error={errors.displayName}
              leadingIcon={<User size={16} />}
              autoComplete="name"
            />

            <Input
              label="Unique username"
              placeholder="alex.mercer"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={errors.username}
              helperText="Reserved atomically (case-insensitive uniqueness via Firestore transaction)."
              leadingIcon={<AtSign size={16} />}
              autoComplete="username"
            />

            <Input
              label="Email address"
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              leadingIcon={<Mail size={16} />}
              autoComplete="email"
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              leadingIcon={<Lock size={16} />}
              autoComplete="new-password"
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

            <Input
              label="Confirm password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={errors.confirmPassword}
              leadingIcon={<Lock size={16} />}
              autoComplete="new-password"
            />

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
              {submitting ? 'Creating account...' : 'Create Account'}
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
            <span>Already have an account?</span>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--nx-brand)',
                fontWeight: 600,
                padding: '6px 0',
              }}
            >
              Sign in
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

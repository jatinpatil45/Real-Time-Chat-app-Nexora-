import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, Moon, Sun } from 'lucide-react';
import {
  Button,
  Input,
  NexoraLogo,
  PhaseBanner,
} from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import type { AppSection } from '../navigation/useAppRoute';

interface LoginScreenProps {
  onNavigate: (section: AppSection) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onNavigate }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    let valid = true;

    if (!email.trim() || !email.includes('@')) {
      setEmailError('Enter a valid email address.');
      valid = false;
    } else {
      setEmailError('');
    }

    if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      valid = false;
    } else {
      setPasswordError('');
    }

    if (!valid) {
      setStatusMessage(null);
      return;
    }

    setStatusMessage(
      'Firebase Authentication will be wired in Phase 2 (project: nexora-messaging-app). No fake login session was created. Use "Preview Workspace UI" below to inspect the app screens.',
    );
  };

  return (
    <div className="nx-auth-page">
      <header className="nx-auth-topbar">
        <NexoraLogo size={36} showWordmark />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            style={{ backgroundColor: 'var(--nx-bg-panel)', border: '1px solid var(--nx-border)' }}
          >
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onNavigate('messages')}
            leftIcon={<ArrowRight size={15} />}
          >
            Preview Workspace UI
          </Button>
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
              Welcome back
            </h1>
            <p style={{ margin: '6px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
              Sign in to continue to your NEXORA workspace.
            </p>
          </div>

          <PhaseBanner message="Login UI foundation only. Real Firebase Authentication will be enabled in Phase 2." />

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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

            {statusMessage && <PhaseBanner title="Not Connected Yet" message={statusMessage} />}

            <Button type="submit" variant="primary" size="lg" fullWidth>
              Sign In
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() =>
                setStatusMessage(
                  'Google Sign-In OAuth will be connected to Firebase Auth in Phase 2.',
                )
              }
            >
              Continue with Google
            </Button>
          </form>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 13.5,
              color: 'var(--nx-text-secondary)',
              paddingTop: 4,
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
        </div>
      </main>
    </div>
  );
};

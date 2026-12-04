import React, { useState } from 'react';
import { ArrowRight, AtSign, Eye, EyeOff, Lock, Mail, Moon, Sun, User } from 'lucide-react';
import {
  Button,
  Input,
  NexoraLogo,
  PhaseBanner,
} from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import type { AppSection } from '../navigation/useAppRoute';

interface RegisterScreenProps {
  onNavigate: (section: AppSection) => void;
}

const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;

export const RegisterScreen: React.FC<RegisterScreenProps> = ({ onNavigate }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!displayName.trim() || displayName.trim().length < 2) {
      nextErrors.displayName = 'Display name must be at least 2 characters.';
    }
    if (!USERNAME_REGEX.test(username.trim())) {
      nextErrors.username = 'Use 3–30 lowercase letters, numbers, underscores, or dots.';
    }
    if (!email.trim() || !email.includes('@')) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setStatusMessage(null);
      return;
    }

    setStatusMessage(
      'Account registration and unique username reservation (Firestore usernames/{handle}) will be connected in Phase 2. No fake account was created.',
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
              Create your account
            </h1>
            <p style={{ margin: '6px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
              One unified NEXORA identity for Web and Android.
            </p>
          </div>

          <PhaseBanner message="Registration UI foundation only. Real Firebase Auth signup will be enabled in Phase 2." />

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Input
              label="Full name"
              placeholder="Alex Mercer"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              error={errors.displayName}
              leadingIcon={<User size={16} />}
            />

            <Input
              label="Username"
              placeholder="alex.mercer"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              error={errors.username}
              helperText="Matches Firestore schema: lowercase a-z, 0-9, _ or ."
              leadingIcon={<AtSign size={16} />}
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

            {statusMessage && <PhaseBanner title="Not Connected Yet" message={statusMessage} />}

            <Button type="submit" variant="primary" size="lg" fullWidth>
              Create Account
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

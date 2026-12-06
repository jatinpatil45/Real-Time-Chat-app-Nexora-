import type { FirestoreTimestampLike } from './types';

export function timestampToMillis(ts: FirestoreTimestampLike | null | undefined): number | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') {
    return ts.toDate().getTime();
  }
  if (typeof ts.seconds === 'number') {
    return ts.seconds * 1000 + Math.floor((ts.nanoseconds ?? 0) / 1_000_000);
  }
  return null;
}

export function formatMessageTime(ts: FirestoreTimestampLike | null | undefined): string {
  const ms = timestampToMillis(ts);
  if (ms === null) return 'Sending...';
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatChatListTime(ts: FirestoreTimestampLike | null | undefined): string {
  const ms = timestampToMillis(ts);
  if (ms === null) return '';

  const date = new Date(ms);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 86_400_000);

  if (date >= startOfToday) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (date >= startOfYesterday) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(millis: number | null | undefined): string {
  if (!millis) return 'Offline';
  const diffMs = Date.now() - millis;
  if (diffMs < 60_000) return 'Last seen just now';

  const date = new Date(millis);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 86_400_000);

  if (date >= startOfToday) {
    return `Last seen today at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (date >= startOfYesterday) {
    return `Last seen yesterday at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

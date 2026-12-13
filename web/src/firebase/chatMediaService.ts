import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './config';
import { timestampToMillis } from './formatTime';
import type { ChatMessage, SharedLinkItem, UserProfile } from './types';

export const GALLERY_PAGE_SIZE = 30;
export const LINKS_SCAN_PAGE_SIZE = 80;

const URL_REGEX = /\b((?:https?:\/\/|www\.)[^\s<>"'`)\]]+)/gi;

function normalizeSafeUrl(raw: string): string | null {
  const trimmed = raw.replace(/[.,!?;:]+$/, '');
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractLinksFromMessage(msg: ChatMessage): SharedLinkItem[] {
  if (msg.deleted || !msg.text) return [];
  const matches = msg.text.match(URL_REGEX);
  if (!matches || matches.length === 0) return [];

  const seen = new Set<string>();
  const results: SharedLinkItem[] = [];

  matches.forEach((rawMatch, idx) => {
    const safeUrl = normalizeSafeUrl(rawMatch);
    if (!safeUrl || seen.has(safeUrl)) return;
    seen.add(safeUrl);

    try {
      const parsed = new URL(safeUrl);
      const domain = parsed.hostname.replace(/^www\./i, '');
      const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
      const title = cleanPath
        ? `${domain}${cleanPath.slice(0, 48)}${cleanPath.length > 48 ? '…' : ''}`
        : domain;

      results.push({
        id: `${msg.messageId}_link_${idx}`,
        url: safeUrl,
        domain,
        title,
        messageId: msg.messageId,
        senderId: msg.senderId,
        messageText: msg.text,
        createdAt: msg.createdAt,
      });
    } catch {
      // ignore malformed URL
    }
  });

  return results;
}

export interface TextLinkSegment {
  text: string;
  href?: string;
}

export function splitTextWithSafeLinks(text: string): TextLinkSegment[] {
  const segments: TextLinkSegment[] = [];
  let lastIndex = 0;
  const regex = new RegExp(URL_REGEX.source, 'gi');
  let match: RegExpExecArray | null = regex.exec(text);

  while (match !== null) {
    const start = match.index;
    const raw = match[0];
    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start) });
    }
    const safeHref = normalizeSafeUrl(raw);
    if (safeHref) {
      segments.push({ text: raw, href: safeHref });
    } else {
      segments.push({ text: raw });
    }
    lastIndex = start + raw.length;
    match = regex.exec(text);
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ text }];
}

function isAfterClear(msg: ChatMessage, clearedAtMs: number | null): boolean {
  if (!clearedAtMs) return true;
  const msgMs = timestampToMillis(msg.createdAt);
  if (msgMs === null) return true;
  return msgMs > clearedAtMs;
}

export interface PagedMessagesResult {
  items: ChatMessage[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export interface PagedLinksResult {
  items: SharedLinkItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Fetches paginated shared images and videos directly from chats/{chatId}/messages
 * (existing Firestore messages are the single source of truth — zero duplication).
 */
export async function fetchChatMediaPage(
  chatId: string,
  clearedAtMs: number | null = null,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = GALLERY_PAGE_SIZE,
): Promise<PagedMessagesResult> {
  const col = collection(db, 'chats', chatId, 'messages');
  const constraints = [
    where('deleted', '==', false),
    where('type', 'in', ['image', 'video']),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ];

  const snap = await getDocs(query(col, ...constraints));
  const docs = snap.docs;
  const items = docs
    .map((d) => d.data() as ChatMessage)
    .filter((m) => Boolean(m.media?.url) && isAfterClear(m, clearedAtMs));

  return {
    items,
    lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= pageSize,
  };
}

/**
 * Fetches paginated shared documents (PDF, DOCX, XLSX, TXT, ZIP, etc.) directly from chats/{chatId}/messages.
 */
export async function fetchChatDocumentsPage(
  chatId: string,
  clearedAtMs: number | null = null,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = GALLERY_PAGE_SIZE,
): Promise<PagedMessagesResult> {
  const col = collection(db, 'chats', chatId, 'messages');
  const constraints = [
    where('deleted', '==', false),
    where('type', '==', 'document'),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ];

  const snap = await getDocs(query(col, ...constraints));
  const docs = snap.docs;
  const items = docs
    .map((d) => d.data() as ChatMessage)
    .filter((m) => Boolean(m.media?.url) && isAfterClear(m, clearedAtMs));

  return {
    items,
    lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= pageSize,
  };
}

/**
 * Fetches paginated text messages and extracts safe URLs automatically for the Links tab.
 */
export async function fetchChatLinksPage(
  chatId: string,
  clearedAtMs: number | null = null,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = LINKS_SCAN_PAGE_SIZE,
): Promise<PagedLinksResult> {
  const col = collection(db, 'chats', chatId, 'messages');
  const constraints = [
    where('deleted', '==', false),
    where('type', '==', 'text'),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ];

  const snap = await getDocs(query(col, ...constraints));
  const docs = snap.docs;
  const items: SharedLinkItem[] = [];

  for (const d of docs) {
    const msg = d.data() as ChatMessage;
    if (!isAfterClear(msg, clearedAtMs)) continue;
    items.push(...extractLinksFromMessage(msg));
  }

  return {
    items,
    lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= pageSize,
  };
}

export interface ChatSharedOverview {
  mediaPreview: ChatMessage[];
  mediaCount: number;
  linksCount: number;
  docsCount: number;
  totalCount: number;
}

export async function fetchChatSharedOverview(
  chatId: string,
  clearedAtMs: number | null = null,
): Promise<ChatSharedOverview> {
  const [mediaRes, docsRes, linksRes] = await Promise.all([
    fetchChatMediaPage(chatId, clearedAtMs, null, 40),
    fetchChatDocumentsPage(chatId, clearedAtMs, null, 40),
    fetchChatLinksPage(chatId, clearedAtMs, null, 100),
  ]);

  const mediaCount = mediaRes.items.length;
  const docsCount = docsRes.items.length;
  const linksCount = linksRes.items.length;

  return {
    mediaPreview: mediaRes.items.slice(0, 12),
    mediaCount,
    linksCount,
    docsCount,
    totalCount: mediaCount + docsCount + linksCount,
  };
}

export function getDocumentExtensionLabel(fileName: string, mimeType: string): string {
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase() : '';
  if (ext && ext.length <= 5) return ext;
  if (mimeType.includes('pdf')) return 'PDF';
  if (mimeType.includes('word')) return 'DOCX';
  if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return 'XLSX';
  if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return 'PPTX';
  if (mimeType.includes('zip')) return 'ZIP';
  return 'FILE';
}

export function exportChatTranscript(params: {
  chatTitle: string;
  messages: ChatMessage[];
  currentUid: string;
  peersByUid: Record<string, UserProfile>;
}): void {
  const lines = [
    `NEXORA Chat Export — ${params.chatTitle}`,
    `Exported: ${new Date().toLocaleString()}`,
    '------------------------------------------------------------',
    '',
  ];

  for (const msg of params.messages) {
    const ms = timestampToMillis(msg.createdAt);
    const stamp = ms ? new Date(ms).toLocaleString() : 'Pending';
    const sender =
      msg.senderId === params.currentUid
        ? 'You'
        : params.peersByUid[msg.senderId]?.displayName || msg.senderId;

    if (msg.deleted) {
      lines.push(`[${stamp}] ${sender}: (deleted message)`);
    } else if (msg.media) {
      const extra = msg.text ? ` — ${msg.text}` : '';
      lines.push(`[${stamp}] ${sender}: [${msg.type.toUpperCase()}: ${msg.media.fileName}]${extra}`);
    } else {
      lines.push(`[${stamp}] ${sender}: ${msg.text}`);
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTitle = params.chatTitle.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 40) || 'chat';
  a.href = url;
  a.download = `nexora_${safeTitle}_export.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

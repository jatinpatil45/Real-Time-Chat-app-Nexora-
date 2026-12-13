import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { storage } from './config';
import type { MediaAttachmentMetadata } from './types';

export type MediaMessageKind = 'image' | 'video' | 'audio' | 'document';

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);
const DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const MAX_SIZE_BYTES: Record<MediaMessageKind, number> = {
  image: 10 * 1024 * 1024, // 10 MB
  video: 50 * 1024 * 1024, // 50 MB
  audio: 15 * 1024 * 1024, // 15 MB
  document: 25 * 1024 * 1024, // 25 MB
};

const FOLDER_BY_KIND: Record<MediaMessageKind, string> = {
  image: 'images',
  video: 'videos',
  audio: 'audio',
  document: 'documents',
};

function sanitizeFileName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
  return cleaned || `file_${Date.now()}`;
}

export function classifyAndValidateChatFile(file: File): {
  kind: MediaMessageKind;
  safeFileName: string;
  mimeType: string;
} {
  const mimeType = file.type || '';
  let kind: MediaMessageKind | null = null;

  if (IMAGE_MIME_TYPES.has(mimeType)) {
    kind = 'image';
  } else if (VIDEO_MIME_TYPES.has(mimeType)) {
    kind = 'video';
  } else if (AUDIO_MIME_TYPES.has(mimeType)) {
    kind = 'audio';
  } else if (DOCUMENT_MIME_TYPES.has(mimeType)) {
    kind = 'document';
  }

  if (!kind) {
    throw new Error(
      `Unsupported file type (${mimeType || 'unknown'}). Allowed: JPEG/PNG/WebP/GIF images, MP4/WebM/MOV videos, MP3/M4A/OGG/WAV/AAC audio, and PDF/TXT/Office/ZIP documents.`,
    );
  }

  const maxBytes = MAX_SIZE_BYTES[kind];
  if (file.size <= 0 || file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`${kind[0].toUpperCase() + kind.slice(1)} files must be ${maxMb} MB or smaller.`);
  }

  return { kind, safeFileName: sanitizeFileName(file.name), mimeType };
}

function uploadResumableFile(
  path: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const targetRef = storageRef(storage, path);
    const task = uploadBytesResumable(targetRef, file, { contentType });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress?.(pct);
        }
      },
      (err) => reject(err),
      async () => {
        try {
          onProgress?.(100);
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (urlErr) {
          reject(urlErr);
        }
      },
    );
  });
}

export async function uploadChatMediaWithProgress(params: {
  chatId: string;
  messageId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<{ kind: MediaMessageKind; media: MediaAttachmentMetadata }> {
  const { kind, safeFileName, mimeType } = classifyAndValidateChatFile(params.file);
  const folder = FOLDER_BY_KIND[kind];
  const storagePath = `chats/${params.chatId}/${folder}/${params.messageId}/${safeFileName}`;
  const url = await uploadResumableFile(storagePath, params.file, mimeType, params.onProgress);

  return {
    kind,
    media: {
      url,
      storagePath,
      fileName: params.file.name.slice(0, 255),
      mimeType,
      sizeBytes: params.file.size,
    },
  };
}

export async function uploadGroupAvatarWithProgress(params: {
  chatId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  if (!AVATAR_MIME_TYPES.has(params.file.type)) {
    throw new Error('Group image must be a JPEG, PNG, or WebP file.');
  }
  if (params.file.size <= 0 || params.file.size > 5 * 1024 * 1024) {
    throw new Error('Group image must be 5 MB or smaller.');
  }

  const ext =
    params.file.type === 'image/png' ? 'png' : params.file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `groups/${params.chatId}/avatar/avatar_${Date.now()}.${ext}`;
  return uploadResumableFile(path, params.file, params.file.type, params.onProgress);
}

/**
 * Uploads a private per-user chat wallpaper image to Firebase Storage
 * under wallpapers/{uid}/{chatId}/wp_{timestamp}.{ext} (JPEG/PNG/WebP, 10 MB max).
 */
export async function uploadChatWallpaperWithProgress(params: {
  uid: string;
  chatId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  if (!AVATAR_MIME_TYPES.has(params.file.type)) {
    throw new Error('Wallpaper image must be a JPEG, PNG, or WebP file.');
  }
  if (params.file.size <= 0 || params.file.size > 10 * 1024 * 1024) {
    throw new Error('Wallpaper image must be 10 MB or smaller.');
  }

  const ext =
    params.file.type === 'image/png' ? 'png' : params.file.type === 'image/webp' ? 'webp' : 'jpg';
  const safeChatId = params.chatId.replace(/[^A-Za-z0-9._-]/g, '_');
  const path = `wallpapers/${params.uid}/${safeChatId}/wp_${Date.now()}.${ext}`;
  return uploadResumableFile(path, params.file, params.file.type, params.onProgress);
}

import React, { useCallback, useEffect, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Play,
  Share2,
  X,
} from 'lucide-react';
import { Button } from '../design-system/components';
import {
  fetchChatDocumentsPage,
  fetchChatLinksPage,
  fetchChatMediaPage,
  fetchChatSharedOverview,
  getDocumentExtensionLabel,
  type ChatSharedOverview,
} from '../firebase/chatMediaService';
import { formatChatListTime, formatFileSize } from '../firebase/formatTime';
import type { ChatMessage, SharedLinkItem, UserProfile } from '../firebase/types';

export type MediaGalleryTab = 'media' | 'links' | 'documents';

async function shareOrCopyUrl(title: string, url: string): Promise<string> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'Shared successfully.';
    } catch {
      // User cancelled share or share unavailable — fallback to clipboard
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
    return 'Link copied to clipboard.';
  }
  return url;
}

// ============================================================================
// Full-screen Media Lightbox Viewer (Images & Videos)
// ============================================================================
interface MediaLightboxProps {
  message: ChatMessage;
  senderLabel: string;
  onClose: () => void;
  onJumpToMessage?: (messageId: string) => void;
}

export const MediaLightboxModal: React.FC<MediaLightboxProps> = ({
  message,
  senderLabel,
  onClose,
  onJumpToMessage,
}) => {
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!message.media) return null;

  const handleShare = async () => {
    try {
      const result = await shareOrCopyUrl(message.media!.fileName, message.media!.url);
      setNotice(result);
      window.setTimeout(() => setNotice(null), 2500);
    } catch {
      setNotice('Unable to share item.');
    }
  };

  return (
    <div
      className="nx-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${message.media.fileName}`}
      onClick={onClose}
    >
      <div className="nx-lightbox-topbar" onClick={(e) => e.stopPropagation()}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#FFFFFF' }}>{senderLabel}</div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
            {message.media.fileName} · {formatFileSize(message.media.sizeBytes)} ·{' '}
            {formatChatListTime(message.createdAt)}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {onJumpToMessage && (
            <button
              type="button"
              className="nx-lightbox-btn"
              onClick={() => {
                onClose();
                onJumpToMessage(message.messageId);
              }}
              title="Show in chat"
              aria-label="Show in chat"
            >
              <MessageSquare size={17} />
            </button>
          )}
          <button
            type="button"
            className="nx-lightbox-btn"
            onClick={handleShare}
            title="Share or copy link"
            aria-label="Share"
          >
            <Share2 size={17} />
          </button>
          <a
            href={message.media.url}
            download={message.media.fileName}
            target="_blank"
            rel="noopener noreferrer"
            className="nx-lightbox-btn"
            title="Download"
            aria-label={`Download ${message.media.fileName}`}
          >
            <Download size={17} />
          </a>
          <button
            type="button"
            className="nx-lightbox-btn"
            onClick={onClose}
            title="Close viewer"
            aria-label="Close viewer"
          >
            <X size={19} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="nx-lightbox-toast" onClick={(e) => e.stopPropagation()}>
          {notice}
        </div>
      )}

      <div className="nx-lightbox-stage" onClick={(e) => e.stopPropagation()}>
        {message.type === 'video' ? (
          <video
            src={message.media.url}
            controls
            autoPlay
            style={{ maxWidth: '92vw', maxHeight: '78vh', borderRadius: 12, background: '#000' }}
          />
        ) : (
          <img
            src={message.media.url}
            alt={message.media.fileName}
            style={{
              maxWidth: '92vw',
              maxHeight: '78vh',
              objectFit: 'contain',
              borderRadius: 10,
            }}
          />
        )}
        {message.text && (
          <div
            style={{
              marginTop: 12,
              maxWidth: 600,
              textAlign: 'center',
              color: '#F8FAFC',
              fontSize: 13.5,
              padding: '6px 14px',
              borderRadius: 10,
              backgroundColor: 'rgba(15, 23, 42, 0.72)',
            }}
          >
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// WhatsApp-Inspired "Media, links and docs" Preview Section (for Chat Info)
// ============================================================================
interface MediaLinksDocsPreviewCardProps {
  chatId: string;
  clearedAtMs: number | null;
  onOpenGallery: (initialTab?: MediaGalleryTab) => void;
  onQuickViewMedia?: (msg: ChatMessage) => void;
}

export const MediaLinksDocsPreviewCard: React.FC<MediaLinksDocsPreviewCardProps> = ({
  chatId,
  clearedAtMs,
  onOpenGallery,
  onQuickViewMedia,
}) => {
  const [overview, setOverview] = useState<ChatSharedOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchChatSharedOverview(chatId, clearedAtMs)
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch(() => {
        if (active) {
          setOverview({
            mediaPreview: [],
            mediaCount: 0,
            linksCount: 0,
            docsCount: 0,
            totalCount: 0,
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [chatId, clearedAtMs]);

  const totalCount = overview?.totalCount ?? 0;
  const thumbnails = overview?.mediaPreview ?? [];

  return (
    <div className="nx-info-card">
      <button
        type="button"
        className="nx-media-preview-header"
        onClick={() => onOpenGallery('media')}
        aria-label={`Open Media, links and docs (${totalCount} items)`}
      >
        <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--nx-text-primary)' }}>
          Media, links and docs
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--nx-text-secondary)',
          }}
        >
          <span>{loading ? '…' : totalCount}</span>
          <ChevronRight size={16} />
        </span>
      </button>

      {!loading && thumbnails.length > 0 && (
        <div className="nx-media-strip" role="list" aria-label="Shared media preview">
          {thumbnails.map((msg) => (
            <button
              key={msg.messageId}
              type="button"
              role="listitem"
              className="nx-media-strip-thumb"
              onClick={() => (onQuickViewMedia ? onQuickViewMedia(msg) : onOpenGallery('media'))}
              aria-label={`View ${msg.media?.fileName ?? msg.type}`}
            >
              {msg.type === 'video' ? (
                <>
                  <video
                    src={msg.media?.url}
                    muted
                    preload="metadata"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="nx-video-badge">
                    <Play size={11} fill="#FFFFFF" />
                  </span>
                </>
              ) : (
                <img
                  src={msg.media?.url}
                  alt={msg.media?.fileName ?? 'Shared photo'}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              )}
            </button>
          ))}

          {overview && overview.mediaCount > thumbnails.length && (
            <button
              type="button"
              className="nx-media-strip-more"
              onClick={() => onOpenGallery('media')}
            >
              +{overview.mediaCount - thumbnails.length}
            </button>
          )}
        </div>
      )}

      {!loading && thumbnails.length === 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12.5,
            color: 'var(--nx-text-muted)',
            paddingTop: 4,
          }}
        >
          <span>
            {totalCount > 0
              ? `${overview?.linksCount ?? 0} links · ${overview?.docsCount ?? 0} docs shared`
              : 'No shared media, links, or documents yet.'}
          </span>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Full 3-Tab Media, Links & Documents Gallery Screen
// ============================================================================
interface ChatMediaGalleryProps {
  chatId: string;
  chatTitle: string;
  currentUid: string;
  peersByUid: Record<string, UserProfile>;
  clearedAtMs: number | null;
  initialTab?: MediaGalleryTab;
  onBack: () => void;
  onJumpToMessage: (messageId: string) => void;
}

export const ChatMediaGallery: React.FC<ChatMediaGalleryProps> = ({
  chatId,
  chatTitle,
  currentUid,
  peersByUid,
  clearedAtMs,
  initialTab = 'media',
  onBack,
  onJumpToMessage,
}) => {
  const [activeTab, setActiveTab] = useState<MediaGalleryTab>(initialTab);

  // Media state
  const [mediaItems, setMediaItems] = useState<ChatMessage[]>([]);
  const [mediaCursor, setMediaCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [mediaHasMore, setMediaHasMore] = useState(false);

  // Links state
  const [linkItems, setLinkItems] = useState<SharedLinkItem[]>([]);
  const [linkCursor, setLinkCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [linkHasMore, setLinkHasMore] = useState(false);

  // Docs state
  const [docItems, setDocItems] = useState<ChatMessage[]>([]);
  const [docCursor, setDocCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [docHasMore, setDocHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [lightboxMsg, setLightboxMsg] = useState<ChatMessage | null>(null);
  const [expandedLinkContextId, setExpandedLinkContextId] = useState<string | null>(null);

  const resolveSender = (uid: string) =>
    uid === currentUid ? 'You' : peersByUid[uid]?.displayName || 'Member';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      fetchChatMediaPage(chatId, clearedAtMs, null),
      fetchChatLinksPage(chatId, clearedAtMs, null),
      fetchChatDocumentsPage(chatId, clearedAtMs, null),
    ])
      .then(([mRes, lRes, dRes]) => {
        if (!active) return;
        setMediaItems(mRes.items);
        setMediaCursor(mRes.lastDoc);
        setMediaHasMore(mRes.hasMore);

        setLinkItems(lRes.items);
        setLinkCursor(lRes.lastDoc);
        setLinkHasMore(lRes.hasMore);

        setDocItems(dRes.items);
        setDocCursor(dRes.lastDoc);
        setDocHasMore(dRes.hasMore);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load shared gallery.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [chatId, clearedAtMs]);

  const loadMoreActiveTab = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      if (activeTab === 'media' && mediaCursor) {
        const res = await fetchChatMediaPage(chatId, clearedAtMs, mediaCursor);
        setMediaItems((prev) => [...prev, ...res.items]);
        setMediaCursor(res.lastDoc);
        setMediaHasMore(res.hasMore);
      } else if (activeTab === 'links' && linkCursor) {
        const res = await fetchChatLinksPage(chatId, clearedAtMs, linkCursor);
        setLinkItems((prev) => [...prev, ...res.items]);
        setLinkCursor(res.lastDoc);
        setLinkHasMore(res.hasMore);
      } else if (activeTab === 'documents' && docCursor) {
        const res = await fetchChatDocumentsPage(chatId, clearedAtMs, docCursor);
        setDocItems((prev) => [...prev, ...res.items]);
        setDocCursor(res.lastDoc);
        setDocHasMore(res.hasMore);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load more items.');
    } finally {
      setLoadingMore(false);
    }
  }, [activeTab, chatId, clearedAtMs, docCursor, linkCursor, loadingMore, mediaCursor]);

  const handleShareItem = async (title: string, url: string) => {
    try {
      const msg = await shareOrCopyUrl(title, url);
      setToast(msg);
      window.setTimeout(() => setToast(null), 2200);
    } catch {
      setToast('Unable to share link.');
    }
  };

  return (
    <section className="nx-subview-panel" aria-label="Media, Links and Docs">
      <header className="nx-subview-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={onBack}
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: 16.5,
                fontWeight: 700,
                color: 'var(--nx-text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {chatTitle}
            </h2>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Media, links and docs · {mediaItems.length + linkItems.length + docItems.length} total
            </div>
          </div>
        </div>
      </header>

      {/* 3-Tab Strip */}
      <div className="nx-gallery-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'media'}
          className="nx-gallery-tab"
          data-active={activeTab === 'media'}
          onClick={() => setActiveTab('media')}
        >
          <ImageIcon size={15} />
          <span>MEDIA ({mediaItems.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'links'}
          className="nx-gallery-tab"
          data-active={activeTab === 'links'}
          onClick={() => setActiveTab('links')}
        >
          <Link2 size={15} />
          <span>LINKS ({linkItems.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'documents'}
          className="nx-gallery-tab"
          data-active={activeTab === 'documents'}
          onClick={() => setActiveTab('documents')}
        >
          <FileText size={15} />
          <span>DOCUMENTS ({docItems.length})</span>
        </button>
      </div>

      <div className="nx-subview-body">
        {toast && (
          <div
            role="status"
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor: 'var(--nx-brand-container)',
              color: 'var(--nx-brand)',
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor: 'var(--nx-danger-bg)',
              color: 'var(--nx-danger)',
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--nx-text-secondary)' }}>
            Loading shared items...
          </div>
        ) : (
          <>
            {/* TAB 1: MEDIA */}
            {activeTab === 'media' && (
              <>
                {mediaItems.length === 0 ? (
                  <div className="nx-gallery-empty">
                    <Film size={28} style={{ color: 'var(--nx-text-muted)' }} />
                    <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)' }}>
                      No shared photos or videos
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                      Images and videos sent in this conversation will appear here.
                    </div>
                  </div>
                ) : (
                  <div className="nx-media-grid">
                    {mediaItems.map((msg) => (
                      <button
                        key={msg.messageId}
                        type="button"
                        className="nx-media-grid-item"
                        onClick={() => setLightboxMsg(msg)}
                        aria-label={`Open ${msg.media?.fileName ?? msg.type}`}
                      >
                        {msg.type === 'video' ? (
                          <>
                            <video
                              src={msg.media?.url}
                              muted
                              preload="metadata"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                            <span className="nx-video-badge">
                              <Play size={12} fill="#FFFFFF" />
                            </span>
                          </>
                        ) : (
                          <img
                            src={msg.media?.url}
                            alt={msg.media?.fileName ?? 'Shared image'}
                            loading="lazy"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        )}
                        <span className="nx-media-grid-date">
                          {formatChatListTime(msg.createdAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {mediaHasMore && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loadingMore}
                      onClick={loadMoreActiveTab}
                    >
                      {loadingMore ? 'Loading...' : 'Load more media'}
                    </Button>
                  </div>
                )}
              </>
            )}

            {/* TAB 2: LINKS */}
            {activeTab === 'links' && (
              <>
                {linkItems.length === 0 ? (
                  <div className="nx-gallery-empty">
                    <Link2 size={28} style={{ color: 'var(--nx-text-muted)' }} />
                    <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)' }}>
                      No shared links
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                      URLs shared in messages are automatically indexed here.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {linkItems.map((item) => {
                      const showCtx = expandedLinkContextId === item.id;
                      return (
                        <div key={item.id} className="nx-gallery-list-card">
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                            <div className="nx-gallery-file-badge">
                              <Link2 size={18} />
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontWeight: 600,
                                  fontSize: 13.5,
                                  color: 'var(--nx-brand)',
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  wordBreak: 'break-all',
                                }}
                              >
                                <span>{item.title}</span>
                                <ExternalLink size={12} style={{ flexShrink: 0 }} />
                              </a>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: 'var(--nx-text-secondary)',
                                  marginTop: 2,
                                }}
                              >
                                {item.domain} · {resolveSender(item.senderId)} ·{' '}
                                {formatChatListTime(item.createdAt)}
                              </div>

                              {showCtx && (
                                <div
                                  style={{
                                    marginTop: 8,
                                    padding: '8px 10px',
                                    borderRadius: 'var(--nx-radius-sm)',
                                    backgroundColor: 'var(--nx-bg-elevated)',
                                    fontSize: 12.5,
                                    color: 'var(--nx-text-primary)',
                                    wordBreak: 'break-word',
                                  }}
                                >
                                  {item.messageText}
                                </div>
                              )}

                              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="nx-mini-pill-btn"
                                  onClick={() =>
                                    setExpandedLinkContextId(showCtx ? null : item.id)
                                  }
                                >
                                  {showCtx ? 'Hide context' : 'Message context'}
                                </button>
                                <button
                                  type="button"
                                  className="nx-mini-pill-btn"
                                  onClick={() => onJumpToMessage(item.messageId)}
                                >
                                  <MessageSquare size={12} /> Show in chat
                                </button>
                                <button
                                  type="button"
                                  className="nx-mini-pill-btn"
                                  onClick={() => void handleShareItem(item.title, item.url)}
                                >
                                  <Share2 size={12} /> Share
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {linkHasMore && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loadingMore}
                      onClick={loadMoreActiveTab}
                    >
                      {loadingMore ? 'Scanning older messages...' : 'Scan older messages for links'}
                    </Button>
                  </div>
                )}
              </>
            )}

            {/* TAB 3: DOCUMENTS */}
            {activeTab === 'documents' && (
              <>
                {docItems.length === 0 ? (
                  <div className="nx-gallery-empty">
                    <FileText size={28} style={{ color: 'var(--nx-text-muted)' }} />
                    <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)' }}>
                      No shared documents
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                      PDFs, Word, Excel, PowerPoint, and ZIP files shared here will appear in this
                      tab.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {docItems.map((msg) => {
                      const media = msg.media;
                      if (!media) return null;
                      const ext = getDocumentExtensionLabel(media.fileName, media.mimeType);
                      return (
                        <div key={msg.messageId} className="nx-gallery-list-card">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div className="nx-gallery-file-badge">
                              <span style={{ fontSize: 10.5, fontWeight: 800 }}>{ext}</span>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  fontSize: 13.5,
                                  color: 'var(--nx-text-primary)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {media.fileName}
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: 'var(--nx-text-secondary)',
                                  marginTop: 2,
                                }}
                              >
                                {ext} · {formatFileSize(media.sizeBytes)} ·{' '}
                                {resolveSender(msg.senderId)} · {formatChatListTime(msg.createdAt)}
                              </div>
                              {msg.text && (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: 'var(--nx-text-muted)',
                                    marginTop: 4,
                                  }}
                                >
                                  “{msg.text}”
                                </div>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                            <a
                              href={media.url}
                              download={media.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="nx-mini-pill-btn nx-mini-pill-primary"
                            >
                              <Download size={12} /> Download
                            </a>
                            <button
                              type="button"
                              className="nx-mini-pill-btn"
                              onClick={() => void handleShareItem(media.fileName, media.url)}
                            >
                              <Share2 size={12} /> Share
                            </button>
                            <button
                              type="button"
                              className="nx-mini-pill-btn"
                              onClick={() => onJumpToMessage(msg.messageId)}
                            >
                              <MessageSquare size={12} /> Show in chat
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {docHasMore && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loadingMore}
                      onClick={loadMoreActiveTab}
                    >
                      {loadingMore ? 'Loading...' : 'Load more documents'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {lightboxMsg && (
        <MediaLightboxModal
          message={lightboxMsg}
          senderLabel={resolveSender(lightboxMsg.senderId)}
          onClose={() => setLightboxMsg(null)}
          onJumpToMessage={onJumpToMessage}
        />
      )}
    </section>
  );
};

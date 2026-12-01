import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Paperclip,
  Send,
  FileText,
  Calendar,
  Camera,
  X,
  Eye,
  RefreshCw,
  Download,
} from 'lucide-react';
import { useAuth, ROLE_LABELS } from '../context/AuthContext';
import { fetchDriveFileUrl, prepareAttachment } from '../services/api';
import { getChatDisplayName, formatDateDivider } from '../utils/chatHelpers';
import AppointmentComposerModal from './AppointmentComposerModal';

function DriveImage({ fileId, fileUrl, fileName, session, onPreview }) {
  const [url, setUrl] = useState(fileUrl || null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (fileUrl) {
      setUrl(fileUrl);
      return;
    }
    let mounted = true;
    fetchDriveFileUrl(fileId, session, fileUrl)
      .then((u) => {
        if (mounted) setUrl(u);
      })
      .catch(() => {
        if (mounted) setErr(true);
      });
    return () => {
      mounted = false;
    };
  }, [fileId, fileUrl, session]);

  if (err) return <span style={{ fontSize: 12, color: '#b00020' }}>⚠ Could not load image</span>;
  if (!url) {
    return (
      <div
        style={{
          width: 200,
          height: 120,
          borderRadius: 8,
          background: '#f2eaef',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          color: 'var(--muted)',
          marginBottom: 6,
        }}
      >
        Loading photo…
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={fileName || 'Skin/Hair photo'}
      className="msg-img"
      onClick={() => onPreview(url)}
    />
  );
}

function DrivePdfLink({ fileId, fileUrl, fileName, session }) {
  const [opening, setOpening] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const safeName = (() => {
    const base = (fileName || 'lab-report.pdf').trim();
    return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
  })();

  const handleOpen = async (e) => {
    e.preventDefault();
    setOpening(true);
    try {
      const url = await fetchDriveFileUrl(fileId, session, fileUrl);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      alert(err.message || 'Could not open PDF report.');
    } finally {
      setOpening(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const url = await fetchDriveFileUrl(fileId, session, fileUrl);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      alert(err.message || 'Could not download PDF report.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="msg-pdf-wrap">
      <a href="#pdf" className="msg-pdf" onClick={handleOpen} title="Open PDF in new tab">
        <FileText size={16} />
        <span>{opening ? 'Opening PDF…' : safeName}</span>
      </a>
      <button
        type="button"
        className="msg-pdf-dl"
        onClick={handleDownload}
        disabled={downloading}
        title={`Download ${safeName}`}
      >
        <Download size={14} />
        <span>{downloading ? 'Saving…' : 'Download'}</span>
      </button>
    </div>
  );
}

export default function ChatWindow({
  chat,
  team,
  messages,
  hasMore,
  loadingMsgs,
  loadingOlder,
  onLoadOlder,
  onBack,
  onSendMessage,
  onRefreshMsgs,
}) {
  const { session } = useAuth();
  const [text, setText] = useState('');
  const [stagedFile, setStagedFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [showApptModal, setShowApptModal] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);
  const messagesAreaRef = useRef(null);

  useEffect(() => {
    setText('');
    setStagedFile(null);
    setLightboxUrl(null);
    setShowApptModal(false);
    setDragOver(false);
  }, [chat?.chat]);

  useEffect(() => {
    const el = messagesAreaRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (isNearBottom || messages.length <= 20) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, chat?.chat]);

  if (!chat) {
    return (
      <main className="chat-main">
        <div className="empty-state">
          <img
            src="./clinic-logo.jpg"
            alt="Cabello-Piel Clinic"
            style={{ width: 76, height: 76, borderRadius: '50%', marginBottom: 12 }}
          />
          <h3>Cabello-Piel Clinic Chat</h3>
          <p>
            Select a conversation from the left to start messaging.
            <br />
            {session.role === 'patient'
              ? 'You can message the Doctor, Clinic Staff, or Clinic Pharmacy, share skin/hair photos or PDF lab reports, and book appointments by message.'
              : session.role === 'doctor'
              ? 'Doctor view: you can message directly and monitor all patient, staff, and pharmacy conversations.'
              : 'Select a patient or clinic team conversation to reply.'}
          </p>
        </div>
      </main>
    );
  }

  const title = getChatDisplayName(chat, session.role, team);

  const handleFilePick = async (file) => {
    if (!file) return;
    try {
      const prepared = await prepareAttachment(file);
      setStagedFile(prepared);
    } catch (err) {
      alert(err.message || 'Could not attach file.');
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed && !stagedFile) return;
    setSending(true);
    try {
      const filePayload = stagedFile
        ? { name: stagedFile.name, mime: stagedFile.mime, b64: stagedFile.b64 }
        : undefined;
      await onSendMessage(chat.chat, trimmed, filePayload);
      setText('');
      setStagedFile(null);
    } catch (err) {
      alert(err.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 760) {
      e.preventDefault();
      handleSend();
    }
  };

  let lastDateStr = '';

  return (
    <main
      className="chat-main"
      onDragOver={(e) => {
        if (!chat.canPost) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!chat.canPost) return;
        const f = e.dataTransfer.files?.[0];
        if (f) handleFilePick(f);
      }}
    >
      <header className="chat-header">
        <button type="button" className="back-btn" onClick={onBack} title="Back to chats">
          <ArrowLeft size={21} />
        </button>
        <div className="chat-header-info">
          <b>{title}</b>
          <small>
            {!chat.canPost
              ? 'View-only supervisory access'
              : 'Offline-cached & Clinic Drive ready'}
          </small>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onRefreshMsgs}
          title="Refresh messages"
        >
          <RefreshCw size={14} className={loadingMsgs ? 'spin' : ''} />
        </button>
      </header>

      <div className="messages-area" ref={messagesAreaRef}>
        {hasMore && (
          <button
            type="button"
            className="load-older-btn"
            onClick={onLoadOlder}
            disabled={loadingOlder}
          >
            {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
          </button>
        )}

        {messages.length === 0 ? (
          <div className="empty-state">
            No messages yet.{chat.canPost ? ' Say hello 👋' : ''}
          </div>
        ) : (
          messages.map((m, idx) => {
            const isMe = m.from === session.mobile;
            const dateLabel = formatDateDivider(m.time);
            const showDivider = dateLabel && dateLabel !== lastDateStr;
            if (showDivider) lastDateStr = dateLabel;

            const senderLabel = isMe
              ? 'You'
              : `${m.name}${m.role !== 'patient' ? ` · ${ROLE_LABELS[m.role] || m.role}` : ''}`;

            return (
              <React.Fragment key={`${m.time}-${idx}`}>
                {showDivider && <div className="date-divider">{dateLabel}</div>}
                <div className={`msg-bubble ${isMe ? 'me' : ''}`}>
                  <span className="msg-sender">{senderLabel}</span>
                  {m.fileId && /^image/.test(m.mime) && (
                    <DriveImage
                      fileId={m.fileId}
                      fileUrl={m.fileUrl}
                      fileName={m.fileName}
                      session={session}
                      onPreview={setLightboxUrl}
                    />
                  )}
                  {m.fileId && !/^image/.test(m.mime) && (
                    <DrivePdfLink
                      fileId={m.fileId}
                      fileUrl={m.fileUrl}
                      fileName={m.fileName}
                      session={session}
                    />
                  )}
                  {m.text && <div className="msg-text">{m.text}</div>}
                  <time className="msg-time">
                    {new Date(m.time).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {dragOver && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(14, 98, 50, 0.16)',
            border: '3px dashed var(--g)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
            pointerEvents: 'none',
            fontWeight: 700,
            color: 'var(--g)',
            fontSize: 16,
          }}
        >
          Drop skin/hair photo or PDF lab report here
        </div>
      )}

      {!chat.canPost ? (
        <div className="readonly-bar">
          <Eye size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
          View only — Doctor supervisory mode (you can read this conversation, not reply).
        </div>
      ) : (
        <>
          {stagedFile && (
            <div className="attachment-staging">
              <div className="attachment-staging-info">
                {stagedFile.previewUrl ? (
                  <img src={stagedFile.previewUrl} alt="Preview" />
                ) : (
                  <FileText size={28} color="var(--p)" />
                )}
                <div>
                  <b style={{ display: 'block', fontSize: 13 }}>{stagedFile.name}</b>
                  <small style={{ color: 'var(--muted)' }}>
                    Ready to send ({stagedFile.mime === 'application/pdf' ? 'PDF Report' : 'Photo'})
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="small-btn"
                onClick={() => setStagedFile(null)}
                title="Remove attachment"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {session.role === 'patient' && (
            <div className="patient-quickbar">
              <button
                type="button"
                className="quick-chip green"
                onClick={() => setShowApptModal(true)}
              >
                <Calendar size={13} />
                Schedule Appointment
              </button>
              <button
                type="button"
                className="quick-chip"
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = 'image/*';
                    fileInputRef.current.click();
                  }
                }}
              >
                <Camera size={13} />
                Skin / Hair Photo
              </button>
              <button
                type="button"
                className="quick-chip"
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = 'application/pdf';
                    fileInputRef.current.click();
                  }
                }}
              >
                <FileText size={13} />
                Lab Report (PDF)
              </button>
            </div>
          )}

          <div className="composer-bar">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                handleFilePick(f);
              }}
            />
            <button
              type="button"
              className="round-btn purple"
              title="Attach skin/hair photo or PDF report"
              onClick={() => {
                if (fileInputRef.current) {
                  fileInputRef.current.accept = 'image/*,application/pdf';
                  fileInputRef.current.click();
                }
              }}
            >
              <Paperclip size={18} />
            </button>
            <textarea
              rows={1}
              placeholder={
                stagedFile
                  ? 'Add a note for this photo/report (optional)…'
                  : 'Type a message or appointment request…'
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            <button
              type="button"
              className="round-btn"
              onClick={handleSend}
              disabled={sending || (!text.trim() && !stagedFile)}
              title="Send message"
            >
              <Send size={18} />
            </button>
          </div>
        </>
      )}

      {lightboxUrl && (
        <div className="modal-backdrop" onClick={() => setLightboxUrl(null)}>
          <img
            src={lightboxUrl}
            alt="Full size preview"
            className="lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {showApptModal && (
        <AppointmentComposerModal
          onClose={() => setShowApptModal(false)}
          onSendAppointment={(msgText) => onSendMessage(chat.chat, msgText)}
        />
      )}
    </main>
  );
}

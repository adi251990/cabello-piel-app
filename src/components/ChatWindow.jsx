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
  Mic,
  Square,
  Trash2,
  Reply,
  Smile,
  Check,
  CheckCheck,
} from 'lucide-react';
import { useAuth, ROLE_LABELS } from '../context/AuthContext';
import { fetchDriveFileUrl, prepareAttachment, blobToBase64 } from '../services/api';
import { getChatDisplayName, formatDateDivider } from '../utils/chatHelpers';
import AppointmentComposerModal from './AppointmentComposerModal';

const MESSAGE_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const COMPOSER_EMOJIS = [
  '😀', '😊', '😂', '😍', '🥰', '😎',
  '🤔', '😮', '😢', '😭', '🙏', '👋',
  '👍', '👎', '👏', '🤝', '💪', '🎉',
  '❤️', '💚', '💜', '✨', '🔥', '✅',
  '💊', '🩺', '🩹', '🧴', '🏥', '📅',
  '⏰', '📞', '📸', '📄', '💬', '🌟',
];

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

function DriveAudioPlayer({ fileId, fileUrl, fileName, session }) {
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

  if (err) return <span style={{ fontSize: 12, color: '#b00020' }}>⚠ Could not load voice note</span>;
  if (!url) return <span style={{ fontSize: 12, color: 'var(--muted)' }}>Loading voice note…</span>;

  return (
    <audio controls className="msg-audio" src={url} aria-label={fileName || 'Voice note'} />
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
      setTimeout(() => URL.revokeObjectURL(url), 1000);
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

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function ChatWindow({
  chat,
  team,
  messages,
  typingUsers = [],
  hasMore,
  loadingMsgs,
  loadingOlder,
  onLoadOlder,
  onBack,
  onSendMessage,
  onTyping,
  onRefreshMsgs,
  onReactMessage,
  onDeleteMessage,
}) {
  const { session } = useAuth();
  const [text, setText] = useState('');
  const [stagedFile, setStagedFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [showApptModal, setShowApptModal] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [replyTo, setReplyTo] = useState(null);
  const [showComposerEmojis, setShowComposerEmojis] = useState(false);
  const [messageEmojiPickerId, setMessageEmojiPickerId] = useState(null);
  const [messageActionError, setMessageActionError] = useState('');

  const fileInputRef = useRef(null);
  const textAreaRef = useRef(null);
  const bottomRef = useRef(null);
  const messagesAreaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recTimerRef = useRef(null);
  const discardRecordingRef = useRef(false);
  const typingTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const isTypingActiveRef = useRef(false);

  const stopTyping = (targetChatId = chat?.chat) => {
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = null;
    if (isTypingActiveRef.current && targetChatId && onTyping) {
      isTypingActiveRef.current = false;
      lastTypingSentRef.current = 0;
      onTyping(targetChatId, false);
    }
  };

  const cleanupRecording = () => {
    clearInterval(recTimerRef.current);
    recTimerRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      discardRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    const currentChatId = chat?.chat;
    cleanupRecording();
    setText('');
    setStagedFile(null);
    setLightboxUrl(null);
    setShowApptModal(false);
    setDragOver(false);
    setReplyTo(null);
    setShowComposerEmojis(false);
    setMessageEmojiPickerId(null);
    setMessageActionError('');
    return () => {
      cleanupRecording();
      stopTyping(currentChatId);
    };
  }, [chat?.chat]);

  useEffect(() => {
    const el = messagesAreaRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (isNearBottom || messages.length <= 20) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, typingUsers.length, chat?.chat]);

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
              ? 'You can message the Doctor, Clinic Staff, or Clinic Pharmacy, share skin/hair photos, voice notes, or PDF lab reports, and book appointments by message.'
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

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      alert('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      discardRecordingRef.current = false;

      const mimeType = MediaRecorder.isTypeSupported?.('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported?.('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        if (discardRecordingRef.current) {
          chunksRef.current = [];
          return;
        }
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        if (blob.size === 0) return;

        try {
          const b64 = await blobToBase64(blob);
          const ext = finalMime.includes('mp4') ? 'm4a' : 'webm';
          setStagedFile({
            name: `voice-note-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
            mime: finalMime,
            b64,
            previewUrl: URL.createObjectURL(blob),
          });
        } catch (err) {
          alert(err.message || 'Could not save voice note.');
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      alert('Microphone permission denied or unavailable.');
    }
  };

  const stopRecording = () => {
    discardRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const cancelRecording = () => {
    cleanupRecording();
  };

  const handleTextChange = (e) => {
    const nextVal = e.target.value;
    setText(nextVal);
    if (!chat?.chat || !chat.canPost || !onTyping) return;

    if (!nextVal.trim()) {
      stopTyping(chat.chat);
      return;
    }

    const now = Date.now();
    if (!isTypingActiveRef.current || now - lastTypingSentRef.current > 2000) {
      isTypingActiveRef.current = true;
      lastTypingSentRef.current = now;
      onTyping(chat.chat, true);
    }
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      stopTyping(chat.chat);
    }, 2500);
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed && !stagedFile) return;
    stopTyping(chat.chat);
    const currentStagedFile = stagedFile;
    const currentReplyTo = replyTo;
    const filePayload = currentStagedFile
      ? { name: currentStagedFile.name, mime: currentStagedFile.mime, b64: currentStagedFile.b64 }
      : undefined;
    const previewUrl = currentStagedFile?.previewUrl || '';
    const replyPayload = currentReplyTo
      ? {
          id: currentReplyTo.id,
          name: currentReplyTo.name || '',
          text: currentReplyTo.text || '',
          fileName: currentReplyTo.fileName || '',
          deleted: Boolean(currentReplyTo.deleted),
        }
      : null;

    setText('');
    setStagedFile(null);
    setReplyTo(null);
    setSending(true);
    try {
      if (previewUrl) {
        await onSendMessage(chat.chat, trimmed, filePayload, replyPayload, previewUrl);
      } else {
        await onSendMessage(chat.chat, trimmed, filePayload, replyPayload);
      }
    } catch (err) {
      setText((prev) => prev || trimmed);
      if (currentStagedFile) setStagedFile(currentStagedFile);
      if (currentReplyTo) setReplyTo(currentReplyTo);
      alert(err.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      if (!isRecording) {
        handleSend();
      }
    }
  };

  const insertEmoji = (emoji) => {
    const input = textAreaRef.current;
    if (!input) {
      setText((current) => current + emoji);
      setShowComposerEmojis(false);
      return;
    }
    const start = input.selectionStart ?? text.length;
    const end = input.selectionEnd ?? start;
    const nextText = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    setText(nextText);
    setShowComposerEmojis(false);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const handleReact = async (messageId, emoji) => {
    if (!onReactMessage) return;
    setMessageActionError('');
    try {
      await onReactMessage(chat.chat, messageId, emoji);
      setMessageEmojiPickerId(null);
    } catch (err) {
      setMessageActionError(err.message || 'Could not add reaction.');
    }
  };

  const handleDelete = async (messageId) => {
    if (!onDeleteMessage || !window.confirm('Delete this message? It will remain marked as deleted.')) {
      return;
    }
    setMessageActionError('');
    try {
      await onDeleteMessage(chat.chat, messageId);
    } catch (err) {
      setMessageActionError(err.message || 'Could not delete message.');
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
          <small style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              className={`status-dot ${chat.peerAvailable === false ? 'dot-offline' : 'dot-online'}`}
              title={chat.peerAvailable === false ? 'Unavailable' : 'Available'}
            />
            <span>
              {typingUsers.length > 0
                ? 'typing…'
                : chat.peerAvailable === false
                ? 'Unavailable'
                : 'Available'}
              {!chat.canPost ? ' · View-only supervisory access' : ''}
            </span>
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
            const messageId = m.id || `legacy-${idx}-${m.time || ''}-${m.from || ''}`;
            const isDeleted = Boolean(m.deletedAt);
            const canDelete = session.role === 'doctor' || isMe;
            const dateLabel = formatDateDivider(m.time);
            const showDivider = dateLabel && dateLabel !== lastDateStr;
            if (showDivider) lastDateStr = dateLabel;

            const senderLabel = isMe
              ? 'You'
              : `${m.name}${m.role !== 'patient' ? ` · ${ROLE_LABELS[m.role] || m.role}` : ''}`;

            return (
              <React.Fragment key={messageId}>
                {showDivider && <div className="date-divider">{dateLabel}</div>}
                <div className={`msg-bubble ${isMe ? 'me' : ''}`}>
                  <span className="msg-sender">{senderLabel}</span>
                  {m.replyTo && (() => {
                    const fallbackOrig =
                      !m.replyTo.name && !m.replyTo.text && !m.replyTo.fileName && m.replyTo.id
                        ? messages.find((item) => item.id === m.replyTo.id)
                        : null;
                    const quoteName = m.replyTo.name || fallbackOrig?.name || 'Message';
                    const quoteDeleted = Boolean(m.replyTo.deleted || fallbackOrig?.deletedAt);
                    const quoteText =
                      m.replyTo.text ||
                      fallbackOrig?.text ||
                      m.replyTo.fileName ||
                      fallbackOrig?.fileName ||
                      'Attachment';
                    return (
                      <div className="msg-reply-quote">
                        <b>{quoteName}</b>
                        <span>{quoteDeleted ? 'This message was deleted' : quoteText}</span>
                      </div>
                    );
                  })()}
                  {isDeleted ? (
                    <div className="msg-deleted">This message was deleted</div>
                  ) : (
                    <>
                      {m.fileId && /^image/i.test(m.mime) && (
                        <DriveImage
                          fileId={m.fileId}
                          fileUrl={m.fileUrl}
                          fileName={m.fileName}
                          session={session}
                          onPreview={setLightboxUrl}
                        />
                      )}
                      {m.fileId && /^audio/i.test(m.mime) && (
                        <DriveAudioPlayer
                          fileId={m.fileId}
                          fileUrl={m.fileUrl}
                          fileName={m.fileName}
                          session={session}
                        />
                      )}
                      {m.fileId && !/^image|^audio/i.test(m.mime) && (
                        <DrivePdfLink
                          fileId={m.fileId}
                          fileUrl={m.fileUrl}
                          fileName={m.fileName}
                          session={session}
                        />
                      )}
                      {m.text && <div className="msg-text">{m.text}</div>}
                    </>
                  )}
                  <time className="msg-time">
                    <span>
                      {new Date(m.time).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {m.pending ? ' · Sending…' : ''}
                    </span>
                    {isMe && !isDeleted && (
                      m.pending ? (
                        <Check size={13} className="msg-tick tick-sent" aria-label="Sent" />
                      ) : chat.peerReadAt && chat.peerReadAt >= m.time ? (
                        <CheckCheck size={13} className="msg-tick tick-read" aria-label="Read" />
                      ) : chat.peerDeliveredAt && chat.peerDeliveredAt >= m.time ? (
                        <CheckCheck
                          size={13}
                          className="msg-tick tick-delivered"
                          aria-label="Delivered"
                        />
                      ) : (
                        <Check size={13} className="msg-tick tick-sent" aria-label="Sent" />
                      )
                    )}
                  </time>
                  {!isDeleted && Array.isArray(m.reactions) && m.reactions.length > 0 && (
                    <div className="message-reactions" aria-label="Message reactions">
                      {m.reactions.map((reaction) => (
                        <button
                          key={reaction.emoji}
                          type="button"
                          className={`message-reaction ${
                            reaction.users?.includes(session.mobile) ? 'selected' : ''
                          }`}
                          aria-label={`${reaction.emoji} reaction, ${reaction.users?.length || 0}`}
                          aria-pressed={Boolean(reaction.users?.includes(session.mobile))}
                          onClick={() => handleReact(messageId, reaction.emoji)}
                        >
                          <span>{reaction.emoji}</span>
                          <span>{reaction.users?.length || 0}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="message-actions">
                    {chat.canPost && (
                      <button
                        type="button"
                        title="Reply to message"
                        aria-label="Reply to message"
                        onClick={() => {
                          setReplyTo({
                            id: messageId,
                            name: m.name,
                            text: isDeleted ? '' : m.text,
                            fileName: isDeleted ? '' : m.fileName,
                            deleted: isDeleted,
                          });
                          textAreaRef.current?.focus();
                        }}
                      >
                        <Reply size={13} />
                        <span>Reply</span>
                      </button>
                    )}
                    {!isDeleted && (
                      <div className="message-emoji-control">
                        <button
                          type="button"
                          title="React to message"
                          aria-label="React to message"
                          aria-expanded={messageEmojiPickerId === messageId}
                          onClick={() =>
                            setMessageEmojiPickerId((current) =>
                              current === messageId ? null : messageId
                            )
                          }
                        >
                          <Smile size={13} />
                          <span>React</span>
                        </button>
                        {messageEmojiPickerId === messageId && (
                          <div className="message-emoji-picker" aria-label="Choose a reaction">
                            {MESSAGE_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                aria-label={`React ${emoji}`}
                                onClick={() => handleReact(messageId, emoji)}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {!isDeleted && canDelete && (
                      <button
                        type="button"
                        title="Delete message"
                        aria-label="Delete message"
                        onClick={() => handleDelete(messageId)}
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        {typingUsers.length > 0 && (
          <div className="typing-indicator" role="status" aria-live="polite">
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>
              {typingUsers.length === 1
                ? `${typingUsers[0].name} is typing…`
                : `${typingUsers.map((u) => u.name).join(', ')} are typing…`}
            </span>
          </div>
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
          Drop skin/hair photo, voice note, or PDF lab report here
        </div>
      )}

      {messageActionError && <div className="message-action-error">{messageActionError}</div>}

      {!chat.canPost ? (
        <div className="readonly-bar">
          <Eye size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
          View only — Doctor supervisory mode (you can read this conversation, not reply).
        </div>
      ) : (
        <>
          {replyTo && (
            <div className="reply-composer">
              <div>
                <b>Replying to {replyTo.name || 'message'}</b>
                <span>
                  {replyTo.deleted
                    ? 'This message was deleted'
                    : replyTo.text || replyTo.fileName || 'Attachment'}
                </span>
              </div>
              <button
                type="button"
                className="small-btn"
                title="Cancel reply"
                aria-label="Cancel reply"
                onClick={() => setReplyTo(null)}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {isRecording && (
            <div className="recording-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="rec-dot" />
                <span>Recording voice note… {formatDuration(recordSeconds)}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="small-btn"
                  onClick={cancelRecording}
                  title="Discard recording"
                >
                  <Trash2 size={14} />
                </button>
                <button
                  type="button"
                  className="msg-pdf-dl"
                  onClick={stopRecording}
                  title="Stop & attach voice note"
                >
                  <Square size={12} />
                  <span>Stop &amp; Attach</span>
                </button>
              </div>
            </div>
          )}

          {stagedFile && !isRecording && (
            <div className="attachment-staging">
              <div className="attachment-staging-info">
                {stagedFile.mime.startsWith('audio/') ? (
                  <audio controls src={stagedFile.previewUrl} style={{ height: 34, maxWidth: 230 }} />
                ) : stagedFile.previewUrl ? (
                  <img src={stagedFile.previewUrl} alt="Preview" />
                ) : (
                  <FileText size={28} color="var(--p)" />
                )}
                <div>
                  <b style={{ display: 'block', fontSize: 13 }}>{stagedFile.name}</b>
                  <small style={{ color: 'var(--muted)' }}>
                    Ready to send (
                    {stagedFile.mime === 'application/pdf'
                      ? 'PDF Report'
                      : stagedFile.mime.startsWith('audio/')
                      ? 'Voice Note'
                      : 'Photo'}
                    )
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
                title="Open appointment scheduler to book a visit by message"
              >
                <Calendar size={13} />
                Schedule Appointment
              </button>
              <button
                type="button"
                className="quick-chip"
                title="Upload a skin or hair photo (auto-resized up to 1400px)"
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
                title="Attach a PDF lab test report (max 8 MB)"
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
              accept="image/*,application/pdf,audio/*"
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
              title="Attach skin/hair photo, audio, or PDF report"
              onClick={() => {
                if (fileInputRef.current) {
                  fileInputRef.current.accept = 'image/*,application/pdf,audio/*';
                  fileInputRef.current.click();
                }
              }}
            >
              <Paperclip size={18} />
            </button>
            <div className="composer-emoji-control">
              <button
                type="button"
                className="round-btn purple"
                title="Add emoji"
                aria-label="Add emoji"
                aria-expanded={showComposerEmojis}
                onClick={() => setShowComposerEmojis((visible) => !visible)}
              >
                <Smile size={18} />
              </button>
              {showComposerEmojis && (
                <div className="composer-emoji-picker" aria-label="Choose an emoji">
                  {COMPOSER_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      aria-label={`Insert ${emoji}`}
                      onClick={() => insertEmoji(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              className={`round-btn ${isRecording ? '' : 'purple'}`}
              style={isRecording ? { background: '#d92638' } : undefined}
              title={isRecording ? 'Stop recording voice note' : 'Record voice note'}
              onClick={isRecording ? stopRecording : startRecording}
            >
              {isRecording ? <Square size={16} /> : <Mic size={18} />}
            </button>
            <textarea
              ref={textAreaRef}
              rows={1}
              placeholder={
                stagedFile
                  ? 'Add a note for this attachment (optional)…'
                  : 'Type a message or record a voice note…'
              }
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
            />
            <button
              type="button"
              className="round-btn"
              onClick={handleSend}
              disabled={sending || isRecording || (!text.trim() && !stagedFile)}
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

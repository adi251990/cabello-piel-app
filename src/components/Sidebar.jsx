import React, { useState, useMemo } from 'react';
import {
  Search,
  Settings,
  UserCog,
  LogOut,
  Globe,
  Eye,
  Bell,
  BellOff,
  Archive,
  ArchiveRestore,
  Trash2,
} from 'lucide-react';
import { useAuth, ROLE_LABELS } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { CLINIC_WEBSITE, CLINIC_WEBSITE_LABEL } from '../services/api';
import {
  getChatDisplayName,
  getChatCategory,
  getAvatarInitials,
  formatShortTime,
} from '../utils/chatHelpers';

export default function Sidebar({
  chats,
  team,
  activeChatId,
  onSelectChat,
  onOpenAdmin,
  soundEnabled,
  onToggleSound,
  onToggleAvailability,
  onArchiveChat,
  onDeleteChat,
  onDeleteArchivedChat,
}) {
  const { session, logout } = useAuth();
  const { settings } = useSettings();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  if (!session) {
    return null;
  }

  const isDoctor = session?.role === 'doctor';
  const isPatient = session?.role === 'patient';

  const filterPills = isPatient
    ? [
        { id: 'all', label: 'All' },
        { id: 'doctor', label: 'Doctor' },
        { id: 'staff', label: 'Clinic Staff' },
        { id: 'pharmacy', label: 'Pharmacy' },
      ]
    : [
        { id: 'all', label: 'All Chats' },
        { id: 'patients', label: 'Patients' },
        { id: 'internal', label: 'Clinic Team' },
        { id: 'archived', label: 'Archived' },
      ];

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const archivedPatientMobiles = new Set();
    if (isDoctor) {
      chats.forEach((c) => {
        const [left, right] = c.chat.split('|');
        if (right === 'doctor' && left.length === 10 && c.archived) {
          archivedPatientMobiles.add(left);
        }
      });
    }
    return [...chats]
      .sort(
        (a, b) =>
          (b.time || '').localeCompare(a.time || '') ||
          getChatDisplayName(a, session.role, team).localeCompare(
            getChatDisplayName(b, session.role, team)
          )
      )
      .filter((c) => {
        const [left] = c.chat.split('|');
        const effectiveArchived = Boolean(
          c.archived || (isDoctor && left.length === 10 && archivedPatientMobiles.has(left))
        );
        if (isDoctor && (filter === 'archived' ? !effectiveArchived : effectiveArchived)) {
          return false;
        }
        if (
          filter !== 'all' &&
          filter !== 'archived' &&
          getChatCategory(c, session.role) !== filter
        ) {
          return false;
        }
        if (!q) return true;
        const name = getChatDisplayName(c, session.role, team).toLowerCase();
        const preview = (c.text || '').toLowerCase();
        return name.includes(q) || preview.includes(q) || c.chat.toLowerCase().includes(q);
      });
  }, [chats, team, session.role, search, filter, isDoctor]);

  const roleText = isPatient
    ? 'Patient'
    : `${ROLE_LABELS[session.role] || session.role}${isDoctor ? ' · all chats' : ''}`;
  const isSelfAvailable = session.available !== false;

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <img src="./clinic-logo.jpg" alt="Cabello-Piel Clinic Logo" />
        <div className="sidebar-user">
          <b>{session.name}</b>
          <div className="sidebar-user-meta">
            <small>{roleText}</small>
            {onToggleAvailability && (
              <button
                type="button"
                className="avail-toggle"
                onClick={onToggleAvailability}
                title={
                  isSelfAvailable
                    ? 'Status: Available (click to mark Unavailable)'
                    : 'Status: Unavailable (click to mark Available)'
                }
              >
                <span className={`status-dot ${isSelfAvailable ? 'dot-online' : 'dot-offline'}`} />
                <span>{isSelfAvailable ? 'Available' : 'Unavailable'}</span>
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute notifications' : 'Enable notifications'}
        >
          {soundEnabled ? <Bell size={14} /> : <BellOff size={14} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenAdmin}
          title={isDoctor ? 'Admin panel' : 'My account'}
        >
          {isDoctor ? <Settings size={14} /> : <UserCog size={14} />}
          <span>{isDoctor ? 'Admin' : 'Account'}</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={logout}
          title="Log out"
        >
          <LogOut size={14} />
        </button>
      </div>

      {settings.status && (
        <div className="status-banner">
          <span>📢 {settings.status}</span>
          {settings.statusAt && (
            <small>{new Date(settings.statusAt).toLocaleString()}</small>
          )}
        </div>
      )}

      {settings.info && (
        <details className="clinic-info">
          <summary>Clinic information</summary>
          <div className="clinic-info-body">{settings.info}</div>
        </details>
      )}

      <div className="sidebar-search">
        <div className="search-box">
          <Search size={15} color="#7b6874" />
          <input
            type="text"
            placeholder="Search chats, patients, or messages…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="filter-pills">
          {filterPills.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`pill ${filter === p.id ? 'active' : ''}`}
              onClick={() => setFilter(p.id)}
              title={`Filter conversations: ${p.label}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chat-list">
        {filteredChats.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            No matching conversations found.
          </div>
        ) : (
          filteredChats.map((c) => {
            const title = getChatDisplayName(c, session.role, team);
            const isActive = activeChatId === c.chat;
            const isGreen = c.chat.includes('doctor') || !c.canPost;
            const unread = c.unreadCount || 0;
            return (
              <div
                key={c.chat}
                className={`chat-row ${isActive ? 'active' : ''}`}
                onClick={() => onSelectChat(c)}
                title={`${title}${!c.canPost ? ' (View-only supervisory access)' : ''}`}
              >
                <div className="avatar-wrap">
                  <div className={`chat-avatar ${isGreen ? 'green' : ''}`}>
                    {getAvatarInitials(title)}
                  </div>
                  <span
                    className={`avatar-status-dot status-dot ${c.peerAvailable === false ? 'dot-offline' : 'dot-online'}`}
                    title={c.peerAvailable === false ? 'Unavailable' : 'Available'}
                  />
                </div>
                <div className="chat-row-body">
                  <div className="chat-row-top">
                    <b>{title}</b>
                    {c.time && <time>{formatShortTime(c.time)}</time>}
                  </div>
                  <div className="chat-row-bottom">
                    <div className="chat-row-preview">
                      {!c.canPost && (
                        <Eye
                          size={11}
                          title="View-only thread"
                          style={{ display: 'inline', verticalAlign: '-1px', marginRight: 4 }}
                        />
                      )}
                      {c.text || 'No messages yet'}
                    </div>
                    {unread > 0 && !isActive && (
                      <span
                        className="unread-badge"
                        title={`${unread} unread message${unread > 1 ? 's' : ''}`}
                      >
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </div>
                </div>
                {isDoctor && (onArchiveChat || onDeleteChat || onDeleteArchivedChat) && (
                  <>
                    {onArchiveChat && c.chat.split('|')[1] === 'doctor' && (
                      <button
                        type="button"
                        className="chat-row-action"
                        aria-label={`${c.archived ? 'Restore' : 'Archive'} chat for ${title}`}
                        title={c.archived ? 'Restore chat to patient list' : 'Archive chat'}
                        onClick={(event) => {
                          event.stopPropagation();
                          onArchiveChat(c.chat, !c.archived);
                        }}
                      >
                        {c.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                      </button>
                    )}
                    {(onDeleteChat || onDeleteArchivedChat) && (
                      <button
                        type="button"
                        className="chat-row-action danger"
                        aria-label={`Delete chat permanently for ${title}`}
                        title="Delete chat permanently"
                        onClick={(event) => {
                          event.stopPropagation();
                          (onDeleteChat || onDeleteArchivedChat)(c.chat, title);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      <footer className="sidebar-footer">
        <a
          href={CLINIC_WEBSITE}
          target="_blank"
          rel="noopener noreferrer"
          title="Open Cabello-Piel Clinic website in a new tab"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <Globe size={12} />
          {CLINIC_WEBSITE_LABEL}
        </a>
      </footer>
    </aside>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { X, Copy, Download, HardDrive, FileSpreadsheet } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { useSettings, THEME_PRESETS } from '../context/SettingsContext';
import { apiCall } from '../services/api';

const TAB_NAMES = {
  share: 'Share',
  status: 'Status',
  info: 'Info',
  theme: 'Theme',
  team: 'Team',
  backup: 'Backup',
  account: 'Account',
};

export default function AdminModal({ onClose }) {
  const { session, updateSessionProfile } = useAuth();
  const { settings, applyThemeColors, saveSettings } = useSettings();

  if (!session) {
    return null;
  }

  const isDoctor = session.role === 'doctor';
  const tabs = isDoctor
    ? ['share', 'status', 'info', 'theme', 'team', 'backup', 'account']
    : ['account'];

  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [feedback, setFeedback] = useState('');

  // Status tab
  const [statusText, setStatusText] = useState(settings.status || '');
  const [statusTo, setStatusTo] = useState(settings.statusTo || 'all');

  // Info tab
  const [infoText, setInfoText] = useState(settings.info || '');

  // Theme tab
  const [colorG, setColorG] = useState(settings.g || '#0e6232');
  const [colorP, setColorP] = useState(settings.p || '#6b214f');

  // Team tab
  const [teamList, setTeamList] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [tmMobile, setTmMobile] = useState('');
  const [tmName, setTmName] = useState('');
  const [tmRole, setTmRole] = useState('staff');
  const [resetMobile, setResetMobile] = useState('');
  const [resetPin, setResetPin] = useState('');

  // Account tab
  const [accName, setAccName] = useState(session.name || '');
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');

  const qrRef = useRef(null);
  const shareUrl = window.location.href.split('#')[0];

  const loadTeam = async () => {
    setTeamLoading(true);
    try {
      const res = await apiCall({ a: 'teamList' }, session);
      setTeamList(res.team || []);
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setTeamLoading(false);
    }
  };

  useEffect(() => {
    setFeedback('');
    if (activeTab === 'team' && isDoctor) {
      loadTeam();
    }
  }, [activeTab]);

  const handleDownloadQr = () => {
    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'clinic-chat-qr.png';
    a.click();
  };

  const handleBackupDrive = async () => {
    setFeedback('Backing up to Google Drive… this can take a minute.');
    try {
      const res = await apiCall({ a: 'backup' }, session);
      setFeedback(
        `Done: ${res.messages} messages and ${res.files} files saved to Drive folder “${res.folder}”.`
      );
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      const res = await apiCall({ a: 'export' }, session);
      const quote = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = [
        ['time', 'chat', 'from_mobile', 'from_name', 'from_role', 'text', 'file'],
        ...(res.messages || []).map((x) => [
          x.time,
          x.chat,
          x.fromMobile,
          x.fromName,
          x.fromRole,
          x.text,
          x.fileName,
        ]),
      ];
      const blob = new Blob(['\ufeff' + rows.map((r) => r.map(quote).join(',')).join('\n')], {
        type: 'text/csv',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `clinic-chat-backup-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setFeedback('CSV backup downloaded.');
    } catch (err) {
      setFeedback(err.message);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <b>{isDoctor ? 'Admin Panel' : 'My Account'}</b>
          <button type="button" className="modal-close" onClick={onClose} title="Close panel">
            <X size={20} />
          </button>
        </div>

        <div className="tabs-bar">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              className={activeTab === t ? 'active' : ''}
              onClick={() => setActiveTab(t)}
              title={`Open ${TAB_NAMES[t]} settings`}
            >
              {TAB_NAMES[t]}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {activeTab === 'share' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Patients, clinic staff, and pharmacy can scan this QR code to open Cabello-Piel Clinic Chat.
              </p>
              <div ref={qrRef} style={{ display: 'flex', justifyContent: 'center', margin: '14px 0' }}>
                <QRCodeCanvas
                  value={shareUrl}
                  size={210}
                  fgColor={settings.g || '#0e6232'}
                  bgColor="#ffffff"
                />
              </div>
              <input type="text" value={shareUrl} readOnly />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    if (!navigator.clipboard) {
                      throw new Error('Clipboard access is not available.');
                    }
                    await navigator.clipboard.writeText(shareUrl);
                    setFeedback('Link copied.');
                  } catch (err) {
                    setFeedback(err.message || 'Could not copy the link.');
                  }
                }}
              >
                <Copy size={15} /> Copy link
              </button>
              <button type="button" className="btn purple" onClick={handleDownloadQr}>
                <Download size={15} /> Download QR image
              </button>
            </div>
          )}

          {activeTab === 'status' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Post a status update. It appears as a banner on the chosen group&apos;s chat screen.
              </p>
              <select value={statusTo} onChange={(e) => setStatusTo(e.target.value)}>
                <option value="all">Everyone</option>
                <option value="patient">Patients</option>
                <option value="staff">Clinic staff</option>
                <option value="pharmacy">Pharmacy</option>
              </select>
              <textarea
                rows={4}
                maxLength={500}
                placeholder="e.g. Clinic closed on Monday. Pharmacy open till 8 PM."
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    await saveSettings({ status: statusText.trim(), statusTo });
                    setFeedback('Status posted.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Post status
              </button>
              <button
                type="button"
                className="btn purple"
                onClick={async () => {
                  try {
                    setStatusText('');
                    await saveSettings({ status: '', statusTo: 'all' });
                    setFeedback('Status cleared.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Clear status
              </button>
            </div>
          )}

          {activeTab === 'info' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Clinic information shown to everyone under &ldquo;Clinic information&rdquo;: timings, branches, phone numbers, notices.
              </p>
              <textarea
                rows={8}
                maxLength={1500}
                value={infoText}
                onChange={(e) => setInfoText(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    await saveSettings({ info: infoText });
                    setFeedback('Information saved.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Save information
              </button>
            </div>
          )}

          {activeTab === 'theme' && (
            <div>
              <p style={{ marginTop: 0 }}>Choose a preset or pick your own clinic colours.</p>
              <div className="theme-swatches">
                {Object.entries(THEME_PRESETS).map(([label, [g, p]]) => (
                  <button
                    key={label}
                    type="button"
                    className="swatch-btn"
                    style={{
                      borderLeft: `14px solid ${g}`,
                      borderRight: `14px solid ${p}`,
                    }}
                    onClick={() => {
                      setColorG(g);
                      setColorP(p);
                      applyThemeColors(g, p);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="color-row">
                <input
                  type="color"
                  value={colorG}
                  onChange={(e) => {
                    setColorG(e.target.value);
                    applyThemeColors(e.target.value, colorP);
                  }}
                />
                <span>Green (headers, buttons)</span>
              </div>
              <div className="color-row">
                <input
                  type="color"
                  value={colorP}
                  onChange={(e) => {
                    setColorP(e.target.value);
                    applyThemeColors(colorG, e.target.value);
                  }}
                />
                <span>Purple (top bar, accents)</span>
              </div>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    await saveSettings({ g: colorG, p: colorP });
                    setFeedback('Theme saved for everyone.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Save theme for everyone
              </button>
            </div>
          )}

          {activeTab === 'team' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Add clinic staff and pharmacists by mobile number. They log in with that number and choose their own PIN.
              </p>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="Mobile number (10 digits)"
                value={tmMobile}
                onChange={(e) => setTmMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              />
              <input
                type="text"
                placeholder="Name (shown to patients)"
                value={tmName}
                onChange={(e) => setTmName(e.target.value)}
              />
              <select value={tmRole} onChange={(e) => setTmRole(e.target.value)}>
                <option value="staff">Clinic staff</option>
                <option value="pharmacy">Clinic pharmacist</option>
              </select>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    await apiCall(
                      { a: 'teamSet', m: tmMobile, name: tmName, role: tmRole },
                      session
                    );
                    setTmMobile('');
                    setTmName('');
                    setFeedback('Team member saved.');
                    loadTeam();
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Add / update
              </button>

              <div style={{ marginTop: 14 }}>
                {teamLoading ? (
                  <p style={{ color: 'var(--muted)' }}>Loading team…</p>
                ) : teamList.length === 0 ? (
                  <p style={{ color: 'var(--muted)' }}>No staff or pharmacists added yet.</p>
                ) : (
                  teamList.map((member) => (
                    <div key={member.mobile} className="team-item">
                      <div className="team-item-info">
                        <b>{member.name || '(name pending)'}</b>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {member.mobile} · {member.role === 'pharmacy' ? 'Pharmacist' : 'Staff'}
                          {!member.registered ? ' · not logged in yet' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => {
                          setTmMobile(member.mobile);
                          setTmName(member.name);
                          setTmRole(member.role);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="small-btn"
                        onClick={async () => {
                          if (!window.confirm(`Remove ${member.name || member.mobile} from the team?`)) {
                            return;
                          }
                          try {
                            await apiCall({ a: 'teamSet', m: member.mobile, role: 'patient' }, session);
                            loadTeam();
                          } catch (err) {
                            setFeedback(err.message);
                          }
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>

              <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid #eee' }} />
              <b>Reset a PIN</b> (for anyone who forgot it)
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="Mobile number"
                value={resetMobile}
                onChange={(e) => setResetMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                style={{ marginTop: 8 }}
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="New PIN (4–6 digits)"
                value={resetPin}
                onChange={(e) => setResetPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="btn purple"
                onClick={async () => {
                  try {
                    await apiCall({ a: 'resetPin', m: resetMobile, pin: resetPin }, session);
                    setResetMobile('');
                    setResetPin('');
                    setFeedback('PIN reset. Share the new PIN with the user.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Reset PIN
              </button>
            </div>
          )}

          {activeTab === 'backup' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Backup copies the chat sheet and all skin/hair photos and PDF lab reports into a dated folder in your Google Drive. You can also download all messages as CSV.
              </p>
              <button type="button" className="btn" onClick={handleBackupDrive}>
                <HardDrive size={16} /> Back up to Google Drive
              </button>
              <button type="button" className="btn purple" onClick={handleDownloadCsv}>
                <FileSpreadsheet size={16} /> Download messages (CSV)
              </button>
            </div>
          )}

          {activeTab === 'account' && (
            <div>
              <p style={{ marginTop: 0 }}>
                Logged in as <b>+91 {session.mobile}</b>
              </p>

              <label>My Availability Status</label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1.5px solid #cdb9c6',
                  marginBottom: 12,
                  background: '#faf6f8',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                  <span
                    className={`status-dot ${session.available === false ? 'dot-offline' : 'dot-online'}`}
                  />
                  {session.available === false ? 'Unavailable' : 'Available'}
                </span>
                <button
                  type="button"
                  className="small-btn"
                  title="Switch your own availability status between Available and Unavailable"
                  onClick={async () => {
                    const nextAvailable = session.available === false;
                    try {
                      const res = await apiCall(
                        { a: 'availability', available: nextAvailable },
                        session
                      );
                      updateSessionProfile({ available: res.available });
                      setFeedback(
                        `Your status is now ${res.available ? 'Available' : 'Unavailable'}.`
                      );
                    } catch (err) {
                      setFeedback(err.message);
                    }
                  }}
                >
                  {session.available === false ? 'Mark Available' : 'Mark Unavailable'}
                </button>
              </div>

              <label>Change display name</label>
              <input
                type="text"
                maxLength={60}
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  try {
                    const res = await apiCall({ a: 'profile', name: accName }, session);
                    updateSessionProfile({ name: res.name });
                    setFeedback('Name updated.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Save name
              </button>

              <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid #eee' }} />
              <label>Change PIN</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="Current PIN"
                value={oldPin}
                onChange={(e) => setOldPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="New PIN (4–6 digits)"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="btn purple"
                onClick={async () => {
                  try {
                    await apiCall({ a: 'profile', oldPin, newPin }, session);
                    setOldPin('');
                    setNewPin('');
                    setFeedback('PIN changed. Use the new PIN next time you log in.');
                  } catch (err) {
                    setFeedback(err.message);
                  }
                }}
              >
                Change PIN
              </button>
            </div>
          )}

          {feedback && <div className="ok-msg">{feedback}</div>}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { Calendar, X, Send } from 'lucide-react';

const CONCERNS = [
  'Hair Consultation',
  'Skin Consultation',
  'Laser Treatment',
  'Follow-up Visit',
  'Lab Report Review',
];

const SLOTS = [
  'Morning (10:00 AM – 1:00 PM)',
  'Afternoon (2:00 PM – 5:00 PM)',
  'Evening (5:00 PM – 8:00 PM)',
];

export default function AppointmentComposerModal({ onClose, onSendAppointment }) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const [concern, setConcern] = useState(CONCERNS[0]);
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState(SLOTS[0]);
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const formattedMessage = [
    '📅 APPOINTMENT REQUEST',
    `• Consultation: ${concern}`,
    `• Preferred Date: ${date}`,
    `• Preferred Slot: ${slot}`,
    notes.trim() ? `• Notes: ${notes.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      await onSendAppointment(formattedMessage);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not send the appointment request.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header green">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={18} />
            <b>Schedule Appointment by Message</b>
          </div>
          <button type="button" className="modal-close" onClick={onClose} title="Close appointment form">
            <X size={20} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <p style={{ margin: '0 0 8px', color: 'var(--muted)', fontSize: 13 }}>
            Send a structured appointment request directly to the clinic chat.
          </p>

          <label>Consultation Type</label>
          <select value={concern} onChange={(e) => setConcern(e.target.value)}>
            {CONCERNS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <label>Preferred Date</label>
          <input
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />

          <label>Preferred Time Slot</label>
          <select value={slot} onChange={(e) => setSlot(e.target.value)}>
            {SLOTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label>Symptoms / Additional Notes (optional)</label>
          <textarea
            rows={3}
            placeholder="Briefly describe your hair/skin concern or mention if you are attaching photos/reports…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div
            style={{
              background: 'var(--g2)',
              padding: 10,
              borderRadius: 10,
              fontSize: 12.5,
              whiteSpace: 'pre-wrap',
              marginTop: 8,
              color: '#183823',
            }}
          >
            {formattedMessage}
          </div>
          {error && <div className="err-msg">{error}</div>}

          <button
            type="submit"
            className="btn"
            disabled={sending}
            title="Send this appointment request into the active clinic chat"
          >
            <Send size={15} />
            {sending ? 'Sending request…' : 'Send Appointment Request'}
          </button>
        </form>
      </div>
    </div>
  );
}

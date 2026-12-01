const CHANNEL_LABELS = {
  doctor: 'Doctor',
  staff: 'Clinic Staff',
  pharmacy: 'Clinic Pharmacy',
};

const MEMBER_PREFIX = {
  staff: 'Staff',
  pharmacy: 'Pharmacist',
};

export function formatParticipant(channelId, team = {}) {
  if (channelId.includes(':')) {
    const [role, mobile] = channelId.split(':');
    const prefix = MEMBER_PREFIX[role] || role;
    const memberName = (team[mobile] && team[mobile].name) || mobile;
    return `${prefix}: ${memberName}`;
  }
  return CHANNEL_LABELS[channelId] || channelId;
}

export function getChatDisplayName(chatObj, userRole, team = {}) {
  const parts = chatObj.chat.split('|');
  if (userRole === 'patient') {
    return formatParticipant(parts[1], team);
  }
  const left =
    parts[0].length === 10
      ? `${chatObj.name || parts[0]} (${parts[0]})`
      : formatParticipant(parts[0], team);
  const right = formatParticipant(parts[1], team);
  return `${left} ↔ ${right}`;
}

export function getChatCategory(chatObj, userRole) {
  const parts = chatObj.chat.split('|');
  if (userRole === 'patient') {
    if (parts[1].startsWith('staff')) return 'staff';
    if (parts[1].startsWith('pharmacy')) return 'pharmacy';
    return 'doctor';
  }
  if (parts[0].length === 10) return 'patients';
  return 'internal';
}

export function getAvatarInitials(name) {
  const clean = name.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  if (!clean) return 'CP';
  const words = clean.split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function formatShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export function formatDateDivider(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

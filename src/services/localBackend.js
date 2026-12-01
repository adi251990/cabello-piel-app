import { putCachedFile, getCachedFile, countCachedFiles } from './fileCacheDb.js';

const DB_KEY = 'cpchat_local_db_v1';
const MESSAGE_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function defaultDb() {
  return {
    users: {
      '9999999999': {
        mobile: '9999999999',
        pin: '1234',
        name: 'Dr. Prashant Innarkar',
        role: 'doctor',
        registered: true,
      },
      '8888888888': {
        mobile: '8888888888',
        pin: '1234',
        name: 'Clinic Reception',
        role: 'staff',
        registered: true,
      },
      '7777777777': {
        mobile: '7777777777',
        pin: '1234',
        name: 'Clinic Pharmacy',
        role: 'pharmacy',
        registered: true,
      },
    },
    messages: [],
    readReceipts: {}, // { [mobile]: { [chatId]: isoTimestamp } }
    archivedChats: {},
    deletedChats: {},
    typing: {}, // { [chatId]: { [mobile]: { name, role, updatedAt } } }
    settings: {
      g: '#0e6232',
      p: '#6b214f',
      status: '',
      statusTo: 'all',
      statusAt: '',
      info: 'Cabello-Piel Hair, Skin & Laser Clinic\nDr. Prashant Innarkar\nWebsite: www.drprashantinnarkar.com\nSend skin/hair photos, PDF lab reports, or an appointment message anytime.',
    },
  };
}

function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const db = defaultDb();
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      return db;
    }
    const parsed = JSON.parse(raw);
    if (!parsed.readReceipts) parsed.readReceipts = {};
    if (!parsed.archivedChats) parsed.archivedChats = {};
    if (!parsed.deletedChats) parsed.deletedChats = {};
    if (!parsed.typing) parsed.typing = {};
    parsed.messages = (parsed.messages || []).map((message, index) => ({
      ...message,
      id: message.id || `legacy-${index}-${message.time || ''}-${message.from || ''}`,
    }));
    return parsed;
  } catch {
    return defaultDb();
  }
}

function saveDb(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch (err) {
    if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
      throw new Error(
        'Browser storage is full. Please download a backup and clear old messages.'
      );
    }
    throw err;
  }
}

function getTeamMap(db) {
  const team = {};
  Object.values(db.users).forEach((u) => {
    if (u.role === 'staff' || u.role === 'pharmacy') {
      team[u.mobile] = {
        mobile: u.mobile,
        name: u.name,
        role: u.role,
        registered: u.registered,
        available: u.available !== false && u.registered !== false,
      };
    }
  });
  return team;
}

function isPeerAvailable(db, chatId, viewer) {
  const [left, right] = chatId.split('|');
  const doctorUser = Object.values(db.users).find((u) => u.role === 'doctor');
  const isUserAvail = (u) => Boolean(u && u.available !== false && u.registered !== false);

  const resolveChannelAvail = (ch) => {
    if (!ch) return false;
    if (ch === 'doctor') return isUserAvail(doctorUser);
    if (ch.includes(':')) {
      const m = ch.split(':')[1];
      return isUserAvail(db.users[m]);
    }
    if (ch.length === 10) return isUserAvail(db.users[ch]);
    return false;
  };

  if (viewer.role === 'patient') {
    return resolveChannelAvail(right);
  }
  if (left.length === 10) {
    // Doctor, Staff, or Pharmacy viewing a patient thread
    return resolveChannelAvail(left);
  }
  if (viewer.role === 'doctor') {
    // Doctor viewing staff <-> pharmacy or doctor <-> staff/pharmacy
    if (left === 'doctor') return resolveChannelAvail(right);
    return resolveChannelAvail(left) || resolveChannelAvail(right);
  }
  if (viewer.role === 'staff') {
    return left === 'doctor' ? resolveChannelAvail('doctor') : resolveChannelAvail(right);
  }
  if (viewer.role === 'pharmacy') {
    return left === 'doctor' ? resolveChannelAvail('doctor') : resolveChannelAvail(left);
  }
  return true;
}

function getPeerReceiptTimes(db, chatId, selfMobile) {
  const [left, right] = String(chatId || '').split('|');
  const peerMobiles = [];
  if (left && left.length === 10 && left !== selfMobile) {
    peerMobiles.push(left);
  } else if (right === 'doctor') {
    const docUser = Object.values(db.users).find((u) => u.role === 'doctor');
    if (docUser && docUser.mobile !== selfMobile) peerMobiles.push(docUser.mobile);
  } else if (right && right.includes(':')) {
    const m = right.split(':')[1];
    if (m && m !== selfMobile) peerMobiles.push(m);
  } else if (right === 'staff' || right === 'pharmacy') {
    Object.values(db.users)
      .filter((u) => u.role === right && u.mobile !== selfMobile)
      .forEach((u) => peerMobiles.push(u.mobile));
  }

  let peerReadAt = '';
  let peerDeliveredAt = '';
  peerMobiles.forEach((pm) => {
    const rec = db.readReceipts?.[pm] || {};
    const r = rec[chatId] || '';
    const d = rec.delivered?.[chatId] || '';
    if (r && (!peerReadAt || r > peerReadAt)) peerReadAt = r;
    if (d && (!peerDeliveredAt || d > peerDeliveredAt)) peerDeliveredAt = d;
  });
  if (peerReadAt && (!peerDeliveredAt || peerReadAt > peerDeliveredAt)) {
    peerDeliveredAt = peerReadAt;
  }
  return { peerDeliveredAt, peerReadAt };
}

function buildUserChats(db, user, { includeHidden = false } = {}) {
  const team = getTeamMap(db);
  const staffList = Object.values(team).filter((t) => t.role === 'staff');
  const pharmList = Object.values(team).filter((t) => t.role === 'pharmacy');
  const patients = Object.values(db.users).filter((u) => u.role === 'patient');
  const userReads = db.readReceipts[user.mobile] || {};
  const userDelivered = userReads.delivered || {};
  const archivedChats = db.archivedChats[user.mobile] || {};
  const deletedChats = db.deletedChats?.[user.mobile] || {};

  const chatMap = new Map();

  const ensureChat = (chatId, canPost, name = '') => {
    if (!chatMap.has(chatId)) {
      const { peerDeliveredAt, peerReadAt } = getPeerReceiptTimes(db, chatId, user.mobile);
      chatMap.set(chatId, {
        chat: chatId,
        canPost,
        name,
        text: '',
        time: '',
        unreadCount: 0,
        myDeliveredAt: userDelivered[chatId] || userReads[chatId] || '',
        ...getPeerReceiptTimes(db, chatId, user.mobile),
        myDeliveredAt: userDelivered[chatId] || userReads[chatId] || '',
        peerDeliveredAt,
        peerReadAt,
        peerAvailable: isPeerAvailable(db, chatId, user),
        archived: Boolean(archivedChats[chatId]),
        deletedAt: deletedChats[chatId] || '',
        hidden: Boolean(deletedChats[chatId]),
      });
    }
  };

  if (user.role === 'patient') {
    ensureChat(`${user.mobile}|doctor`, true, user.name);
    if (staffList.length) {
      staffList.forEach((s) => ensureChat(`${user.mobile}|staff:${s.mobile}`, true, user.name));
    } else {
      ensureChat(`${user.mobile}|staff`, true, user.name);
    }
    if (pharmList.length) {
      pharmList.forEach((p) => ensureChat(`${user.mobile}|pharmacy:${p.mobile}`, true, user.name));
    } else {
      ensureChat(`${user.mobile}|pharmacy`, true, user.name);
    }
  } else if (user.role === 'doctor') {
    patients.forEach((pt) => {
      ensureChat(`${pt.mobile}|doctor`, true, pt.name);
      staffList.forEach((s) => ensureChat(`${pt.mobile}|staff:${s.mobile}`, false, pt.name));
      pharmList.forEach((p) => ensureChat(`${pt.mobile}|pharmacy:${p.mobile}`, false, pt.name));
    });
    staffList.forEach((s) => ensureChat(`doctor|staff:${s.mobile}`, true));
    pharmList.forEach((p) => ensureChat(`doctor|pharmacy:${p.mobile}`, true));
    staffList.forEach((s) => {
      pharmList.forEach((p) => ensureChat(`staff:${s.mobile}|pharmacy:${p.mobile}`, false));
    });
  } else if (user.role === 'staff') {
    patients.forEach((pt) => {
      ensureChat(`${pt.mobile}|staff:${user.mobile}`, true, pt.name);
    });
    ensureChat(`doctor|staff:${user.mobile}`, true);
    pharmList.forEach((p) => ensureChat(`staff:${user.mobile}|pharmacy:${p.mobile}`, true));
  } else if (user.role === 'pharmacy') {
    patients.forEach((pt) => {
      ensureChat(`${pt.mobile}|pharmacy:${user.mobile}`, true, pt.name);
    });
    ensureChat(`doctor|pharmacy:${user.mobile}`, true);
    staffList.forEach((s) => ensureChat(`staff:${s.mobile}|pharmacy:${user.mobile}`, true));
  }

  db.messages.forEach((m) => {
    if (chatMap.has(m.chat)) {
      const entry = chatMap.get(m.chat);
      if (entry.deletedAt && m.time && m.time > entry.deletedAt) {
        entry.hidden = false;
      }
      entry.text = m.deletedAt
        ? 'This message was deleted'
        : m.text || (m.fileName ? `📎 ${m.fileName}` : '');
      entry.time = m.time;
      const lastRead = userReads[m.chat] || '';
      if (m.from !== user.mobile && (!lastRead || m.time > lastRead)) {
        entry.unreadCount += 1;
      }
    }
  });

  const chats = Array.from(chatMap.values())
    .filter((c) => includeHidden || !c.hidden)
    .map(({ deletedAt: _d, hidden: _h, ...rest }) => rest);
  return { chats, team };
}

export async function localApiCall(payload) {
  const db = loadDb();
  const action = payload.a;

  if (action === 'login') {
    const mobile = String(payload.mobile || '').replace(/\D/g, '').slice(-10);
    const pin = String(payload.pin || '').trim();
    const name = String(payload.name || '').trim();

    if (mobile.length !== 10 || !/^\d{4,6}$/.test(pin)) {
      throw new Error('Enter a valid 10-digit mobile number and 4–6 digit PIN.');
    }

    const existing = db.users[mobile];
    if (!existing) {
      if (!name) return { needName: true };
      db.users[mobile] = {
        mobile,
        pin,
        name,
        role: 'patient',
        registered: true,
        available: true,
      };
      saveDb(db);
      return { mobile, name, role: 'patient', available: true, token: `local-${mobile}` };
    }

    if (!existing.registered) {
      existing.pin = pin;
      if (name) existing.name = name;
      existing.registered = true;
      if (existing.available === undefined) existing.available = true;
      saveDb(db);
    } else if (existing.pin !== pin) {
      throw new Error('Incorrect PIN.');
    }

    return {
      mobile: existing.mobile,
      name: existing.name,
      role: existing.role,
      available: existing.available !== false,
      token: `local-${existing.mobile}`,
    };
  }

  const user = db.users[payload.mobile];
  if (!user) {
    throw new Error('Session expired. Please log in again.');
  }
  if (payload.token !== `local-${payload.mobile}`) {
    throw new Error('Session expired. Please log in again.');
  }

  if (action === 'list') {
    return buildUserChats(db, user);
  }

  if (action === 'archiveChat') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const [patientMobile, channel] = String(payload.chat || '').split('|');
    if (
      channel !== 'doctor' ||
      db.users[patientMobile]?.role !== 'patient' ||
      !buildUserChats(db, user).chats.some((chat) => chat.chat === payload.chat)
    ) {
      throw new Error('Only a patient’s Doctor conversation can be archived.');
    }
    if (!db.archivedChats[user.mobile]) db.archivedChats[user.mobile] = {};
    if (payload.archived) {
      db.archivedChats[user.mobile][payload.chat] = new Date().toISOString();
    } else {
      delete db.archivedChats[user.mobile][payload.chat];
    }
    saveDb(db);
    return { ok: true, archived: Boolean(payload.archived) };
  }

  if (action === 'deleteChat' || action === 'deleteArchivedChat') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    if (!buildUserChats(db, user, { includeHidden: true }).chats.some((chat) => chat.chat === payload.chat)) {
      throw new Error('Conversation not found.');
    }
    const beforeCount = db.messages.length;
    db.messages = db.messages.filter((m) => m.chat !== payload.chat);
    if (db.archivedChats?.[user.mobile]) {
      delete db.archivedChats[user.mobile][payload.chat];
    }
    if (!db.deletedChats) db.deletedChats = {};
    if (!db.deletedChats[user.mobile]) db.deletedChats[user.mobile] = {};
    db.deletedChats[user.mobile][payload.chat] = new Date().toISOString();
    if (db.typing?.[payload.chat]) {
      delete db.typing[payload.chat];
    }
    saveDb(db);
    return { ok: true, deletedMessages: beforeCount - db.messages.length };
  }

  if (action === 'availability') {
    user.available = Boolean(payload.available);
    saveDb(db);
    return { available: user.available };
  }

  if (action === 'markDelivered') {
    const deliveredMap = payload.deliveredMap || {};
    const entries = Object.entries(deliveredMap).filter(([k, v]) => k && v);
    if (!entries.length) return { ok: true };
    if (!db.readReceipts[user.mobile]) db.readReceipts[user.mobile] = {};
    if (!db.readReceipts[user.mobile].delivered) db.readReceipts[user.mobile].delivered = {};
    entries.forEach(([chatId, time]) => {
      const prev = db.readReceipts[user.mobile].delivered[chatId] || '';
      if (!prev || time > prev) {
        db.readReceipts[user.mobile].delivered[chatId] = time;
      }
    });
    saveDb(db);
    return { ok: true };
  }

  if (action === 'markRead') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    if (!chats.some((c) => c.chat === payload.chat)) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    if (!db.readReceipts[user.mobile]) db.readReceipts[user.mobile] = {};
    if (!db.readReceipts[user.mobile].delivered) db.readReceipts[user.mobile].delivered = {};
    const nowIso = new Date().toISOString();
    db.readReceipts[user.mobile][payload.chat] = nowIso;
    db.readReceipts[user.mobile].delivered[payload.chat] = nowIso;
    saveDb(db);
    return { ok: true };
  }

  if (action === 'fetch') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    const target = chats.find((c) => c.chat === payload.chat);
    if (!target) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    const allMsgs = db.messages.filter((m) => m.chat === payload.chat);
    const limit = Number(payload.limit) > 0 ? Number(payload.limit) : 30;
    const before = payload.before || '';

    const filtered = before ? allMsgs.filter((m) => m.time < before) : allMsgs;
    const hasMore = filtered.length > limit;
    const msgs = hasMore ? filtered.slice(filtered.length - limit) : filtered;

    return {
      msgs,
      canPost: target.canPost,
      hasMore,
      totalCount: allMsgs.length,
    };
  }

  if (action === 'send') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    const target = chats.find((c) => c.chat === payload.chat);
    if (!target) {
      throw new Error('Access denied: conversation not found.');
    }
    if (!target.canPost) {
      throw new Error('View-only conversation: you cannot post messages here.');
    }

    const cleanText = String(payload.text || '').trim();
    if (!cleanText && !payload.file) {
      throw new Error('Cannot send an empty message.');
    }

    let replyTo = null;
    if (payload.replyTo?.id) {
      const original = db.messages.find(
        (message) => message.id === payload.replyTo.id && message.chat === payload.chat
      );
      if (!original) {
        throw new Error('The message you are replying to could not be found.');
      }
      replyTo = {
        id: original.id,
        name: original.name,
        text: original.deletedAt ? '' : original.text,
        fileName: original.deletedAt ? '' : original.fileName,
        deleted: Boolean(original.deletedAt),
      };
    }

    let fileId = '';
    let fileName = '';
    let mime = '';
    if (payload.file) {
      fileId = `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      fileName = payload.file.name;
      mime = payload.file.mime;
      await putCachedFile(fileId, { b64: payload.file.b64, mime, name: fileName });
    }
    const nowIso = new Date().toISOString();
    db.messages.push({
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      chat: payload.chat,
      from: user.mobile,
      name: user.name,
      role: user.role,
      text: cleanText,
      fileId,
      fileName,
      mime,
      time: nowIso,
      replyTo,
    });
    const [patientMobile, channel] = payload.chat.split('|');
    if (user.role === 'patient' && channel === 'doctor' && user.mobile === patientMobile) {
      Object.values(db.users)
        .filter((account) => account.role === 'doctor')
        .forEach((doctor) => {
          if (db.archivedChats[doctor.mobile]) {
            delete db.archivedChats[doctor.mobile][payload.chat];
          }
        });
    }
    if (!db.readReceipts[user.mobile]) db.readReceipts[user.mobile] = {};
    db.readReceipts[user.mobile][payload.chat] = nowIso;
    if (db.typing?.[payload.chat]) {
      delete db.typing[payload.chat][user.mobile];
    }
    saveDb(db);
    return { ok: true };
  }

  if (action === 'typing') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    const target = chats.find((c) => c.chat === payload.chat);
    if (!target || !target.canPost) return { ok: false };
    if (!db.typing) db.typing = {};
    if (!db.typing[payload.chat]) db.typing[payload.chat] = {};
    if (payload.isTyping) {
      db.typing[payload.chat][user.mobile] = {
        name: user.name,
        role: user.role,
        updatedAt: Date.now(),
      };
    } else {
      delete db.typing[payload.chat][user.mobile];
    }
    saveDb(db);
    return { ok: true };
  }

  if (action === 'getTyping') {
    const now = Date.now();
    const chatTyping = db.typing?.[payload.chat] || {};
    const typingUsers = Object.entries(chatTyping)
      .filter(([mobile, entry]) => mobile !== user.mobile && entry && now - entry.updatedAt < 6000)
      .map(([mobile, entry]) => ({ mobile, name: entry.name, role: entry.role }));
    return { typingUsers };
  }

  if (action === 'reactMessage') {
    if (!MESSAGE_REACTIONS.includes(payload.emoji)) {
      throw new Error('Unsupported reaction.');
    }
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    if (!chats.some((c) => c.chat === payload.chat)) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    const message = db.messages.find(
      (item) => item.id === payload.messageId && item.chat === payload.chat
    );
    if (!message || message.deletedAt) {
      throw new Error('Message not found or already deleted.');
    }
    if (!Array.isArray(message.reactions)) message.reactions = [];
    let reaction = message.reactions.find((item) => item.emoji === payload.emoji);
    if (!reaction) {
      reaction = { emoji: payload.emoji, users: [] };
      message.reactions.push(reaction);
    }
    if (!Array.isArray(reaction.users)) reaction.users = [];
    if (reaction.users.includes(user.mobile)) {
      reaction.users = reaction.users.filter((mobile) => mobile !== user.mobile);
      if (reaction.users.length === 0) {
        message.reactions = message.reactions.filter((item) => item !== reaction);
      }
    } else {
      reaction.users.push(user.mobile);
    }
    saveDb(db);
    return { reactions: message.reactions };
  }

  if (action === 'deleteMessage') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    if (!chats.some((c) => c.chat === payload.chat)) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    const message = db.messages.find(
      (item) => item.id === payload.messageId && item.chat === payload.chat
    );
    if (!message) throw new Error('Message not found.');
    if (message.deletedAt) return { ok: true };
    if (message.from !== user.mobile && user.role !== 'doctor') {
      throw new Error('You can delete only your own messages.');
    }
    message.deletedAt = new Date().toISOString();
    message.deletedBy = user.mobile;
    db.messages.forEach((item) => {
      if (item.replyTo?.id === message.id) {
        item.replyTo = {
          ...item.replyTo,
          text: '',
          fileName: '',
          deleted: true,
        };
      }
    });
    saveDb(db);
    return { ok: true, deletedAt: message.deletedAt };
  }

  if (action === 'file') {
    const { chats } = buildUserChats(db, user, { includeHidden: true });
    const authorizedChatIds = new Set(chats.map((c) => c.chat));
    const message = db.messages.find(
      (m) => m.fileId === payload.id && !m.deletedAt && authorizedChatIds.has(m.chat)
    );
    if (!message) {
      throw new Error('Access denied: you cannot access this file.');
    }
    const cached = await getCachedFile(payload.id);
    if (!cached) throw new Error('File not found in offline cache.');
    return {
      blob: cached.blob || null,
      b64: cached.b64 || '',
      mime: cached.mime,
      name: cached.name,
    };
  }

  if (action === 'settings') {
    const s = { ...db.settings };
    if (s.statusTo && s.statusTo !== 'all' && s.statusTo !== user.role && user.role !== 'doctor') {
      s.status = '';
    }
    return { settings: s, me: { role: user.role, name: user.name, available: user.available !== false } };
  }

  if (action === 'saveSettings') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    db.settings = { ...db.settings, ...(payload.set || {}) };
    if (payload.set && 'status' in payload.set) {
      db.settings.statusAt = payload.set.status ? new Date().toISOString() : '';
    }
    saveDb(db);
    return { settings: db.settings };
  }

  if (action === 'teamList') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    return { team: Object.values(getTeamMap(db)) };
  }

  if (action === 'teamSet') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const m = String(payload.m || '').replace(/\D/g, '').slice(-10);
    if (m.length !== 10) throw new Error('Enter a valid 10-digit mobile number.');
    if (m === user.mobile) {
      throw new Error('You cannot change your own Doctor role.');
    }
    if (!['staff', 'pharmacy', 'patient'].includes(payload.role)) {
      throw new Error('Invalid team role.');
    }
    if (payload.role === 'patient') {
      if (db.users[m]) db.users[m].role = 'patient';
    } else {
      const cur = db.users[m] || { mobile: m, pin: '1234', registered: false };
      db.users[m] = {
        ...cur,
        name: payload.name || cur.name || '',
        role: payload.role,
      };
    }
    saveDb(db);
    return { ok: true };
  }

  if (action === 'resetPin') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const m = String(payload.m || '').replace(/\D/g, '').slice(-10);
    const pin = String(payload.pin || '').trim();
    if (!db.users[m]) throw new Error('User not found.');
    if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN must be 4–6 digits.');
    db.users[m].pin = pin;
    saveDb(db);
    return { ok: true };
  }

  if (action === 'profile') {
    if (payload.name !== undefined) {
      const clean = String(payload.name).trim();
      if (!clean) throw new Error('Name cannot be empty.');
      user.name = clean;
      saveDb(db);
      return { name: user.name };
    }
    if (payload.oldPin !== undefined && payload.newPin !== undefined) {
      if (user.pin !== String(payload.oldPin).trim()) {
        throw new Error('Current PIN is incorrect.');
      }
      const np = String(payload.newPin).trim();
      if (!/^\d{4,6}$/.test(np)) throw new Error('New PIN must be 4–6 digits.');
      user.pin = np;
      saveDb(db);
      return { ok: true };
    }
  }

  if (action === 'export') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    return {
      messages: db.messages.map((m) => ({
        time: m.time,
        chat: m.chat,
        fromMobile: m.from,
        fromName: m.name,
        fromRole: m.role,
        text: m.deletedAt ? '[deleted]' : m.text,
        fileName: m.deletedAt ? '' : m.fileName,
      })),
    };
  }

  if (action === 'backup') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const folder = `Cabello-Piel-Backup-${new Date().toISOString().slice(0, 10)}`;
    const fileCount = await countCachedFiles();
    const redactedDb = {
      ...db,
      users: Object.fromEntries(
        Object.entries(db.users).map(([mobile, account]) => [
          mobile,
          { ...account, pin: '' },
        ])
      ),
    };
    const blob = new Blob([JSON.stringify(redactedDb, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${folder}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return {
      messages: db.messages.length,
      files: fileCount,
      folder,
    };
  }

  throw new Error('Unsupported action.');
}

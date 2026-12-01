import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit as fsLimit,
  onSnapshot,
} from 'firebase/firestore';
import { getFirebaseDb } from './firebaseConfig';
import { putCachedFile, getCachedFile } from './fileCacheDb';

const CHUNK_SIZE = 650000; // < 1 MiB Firestore document limit (100% free Spark plan)
const MESSAGE_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function typingDocId(chatId) {
  return String(chatId || '').replace(/\|/g, '__');
}

const DEFAULT_SETTINGS = {
  g: '#0e6232',
  p: '#6b214f',
  status: '',
  statusTo: 'all',
  statusAt: '',
  info: 'Cabello-Piel Hair, Skin & Laser Clinic\nDr. Prashant Innarkar\nWebsite: www.drprashantinnarkar.com\nSend skin/hair photos, PDF lab reports, or an appointment message anytime.',
};

const SEED_USERS = [
  {
    mobile: '9999999999',
    pin: '1234',
    name: 'Dr. Prashant Innarkar',
    role: 'doctor',
    registered: true,
    available: true,
  },
  {
    mobile: '8888888888',
    pin: '1234',
    name: 'Clinic Reception',
    role: 'staff',
    registered: true,
    available: true,
  },
  {
    mobile: '7777777777',
    pin: '1234',
    name: 'Clinic Pharmacy',
    role: 'pharmacy',
    registered: true,
    available: true,
  },
];

let seededPromise = null;

async function ensureSeeded(db) {
  if (!seededPromise) {
    seededPromise = (async () => {
      const docRef = doc(db, 'users', '9999999999');
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        await Promise.all(
          SEED_USERS.map((u) => setDoc(doc(db, 'users', u.mobile), u, { merge: true }))
        );
      }
      const setRef = doc(db, 'settings', 'clinic');
      const setSnap = await getDoc(setRef);
      if (!setSnap.exists()) {
        await setDoc(setRef, DEFAULT_SETTINGS);
      }
    })();
  }
  return seededPromise;
}

export function splitBase64Chunks(b64, chunkSize = CHUNK_SIZE) {
  const chunks = [];
  for (let i = 0; i < b64.length; i += chunkSize) {
    chunks.push(b64.slice(i, i + chunkSize));
  }
  return chunks.length ? chunks : [''];
}

function getTeamMap(usersMap) {
  const team = {};
  Object.values(usersMap).forEach((u) => {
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

function isPeerAvailable(usersMap, chatId, viewer) {
  const [left, right] = chatId.split('|');
  const doctorUser = Object.values(usersMap).find((u) => u.role === 'doctor');
  const isUserAvail = (u) => Boolean(u && u.available !== false && u.registered !== false);

  const resolveChannelAvail = (ch) => {
    if (!ch) return false;
    if (ch === 'doctor') return isUserAvail(doctorUser);
    if (ch.includes(':')) {
      const m = ch.split(':')[1];
      return isUserAvail(usersMap[m]);
    }
    if (ch.length === 10) return isUserAvail(usersMap[ch]);
    return false;
  };

  if (viewer.role === 'patient') return resolveChannelAvail(right);
  if (left.length === 10) return resolveChannelAvail(left);
  if (viewer.role === 'doctor') {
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

function getPeerReceiptTimes(chatId, selfMobile, allReceipts, usersMap) {
  const [left, right] = String(chatId || '').split('|');
  const peerMobiles = [];
  if (left && left.length === 10 && left !== selfMobile) {
    peerMobiles.push(left);
  } else if (right === 'doctor') {
    const docUser = Object.values(usersMap).find((u) => u.role === 'doctor');
    if (docUser && docUser.mobile !== selfMobile) peerMobiles.push(docUser.mobile);
  } else if (right && right.includes(':')) {
    const m = right.split(':')[1];
    if (m && m !== selfMobile) peerMobiles.push(m);
  } else if (right === 'staff' || right === 'pharmacy') {
    Object.values(usersMap)
      .filter((u) => u.role === right && u.mobile !== selfMobile)
      .forEach((u) => peerMobiles.push(u.mobile));
  }

  let peerReadAt = '';
  let peerDeliveredAt = '';
  peerMobiles.forEach((pm) => {
    const rec = allReceipts?.[pm] || {};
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

function buildUserChats(usersMap, messagesList, allReceipts, user, { includeHidden = false } = {}) {
  const team = getTeamMap(usersMap);
  const staffList = Object.values(team).filter((t) => t.role === 'staff');
  const pharmList = Object.values(team).filter((t) => t.role === 'pharmacy');
  const patients = Object.values(usersMap).filter((u) => u.role === 'patient');
  const userReads = allReceipts?.[user.mobile] || {};
  const userDelivered = userReads.delivered || {};
  const archivedChats = user.archivedChats || {};
  const deletedChats = user.deletedChats || {};

  const chatMap = new Map();
  const ensureChat = (chatId, canPost, name = '') => {
    if (!chatMap.has(chatId)) {
      const { peerDeliveredAt, peerReadAt } = getPeerReceiptTimes(
        chatId,
        user.mobile,
        allReceipts,
        usersMap
      );
      const deletedAt = deletedChats[chatId] || '';
      chatMap.set(chatId, {
        chat: chatId,
        canPost,
        name,
        text: '',
        time: '',
        unreadCount: 0,
        myDeliveredAt: userDelivered[chatId] || userReads[chatId] || '',
        peerDeliveredAt,
        peerReadAt,
        peerAvailable: isPeerAvailable(usersMap, chatId, user),
        archived: Boolean(archivedChats[chatId]),
        deletedAt,
        hidden: Boolean(deletedAt),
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
    patients.forEach((pt) => ensureChat(`${pt.mobile}|staff:${user.mobile}`, true, pt.name));
    ensureChat(`doctor|staff:${user.mobile}`, true);
    pharmList.forEach((p) => ensureChat(`staff:${user.mobile}|pharmacy:${p.mobile}`, true));
  } else if (user.role === 'pharmacy') {
    patients.forEach((pt) => ensureChat(`${pt.mobile}|pharmacy:${user.mobile}`, true, pt.name));
    ensureChat(`doctor|pharmacy:${user.mobile}`, true);
    staffList.forEach((s) => ensureChat(`staff:${s.mobile}|pharmacy:${user.mobile}`, true));
  }

  messagesList.forEach((m) => {
    if (chatMap.has(m.chat)) {
      const entry = chatMap.get(m.chat);
      if (entry.deletedAt && m.time && m.time > entry.deletedAt) {
        entry.hidden = false;
      }
      if (!entry.time || m.time >= entry.time) {
        entry.text = m.deletedAt
          ? 'This message was deleted'
          : m.text || (m.fileName ? `📎 ${m.fileName}` : '');
        entry.time = m.time;
      }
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

async function fetchUsersMap(db) {
  const snap = await getDocs(collection(db, 'users'));
  const map = {};
  snap.forEach((d) => {
    map[d.id] = d.data();
  });
  return map;
}

export async function firebaseApiCall(payload) {
  const db = getFirebaseDb();
  await ensureSeeded(db);
  const action = payload.a;

  if (action === 'login') {
    const mobile = String(payload.mobile || '').replace(/\D/g, '').slice(-10);
    const pin = String(payload.pin || '').trim();
    const name = String(payload.name || '').trim();

    if (mobile.length !== 10 || !/^\d{4,6}$/.test(pin)) {
      throw new Error('Enter a valid 10-digit mobile number and 4–6 digit PIN.');
    }

    const userRef = doc(db, 'users', mobile);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      if (!name) return { needName: true };
      const newUser = {
        mobile,
        pin,
        name,
        role: 'patient',
        registered: true,
        available: true,
      };
      await setDoc(userRef, newUser);
      return { mobile, name, role: 'patient', available: true, token: `fs-${mobile}` };
    }

    const existing = snap.data();
    if (!existing.registered) {
      await setDoc(
        userRef,
        {
          pin,
          name: name || existing.name || '',
          registered: true,
          available: existing.available !== false,
        },
        { merge: true }
      );
      return {
        mobile: existing.mobile,
        name: name || existing.name || '',
        role: existing.role,
        available: existing.available !== false,
        token: `fs-${existing.mobile}`,
      };
    }

    if (existing.pin !== pin) {
      throw new Error('Incorrect PIN.');
    }

    return {
      mobile: existing.mobile,
      name: existing.name,
      role: existing.role,
      available: existing.available !== false,
      token: `fs-${existing.mobile}`,
    };
  }

  const userSnap = await getDoc(doc(db, 'users', String(payload.mobile || '')));
  if (!userSnap.exists()) {
    throw new Error('Session expired. Please log in again.');
  }
  const user = userSnap.data();

  if (action === 'list') {
    const [usersMap, msgsSnap, readsSnap] = await Promise.all([
      fetchUsersMap(db),
      getDocs(query(collection(db, 'messages'), orderBy('time', 'asc'))),
      getDocs(collection(db, 'readReceipts')),
    ]);
    const msgs = msgsSnap.docs.map((d) => d.data());
    const allReceipts = {};
    readsSnap.forEach((d) => {
      allReceipts[d.id] = d.data();
    });
    return buildUserChats(usersMap, msgs, allReceipts, user);
  }

  if (action === 'availability') {
    const nextAvail = Boolean(payload.available);
    await setDoc(doc(db, 'users', user.mobile), { available: nextAvail }, { merge: true });
    return { available: nextAvail };
  }

  if (action === 'markDelivered') {
    const deliveredMap = payload.deliveredMap || {};
    const entries = Object.entries(deliveredMap).filter(([k, v]) => k && v);
    if (!entries.length) return { ok: true };
    const delivered = Object.fromEntries(entries);
    await setDoc(doc(db, 'readReceipts', user.mobile), { delivered }, { merge: true });
    return { ok: true };
  }

  if (action === 'markRead') {
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, 'readReceipts', user.mobile),
      { [payload.chat]: nowIso, delivered: { [payload.chat]: nowIso } },
      { merge: true }
    );
    return { ok: true };
  }

  if (action === 'fetch') {
    const usersMap = await fetchUsersMap(db);
    const { chats } = buildUserChats(usersMap, [], {}, user, { includeHidden: true });
    const target = chats.find((c) => c.chat === payload.chat);
    if (!target) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }

    const q = query(collection(db, 'messages'), where('chat', '==', payload.chat));
    const snap = await getDocs(q);
    const allMsgs = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const limit = Number(payload.limit) > 0 ? Number(payload.limit) : 30;
    const before = payload.before || '';
    const filtered = before ? allMsgs.filter((m) => m.time < before) : allMsgs;
    const hasMore = filtered.length > limit;
    const msgs = hasMore ? filtered.slice(filtered.length - limit) : filtered;

    return { msgs, canPost: target.canPost, hasMore, totalCount: allMsgs.length };
  }

function canUserPostInChat(chatId, user) {
  const [left, right] = String(chatId || '').split('|');
  if (!left || !right || !user) return { allowed: false, canPost: false };

  if (user.role === 'patient') {
    const ok =
      left === user.mobile &&
      (right === 'doctor' || right.startsWith('staff') || right.startsWith('pharmacy'));
    return { allowed: ok, canPost: ok };
  }
  if (user.role === 'doctor') {
    const canPost =
      (left.length === 10 && right === 'doctor') ||
      (left === 'doctor' && (right.startsWith('staff:') || right.startsWith('pharmacy:')));
    const viewOnly =
      (left.length === 10 && (right.startsWith('staff:') || right.startsWith('pharmacy:'))) ||
      (left.startsWith('staff:') && right.startsWith('pharmacy:'));
    return { allowed: canPost || viewOnly, canPost };
  }
  if (user.role === 'staff') {
    const tag = `staff:${user.mobile}`;
    const ok =
      (left.length === 10 && right === tag) ||
      (left === 'doctor' && right === tag) ||
      (left === tag && right.startsWith('pharmacy:'));
    return { allowed: ok, canPost: ok };
  }
  if (user.role === 'pharmacy') {
    const tag = `pharmacy:${user.mobile}`;
    const ok =
      (left.length === 10 && right === tag) ||
      (left === 'doctor' && right === tag) ||
      (left.startsWith('staff:') && right === tag);
    return { allowed: ok, canPost: ok };
  }
  return { allowed: false, canPost: false };
}

  if (action === 'typing') {
    const { allowed, canPost } = canUserPostInChat(payload.chat, user);
    if (!allowed || !canPost) return { ok: false };
    const isTyping = Boolean(payload.isTyping);
    await setDoc(
      doc(db, 'typing', typingDocId(payload.chat)),
      {
        users: {
          [user.mobile]: isTyping
            ? { name: user.name, role: user.role, updatedAt: Date.now() }
            : null,
        },
      },
      { merge: true }
    );
    return { ok: true };
  }

  if (action === 'send') {
    const { allowed, canPost } = canUserPostInChat(payload.chat, user);
    if (!allowed) throw new Error('Access denied: conversation not found.');
    if (!canPost) throw new Error('View-only conversation: you cannot post messages here.');

    const cleanText = String(payload.text || '').trim();
    if (!cleanText && !payload.file) {
      throw new Error('Cannot send an empty message.');
    }

    let fileId = '';
    let fileName = '';
    let mime = '';

    if (payload.file) {
      fileId = `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      fileName = payload.file.name;
      mime = payload.file.mime;
      const chunks = splitBase64Chunks(payload.file.b64);

      await setDoc(doc(db, 'files', fileId), {
        name: fileName,
        mime,
        chunkCount: chunks.length,
        createdAt: new Date().toISOString(),
      });
      await Promise.all(
        chunks.map((chunk, idx) =>
          setDoc(doc(db, 'files', fileId, 'chunks', String(idx)), { data: chunk })
        )
      );
      putCachedFile(fileId, { b64: payload.file.b64, mime, name: fileName }).catch(() => {});
    }

    const nowIso = new Date().toISOString();
    const msgPayload = {
      chat: payload.chat,
      from: user.mobile,
      name: user.name,
      role: user.role,
      text: cleanText,
      fileId,
      fileName,
      mime,
      time: nowIso,
    };
    if (payload.replyTo?.id) {
      msgPayload.replyTo = {
        id: payload.replyTo.id,
        name: String(payload.replyTo.name || ''),
        text: String(payload.replyTo.text || ''),
        fileName: String(payload.replyTo.fileName || ''),
        deleted: Boolean(payload.replyTo.deleted),
      };
    }

    await addDoc(collection(db, 'messages'), msgPayload);
    const [patientMobile, channel] = String(payload.chat || '').split('|');
    const unarchivePromise =
      user.role === 'patient' && channel === 'doctor' && user.mobile === patientMobile
        ? getDocs(query(collection(db, 'users'), where('role', '==', 'doctor')))
            .then((snap) =>
              Promise.all(
                snap.docs.map((d) =>
                  setDoc(
                    doc(db, 'users', d.id),
                    { archivedChats: { [payload.chat]: null } },
                    { merge: true }
                  ).catch(() => {})
                )
              )
            )
            .catch(() => {})
        : Promise.resolve();
    Promise.all([
      setDoc(
        doc(db, 'readReceipts', user.mobile),
        { [payload.chat]: nowIso, delivered: { [payload.chat]: nowIso } },
        { merge: true }
      ).catch(() => {}),
      setDoc(
        doc(db, 'typing', typingDocId(payload.chat)),
        { users: { [user.mobile]: null } },
        { merge: true }
      ).catch(() => {}),
      unarchivePromise,
    ]);
    return { ok: true };
  }

  if (action === 'reactMessage') {
    if (!MESSAGE_REACTIONS.includes(payload.emoji)) {
      throw new Error('Unsupported reaction.');
    }
    const { allowed } = canUserPostInChat(payload.chat, user);
    if (!allowed) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    const msgRef = doc(db, 'messages', String(payload.messageId || ''));
    const msgSnap = await getDoc(msgRef);
    if (!msgSnap.exists() || msgSnap.data().chat !== payload.chat || msgSnap.data().deletedAt) {
      throw new Error('Message not found or already deleted.');
    }
    const existing = msgSnap.data();
    const reactions = Array.isArray(existing.reactions)
      ? existing.reactions.map((item) => ({
          emoji: item.emoji,
          users: Array.isArray(item.users) ? [...item.users] : [],
        }))
      : [];
    let reaction = reactions.find((item) => item.emoji === payload.emoji);
    if (!reaction) {
      reaction = { emoji: payload.emoji, users: [] };
      reactions.push(reaction);
    }
    if (reaction.users.includes(user.mobile)) {
      reaction.users = reaction.users.filter((mobile) => mobile !== user.mobile);
    } else {
      reaction.users.push(user.mobile);
    }
    const cleaned = reactions.filter((item) => item.users.length > 0);
    await setDoc(msgRef, { reactions: cleaned }, { merge: true });
    return { reactions: cleaned };
  }

  if (action === 'deleteMessage') {
    const { allowed } = canUserPostInChat(payload.chat, user);
    if (!allowed) {
      throw new Error('Access denied: you are not a participant in this conversation.');
    }
    const msgRef = doc(db, 'messages', String(payload.messageId || ''));
    const msgSnap = await getDoc(msgRef);
    if (!msgSnap.exists() || msgSnap.data().chat !== payload.chat) {
      throw new Error('Message not found.');
    }
    const msg = msgSnap.data();
    if (msg.deletedAt) return { ok: true };
    if (msg.from !== user.mobile && user.role !== 'doctor') {
      throw new Error('You can delete only your own messages.');
    }
    const deletedAt = new Date().toISOString();
    await setDoc(msgRef, { deletedAt, deletedBy: user.mobile }, { merge: true });
    return { ok: true, deletedAt };
  }

  if (action === 'archiveChat') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const [patientMobile, channel] = String(payload.chat || '').split('|');
    if (channel !== 'doctor' || !patientMobile || patientMobile.length !== 10) {
      throw new Error('Only a patient’s Doctor conversation can be archived.');
    }
    const archivedAt = payload.archived ? new Date().toISOString() : null;
    await setDoc(
      doc(db, 'users', user.mobile),
      { archivedChats: { [payload.chat]: archivedAt } },
      { merge: true }
    );
    return { ok: true, archived: Boolean(payload.archived) };
  }

  if (action === 'deleteChat' || action === 'deleteArchivedChat') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const [left, right] = String(payload.chat || '').split('|');
    if (!left || !right) {
      throw new Error('Invalid conversation.');
    }
    const msgsSnap = await getDocs(
      query(collection(db, 'messages'), where('chat', '==', payload.chat))
    );
    const fileIds = Array.from(
      new Set(msgsSnap.docs.map((d) => d.data()?.fileId).filter(Boolean))
    );
    await Promise.all(
      fileIds.map(async (fid) => {
        const chunksSnap = await getDocs(collection(db, 'files', fid, 'chunks')).catch(() => null);
        if (chunksSnap) {
          await Promise.all(chunksSnap.docs.map((c) => deleteDoc(c.ref).catch(() => {})));
        }
        await deleteDoc(doc(db, 'files', fid)).catch(() => {});
      })
    );
    await Promise.all(msgsSnap.docs.map((d) => deleteDoc(d.ref)));
    await Promise.all([
      deleteDoc(doc(db, 'typing', typingDocId(payload.chat))).catch(() => {}),
      setDoc(
        doc(db, 'users', user.mobile),
        {
          archivedChats: { [payload.chat]: null },
          deletedChats: { [payload.chat]: new Date().toISOString() },
        },
        { merge: true }
      ),
    ]);
    return { ok: true, deletedMessages: msgsSnap.size, deletedFiles: fileIds.length };
  }

  if (action === 'file') {
    const cached = await getCachedFile(payload.id).catch(() => null);
    if (cached?.blob) {
      return { blob: cached.blob, b64: cached.b64 || '', mime: cached.mime, name: cached.name };
    }
    const metaSnap = await getDoc(doc(db, 'files', payload.id));
    if (!metaSnap.exists()) throw new Error('File not found.');
    const meta = metaSnap.data();
    const parts = [];
    for (let i = 0; i < (meta.chunkCount || 1); i++) {
      const cSnap = await getDoc(doc(db, 'files', payload.id, 'chunks', String(i)));
      if (cSnap.exists()) parts.push(cSnap.data().data);
    }
    const b64 = parts.join('');
    await putCachedFile(payload.id, { b64, mime: meta.mime, name: meta.name }).catch(() => {});
    return { b64, mime: meta.mime, name: meta.name };
  }

  if (action === 'settings') {
    const snap = await getDoc(doc(db, 'settings', 'clinic'));
    const s = snap.exists() ? { ...snap.data() } : { ...DEFAULT_SETTINGS };
    if (s.statusTo && s.statusTo !== 'all' && s.statusTo !== user.role && user.role !== 'doctor') {
      s.status = '';
    }
    return {
      settings: s,
      me: { role: user.role, name: user.name, available: user.available !== false },
    };
  }

  if (action === 'saveSettings') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const update = { ...(payload.set || {}) };
    if ('status' in update) {
      update.statusAt = update.status ? new Date().toISOString() : '';
    }
    await setDoc(doc(db, 'settings', 'clinic'), update, { merge: true });
    const snap = await getDoc(doc(db, 'settings', 'clinic'));
    return { settings: snap.data() };
  }

  if (action === 'teamList') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const usersMap = await fetchUsersMap(db);
    return { team: Object.values(getTeamMap(usersMap)) };
  }

  if (action === 'teamSet') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const m = String(payload.m || '').replace(/\D/g, '').slice(-10);
    if (m.length !== 10) throw new Error('Enter a valid 10-digit mobile number.');
    if (m === user.mobile) throw new Error('You cannot change your own Doctor role.');
    const targetRef = doc(db, 'users', m);
    if (payload.role === 'patient') {
      await setDoc(targetRef, { role: 'patient' }, { merge: true });
    } else {
      const snap = await getDoc(targetRef);
      const cur = snap.exists()
        ? snap.data()
        : { mobile: m, pin: '1234', registered: false, available: true };
      await setDoc(targetRef, {
        ...cur,
        name: payload.name || cur.name || '',
        role: payload.role,
      });
    }
    return { ok: true };
  }

  if (action === 'resetPin') {
    if (user.role !== 'doctor') throw new Error('Doctor access only.');
    const m = String(payload.m || '').replace(/\D/g, '').slice(-10);
    const pin = String(payload.pin || '').trim();
    if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN must be 4–6 digits.');
    const targetRef = doc(db, 'users', m);
    const snap = await getDoc(targetRef);
    if (!snap.exists()) throw new Error('User not found.');
    await setDoc(targetRef, { pin }, { merge: true });
    return { ok: true };
  }

  if (action === 'profile') {
    const userRef = doc(db, 'users', user.mobile);
    if (payload.name !== undefined) {
      const clean = String(payload.name).trim();
      if (!clean) throw new Error('Name cannot be empty.');
      await setDoc(userRef, { name: clean }, { merge: true });
      return { name: clean };
    }
    if (payload.oldPin !== undefined && payload.newPin !== undefined) {
      if (user.pin !== String(payload.oldPin).trim()) {
        throw new Error('Current PIN is incorrect.');
      }
      const np = String(payload.newPin).trim();
      if (!/^\d{4,6}$/.test(np)) throw new Error('New PIN must be 4–6 digits.');
      await setDoc(userRef, { pin: np }, { merge: true });
      return { ok: true };
    }
  }

  if (action === 'export') {
    const snap = await getDocs(query(collection(db, 'messages'), orderBy('time', 'asc')));
    return {
      messages: snap.docs.map((d) => {
        const m = d.data();
        return {
          time: m.time,
          chat: m.chat,
          fromMobile: m.from,
          fromName: m.name,
          fromRole: m.role,
          text: m.text,
          fileName: m.fileName,
        };
      }),
    };
  }

  if (action === 'backup') {
    const [usersMap, msgsSnap, filesSnap] = await Promise.all([
      fetchUsersMap(db),
      getDocs(query(collection(db, 'messages'), orderBy('time', 'asc'))),
      getDocs(collection(db, 'files')),
    ]);
    const msgs = msgsSnap.docs.map((d) => d.data());
    const folder = `Cabello-Piel-Firestore-Backup-${new Date().toISOString().slice(0, 10)}`;
    const blob = new Blob([JSON.stringify({ users: usersMap, messages: msgs }, null, 2)], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${folder}.json`;
    a.click();
    return { messages: msgs.length, files: filesSnap.size, folder };
  }

  throw new Error('Unsupported action.');
}

export function subscribeFirebaseChats(session, onUpdate) {
  const db = getFirebaseDb();
  let usersMap = {};
  let messagesList = [];
  let allReceipts = {};
  let readyUsers = false;

  const emit = () => {
    if (!readyUsers) return;
    const me = usersMap[session.mobile];
    if (!me) return;
    onUpdate(buildUserChats(usersMap, messagesList, allReceipts, me));
  };

  const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
    usersMap = {};
    snap.forEach((d) => {
      usersMap[d.id] = d.data();
    });
    readyUsers = true;
    emit();
  });

  const unsubMsgs = onSnapshot(query(collection(db, 'messages'), orderBy('time', 'asc')), (snap) => {
    messagesList = snap.docs.map((d) => d.data());
    emit();
  });

  const unsubReads = onSnapshot(collection(db, 'readReceipts'), (snap) => {
    allReceipts = {};
    snap.forEach((d) => {
      allReceipts[d.id] = d.data();
    });
    emit();
  });

  return () => {
    unsubUsers();
    unsubMsgs();
    unsubReads();
  };
}

export function subscribeFirebaseMessages(chatId, limitCount, onUpdate) {
  const db = getFirebaseDb();
  const q = query(collection(db, 'messages'), where('chat', '==', chatId));
  return onSnapshot(
    q,
    (snap) => {
      const allMsgs = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const hasMore = allMsgs.length > limitCount;
      const msgs = hasMore ? allMsgs.slice(allMsgs.length - limitCount) : allMsgs;
      onUpdate({ msgs, hasMore });
    },
    (err) => {
      console.error('Firestore message listener error:', err);
    }
  );
}

const TYPING_TTL_MS = 6000;

export function subscribeFirebaseTyping(chatId, selfMobile, onUpdate) {
  const db = getFirebaseDb();
  let expiryTimer = null;
  let latestUsers = {};

  const emitActive = () => {
    clearTimeout(expiryTimer);
    const now = Date.now();
    const active = [];
    let soonestExpiry = Infinity;

    Object.entries(latestUsers || {}).forEach(([mobile, entry]) => {
      if (mobile === selfMobile || !entry || !entry.updatedAt) return;
      const age = now - entry.updatedAt;
      if (age < TYPING_TTL_MS) {
        active.push({ mobile, name: entry.name || 'User', role: entry.role || '' });
        soonestExpiry = Math.min(soonestExpiry, TYPING_TTL_MS - age);
      }
    });

    onUpdate(active);
    if (active.length > 0 && Number.isFinite(soonestExpiry)) {
      expiryTimer = setTimeout(emitActive, soonestExpiry + 50);
    }
  };

  const unsub = onSnapshot(
    doc(db, 'typing', typingDocId(chatId)),
    (snap) => {
      latestUsers = snap.exists() ? snap.data()?.users || {} : {};
      emitActive();
    },
    () => {
      onUpdate([]);
    }
  );

  return () => {
    clearTimeout(expiryTimer);
    unsub();
  };
}

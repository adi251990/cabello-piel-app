import { localApiCall } from './localBackend';
import { isFirebaseConfigured } from './firebaseConfig';
import {
  firebaseApiCall,
  subscribeFirebaseChats,
  subscribeFirebaseMessages,
  subscribeFirebaseTyping,
} from './firebaseBackend';
import { getCachedFile, putCachedFile, base64ToBlob } from './fileCacheDb';

export const CLINIC_WEBSITE = 'https://www.drprashantinnarkar.com';
export const CLINIC_WEBSITE_LABEL = 'www.drprashantinnarkar.com';

const API_URL = import.meta.env.VITE_API_URL || '';

let onSessionExpired = null;

export function setSessionExpiredHandler(fn) {
  onSessionExpired = fn;
}

export function isLiveFirestoreEnabled() {
  return isFirebaseConfigured();
}

export function subscribeLiveChats(session, onUpdate) {
  if (!isFirebaseConfigured()) return () => {};
  return subscribeFirebaseChats(session, onUpdate);
}

export function subscribeLiveMessages(chatId, limitCount, onUpdate) {
  if (!isFirebaseConfigured()) return () => {};
  return subscribeFirebaseMessages(chatId, limitCount, onUpdate);
}

export function subscribeLiveTyping(chatId, selfMobile, onUpdate) {
  if (!isFirebaseConfigured()) return () => {};
  return subscribeFirebaseTyping(chatId, selfMobile, onUpdate);
}

function postRaw(url, body) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
    xhr.timeout = 60000;
    xhr.onload = () => resolve(xhr.responseText);
    xhr.onerror = () =>
      reject(new Error('Cannot reach the server. Check your internet connection.'));
    xhr.ontimeout = () => reject(new Error('Server timed out. Please try again.'));
    xhr.send(body);
  });
}

export async function apiCall(payload, session = null) {
  const fullPayload = session
    ? { ...payload, mobile: session.mobile, token: session.token }
    : payload;

  // 1. Free-tier Firebase Firestore (instant live cross-device chat)
  if (isFirebaseConfigured()) {
    try {
      return await firebaseApiCall(fullPayload);
    } catch (err) {
      if (/Session/i.test(err.message) && onSessionExpired) {
        onSessionExpired();
      }
      throw err;
    }
  }

  // 2. Standalone browser storage fallback
  if (!/^https:\/\/script\.google\.com\/.+\/exec/.test(API_URL)) {
    try {
      return await localApiCall(fullPayload);
    } catch (err) {
      if (/Session/i.test(err.message) && onSessionExpired) {
        onSessionExpired();
      }
      throw err;
    }
  }

  // 3. Google Apps Script Web App backend
  const body = JSON.stringify(fullPayload);
  let text;
  try {
    text = await postRaw(API_URL, body);
  } catch {
    await new Promise((r) => setTimeout(r, 800));
    text = await postRaw(API_URL, body);
  }

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Server did not return valid JSON.');
  }

  if (json.error) {
    if (/Session/i.test(json.error) && onSessionExpired) {
      onSessionExpired();
    }
    throw new Error(json.error);
  }

  return json;
}

export async function prepareAttachment(file) {
  if (!file) return null;
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('File too large (maximum 8 MB).');
  }

  if (file.type.startsWith('image/')) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return {
      name: file.name,
      mime: 'image/jpeg',
      b64: dataUrl.split(',')[1],
      previewUrl: dataUrl,
    };
  }

  if (file.type === 'application/pdf') {
    const b64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
    return {
      name: file.name,
      mime: 'application/pdf',
      b64,
      previewUrl: null,
    };
  }

  if (file.type.startsWith('audio/')) {
    const b64 = await blobToBase64(file);
    return {
      name: file.name || `voice-note-${Date.now()}.webm`,
      mime: file.type || 'audio/webm',
      b64,
      previewUrl: URL.createObjectURL(file),
    };
  }

  throw new Error(
    'Only skin/hair photos (images), lab test reports (PDF), and voice notes (audio) can be sent.'
  );
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

const activeObjectUrls = new Map();

export async function fetchDriveFileUrl(fileId, session, directUrl = '') {
  if (directUrl) return directUrl;
  if (activeObjectUrls.has(fileId)) {
    return activeObjectUrls.get(fileId);
  }

  const cached = await getCachedFile(fileId).catch(() => null);
  if (cached?.blob) {
    const url = URL.createObjectURL(cached.blob);
    activeObjectUrls.set(fileId, url);
    return url;
  }

  const res = await apiCall({ a: 'file', id: fileId }, session);
  if (res.url) return res.url;

  const blob = res.blob || base64ToBlob(res.b64, res.mime);
  if (res.b64) {
    putCachedFile(fileId, { b64: res.b64, mime: res.mime, name: res.name || fileId }).catch(
      () => {}
    );
  }
  const blobUrl = URL.createObjectURL(blob);
  activeObjectUrls.set(fileId, blobUrl);
  return blobUrl;
}

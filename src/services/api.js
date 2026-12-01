import { localApiCall } from './localBackend';

export const CLINIC_WEBSITE = 'https://www.drprashantinnarkar.com';
export const CLINIC_WEBSITE_LABEL = 'www.drprashantinnarkar.com';

const API_URL = import.meta.env.VITE_API_URL || '';

let onSessionExpired = null;

export function setSessionExpiredHandler(fn) {
  onSessionExpired = fn;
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

  // Use remote backend when VITE_API_URL is configured; otherwise run standalone web app storage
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

  throw new Error('Only skin/hair photos (images) and lab test reports (PDF) can be sent.');
}

const fileBlobCache = new Map();

export async function fetchDriveFileUrl(fileId, session) {
  if (fileBlobCache.has(fileId)) {
    return fileBlobCache.get(fileId);
  }
  const res = await apiCall({ a: 'file', id: fileId }, session);
  const bin = atob(res.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: res.mime }));
  fileBlobCache.set(fileId, blobUrl);
  return blobUrl;
}

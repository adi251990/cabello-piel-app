import { beforeEach, describe, it, expect, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => ({
  doc: vi.fn(),
  getFirebaseDb: vi.fn(),
  onSnapshot: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const firestore = await importOriginal();
  return {
    ...firestore,
    doc: firebaseMocks.doc,
    onSnapshot: firebaseMocks.onSnapshot,
  };
});

vi.mock('../services/firebaseConfig', async (importOriginal) => {
  const config = await importOriginal();
  return { ...config, getFirebaseDb: firebaseMocks.getFirebaseDb };
});

import { isFirebaseConfigured } from '../services/firebaseConfig';
import { splitBase64Chunks, subscribeFirebaseTyping } from '../services/firebaseBackend';

describe('Firebase Free-Tier Live Chat Helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebaseMocks.getFirebaseDb.mockReturnValue({});
    firebaseMocks.doc.mockReturnValue({});
    firebaseMocks.onSnapshot.mockReturnValue(vi.fn());
  });

  it('returns false when Firebase env vars are not set (falls back to local mode)', () => {
    expect(isFirebaseConfigured()).toBe(false);
  });

  it('splits large base64 attachments into < 1 MiB Firestore-safe chunks', () => {
    const sample = 'A'.repeat(1500000); // ~1.5 MB base64 string
    const chunks = splitBase64Chunks(sample, 650000);
    expect(chunks.length).toBe(3);
    expect(chunks[0].length).toBe(650000);
    expect(chunks[1].length).toBe(650000);
    expect(chunks[2].length).toBe(200000);
    expect(chunks.join('')).toBe(sample);
  });

  it('subscribes to the selected chat typing document', () => {
    const unsubscribe = subscribeFirebaseTyping(
      '9876543210|doctor',
      '9999999999',
      vi.fn()
    );

    expect(firebaseMocks.doc).toHaveBeenCalledWith({}, 'typing', '9876543210__doctor');
    expect(firebaseMocks.onSnapshot).toHaveBeenCalled();
    unsubscribe();
  });
});

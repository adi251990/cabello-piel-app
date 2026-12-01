import { describe, it, expect } from 'vitest';
import { isFirebaseConfigured } from '../services/firebaseConfig';
import { splitBase64Chunks } from '../services/firebaseBackend';

describe('Firebase Free-Tier Live Chat Helpers', () => {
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
});

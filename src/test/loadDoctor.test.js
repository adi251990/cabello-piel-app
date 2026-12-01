import { describe, it, expect, beforeEach } from 'vitest';
import { localApiCall } from '../services/localBackend';

describe('High-Volume Load Test for Doctor View', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('handles 50 patients and 2,500+ messages with fast Doctor list, pagination, unread tracking, and export', async () => {
    const doc = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const staffMobile = '8888888888';
    const pharmMobile = '7777777777';

    // Seed 50 patients and 2,500 messages (500 on one heavy thread + 2,000 across others)
    const db = JSON.parse(localStorage.getItem('cpchat_local_db_v1'));
    const baseTime = Date.now() - 2600 * 1000;
    const heavyPatient = '9000000000';

    for (let p = 0; p < 50; p++) {
      const m = String(9000000000 + p);
      db.users[m] = {
        mobile: m,
        pin: '1234',
        name: `Patient ${p + 1}`,
        role: 'patient',
        registered: true,
      };
    }

    let msgIdx = 0;
    for (let i = 0; i < 500; i++) {
      db.messages.push({
        chat: `${heavyPatient}|doctor`,
        from: i % 2 === 0 ? heavyPatient : doc.mobile,
        name: i % 2 === 0 ? 'Patient 1' : doc.name,
        role: i % 2 === 0 ? 'patient' : 'doctor',
        text: `Follow-up message #${i + 1}`,
        fileId: '',
        fileName: '',
        mime: '',
        time: new Date(baseTime + msgIdx++ * 1000).toISOString(),
      });
    }

    for (let p = 1; p < 50; p++) {
      const m = String(9000000000 + p);
      for (let k = 0; k < 41; k++) {
        const channel = k % 3 === 0 ? 'doctor' : k % 3 === 1 ? `staff:${staffMobile}` : `pharmacy:${pharmMobile}`;
        db.messages.push({
          chat: `${m}|${channel}`,
          from: m,
          name: `Patient ${p + 1}`,
          role: 'patient',
          text: `Load msg ${k}`,
          fileId: '',
          fileName: '',
          mime: '',
          time: new Date(baseTime + msgIdx++ * 1000).toISOString(),
        });
      }
    }

    localStorage.setItem('cpchat_local_db_v1', JSON.stringify(db));
    expect(db.messages.length).toBe(2509);

    // 1. Measure Doctor list across 150+ chats and 2,509 messages
    const tListStart = performance.now();
    const docList = await localApiCall({ a: 'list', mobile: doc.mobile });
    const tListMs = performance.now() - tListStart;

    expect(docList.chats.length).toBeGreaterThanOrEqual(153);
    expect(tListMs).toBeLessThan(500);

    const heavyChat = docList.chats.find((c) => c.chat === `${heavyPatient}|doctor`);
    expect(heavyChat.unreadCount).toBe(250); // 250 messages from patient

    // 2. Measure Doctor paginated fetch (30 latest + cursor load older) on 500-msg thread
    const tFetchStart = performance.now();
    const page1 = await localApiCall({
      a: 'fetch',
      mobile: doc.mobile,
      chat: `${heavyPatient}|doctor`,
      limit: 30,
    });
    const tFetchMs = performance.now() - tFetchStart;

    expect(page1.msgs.length).toBe(30);
    expect(page1.hasMore).toBe(true);
    expect(page1.totalCount).toBe(500);
    expect(tFetchMs).toBeLessThan(250);

    const page2 = await localApiCall({
      a: 'fetch',
      mobile: doc.mobile,
      chat: `${heavyPatient}|doctor`,
      limit: 30,
      before: page1.msgs[0].time,
    });
    expect(page2.msgs.length).toBe(30);
    expect(page2.hasMore).toBe(true);

    // 3. Verify markRead clears heavy thread unreadCount
    await localApiCall({ a: 'markRead', mobile: doc.mobile, chat: `${heavyPatient}|doctor` });
    const updatedList = await localApiCall({ a: 'list', mobile: doc.mobile });
    expect(updatedList.chats.find((c) => c.chat === `${heavyPatient}|doctor`).unreadCount).toBe(0);

    // 4. Measure CSV export across all 2,509 messages
    const tExpStart = performance.now();
    const exported = await localApiCall({ a: 'export', mobile: doc.mobile });
    const tExpMs = performance.now() - tExpStart;
    expect(exported.messages.length).toBe(2509);
    expect(tExpMs).toBeLessThan(500);
  });
});

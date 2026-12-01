import { beforeEach, describe, expect, it } from 'vitest';
import { localApiCall } from '../services/localBackend';

describe('Local chat message actions', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores replies and toggles reactions for a conversation message', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;

    await localApiCall({
      a: 'send',
      ...patient,
      chat,
      text: 'My scalp is itchy.',
    });
    const [original] = (await localApiCall({ a: 'fetch', ...doctor, chat })).msgs;

    await localApiCall({
      a: 'reactMessage',
      ...doctor,
      chat,
      messageId: original.id,
      emoji: '👍',
    });
    await localApiCall({
      a: 'send',
      ...doctor,
      chat,
      text: 'Thanks for letting me know.',
      replyTo: { id: original.id },
    });

    let messages = (await localApiCall({ a: 'fetch', ...patient, chat })).msgs;
    expect(messages[0].reactions).toEqual([{ emoji: '👍', users: [doctor.mobile] }]);
    expect(messages[1].replyTo).toMatchObject({
      id: original.id,
      name: 'Aarav Sharma',
      text: 'My scalp is itchy.',
    });

    await localApiCall({
      a: 'reactMessage',
      ...doctor,
      chat,
      messageId: original.id,
      emoji: '👍',
    });
    messages = (await localApiCall({ a: 'fetch', ...patient, chat })).msgs;
    expect(messages[0].reactions).toEqual([]);
  });

  it('allows own-message and Doctor soft-deletes, but denies deleting another user message', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;

    await localApiCall({ a: 'send', ...patient, chat, text: 'Patient message' });
    await localApiCall({ a: 'send', ...doctor, chat, text: 'Doctor message' });
    await localApiCall({ a: 'send', ...patient, chat, text: 'My second message' });
    const messages = (await localApiCall({ a: 'fetch', ...patient, chat })).msgs;

    await expect(
      localApiCall({
        a: 'deleteMessage',
        ...patient,
        chat,
        messageId: messages[1].id,
      })
    ).rejects.toThrow('You can delete only your own messages.');

    await localApiCall({
      a: 'deleteMessage',
      ...patient,
      chat,
      messageId: messages[2].id,
    });
    await localApiCall({
      a: 'deleteMessage',
      ...doctor,
      chat,
      messageId: messages[0].id,
    });
    const updated = (await localApiCall({ a: 'fetch', ...patient, chat })).msgs;
    expect(updated[0].deletedAt).toBeTruthy();
    expect(updated[0].text).toBe('Patient message');
    expect(updated[2].deletedAt).toBeTruthy();
  });

  it('lets only the Doctor archive a patient thread without deleting its messages', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;
    await localApiCall({ a: 'send', ...patient, chat, text: 'Keep this conversation.' });

    await localApiCall({ a: 'archiveChat', ...doctor, chat, archived: true });
    let doctorList = await localApiCall({ a: 'list', ...doctor });
    expect(doctorList.chats.find((item) => item.chat === chat).archived).toBe(true);

    const patientList = await localApiCall({ a: 'list', ...patient });
    expect(patientList.chats.find((item) => item.chat === chat).archived).toBe(false);
    expect((await localApiCall({ a: 'fetch', ...doctor, chat })).msgs).toHaveLength(1);

    await expect(
      localApiCall({ a: 'archiveChat', ...patient, chat, archived: true })
    ).rejects.toThrow('Doctor access only.');

    await localApiCall({ a: 'archiveChat', ...doctor, chat, archived: false });
    doctorList = await localApiCall({ a: 'list', ...doctor });
    expect(doctorList.chats.find((item) => item.chat === chat).archived).toBe(false);
  });

  it('restores an archived Doctor thread when the patient sends a new message', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;
    const db = JSON.parse(localStorage.getItem('cpchat_local_db_v1'));
    db.users['9999999998'] = {
      mobile: '9999999998',
      pin: '1234',
      name: 'Dr. Other',
      role: 'doctor',
      registered: true,
    };
    localStorage.setItem('cpchat_local_db_v1', JSON.stringify(db));
    const secondDoctor = await localApiCall({
      a: 'login',
      mobile: '9999999998',
      pin: '1234',
    });

    await localApiCall({ a: 'archiveChat', ...doctor, chat, archived: true });
    await localApiCall({ a: 'archiveChat', ...secondDoctor, chat, archived: true });
    await localApiCall({ a: 'send', ...patient, chat, text: 'I have an update.' });

    const doctorList = await localApiCall({ a: 'list', ...doctor });
    const secondDoctorList = await localApiCall({ a: 'list', ...secondDoctor });
    expect(doctorList.chats.find((item) => item.chat === chat).archived).toBe(false);
    expect(secondDoctorList.chats.find((item) => item.chat === chat).archived).toBe(false);
  });

  it('tracks typing status per chat and clears it when the sender sends a message', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;

    await localApiCall({ a: 'typing', ...patient, chat, isTyping: true });
    const doctorView = await localApiCall({ a: 'getTyping', ...doctor, chat });
    expect(doctorView.typingUsers).toEqual([
      { mobile: patient.mobile, name: 'Aarav Sharma', role: 'patient' },
    ]);

    const patientSelfView = await localApiCall({ a: 'getTyping', ...patient, chat });
    expect(patientSelfView.typingUsers).toEqual([]);

    await localApiCall({ a: 'send', ...patient, chat, text: 'Done typing' });
    const afterSend = await localApiCall({ a: 'getTyping', ...doctor, chat });
    expect(afterSend.typingUsers).toEqual([]);
  });

  it('tracks delivered vs read receipts separately per chat', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;

    await localApiCall({ a: 'send', ...patient, chat, text: 'Hello Doctor' });
    let patientList = await localApiCall({ a: 'list', ...patient });
    let thread = patientList.chats.find((c) => c.chat === chat);
    expect(thread.peerDeliveredAt).toBe('');
    expect(thread.peerReadAt).toBe('');

    const doctorList = await localApiCall({ a: 'list', ...doctor });
    const doctorThread = doctorList.chats.find((c) => c.chat === chat);
    await localApiCall({
      a: 'markDelivered',
      ...doctor,
      deliveredMap: { [chat]: doctorThread.time },
    });

    patientList = await localApiCall({ a: 'list', ...patient });
    thread = patientList.chats.find((c) => c.chat === chat);
    expect(thread.peerDeliveredAt).toBe(doctorThread.time);
    expect(thread.peerReadAt).toBe('');

    await localApiCall({ a: 'markRead', ...doctor, chat });
    patientList = await localApiCall({ a: 'list', ...patient });
    thread = patientList.chats.find((c) => c.chat === chat);
    expect(thread.peerReadAt >= doctorThread.time).toBe(true);
    expect(thread.peerDeliveredAt >= doctorThread.time).toBe(true);
  });

  it('lets Doctor permanently delete any chat and its messages', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    const patient = await localApiCall({
      a: 'login',
      mobile: '9876543210',
      pin: '4321',
      name: 'Aarav Sharma',
    });
    const chat = `${patient.mobile}|doctor`;
    const staffChat = 'doctor|staff:8888888888';
    await localApiCall({ a: 'send', ...patient, chat, text: 'First message' });
    await localApiCall({ a: 'send', ...doctor, chat, text: 'Reply message' });
    await localApiCall({ a: 'send', ...doctor, chat: staffChat, text: 'Staff note' });

    await expect(
      localApiCall({ a: 'deleteChat', ...patient, chat })
    ).rejects.toThrow('Doctor access only.');

    const res = await localApiCall({ a: 'deleteChat', ...doctor, chat });
    expect(res.ok).toBe(true);
    expect(res.deletedMessages).toBe(2);

    const staffRes = await localApiCall({ a: 'deleteChat', ...doctor, chat: staffChat });
    expect(staffRes.ok).toBe(true);
    expect(staffRes.deletedMessages).toBe(1);

    expect((await localApiCall({ a: 'fetch', ...doctor, chat })).msgs).toEqual([]);
    expect((await localApiCall({ a: 'fetch', ...doctor, chat: staffChat })).msgs).toEqual([]);
    const doctorList = await localApiCall({ a: 'list', ...doctor });
    expect(doctorList.chats.find((c) => c.chat === chat)).toBeUndefined();
    expect(doctorList.chats.find((c) => c.chat === staffChat)).toBeUndefined();

    await new Promise((r) => setTimeout(r, 5));
    await localApiCall({ a: 'send', ...patient, chat, text: 'New message after delete' });
    const listAfterNewMsg = await localApiCall({ a: 'list', ...doctor });
    expect(listAfterNewMsg.chats.find((c) => c.chat === chat)?.text).toBe('New message after delete');
  });
});

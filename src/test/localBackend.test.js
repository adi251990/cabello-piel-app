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
});

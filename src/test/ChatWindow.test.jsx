import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../context/AuthContext';
import ChatWindow from '../components/ChatWindow';

function renderChatWindow({ role = 'doctor', canPost = true, messages = [], hasMore = false, extraProps = {} } = {}) {
  sessionStorage.setItem(
    'cpchat',
    JSON.stringify({
      mobile: role === 'doctor' ? '9999999999' : '9876543210',
      name: role === 'doctor' ? 'Dr. Prashant Innarkar' : 'Aarav Sharma',
      role,
      token: 't',
    })
  );

  const chat = {
    chat: '9876543210|doctor',
    name: 'Aarav Sharma',
    canPost,
  };

  return render(
    <AuthProvider>
      <ChatWindow
        chat={chat}
        team={{}}
        messages={messages}
        hasMore={hasMore}
        loadingMsgs={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
        onBack={vi.fn()}
        onSendMessage={vi.fn().mockResolvedValue(undefined)}
        onRefreshMsgs={vi.fn()}
        {...extraProps}
      />
    </AuthProvider>
  );
}

describe('ChatWindow', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows view-only banner for Doctor supervisory threads', () => {
    renderChatWindow({ role: 'doctor', canPost: false, messages: [] });
    expect(screen.getByText(/View only — Doctor supervisory mode/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Type a message/i)).not.toBeInTheDocument();
  });

  it('renders Load older messages button and calls onLoadOlder', async () => {
    const user = userEvent.setup();
    const onLoadOlder = vi.fn();
    renderChatWindow({ hasMore: true, extraProps: { onLoadOlder } });

    const btn = screen.getByRole('button', { name: /Load older messages/i });
    await user.click(btn);
    expect(onLoadOlder).toHaveBeenCalledTimes(1);
  });

  it('inserts emoji into the composer and sends a quoted reply', async () => {
    const user = userEvent.setup();
    const onSendMessage = vi.fn().mockResolvedValue(undefined);
    renderChatWindow({
      messages: [
        {
          id: 'message-1',
          from: '9876543210',
          name: 'Aarav Sharma',
          role: 'patient',
          text: 'I have a question.',
          time: new Date().toISOString(),
        },
      ],
      extraProps: { onSendMessage },
    });

    await user.click(screen.getByRole('button', { name: 'Add emoji' }));
    await user.click(screen.getByRole('button', { name: 'Insert ❤️' }));
    expect(screen.getByPlaceholderText(/Type a message/i)).toHaveValue('❤️');

    await user.click(screen.getByRole('button', { name: 'Reply to message' }));
    expect(screen.getByText('Replying to Aarav Sharma')).toBeInTheDocument();
    const composer = screen.getByPlaceholderText(/Type a message/i);
    await user.clear(composer);
    await user.type(composer, 'I can help.');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => {
      expect(onSendMessage).toHaveBeenCalledWith(
        '9876543210|doctor',
        'I can help.',
        undefined,
        expect.objectContaining({
          id: 'message-1',
          name: 'Aarav Sharma',
          text: 'I have a question.',
        })
      );
    });
  });

  it('adds message reactions and lets a Doctor soft-delete a message', async () => {
    const user = userEvent.setup();
    const onReactMessage = vi.fn().mockResolvedValue(undefined);
    const onDeleteMessage = vi.fn().mockResolvedValue(undefined);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderChatWindow({
      messages: [
        {
          id: 'message-2',
          from: '9876543210',
          name: 'Aarav Sharma',
          role: 'patient',
          text: 'Please review this.',
          time: new Date().toISOString(),
        },
      ],
      extraProps: { onReactMessage, onDeleteMessage },
    });

    await user.click(screen.getByRole('button', { name: 'React to message' }));
    await user.click(screen.getByRole('button', { name: 'React 👍' }));
    expect(onReactMessage).toHaveBeenCalledWith('9876543210|doctor', 'message-2', '👍');

    await user.click(screen.getByRole('button', { name: 'Delete message' }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(onDeleteMessage).toHaveBeenCalledWith('9876543210|doctor', 'message-2');
    confirmSpy.mockRestore();
  });

  it('renders PDF attachment with a working Download button', async () => {
    const user = userEvent.setup();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderChatWindow({
      messages: [
        {
          from: '9876543210',
          name: 'Aarav Sharma',
          role: 'patient',
          text: 'Blood report',
          fileId: 'pdf_1',
          fileUrl: 'blob:mock-pdf',
          fileName: 'cbc_report.pdf',
          mime: 'application/pdf',
          time: new Date().toISOString(),
        },
      ],
    });

    expect(screen.getByText('cbc_report.pdf')).toBeInTheDocument();
    const dlBtn = screen.getByRole('button', { name: /Download/i });
    await user.click(dlBtn);

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalled();
    });
    clickSpy.mockRestore();
  });

  it('renders voice note audio player and microphone button in writable chats', () => {
    renderChatWindow({
      role: 'patient',
      canPost: true,
      messages: [
        {
          from: '9999999999',
          name: 'Dr. Prashant Innarkar',
          role: 'doctor',
          text: 'Please follow this routine',
          fileId: 'aud_1',
          fileUrl: 'blob:mock-audio',
          fileName: 'doctor-note.webm',
          mime: 'audio/webm',
          time: new Date().toISOString(),
        },
      ],
    });

    expect(screen.getByLabelText('doctor-note.webm')).toBeInTheDocument();
    expect(screen.getByTitle(/Record voice note/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Schedule Appointment/i })).toBeInTheDocument();
  });

  it('records and stages a voice note when MediaRecorder is available', async () => {
    const user = userEvent.setup();
    const stopTrack = vi.fn();
    const mockStream = { getTracks: () => [{ stop: stopTrack }] };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(mockStream) },
    });

    class MockMediaRecorder {
      static isTypeSupported() {
        return true;
      }
      constructor() {
        this.state = 'inactive';
        this.mimeType = 'audio/webm';
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    }
    globalThis.MediaRecorder = MockMediaRecorder;

    renderChatWindow({ role: 'doctor', canPost: true });
    await user.click(screen.getByTitle(/Record voice note/i));

    expect(await screen.findByText(/Recording voice note/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Stop & Attach/i }));

    await waitFor(() => {
      expect(screen.getByText(/Voice Note/i)).toBeInTheDocument();
    });
  });

  it('shows typing indicator when typingUsers is non-empty and emits onTyping on input/send', async () => {
    const user = userEvent.setup();
    const onTyping = vi.fn();
    let resolveSend;
    const onSendMessage = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSend = resolve;
        })
    );

    renderChatWindow({
      role: 'patient',
      canPost: true,
      messages: [
        {
          id: 'm1',
          from: '9876543210',
          name: 'Aarav Sharma',
          role: 'patient',
          text: 'Sending now',
          time: new Date().toISOString(),
          pending: true,
        },
      ],
      extraProps: {
        typingUsers: [{ mobile: '9999999999', name: 'Dr. Prashant Innarkar', role: 'doctor' }],
        onTyping,
        onSendMessage,
      },
    });

    expect(screen.getByText('Dr. Prashant Innarkar is typing…')).toBeInTheDocument();
    expect(screen.getByText('typing…')).toBeInTheDocument();
    expect(screen.getByText(/· Sending…/)).toBeInTheDocument();

    const composer = screen.getByPlaceholderText(/Type a message/i);
    await user.type(composer, 'Hello');
    expect(onTyping).toHaveBeenCalledWith('9876543210|doctor', true);

    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(composer).toHaveValue('');
    expect(onTyping).toHaveBeenCalledWith('9876543210|doctor', false);
    resolveSend();
  });

  it('sends message on Enter key press even on narrow/mobile viewports', async () => {
    const user = userEvent.setup();
    const onSendMessage = vi.fn().mockResolvedValue(undefined);
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 375,
    });

    try {
      renderChatWindow({
        role: 'patient',
        canPost: true,
        extraProps: { onSendMessage },
      });

      const composer = screen.getByPlaceholderText(/Type a message/i);
      await user.type(composer, 'Hello via Enter{Enter}');

      await waitFor(() => {
        expect(onSendMessage).toHaveBeenCalledWith(
          '9876543210|doctor',
          'Hello via Enter',
          undefined,
          null
        );
      });
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalWidth,
      });
    }
  });

  it('renders single grey tick for sent, double grey ticks for delivered, and double blue ticks for read', () => {
    sessionStorage.setItem(
      'cpchat',
      JSON.stringify({
        mobile: '9876543210',
        name: 'Aarav Sharma',
        role: 'patient',
        token: 't',
      })
    );

    const t1 = '2026-12-01T10:00:00.000Z';
    const t2 = '2026-12-01T10:05:00.000Z';
    const t3 = '2026-12-01T10:10:00.000Z';

    render(
      <AuthProvider>
        <ChatWindow
          chat={{
            chat: '9876543210|doctor',
            name: 'Aarav Sharma',
            canPost: true,
            peerReadAt: t1,
            peerDeliveredAt: t2,
          }}
          team={{}}
          messages={[
            { id: 'm1', from: '9876543210', name: 'Aarav Sharma', role: 'patient', text: 'Read msg', time: t1 },
            { id: 'm2', from: '9876543210', name: 'Aarav Sharma', role: 'patient', text: 'Delivered msg', time: t2 },
            { id: 'm3', from: '9876543210', name: 'Aarav Sharma', role: 'patient', text: 'Sent msg', time: t3 },
          ]}
          hasMore={false}
          loadingMsgs={false}
          loadingOlder={false}
          onLoadOlder={vi.fn()}
          onBack={vi.fn()}
          onSendMessage={vi.fn().mockResolvedValue(undefined)}
          onRefreshMsgs={vi.fn()}
        />
      </AuthProvider>
    );

    expect(screen.getByLabelText('Read')).toHaveClass('tick-read');
    expect(screen.getByLabelText('Delivered')).toHaveClass('tick-delivered');
    expect(screen.getByLabelText('Sent')).toHaveClass('tick-sent');
  });
});

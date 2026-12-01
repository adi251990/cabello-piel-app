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
});

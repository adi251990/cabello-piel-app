import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../context/AuthContext';
import { SettingsProvider } from '../context/SettingsContext';
import Sidebar from '../components/Sidebar';

function renderSidebar(props = {}) {
  localStorage.setItem(
    'cpchat_local_db_v1',
    JSON.stringify({
      users: {
        '9999999999': {
          mobile: '9999999999',
          pin: '1234',
          name: 'Dr. Prashant Innarkar',
          role: 'doctor',
          registered: true,
          available: true,
        },
      },
      messages: [],
      readReceipts: {},
      settings: { g: '#0e6232', p: '#6b214f', status: '', statusTo: 'all', info: '' },
    })
  );
  sessionStorage.setItem(
    'cpchat',
    JSON.stringify({
      mobile: '9999999999',
      name: 'Dr. Prashant Innarkar',
      role: 'doctor',
      available: true,
      token: 'local-9999999999',
    })
  );

  const chats = [
    {
      chat: '9876543210|doctor',
      name: 'Aarav Sharma',
      canPost: true,
      text: 'Scalp photo attached',
      time: new Date().toISOString(),
      unreadCount: 3,
      peerAvailable: true,
    },
    {
      chat: 'doctor|staff:8888888888',
      canPost: true,
      text: 'Schedule updated',
      time: new Date().toISOString(),
      unreadCount: 0,
      peerAvailable: false,
    },
  ];

  const team = {
    '8888888888': { mobile: '8888888888', name: 'Clinic Reception', role: 'staff' },
  };

  return render(
    <AuthProvider>
      <SettingsProvider>
        <Sidebar
          chats={chats}
          team={team}
          activeChatId={null}
          onSelectChat={vi.fn()}
          onOpenAdmin={vi.fn()}
          soundEnabled={true}
          onToggleSound={vi.fn()}
          {...props}
        />
      </SettingsProvider>
    </AuthProvider>
  );
}

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders Doctor role, unread badges, and filters chats by search', async () => {
    const user = userEvent.setup();
    renderSidebar();

    expect(screen.getByText(/Dr\. Prashant Innarkar/)).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    expect(screen.getByText(/Clinic Reception/)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Search chats/i), 'Aarav');
    expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    expect(screen.queryByText(/Clinic Reception/)).not.toBeInTheDocument();
  });

  it('triggers sound toggle and admin modal callbacks', async () => {
    const user = userEvent.setup();
    const onToggleSound = vi.fn();
    const onOpenAdmin = vi.fn();
    renderSidebar({ onToggleSound, onOpenAdmin });

    await user.click(screen.getByTitle(/Mute notifications/i));
    expect(onToggleSound).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTitle(/Admin panel/i));
    expect(onOpenAdmin).toHaveBeenCalledTimes(1);
  });

  it('renders green and red availability dots for entities and toggles self availability', async () => {
    const user = userEvent.setup();
    const onToggleAvailability = vi.fn();
    renderSidebar({ onToggleAvailability });

    expect(screen.getAllByTitle('Available').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByTitle('Unavailable').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /Available/i }));
    expect(onToggleAvailability).toHaveBeenCalledTimes(1);
  });

  it('archives and restores patient chats from the Doctor sidebar and hides all threads of archived patients', async () => {
    const user = userEvent.setup();
    const onArchiveChat = vi.fn();
    renderSidebar({
      onArchiveChat,
      chats: [
        {
          chat: '9876543210|doctor',
          name: 'Aarav Sharma',
          canPost: true,
          text: 'Recent patient chat',
          time: new Date().toISOString(),
          unreadCount: 0,
          peerAvailable: true,
          archived: false,
        },
        {
          chat: '9123456789|doctor',
          name: 'Meera Shah',
          canPost: true,
          text: 'Archived patient chat',
          time: new Date().toISOString(),
          unreadCount: 0,
          peerAvailable: true,
          archived: true,
        },
        {
          chat: '9123456789|staff:8888888888',
          name: 'Meera Shah',
          canPost: false,
          text: 'Reception note',
          time: new Date().toISOString(),
          unreadCount: 0,
          peerAvailable: true,
          archived: false,
        },
      ],
    });

    expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    expect(screen.queryByText(/Meera Shah/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Patients' }));
    expect(screen.queryByText(/Meera Shah/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All Chats' }));
    await user.click(screen.getByRole('button', { name: /Archive chat for Aarav Sharma/i }));
    expect(onArchiveChat).toHaveBeenCalledWith('9876543210|doctor', true);

    await user.click(screen.getByRole('button', { name: 'Archived' }));
    expect(screen.getAllByText(/Meera Shah/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Aarav Sharma/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Restore chat for Meera Shah/i }));
    expect(onArchiveChat).toHaveBeenCalledWith('9123456789|doctor', false);
  });

  it('calls onDeleteChat when Doctor clicks permanent delete on any active or archived chat', async () => {
    const user = userEvent.setup();
    const onArchiveChat = vi.fn();
    const onDeleteChat = vi.fn();
    renderSidebar({
      onArchiveChat,
      onDeleteChat,
      chats: [
        {
          chat: 'doctor|staff:8888888888',
          canPost: true,
          text: 'Schedule updated',
          time: new Date().toISOString(),
          unreadCount: 0,
          peerAvailable: true,
          archived: false,
        },
        {
          chat: '9123456789|doctor',
          name: 'Meera Shah',
          canPost: true,
          text: 'Archived patient chat',
          time: new Date().toISOString(),
          unreadCount: 0,
          peerAvailable: true,
          archived: true,
        },
      ],
    });

    await user.click(
      screen.getByRole('button', { name: /Delete chat permanently for Doctor ↔ Staff: Clinic Reception/i })
    );
    expect(onDeleteChat).toHaveBeenCalledWith(
      'doctor|staff:8888888888',
      'Doctor ↔ Staff: Clinic Reception'
    );

    await user.click(screen.getByRole('button', { name: 'Archived' }));
    await user.click(
      screen.getByRole('button', { name: /Delete chat permanently for Meera Shah/i })
    );
    expect(onDeleteChat).toHaveBeenCalledWith(
      '9123456789|doctor',
      'Meera Shah (9123456789) ↔ Doctor'
    );
  });
});

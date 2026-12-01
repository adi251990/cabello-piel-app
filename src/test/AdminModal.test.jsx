import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../context/AuthContext';
import { SettingsProvider } from '../context/SettingsContext';
import AdminModal from '../components/AdminModal';

function renderAdmin(role = 'doctor') {
  sessionStorage.setItem(
    'cpchat',
    JSON.stringify({
      mobile: role === 'doctor' ? '9999999999' : '9876543210',
      name: role === 'doctor' ? 'Dr. Prashant Innarkar' : 'Aarav Sharma',
      role,
      token: 't',
    })
  );

  return render(
    <AuthProvider>
      <SettingsProvider>
        <AdminModal onClose={vi.fn()} />
      </SettingsProvider>
    </AuthProvider>
  );
}

describe('AdminModal', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows all 7 admin tabs for Doctor and only Account tab for Patient', () => {
    const { unmount } = renderAdmin('doctor');
    ['Share', 'Status', 'Info', 'Theme', 'Team', 'Backup', 'Account'].forEach((t) => {
      expect(screen.getByRole('button', { name: t })).toBeInTheDocument();
    });
    unmount();

    renderAdmin('patient');
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument();
  });

  it('allows Doctor to post a status banner and add a staff member', async () => {
    const user = userEvent.setup();
    renderAdmin('doctor');

    await user.click(screen.getByRole('button', { name: 'Status' }));
    await user.type(screen.getByPlaceholderText(/Clinic closed/i), 'Open Sunday 10 AM');
    await user.click(screen.getByRole('button', { name: /Post status/i }));

    await waitFor(() => {
      expect(screen.getByText(/Status posted/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Team' }));
    await user.type(screen.getByPlaceholderText(/Mobile number \(10 digits\)/i), '9123456789');
    await user.type(screen.getByPlaceholderText(/Name \(shown to patients\)/i), 'Nurse Anita');
    await user.click(screen.getByRole('button', { name: /Add \/ update/i }));

    await waitFor(() => {
      expect(screen.getByText('Nurse Anita')).toBeInTheDocument();
    });
  });
});

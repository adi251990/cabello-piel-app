import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { localApiCall } from '../services/localBackend';

describe('App Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('allows Doctor login, selecting a patient chat, and sending a message', async () => {
    const user = userEvent.setup();
    // Seed one patient first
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
          },
          '8888888888': {
            mobile: '8888888888',
            pin: '1234',
            name: 'Clinic Reception',
            role: 'staff',
            registered: true,
          },
          '7777777777': {
            mobile: '7777777777',
            pin: '1234',
            name: 'Clinic Pharmacy',
            role: 'pharmacy',
            registered: true,
          },
          '9876543210': {
            mobile: '9876543210',
            pin: '1234',
            name: 'Kavya Nair',
            role: 'patient',
            registered: true,
          },
        },
        messages: [],
        readReceipts: {},
        settings: { g: '#0e6232', p: '#6b214f', status: '', statusTo: 'all', info: '' },
      })
    );

    render(<App />);

    await user.type(screen.getByPlaceholderText(/10-digit mobile number/i), '9999999999');
    await user.type(screen.getByPlaceholderText(/PIN/i), '1234');
    await user.click(screen.getByRole('button', { name: /Log in/i }));

    await waitFor(() => {
      expect(screen.getByText(/Kavya Nair \(9876543210\) ↔ Doctor/)).toBeInTheDocument();
    });

    const sidebarResizer = screen.getByRole('separator', { name: /Resize chat sidebar/i });
    const initialSidebarWidth = Number(sidebarResizer.getAttribute('aria-valuenow'));
    fireEvent.keyDown(sidebarResizer, { key: 'ArrowRight' });
    expect(Number(sidebarResizer.getAttribute('aria-valuenow'))).toBeGreaterThan(
      initialSidebarWidth
    );

    await user.click(screen.getByText(/Kavya Nair \(9876543210\) ↔ Doctor/));

    const box = await screen.findByPlaceholderText(/Type a message or record a voice note/i);
    await user.type(box, 'Hello Kavya, please share your scalp photo.');
    await user.click(screen.getByTitle(/Send message/i));

    await waitFor(() => {
      expect(
        screen.getAllByText('Hello Kavya, please share your scalp photo.').length
      ).toBeGreaterThanOrEqual(2);
    });

    // Re-clicking the same active chat tile must keep messages visible
    await user.click(screen.getAllByText(/Kavya Nair \(9876543210\) ↔ Doctor/)[0]);
    expect(screen.queryByText(/No messages yet/i)).not.toBeInTheDocument();
    expect(
      screen.getAllByText('Hello Kavya, please share your scalp photo.').length
    ).toBeGreaterThanOrEqual(2);
  });

  it('refreshes the Doctor patient list after a cross-tab database update', async () => {
    const doctor = await localApiCall({ a: 'login', mobile: '9999999999', pin: '1234' });
    sessionStorage.setItem('cpchat', JSON.stringify(doctor));
    render(<App />);

    const patient = await localApiCall({
      a: 'login',
      mobile: '9123456789',
      pin: '4321',
      name: 'New Patient',
    });
    await localApiCall({
      a: 'send',
      ...patient,
      chat: `${patient.mobile}|doctor`,
      text: 'Hello, Doctor.',
    });
    window.dispatchEvent(new StorageEvent('storage', { key: 'cpchat_local_db_v1' }));

    await waitFor(() => {
      expect(screen.getByText(/New Patient \(9123456789\) ↔ Doctor/)).toBeInTheDocument();
    });
  });
});

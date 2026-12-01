import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../context/AuthContext';
import LoginScreen from '../components/LoginScreen';

describe('LoginScreen', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders clinic branding, logo, and website link', () => {
    render(
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>
    );

    expect(screen.getByText(/Cabello-Piel Hair, Skin & Laser Clinic/i)).toBeInTheDocument();
    expect(screen.getByAltText(/Dr\. Prashant Innarkar/i)).toHaveAttribute('src', './clinic-logo.jpg');
    expect(screen.getByRole('link', { name: /www\.drprashantinnarkar\.com/i })).toHaveAttribute(
      'href',
      'https://www.drprashantinnarkar.com'
    );
  });

  it('validates 10-digit mobile number and 4-6 digit PIN', async () => {
    const user = userEvent.setup();
    render(
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>
    );

    await user.type(screen.getByPlaceholderText(/10-digit mobile number/i), '12345');
    await user.type(screen.getByPlaceholderText(/PIN/i), '1234');
    await user.click(screen.getByRole('button', { name: /Log in/i }));

    expect(screen.getByText(/valid 10-digit mobile number/i)).toBeInTheDocument();
  });

  it('prompts for full name on first-time patient login and registers', async () => {
    const user = userEvent.setup();
    render(
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>
    );

    await user.type(screen.getByPlaceholderText(/10-digit mobile number/i), '9876543210');
    await user.type(screen.getByPlaceholderText(/PIN/i), '4321');
    await user.click(screen.getByRole('button', { name: /Log in/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Your full name/i)).toBeInTheDocument();
    });

    await user.type(screen.getByPlaceholderText(/Your full name/i), 'Meera Joshi');
    await user.click(screen.getByRole('button', { name: /Register & Log in/i }));

    await waitFor(() => {
      const saved = JSON.parse(sessionStorage.getItem('cpchat'));
      expect(saved.name).toBe('Meera Joshi');
      expect(saved.role).toBe('patient');
    });
  });
});

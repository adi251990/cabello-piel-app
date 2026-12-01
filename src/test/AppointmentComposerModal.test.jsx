import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AppointmentComposerModal from '../components/AppointmentComposerModal';

describe('AppointmentComposerModal', () => {
  it('submits a structured appointment request message', async () => {
    const user = userEvent.setup();
    const onSendAppointment = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <AppointmentComposerModal onClose={onClose} onSendAppointment={onSendAppointment} />
    );

    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], 'Laser Treatment');
    await user.type(screen.getByPlaceholderText(/Briefly describe/i), 'Patch test needed');
    await user.click(screen.getByRole('button', { name: /Send Appointment Request/i }));

    await waitFor(() => {
      expect(onSendAppointment).toHaveBeenCalledTimes(1);
      const sentMsg = onSendAppointment.mock.calls[0][0];
      expect(sentMsg).toContain('APPOINTMENT REQUEST');
      expect(sentMsg).toContain('Laser Treatment');
      expect(sentMsg).toContain('Patch test needed');
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

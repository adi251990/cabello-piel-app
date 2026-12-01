import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { apiCall } from '../services/api';
import { useAuth } from './AuthContext';

const SettingsContext = createContext(null);

export const THEME_PRESETS = {
  'Clinic (default)': ['#0e6232', '#6b214f'],
  'Deep forest': ['#14532d', '#4a1d6b'],
  'Teal & plum': ['#0f766e', '#7e22ce'],
  'Olive & wine': ['#3f6212', '#831843'],
};

export function SettingsProvider({ children }) {
  const { session, updateSessionProfile } = useAuth();
  const [settings, setSettings] = useState({});

  const applyThemeColors = useCallback((g, p) => {
    const root = document.documentElement.style;
    if (g) root.setProperty('--g', g);
    if (p) root.setProperty('--p', p);
  }, []);

  const applySettings = useCallback(
    (nextSettings) => {
      const s = nextSettings || {};
      setSettings(s);
      applyThemeColors(s.g, s.p);
    },
    [applyThemeColors]
  );

  const refreshSettings = useCallback(async () => {
    if (!session) return;
    try {
      const res = await apiCall({ a: 'settings' }, session);
      applySettings(res.settings);
      if (
        res.me &&
        (res.me.role !== session.role ||
          res.me.name !== session.name ||
          res.me.available !== session.available)
      ) {
        updateSessionProfile({
          role: res.me.role,
          name: res.me.name,
          available: res.me.available !== false,
        });
      }
    } catch {
      // Ignore transient background refresh errors
    }
  }, [session, applySettings, updateSessionProfile]);

  useEffect(() => {
    if (session) {
      refreshSettings();
    }
  }, [session, refreshSettings]);

  const saveSettings = useCallback(
    async (partial) => {
      const res = await apiCall({ a: 'saveSettings', set: partial }, session);
      applySettings(res.settings);
      return res.settings;
    },
    [session, applySettings]
  );

  return (
    <SettingsContext.Provider
      value={{ settings, applySettings, applyThemeColors, refreshSettings, saveSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}

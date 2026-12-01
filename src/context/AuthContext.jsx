import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiCall, setSessionExpiredHandler } from '../services/api';

const STORAGE_KEY = 'cpchat';
const AuthContext = createContext(null);

export const ROLE_LABELS = {
  doctor: 'Doctor',
  staff: 'Clinic Staff',
  pharmacy: 'Clinic Pharmacy',
  patient: 'Patient',
};

export function AuthProvider({ children }) {
  // Use sessionStorage so separate browser tabs/windows can stay logged in as different roles (e.g., Doctor + Patient)
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    } catch {
      return null;
    }
  });

  const logout = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(logout);
    return () => setSessionExpiredHandler(null);
  }, [logout]);

  const login = useCallback(async ({ mobile, pin, name }) => {
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    const res = await apiCall({
      a: 'login',
      mobile: cleanMobile,
      pin: pin.trim(),
      name: (name || '').trim(),
    });
    if (res.needName) {
      return { needName: true };
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(res));
    setSession(res);
    return { success: true, session: res };
  }, []);

  const updateSessionProfile = useCallback((updates) => {
    setSession((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...updates };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ session, login, logout, updateSessionProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

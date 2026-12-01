import React, { useState } from 'react';
import { Phone, Lock, User, LogIn, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CLINIC_WEBSITE, CLINIC_WEBSITE_LABEL } from '../services/api';

export default function LoginScreen() {
  const { login } = useAuth();
  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [needName, setNeedName] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const digits = mobile.replace(/\D/g, '');
    if (digits.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError('Please enter a 4 to 6 digit numeric PIN.');
      return;
    }
    if (needName && !name.trim()) {
      setError('Please enter your full name to complete registration.');
      return;
    }

    setLoading(true);
    try {
      const res = await login({ mobile: digits, pin, name });
      if (res.needName) {
        setNeedName(true);
        setError('New number detected: enter your full name and tap Log in to register.');
      }
    } catch (err) {
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <img
          src="./clinic-logo.jpg"
          alt="Cabello-Piel Hair, Skin & Laser Clinic — Dr. Prashant Innarkar"
          className="login-logo"
        />
        <h1 className="login-title">Cabello-Piel Hair, Skin &amp; Laser Clinic</h1>
        <p className="login-subtitle">Dr. Prashant Innarkar · Patient &amp; Clinic Care Chat</p>

        <div className="login-badges">
          <span className="login-badge">Skin &amp; Hair Photos</span>
          <span className="login-badge purple">PDF Lab Reports</span>
          <span className="login-badge">Book via Message</span>
        </div>

        <div className="field-group">
          <span className="field-prefix">+91</span>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            placeholder="10-digit mobile number"
            autoComplete="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
          <Phone size={16} style={{ marginRight: 12, color: '#8a7983' }} />
        </div>

        <div className="field-group">
          <span className="field-prefix">
            <Lock size={15} />
          </span>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="PIN (4–6 digits)"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </div>

        {needName && (
          <div className="field-group">
            <span className="field-prefix">
              <User size={15} />
            </span>
            <input
              type="text"
              placeholder="Your full name (first time only)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
        )}

        <div className="err-msg">{error}</div>

        <button
          className="btn"
          type="submit"
          disabled={loading}
          title={needName ? 'Create your patient account and open clinic chat' : 'Sign in with your 10-digit mobile number and PIN'}
        >
          <LogIn size={17} />
          {loading ? 'Signing in…' : needName ? 'Register & Log in' : 'Log in'}
        </button>

        <div className="site-link">
          <a
            href={CLINIC_WEBSITE}
            target="_blank"
            rel="noopener noreferrer"
            title="Visit Dr. Prashant Innarkar's official clinic website"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Globe size={14} />
            {CLINIC_WEBSITE_LABEL}
          </a>
        </div>
      </form>
    </div>
  );
}

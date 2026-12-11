import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

const COUNTRY_CODES = [
  { code: '+256', label: '🇺🇬 Uganda (+256)' },
  { code: '+254', label: '🇰🇪 Kenya (+254)' },
  { code: '+255', label: '🇹🇿 Tanzania (+255)' },
  { code: '+250', label: '🇷🇼 Rwanda (+250)' },
  { code: '+243', label: '🇨🇩 DRC (+243)' },
  { code: '+1', label: '🇺🇸 USA (+1)' },
  { code: '+44', label: '🇬🇧 UK (+44)' },
  { code: '+27', label: '🇿🇦 South Africa (+27)' },
];

interface FieldRowProps {
  id: string;
  label: string;
  type?: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
}

const FieldRow: React.FC<FieldRowProps> = ({ id, label, type = 'text', placeholder, value, onChange }) => (
  <div className="flex flex-col mt-4">
    <label htmlFor={id} className="mb-1 text-sm font-medium flex items-center">
      <span className="w-5 mr-2 h-0.5 bg-green-500 rounded-full" />
      <span className="font-bold text-gray-600">{label}</span>
      <span className="text-red-500 ml-1">*</span>
    </label>
    <input
      type={type}
      id={id}
      required
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete="off"
      className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
    />
  </div>
);

export const Register: React.FC = () => {
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    email: '',
    phone: '',
    country_code: '+256',
    password: '',
    confirm_password: '',
  });
  const [error, setError] = useState('');
  const { register, loading } = useAuth();
  const navigate = useNavigate();

  const setField = (field: string, value: string) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.username.length < 3) {
      return setError('Username must be at least 3 characters.');
    }
    if (!/^[a-zA-Z0-9_]+$/.test(form.username)) {
      return setError('Username can only contain letters, numbers, and underscores.');
    }
    const email = form.email.trim().toLowerCase();
    const emailParts = email.split('@');
    const emailDomain = emailParts[1] || '';
    if (
      emailParts.length !== 2 ||
      !emailParts[0] ||
      !emailDomain.includes('.') ||
      emailDomain.endsWith('.local') ||
      emailDomain === 'localhost' ||
      emailDomain === 'example.local' ||
      emailDomain.endsWith('.example') ||
      emailDomain === 'example.com' ||
      emailDomain === 'example.org' ||
      emailDomain === 'example.net' ||
      emailDomain === 'test.local'
    ) {
      return setError('Please enter a real email address you can access — password reset links are sent there. Fake/local emails (e.g. .local, example.com) will lock you out.');
    }
    if (form.phone.length < 7) {
      return setError('Please enter a valid phone number.');
    }
    if (form.password.length < 6) {
      return setError('Password must be at least 6 characters.');
    }
    if (form.password !== form.confirm_password) {
      return setError('Passwords do not match.');
    }

    const res = await register({
      username: form.username,
      full_name: form.full_name,
      email: form.email,
      phone: form.phone,
      country_code: form.country_code,
      password: form.password,
    });

    if (res.success) {
      navigate('/');
    } else {
      setError(res.error || 'Registration failed. Please try again.');
    }
  };

  return (
    <main className="container mx-auto min-h-[calc(100vh-12rem)] flex flex-col justify-center items-center px-4 py-8">
      <form
        onSubmit={handleSubmit}
        className="p-5 sm:p-8 bg-slate-100 rounded-lg w-full max-w-md mx-auto mb-8 text-gray-800 shadow-2xl"
      >
        <div className="text-center mb-6">
          <span className="text-2xl font-black text-gray-900">
            ELITE<span className="text-green-600">WATCH</span>
          </span>
          <p className="text-sm text-gray-500 mt-1">Create your account</p>
        </div>

        {error && (
          <div className="text-red-600 text-xs mb-3 text-center font-semibold bg-red-50 border border-red-200 rounded p-2">
            {error}
          </div>
        )}

        <FieldRow
          id="username" label="Username"
          placeholder="e.g. ssekandi_ronald"
          value={form.username} onChange={v => setField('username', v)}
        />

        <FieldRow
          id="full_name" label="Full Name"
          placeholder="e.g. Ssekandi Ronald"
          value={form.full_name} onChange={v => setField('full_name', v)}
        />

        <FieldRow
          id="email" label="Email Address" type="email"
          placeholder="name@example.com"
          value={form.email} onChange={v => setField('email', v)}
        />

        {/* Phone with country code */}
        <div className="flex flex-col mt-4">
          <label className="mb-1 text-sm font-medium flex items-center">
            <span className="w-5 mr-2 h-0.5 bg-green-500 rounded-full" />
            <span className="font-bold text-gray-600">Phone Number</span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={form.country_code}
              onChange={e => setField('country_code', e.target.value)}
              className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-xs w-full sm:w-44"
            >
              {COUNTRY_CODES.map(c => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
            <input
              type="tel"
              required
              value={form.phone}
              onChange={e => setField('phone', e.target.value)}
              placeholder="e.g. 741793565"
              className="flex-1 rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
            />
          </div>
        </div>

        <FieldRow
          id="password" label="Password" type="password"
          placeholder="Minimum 6 characters"
          value={form.password} onChange={v => setField('password', v)}
        />

        <FieldRow
          id="confirm_password" label="Confirm Password" type="password"
          placeholder="Re-enter password"
          value={form.confirm_password} onChange={v => setField('confirm_password', v)}
        />

        <div className="mt-6">
          <input
            type="submit"
            value={loading ? 'Please wait...' : 'Create Account'}
            disabled={loading}
            className="w-full p-3 bg-green-500 text-white font-bold rounded-sm hover:bg-green-600 cursor-pointer transition-colors shadow"
          />
        </div>

        <div className="mt-4 text-center text-xs text-gray-500">
          <span>Already have an account? </span>
          <Link to="/login" className="text-green-600 hover:underline font-bold">
            Sign In
          </Link>
        </div>

        <div className="mt-4 text-center text-[11px] text-gray-400">
          Need help? Contact us on WhatsApp:{' '}
          <a
            href="https://wa.me/+256741793565"
            target="_blank"
            rel="noreferrer"
            className="text-green-600 font-bold"
          >
            0741793565
          </a>
        </div>
      </form>
    </main>
  );
};

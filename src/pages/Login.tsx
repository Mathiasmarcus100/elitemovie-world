import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export const Login: React.FC = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const { login, resetPassword, loading } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await login(identifier, password, rememberMe);
    if (res.success) {
      navigate('/');
    } else {
      setError(res.error || 'Login failed. Please check your credentials.');
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const res = await resetPassword(resetEmail);
    if (res.success) {
      setInfo('Password reset link sent! Check your email (including spam folder).');
    } else {
      setError(res.error || 'Failed to send reset email.');
    }
  };

  if (resetMode) {
    return (
      <main className="container mx-auto min-h-[calc(100vh-12rem)] flex flex-col justify-center items-center px-4 py-8 sm:py-12">
        <form
          onSubmit={handleReset}
          className="p-5 sm:p-8 bg-slate-100 rounded-lg w-full max-w-md mx-auto mb-8 text-gray-800 shadow-2xl"
        >
          <div className="text-center mb-6">
            <span className="text-2xl font-black text-gray-900">
              ELITE<span className="text-green-600">WATCH</span>
            </span>
            <p className="text-sm text-gray-500 mt-1">Reset Your Password</p>
          </div>

          {error && (
            <div className="text-red-600 text-xs mb-3 text-center font-semibold bg-red-50 border border-red-200 rounded p-2">{error}</div>
          )}
          {info && (
            <div className="text-green-700 text-xs mb-3 text-center font-semibold bg-green-50 border border-green-200 rounded p-2">{info}</div>
          )}

          <div className="flex flex-col mt-4">
            <label htmlFor="reset_email" className="mb-1 text-sm font-medium flex items-center">
              <span className="w-5 mr-2 h-0.5 bg-green-500 rounded-full" />
              <span className="font-bold text-gray-600">Email Address</span>
            </label>
            <input
              type="email"
              id="reset_email"
              required
              value={resetEmail}
              onChange={e => setResetEmail(e.target.value)}
              placeholder="name@example.com"
              className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
            />
          </div>

          <div className="mt-6">
            <input
              type="submit"
              value={loading ? 'Sending...' : 'Send Reset Link'}
              disabled={loading}
              className="w-full p-3 bg-green-500 text-white font-bold rounded-sm hover:bg-green-600 cursor-pointer transition-colors shadow"
            />
          </div>

          <div className="mt-4 text-center text-xs text-gray-500">
            <button type="button" onClick={() => setResetMode(false)} className="text-green-600 hover:underline font-bold">
              ← Back to Sign In
            </button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="container mx-auto min-h-[calc(100vh-12rem)] flex flex-col justify-center items-center px-4 py-8 sm:py-12">
      <form
        onSubmit={handleSubmit}
        className="p-5 sm:p-8 bg-slate-100 rounded-lg w-full max-w-md mx-auto mb-8 text-gray-800 shadow-2xl"
      >
        <div className="text-center mb-6">
          <span className="text-2xl font-black text-gray-900">
            ELITE<span className="text-green-600">WATCH</span>
          </span>
          <p className="text-sm text-gray-500 mt-1">Sign in to your account</p>
        </div>

        {error && (
          <div className="text-red-600 text-xs mb-3 text-center font-semibold bg-red-50 border border-red-200 rounded p-2">{error}</div>
        )}

        <div className="flex flex-col mt-2">
          <label htmlFor="identifier" className="mb-1 text-sm font-medium flex items-center">
            <span className="w-5 mr-2 h-0.5 bg-green-500 rounded-full" />
            <span className="font-bold text-gray-600">Email or Username</span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            id="identifier"
            required
            value={identifier}
            onChange={e => setIdentifier(e.target.value)}
            placeholder="e.g. user@gmail.com or username"
            className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
          />
        </div>

        <div className="flex flex-col mt-4">
          <label htmlFor="password" className="mb-1 text-sm font-medium flex items-center">
            <span className="w-5 mr-2 h-0.5 bg-green-500 rounded-full" />
            <span className="font-bold text-gray-600">Password</span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="password"
            id="password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
          />
        </div>

        {/* Stay logged in + forgot password */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={e => setRememberMe(e.target.checked)}
              className="accent-green-500"
            />
            Stay logged in
          </label>
          <button
            type="button"
            onClick={() => setResetMode(true)}
            className="text-xs text-green-600 hover:underline"
          >
            Forgot password?
          </button>
        </div>

        <div className="mt-6">
          <input
            type="submit"
            value={loading ? 'Please wait...' : 'Sign In'}
            disabled={loading}
            className="w-full p-3 bg-green-500 text-white font-bold rounded-sm hover:bg-green-600 cursor-pointer transition-colors shadow"
          />
        </div>

        <div className="mt-4 text-center text-xs text-gray-500">
          <span>Don't have an account? </span>
          <Link to="/register" className="text-green-600 hover:underline font-bold">
            Sign Up
          </Link>
        </div>

        <div className="mt-4 text-center text-[11px] text-gray-400">
          Need help? WhatsApp:{' '}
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

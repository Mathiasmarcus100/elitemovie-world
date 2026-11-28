import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export const Register: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const { register, loading } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await register(email, password, fullName);
    if (res.success) {
      navigate('/');
    } else {
      setError(res.error || 'Registration failed.');
    }
  };

  return (
    <main className="container mx-auto flex flex-col justify-center items-center p-4 py-12">
      <form
        onSubmit={handleSubmit}
        className="p-8 bg-slate-100 rounded-sm w-full lg:w-[32vw] mb-8 text-gray-800 shadow-2xl"
      >
        <p className="text-center text-2xl font-bold mb-4">Create Account</p>

        {error && (
          <div className="text-red-500 text-xs mb-3 text-center font-semibold">
            {error}
          </div>
        )}

        <div className="flex flex-col mt-4">
          <label htmlFor="name" className="mb-1 text-sm font-medium flex items-center">
            <span className="w-6 mr-2 h-0.5 bg-green-500 rounded-full"></span>
            <span className="font-bold text-gray-600">Full Name: </span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            id="name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Ssekandi Ronald"
            className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
          />
        </div>

        <div className="flex flex-col mt-4">
          <label htmlFor="email" className="mb-1 text-sm font-medium flex items-center">
            <span className="w-6 mr-2 h-0.5 bg-green-500 rounded-full"></span>
            <span className="font-bold text-gray-600">Email: </span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="email"
            id="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
          />
        </div>

        <div className="flex flex-col mt-4">
          <label htmlFor="password" className="mb-1 text-sm font-medium flex items-center">
            <span className="w-6 mr-2 h-0.5 bg-green-500 rounded-full"></span>
            <span className="font-bold text-gray-600">Password: </span>
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="password"
            id="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm"
          />
        </div>

        <div className="mt-6">
          <input
            type="submit"
            value={loading ? "Please wait..." : "Sign Up"}
            disabled={loading}
            className="w-full p-3 bg-green-500 text-white font-bold rounded-sm hover:bg-green-600 cursor-pointer transition-colors shadow"
          />
        </div>

        <div className="mt-4 text-center text-xs text-gray-500">
          <span>Already have an account? </span>
          <Link to="/login" className="text-green-600 hover:underline font-bold">
            Log In
          </Link>
        </div>
      </form>
    </main>
  );
};

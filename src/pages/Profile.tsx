import React, { useState } from 'react';
import { useAuth } from '../lib/auth';
import { Link } from 'react-router-dom';

export const Profile: React.FC = () => {
  const { user, subscription, logout } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (user) {
      const updated = { ...user, full_name: fullName };
      localStorage.setItem('em_user', JSON.stringify(updated));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  };

  if (!user) {
    return (
      <div className="w-[95%] lg:w-[85%] mx-auto py-16 text-center">
        <h2 className="text-xl font-bold text-white">Sign In Required</h2>
        <Link to="/login" className="inline-block mt-4 px-4 py-2 bg-green-500 text-white font-bold rounded">
          Log In
        </Link>
      </div>
    );
  }

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-6">
      <div className="flex items-center space-x-2 border-b border-gray-800 pb-4">
        <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
        <h1 className="text-xl font-bold text-white tracking-wide">
          My Account Settings
        </h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 p-6 rounded-sm bg-[#060817] border border-gray-800 space-y-4">
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 mb-1">Username</label>
              <input
                type="text"
                disabled
                value={user.username}
                className="w-full bg-[#010318] text-gray-500 text-xs rounded-sm p-3 border border-gray-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[#010318] text-white text-xs rounded-sm p-3 border border-gray-700 focus:outline-green-500"
              />
            </div>

            {saved && (
              <div className="text-xs text-green-400 font-bold">✓ Account updated successfully.</div>
            )}

            <button
              type="submit"
              className="px-5 py-2.5 bg-green-500 hover:bg-green-600 text-white font-bold text-xs rounded-sm transition-colors"
            >
              Save Settings
            </button>
          </form>
        </div>

        <div className="p-6 rounded-sm bg-[#060817] border border-gray-800 space-y-3 h-fit text-xs">
          <h3 className="font-bold text-white uppercase tracking-wider border-b border-gray-800 pb-2">
            Subscription Details
          </h3>
          <div className="flex justify-between py-1">
            <span className="text-gray-400">Plan:</span>
            <span className="text-green-400 font-bold capitalize">{subscription?.plan.replace('_', ' ')}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-gray-400">Currency:</span>
            <span className="text-white">UGX</span>
          </div>

          <button
            onClick={() => logout()}
            className="w-full mt-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold rounded-sm transition-colors"
          >
            Log Out
          </button>
        </div>
      </div>
    </div>
  );
};

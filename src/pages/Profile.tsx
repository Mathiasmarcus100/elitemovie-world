import React, { useState } from 'react';
import { useAuth } from '../lib/auth';
import { Link, useSearchParams } from 'react-router-dom';
import { usePaymentModal } from '../components/payment/PaymentModal';

export const Profile: React.FC = () => {
  const { user, subscription, logout, updateProfile, changePassword, hasFreeAccess } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'password' ? 'password' : 'profile';
  const [tab, setTab] = useState<'profile' | 'password'>(initialTab);

  // Profile fields
  const [username, setUsername] = useState(user?.username || '');
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [profileMsg, setProfileMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password fields
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [savingPass, setSavingPass] = useState(false);

  if (!user) {
    return (
      <div className="w-[95%] lg:w-[85%] mx-auto py-16 text-center">
        <h2 className="text-xl font-bold text-white mb-4">Sign In Required</h2>
        <Link to="/login" className="inline-block px-6 py-2.5 bg-green-500 text-white font-bold rounded hover:bg-green-600 transition-colors">
          Log In
        </Link>
      </div>
    );
  }

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    if (username.length < 3) return setProfileMsg({ text: 'Username must be at least 3 characters.', ok: false });
    const res = await updateProfile({ username, full_name: fullName, phone });
    setProfileMsg({ text: res.success ? '✓ Profile updated successfully!' : (res.error || 'Update failed.'), ok: res.success });
    setSavingProfile(false);
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    setPassMsg(null);
    if (newPass.length < 6) return setPassMsg({ text: 'New password must be at least 6 characters.', ok: false });
    if (newPass !== confirmPass) return setPassMsg({ text: 'Passwords do not match.', ok: false });
    const res = await changePassword(oldPass, newPass);
    setPassMsg({ text: res.success ? '✓ Password changed successfully!' : (res.error || 'Change failed.'), ok: res.success });
    if (res.success) { setOldPass(''); setNewPass(''); setConfirmPass(''); }
    setSavingPass(false);
  };

  const isSubActive = subscription?.status === 'active' && new Date(subscription.expires_at) > new Date();

  return (
    <div className="w-[95%] lg:w-[80%] mx-auto py-8 space-y-6">
      <div className="flex items-center space-x-2 border-b border-gray-800 pb-4">
        <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
        <h1 className="text-xl font-bold text-white tracking-wide">Account Settings</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar */}
        <div className="lg:col-span-1 space-y-4">
          {/* Avatar */}
          <div className="p-4 bg-[#060817] rounded border border-gray-800 text-center">
            <div className="w-16 h-16 rounded-full bg-green-600 flex items-center justify-center text-2xl font-black text-white mx-auto mb-2">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <p className="text-sm font-bold text-white">{user.full_name}</p>
            <p className="text-xs text-gray-400">@{user.username}</p>
            {user.email && <p className="text-[11px] text-gray-500 truncate mt-1">{user.email}</p>}
          </div>

          {/* Subscription status */}
          <div className="p-4 bg-[#060817] rounded border border-gray-800 space-y-2 text-xs">
            <h3 className="font-bold text-white border-b border-gray-800 pb-2">Subscription</h3>
            <div className="flex justify-between">
              <span className="text-gray-400">Plan:</span>
              <span className={`font-bold capitalize ${isSubActive || hasFreeAccess ? 'text-green-400' : 'text-gray-500'}`}>
                {isSubActive ? (subscription?.plan || 'VIP') : hasFreeAccess ? 'Global Free Plan' : (subscription?.plan || 'Free')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Status:</span>
              <span className={isSubActive || hasFreeAccess ? 'text-green-400 font-semibold' : 'text-red-400'}>
                {isSubActive ? 'Active' : hasFreeAccess ? 'Active (Free Plan ON)' : 'Expired'}
              </span>
            </div>
            {isSubActive && subscription?.expires_at && (
              <div className="flex justify-between">
                <span className="text-gray-400">Expires:</span>
                <span className="text-gray-300">{new Date(subscription.expires_at).toLocaleDateString()}</span>
              </div>
            )}
            {hasFreeAccess && (
              <div className="mt-2 p-2 rounded bg-green-500/10 border border-green-500/30 text-green-400 text-center text-[10px] font-bold">
                🎁 Global Free Plan is ON
              </div>
            )}
            <button
              type="button"
              onClick={() => openPaymentModal()}
              className="block mt-2 w-full py-2 text-center bg-amber-600 hover:bg-amber-500 text-white font-bold rounded text-[11px] transition-colors"
            >
              Manage Subscription
            </button>
          </div>

          {/* Tabs */}
          <div className="p-4 bg-[#060817] rounded border border-gray-800 space-y-1 text-xs">
            <button
              onClick={() => setTab('profile')}
              className={`w-full text-left px-3 py-2 rounded transition-colors ${tab === 'profile' ? 'bg-green-600 text-white font-bold' : 'text-gray-300 hover:bg-white/5'}`}
            >
              👤 Edit Profile
            </button>
            <button
              onClick={() => setTab('password')}
              className={`w-full text-left px-3 py-2 rounded transition-colors ${tab === 'password' ? 'bg-green-600 text-white font-bold' : 'text-gray-300 hover:bg-white/5'}`}
            >
              🔑 Change Password
            </button>
            <Link
              to="/history"
              className="block w-full text-left px-3 py-2 rounded text-gray-300 hover:bg-white/5 transition-colors"
            >
              📺 Watch History
            </Link>
            <Link
              to="/my-list"
              className="block w-full text-left px-3 py-2 rounded text-gray-300 hover:bg-white/5 transition-colors"
            >
              🔖 Watchlist
            </Link>
            <button
              onClick={() => logout()}
              className="w-full text-left px-3 py-2 rounded text-red-400 hover:bg-white/5 transition-colors mt-2 border-t border-gray-800 pt-3"
            >
              ↩ Logout
            </button>
          </div>
        </div>

        {/* Main panel */}
        <div className="lg:col-span-3">
          {tab === 'profile' && (
            <div className="p-6 bg-[#060817] rounded border border-gray-800 space-y-4">
              <h2 className="text-base font-bold text-white mb-4">Edit Your Profile</h2>
              {profileMsg && (
                <div className={`text-xs p-2 rounded font-semibold text-center ${profileMsg.ok ? 'bg-green-900/40 text-green-400 border border-green-500/30' : 'bg-red-900/40 text-red-400 border border-red-500/30'}`}>
                  {profileMsg.text}
                </div>
              )}
              <form onSubmit={handleProfileSave} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Email (read-only)</label>
                  <input
                    type="email"
                    value={user.email || ''}
                    disabled
                    className="w-full bg-[#010318] text-gray-500 text-sm rounded p-3 border border-gray-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-6 py-2.5 bg-green-500 hover:bg-green-600 text-white font-bold text-sm rounded transition-colors disabled:opacity-50"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </form>
            </div>
          )}

          {tab === 'password' && (
            <div className="p-6 bg-[#060817] rounded border border-gray-800 space-y-4">
              <h2 className="text-base font-bold text-white mb-4">Change Password</h2>
              {passMsg && (
                <div className={`text-xs p-2 rounded font-semibold text-center ${passMsg.ok ? 'bg-green-900/40 text-green-400 border border-green-500/30' : 'bg-red-900/40 text-red-400 border border-red-500/30'}`}>
                  {passMsg.text}
                </div>
              )}
              <form onSubmit={handlePasswordSave} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Current Password</label>
                  <input
                    type="password"
                    value={oldPass}
                    onChange={e => setOldPass(e.target.value)}
                    required
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">New Password</label>
                  <input
                    type="password"
                    value={newPass}
                    onChange={e => setNewPass(e.target.value)}
                    required
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={e => setConfirmPass(e.target.value)}
                    required
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="px-6 py-2.5 bg-green-500 hover:bg-green-600 text-white font-bold text-sm rounded transition-colors disabled:opacity-50"
                  >
                    {savingPass ? 'Changing...' : 'Change Password'}
                  </button>
                  <Link to="/login?reset=1" className="text-xs text-green-400 hover:underline">
                    Forgot password? Reset via email →
                  </Link>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

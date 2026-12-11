import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from '../../lib/auth';

export const AdminMovieGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, hasActiveAccess, freeForAll } = useAuth();

  if (!user) {
    return (
      <div className="w-[95%] max-w-md mx-auto my-20 text-center p-8 rounded-2xl bg-[#060817] border border-gray-800 space-y-4">
        <Lock className="w-12 h-12 text-green-500 mx-auto" />
        <h2 className="text-xl font-bold text-white">Sign In or Create Account</h2>
        <p className="text-xs text-neutral-400 leading-relaxed">
          Please log in or sign up first to browse and watch movies on EliteWatch.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            to="/login"
            className="px-5 py-2.5 rounded bg-green-500 hover:bg-green-600 text-white text-xs font-bold transition-colors"
          >
            Sign In
          </Link>
          <Link
            to="/register"
            className="px-5 py-2.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  if (!hasActiveAccess) {
    return (
      <div className="w-[95%] max-w-md mx-auto my-20 text-center p-8 rounded-2xl bg-[#060817] border border-gray-800 space-y-4">
        <Lock className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-xl font-bold text-white">Subscription Required</h2>
        <p className="text-xs text-neutral-400 leading-relaxed">
          Free plan for all is currently <strong className="text-white">OFF</strong>.
          Watch movies with a VIP plan below, or wait for the admin to grant free access.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            to="/subscription"
            className="px-5 py-2.5 rounded bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors"
          >
            👑 VIP Subscription
          </Link>
          <Link
            to="/profile"
            className="px-4 py-2.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
          >
            My Profile
          </Link>
        </div>
        <p className="text-[10px] text-neutral-500">
          {freeForAll ? '' : 'Admins can turn free access ON for everyone in Admin → Subscriptions.'}
        </p>
      </div>
    );
  }

  return <>{children}</>;
};

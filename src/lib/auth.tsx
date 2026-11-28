import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { UserProfile, Subscription } from './movie-api-types';
import { supabase, isSupabaseConfigured } from './supabase';

interface AuthContextType {
  user: UserProfile | null;
  subscription: Subscription | null;
  loading: boolean;
  isAdmin: boolean;
  login: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  register: (email: string, pass: string, fullName: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateSubscription: (plan: Subscription['plan']) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('em_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [subscription, setSubscription] = useState<Subscription | null>(() => {
    const saved = localStorage.getItem('em_subscription');
    return saved ? JSON.parse(saved) : {
      id: 'sub-demo-1',
      user_id: 'usr-1',
      plan: 'free',
      status: 'active',
      amount: 0,
      currency: 'UGX',
      starts_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
      created_at: new Date().toISOString()
    };
  });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      localStorage.setItem('em_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('em_user');
    }
  }, [user]);

  useEffect(() => {
    if (subscription) {
      localStorage.setItem('em_subscription', JSON.stringify(subscription));
    }
  }, [subscription]);

  const login = async (email: string): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password: 'Password123!',
        });
        if (error) throw error;
        if (data.user) {
          const profile: UserProfile = {
            id: data.user.id,
            username: email.split('@')[0],
            full_name: email.split('@')[0],
            role: email.includes('admin') ? 'admin' : 'user',
          };
          setUser(profile);
          return { success: true };
        }
      }

      // Local interactive mock
      const role = email.toLowerCase().includes('admin') ? 'admin' : 'user';
      const mockUser: UserProfile = {
        id: 'usr-' + Math.random().toString(36).substring(7),
        username: email.split('@')[0],
        full_name: email.split('@')[0].toUpperCase(),
        role: role as 'user' | 'admin',
      };
      setUser(mockUser);
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Login failed' };
    } finally {
      setLoading(false);
    }
  };

  const register = async (email: string, _pass: string, fullName: string): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    try {
      const mockUser: UserProfile = {
        id: 'usr-' + Math.random().toString(36).substring(7),
        username: email.split('@')[0],
        full_name: fullName,
        role: email.toLowerCase().includes('admin') ? 'admin' : 'user',
      };
      setUser(mockUser);
      return { success: true };
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    if (isSupabaseConfigured()) {
      await supabase.auth.signOut();
    }
    setUser(null);
  };

  const updateSubscription = async (plan: Subscription['plan']) => {
    if (!user) return;
    const amount = plan === 'premium_monthly' ? 25000 : plan === 'premium_yearly' ? 240000 : 0;
    const newSub: Subscription = {
      id: 'sub-' + Math.random().toString(36).substring(7),
      user_id: user.id,
      plan,
      status: 'active',
      amount,
      currency: 'UGX',
      starts_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      created_at: new Date().toISOString()
    };
    setSubscription(newSub);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        subscription,
        loading,
        isAdmin: user?.role === 'admin',
        login,
        register,
        logout,
        updateSubscription
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

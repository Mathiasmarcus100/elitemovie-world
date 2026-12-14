import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Crown, Smartphone, CheckCircle, AlertCircle } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { Subscription as SubscriptionType, SubscriptionPlan } from '../../lib/movie-api-types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

export const PLAN_CONFIGS = [
  {
    key: 'free' as SubscriptionPlan,
    name: 'Free',
    price: 0,
    period: 'forever',
    durationDays: 365 * 10,
    features: ['Browse movie catalog', 'Search VJ catalog', 'Watchlist bookmarking', 'Limited streaming'],
    color: 'border-gray-700',
    btnClass: 'bg-white/10 hover:bg-white/20 text-white',
  },
  {
    key: 'daily' as SubscriptionPlan,
    name: 'Daily VIP',
    price: 1000,
    period: 'per day',
    durationDays: 1,
    features: ['All VJ translations', 'Full HD streaming', 'Ad-free experience', 'Valid for 24 hours'],
    color: 'border-blue-500',
    btnClass: 'bg-blue-600 hover:bg-blue-500 text-white',
  },
  {
    key: 'weekly' as SubscriptionPlan,
    name: 'Weekly VIP',
    price: 7000,
    period: 'per week',
    durationDays: 7,
    popular: true,
    features: ['All VJ translations', 'Full HD streaming', 'Ad-free experience', '7 days access', 'Download history'],
    color: 'border-green-500',
    btnClass: 'bg-green-500 hover:bg-green-600 text-white',
  },
  {
    key: 'monthly' as SubscriptionPlan,
    name: 'Monthly VIP',
    price: 30000,
    period: 'per month',
    durationDays: 30,
    features: ['Everything in Weekly', '30 days access', 'Priority support', 'Download history', 'Save 14%'],
    color: 'border-amber-500',
    btnClass: 'bg-amber-600 hover:bg-amber-500 text-white',
  },
];

export const PAYMENT_MARKETS = [
  { code: 'UG', label: 'Uganda (UG)' },
  { code: 'KE', label: 'Kenya (KE)' },
  { code: 'RW', label: 'Rwanda (RW)' },
  { code: 'TZ', label: 'Tanzania (TZ)' },
  { code: 'CD', label: 'DR Congo (CD)' },
  { code: 'ZM', label: 'Zambia (ZM)' },
  { code: 'CM', label: 'Cameroon (CM)' },
  { code: 'GH', label: 'Ghana (GH)' },
  { code: 'NG', label: 'Nigeria (NG)' },
];

interface PaymentModalContextValue {
  openPaymentModal: (plan?: SubscriptionPlan) => void;
  closePaymentModal: () => void;
}

const PaymentModalContext = createContext<PaymentModalContextValue>({
  openPaymentModal: () => {},
  closePaymentModal: () => {},
});

export function usePaymentModal() {
  return useContext(PaymentModalContext);
}

export const PaymentModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { subscription, setSubscription, user, hasFreeAccess } = useAuth();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan>('weekly');
  const [country, setCountry] = useState('UG');
  const [phoneNumber, setPhoneNumber] = useState(user?.phone || '');
  const [sendingStk, setSendingStk] = useState(false);
  const [payMsg, setPayMsg] = useState('');
  const [marzRef, setMarzRef] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');

  const [planEnabled, setPlanEnabled] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('ew_plan_status');
      return saved ? JSON.parse(saved) : { daily: true, weekly: true, monthly: true };
    } catch {
      return { daily: true, weekly: true, monthly: true };
    }
  });

  const [planPrices, setPlanPrices] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('ew_plan_prices');
      return saved ? JSON.parse(saved) : { daily: 1000, weekly: 7000, monthly: 30000 };
    } catch {
      return { daily: 1000, weekly: 7000, monthly: 30000 };
    }
  });

  useEffect(() => {
    if (user?.phone && !phoneNumber) setPhoneNumber(user.phone);
  }, [user?.phone, phoneNumber]);

  useEffect(() => {
    if (!isOpen || !isSupabaseConfigured()) return;
    supabase
      .from('site_settings')
      .select('setting_key, setting_value')
      .in('setting_key', ['subscription_plans_enabled', 'subscription_plan_prices'])
      .then(({ data }) => {
        data?.forEach(row => {
          if (row.setting_key === 'subscription_plans_enabled' && row.setting_value) {
            const val = row.setting_value as Record<string, boolean>;
            setPlanEnabled(val);
            localStorage.setItem('ew_plan_status', JSON.stringify(val));
          }
          if (row.setting_key === 'subscription_plan_prices' && row.setting_value) {
            const val = row.setting_value as Record<string, number>;
            setPlanPrices(val);
            localStorage.setItem('ew_plan_prices', JSON.stringify(val));
          }
        });
      });
  }, [isOpen]);

  const closePaymentModal = useCallback(() => {
    setIsOpen(false);
    setPayMsg('');
    setVerifyMsg('');
    setMarzRef('');
  }, []);

  const openPaymentModal = useCallback((plan?: SubscriptionPlan) => {
    const targetPlan: SubscriptionPlan = plan && plan !== 'free' ? plan : 'weekly';
    setSelectedPlan(targetPlan);
    setPayMsg('');
    setVerifyMsg('');
    setMarzRef('');
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePaymentModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, closePaymentModal]);

  useEffect(() => {
    if (!isOpen || !marzRef.trim() || !user) return;
    let active = true;
    const currentRef = marzRef.trim();
    const currentPlan = selectedPlan;

    const activatePlan = async (source: string) => {
      if (!active) return;
      active = false;
      if (isSupabaseConfigured()) {
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (sub) setSubscription(sub as unknown as SubscriptionType);
      }
      setVerifyMsg(`✓ Payment verified (${source})! Your ${currentPlan} plan is now active.`);
      setMarzRef('');
      setVerifying(false);
    };

    const channel = isSupabaseConfigured()
      ? supabase
          .channel(`modal-payment-ws-${currentRef}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'payments',
              filter: `provider_transaction_id=eq.${currentRef}`,
            },
            payload => {
              const row = payload.new as { status?: string };
              if (row?.status === 'verified') {
                activatePlan('WebSocket');
              } else if (row?.status === 'failed') {
                setVerifyMsg('⚠ Payment failed or cancelled on your phone. Please try again.');
              }
            }
          )
          .subscribe()
      : null;

    const pollInterval = setInterval(async () => {
      if (!active) return;
      try {
        const res = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference: currentRef,
            userId: user.id,
            plan: currentPlan,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.verified) {
            activatePlan('Auto-Poll');
          } else if (data.status === 'failed') {
            clearInterval(pollInterval);
            setVerifyMsg('⚠ Payment failed or cancelled. Please try again.');
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 4000);

    const stopTimeout = setTimeout(() => {
      clearInterval(pollInterval);
    }, 180000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      clearTimeout(stopTimeout);
      if (channel) supabase.removeChannel(channel);
    };
  }, [isOpen, marzRef, selectedPlan, user, setSubscription]);

  const handleSendMarzPrompt = async () => {
    if (!user || !phoneNumber.trim()) return;
    if (planEnabled[selectedPlan] === false) {
      setVerifyMsg('⚠ This plan is currently disabled by the administrator.');
      return;
    }
    setSendingStk(true);
    setVerifyMsg('');
    setPayMsg('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        setVerifyMsg('⚠ Your session has expired. Please log in again to pay.');
        return;
      }
      const res = await fetch('/api/payments/collect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: user.id,
          plan: selectedPlan,
          phoneNumber: phoneNumber.trim(),
          country,
        }),
      });
      const rawText = await res.text();
      let data: { success?: boolean; reference?: string; message?: string } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        setVerifyMsg(`⚠ Payment gateway returned an unexpected response (HTTP ${res.status}). Please try again.`);
        return;
      }

      if (res.ok && data.success && data.reference) {
        setMarzRef(data.reference);
        setVerifyMsg(`✓ Prompt sent! Reference: ${data.reference}. Approve the PIN prompt on your phone to activate.`);
      } else {
        setVerifyMsg(`⚠ ${data.message || `Could not send payment prompt (HTTP ${res.status}).`}`);
      }
    } catch {
      setVerifyMsg('⚠ Network error reaching payment server. Please check your connection and try again.');
    } finally {
      setSendingStk(false);
    }
  };

  const handleVerifyPayment = async () => {
    if (!marzRef.trim() || !user) return;
    setVerifying(true);
    setVerifyMsg('Verifying transaction...');

    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: marzRef.trim(),
          userId: user.id,
          plan: selectedPlan,
        }),
      });
      const rawText = await res.text();
      let data: { verified?: boolean; status?: string; message?: string } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        setVerifyMsg(`⚠ Verification server returned an unexpected response (HTTP ${res.status}).`);
        setVerifying(false);
        return;
      }

      if (res.ok && data.verified) {
        if (isSupabaseConfigured()) {
          const { data: sub } = await supabase
            .from('subscriptions')
            .select('*')
            .eq('user_id', user.id)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (sub) setSubscription(sub as unknown as SubscriptionType);
        }
        setVerifyMsg(`✓ Subscription activated! Your ${selectedPlan} plan is now active.`);
        setMarzRef('');
        setVerifying(false);
        return;
      }
      setVerifyMsg(
        `⏳ ${data.message || `Status: ${data.status || 'pending'}. Please approve the Mobile Money prompt and try again.`}`
      );
    } catch {
      setVerifyMsg('⚠ Could not reach verification server. Please check your connection and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const paidPlans = PLAN_CONFIGS.filter(p => p.key !== 'free');
  const activeCfg = paidPlans.find(p => p.key === selectedPlan) || paidPlans[1];
  const effectivePrice = planPrices[activeCfg.key] ?? activeCfg.price;
  const isExpired = !subscription || subscription.status !== 'active' || new Date(subscription.expires_at) < new Date();

  return (
    <PaymentModalContext.Provider value={{ openPaymentModal, closePaymentModal }}>
      {children}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={closePaymentModal}
        >
          <div
            className="relative w-full max-w-md bg-[#060817] border border-green-500/40 rounded-xl shadow-2xl p-5 sm:p-6 space-y-4 my-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-gray-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-400" />
                  <h2 className="text-base font-black text-white">VIP Mobile Money Checkout</h2>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Instant MTN &amp; Airtel Mobile Money activation
                </p>
              </div>
              <button
                type="button"
                onClick={closePaymentModal}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close payment popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {subscription && !isExpired && (
              <div className="px-3 py-2 bg-green-500/10 border border-green-500/30 rounded text-[11px] font-bold text-green-300 flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Active: {subscription.plan.toUpperCase()} (expires {new Date(subscription.expires_at).toLocaleDateString()})
                </span>
              </div>
            )}

            {hasFreeAccess && (
              <div className="px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded text-[11px] font-bold text-amber-300">
                🎁 Global Free Plan is ON — everyone can watch free
              </div>
            )}

            {/* Plan selector pills */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase">Select VIP Plan</label>
              <div className="grid grid-cols-3 gap-2">
                {paidPlans.map(p => {
                  const disabled = planEnabled[p.key] === false;
                  const price = planPrices[p.key] ?? p.price;
                  const active = selectedPlan === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setSelectedPlan(p.key);
                        setVerifyMsg('');
                      }}
                      className={`p-2.5 rounded-lg border text-left transition-all ${
                        disabled
                          ? 'opacity-40 border-gray-800 bg-gray-900 cursor-not-allowed'
                          : active
                            ? 'border-green-500 bg-green-500/15 shadow-lg shadow-green-500/10'
                            : 'border-gray-800 bg-[#010318] hover:border-gray-600'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-white truncate">{p.name}</div>
                      <div className="text-xs font-black text-green-400 mt-0.5">
                        UGX {price.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-gray-400">{p.period}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {!user ? (
              <div className="p-4 rounded-lg bg-[#010318] border border-gray-800 text-center space-y-3">
                <AlertCircle className="w-6 h-6 text-amber-400 mx-auto" />
                <p className="text-xs text-gray-300">Please sign in first to pay and activate your VIP plan.</p>
                <button
                  type="button"
                  onClick={() => {
                    closePaymentModal();
                    navigate('/login');
                  }}
                  className="w-full py-2.5 rounded bg-green-500 hover:bg-green-600 text-white font-bold text-xs"
                >
                  Sign In to Pay
                </button>
              </div>
            ) : (
              <>
                {payMsg && (
                  <div className="p-3 bg-blue-950/60 border border-blue-500/40 rounded text-xs text-blue-200 leading-relaxed">
                    {payMsg}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase">Market / Country</label>
                  <select
                    value={country}
                    onChange={e => setCountry(e.target.value)}
                    className="w-full bg-[#010318] text-white text-sm rounded p-2.5 border border-gray-700 focus:outline-none focus:border-green-500"
                  >
                    {PAYMENT_MARKETS.map(m => (
                      <option key={m.code} value={m.code}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-green-400" />
                    <span>Mobile Money Number (MTN / Airtel)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={e => setPhoneNumber(e.target.value)}
                      placeholder="e.g. 0741793565"
                      className="flex-1 bg-[#010318] text-white text-sm rounded p-2.5 border border-gray-700 focus:outline-none focus:border-green-500"
                    />
                    <button
                      type="button"
                      onClick={handleSendMarzPrompt}
                      disabled={sendingStk || !phoneNumber.trim() || planEnabled[activeCfg.key] === false}
                      className="px-4 py-2 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded disabled:opacity-50 shrink-0"
                    >
                      {sendingStk ? 'Sending...' : `Pay UGX ${effectivePrice.toLocaleString()}`}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-gray-800">
                  <p className="text-[11px] text-gray-400">
                    Already paid? Paste your transaction reference below:
                  </p>
                  <input
                    type="text"
                    value={marzRef}
                    onChange={e => setMarzRef(e.target.value)}
                    placeholder="Transaction Reference / ID"
                    className="w-full bg-[#010318] text-white text-sm rounded p-2.5 border border-gray-700 focus:outline-none focus:border-green-500"
                  />
                </div>

                {verifyMsg && (
                  <div
                    className={`text-xs p-2.5 rounded font-semibold ${
                      verifyMsg.startsWith('✓')
                        ? 'bg-green-900/40 text-green-400 border border-green-500/30'
                        : 'bg-yellow-900/40 text-yellow-300 border border-yellow-500/30'
                    }`}
                  >
                    {verifyMsg}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleVerifyPayment}
                    disabled={verifying || !marzRef.trim()}
                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded transition-colors disabled:opacity-50"
                  >
                    {verifying ? 'Verifying...' : 'Verify & Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={closePaymentModal}
                    className="px-4 py-2.5 bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs rounded"
                  >
                    Close
                  </button>
                </div>

                <p className="text-[10px] text-gray-500 text-center">
                  Need help? WhatsApp:{' '}
                  <a href="https://wa.me/+256741793565" target="_blank" rel="noreferrer" className="text-green-400 font-bold">
                    0741793565
                  </a>
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </PaymentModalContext.Provider>
  );
};

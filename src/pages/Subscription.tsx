import React, { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { Subscription as SubscriptionType, SubscriptionPlan } from '../lib/movie-api-types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const PLAN_CONFIGS = [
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

const PAYMENT_MARKETS = [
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

export const Subscription: React.FC = () => {
  const { subscription, setSubscription, user, hasFreeAccess, freeForAll } = useAuth();
  const [initiating, setInitiating] = useState<string | null>(null);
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
    if (isSupabaseConfigured()) {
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
    }
  }, []);

  useEffect(() => {
    if (!marzRef.trim() || !initiating || !user) return;
    let active = true;
    const currentRef = marzRef.trim();
    const currentPlan = initiating as SubscriptionPlan;

    const activatePlan = async (source: string) => {
      if (!active) return;
      active = false;
      // Server already activated the subscription (verify/webhook insert the
      // DB row). Just refresh local state from Supabase instead of inserting
      // a duplicate client-side row.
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
      setInitiating(null);
      setVerifying(false);
    };

    // 1. WebSocket (Supabase Realtime) listener for instant payment/subscription approval
    const channel = isSupabaseConfigured()
      ? supabase
          .channel(`payment-ws-${currentRef}`)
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
                setVerifyMsg('⚠ Payment failed or was cancelled. Please try again.');
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'subscriptions',
              filter: `user_id=eq.${user.id}`,
            },
            payload => {
              const row = payload.new as { status?: string };
              if (row?.status === 'active') {
                activatePlan('WebSocket');
              }
            }
          )
          .subscribe()
      : null;

    // 2. Automatic background verification check every 5s until approved
    const interval = setInterval(async () => {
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
            await activatePlan('Auto-Verified');
          }
        }
      } catch {
        /* ignore transient network errors during background check */
      }
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
      if (channel) supabase.removeChannel(channel);
    };
  }, [marzRef, initiating, user]);

  const isExpired = !subscription || subscription.status !== 'active' || new Date(subscription.expires_at) < new Date();

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    if (!user) {
      setPayMsg('Please log in first to subscribe.');
      return;
    }
    if (plan === 'free') {
      // Free plan: no payment, safe to set locally (server ignores non-free self-grants).
      setSubscription({
        id: 'sub-free',
        user_id: user.id,
        plan: 'free',
        status: 'active',
        amount: 0,
        currency: 'UGX',
        starts_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 365 * 10 * 24 * 3600 * 1000).toISOString(),
        created_at: new Date().toISOString(),
      });
      setPayMsg('✓ You are now on the Free plan.');
      return;
    }
    if (planEnabled[plan] === false) {
      setPayMsg('This plan is currently disabled by the administrator.');
      return;
    }

    const cfg = PLAN_CONFIGS.find(p => p.key === plan);
    if (!cfg) return;
    const effectivePrice = planPrices[plan] ?? cfg.price;

    setInitiating(plan);
    setVerifyMsg('');
    setPayMsg(`Enter your MTN or Airtel Mobile Money number to pay UGX ${effectivePrice.toLocaleString()} for ${cfg.name}.`);
  };

  const handleSendMarzPrompt = async () => {
    if (!user || !initiating || !phoneNumber.trim()) return;
    setSendingStk(true);
    setVerifyMsg('');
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
          plan: initiating,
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
    if (!marzRef.trim() || !initiating || !user) return;
    setVerifying(true);
    setVerifyMsg('Verifying transaction...');

    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: marzRef.trim(),
          userId: user.id,
          plan: initiating,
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
        setVerifyMsg(`✓ Subscription activated! Your ${initiating} plan is now active.`);
        setMarzRef('');
        setInitiating(null);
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

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-10 space-y-10">
      {/* Header */}
      <div className="text-center max-w-xl mx-auto space-y-3">
        <span className="px-3 py-1 rounded text-xs font-bold bg-green-500/20 text-green-400 border border-green-500/30">
          UGX Currency • Mobile Money
        </span>
        <h1 className="text-2xl sm:text-4xl font-black text-white">
          EliteWatch VIP Subscription
        </h1>
        <p className="text-xs text-gray-400">
          Pay with MTN Mobile Money or Airtel Money to stream full Ugandan translated movies.
        </p>

        {subscription && !isExpired && (
          <div className="inline-block px-4 py-2 bg-green-500/10 border border-green-500/40 rounded-full text-xs font-bold text-green-300">
            ✓ Active Plan: {subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1)} —
            expires {new Date(subscription.expires_at).toLocaleDateString()}
          </div>
        )}
        {hasFreeAccess && (
          <div className="inline-block px-4 py-2 bg-amber-500/10 border border-amber-500/40 rounded-full text-xs font-bold text-amber-300">
            {freeForAll && !user?.free_access ? '🎁 Free Access is ON for everyone right now' : '🎁 Free Access granted by Admin'}
          </div>
        )}
      </div>

      {payMsg && (
        <div className="p-4 bg-blue-950/60 border border-blue-500/40 rounded text-xs text-blue-200 max-w-xl mx-auto leading-relaxed">
          {payMsg}
        </div>
      )}

      {/* Mobile Money checkout & verification form */}
      {initiating && initiating !== 'free' && (
        <div className="max-w-md mx-auto p-5 bg-[#060817] border border-green-500/40 rounded space-y-4">
          <h3 className="text-sm font-bold text-white">Mobile Money Checkout ({initiating.toUpperCase()})</h3>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-400 uppercase">Market / Country</label>
            <select
              value={country}
              onChange={e => setCountry(e.target.value)}
              className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
            >
              {PAYMENT_MARKETS.map(m => (
                <option key={m.code} value={m.code}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-400 uppercase">Mobile Money Number (MTN / Airtel)</label>
            <div className="flex gap-2">
              <input
                type="tel"
                value={phoneNumber}
                onChange={e => setPhoneNumber(e.target.value)}
                placeholder="e.g. 0741793565"
                className="flex-1 bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
              />
              <button
                onClick={handleSendMarzPrompt}
                disabled={sendingStk || !phoneNumber.trim()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded disabled:opacity-50"
              >
                {sendingStk ? 'Sending...' : 'Pay Now'}
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-gray-800">
            <p className="text-xs text-gray-400">
              Already paid? Paste your transaction reference below:
            </p>
            <input
              type="text"
              value={marzRef}
              onChange={e => setMarzRef(e.target.value)}
              placeholder="Transaction Reference / ID"
              className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
            />
          </div>

          {verifyMsg && (
            <div className={`text-xs p-2.5 rounded font-semibold ${verifyMsg.startsWith('✓') ? 'bg-green-900/40 text-green-400 border border-green-500/30' : 'bg-yellow-900/40 text-yellow-300 border border-yellow-500/30'}`}>
              {verifyMsg}
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={handleVerifyPayment}
              disabled={verifying || !marzRef.trim()}
              className="flex-1 py-2.5 bg-green-500 hover:bg-green-600 text-white font-bold text-xs rounded transition-colors disabled:opacity-50"
            >
              {verifying ? 'Verifying...' : 'Verify & Activate'}
            </button>
            <button
              onClick={() => { setInitiating(null); setPayMsg(''); setVerifyMsg(''); }}
              className="px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold text-xs rounded"
            >
              Cancel
            </button>
          </div>
          <p className="text-[10px] text-gray-500 text-center">
            Having trouble? Contact us on WhatsApp: <a href="https://wa.me/+256741793565" className="text-green-400">0741793565</a>
          </p>
        </div>
      )}

      {/* Plan cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {PLAN_CONFIGS.map(p => {
          const isCurrent = subscription?.plan === p.key && !isExpired;
          const isDisabledByAdmin = p.key !== 'free' && planEnabled[p.key] === false;
          const effectivePrice = p.key === 'free' ? 0 : (planPrices[p.key] ?? p.price);

          return (
            <div
              key={p.key}
              className={`p-6 rounded bg-[#060817] border flex flex-col justify-between relative ${isDisabledByAdmin ? 'opacity-60 border-gray-800' : p.popular ? 'border-green-500 shadow-xl shadow-green-500/10' : p.color}`}
            >
              {p.popular && !isDisabledByAdmin && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-[10px] font-bold bg-green-500 text-white uppercase tracking-wide">
                  Most Popular
                </span>
              )}
              {isDisabledByAdmin && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white uppercase tracking-wide">
                  Disabled
                </span>
              )}
              <div>
                <div className="mb-4">
                  <h3 className="font-bold text-white text-base">{p.name}</h3>
                  <div className="mt-2">
                    <span className="text-2xl font-black text-white">
                      {effectivePrice === 0 ? 'Free' : `UGX ${effectivePrice.toLocaleString()}`}
                    </span>
                    <span className="text-xs text-gray-400 ml-1">/{p.period}</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-gray-300">
                  {p.features.map(feat => (
                    <li key={feat} className="flex items-start space-x-2">
                      <span className="text-green-400 font-bold mt-0.5">✓</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-800">
                <button
                  onClick={() => handleSubscribe(p.key)}
                  disabled={isCurrent || !!initiating || isDisabledByAdmin}
                  className={`w-full py-2.5 rounded font-bold text-xs uppercase tracking-wider transition-colors ${isCurrent || isDisabledByAdmin ? 'bg-gray-800 text-gray-500 cursor-not-allowed' : p.btnClass} disabled:opacity-50`}
                >
                  {isDisabledByAdmin ? 'Unavailable' : isCurrent ? '✓ Current Plan' : `Get ${p.name}`}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* How to pay instructions */}
      <div className="max-w-2xl mx-auto p-5 bg-[#060817] border border-gray-800 rounded text-xs text-gray-300 space-y-3">
        <h3 className="font-bold text-white text-sm">How to Pay with Mobile Money</h3>
        <ol className="list-decimal list-inside space-y-2 leading-relaxed">
          <li>Click the plan you want above and enter your Mobile Money number.</li>
          <li>Click <strong>Pay Now</strong> to receive a Mobile Money PIN prompt on your phone.</li>
          <li>Approve the payment using MTN Mobile Money or Airtel Money.</li>
          <li>Your VIP plan activates automatically once confirmed (or click <strong>Verify &amp; Activate</strong>).</li>
        </ol>
        <div className="pt-2 border-t border-gray-800">
          <p>Need help? Contact us on WhatsApp: <a href="https://wa.me/+256741793565" target="_blank" rel="noreferrer" className="text-green-400 font-bold">0741793565</a></p>
        </div>
      </div>
    </div>
  );
};

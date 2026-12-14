import React, { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { SubscriptionPlan } from '../lib/movie-api-types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { PLAN_CONFIGS, usePaymentModal } from '../components/payment/PaymentModal';

export const Subscription: React.FC = () => {
  const { subscription, setSubscription, user, hasFreeAccess } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const [payMsg, setPayMsg] = useState('');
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

  const isExpired = !subscription || subscription.status !== 'active' || new Date(subscription.expires_at) < new Date();

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    if (!user) {
      openPaymentModal(plan);
      return;
    }
    if (plan === 'free') {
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

    openPaymentModal(plan);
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
            🎁 Global Free Plan is ON — everyone can watch free
          </div>
        )}
      </div>

      {payMsg && (
        <div className="p-4 bg-blue-950/60 border border-blue-500/40 rounded text-xs text-blue-200 max-w-xl mx-auto leading-relaxed">
          {payMsg}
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
                  disabled={isCurrent || isDisabledByAdmin}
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
          <li>Click the plan you want above to open the Mobile Money payment popup.</li>
          <li>Enter your Mobile Money number and tap <strong>Pay</strong> to receive a PIN prompt on your phone.</li>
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

import React, { useState } from 'react';
import { useAuth } from '../lib/auth';

export const Subscription: React.FC = () => {
  const { subscription, updateSubscription } = useAuth();
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  const plans = [
    {
      id: 'free',
      name: 'Free Standard',
      price: '0 UGX',
      period: 'forever',
      features: [
        'Browse all movie metadata',
        'Search VJ catalog',
        'Official trailers access',
        'Watchlist bookmarking',
      ],
      current: subscription?.plan === 'free',
    },
    {
      id: 'premium_monthly',
      name: 'VIP Premium Monthly',
      price: '25,000 UGX',
      period: 'per month',
      popular: true,
      features: [
        'All VJ translations (Junior, Emmy, Jingo, Uncle T)',
        'Full HD 1080p stream streaming',
        'Watch History & sync',
        'Ad-free uninterrupted streaming',
      ],
      current: subscription?.plan === 'premium_monthly',
    },
    {
      id: 'premium_yearly',
      name: 'VIP Annual Pass',
      price: '240,000 UGX',
      period: 'per year',
      discount: 'Save 20%',
      features: [
        'Everything in Monthly VIP',
        '2 Months Free discount',
        'VIP community support',
      ],
      current: subscription?.plan === 'premium_yearly',
    },
  ];

  const handleSubscribe = async (planKey: 'free' | 'premium_monthly' | 'premium_yearly') => {
    await updateSubscription(planKey);
    setPaymentSuccess(true);
    setTimeout(() => setPaymentSuccess(false), 5000);
  };

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-10 space-y-8">
      <div className="text-center max-w-xl mx-auto space-y-2">
        <span className="px-3 py-1 rounded text-xs font-bold bg-green-500/20 text-green-400 border border-green-500/30">
          UGX Currency Support
        </span>
        <h1 className="text-2xl sm:text-4xl font-black text-white">
          VIP Streaming Subscription
        </h1>
        <p className="text-xs text-gray-400">
          Upgrade with MTN Mobile Money or Airtel Money to stream full Ugandan translated movies.
        </p>
      </div>

      {paymentSuccess && (
        <div className="p-3 bg-green-950/60 border border-green-500 text-center text-xs text-green-300 rounded max-w-md mx-auto">
          ✓ VIP Subscription activated successfully in UGX!
        </div>
      )}

      {/* Subscription cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((p) => (
          <div
            key={p.id}
            className={`p-6 rounded-sm bg-[#060817] border flex flex-col justify-between ${
              p.popular ? 'border-green-500 shadow-xl' : 'border-gray-800'
            }`}
          >
            <div>
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-bold text-white text-base">{p.name}</h3>
                {p.popular && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-500 text-white uppercase">
                    Popular
                  </span>
                )}
              </div>

              <div className="mb-6">
                <span className="text-2xl font-black text-white">{p.price}</span>
                <span className="text-xs text-gray-400 ml-1">/{p.period}</span>
              </div>

              <ul className="space-y-2 text-xs text-gray-300">
                {p.features.map((feat) => (
                  <li key={feat} className="flex items-start space-x-2">
                    <span className="text-green-400 font-bold">✓</span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-4 border-t border-gray-800">
              <button
                onClick={() => handleSubscribe(p.id as any)}
                disabled={p.current}
                className={`w-full py-2.5 rounded-sm font-bold text-xs uppercase tracking-wider transition-colors ${
                  p.current
                    ? 'bg-gray-800 text-gray-500 cursor-default'
                    : p.popular
                    ? 'bg-green-500 hover:bg-green-600 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {p.current ? 'Current Plan' : 'Select Plan'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

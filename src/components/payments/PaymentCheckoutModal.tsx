import React, { useState } from 'react';
import { CreditCard, Lock, ShieldCheck, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';

interface PaymentCheckoutModalProps {
  open: boolean;
  applicationId: number;
  applicationCode: string;
  amount: number;
  validity?: string;
  category?: string;
  onClose: () => void;
  onSuccess: () => void;
}

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function PaymentCheckoutModal({
  open,
  applicationId,
  applicationCode,
  amount,
  validity,
  category,
  onClose,
  onSuccess,
}: PaymentCheckoutModalProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [sandboxOrder, setSandboxOrder] = useState<{
    orderId: string;
    amountPaise: number;
    validity?: string;
    category?: string;
    fullName: string;
    email: string;
  } | null>(null);

  const displayValidity = sandboxOrder?.validity || validity;
  const displayCategory = sandboxOrder?.category || category;
  const passPlanTitle = displayValidity ? `${displayValidity} Pass` : 'Bus Pass';

  if (!open) return null;

  const initiateOrder = async () => {
    setLoading(true);
    try {
      const res = await api.post('/payments/create-order', { applicationId });
      const { order, application } = res.data;

      if (order.isExternalGateway) {
        const scriptLoaded = await loadRazorpayScript();
        if (!scriptLoaded || !window.Razorpay) {
          showToast('Gateway error', 'Unable to load Razorpay Checkout script.', 'error');
          setLoading(false);
          return;
        }

        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amountPaise,
          currency: order.currency,
          name: 'TN Digital Pass',
          description: `Bus Pass Fee (${application.applicationCode})`,
          order_id: order.orderId,
          prefill: {
            name: application.fullName,
            email: application.email,
            contact: application.phone,
          },
          theme: { color: '#0B1F3A' },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              await api.post('/payments/verify', response);
              showToast('Payment Verified', 'Your bus pass fee payment has been confirmed.', 'success');
              onSuccess();
            } catch (err: any) {
              showToast('Verification failed', err?.response?.data?.error || 'Signature mismatch.', 'error');
            }
          },
        });
        rzp.open();
        setLoading(false);
      } else {
        setSandboxOrder({
          orderId: order.orderId,
          amountPaise: order.amountPaise,
          validity: application.validity || validity,
          category: application.category || category,
          fullName: application.fullName,
          email: application.email,
        });
        setLoading(false);
      }
    } catch (err: any) {
      showToast('Order creation failed', err?.response?.data?.error || 'Could not initiate payment.', 'error');
      setLoading(false);
    }
  };

  const handleSandboxDecision = async (outcome: 'success' | 'failed') => {
    if (!sandboxOrder) return;
    setLoading(true);
    try {
      const res = await api.post('/payments/sandbox-authorize', {
        orderId: sandboxOrder.orderId,
        outcome,
      });
      showToast('Payment Confirmed', res.data.message, 'success');
      setSandboxOrder(null);
      onSuccess();
    } catch (err: any) {
      showToast('Payment Failed', err?.response?.data?.error || 'Transaction declined.', 'error');
      setSandboxOrder(null);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full overflow-hidden">
        <div className="bg-[#0B1F3A] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-cyan-300" />
            <div>
              <h3 className="text-base font-semibold">Razorpay Payment Checkout</h3>
              <p className="text-xs text-slate-300 font-mono">{applicationCode}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close payment modal" className="text-slate-300 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">
                {passPlanTitle}
                {displayCategory ? ` · ${displayCategory}` : ''}
              </div>
              <div className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                ₹{amount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Payable Pass Fee</div>
            </div>
            <div className="text-right text-xs text-slate-500">
              <div>INR · Test Mode</div>
              <div className="text-emerald-700 font-medium mt-0.5 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>HMAC Verified</span>
              </div>
            </div>
          </div>

          {!sandboxOrder ? (
            <div className="mt-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                TN Digital Pass never collects or stores card numbers, CVV, or UPI PINs. Orders are created and cryptographically verified on the server.
              </p>
              <button
                type="button"
                onClick={initiateOrder}
                disabled={loading}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
              >
                {loading ? 'Creating Order...' : `Proceed to Pay ₹${amount}`}
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Razorpay Test Sandbox Mode</span>
                </div>
                <p className="mt-1 leading-relaxed">
                  Live Razorpay Test API keys are not set in <span className="font-mono">.env</span>. Confirm below to test backend HMAC-SHA256 signature verification for order <span className="font-mono font-semibold">{sandboxOrder.orderId}</span>.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSandboxDecision('failed')}
                  disabled={loading}
                  className="py-2.5 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg"
                >
                  Simulate Failed
                </button>
                <button
                  type="button"
                  onClick={() => handleSandboxDecision('success')}
                  disabled={loading}
                  className="py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  {loading ? 'Verifying...' : 'Authorize Test Payment'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

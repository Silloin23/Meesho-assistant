export const PLANS = {
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Pro Monthly',
    amountInr: '1.00',
    amountPaise: 100,
    currency: 'INR',
    durationDays: 1
  },
  pro_yearly: {
    id: 'pro_yearly',
    name: 'Pro Yearly',
    amountInr: '1499.00',
    amountPaise: 149900,
    currency: 'INR',
    durationDays: 365
  }
};

export function getPlan(planId) {
  return PLANS[planId] || null;
}

export const PENDING_PAYMENT_STATUSES = ['payment_pending', 'payment_expire'] as const;

export type BillingCycle = '6month' | 'yearly';
export type StoredBillingCycle = BillingCycle | 'monthly';
export type AccessStatus =
  | 'active'
  | 'trial'
  | 'payment_pending'
  | 'payment_expire'
  | 'login_blocked'
  | 'expired';

export const STARTER_AMOUNT = 5000;
export const GROWTH_AMOUNT = 10000;
export const LEGACY_MONTHLY_AMOUNT = 1000;
export const PRO_MONTHLY_AMOUNT = LEGACY_MONTHLY_AMOUNT;
export const PRO_YEARLY_AMOUNT = GROWTH_AMOUNT;
export const MAX_TRIAL_EXTENSION_DAYS = 7;

export const PAID_PLAN_OPTIONS: {
  id: 'starter' | 'growth';
  name: string;
  durationLabel: string;
  cycle: BillingCycle;
  months: number;
  amount: number;
  badge?: string;
}[] = [
  {
    id: 'starter',
    name: 'Starter',
    durationLabel: '6 Months',
    cycle: '6month',
    months: 6,
    amount: STARTER_AMOUNT,
    badge: 'Popular',
  },
  {
    id: 'growth',
    name: 'Growth',
    durationLabel: '12 Months',
    cycle: 'yearly',
    months: 12,
    amount: GROWTH_AMOUNT,
    badge: 'Recommended',
  },
];

export function isTrialSubscription(plan?: string, status?: string): boolean {
  const subPlan = (plan || 'trial').toLowerCase();
  const subStatus = (status || '').toLowerCase();
  if (isPaidPlan(subPlan)) return false;
  return subPlan === 'trial' || subStatus === 'trial' || subStatus === 'in_trial';
}

export const ACCESS_STATUS_LABELS: Record<AccessStatus, string> = {
  active: 'Active',
  trial: 'Trial',
  payment_pending: 'Payment Pending',
  payment_expire: 'Payment Expired',
  login_blocked: 'Login Blocked',
  expired: 'Expired',
};

export function isPaidPlan(plan?: string): boolean {
  const subPlan = (plan || '').toLowerCase();
  return subPlan === 'pro' || subPlan === 'starter' || subPlan === 'growth' || subPlan === 'enterprise';
}

export function normalizeBillingCycle(value?: string | null): BillingCycle | 'monthly' | null {
  const cycle = (value || '').toLowerCase().replace(/[\s_-]/g, '');
  if (cycle === '6month' || cycle === '6months' || cycle === 'starter' || cycle === 'semiannual') {
    return '6month';
  }
  if (cycle === 'yearly' || cycle === 'annual' || cycle === '12month' || cycle === '12months' || cycle === 'growth') {
    return 'yearly';
  }
  if (cycle === 'monthly' || cycle === 'month') {
    return 'monthly';
  }
  return null;
}

export function resolvePaidPlan(input: {
  plan?: string;
  billingCycle?: string | null;
  amount?: number | null;
}): { id: 'trial' | 'starter' | 'growth' | 'legacy_monthly' | 'paid'; name: string; durationLabel: string } {
  const plan = (input.plan || 'trial').toLowerCase();
  if (!isPaidPlan(plan) && plan !== 'pro') {
    return { id: 'trial', name: 'Trial', durationLabel: '' };
  }

  const cycle = normalizeBillingCycle(input.billingCycle);
  const amount = Number(input.amount || 0);

  if (plan === 'starter' || cycle === '6month' || amount === STARTER_AMOUNT) {
    return { id: 'starter', name: 'Starter', durationLabel: '6 Months' };
  }
  if (plan === 'growth' || cycle === 'yearly' || amount === GROWTH_AMOUNT) {
    return { id: 'growth', name: 'Growth', durationLabel: '12 Months' };
  }
  if (cycle === 'monthly' || amount === LEGACY_MONTHLY_AMOUNT) {
    return { id: 'legacy_monthly', name: 'Pro', durationLabel: 'Monthly' };
  }
  return { id: 'paid', name: 'Paid', durationLabel: '' };
}

export function getPaidPlanOption(cycle: BillingCycle) {
  return PAID_PLAN_OPTIONS.find((opt) => opt.cycle === cycle) || PAID_PLAN_OPTIONS[0];
}

export function getCycleDays(billingCycle: BillingCycle | 'monthly'): number {
  if (billingCycle === 'yearly') return 365;
  if (billingCycle === '6month') return 182;
  return 30;
}

export function getPlanAmount(billingCycle: BillingCycle): number {
  return billingCycle === 'yearly' ? GROWTH_AMOUNT : STARTER_AMOUNT;
}

export function getPlanMonths(billingCycle: BillingCycle): number {
  return billingCycle === 'yearly' ? 12 : 6;
}

export function daysBetween(start: Date, end: Date): number {
  return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getTime());
  const day = next.getDate();
  next.setMonth(next.getMonth() + months);
  if (next.getDate() < day) {
    next.setDate(0);
  }
  return next;
}

export function computeNextCycleEnd(billingCycleEnd: Date, cycleDays: number, now: Date): Date {
  if (now <= billingCycleEnd) {
    return addDays(billingCycleEnd, cycleDays);
  }
  return addDays(now, cycleDays);
}

export function computeNextCycleStart(billingCycleEnd: Date, now: Date): Date {
  return now <= billingCycleEnd ? billingCycleEnd : now;
}

export function getAccessStatus(input: {
  userStatus?: string;
  subPlan?: string;
  subStatus?: string;
  expiresAt?: Date | string | null;
  now?: Date;
}): AccessStatus {
  const now = input.now ?? new Date();
  const userStatus = (input.userStatus || '').toLowerCase();
  const subStatus = (input.subStatus || 'active').toLowerCase();
  const subPlan = (input.subPlan || 'trial').toLowerCase();

  if (
    userStatus === 'suspended' ||
    userStatus === 'blocked' ||
    subStatus === 'login_blocked'
  ) {
    return 'login_blocked';
  }

  if (subStatus === 'payment_pending') {
    return 'payment_pending';
  }

  if (subStatus === 'payment_expire') {
    return 'payment_expire';
  }

  const expiryDate = input.expiresAt ? new Date(input.expiresAt) : null;
  const isExpired = expiryDate ? expiryDate < now : false;
  if (isExpired || subStatus === 'expired') {
    return 'expired';
  }

  if (subPlan === 'trial' || subStatus === 'trial' || subStatus === 'in_trial') {
    return 'trial';
  }

  return 'active';
}

export function isPendingPaymentStatus(status?: string): boolean {
  const subStatus = (status || '').toLowerCase();
  return (
    PENDING_PAYMENT_STATUSES.includes(subStatus as (typeof PENDING_PAYMENT_STATUSES)[number]) ||
    subStatus === 'pending'
  );
}

export type SubscriptionRecord = {
  _id?: unknown;
  status?: string;
  plan?: string;
  created_at?: Date | string;
  expiry_date?: Date | string | null;
  billing_cycle_end?: Date | string | null;
};

function getSubscriptionExpiry(sub: SubscriptionRecord): Date | null {
  const raw = sub.expiry_date || sub.billing_cycle_end;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isCurrentAccessStatus(status?: string): boolean {
  const subStatus = (status || '').toLowerCase();
  return subStatus === 'active' || subStatus === 'in_trial' || subStatus === 'trial';
}

function isUnexpiredSubscription(sub: SubscriptionRecord, now: Date): boolean {
  const expiry = getSubscriptionExpiry(sub);
  return !!expiry && expiry > now;
}

export function getEffectiveSubscription<T extends SubscriptionRecord>(
  subs: T[],
  now: Date = new Date()
): T | undefined {
  if (!subs.length) return undefined;

  const sorted = [...subs].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  const current = sorted.filter(
    (sub) => isCurrentAccessStatus(sub.status) && isUnexpiredSubscription(sub, now)
  );

  return (
    current.find((s) => isPaidPlan(s.plan)) ||
    current[0] ||
    sorted.find((s) => isPendingPaymentStatus(s.status)) ||
    sorted.find((s) => (s.status || '').toLowerCase() !== 'cancelled') ||
    sorted[0]
  );
}

export function isUserBlocked(userStatus?: string, subStatus?: string): boolean {
  const userStatusLower = (userStatus || '').toLowerCase();
  const subStatusLower = (subStatus || '').toLowerCase();
  return (
    userStatusLower === 'suspended' ||
    userStatusLower === 'blocked' ||
    subStatusLower === 'login_blocked'
  );
}

export function isSubscriptionExpired(
  expiresAt?: Date | string | null,
  subStatus?: string,
  now: Date = new Date()
): boolean {
  const subStatusLower = (subStatus || '').toLowerCase();
  if (subStatusLower === 'expired') return true;
  if (!expiresAt) return false;
  return new Date(expiresAt) < now;
}

export function canDeleteMerchant(input: {
  role?: string;
  userStatus?: string;
  subStatus?: string;
  subPlan?: string;
  expiresAt?: Date | string | null;
  lastActivity?: Date | string | null;
  createdAt?: Date | string | null;
  now?: Date;
}): boolean {
  if (input.role === 'admin') return false;

  // Login Blocked / Suspended merchants can always be deleted
  if (isUserBlocked(input.userStatus, input.subStatus)) {
    return true;
  }

  const now = input.now ?? new Date();
  const reference = input.lastActivity || input.createdAt;
  if (!reference) return false;

  const refDate = new Date(reference);
  if (isNaN(refDate.getTime())) return false;

  const daysSinceActivity = Math.floor(
    (now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)
  );

  const subPlan = (input.subPlan || 'trial').toLowerCase();
  const subStatus = (input.subStatus || '').toLowerCase();

  const isExpired = isSubscriptionExpired(input.expiresAt, input.subStatus, now);
  const isTrial = subPlan === 'trial' || subStatus === 'trial' || subStatus === 'in_trial';

  // Expired Trial plan with > 7 days of inactivity
  if (isTrial && isExpired && daysSinceActivity > 7) {
    return true;
  }

  // Expired account with > 60 days of inactivity
  if (isExpired && daysSinceActivity > 60) {
    return true;
  }

  return false;
}

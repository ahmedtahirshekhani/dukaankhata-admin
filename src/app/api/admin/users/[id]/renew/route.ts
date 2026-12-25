import { NextResponse } from 'next/server';
import { getDatabase, COLLECTIONS, toObjectId } from '@/lib/db/mongodb';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import {
  addMonths,
  getPaidPlanOption,
  getPlanAmount,
  getPlanMonths,
  isPaidPlan,
  normalizeBillingCycle,
  type BillingCycle,
} from '@/lib/subscriptions';
import { formatDisplayDate } from '@/lib/format-date';
import {
  buildSourceSubscriptionFilter,
  cancelSupersededSourceSubscriptions,
  listSourceSubscriptions,
  pickSourceSubscriptionForUpdate,
} from '@/lib/admin/source-subscriptions';
import { ObjectId } from 'mongodb';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('dukaankhata_token')?.value;
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const db = await getDatabase();
    const { id } = await params;

    let billingCycle: BillingCycle = '6month';

    try {
      const body = await request.json();
      const requested = normalizeBillingCycle(body.billingCycle || body.plan);
      if (requested === '6month' || requested === 'yearly') {
        billingCycle = requested;
      } else if (body.billingCycle || body.plan) {
        return NextResponse.json(
          { error: 'Choose Starter (6 Months) or Growth (12 Months).' },
          { status: 400 }
        );
      }
    } catch {
      // body optional
    }

    let userObjectId: ObjectId;
    try {
      userObjectId = toObjectId(id);
    } catch {
      return NextResponse.json({ error: 'Invalid user ID format' }, { status: 400 });
    }

    const user = await db.collection(COLLECTIONS.CURRENT_USERS).findOne({ _id: userObjectId });
    if (!user) {
      return NextResponse.json({ error: 'Merchant user not found in database' }, { status: 404 });
    }

    const now = new Date();
    const months = getPlanMonths(billingCycle);
    const amount = getPlanAmount(billingCycle);
    const planOption = getPaidPlanOption(billingCycle);

    const currentExpiry = user.subscription?.expiresAt
      ? new Date(user.subscription.expiresAt)
      : null;

    const baseDate =
      currentExpiry && currentExpiry > now ? currentExpiry : now;
    const newEnd = addMonths(baseDate, months);

    const subscriptionUpdate = {
      'subscription.plan': 'pro',
      'subscription.status': 'active',
      'subscription.expiresAt': newEnd,
      'subscription.amount': amount,
      'subscription.billingCycle': billingCycle,
      status: 'active',
      updatedAt: now,
    };

    await db.collection(COLLECTIONS.CURRENT_USERS).updateOne(
      { _id: userObjectId },
      { $set: subscriptionUpdate }
    );

    try {
      const { getSourceDatabase, SOURCE_COLLECTIONS } = await import('@/lib/db/source-mongodb');
      const sourceDb = await getSourceDatabase();
      const rawOrigId = user.originalUserId || user._id;

      let origObjectId: ObjectId | null = null;
      try {
        origObjectId = toObjectId(rawOrigId);
      } catch {
        origObjectId = null;
      }

      const subMatchFilter = buildSourceSubscriptionFilter({
        originalUserId: user.originalUserId,
        fallbackId: user._id,
        email: user.email,
      });
      const sourceSubscriptions = await listSourceSubscriptions(subMatchFilter);
      const targetSub = pickSourceSubscriptionForUpdate(sourceSubscriptions, now);
      const paidUpdate = {
        user_id: origObjectId || rawOrigId,
        email: user.email,
        plan: 'pro',
        status: 'active',
        amount: amount,
        billing_cycle: billingCycle,
        expiry_date: newEnd,
        billing_cycle_start: now,
        billing_cycle_end: newEnd,
        activated_date: now,
        next_billing_date: newEnd,
        updated_at: now,
      };

      let keptId: ObjectId | string | null = targetSub?._id || null;
      if (targetSub?._id) {
        await sourceDb.collection(SOURCE_COLLECTIONS.SUBSCRIPTIONS).updateOne(
          { _id: targetSub._id },
          { $set: paidUpdate }
        );
      } else {
        const insertResult = await sourceDb.collection(SOURCE_COLLECTIONS.SUBSCRIPTIONS).insertOne({
          ...paidUpdate,
          created_at: now,
        });
        keptId = insertResult.insertedId;
      }

      await cancelSupersededSourceSubscriptions({
        filter: subMatchFilter,
        keepId: keptId,
        reason: 'Superseded by paid plan activation',
        now,
      });

      const userMatchConditions: Record<string, unknown>[] = [];
      if (origObjectId) {
        userMatchConditions.push({ _id: origObjectId });
      }
      if (user.email) {
        userMatchConditions.push({ email: user.email });
      }

      if (userMatchConditions.length > 0) {
        await sourceDb.collection(SOURCE_COLLECTIONS.USERS).updateOne(
          { $or: userMatchConditions },
          {
            $set: {
              status: 'active',
              isDeleted: false,
              updated_at: now,
            },
          }
        );
      }
    } catch (sourceErr) {
      console.warn('Could not sync renewal to source DB:', sourceErr);
    }

    const alreadyPaid = isPaidPlan(user.subscription?.plan);
    const message = `${planOption.name} (${planOption.durationLabel}) ${
      alreadyPaid ? 'renewed' : 'activated'
    } for ${user.name} until ${formatDisplayDate(newEnd)}`;

    return NextResponse.json({
      success: true,
      message,
      subscription: {
        plan: 'pro',
        status: 'active',
        expiresAt: newEnd,
        amount,
        billingCycle,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Subscription renewal error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

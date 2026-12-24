import { NextResponse } from 'next/server';
import { getDatabase, COLLECTIONS, toObjectId } from '@/lib/db/mongodb';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { addDays, isTrialSubscription, MAX_TRIAL_EXTENSION_DAYS } from '@/lib/subscriptions';
import { formatDisplayDate } from '@/lib/format-date';
import { ObjectId } from 'mongodb';

async function checkAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('dukaankhata_token')?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await checkAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { id } = await params;
    let userObjectId: ObjectId;
    try {
      userObjectId = toObjectId(id);
    } catch {
      return NextResponse.json({ error: 'Invalid user ID format' }, { status: 400 });
    }

    let days = 0;
    try {
      const body = await request.json();
      days = Number(body?.days);
    } catch {
      days = 0;
    }

    if (!Number.isInteger(days) || days < 1 || days > MAX_TRIAL_EXTENSION_DAYS) {
      return NextResponse.json(
        { error: `Trial can be extended by 1 to ${MAX_TRIAL_EXTENSION_DAYS} days.` },
        { status: 400 }
      );
    }

    const db = await getDatabase();
    const user = await db.collection(COLLECTIONS.CURRENT_USERS).findOne({ _id: userObjectId });
    if (!user) {
      return NextResponse.json({ error: 'Merchant user not found in database' }, { status: 404 });
    }

    if (user.role === 'admin') {
      return NextResponse.json({ error: 'Admin accounts cannot receive a trial extension.' }, { status: 400 });
    }

    if (!isTrialSubscription(user.subscription?.plan, user.subscription?.status)) {
      return NextResponse.json(
        { error: 'Trial can only be extended for merchants on the trial plan.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const currentExpiry = user.subscription?.expiresAt
      ? new Date(user.subscription.expiresAt)
      : null;
    const baseDate =
      currentExpiry && !Number.isNaN(currentExpiry.getTime()) && currentExpiry > now
        ? currentExpiry
        : now;
    const newEnd = addDays(baseDate, days);

    await db.collection(COLLECTIONS.CURRENT_USERS).updateOne(
      { _id: userObjectId },
      {
        $set: {
          'subscription.plan': 'trial',
          'subscription.status': 'in_trial',
          'subscription.expiresAt': newEnd,
          updatedAt: now,
        },
      }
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

      const idFilterConditions: Record<string, unknown>[] = [];
      if (origObjectId) {
        idFilterConditions.push({ user_id: origObjectId });
        idFilterConditions.push({ user_id: origObjectId.toString() });
      } else if (rawOrigId) {
        idFilterConditions.push({ user_id: rawOrigId.toString() });
      }
      if (user.email) {
        idFilterConditions.push({ email: user.email });
      }

      const subMatchFilter =
        idFilterConditions.length > 0 ? { $or: idFilterConditions } : { email: user.email };

      await sourceDb.collection(SOURCE_COLLECTIONS.SUBSCRIPTIONS).updateOne(
        subMatchFilter,
        {
          $set: {
            user_id: origObjectId || rawOrigId,
            email: user.email,
            plan: 'trial',
            status: 'in_trial',
            expiry_date: newEnd,
            billing_cycle_end: newEnd,
            next_billing_date: newEnd,
            updated_at: now,
          },
          $setOnInsert: {
            created_at: now,
          },
        },
        { upsert: true }
      );
    } catch (sourceErr) {
      console.warn('Could not sync trial extension to source DB:', sourceErr);
    }

    const message = `Trial extended by ${days} day${days === 1 ? '' : 's'} for ${user.name} until ${formatDisplayDate(newEnd)}`;

    return NextResponse.json({
      success: true,
      message,
      subscription: {
        plan: 'trial',
        status: 'in_trial',
        expiresAt: newEnd,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Trial extension error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

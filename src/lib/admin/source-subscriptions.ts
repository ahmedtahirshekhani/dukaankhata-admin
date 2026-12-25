import { ObjectId } from 'mongodb';
import { getSourceDatabase, SOURCE_COLLECTIONS } from '@/lib/db/source-mongodb';
import { toObjectId } from '@/lib/db/mongodb';
import { getEffectiveSubscription, type SubscriptionRecord } from '@/lib/subscriptions';

type SourceSubscription = SubscriptionRecord & { _id: ObjectId };

export function buildSourceSubscriptionFilter(input: {
  originalUserId?: unknown;
  fallbackId?: unknown;
  email?: string | null;
}): Record<string, unknown> {
  const rawOrigId = input.originalUserId || input.fallbackId;
  let origObjectId: ObjectId | null = null;
  try {
    origObjectId =
      typeof rawOrigId === 'string' || rawOrigId instanceof ObjectId ? toObjectId(rawOrigId) : null;
  } catch {
    origObjectId = null;
  }

  const conditions: Record<string, unknown>[] = [];
  if (origObjectId) {
    conditions.push({ user_id: origObjectId });
    conditions.push({ user_id: origObjectId.toString() });
  } else if (rawOrigId) {
    conditions.push({ user_id: String(rawOrigId) });
  }
  if (input.email) {
    conditions.push({ email: input.email });
  }

  if (conditions.length === 0) {
    return input.email ? { email: input.email } : { _id: null };
  }
  return { $or: conditions };
}

export async function listSourceSubscriptions(filter: Record<string, unknown>): Promise<SourceSubscription[]> {
  const sourceDb = await getSourceDatabase();
  return sourceDb
    .collection<SourceSubscription>(SOURCE_COLLECTIONS.SUBSCRIPTIONS)
    .find(filter)
    .sort({ created_at: -1 })
    .toArray();
}

export async function cancelSupersededSourceSubscriptions(input: {
  filter: Record<string, unknown>;
  keepId?: ObjectId | string | null;
  reason: string;
  now?: Date;
}) {
  const sourceDb = await getSourceDatabase();
  const now = input.now ?? new Date();
  const keepId = input.keepId ? String(input.keepId) : null;

  const subscriptions = await listSourceSubscriptions(input.filter);
  const idsToCancel = subscriptions
    .filter((sub) => {
      if (keepId && String(sub._id) === keepId) return false;
      return String(sub.status || '').toLowerCase() !== 'cancelled';
    })
    .map((sub) => sub._id);

  if (idsToCancel.length === 0) return 0;

  const result = await sourceDb.collection(SOURCE_COLLECTIONS.SUBSCRIPTIONS).updateMany(
    { _id: { $in: idsToCancel } },
    {
      $set: {
        status: 'cancelled',
        cancellation_reason: input.reason,
        updated_at: now,
      },
    }
  );

  return result.modifiedCount;
}

export function pickSourceSubscriptionForUpdate(
  subscriptions: SourceSubscription[],
  now: Date = new Date()
): SourceSubscription | undefined {
  return getEffectiveSubscription(subscriptions, now) || subscriptions[0];
}

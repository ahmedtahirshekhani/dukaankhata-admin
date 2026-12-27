import { getDatabase, COLLECTIONS } from '@/lib/db/mongodb';

export const DEFAULT_SALES_PERSONS = ['Ahmed', 'Hammad', 'Kashan', 'Umer', 'Sohaib'] as const;

export interface SalesPersonRecord {
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export function normalizeSalesPersonName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ');
}

export async function ensureDefaultSalesPersons(): Promise<void> {
  const db = await getDatabase();
  const collection = db.collection(COLLECTIONS.SALES_PERSONS);
  const now = new Date();

  await Promise.all(
    DEFAULT_SALES_PERSONS.map((name) =>
      collection.updateOne(
        { name },
        {
          $setOnInsert: {
            name,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true }
      )
    )
  );
}

export async function listSalesPersons(): Promise<SalesPersonRecord[]> {
  await ensureDefaultSalesPersons();
  const db = await getDatabase();
  const docs = await db
    .collection(COLLECTIONS.SALES_PERSONS)
    .find({})
    .sort({ name: 1 })
    .toArray();

  return docs.map((doc) => ({
    name: String(doc.name || ''),
    createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : new Date(),
  }));
}

export async function findSalesPersonByName(name: string): Promise<SalesPersonRecord | null> {
  const normalized = normalizeSalesPersonName(name);
  if (!normalized) return null;

  await ensureDefaultSalesPersons();
  const db = await getDatabase();
  const doc = await db.collection(COLLECTIONS.SALES_PERSONS).findOne({
    name: { $regex: `^${escapeRegex(normalized)}$`, $options: 'i' },
  });

  if (!doc) return null;
  return {
    name: String(doc.name || ''),
    createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : new Date(),
  };
}

export async function addSalesPerson(name: string): Promise<SalesPersonRecord> {
  const normalized = normalizeSalesPersonName(name);
  if (!normalized) {
    throw new Error('Sales person name is required.');
  }
  if (normalized.length > 60) {
    throw new Error('Sales person name must be 60 characters or fewer.');
  }

  const existing = await findSalesPersonByName(normalized);
  if (existing) {
    throw new Error(`${existing.name} is already in the sales person list.`);
  }

  const db = await getDatabase();
  const now = new Date();
  await db.collection(COLLECTIONS.SALES_PERSONS).insertOne({
    name: normalized,
    createdAt: now,
    updatedAt: now,
  });

  return { name: normalized, createdAt: now, updatedAt: now };
}

export function parseMonthRange(month?: string | null): { start: Date; end: Date } | null {
  if (!month || month === 'all') return null;
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]);
  if (!year || monthIndex < 1 || monthIndex > 12) return null;

  // Pakistan calendar month (UTC+5)
  const start = new Date(`${match[1]}-${match[2]}-01T00:00:00+05:00`);
  const nextMonth = monthIndex === 12 ? 1 : monthIndex + 1;
  const nextYear = monthIndex === 12 ? year + 1 : year;
  const end = new Date(
    `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+05:00`
  );

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { start, end };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

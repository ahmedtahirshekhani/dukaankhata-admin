import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { getDatabase, COLLECTIONS } from '@/lib/db/mongodb';
import { formatWhatsAppPhone } from '@/lib/whatsapp/phone-utils';
import { parsePotentialLeadsSheet } from '@/lib/admin/parse-potential-leads-sheet';

async function checkAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('dukaankhata_token')?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

export async function POST(request: Request) {
  try {
    const admin = await checkAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please choose a CSV or XLSX file.' }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: 'The selected file is empty.' }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'File is too large. Maximum size is 5 MB.' }, { status: 400 });
    }

    const filename = file.name || 'leads.csv';
    const buffer = await file.arrayBuffer();

    let rows;
    try {
      rows = parsePotentialLeadsSheet(buffer, filename);
    } catch (err: any) {
      return NextResponse.json({ error: err.message || 'Could not read the file.' }, { status: 400 });
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'No lead rows found in the file.' }, { status: 400 });
    }

    if (rows.length > MAX_ROWS) {
      return NextResponse.json(
        { error: `Too many rows. Maximum import size is ${MAX_ROWS} leads.` },
        { status: 400 }
      );
    }

    const db = await getDatabase();
    const collection = db.collection(COLLECTIONS.POTENTIAL_LEADS);
    const existingLeads = await collection.find({}, { projection: { number: 1, name: 1 } }).toArray();

    const existingPhones = new Set<string>();
    for (const lead of existingLeads) {
      const clean = formatWhatsAppPhone(lead.number || '');
      const digits = (lead.number || '').replace(/\D/g, '');
      if (clean) existingPhones.add(clean);
      if (digits) existingPhones.add(digits);
    }

    const seenInFile = new Set<string>();
    const docs: Record<string, unknown>[] = [];
    const skipped: { row: number; reason: string }[] = [];
    const now = new Date();

    for (const row of rows) {
      if (!row.name.trim()) {
        skipped.push({ row: row.rowNumber, reason: 'Name is required' });
        continue;
      }
      if (!row.number.trim()) {
        skipped.push({ row: row.rowNumber, reason: 'Number is required' });
        continue;
      }
      if (!row.place.trim()) {
        skipped.push({ row: row.rowNumber, reason: 'Place is required' });
        continue;
      }

      const cleanNumber = formatWhatsAppPhone(row.number.trim());
      const digitsOnly = row.number.trim().replace(/\D/g, '');
      const phoneKeys = [cleanNumber, digitsOnly].filter(Boolean);

      if (phoneKeys.some((key) => existingPhones.has(key) || seenInFile.has(key))) {
        skipped.push({ row: row.rowNumber, reason: 'Duplicate phone number' });
        continue;
      }

      phoneKeys.forEach((key) => seenInFile.add(key));

      docs.push({
        name: row.name.trim(),
        shopName: row.shopName.trim() || 'N/A',
        number: row.number.trim(),
        cleanNumber,
        place: row.place.trim(),
        createdAt: now,
        updatedAt: now,
      });
    }

    if (docs.length > 0) {
      await collection.insertMany(docs);
    }

    return NextResponse.json({
      success: true,
      imported: docs.length,
      skipped: skipped.length,
      skippedRows: skipped.slice(0, 50),
      message:
        skipped.length > 0
          ? `Imported ${docs.length} lead(s). Skipped ${skipped.length} row(s).`
          : `Imported ${docs.length} lead(s) successfully.`,
    });
  } catch (error: any) {
    console.error('Error importing potential leads:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

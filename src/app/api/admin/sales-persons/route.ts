import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { addSalesPerson, listSalesPersons } from '@/lib/admin/sales-persons';

async function checkAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('dukaankhata_token')?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

export async function GET() {
  try {
    const admin = await checkAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const salesPersons = await listSalesPersons();
    return NextResponse.json({
      success: true,
      salesPersons: salesPersons.map((person) => person.name),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Error listing sales persons:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await checkAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const salesPerson = await addSalesPerson(body?.name);
    const salesPersons = await listSalesPersons();

    return NextResponse.json({
      success: true,
      message: `${salesPerson.name} added to the sales person list.`,
      salesPerson: salesPerson.name,
      salesPersons: salesPersons.map((person) => person.name),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    const status = message.includes('already') || message.includes('required') || message.includes('60')
      ? 400
      : 500;
    console.error('Error adding sales person:', error);
    return NextResponse.json({ error: message }, { status });
  }
}

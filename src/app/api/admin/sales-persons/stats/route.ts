import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { getDatabase, COLLECTIONS } from '@/lib/db/mongodb';
import { listSalesPersons, parseMonthRange } from '@/lib/admin/sales-persons';

async function checkAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('dukaankhata_token')?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

const PAID_PLANS = ['pro', 'starter', 'growth', 'enterprise', 'paid'];

export async function GET(request: Request) {
  try {
    const admin = await checkAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') || 'all';
    const monthRange = parseMonthRange(month);
    if (month !== 'all' && !monthRange) {
      return NextResponse.json({ error: 'Use month as YYYY-MM or all.' }, { status: 400 });
    }

    const salesPersons = await listSalesPersons();
    const db = await getDatabase();

    const match: Record<string, unknown> = {
      role: { $ne: 'admin' },
    };
    if (monthRange) {
      match.createdAt = { $gte: monthRange.start, $lt: monthRange.end };
    }

    const grouped = await db
      .collection(COLLECTIONS.CURRENT_USERS)
      .aggregate([
        { $match: match },
        {
          $addFields: {
            salesPersonName: {
              $trim: { input: { $ifNull: ['$salesPerson', ''] } },
            },
            planKey: {
              $toLower: { $ifNull: ['$subscription.plan', 'trial'] },
            },
          },
        },
        {
          $group: {
            _id: '$salesPersonName',
            referrals: { $sum: 1 },
            sales: {
              $sum: {
                $cond: [{ $in: ['$planKey', PAID_PLANS] }, 1, 0],
              },
            },
            revenue: {
              $sum: {
                $cond: [
                  { $in: ['$planKey', PAID_PLANS] },
                  { $ifNull: ['$subscription.amount', 0] },
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray();

    const statsByName = new Map(
      grouped.map((row) => [
        String(row._id || ''),
        {
          referrals: row.referrals || 0,
          sales: row.sales || 0,
          revenue: row.revenue || 0,
        },
      ])
    );

    const sections = salesPersons.map((person) => {
      const stats = statsByName.get(person.name) || { referrals: 0, sales: 0, revenue: 0 };
      return {
        name: person.name,
        sales: stats.sales,
        referrals: stats.referrals,
        revenue: stats.revenue,
      };
    });

    const unassigned = statsByName.get('') || { referrals: 0, sales: 0, revenue: 0 };
    const totals = sections.reduce(
      (acc, section) => ({
        sales: acc.sales + section.sales,
        referrals: acc.referrals + section.referrals,
        revenue: acc.revenue + section.revenue,
      }),
      { sales: 0, referrals: 0, revenue: 0 }
    );

    return NextResponse.json({
      success: true,
      month,
      sections,
      unassigned: {
        name: 'Unassigned',
        sales: unassigned.sales,
        referrals: unassigned.referrals,
        revenue: unassigned.revenue,
      },
      totals: {
        sales: totals.sales + unassigned.sales,
        referrals: totals.referrals + unassigned.referrals,
        revenue: totals.revenue + unassigned.revenue,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Error loading sales person stats:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

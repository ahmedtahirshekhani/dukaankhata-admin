'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  UserRound,
  Plus,
  RefreshCw,
  Calendar,
  TrendingUp,
  Users,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react';

interface SalesPersonSection {
  name: string;
  sales: number;
  referrals: number;
  revenue: number;
}

function currentMonthValue() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${year}-${month}`;
}

function formatMonthLabel(month: string) {
  if (month === 'all') return 'All time';
  const [year, monthNum] = month.split('-').map(Number);
  if (!year || !monthNum) return month;
  return new Date(year, monthNum - 1, 1).toLocaleString('en-GB', {
    month: 'long',
    year: 'numeric',
  });
}

export default function SalesPersonsPage() {
  const [month, setMonth] = useState(currentMonthValue);
  const [sections, setSections] = useState<SalesPersonSection[]>([]);
  const [unassigned, setUnassigned] = useState<SalesPersonSection | null>(null);
  const [totals, setTotals] = useState({ sales: 0, referrals: 0, revenue: 0 });
  const [loading, setLoading] = useState(true);
  const [newSalesPersonName, setNewSalesPersonName] = useState('');
  const [adding, setAdding] = useState(false);
  const [success, setSuccess] = useState('');

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ month });
      const res = await fetch(`/api/admin/sales-persons/stats?${query.toString()}`);
      const data = await res.json();
      if (data.success) {
        setSections(data.sections || []);
        setUnassigned(data.unassigned || null);
        setTotals(data.totals || { sales: 0, referrals: 0, revenue: 0 });
      }
    } catch (err) {
      console.error('Failed to load sales person stats:', err);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleAddSalesPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSalesPersonName.trim();
    if (!name || adding) return;

    setAdding(true);
    try {
      const res = await fetch('/api/admin/sales-persons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        setNewSalesPersonName('');
        setSuccess(data.message || `${name} added.`);
        setTimeout(() => setSuccess(''), 3500);
        fetchStats();
      } else {
        alert(data.error || 'Could not add sales person.');
      }
    } catch (err) {
      console.error('Add sales person failed:', err);
      alert('Could not add sales person.');
    } finally {
      setAdding(false);
    }
  };

  const monthLabel = useMemo(() => formatMonthLabel(month), [month]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Sales Persons</h2>
          <p className="text-xs text-slate-500">
            Referral sales by team member. Filter by month to see how many paid sales each person closed.
          </p>
        </div>

        <button
          onClick={fetchStats}
          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center space-x-2 transition self-start sm:self-auto shadow-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-600' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {success && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium rounded-xl flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{success}</span>
          </div>
          <button onClick={() => setSuccess('')} className="text-slate-400 hover:text-slate-700">
            ✕
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="flex-1">
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
              Month filter
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="month"
                  value={month === 'all' ? '' : month}
                  onChange={(e) => setMonth(e.target.value || 'all')}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setMonth('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                  month === 'all'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                All time
              </button>
              <button
                type="button"
                onClick={() => setMonth(currentMonthValue())}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
              >
                This month
              </button>
            </div>
          </div>

          <form onSubmit={handleAddSalesPerson} className="flex-1 flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
                Add sales person
              </label>
              <div className="relative">
                <UserRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={newSalesPersonName}
                  onChange={(e) => setNewSalesPersonName(e.target.value)}
                  placeholder="Name for the dropdown"
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!newSalesPersonName.trim() || adding}
              className="sm:self-end px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{adding ? 'Adding...' : 'Add'}</span>
            </button>
          </form>
        </div>
        <p className="text-[11px] text-slate-500">
          Showing merchant signups for <span className="font-bold text-slate-700">{monthLabel}</span>.
          Sales count paid plans assigned to each sales person.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total sales</div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{totals.sales}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total referrals</div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{totals.referrals}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Paid revenue</div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            Rs. {totals.revenue.toLocaleString()}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400 shadow-xs">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-600" />
          <span className="text-xs">Loading sales person sections...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {sections.map((section) => (
            <div
              key={section.name}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 hover:shadow-md transition"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center font-bold text-sm">
                    {section.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-sm">{section.name}</h3>
                    <p className="text-[11px] text-slate-500">{monthLabel}</p>
                  </div>
                </div>
                <div className="p-2.5 bg-sky-50 text-sky-600 rounded-xl border border-sky-100">
                  <UserRound className="w-4 h-4" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
                  <div className="flex items-center space-x-1.5 text-[10px] font-semibold text-emerald-700 uppercase">
                    <TrendingUp className="w-3 h-3" />
                    <span>Sales</span>
                  </div>
                  <div className="text-2xl font-extrabold text-emerald-700 mt-1">{section.sales}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center space-x-1.5 text-[10px] font-semibold text-slate-500 uppercase">
                    <Users className="w-3 h-3" />
                    <span>Referrals</span>
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{section.referrals}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Revenue:{' '}
                  <span className="font-bold text-slate-800">Rs. {section.revenue.toLocaleString()}</span>
                </span>
                <Link
                  href={`/dashboard/users?salesPerson=${encodeURIComponent(section.name)}`}
                  className="inline-flex items-center space-x-1 text-sky-700 font-semibold hover:underline"
                >
                  <span>View merchants</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}

          {unassigned && (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm">Unassigned</h3>
                  <p className="text-[11px] text-slate-500">Merchants with no sales person yet</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">Sales</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{unassigned.sales}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">Referrals</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{unassigned.referrals}</div>
                </div>
              </div>
              <Link
                href="/dashboard/users?salesPerson=unassigned"
                className="inline-flex items-center space-x-1 text-sky-700 text-xs font-semibold hover:underline"
              >
                <span>Assign sales persons</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

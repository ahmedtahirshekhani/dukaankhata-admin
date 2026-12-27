'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Zap,
  Store,
  Mail,
  Ban,
  Trash2,
  Filter,
  Activity,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  AlertCircle,
  MessageSquare,
  MessageCircle,
  Send,
  X,
  CalendarPlus,
  UserRound,
  Plus,
} from 'lucide-react';
import {
  addDays,
  addMonths,
  canDeleteMerchant,
  isPaidPlan,
  isTrialSubscription,
  MAX_TRIAL_EXTENSION_DAYS,
  PAID_PLAN_OPTIONS,
  resolvePaidPlan,
  type BillingCycle,
} from '@/lib/subscriptions';
import { formatDisplayDate, formatDisplayDateTime, formatTimeAgo } from '@/lib/format-date';

export interface UserComment {
  _id: string;
  text: string;
  createdAt: string;
  author?: string;
}

interface AccessibleShop {
  shopId?: string;
  name: string;
  ownerName: string;
  access?: 'owner' | 'staff';
}

interface User {
  _id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  shopName: string;
  shops?: AccessibleShop[];
  phone?: string;
  subscription: {
    plan: string;
    status: string;
    expiresAt: string;
    amount?: number;
    billingCycle?: string;
  };
  monthlyRevenue: number;
  totalTransactions: number;
  lastActivity?: string;
  createdAt: string;
  salesPerson?: string;
  comments?: UserComment[];
}

type SortField = 'lastActivity' | 'name' | 'shopName' | 'expiry' | 'revenue' | 'orders' | 'createdAt' | 'salesPerson';

const DEFAULT_PAID_CYCLE: BillingCycle = '6month';

export default function UsersManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters State
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearchRef = useRef('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [subStateFilter, setSubStateFilter] = useState('all');
  const [salesPersonFilter, setSalesPersonFilter] = useState('all');
  const [salesPersons, setSalesPersons] = useState<string[]>([]);
  const [newSalesPersonName, setNewSalesPersonName] = useState('');
  const [addingSalesPerson, setAddingSalesPerson] = useState(false);
  const [assigningSalesPersonId, setAssigningSalesPersonId] = useState<string | null>(null);
  const initializedFromUrl = useRef(false);

  // Sorting State - Default: Last Activity Recent on top
  const [sortBy, setSortBy] = useState<SortField>('lastActivity');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Pagination State (Max 20 per page)
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);

  // Renewal Modal State
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(DEFAULT_PAID_CYCLE);
  const [renewing, setRenewing] = useState(false);

  // Trial extension modal (1–7 days)
  const [trialUser, setTrialUser] = useState<User | null>(null);
  const [trialDays, setTrialDays] = useState(1);
  const [extendingTrial, setExtendingTrial] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);

  // Delete Confirmation Modal State ((blocked or expired) and inactive 60+ days)
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  // Comments / Lead Notes Modal State
  const [commentsUser, setCommentsUser] = useState<User | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [savingComment, setSavingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  const [actionSuccess, setActionSuccess] = useState('');

  useEffect(() => {
    if (initializedFromUrl.current) return;
    initializedFromUrl.current = true;

    const params = new URLSearchParams(window.location.search);
    const urlStatus = params.get('status');
    const urlPlan = params.get('plan');
    const urlSubState = params.get('subState');
    const urlSalesPerson = params.get('salesPerson');
    const urlSearch = params.get('search');

    if (urlStatus) setStatusFilter(urlStatus);
    if (urlPlan) setPlanFilter(urlPlan);
    if (urlSubState) setSubStateFilter(urlSubState);
    if (urlSalesPerson) setSalesPersonFilter(urlSalesPerson);
    if (urlSearch) {
      setSearchInput(urlSearch);
      setSearch(urlSearch);
      debouncedSearchRef.current = urlSearch;
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (debouncedSearchRef.current !== searchInput) {
        debouncedSearchRef.current = searchInput;
        setSearch(searchInput);
        setPage(1);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch real users with multi-filter, sorting & pagination query
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (search) query.set('search', search);
      if (statusFilter !== 'all') query.set('status', statusFilter);
      if (planFilter !== 'all') query.set('plan', planFilter);
      if (subStateFilter !== 'all') query.set('subState', subStateFilter);
      if (salesPersonFilter !== 'all') query.set('salesPerson', salesPersonFilter);
      query.set('sortBy', sortBy);
      query.set('sortOrder', sortOrder);
      query.set('page', page.toString());
      query.set('limit', limit.toString());

      const res = await fetch(`/api/admin/users?${query.toString()}`);
      const data = await res.json();
      if (data.success) {
        setUsers(data.users);
        setTotalUsers(data.totalUsers || 0);
        setTotalPages(data.totalPages || 1);
        if (data.page && data.page !== page) {
          setPage(data.page);
        }
      }
    } catch (err) {
      console.error('Failed to fetch merchants:', err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, planFilter, subStateFilter, salesPersonFilter, sortBy, sortOrder, page, limit]);

  const fetchSalesPersons = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/sales-persons');
      const data = await res.json();
      if (data.success) {
        setSalesPersons(data.salesPersons || []);
      }
    } catch (err) {
      console.error('Failed to fetch sales persons:', err);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    fetchSalesPersons();
  }, [fetchSalesPersons]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, search, statusFilter, planFilter, subStateFilter, salesPersonFilter, sortBy, sortOrder]);

  // Reset to Page 1 when filters change
  const handleFilterChange = (setter: (val: any) => void, val: any) => {
    setter(val);
    setPage(1);
  };

  // Column Sort Toggle
  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const handleAddSalesPerson = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = newSalesPersonName.trim();
    if (!name || addingSalesPerson) return;

    setAddingSalesPerson(true);
    try {
      const res = await fetch('/api/admin/sales-persons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        setSalesPersons(data.salesPersons || []);
        setNewSalesPersonName('');
        setActionSuccess(data.message || `${name} added to the sales person list.`);
        setTimeout(() => setActionSuccess(''), 3500);
      } else {
        alert(data.error || 'Could not add sales person.');
      }
    } catch (err) {
      console.error('Add sales person failed:', err);
      alert('Could not add sales person.');
    } finally {
      setAddingSalesPerson(false);
    }
  };

  const handleAssignSalesPerson = async (user: User, salesPerson: string) => {
    setAssigningSalesPersonId(user._id);
    try {
      const res = await fetch(`/api/admin/users/${user._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salesPerson }),
      });
      const data = await res.json();
      if (data.success) {
        setUsers((prev) =>
          prev.map((item) =>
            item._id === user._id ? { ...item, salesPerson: data.salesPerson || '' } : item
          )
        );
        setActionSuccess(data.message);
        setTimeout(() => setActionSuccess(''), 3500);
        if (salesPersonFilter !== 'all') {
          fetchUsers();
        }
      } else {
        alert(data.error || 'Could not update sales person.');
      }
    } catch (err) {
      console.error('Sales person update failed:', err);
      alert('Could not update sales person.');
    } finally {
      setAssigningSalesPersonId(null);
    }
  };

  // Block / Suspend / Unblock merchant
  const handleToggleStatus = async (user: User) => {
    const isCurrentlyBlocked =
      user.status === 'suspended' ||
      user.status === 'blocked' ||
      user.subscription?.status === 'login_blocked';
    const newStatus = isCurrentlyBlocked ? 'active' : 'suspended';

    try {
      const res = await fetch(`/api/admin/users/${user._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setActionSuccess(
          newStatus === 'suspended'
            ? `Blocked merchant ${user.name}. Access restricted.`
            : `Unblocked merchant ${user.name}. Account reactivated.`
        );
        setTimeout(() => setActionSuccess(''), 3500);
        fetchUsers();
      }
    } catch (err) {
      console.error('Status update failed:', err);
    }
  };

  // Renew Subscription
  const handleRenewSubscription = async () => {
    if (!selectedUser) return;
    setRenewing(true);
    try {
      const res = await fetch(`/api/admin/users/${selectedUser._id}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingCycle,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setActionSuccess(data.message);
        setTimeout(() => setActionSuccess(''), 4000);
        setSelectedUser(null);
        fetchUsers();
      }
    } catch (err) {
      console.error('Renewal error:', err);
    } finally {
      setRenewing(false);
    }
  };

  const handleExtendTrial = async () => {
    if (!trialUser) return;
    const days = Math.min(MAX_TRIAL_EXTENSION_DAYS, Math.max(1, Math.floor(trialDays)));
    setExtendingTrial(true);
    setTrialError(null);
    try {
      const res = await fetch(`/api/admin/users/${trialUser._id}/extend-trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days }),
      });
      const data = await res.json();
      if (data.success) {
        setActionSuccess(data.message);
        setTimeout(() => setActionSuccess(''), 4000);
        setTrialUser(null);
        fetchUsers();
      } else {
        setTrialError(data.error || 'Could not extend trial.');
      }
    } catch (err) {
      console.error('Trial extension error:', err);
      setTrialError('Could not extend trial.');
    } finally {
      setExtendingTrial(false);
    }
  };

  // Confirm and execute full purge deletion for inactive merchant
  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/admin/users/${userToDelete._id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        setActionSuccess(data.message || `Merchant ${userToDelete.name} and all data deleted.`);
        setTimeout(() => setActionSuccess(''), 4000);
        setUserToDelete(null);
        fetchUsers();
      } else {
        alert(data.error || 'Failed to delete merchant user.');
      }
    } catch (err) {
      console.error('Delete user error:', err);
      alert('An unexpected error occurred while deleting user.');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setDeleting(true);

    try {
      const res = await fetch('/api/admin/users/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      const data = await res.json();
      if (data.success) {
        setActionSuccess(data.message);
        setTimeout(() => setActionSuccess(''), 5000);
        setBulkDeleteOpen(false);
        setSelectedIds(new Set());
        fetchUsers();
      } else {
        alert(data.error || 'Failed to delete selected merchants.');
      }
    } catch (err) {
      console.error('Bulk delete error:', err);
      alert('An unexpected error occurred while deleting merchants.');
    } finally {
      setDeleting(false);
    }
  };

  // Open comments modal for user lead
  const handleOpenComments = (user: User) => {
    setCommentsUser(user);
    setCommentInput('');
    setCommentError(null);
  };

  // Add new comment with datetime stamp
  const handleAddComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!commentsUser || !commentInput.trim() || savingComment) return;

    setSavingComment(true);
    setCommentError(null);

    try {
      const res = await fetch(`/api/admin/users/${commentsUser._id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: commentInput.trim() }),
      });
      const data = await res.json();
      if (data.success && data.comment) {
        const updatedComments = [...(commentsUser.comments || []), data.comment];
        const updatedUser = { ...commentsUser, comments: updatedComments };

        setCommentsUser(updatedUser);
        setUsers((prev) =>
          prev.map((u) => (u._id === commentsUser._id ? updatedUser : u))
        );
        setCommentInput('');
      } else {
        setCommentError(data.error || 'Failed to save comment');
      }
    } catch (err: any) {
      console.error('Error adding comment:', err);
      setCommentError(err.message || 'Network error saving comment');
    } finally {
      setSavingComment(false);
    }
  };

  // Delete a comment
  const handleDeleteComment = async (commentId: string) => {
    if (!commentsUser || deletingCommentId) return;

    setDeletingCommentId(commentId);
    try {
      const res = await fetch(
        `/api/admin/users/${commentsUser._id}/comments?commentId=${commentId}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (data.success) {
        const updatedComments = (commentsUser.comments || []).filter(
          (c) => c._id !== commentId
        );
        const updatedUser = { ...commentsUser, comments: updatedComments };

        setCommentsUser(updatedUser);
        setUsers((prev) =>
          prev.map((u) => (u._id === commentsUser._id ? updatedUser : u))
        );
      } else {
        alert(data.error || 'Failed to delete comment');
      }
    } catch (err) {
      console.error('Error deleting comment:', err);
    } finally {
      setDeletingCommentId(null);
    }
  };

  // Format relative last activity time
  const formatLastActivity = (dateString?: string) => {
    if (!dateString) return 'Never';
    const date = new Date(dateString);
    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSeconds < 60) return 'Just now';
    if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)} mins ago`;
    if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)} hours ago`;
    if (diffSeconds < 172800) return 'Yesterday';
    if (diffSeconds < 2592000) return `${Math.floor(diffSeconds / 86400)} days ago`;
    return formatDisplayDate(date);
  };

  const getAccessibleShops = (user: User): AccessibleShop[] => {
    if (user.shops && user.shops.length > 0) return user.shops;
    if (user.shopName && user.shopName !== 'Dukaan Store') {
      return [{ name: user.shopName, ownerName: user.name || 'Unknown' }];
    }
    return [];
  };

  const canDeleteUser = (user: User) =>
    canDeleteMerchant({
      role: user.role,
      userStatus: user.status,
      subStatus: user.subscription?.status,
      subPlan: user.subscription?.plan,
      expiresAt: user.subscription?.expiresAt,
      lastActivity: user.lastActivity,
      createdAt: user.createdAt,
    });

  const deletableUsersOnPage = users.filter(canDeleteUser);
  const selectedUsers = users.filter((u) => selectedIds.has(u._id));
  const allDeletableSelected =
    deletableUsersOnPage.length > 0 &&
    deletableUsersOnPage.every((u) => selectedIds.has(u._id));
  const someDeletableSelected = deletableUsersOnPage.some((u) => selectedIds.has(u._id));

  const toggleUserSelection = (userId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const toggleSelectAllDeletable = () => {
    if (allDeletableSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        deletableUsersOnPage.forEach((u) => next.delete(u._id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        deletableUsersOnPage.forEach((u) => next.add(u._id));
        return next;
      });
    }
  };

  const formatSubStatus = (user: User) => {
    const isBlocked =
      user.status === 'suspended' ||
      user.status === 'blocked' ||
      user.subscription?.status === 'login_blocked';

    const expiryDate = user.subscription?.expiresAt
      ? new Date(user.subscription.expiresAt)
      : null;
    const isExpired = expiryDate ? expiryDate < new Date() : false;

    if (isBlocked) return 'Login Blocked';
    if (isExpired) return 'Expired';

    const subStat = (user.subscription?.status || 'active').toLowerCase();
    if (subStat === 'payment_pending') return 'Payment Pending';
    if (subStat === 'payment_expire') return 'Payment Expired';
    if (subStat === 'in_trial' || subStat === 'trial') return 'Trial';
    if (subStat === 'active') return 'Active';
    return subStat.replace(/_/g, ' ');
  };

  const renderSortIcon = (field: SortField) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3 h-3 opacity-40 ml-1 inline" />;
    return sortOrder === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-sky-600 ml-1 inline font-bold" />
    ) : (
      <ArrowUp className="w-3 h-3 text-sky-600 ml-1 inline font-bold" />
    );
  };

  const startIndex = (page - 1) * limit + 1;
  const endIndex = Math.min(page * limit, totalUsers);
  const columnCount = 12;

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Merchant Directory</h2>
          <p className="text-xs text-slate-500">
            Filter, sort by recent activity, renew plans, or bulk-delete inactive merchants (Max 20 per page)
          </p>
        </div>

        <button
          onClick={fetchUsers}
          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center space-x-2 transition self-start sm:self-auto shadow-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-600' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {actionSuccess && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium rounded-xl flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess('')} className="text-slate-400 hover:text-slate-700">
            ✕
          </button>
        </div>
      )}

      {/* Multi-Filters Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
            <Filter className="w-4 h-4 text-sky-600" />
            <span>Filter & Sort Merchants</span>
          </div>

          <div className="text-[11px] text-slate-500 font-medium">
            Sorted by:{' '}
            <span className="text-sky-700 font-bold capitalize">
              {sortBy === 'lastActivity'
                ? 'Last Activity (Recent on Top)'
                : sortBy === 'createdAt'
                  ? 'Created At'
                  : sortBy === 'shopName'
                    ? 'Shops'
                    : sortBy === 'expiry'
                      ? 'Subscription Expiry'
                      : sortBy === 'revenue'
                        ? 'Store Revenue'
                        : sortBy === 'orders'
                          ? 'Total Orders'
                          : sortBy === 'salesPerson'
                            ? 'Sales Person'
                            : sortBy}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, or shop..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-xs"
            />
          </div>

          {/* Account Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => handleFilterChange(setStatusFilter, e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="suspended">Blocked / Suspended</option>
            </select>
          </div>

          {/* Subscription Plan Filter */}
          <div>
            <select
              value={planFilter}
              onChange={(e) => handleFilterChange(setPlanFilter, e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer font-medium"
            >
              <option value="all">All Plans</option>
              <option value="trial">Trial Plan</option>
              <option value="starter">Starter (6 Months)</option>
              <option value="growth">Growth (12 Months)</option>
              <option value="paid">All Paid Plans</option>
            </select>
          </div>

          {/* Expiry State Filter */}
          <div>
            <select
              value={subStateFilter}
              onChange={(e) => handleFilterChange(setSubStateFilter, e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer font-medium"
            >
              <option value="all">All Expirations</option>
              <option value="active">Active Subscriptions</option>
              <option value="expiring_soon">Expiring Soon (≤ 7 Days)</option>
              <option value="expired">Expired Subscriptions</option>
            </select>
          </div>

          <div>
            <select
              value={salesPersonFilter}
              onChange={(e) => handleFilterChange(setSalesPersonFilter, e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer font-medium"
            >
              <option value="all">All Sales Persons</option>
              <option value="unassigned">Unassigned</option>
              {salesPersons.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleAddSalesPerson} className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="relative flex-1">
            <UserRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={newSalesPersonName}
              onChange={(e) => setNewSalesPersonName(e.target.value)}
              placeholder="Add a sales person to the dropdown..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={!newSalesPersonName.trim() || addingSalesPerson}
            className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addingSalesPerson ? 'Adding...' : 'Add Sales Person'}</span>
          </button>
        </form>
      </div>

      {selectedIds.size > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="text-xs text-rose-800 font-medium">
            <span className="font-bold">{selectedIds.size}</span> deletable merchant
            {selectedIds.size === 1 ? '' : 's'} selected on this page
          </div>
          <div className="flex items-center space-x-2">
            <Link
              href={`/dashboard/whatsapp?userId=${Array.from(selectedIds).slice(0, 10).join(',')}`}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 shadow-xs transition"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp Selected</span>
            </Link>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 bg-white border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold hover:bg-rose-100 transition"
            >
              Clear Selection
            </button>
            <button
              onClick={() => setBulkDeleteOpen(true)}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 shadow-xs transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected</span>
            </button>
          </div>
        </div>
      )}

      {/* Directory Table with Column Sorting */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200 select-none">
              <tr>
                <th className="py-3.5 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={allDeletableSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someDeletableSelected && !allDeletableSelected;
                    }}
                    onChange={toggleSelectAllDeletable}
                    disabled={deletableUsersOnPage.length === 0 || loading}
                    title="Select all deletable merchants on this page"
                    className="w-3.5 h-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </th>
                <th
                  onClick={() => handleSort('name')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Merchant Details</span>
                  {renderSortIcon('name')}
                </th>
                <th
                  onClick={() => handleSort('shopName')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Shops</span>
                  {renderSortIcon('shopName')}
                </th>
                <th className="py-3.5 px-5">Account Status</th>
                <th
                  onClick={() => handleSort('expiry')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Subscription Plan</span>
                  {renderSortIcon('expiry')}
                </th>
                <th className="py-3.5 px-5">Billing</th>
                <th
                  onClick={() => handleSort('salesPerson')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Sales Person</span>
                  {renderSortIcon('salesPerson')}
                </th>
                <th
                  onClick={() => handleSort('createdAt')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Created At</span>
                  {renderSortIcon('createdAt')}
                </th>
                <th
                  onClick={() => handleSort('lastActivity')}
                  className="py-3.5 px-5 cursor-pointer hover:text-slate-900 transition bg-sky-50/50"
                >
                  <span className="font-bold text-sky-700">Last Activity</span>
                  {renderSortIcon('lastActivity')}
                </th>
                <th
                  onClick={() => handleSort('revenue')}
                  className="py-3.5 px-5 text-right cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Store Revenue</span>
                  {renderSortIcon('revenue')}
                </th>
                <th
                  onClick={() => handleSort('orders')}
                  className="py-3.5 px-5 text-right cursor-pointer hover:text-slate-900 transition"
                >
                  <span>Orders</span>
                  {renderSortIcon('orders')}
                </th>
                <th className="py-3.5 px-5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={columnCount} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-600" />
                    <span>Loading merchants...</span>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="py-12 text-center text-slate-400">
                    No merchant accounts match your filter & sorting criteria.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const isBlocked =
                    user.status === 'suspended' ||
                    user.status === 'blocked' ||
                    user.subscription?.status === 'login_blocked';

                  const expiryDate = user.subscription?.expiresAt
                    ? new Date(user.subscription.expiresAt)
                    : null;
                  const isExpired = expiryDate ? expiryDate < new Date() : false;
                  const daysRemaining = expiryDate
                    ? Math.ceil((expiryDate.getTime() - Date.now()) / (1000 * 3600 * 24))
                    : 0;

                  const subStatusText = formatSubStatus(user);
                  const deletable = canDeleteUser(user);
                  const isSelected = selectedIds.has(user._id);
                  const shops = getAccessibleShops(user);

                  return (
                    <tr
                      key={user._id}
                      className={`hover:bg-slate-50 transition ${isSelected ? 'bg-rose-50/40' : ''}`}
                    >
                      <td className="py-3.5 px-3">
                        {deletable ? (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleUserSelection(user._id)}
                            title="Select for bulk delete"
                            className="w-3.5 h-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                          />
                        ) : (
                          <span className="inline-block w-3.5" />
                        )}
                      </td>
                      {/* Name & Email */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center font-bold text-xs shrink-0">
                            {user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-xs flex items-center space-x-1.5">
                              <span className="truncate">{user.name}</span>
                              {user.role === 'admin' && (
                                <span className="px-1.5 py-0.5 text-[9px] bg-sky-100 text-sky-700 border border-sky-200 rounded font-semibold uppercase">
                                  Admin
                                </span>
                              )}
                            </div>
                            <div className="text-slate-500 text-[11px] mt-0.5">{user.email}</div>
                            <div className="text-slate-400 font-mono text-[10px] mt-0.5">ID: {user._id}</div>

                            {/* Lead Comment Snippet / Trigger */}
                            {user.comments && user.comments.length > 0 ? (
                              <button
                                onClick={() => handleOpenComments(user)}
                                className="mt-1.5 flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 text-[10px] font-medium transition text-left max-w-[240px] group shadow-2xs"
                                title={`Click to view all ${user.comments.length} comment${user.comments.length === 1 ? '' : 's'}`}
                              >
                                <MessageCircle className="w-3 h-3 text-amber-600 shrink-0 group-hover:scale-110 transition-transform" />
                                <span className="font-bold text-amber-800 shrink-0">{user.comments.length}</span>
                                <span className="truncate text-slate-600">
                                  • {user.comments[user.comments.length - 1].text}
                                </span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleOpenComments(user)}
                                className="mt-1 inline-flex items-center space-x-1 text-[10px] text-slate-400 hover:text-amber-700 hover:underline transition"
                                title="Add comment / note for this user lead"
                              >
                                <MessageCircle className="w-2.5 h-2.5 text-slate-400" />
                                <span>+ Add note</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Shops (access list) */}
                      <td className="py-3.5 px-5 font-semibold text-slate-700">
                        <div className="mb-1 text-[10px] font-semibold text-sky-700">
                          {shops.length} {shops.length === 1 ? 'shop' : 'shops'}
                        </div>
                        {shops.length === 0 ? (
                          <span className="text-slate-400 font-normal">N/A</span>
                        ) : (
                          <div className="space-y-1">
                            {shops.map((shop, idx) => (
                              <div key={shop.shopId || `${shop.name}-${idx}`} className="leading-snug">
                                <span className="text-slate-800">{shop.name}</span>{' '}
                                <span className="text-slate-500 font-normal">
                                  ({shop.ownerName})
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {user.phone && (
                          <div className="text-slate-400 text-[11px] font-normal mt-1">{user.phone}</div>
                        )}
                      </td>

                      {/* Account Status */}
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isBlocked
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {isBlocked ? (
                            <>
                              <Ban className="w-3 h-3 text-rose-600" />
                              <span>BLOCKED</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>ACTIVE</span>
                            </>
                          )}
                        </span>
                      </td>

                      {/* Subscription Plan */}
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-sky-700 text-xs">
                          <span>
                            {resolvePaidPlan({
                              plan: user.subscription?.plan,
                              billingCycle: user.subscription?.billingCycle,
                              amount: user.subscription?.amount,
                            }).name}
                          </span>{' '}
                          <span
                            className={`text-[11px] font-semibold ${
                              isBlocked || isExpired ? 'text-rose-600' : 'text-slate-500'
                            }`}
                          >
                            ({subStatusText})
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {!isBlocked && !isExpired && (
                            <span>{daysRemaining} days left • Exp: {formatDisplayDate(expiryDate)}</span>
                          )}
                          {isExpired && !isBlocked && (
                            <span className="text-rose-600 font-semibold">
                              Expired on {formatDisplayDate(expiryDate)}
                            </span>
                          )}
                          {isBlocked && (
                            <span className="text-rose-600 font-semibold">Access Restricted</span>
                          )}
                        </div>
                      </td>

                      {/* Billing */}
                      <td className="py-3.5 px-5">
                        {isPaidPlan(user.subscription?.plan) ? (
                          <>
                            <div className="font-bold text-slate-900 text-[11px]">
                              Rs. {(user.subscription.amount || 0).toLocaleString()}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {resolvePaidPlan({
                                plan: user.subscription?.plan,
                                billingCycle: user.subscription?.billingCycle,
                                amount: user.subscription?.amount,
                              }).durationLabel || 'Paid plan'}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Free trial</span>
                        )}
                      </td>

                      {/* Sales Person (Referral) */}
                      <td className="py-3.5 px-5">
                        <select
                          value={user.salesPerson || ''}
                          disabled={assigningSalesPersonId === user._id}
                          onChange={(e) => handleAssignSalesPerson(user, e.target.value)}
                          className="w-full min-w-[130px] px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer disabled:opacity-50"
                          title="Assign sales person referral"
                        >
                          <option value="">Unassigned</option>
                          {salesPersons.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                          {user.salesPerson && !salesPersons.includes(user.salesPerson) && (
                            <option value={user.salesPerson}>{user.salesPerson}</option>
                          )}
                        </select>
                      </td>

                      {/* Created At */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center space-x-1 text-slate-900 font-semibold text-[11px]">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{formatDisplayDate(user.createdAt)}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {formatDisplayDateTime(user.createdAt)}
                        </div>
                      </td>

                      {/* Last Activity */}
                      <td className="py-3.5 px-5 bg-sky-50/20">
                        <div className="flex items-center space-x-1 text-slate-900 font-bold text-[11px]">
                          <Activity className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          <span>{formatLastActivity(user.lastActivity)}</span>
                        </div>
                        {user.lastActivity && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {formatDisplayDateTime(user.lastActivity)}
                          </div>
                        )}
                      </td>

                      {/* Store Revenue */}
                      <td className="py-3.5 px-5 text-right font-extrabold text-slate-900">
                        Rs. {(user.monthlyRevenue || 0).toLocaleString()}
                      </td>

                      {/* Orders */}
                      <td className="py-3.5 px-5 text-right font-bold text-slate-700">
                        {(user.totalTransactions || 0).toLocaleString()}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-center flex-wrap gap-1.5">
                          {/* WHATSAPP BUTTON */}
                          <Link
                            href={`/dashboard/whatsapp?userId=${user._id}`}
                            title="Send WhatsApp message to user"
                            className="p-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg transition"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                          </Link>

                          {/* COMMENTS / LEAD NOTES BUTTON */}
                          <button
                            onClick={() => handleOpenComments(user)}
                            title={
                              user.comments && user.comments.length > 0
                                ? `View / Add Lead Notes (${user.comments.length})`
                                : 'Add Comment / Lead Note'
                            }
                            className={`p-1 rounded-lg border transition flex items-center space-x-1 ${
                              user.comments && user.comments.length > 0
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                : 'bg-white hover:bg-slate-50 text-slate-400 hover:text-slate-600 border-slate-200'
                            }`}
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-amber-600" />
                            {user.comments && user.comments.length > 0 && (
                              <span className="text-[10px] font-bold px-1 rounded-full bg-amber-200/80 text-amber-900">
                                {user.comments.length}
                              </span>
                            )}
                          </button>

                          {/* EXTEND TRIAL (trial merchants only, max 7 days) */}
                          {user.role !== 'admin' &&
                            isTrialSubscription(user.subscription?.plan, user.subscription?.status) && (
                              <button
                                onClick={() => {
                                  setTrialUser(user);
                                  setTrialDays(1);
                                  setTrialError(null);
                                }}
                                title={`Extend trial by up to ${MAX_TRIAL_EXTENSION_DAYS} days`}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold flex items-center space-x-1 transition"
                              >
                                <CalendarPlus className="w-3 h-3 text-amber-600" />
                                <span>Extend</span>
                              </button>
                            )}

                          {/* RENEW BUTTON */}
                          <button
                            onClick={() => {
                              setSelectedUser(user);
                              setBillingCycle(
                                resolvePaidPlan({
                                  plan: user.subscription?.plan,
                                  billingCycle: user.subscription?.billingCycle,
                                  amount: user.subscription?.amount,
                                }).id === 'growth'
                                  ? 'yearly'
                                  : DEFAULT_PAID_CYCLE
                              );
                            }}
                            className="px-2 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 shadow-xs transition"
                          >
                            <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
                            <span>Renew</span>
                          </button>

                          {/* BLOCK / UNBLOCK BUTTON */}
                          <button
                            onClick={() => handleToggleStatus(user)}
                            className={`px-2 py-1 rounded-lg text-xs font-semibold border transition ${
                              isBlocked
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            }`}
                          >
                            {isBlocked ? 'Unblock' : 'Block'}
                          </button>

                          {/* DELETE ((blocked or expired) and inactive 60+ days) */}
                          {deletable && (
                            <button
                              onClick={() => setUserToDelete(user)}
                              title="Delete merchant and all associated data"
                              className="p-1 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-200 rounded-lg transition"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION CONTROLS BAR */}
        {!loading && totalUsers > 0 && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
            <div>
              Showing <span className="font-bold text-slate-900">{startIndex}</span> to{' '}
              <span className="font-bold text-slate-900">{endIndex}</span> of{' '}
              <span className="font-bold text-slate-900">{totalUsers}</span> merchants
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 font-semibold flex items-center space-x-1 transition disabled:opacity-40 disabled:hover:bg-white"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <span className="px-3 py-1 font-bold text-slate-800 bg-white border border-slate-200 rounded-lg">
                {page} / {totalPages}
              </span>

              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 font-semibold flex items-center space-x-1 transition disabled:opacity-40 disabled:hover:bg-white"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* EXTEND TRIAL MODAL */}
      {trialUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                <CalendarPlus className="w-4 h-4 text-amber-500" />
                <span>Extend Trial: {trialUser.name}</span>
              </h3>
              <button onClick={() => setTrialUser(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-500">
                Choose how many days to add. Maximum allowed is {MAX_TRIAL_EXTENSION_DAYS} days.
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
                  Extra trial days
                </label>
                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: MAX_TRIAL_EXTENSION_DAYS }, (_, i) => i + 1).map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setTrialDays(day)}
                      className={`py-2 rounded-xl font-semibold border transition ${
                        trialDays === day
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
                  Or enter days (1–{MAX_TRIAL_EXTENSION_DAYS})
                </label>
                <input
                  type="number"
                  min={1}
                  max={MAX_TRIAL_EXTENSION_DAYS}
                  value={trialDays}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (!Number.isFinite(next)) return;
                    setTrialDays(Math.min(MAX_TRIAL_EXTENSION_DAYS, Math.max(1, Math.floor(next))));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              {(() => {
                const currentExpiry = trialUser.subscription?.expiresAt
                  ? new Date(trialUser.subscription.expiresAt)
                  : null;
                const now = new Date();
                const baseDate =
                  currentExpiry && !Number.isNaN(currentExpiry.getTime()) && currentExpiry > now
                    ? currentExpiry
                    : now;
                const newEnd = addDays(baseDate, trialDays);
                return (
                  <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl text-[11px] text-amber-900 space-y-1">
                    <div>
                      Current expiry:{' '}
                      <span className="font-bold">{formatDisplayDate(currentExpiry)}</span>
                    </div>
                    <div>
                      New expiry:{' '}
                      <span className="font-bold">{formatDisplayDate(newEnd)}</span>
                    </div>
                  </div>
                );
              })()}
              {trialError && (
                <p className="text-[11px] text-rose-600 font-medium">{trialError}</p>
              )}
            </div>

            <div className="flex items-center space-x-3 pt-2">
              <button
                onClick={() => setTrialUser(null)}
                className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleExtendTrial}
                disabled={extendingTrial}
                className="flex-1 py-2 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-xl text-xs shadow-md shadow-amber-500/20 flex items-center justify-center space-x-1 disabled:opacity-50"
              >
                {extendingTrial ? 'Saving...' : `Extend ${trialDays} day${trialDays === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RENEWAL MODAL */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                <span>Activate / Renew Plan: {selectedUser.name}</span>
              </h3>
              <button onClick={() => setSelectedUser(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
                  Plan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PAID_PLAN_OPTIONS.map((opt) => (
                    <button
                      key={opt.cycle}
                      type="button"
                      onClick={() => setBillingCycle(opt.cycle)}
                      className={`py-2.5 px-2 rounded-xl font-semibold border transition flex flex-col items-center ${
                        billingCycle === opt.cycle
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {opt.badge && (
                        <span className={`text-[9px] font-black uppercase tracking-wider mb-1 ${
                          billingCycle === opt.cycle ? 'text-emerald-100' : 'text-sky-600'
                        }`}>
                          {opt.badge}
                        </span>
                      )}
                      <span>{opt.name}</span>
                      <span className="text-[10px] font-bold mt-0.5 opacity-90">
                        {opt.durationLabel}
                      </span>
                      <span className="text-[10px] font-bold mt-0.5 opacity-90">
                        Rs. {opt.amount.toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                {(() => {
                  const selectedPlan = PAID_PLAN_OPTIONS.find((opt) => opt.cycle === billingCycle) || PAID_PLAN_OPTIONS[0];
                  const currentExpiry = selectedUser.subscription?.expiresAt
                    ? new Date(selectedUser.subscription.expiresAt)
                    : null;
                  const now = new Date();
                  const baseDate =
                    currentExpiry && !Number.isNaN(currentExpiry.getTime()) && currentExpiry > now
                      ? currentExpiry
                      : now;
                  const newEnd = addMonths(baseDate, selectedPlan.months);
                  return (
                    <div className="mt-3 p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-[11px] text-emerald-900">
                      {selectedPlan.name} until <span className="font-bold">{formatDisplayDate(newEnd)}</span>
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex items-center space-x-3 pt-2">
              <button
                onClick={() => setSelectedUser(null)}
                className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleRenewSubscription}
                disabled={renewing}
                className="flex-1 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-xl text-xs shadow-md shadow-sky-600/20 flex items-center justify-center space-x-1 disabled:opacity-50"
              >
                {renewing ? 'Saving...' : 'Confirm Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK DELETE CONFIRMATION MODAL */}
      {bulkDeleteOpen && selectedUsers.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start space-x-3">
              <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-extrabold text-slate-900 text-base">
                  Delete {selectedUsers.length} Merchant{selectedUsers.length === 1 ? '' : 's'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  This will permanently purge all selected accounts and their data.
                </p>
              </div>
              <button
                onClick={() => setBulkDeleteOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs max-h-48 overflow-y-auto">
              {selectedUsers.map((user) => (
                <div key={user._id} className="flex justify-between gap-3">
                  <span className="font-bold text-slate-900 truncate">{user.name}</span>
                  <span className="text-slate-500 shrink-0">{user.shopName || user.email}</span>
                </div>
              ))}
            </div>

            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium rounded-xl space-y-1 flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Permanent Cascade Purge:</span>
                <p className="mt-0.5 text-rose-700">
                  Each selected merchant will have their account, shops, invoices, transactions,
                  products, and subscriptions deleted across all collections.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-3 pt-2">
              <button
                onClick={() => setBulkDeleteOpen(false)}
                disabled={deleting}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={deleting}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl text-xs shadow-md shadow-rose-600/20 flex items-center justify-center space-x-1.5 transition disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {deleting
                    ? 'Purging Data...'
                    : `Delete ${selectedUsers.length} Permanently`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start space-x-3">
              <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-extrabold text-slate-900 text-base">Confirm Permanent Deletion</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Are you sure you want to permanently delete this merchant?
                </p>
              </div>
              <button
                onClick={() => setUserToDelete(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {/* Merchant Details Box */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Merchant:</span>
                <span className="font-bold text-slate-900">{userToDelete.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Email:</span>
                <span className="font-mono text-slate-700">{userToDelete.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">User ID:</span>
                <span className="font-mono text-slate-600 text-[10px]">{userToDelete._id}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 font-medium shrink-0">Shops:</span>
                <span className="font-semibold text-slate-800 text-right">
                  {getAccessibleShops(userToDelete).length > 0
                    ? getAccessibleShops(userToDelete)
                        .map((s) => `${s.name} (${s.ownerName})`)
                        .join(', ')
                    : 'N/A'}
                </span>
              </div>
            </div>

            {/* Purge Warning Alert */}
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium rounded-xl space-y-1 flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Permanent Cascade Purge:</span>
                <p className="mt-0.5 text-rose-700">
                  This will permanently delete the user account, associated shops, sales invoices, ledger transactions, product inventories, and subscription records across all collections.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center space-x-3 pt-2">
              <button
                onClick={() => setUserToDelete(null)}
                disabled={deleting}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl text-xs shadow-md shadow-rose-600/20 flex items-center justify-center space-x-1.5 transition disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deleting ? 'Purging Data...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMMENTS / LEAD NOTES MODAL */}
      {commentsUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl border border-amber-200/80 shrink-0">
                  <MessageCircle className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Lead Notes & Comments
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                    <span className="font-bold text-slate-800">{commentsUser.name}</span>
                    <span>•</span>
                    <span className="text-slate-600">
                      {getAccessibleShops(commentsUser).length > 0
                        ? getAccessibleShops(commentsUser)
                            .map((s) => `${s.name} (${s.ownerName})`)
                            .join(', ')
                        : 'No Shop'}
                    </span>
                    {commentsUser.phone && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-slate-700">{commentsUser.phone}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setCommentsUser(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Comments List (Scrollable) */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[140px] max-h-[360px]">
              {!commentsUser.comments || commentsUser.comments.length === 0 ? (
                <div className="py-8 text-center text-slate-400 space-y-2">
                  <MessageCircle className="w-8 h-8 mx-auto text-amber-300 stroke-[1.5]" />
                  <p className="text-xs font-semibold text-slate-700">No comments yet for this user lead.</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    Record phone call notes, renewal promises, customer requirements, or followup reminders below.
                  </p>
                </div>
              ) : (
                commentsUser.comments.map((c, index) => (
                  <div
                    key={c._id || index}
                    className="p-3.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl space-y-1.5 transition text-xs relative group"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                          {c.author || 'Admin'}
                        </span>
                        <span className="text-slate-500 flex items-center space-x-1">
                          <Clock className="w-3 h-3 inline text-slate-400" />
                          <span>{formatDisplayDateTime(c.createdAt)}</span>
                        </span>
                        <span className="text-slate-400 text-[10px]">
                          ({formatTimeAgo(c.createdAt)})
                        </span>
                      </div>
                      <button
                        onClick={() => handleDeleteComment(c._id)}
                        disabled={deletingCommentId === c._id}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-white transition"
                        title="Delete this comment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed text-xs">
                      {c.text}
                    </p>
                  </div>
                ))
              )}
            </div>

            {/* Error Message */}
            {commentError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{commentError}</span>
              </div>
            )}

            {/* Add New Comment Box */}
            <form onSubmit={handleAddComment} className="border-t border-slate-100 pt-3 space-y-2">
              <div className="relative">
                <textarea
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleAddComment();
                    }
                  }}
                  rows={3}
                  placeholder="Type a comment or note about this user lead (e.g. Spoke on phone, customer requested demo, will renew on Monday)..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 text-xs resize-none"
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  Press <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono">Cmd + Enter</kbd> to save
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setCommentsUser(null)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={!commentInput.trim() || savingComment}
                    className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {savingComment ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Save Comment</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

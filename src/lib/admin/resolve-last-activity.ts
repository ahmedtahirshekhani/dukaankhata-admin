function toValidDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Merchant last activity is the latest known timestamp from the source user
 * record and any extra signals such as the last order date.
 *
 * Source users do not store lastLogin. Preferring the first available field
 * leaves lastActivity stuck on a stale user_last_updated_at even when
 * updated_at or later orders are newer.
 */
export function resolveLastActivityDate(
  user: Record<string, unknown> | null | undefined,
  extraDates: unknown[] = []
): Date | null {
  const candidates = [
    user?.lastLogin,
    user?.last_login,
    user?.user_last_updated_at,
    user?.lastActivity,
    user?.last_activity,
    user?.updated_at,
    user?.updatedAt,
    user?.created_at,
    user?.createdAt,
    ...extraDates,
  ];

  let latest: Date | null = null;
  for (const candidate of candidates) {
    const date = toValidDate(candidate);
    if (!date) continue;
    if (!latest || date.getTime() > latest.getTime()) {
      latest = date;
    }
  }

  return latest;
}

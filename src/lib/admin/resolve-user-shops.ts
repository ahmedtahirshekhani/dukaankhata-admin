export type AccessibleShop = {
  shopId: string;
  name: string;
  ownerName: string;
  access: 'owner' | 'staff';
};

/**
 * Build a map of userId → shops the user owns or can access as staff.
 * Owner name is resolved from the users list (or shop owner_user_id).
 */
export function buildUserShopsMap(input: {
  users: Array<{
    _id: unknown;
    name?: string;
    full_name?: string;
    role?: string;
    owner_id?: unknown;
    legacy_owner_id?: unknown;
  }>;
  shops: Array<{
    _id: unknown;
    name?: string;
    owner_user_id?: unknown;
    user_id?: unknown;
  }>;
  userRoles: Array<{ user_id?: unknown; role_id?: unknown }>;
  roles: Array<{ _id: unknown; owner_id?: unknown }>;
}): Map<string, AccessibleShop[]> {
  const userNameById = new Map<string, string>();
  for (const user of input.users) {
    const id = user._id?.toString();
    if (!id) continue;
    userNameById.set(id, user.name || user.full_name || 'Unknown');
  }

  const shopById = new Map<string, (typeof input.shops)[number]>();
  for (const shop of input.shops) {
    if (shop._id) shopById.set(shop._id.toString(), shop);
  }

  const roleById = new Map<string, (typeof input.roles)[number]>();
  for (const role of input.roles) {
    if (role._id) roleById.set(role._id.toString(), role);
  }

  const staffShopIdsByUser = new Map<string, Set<string>>();
  for (const ur of input.userRoles) {
    const userId = ur.user_id?.toString();
    const roleId = ur.role_id?.toString();
    if (!userId || !roleId) continue;
    const role = roleById.get(roleId);
    const shopId = role?.owner_id?.toString();
    if (!shopId) continue;
    if (!staffShopIdsByUser.has(userId)) staffShopIdsByUser.set(userId, new Set());
    staffShopIdsByUser.get(userId)!.add(shopId);
  }

  const result = new Map<string, AccessibleShop[]>();

  const pushShop = (
    userId: string,
    shop: (typeof input.shops)[number],
    access: 'owner' | 'staff'
  ) => {
    const shopId = shop._id?.toString();
    if (!shopId) return;

    const ownerId = shop.owner_user_id?.toString() || shopId;
    const ownerName =
      userNameById.get(ownerId) ||
      (access === 'owner' ? userNameById.get(userId) : undefined) ||
      'Unknown';
    const name = (shop.name || '').trim() || 'Unnamed Shop';

    if (!result.has(userId)) result.set(userId, []);
    const list = result.get(userId)!;
    if (list.some((s) => s.shopId === shopId)) return;

    list.push({ shopId, name, ownerName, access });
  };

  // Owned shops
  for (const shop of input.shops) {
    const ownerId = shop.owner_user_id?.toString() || shop.user_id?.toString();
    if (ownerId) pushShop(ownerId, shop, 'owner');
  }

  // Staff access via user_roles → roles.owner_id
  for (const [userId, shopIds] of staffShopIdsByUser) {
    for (const shopId of shopIds) {
      const shop = shopById.get(shopId);
      if (!shop) continue;
      const alreadyOwned = result.get(userId)?.some((s) => s.shopId === shopId && s.access === 'owner');
      if (alreadyOwned) continue;
      pushShop(userId, shop, 'staff');
    }
  }

  // Legacy staff: users.role = staff with owner_id / legacy_owner_id = shop id
  for (const user of input.users) {
    const userId = user._id?.toString();
    if (!userId) continue;
    const legacyShopId = (user.owner_id || user.legacy_owner_id)?.toString();
    if (!legacyShopId) continue;
    if ((user.role || '').toLowerCase() !== 'staff') continue;
    const shop = shopById.get(legacyShopId);
    if (!shop) continue;
    pushShop(userId, shop, 'staff');
  }

  // Prefer owned shops first, then staff, alphabetical within group
  for (const [userId, shops] of result) {
    shops.sort((a, b) => {
      if (a.access !== b.access) return a.access === 'owner' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    result.set(userId, shops);
  }

  return result;
}

export function formatShopWithOwner(shop: { name: string; ownerName: string }): string {
  return `${shop.name} (${shop.ownerName})`;
}

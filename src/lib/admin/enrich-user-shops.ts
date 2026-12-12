import { ObjectId } from 'mongodb';
import { getSourceDatabase, SOURCE_COLLECTIONS } from '@/lib/db/source-mongodb';
import { buildUserShopsMap, type AccessibleShop } from '@/lib/admin/resolve-user-shops';

type UserRow = {
  _id: string;
  originalUserId?: string;
  name?: string;
  shops?: AccessibleShop[];
  shopName?: string;
  [key: string]: unknown;
};

/**
 * Live-enrich a page of admin users with shops they can access (owned + staff)
 * from the source Dukaankhata database.
 */
export async function enrichUsersWithAccessibleShops<T extends UserRow>(
  users: T[]
): Promise<T[]> {
  if (!users.length) return users;
  if (!process.env.SOURCE_MONGODB_URL) return users;

  try {
    const sourceDb = await getSourceDatabase();

    const sourceIds = users
      .map((u) => u.originalUserId || u._id)
      .filter(Boolean)
      .map((id) => id.toString());

    const objectIds = sourceIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (!objectIds.length) return users;

    const [ownedShops, allUserRoles, sourceUsers] = await Promise.all([
      sourceDb
        .collection(SOURCE_COLLECTIONS.SHOPS)
        .find({
          $or: [
            { owner_user_id: { $in: [...objectIds, ...sourceIds] } },
            { user_id: { $in: [...objectIds, ...sourceIds] } },
            { _id: { $in: objectIds } },
          ],
        })
        .toArray(),
      sourceDb
        .collection(SOURCE_COLLECTIONS.USER_ROLES)
        .find({ user_id: { $in: [...objectIds, ...sourceIds] } })
        .toArray(),
      sourceDb
        .collection(SOURCE_COLLECTIONS.USERS)
        .find(
          { _id: { $in: objectIds } },
          { projection: { name: 1, full_name: 1, role: 1, owner_id: 1, legacy_owner_id: 1 } }
        )
        .toArray(),
    ]);

    const roleIds = allUserRoles.map((ur) => ur.role_id).filter(Boolean);
    const allRoles =
      roleIds.length > 0
        ? await sourceDb
            .collection(SOURCE_COLLECTIONS.ROLES)
            .find({ _id: { $in: roleIds } })
            .toArray()
        : [];

    const roleShopIds = allRoles
      .map((r) => r.owner_id)
      .filter(Boolean)
      .map((id) => id.toString());
    const legacyShopIds = sourceUsers
      .filter((u) => (u.role || '').toLowerCase() === 'staff')
      .map((u) => (u.owner_id || u.legacy_owner_id)?.toString())
      .filter((id): id is string => !!id);

    const staffShopIds = Array.from(new Set([...roleShopIds, ...legacyShopIds]));
    const ownedShopIdSet = new Set(ownedShops.map((s) => s._id?.toString()).filter(Boolean));
    const missingStaffShopIds = staffShopIds.filter((id) => !ownedShopIdSet.has(id));

    let staffShops: any[] = [];
    if (missingStaffShopIds.length > 0) {
      const staffObjectIds = missingStaffShopIds
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));
      staffShops = await sourceDb
        .collection(SOURCE_COLLECTIONS.SHOPS)
        .find({ _id: { $in: staffObjectIds } })
        .toArray();
    }

    // Owners of staff shops may not be on this page — fetch their names
    const allShops = [...ownedShops, ...staffShops];
    const ownerIdsNeeded = Array.from(
      new Set(
        allShops
          .map((s) => s.owner_user_id?.toString())
          .filter((id): id is string => !!id && ObjectId.isValid(id))
      )
    );
    const knownOwnerIds = new Set(sourceUsers.map((u) => u._id.toString()));
    const missingOwnerIds = ownerIdsNeeded
      .filter((id) => !knownOwnerIds.has(id))
      .map((id) => new ObjectId(id));

    const extraOwners =
      missingOwnerIds.length > 0
        ? await sourceDb
            .collection(SOURCE_COLLECTIONS.USERS)
            .find(
              { _id: { $in: missingOwnerIds } },
              { projection: { name: 1, full_name: 1 } }
            )
            .toArray()
        : [];

    const usersForMap = [...sourceUsers, ...extraOwners];
    // Ensure page users' names are present even if source user fetch missed
    for (const u of users) {
      const sid = (u.originalUserId || u._id).toString();
      if (!usersForMap.some((su) => su._id?.toString() === sid)) {
        usersForMap.push({ _id: sid, name: u.name } as any);
      }
    }

    const shopsMap = buildUserShopsMap({
      users: usersForMap,
      shops: allShops,
      userRoles: allUserRoles,
      roles: allRoles,
    });

    return users.map((user) => {
      const sourceId = (user.originalUserId || user._id).toString();
      const shops = shopsMap.get(sourceId) || [];
      const primary = shops.find((s) => s.access === 'owner') || shops[0];
      return {
        ...user,
        shops,
        shopName: primary?.name || user.shopName || '',
      };
    });
  } catch (err) {
    console.error('Failed to enrich users with accessible shops:', err);
    return users;
  }
}

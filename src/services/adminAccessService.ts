import { MAIN_API } from '../config/runtime';
import { normalizeAdminRole, type AdminRole } from '../components/admin/adminRegistry';

export interface AdminAccessResult {
  role: AdminRole;
  identity: {
    userId?: string;
    userType?: string;
    adminId?: string | number;
  } | null;
}

export type AdminAccessCheck =
  | { status: 'authenticated'; access: AdminAccessResult }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' };

/**
 * Vérification UI uniquement : le serveur reste l'autorité pour chaque route
 * et chaque mutation. On distingue un refus explicite d'une panne réseau afin
 * de ne pas renvoyer à tort un administrateur vers l'accueil si l'API est HS.
 */
export async function checkAdminAccess(): Promise<AdminAccessCheck> {
  let authToken: string | null;
  try {
    authToken = localStorage.getItem('auth_token');
  } catch {
    return { status: 'unavailable' };
  }

  if (!authToken) return { status: 'unauthenticated' };

  try {
    const response = await fetch(`${MAIN_API}/api/admin/check`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });

    if (response.status === 401 || response.status === 403) {
      return { status: 'unauthenticated' };
    }
    if (!response.ok) return { status: 'unavailable' };

    const payload = await response.json().catch(() => null);
    const role = normalizeAdminRole(payload?.admin?.role);
    if (payload?.success !== true || !role) {
      return { status: 'unauthenticated' };
    }

    return {
      status: 'authenticated',
      access: {
        role,
        identity: payload.admin
          ? {
              userId: payload.admin.userId,
              userType: payload.admin.userType,
              adminId: payload.admin.adminId,
            }
          : null,
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}

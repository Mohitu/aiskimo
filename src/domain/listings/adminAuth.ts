/**
 * Admin Bearer token checks (constant-time) for Worker admin routes.
 */

import { sha256Hex } from '@/db/crypto';
import { timingSafeEqualHex } from '@/domain/liveness';

/**
 * Constant-time compare of Bearer token vs configured ADMIN_TOKEN.
 * Hashes both sides first so length differences do not short-circuit.
 */
export async function adminBearerAuthorized(
  authorizationHeader: string | null | undefined,
  adminToken: string | null | undefined,
): Promise<boolean> {
  const token = adminToken?.trim() ?? '';
  if (!token) return false;
  const auth = authorizationHeader || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!bearer) return false;
  const [expected, provided] = await Promise.all([sha256Hex(token), sha256Hex(bearer)]);
  return timingSafeEqualHex(expected, provided);
}

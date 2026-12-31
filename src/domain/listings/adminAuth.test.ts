import { describe, expect, it } from 'vitest';
import { adminBearerAuthorized } from './adminAuth';

describe('adminBearerAuthorized', () => {
  it('rejects missing token or bearer', async () => {
    expect(await adminBearerAuthorized('Bearer secret', undefined)).toBe(false);
    expect(await adminBearerAuthorized('Bearer secret', '')).toBe(false);
    expect(await adminBearerAuthorized(null, 'secret')).toBe(false);
    expect(await adminBearerAuthorized('Basic secret', 'secret')).toBe(false);
  });

  it('accepts a matching Bearer token (constant-time via hashed compare)', async () => {
    expect(await adminBearerAuthorized('Bearer hunter2', 'hunter2')).toBe(true);
    expect(await adminBearerAuthorized('Bearer hunter2', 'hunter3')).toBe(false);
    expect(await adminBearerAuthorized('Bearer hunter2', 'hunter')).toBe(false);
  });
});

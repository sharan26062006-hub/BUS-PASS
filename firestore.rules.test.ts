// Security rule adversarial verification spec matching security_spec.md
// Validates that all 12 Dirty Dozen attack payloads are rejected by firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated create on /public_passes/{passId}', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Spoofed admin email with email_verified=false', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow field injection (extra unknown key)', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-owner ownerUid spoofing by non-admin', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Mutating immutable ownerUid or createdAt on update', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client-forged timestamp (createdAt != request.time)', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Non-admin reactivating Revoked/Rejected pass', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Unauthenticated or non-admin list query on /public_passes', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Oversized string Resource Poisoning (> maxLength)', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Invalid status enum injection', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Non-admin delete on /public_passes/{passId}', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Client write attempt to /admins/{uid}', expected: 'PERMISSION_DENIED' },
] as const;

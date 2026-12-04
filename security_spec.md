# Security Specification — TN BUS SEVAI Firestore Rules

## 1. Data Invariants
1. Every document in `/public_passes/{passId}` MUST have `passCode == passId` and match `^[a-zA-Z0-9_-]+$` with length 3..128.
2. Public verification documents NEVER store unmasked raw mobile numbers, full Date of Birth, or giant base64 binary images; only masked values and `/api/passes/photo-proxy/:passId` paths are stored.
3. Collection listing (`list`) on `/public_passes` is strictly restricted to verified administrators (`isAdmin()`) to prevent scraping all passenger records.
4. `ownerUid`, `passCode`, and `createdAt` are immutable once created.
5. Terminal pass statuses (`Revoked`, `Suspended`, `Rejected`) cannot be reactivated by non-admin clients.
6. Client-supplied timestamps are rejected; `createdAt == request.time` on create and `updatedAt == request.time` on update.
7. All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated create on `/public_passes/TNDP-2026-100001`.
2. Unverified-email token spoofing admin email (`email_verified: false`).
3. Shadow/ghost field injection (`isVerified: true`, `role: 'ADMIN'`) on create/update.
4. Cross-owner spoofing (`ownerUid` != `request.auth.uid` by non-admin).
5. Mutating immutable `ownerUid` or `createdAt` on update.
6. Forged client timestamp (`createdAt` != `request.time`).
7. Reactivating a `Revoked` or `Rejected` pass as a standard user.
8. Bulk listing `/public_passes` as an unauthenticated or non-admin user.
9. Oversized string poisoning (`passengerName` > 100 chars or `passCode` > 128 chars).
10. Invalid `status` enum injection (`status: 'SUPER_VIP'`).
11. Deleting a `/public_passes/{passId}` record as a non-admin user.
12. Writing to `/admins/{uid}` from a client SDK.

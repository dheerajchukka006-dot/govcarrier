# GovCareer Firestore Security Specification

## 1. Data Invariants
1. Candidate PII (`users/{userId}`) may only be read and modified by the owning authenticated user (`request.auth.uid == userId`) or a verified admin.
2. Users cannot assign or escalate their own `role` field. New profiles must initialize with `role == 'candidate'` (or match bootstrapped admin identity on verified email).
3. Unverified `pending_review` recruitment records and exam events are hidden from non-admin users via rule-level `resource.data.verificationStatus` checks on both `get` and `list`.
4. Subcollections under `users/{userId}` (`savedJobs`, `applications`, `notifications`, `prepAttempts`) enforce owner-scoped reads and writes, valid ID regexes, strict field allowlists, and server timestamp integrity (`request.time`).
5. `auditLogs` are append-only for verified admins and cannot be modified or deleted by anyone.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` with maximum length 128. Every string and array field is bounded in size.

## 2. Adversarial "Dirty Dozen" Payloads Blocked by Rules
1. Self-promotion: `users/{uid}` create/update with `role: "super_admin"` -> DENIED.
2. Cross-user PII read: User A reading `users/{userB}` -> DENIED.
3. Unverified recruitment leak: Candidate listing `recruitments` without status filter or reading `verificationStatus: "pending_review"` -> DENIED.
4. Ghost shadow field: Updating `applications/{id}` with extra field `isVerifiedByGovt: true` -> DENIED.
5. Spoofed admin email: `email: "dheerajchukka886@gmail.com"` with `email_verified: false` -> DENIED.
6. Forged audit log: Candidate creating a document in `auditLogs` -> DENIED.
7. Audit log tampering: Admin attempting to `update` or `delete` `auditLogs/{id}` -> DENIED.
8. Fake timestamp: Client setting `createdAt` to a past date instead of `serverTimestamp()` -> DENIED.
9. Oversized ID poisoning: Creating a saved job with a 500-char ID -> DENIED.
10. Cross-user saved job write: User A writing to `users/{userB}/savedJobs/{recId}` -> DENIED.
11. Unbounded skills array: Updating `users/{uid}` with `skills` array size > 25 -> DENIED.
12. Unauthorized org mutation: Candidate attempting to delete `organisations/upsc` -> DENIED.

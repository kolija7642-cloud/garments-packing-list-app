# Security Specification — Garment Sheet Workspace

## 1. Data Invariants
1. All Firestore reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
2. Admin access (`isAdmin()`) requires `request.auth.token.email.lower() == 'kolija7642@gmail.com'` (with `email_verified == true`) or an admin entry in `/admins/{uid}`.
3. PII Isolation: `/users/{userId}` contains `email` and `displayName` and is readable (`get`) ONLY by `request.auth.uid == userId` or `isAdmin()`, and `list` is strictly restricted to `isAdmin()`.
4. Trial & Privilege Protection: On `/users/{userId}` creation, `lifetimeFree == false`, `isBlocked == false`, `referralCount == 0`, `referralBonusDays == 0`, `referredByUid == ''`, and `baseExpiresAt` is constrained to ~30 days from `request.time`. Users can NEVER set `lifetimeFree`, `isBlocked`, or `baseExpiresAt` themselves.
5. Referral Integrity: `/referrals/{newUserUid}` is keyed by the new user's UID, forbids self-referral (`referrerUid != request.auth.uid`), validates `referCodes/{referCode}` ownership, enforces `bonusDays == 7`, and atomically pairs with `/users/{newUserUid}` (`referredByUid`) and `/users/{referrerUid}` (`referralCount + 1`, `referralBonusDays + 7`). Only the referrer receives `+7` days.
6. Payment Requests (`/paymentRequests/{requestId}`): Users can only create requests for their own `userId` with `status == 'pending'` and `adminNote == ''`. Only Admin can transition `pending -> approved | rejected`, and terminal state locking prevents re-approving an already processed TrxID.
7. Global Settings (`/appSettings/config`): Readable (`get`) by verified signed-in users; writable ONLY by `isAdmin()`.

## 2. Adversarial Payload Audit ("Dirty Dozen")
1. Unauthenticated read/list on `/users` or `/paymentRequests` -> DENIED.
2. Non-admin `list` on `/users` to scrape user emails -> DENIED.
3. User creating `/users/{uid}` with `lifetimeFree: true` or `baseExpiresAt` 10 years in future -> DENIED.
4. User updating own `/users/{uid}` to set `lifetimeFree: true` or `isBlocked: false` or extend `baseExpiresAt` -> DENIED.
5. User claiming their own `referCode` (self-referral) -> DENIED (`referrerUid != request.auth.uid`).
6. User claiming two referral codes or modifying `/referrals/{uid}` -> DENIED (doc ID is `newUserUid`, update/delete disabled).
7. User crediting `+7` bonus days to a referrer without creating a matching `/referrals/{uid}` doc in the same atomic batch -> DENIED via `existsAfter`/`getAfter`.
8. User creating a `PaymentRequest` with `status: 'approved'` directly -> DENIED (`incoming().status == 'pending'`).
9. Non-admin approving or rejecting a `PaymentRequest` -> DENIED (`isAdmin()`).
10. Admin re-approving an already `'approved'` `PaymentRequest` -> DENIED (`existing().status == 'pending'`).
11. Non-admin modifying `/appSettings/config` (changing bKash/Nagad number or package price) -> DENIED (`isAdmin()`).
12. Ghost fields (`isAdmin: true`, oversized strings, unverified email spoofing) on any collection -> DENIED via `hasOnly`, `.size()`, and `email_verified == true`.

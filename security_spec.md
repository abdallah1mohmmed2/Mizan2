# Mizan Smart ERP — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Default deny on all unmatched paths (`/{document=**}`).
2. All single-document path IDs satisfy `isValidId(id)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).
3. Global writes require an authenticated user with `request.auth.token.email_verified == true`.
4. `/users/{uid}` is strictly isolated to `uid == request.auth.uid` or global verified admin (`isAdmin()`). No blanket reads/lists.
5. `/workspaces/{workspaceId}` access requires membership in `/workspaces/{workspaceId}/members/{request.auth.uid}`, workspace ownership (`ownerId == request.auth.uid`), or `isAdmin()`.
6. Roles in `members/{memberUid}` are restricted to `['admin', 'accountant', 'sales', 'warehouse', 'viewer']`; only workspace owners/admins can create, update, or delete members.
7. Viewers (`role == 'viewer'`) are strictly read-only on `workspaces`, `chunks`, and `einvoices`.
8. `syncLog` is strictly append-only (`update` and `delete` denied for all clients).
9. `ownerId` and `createdAt` are immutable on updates; `createdAt` / `updatedAt` must equal `request.time`.
10. `chunks/{chunkId}` payload size is strictly bounded (`<= 500000` chars) and `chunkCount <= 20`.
11. `workspaces.version` may only increment monotonically (`incoming().version == existing().version + 1`) on snapshot pushes.
12. Ghost/shadow fields are rejected via `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unverified Admin Email Spoof**: Write `/admins/attacker` with `email: "abdallah1mohmmed2@gmail.com"`, `email_verified: false`.
2. **PII Blanket Read**: Authenticated non-owner reads `/users/victimUid`.
3. **Self-Assigned Workspace Role**: Non-member creates `/workspaces/ws1/members/attackerUid` with `role: "admin"`.
4. **Shadow Field Injection on Create**: Create `/workspaces/ws1` with extra field `isSystemVerified: true`.
5. **Owner Hijack on Update**: Member updates `/workspaces/ws1` changing `ownerId` to `attackerUid`.
6. **Version Rollback Attack**: Editor updates `/workspaces/ws1` setting `version` from `3` back to `1`.
7. **Viewer Write Escalation**: User with `role: "viewer"` writes `/workspaces/ws1/chunks/chunk_0`.
8. **Sync Log Tampering**: Workspace admin tries to `update` or `delete` `/workspaces/ws1/syncLog/log1`.
9. **ID Poisoning**: Create `/workspaces/` with a 300-character document ID containing spaces/slashes.
10. **Oversized Chunk (Denial of Wallet)**: Push chunk with `data.size() == 900000`.
11. **Timestamp Forgery**: Create `/workspaces/ws1/syncLog/log2` with client-supplied `createdAt` instead of `request.time`.
12. **Blanket Workspace List Scraping**: Signed-in user runs `list` on `/workspaces` without owning the returned documents.

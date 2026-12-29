# Security Specification — FrameDesk Studio & Team Calendar

## 1. Data Invariants
1. **PII Isolation**: User email addresses exist strictly in `users/{userId}` and are readable only by the document owner or verified leadership (`director`, `hr`, `coordinator`, or bootstrapped admin). Non-PII `teamDirectory/{userId}` holds display names, roles, and departments.
2. **No Self-Assigned Privilege Escalation**: A non-leadership user registering in `users/{userId}` or `teamDirectory/{userId}` may only initialize their role to `'video_editor'` or `'crew'`. Only verified leadership can assign `'director'`, `'hr'`, or `'coordinator'`.
3. **Referential Room Integrity**: Every booking created in `bookings/{bookingId}` must reference an existing `rooms/{roomId}` document (`exists(...)`) and set `ownerId == request.auth.uid`.
4. **Tiered Task Permissions**: Only leadership (`director`, `hr`, `coordinator`) can create, reassign, or delete `tasks/{taskId}`. Assignees (`existing().assigneeId == request.auth.uid`) can only transition `status` (and `updatedAt`) while the task is not already `'completed'`.
5. **Terminal State Locking**: Cancelled bookings (`status == 'cancelled'`) and completed tasks (`status == 'completed'`) cannot be modified by non-leadership users.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`.
7. **Scoped Notifications & Queries**: `notifications/{notificationId}` list queries require `resource.data.recipientId == request.auth.uid`; all `allow list` rules evaluate `resource.data` directly.

## 2. The "Dirty Dozen" Payloads
1. **Self-Admin Escalation on Signup**: Editor creates `teamDirectory/uid1` with `role: "director"`. -> **Expected: PERMISSION_DENIED**
2. **Profile Role Tampering**: Editor updates `teamDirectory/uid1` changing `role` from `"video_editor"` to `"hr"`. -> **Expected: PERMISSION_DENIED**
3. **PII Snooping**: Editor calls `get(/users/uid2)` to read another user's email. -> **Expected: PERMISSION_DENIED**
4. **Unverified Email Spoof**: Unverified token (`email_verified: false`) matching admin email tries to create a room. -> **Expected: PERMISSION_DENIED**
5. **Orphan Booking**: User creates booking referencing non-existent `roomId: "ghost_room"`. -> **Expected: PERMISSION_DENIED**
6. **Identity Spoofing on Booking**: User A creates booking with `ownerId: "user_B"`. -> **Expected: PERMISSION_DENIED**
7. **Shadow Field Injection**: User updates booking adding `isApprovedOverride: true`. -> **Expected: PERMISSION_DENIED**
8. **Task Creation by Non-Leadership**: Video editor tries to create a task in `tasks/{taskId}`. -> **Expected: PERMISSION_DENIED**
9. **Task Reassignment by Assignee**: Assignee updates `tasks/{taskId}` attempting to change `dueDateMs` or `assigneeId`. -> **Expected: PERMISSION_DENIED**
10. **Completed Task Modification**: Assignee tries to reopen a `completed` task back to `in_progress`. -> **Expected: PERMISSION_DENIED**
11. **Resource Exhaustion / ID Poisoning**: User creates booking with 500-char ID or 50KB `title`. -> **Expected: PERMISSION_DENIED**
12. **Cross-User Notification Read**: User A attempts to list notifications where `recipientId == "user_B"`. -> **Expected: PERMISSION_DENIED**

# Simplify staff onboarding — one form creates the login + staff record

## Current pain

Admin has to do two disconnected things to give a staff member access:
1. Tell the staff to sign up at the login page (creates a profile).
2. Open Staff → Add → fill in details → pick that profile from a "Linked user account" dropdown.

This is the "linking" concept — and it's confusing because the same person exists in two places (a profile + a staff row) and admin has to manually connect them.

## New flow (what admin will see)

Staff page → **Add staff** modal will have:
- Name, Role, Salary type, Salary amount, Phone, Photo (same as today)
- **Email** (required)
- **Password** (required, only when adding — admin sets the initial password)
- A small note: *"The staff member will use this email + password to log in and see their assigned projects."*

When admin clicks **Add**:
1. System creates a login account with that email + password (auto-confirmed, so they can log in immediately).
2. System creates the staff record and links it automatically.
3. Done. Admin shares the email/password with the staff member.

Editing an existing staff: password field is hidden (or shown as "Reset password" — optional). Email stays editable but doesn't change the linked login.

The **"Linked user account" dropdown disappears entirely**. The "Login linked" badge stays (useful for legacy rows that have no login yet, plus a one-click "Create login" button for those rows).

## How staff use it

1. Admin gives them the email + password.
2. Staff opens the app, logs in.
3. Staff sees only the projects assigned to them in the **Projects** page, with status/progress controls.

No change needed in Projects page — RLS already filters by `staff.user_id = auth.uid()`.

## Technical changes

### 1. New edge function: `create-staff-user`
- Input: `{ email, password, full_name }`
- Uses Supabase **service role key** (already in secrets) to call `supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } })`.
- The existing `handle_new_user` trigger auto-creates a `profiles` row and assigns the `staff` role.
- Returns the new `user_id`.
- Guarded: only callers who are admin (verify with `is_admin(auth.uid())`) can invoke it.

### 2. `src/routes/_app/staff.tsx`
- Remove the **Linked user account** dropdown and the `profiles` fetch.
- Add **Email** (required) + **Password** (required, add-mode only) fields.
- On submit (add mode): call the `create-staff-user` edge function first → get `user_id` → then `insert` into `staff` with `user_id` set.
- On submit (edit mode): just update the staff row as today (no auth changes).
- Keep the "Login linked" badge. For legacy rows with no `user_id`, show a small **"Create login"** button that opens a tiny modal asking only for a password (reuses the same edge function with the staff's existing email).

### 3. No database migration needed
- `staff.user_id` column already exists.
- RLS policies already work.
- `handle_new_user` trigger already creates profile + assigns role on signup.

## Files touched
- `supabase/functions/create-staff-user/index.ts` (new)
- `src/routes/_app/staff.tsx` (replace dropdown with email+password fields, wire up edge function)

## Result
Admin manages each person in **one place, one form**. No more "linking" concept to learn.

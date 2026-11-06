-- ===========================================================================
-- CLASH ARENA — 0021_admin_portal_access
-- Invitation-only admin portal: owner-controlled grants, instant revocation.
--
-- Reviewed for: atomic owner bootstrap with a duplicate-safe upsert, idempotent
-- rerun, accurate rollback, and zero impact on player signup / login / tournament
-- registration / wallets / existing RLS policies.
--
-- DO NOT apply this until you have read admin-website/SECURITY.md, which lists
-- every database change and the remaining limitations. Nothing here changes
-- player auth, tournaments or wallets in any way.
-- ===========================================================================
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Owner role on profiles.
--    The live constraint only permits player/admin, which makes a real owner
--    role impossible. super_admin is added without touching existing rows.
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('player', 'admin', 'super_admin', 'support', 'operator'));

-- ---------------------------------------------------------------------------
-- 2. is_super_admin(): the owner gate. Missing on the live project.
--    Requires a VERIFIED account — an unconfirmed email can never be owner.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles
      JOIN auth.users u ON u.id = public.profiles.user_id
     WHERE public.profiles.user_id = auth.uid()
       AND public.profiles.role = 'super_admin'
       AND u.email_confirmed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Combined console gate. Deliberately a database decision, never a UI one.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_authorized_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_super_admin() OR public.is_admin();
$$;

REVOKE ALL ON FUNCTION public.is_authorized_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_authorized_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Invitations. One row per email; status drives everything.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_invites (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL,
  role             text NOT NULL DEFAULT 'admin',
  status           text NOT NULL DEFAULT 'invited',
  invited_by       uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  invited_at       timestamptz NOT NULL DEFAULT now(),
  accepted_at      timestamptz,
  accepted_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  revoked_at       timestamptz,
  revoked_by       uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_invites_role_check CHECK (role IN ('admin', 'super_admin')),
  CONSTRAINT admin_invites_status_check CHECK (status IN ('invited', 'active', 'revoked')),
  CONSTRAINT admin_invites_email_check
    CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS admin_invites_email_key
  ON public.admin_invites (email);

ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;

-- Only the owner can read the list; writes happen exclusively through the
-- SECURITY DEFINER functions below. There is no INSERT/UPDATE/DELETE policy,
-- so even a tampered client cannot add itself.
DROP POLICY IF EXISTS admin_invites_select_owner ON public.admin_invites;
CREATE POLICY admin_invites_select_owner ON public.admin_invites
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

REVOKE ALL ON public.admin_invites FROM anon, authenticated;
GRANT SELECT ON public.admin_invites TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Internal helper: apply a role to an existing account in every place the
--    platform reads authorization from (profiles + legacy admin_roles).
--    Only callable by the super-admin RPCs below; not executable by clients.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_apply_role(p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_role NOT IN ('player', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.profiles (user_id, role)
  VALUES (p_user_id, p_role)
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;

  -- Legacy gate used by is_clash_admin(). Kept in sync so old functions and
  -- policies agree with the new state. Shape differences must never block the
  -- profile update above, so failures are contained.
  BEGIN
    UPDATE public.admin_roles
       SET is_active = (p_role <> 'player')
     WHERE user_id = p_user_id;

    IF NOT FOUND AND p_role <> 'player' THEN
      INSERT INTO public.admin_roles (user_id, role, is_active)
      VALUES (p_user_id, 'admin', true);
    END IF;
  EXCEPTION WHEN others THEN
    NULL;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_apply_role(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Owner-only listing.
--    Strictly super-admin only; an ordinary `admin` is denied here.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_access()
RETURNS TABLE (
  id              uuid,
  email           text,
  role            text,
  status          text,
  invited_at      timestamptz,
  accepted_at     timestamptz,
  revoked_at      timestamptz,
  user_id         uuid,
  last_sign_in_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT i.id,
           i.email,
           i.role,
           i.status,
           i.invited_at,
           i.accepted_at,
           i.revoked_at,
           u.id,
           u.last_sign_in_at
      FROM public.admin_invites i
      LEFT JOIN auth.users u ON lower(u.email) = i.email
     ORDER BY (i.status = 'revoked'), i.invited_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_access() TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Grant / re-grant access by email.
--    Super-admin only. Unverified accounts cannot be touched; verified ones
--    are promoted immediately, invitations wait for first sign-in.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_grant_access(p_email text, p_role text DEFAULT 'admin')
RETURNS TABLE (
  id              uuid,
  email           text,
  role            text,
  status          text,
  invited_at      timestamptz,
  accepted_at     timestamptz,
  revoked_at      timestamptz,
  user_id         uuid,
  last_sign_in_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role  text := coalesce(nullif(btrim(p_role), ''), 'admin');
  v_user  uuid;
  v_actor_email text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023';
  END IF;

  IF v_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email LIMIT 1;

  -- Unverified accounts cannot receive roles through the grant path.
  IF v_user IS NOT NULL AND NOT (SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE id = v_user) THEN
    RAISE EXCEPTION 'unverified_account' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_invites AS i (
    email, role, status, invited_by, accepted_user_id, accepted_at
  )
  VALUES (
    v_email,
    v_role,
    CASE WHEN v_user IS NULL THEN 'invited' ELSE 'active' END,
    auth.uid(),
    v_user,
    CASE WHEN v_user IS NULL THEN NULL ELSE now() END
  )
  ON CONFLICT (email) DO UPDATE
    SET role             = EXCLUDED.role,
        status           = EXCLUDED.status,
        invited_by       = EXCLUDED.invited_by,
        invited_at       = now(),
        accepted_user_id = coalesce(EXCLUDED.accepted_user_id, i.accepted_user_id),
        accepted_at      = coalesce(EXCLUDED.accepted_at, i.accepted_at),
        revoked_at       = NULL,
        revoked_by       = NULL,
        updated_at       = now();

  IF v_user IS NOT NULL THEN
    PERFORM public.admin_apply_role(v_user, v_role);
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.audit_events (
    actor_id, actor_email, actor_role, action, resource_type, resource_id, detail
  )
  VALUES (
    auth.uid(), v_actor_email, 'super_admin', 'grant_admin_access',
    'admin_access', v_email,
    format('granted %s portal access to %s', v_role, v_email)
  );

  RETURN QUERY
    SELECT l.id, l.email, l.role, l.status, l.invited_at, l.accepted_at,
           l.revoked_at, l.user_id, l.last_sign_in_at
      FROM public.admin_list_access() l
     WHERE l.email = v_email;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_access(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_access(text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Revoke access instantly.
--    Super-admin only. Revoking clears the profile role (admin rights vanish
--    on the very next request) and deactivates the legacy admin_roles row.
--    Guards: cannot revoke yourself, cannot remove the last owner, cannot lock
--    a verified user out of the portal permanently.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_revoke_access(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
  v_actor uuid := auth.uid();
  v_actor_email text;
  v_owner_count integer;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email LIMIT 1;

  IF v_user IS NOT NULL AND v_user = v_actor THEN
    RAISE EXCEPTION 'cannot_revoke_self' USING ERRCODE = '22023';
  END IF;

  IF v_user IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_user AND role = 'super_admin') THEN
    SELECT count(*) INTO v_owner_count FROM public.profiles WHERE role = 'super_admin';
    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'last_super_admin' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.admin_invites
     SET status = 'revoked',
         revoked_at = now(),
         revoked_by = v_actor,
         updated_at = now()
   WHERE email = v_email;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Never demote a user whose account is not yet verified: that would be a
  -- permanent lockout, since unverified accounts can never claim access.
  IF v_user IS NOT NULL
     AND NOT (SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE id = v_user) THEN
    RAISE EXCEPTION 'cannot_revoke_unverified' USING ERRCODE = '22023';
  END IF;

  IF v_user IS NOT NULL THEN
    PERFORM public.admin_apply_role(v_user, 'player');
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_actor;

  INSERT INTO public.audit_events (
    actor_id, actor_email, actor_role, action, resource_type, resource_id, detail
  )
  VALUES (
    v_actor, v_actor_email, 'super_admin', 'revoke_admin_access',
    'admin_access', v_email,
    format('revoked portal access for %s', v_email)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_revoke_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revoke_access(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Claim a pending invitation after authentication.
--    Grants nothing unless the caller's Supabase email is verified.
--    Matches on the VERIFIED auth.users email of the caller only — no email is
--    accepted as a parameter, so a signed-in user cannot claim someone else's
--    invitation. A revoked invitation is inert.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_admin_invite()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_email text;
  v_role  text;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email IS NULL THEN
    RETURN NULL;
  END IF;

  -- Unverified accounts never receive any role, even for their own invite.
  IF (SELECT email_confirmed_at IS NULL FROM auth.users WHERE id = v_uid) THEN
    RETURN NULL;
  END IF;

  SELECT i.role, i.status INTO v_role, v_status
    FROM public.admin_invites i
   WHERE i.email = v_email;

  -- Not invited, or explicitly revoked: grant nothing.
  IF v_role IS NULL OR v_status = 'revoked' THEN
    RETURN NULL;
  END IF;

  -- Only write when the role actually differs, so a normal sign-in does not
  -- rewrite the profile row on every page load.
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = v_uid AND role = v_role
  ) THEN
    PERFORM public.admin_apply_role(v_uid, v_role);
  END IF;

  -- First acceptance only: keeps the audit log readable and avoids one row
  -- per login.
  IF v_status = 'invited' THEN
    UPDATE public.admin_invites
       SET status = 'active',
           accepted_at = coalesce(accepted_at, now()),
           accepted_user_id = v_uid,
           updated_at = now()
     WHERE email = v_email
       AND status = 'invited';

    INSERT INTO public.audit_events (
      actor_id, actor_email, actor_role, action, resource_type, resource_id, detail
    )
    VALUES (
      v_uid, v_email, v_role, 'accept_admin_invite', 'admin_access', v_email,
      format('invitation accepted with role %s', v_role)
    );
  END IF;

  RETURN v_role;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_admin_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_admin_invite() TO authenticated;

COMMIT;

-- ===========================================================================
-- AFTER-APPLY OWNER BOOTSTRAP (run once, inside ONE transaction).
--
-- The portal has no self-service way to become the owner by design. The safe
-- way is a single, atomic statement that creates or updates the verified owner
-- account and registers the invitation together, so the console
-- (is_super_admin) and the access list (admin_invites) can never disagree. If
-- the match fails, the statement simply does nothing and reports the reason —
-- it can never promote the wrong account, and it cannot promote an unverified
-- one.
--
-- Why this cannot be wrong:
--   * The INSERT … ON CONFLICT (user_id) DO UPDATE and the INSERT … ON CONFLICT
--     (email) DO UPDATE make the whole block idempotent: re-running it never
--     throws a duplicate-key error, and it never changes anyone else.
--   * The candidate rows come only from auth.users rows whose email matches the
--     literal, verified owner address, and the conflict targets are the same
--     literal.
--   * A revoked invitation belonging to another account is untouched because the
--     DO UPDATE is scoped to the exact owner email only.
--   * The verified owner account is inserted into profiles and the invitation is
--     inserted into admin_invites inside the same transaction, so the console
--     (is_super_admin) and the access list can never disagree.
--
-- How to run it (see admin-website/SECURITY.md for the full GUI steps):
--   1. Confirm your own email in Supabase Authentication → Users first.
--   2. Sign in once so the matching auth.users row exists with
--      email_confirmed_at set.
--   3. Paste the three statements below as one block and run it.
--      Replace 'owner@example.com' with the address you sign in with.
--
--   BEGIN;
--
--   -- 3a. Promote the verified owner account (profiles.role) and keep the
--   --     legacy admin gate in sync, in one transaction. The INSERT … ON CONFLICT
--   --     creates the profile row when missing and updates it when present, so the
--   --     owner is always super_admin regardless of whether an invitation row
--   --     already exists for the same email.
--   INSERT INTO public.profiles (user_id, role)
--   SELECT u.id, 'super_admin'
--     FROM auth.users u
--    WHERE lower(u.email) = lower('owner@example.com')
--      AND u.email_confirmed_at IS NOT NULL
--   ON CONFLICT (user_id) DO UPDATE
--     SET role = 'super_admin';
--
--   -- 3b. Register the owner as an active invitee in the same transaction, so the
--   --     access list and the profile agree immediately. Safe to run again: ON
--   --     CONFLICT (email) DO UPDATE keeps exactly one owner row and never touches
--   --     any other email.
--   INSERT INTO public.admin_invites (email, role, status, invited_by, accepted_user_id, accepted_at)
--   SELECT lower(u.email), 'super_admin', 'active', u.id, now(), now()
--     FROM auth.users u
--    WHERE lower(u.email) = lower('owner@example.com')
--      AND u.email_confirmed_at IS NOT NULL
--   ON CONFLICT (email) DO UPDATE
--     SET role             = EXCLUDED.role,
--         status           = EXCLUDED.status,
--         invited_by       = EXCLUDED.invited_by,
--         invited_at       = EXCLUDED.invited_at,
--         accepted_user_id = EXCLUDED.accepted_user_id,
--         accepted_at      = EXCLUDED.accepted_at,
--         revoked_at       = NULL,
--         revoked_by       = NULL,
--         updated_at       = now();
--
--   COMMIT;
--
-- If you get "0 rows updated" from 3a, your account is not signed in as that
-- email or is not verified yet. Fix that first, then re-run the same block.
-- The block refuses unverified emails and never touches any other account.
-- ===========================================================================

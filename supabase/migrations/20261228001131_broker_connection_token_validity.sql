-- ============================================================
-- BROKER CONNECTION — FLEX TOKEN VALIDITY
--
-- Purpose:
-- 1. Persist token activation and expiration timestamps.
-- 2. Expose only these non-secret fields to authenticated users.
-- 3. Save validity metadata atomically during create/update.
-- 4. Allow date-only edits without incrementing connection_version.
-- ============================================================

-- ============================================================
-- 1. TOKEN VALIDITY COLUMNS
-- ============================================================

ALTER TABLE public.broker_connections
    ADD COLUMN flex_token_activated_at timestamptz,
    ADD COLUMN flex_token_expires_at timestamptz,
    ADD CONSTRAINT broker_connections_flex_token_validity_check
        CHECK (
            (
                flex_token_activated_at IS NULL
                AND flex_token_expires_at IS NULL
            )
            OR
            (
                flex_token_activated_at IS NOT NULL
                AND flex_token_expires_at IS NOT NULL
                AND flex_token_expires_at > flex_token_activated_at
            )
        );

COMMENT ON COLUMN public.broker_connections.flex_token_activated_at IS
    'Activation timestamp of the currently configured IBKR Flex Web Service token.';

COMMENT ON COLUMN public.broker_connections.flex_token_expires_at IS
    'Expiration timestamp of the currently configured IBKR Flex Web Service token.';


-- ============================================================
-- 2. COLUMN-LEVEL PERMISSIONS
--
-- Authenticated users may read these two non-secret fields.
-- They cannot write them directly.
--
-- Writes are performed through service-role-only RPCs.
-- ============================================================

REVOKE SELECT (
    flex_token_activated_at,
    flex_token_expires_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated;

REVOKE INSERT (
    flex_token_activated_at,
    flex_token_expires_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;

REVOKE UPDATE (
    flex_token_activated_at,
    flex_token_expires_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;

REVOKE REFERENCES (
    flex_token_activated_at,
    flex_token_expires_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT (
    flex_token_activated_at,
    flex_token_expires_at
)
ON TABLE public.broker_connections
TO authenticated;


-- ============================================================
-- 3. CREATE OR RESTORE — VALIDITY-AWARE OVERLOAD
--
-- Calls the existing six-argument create/restore function,
-- then saves validity metadata in the same transaction.
--
-- If either operation fails, the entire RPC rolls back.
-- ============================================================

CREATE FUNCTION public.create_or_restore_broker_connection(
    p_user_id uuid,
    p_broker text,
    p_account_alias text,
    p_broker_account_id text,
    p_flex_query_id text,
    p_flex_token text,
    p_flex_token_activated_at timestamptz,
    p_flex_token_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_id uuid;
BEGIN
    -- Both timestamps are mandatory for new/restored tokens.
    IF p_flex_token_activated_at IS NULL
       OR p_flex_token_expires_at IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token activation and expiration timestamps are required';
    END IF;

    -- Expiration must follow activation.
    IF p_flex_token_expires_at <= p_flex_token_activated_at THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token expiration must be later than activation';
    END IF;

    -- Create or restore using the existing lifecycle implementation.
    v_connection_id :=
        public.create_or_restore_broker_connection(
            p_user_id,
            p_broker,
            p_account_alias,
            p_broker_account_id,
            p_flex_query_id,
            p_flex_token
        );

    -- Persist validity metadata in the same transaction.
    UPDATE public.broker_connections
    SET
        flex_token_activated_at = p_flex_token_activated_at,
        flex_token_expires_at = p_flex_token_expires_at
    WHERE id = v_connection_id
      AND user_id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0002',
            MESSAGE = 'Created broker connection could not be updated';
    END IF;

    RETURN v_connection_id;
END;
$function$;

ALTER FUNCTION public.create_or_restore_broker_connection(
    uuid,
    text,
    text,
    text,
    text,
    text,
    timestamptz,
    timestamptz
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.create_or_restore_broker_connection(
    uuid,
    text,
    text,
    text,
    text,
    text,
    timestamptz,
    timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_or_restore_broker_connection(
    uuid,
    text,
    text,
    text,
    text,
    text,
    timestamptz,
    timestamptz
) TO service_role;

-- Disable direct execution of the legacy overload.
-- The validity-aware wrapper calls it as postgres.

REVOKE ALL ON FUNCTION public.create_or_restore_broker_connection(
    uuid,
    text,
    text,
    text,
    text,
    text
) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 4. UPDATE — VALIDITY-AWARE OVERLOAD
--
-- Configuration updates retain existing version behavior.
--
-- Validity updates use optimistic concurrency:
--   - Lock the broker connection row.
--   - Compare the originally loaded validity dates.
--   - Reject stale updates with P0001.
--   - Update credentials/configuration and validity atomically.
--
-- If validity is not being updated, existing dates are untouched.
-- ============================================================

CREATE FUNCTION public.update_broker_connection(
    p_user_id uuid,
    p_broker_connection_id uuid,
    p_account_alias text,
    p_flex_query_id text,
    p_replace_flex_token boolean,
    p_flex_token text,
    p_expected_flex_token_activated_at timestamptz,
    p_expected_flex_token_expires_at timestamptz,
    p_update_token_validity boolean,
    p_flex_token_activated_at timestamptz,
    p_flex_token_expires_at timestamptz
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_version integer;
    v_current_activated_at timestamptz;
    v_current_expires_at timestamptz;
BEGIN
    IF p_replace_flex_token IS NULL
       OR p_update_token_validity IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Update flags are required';
    END IF;

    IF p_replace_flex_token
       AND NOT p_update_token_validity THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token replacement requires updated validity information';
    END IF;

    IF p_replace_flex_token
       AND (
           p_flex_token_activated_at IS NULL
           OR p_flex_token_expires_at IS NULL
       ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token replacement requires activation and expiration timestamps';
    END IF;

    IF p_update_token_validity THEN

        -- New validity dates must be supplied together.
        IF (
            p_flex_token_activated_at IS NULL
        ) <> (
            p_flex_token_expires_at IS NULL
        ) THEN
            RAISE EXCEPTION USING
                ERRCODE = '22023',
                MESSAGE = 'Both token validity timestamps must be supplied together';
        END IF;

        -- Expiration must follow activation.
        IF p_flex_token_activated_at IS NOT NULL
           AND p_flex_token_expires_at <= p_flex_token_activated_at THEN
            RAISE EXCEPTION USING
                ERRCODE = '22023',
                MESSAGE = 'Token expiration must be later than activation';
        END IF;

        -- Lock the active broker connection and read its dates.
        SELECT
            bc.flex_token_activated_at,
            bc.flex_token_expires_at
        INTO
            v_current_activated_at,
            v_current_expires_at
        FROM public.broker_connections AS bc
        WHERE bc.id = p_broker_connection_id
          AND bc.user_id = p_user_id
          AND bc.deleted_at IS NULL
        FOR UPDATE OF bc;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING
                ERRCODE = 'P0002',
                MESSAGE = 'Broker connection was not found or is archived';
        END IF;

        -- Reject stale edits rather than overwriting newer dates.
        IF v_current_activated_at IS DISTINCT FROM
               p_expected_flex_token_activated_at
           OR v_current_expires_at IS DISTINCT FROM
               p_expected_flex_token_expires_at THEN
            RAISE EXCEPTION USING
                ERRCODE = 'P0001',
                MESSAGE = 'Broker connection validity information has changed';
        END IF;

    END IF;

    -- Preserve the existing lifecycle update behavior.
    v_connection_version :=
        public.update_broker_connection(
            p_user_id,
            p_broker_connection_id,
            p_account_alias,
            p_flex_query_id,
            p_replace_flex_token,
            p_flex_token
        );

    -- Save new validity dates in the same transaction.
    IF p_update_token_validity THEN

        UPDATE public.broker_connections
        SET
            flex_token_activated_at = p_flex_token_activated_at,
            flex_token_expires_at = p_flex_token_expires_at
        WHERE id = p_broker_connection_id
          AND user_id = p_user_id
          AND deleted_at IS NULL;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING
                ERRCODE = 'P0002',
                MESSAGE = 'Broker connection could not be updated';
        END IF;

    END IF;

    RETURN v_connection_version;
END;
$function$;

ALTER FUNCTION public.update_broker_connection(
    uuid,
    uuid,
    text,
    text,
    boolean,
    text,
    timestamptz,
    timestamptz,
    boolean,
    timestamptz,
    timestamptz
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.update_broker_connection(
    uuid,
    uuid,
    text,
    text,
    boolean,
    text,
    timestamptz,
    timestamptz,
    boolean,
    timestamptz,
    timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.update_broker_connection(
    uuid,
    uuid,
    text,
    text,
    boolean,
    text,
    timestamptz,
    timestamptz,
    boolean,
    timestamptz,
    timestamptz
) TO service_role;

-- Disable direct execution of the legacy overload.
-- The validity-aware wrapper calls it as postgres.

REVOKE ALL ON FUNCTION public.update_broker_connection(
    uuid,
    uuid,
    text,
    text,
    boolean,
    text
) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 5. DATE-ONLY UPDATE — OPTIMISTIC CONCURRENCY
--
-- This operation deliberately does not increment
-- connection_version.
--
-- Expected dates protect against stale edits overwriting
-- validity dates belonging to a newer token.
--
-- The broker row is locked before comparison and update.
-- ============================================================

CREATE FUNCTION public.update_broker_connection_token_validity(
    p_user_id uuid,
    p_broker_connection_id uuid,
    p_expected_flex_token_activated_at timestamptz,
    p_expected_flex_token_expires_at timestamptz,
    p_flex_token_activated_at timestamptz,
    p_flex_token_expires_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_current_activated_at timestamptz;
    v_current_expires_at timestamptz;
BEGIN
    IF p_user_id IS NULL
       OR p_broker_connection_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'User and broker connection IDs are required';
    END IF;

    -- New timestamps must be supplied together.
    IF (
        p_flex_token_activated_at IS NULL
    ) <> (
        p_flex_token_expires_at IS NULL
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Both token validity timestamps must be supplied together';
    END IF;

    -- Expiration must follow activation.
    IF p_flex_token_activated_at IS NOT NULL
       AND p_flex_token_expires_at <= p_flex_token_activated_at THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token expiration must be later than activation';
    END IF;

    -- Lock the active connection and read its current dates.
    SELECT
        bc.flex_token_activated_at,
        bc.flex_token_expires_at
    INTO
        v_current_activated_at,
        v_current_expires_at
    FROM public.broker_connections AS bc
    WHERE bc.id = p_broker_connection_id
      AND bc.user_id = p_user_id
      AND bc.deleted_at IS NULL
    FOR UPDATE OF bc;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0002',
            MESSAGE = 'Broker connection was not found or is archived';
    END IF;

    -- Reject stale edits instead of overwriting newer dates.
    IF v_current_activated_at IS DISTINCT FROM
           p_expected_flex_token_activated_at
       OR v_current_expires_at IS DISTINCT FROM
           p_expected_flex_token_expires_at THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'Broker connection validity information has changed';
    END IF;

    -- Save only validity metadata.
    UPDATE public.broker_connections
    SET
        flex_token_activated_at = p_flex_token_activated_at,
        flex_token_expires_at = p_flex_token_expires_at,
        updated_at = pg_catalog.clock_timestamp()
    WHERE id = p_broker_connection_id
      AND user_id = p_user_id
      AND deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0002',
            MESSAGE = 'Broker connection was not found or is archived';
    END IF;

    RETURN TRUE;
END;
$function$;

ALTER FUNCTION public.update_broker_connection_token_validity(
    uuid,
    uuid,
    timestamptz,
    timestamptz,
    timestamptz,
    timestamptz
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.update_broker_connection_token_validity(
    uuid,
    uuid,
    timestamptz,
    timestamptz,
    timestamptz,
    timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.update_broker_connection_token_validity(
    uuid,
    uuid,
    timestamptz,
    timestamptz,
    timestamptz,
    timestamptz
) TO service_role;

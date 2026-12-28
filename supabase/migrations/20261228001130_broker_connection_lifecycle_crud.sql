
-- ============================================================
-- BROKER CONNECTION LIFECYCLE — CRUD AND SYNC SAFEGUARDS
-- Migration: 20261228001130
--
-- Purpose:
-- 1. Add archive state and connection versioning.
-- 2. Secure create / restore / edit / archive operations.
-- 3. Prevent stale broker syncs from replacing executions.
-- 4. Remove direct authenticated access to Flex tokens.
-- 5. Restrict direct table mutation privileges.
--
-- Historical executions and account identity are preserved.
-- ============================================================


-- ============================================================
-- 1. BROKER CONNECTION LIFECYCLE COLUMNS
-- ============================================================

ALTER TABLE public.broker_connections
    ADD COLUMN deleted_at timestamptz,
    ADD COLUMN connection_version integer NOT NULL DEFAULT 1;

ALTER TABLE public.broker_connections
    ADD CONSTRAINT broker_connections_connection_version_positive
        CHECK (connection_version >= 1),
    ADD CONSTRAINT broker_connections_archived_credentials_cleared
        CHECK (
            deleted_at IS NULL
            OR (
                is_active IS FALSE
                AND flex_token = ''
                AND flex_query_id = ''
            )
        );

COMMENT ON COLUMN public.broker_connections.deleted_at IS
    'Timestamp when this broker connection was archived.';

COMMENT ON COLUMN public.broker_connections.connection_version IS
    'Incremented when broker connection configuration or lifecycle changes. Used to reject stale sync operations.';


-- ============================================================
-- 2. CREATE OR RESTORE BROKER CONNECTION
--
-- Existing archived account:
--   - Restore the same database row.
--   - Replace credentials with freshly supplied credentials.
--   - Increment connection_version.
--
-- Existing non-archived account:
--   - Reject duplicate connection.
--
-- New account:
--   - Insert a new row.
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_or_restore_broker_connection(
    p_user_id uuid,
    p_broker text,
    p_account_alias text,
    p_broker_account_id text,
    p_flex_query_id text,
    p_flex_token text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_id uuid;
    v_broker text;
    v_account_alias text;
    v_broker_account_id text;
    v_flex_query_id text;
    v_flex_token text;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'User ID is required';
    END IF;

    IF p_broker IS NULL
       OR pg_catalog.btrim(p_broker) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_broker)) > 32
       OR p_broker ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid broker';
    END IF;

    IF p_account_alias IS NULL
       OR pg_catalog.btrim(p_account_alias) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_account_alias)) > 100
       OR p_account_alias ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid account alias';
    END IF;

    IF p_broker_account_id IS NULL
       OR pg_catalog.btrim(p_broker_account_id) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_broker_account_id)) > 128
       OR p_broker_account_id ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid broker account ID';
    END IF;

    IF p_flex_query_id IS NULL
       OR pg_catalog.btrim(p_flex_query_id) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_flex_query_id)) > 128
       OR p_flex_query_id ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid Flex Query ID';
    END IF;

    IF p_flex_token IS NULL
       OR pg_catalog.btrim(p_flex_token) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_flex_token)) > 256
       OR p_flex_token ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid Flex token';
    END IF;

    v_broker := pg_catalog.upper(pg_catalog.btrim(p_broker));
    v_account_alias := pg_catalog.btrim(p_account_alias);
    v_broker_account_id := pg_catalog.btrim(p_broker_account_id);
    v_flex_query_id := pg_catalog.btrim(p_flex_query_id);
    v_flex_token := pg_catalog.btrim(p_flex_token);

    INSERT INTO public.broker_connections AS existing (
        user_id,
        broker,
        account_alias,
        broker_account_id,
        flex_query_id,
        flex_token,
        is_active,
        deleted_at,
        connection_version,
        updated_at
    )
    VALUES (
        p_user_id,
        v_broker,
        v_account_alias,
        v_broker_account_id,
        v_flex_query_id,
        v_flex_token,
        TRUE,
        NULL,
        1,
        pg_catalog.clock_timestamp()
    )
    ON CONFLICT (user_id, broker_account_id)
    DO UPDATE SET
        broker = EXCLUDED.broker,
        account_alias = EXCLUDED.account_alias,
        flex_query_id = EXCLUDED.flex_query_id,
        flex_token = EXCLUDED.flex_token,
        is_active = TRUE,
        deleted_at = NULL,
        connection_version = existing.connection_version + 1,
        updated_at = pg_catalog.clock_timestamp()
    WHERE existing.deleted_at IS NOT NULL
    RETURNING id INTO v_connection_id;

    IF v_connection_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '23505',
            MESSAGE = 'This broker account is already connected';
    END IF;

    RETURN v_connection_id;
END;
$function$;


-- ============================================================
-- 3. UPDATE BROKER CONNECTION
--
-- Broker account identity is immutable.
-- The token is only replaced when explicitly requested.
-- Every edit increments connection_version.
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_broker_connection(
    p_user_id uuid,
    p_broker_connection_id uuid,
    p_account_alias text,
    p_flex_query_id text,
    p_replace_flex_token boolean,
    p_flex_token text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_version integer;
    v_account_alias text;
    v_flex_query_id text;
    v_flex_token text;
BEGIN
    IF p_user_id IS NULL
       OR p_broker_connection_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'User and broker connection IDs are required';
    END IF;

    IF p_replace_flex_token IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Token replacement flag is required';
    END IF;

    IF p_account_alias IS NULL
       OR pg_catalog.btrim(p_account_alias) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_account_alias)) > 100
       OR p_account_alias ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid account alias';
    END IF;

    IF p_flex_query_id IS NULL
       OR pg_catalog.btrim(p_flex_query_id) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_flex_query_id)) > 128
       OR p_flex_query_id ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Invalid Flex Query ID';
    END IF;

    IF p_replace_flex_token THEN
        IF p_flex_token IS NULL
           OR pg_catalog.btrim(p_flex_token) = ''
           OR pg_catalog.char_length(pg_catalog.btrim(p_flex_token)) > 256
           OR p_flex_token ~ '[[:cntrl:]]' THEN
            RAISE EXCEPTION USING
                ERRCODE = '22023',
                MESSAGE = 'Invalid replacement Flex token';
        END IF;

        v_flex_token := pg_catalog.btrim(p_flex_token);
    END IF;

    v_account_alias := pg_catalog.btrim(p_account_alias);
    v_flex_query_id := pg_catalog.btrim(p_flex_query_id);

    UPDATE public.broker_connections
    SET
        account_alias = v_account_alias,
        flex_query_id = v_flex_query_id,
        flex_token = CASE
            WHEN p_replace_flex_token THEN v_flex_token
            ELSE flex_token
        END,
        connection_version = connection_version + 1,
        updated_at = pg_catalog.clock_timestamp()
    WHERE id = p_broker_connection_id
      AND user_id = p_user_id
      AND deleted_at IS NULL
    RETURNING connection_version
    INTO v_connection_version;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0002',
            MESSAGE = 'Broker connection was not found or is archived';
    END IF;

    RETURN v_connection_version;
END;
$function$;


-- ============================================================
-- 4. ARCHIVE BROKER CONNECTION
--
-- Archive semantics:
--   - is_active = false
--   - deleted_at = current timestamp
--   - Clear Flex token and Query ID.
--   - Preserve broker account identity and alias.
--   - Preserve historical sync metadata.
--   - Preserve all executions and trading history.
--
-- Repeated archive calls are idempotent.
-- ============================================================

CREATE OR REPLACE FUNCTION public.archive_broker_connection(
    p_user_id uuid,
    p_broker_connection_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_version integer;
    v_deleted_at timestamptz;
BEGIN
    IF p_user_id IS NULL
       OR p_broker_connection_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'User and broker connection IDs are required';
    END IF;

    SELECT
        connection_version,
        deleted_at
    INTO
        v_connection_version,
        v_deleted_at
    FROM public.broker_connections
    WHERE id = p_broker_connection_id
      AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0002',
            MESSAGE = 'Broker connection was not found';
    END IF;

    IF v_deleted_at IS NOT NULL THEN
        RETURN v_connection_version;
    END IF;

    UPDATE public.broker_connections
    SET
        is_active = FALSE,
        deleted_at = pg_catalog.clock_timestamp(),
        flex_token = '',
        flex_query_id = '',
        connection_version = connection_version + 1,
        updated_at = pg_catalog.clock_timestamp()
    WHERE id = p_broker_connection_id
      AND user_id = p_user_id
    RETURNING connection_version
    INTO v_connection_version;

    RETURN v_connection_version;
END;
$function$;


-- ============================================================
-- 5. REPLACE BROKER EXECUTIONS — CONNECTION VERSION GUARD
--
-- The broker connection row is locked before execution
-- replacement.
--
-- Sync and archive are serialized:
--
-- Sync gets lock first:
--   Replacement finishes, then archive proceeds.
--
-- Archive gets lock first:
--   Sync wakes, detects inactive/archived state, and fails.
--
-- A sync from an older credential version is rejected.
--
-- Existing execution replacement behavior is preserved.
-- Manual executions remain excluded from deletion.
-- ============================================================

-- Disable the old RPC signature. It does not contain the
-- connection ID or version required for lifecycle protection.

REVOKE ALL ON FUNCTION public.replace_broker_executions_atomically(
    uuid,
    text,
    text[],
    jsonb
) FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION public.replace_broker_executions_atomically(
    p_user_id uuid,
    p_broker_connection_id uuid,
    p_connection_version integer,
    p_account text,
    p_execution_dates text[],
    p_executions jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    inserted_count integer;
BEGIN
    IF p_user_id IS NULL
       OR p_broker_connection_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'User and broker connection IDs are required';
    END IF;

    IF p_connection_version IS NULL
       OR p_connection_version < 1 THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'A valid connection version is required';
    END IF;

    IF p_account IS NULL
       OR pg_catalog.btrim(p_account) = '' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Account is required';
    END IF;

    IF p_execution_dates IS NULL
       OR pg_catalog.array_length(p_execution_dates, 1) IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Execution dates are required';
    END IF;

    IF p_executions IS NULL
       OR pg_catalog.jsonb_typeof(p_executions) <> 'array' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Executions must be a JSON array';
    END IF;

    -- Reject empty replacement payloads.
    -- Never allow a replacement operation to delete a window
    -- without providing replacement executions.

    IF pg_catalog.jsonb_array_length(p_executions) = 0 THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'At least one replacement execution is required';
    END IF;


    -- Execution dates must contain usable values.

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.unnest(p_execution_dates) AS requested_date(value)
        WHERE requested_date.value IS NULL
           OR pg_catalog.btrim(requested_date.value) = ''
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Execution dates contain invalid values';
    END IF;


    -- Every incoming execution must belong to the exact
    -- account and date window requested for replacement.
    --
    -- Broker imports must have a valid broker contract key.
    -- Manual executions cannot enter this RPC.

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_to_recordset(p_executions) AS x(
            date text,
            contract_key text,
            account text
        )
        WHERE x.account IS DISTINCT FROM p_account
           OR x.date IS NULL
           OR NOT (x.date = ANY(p_execution_dates))
           OR x.contract_key IS NULL
           OR pg_catalog.btrim(x.contract_key) = ''
           OR pg_catalog.upper(
                pg_catalog.btrim(x.contract_key)
              ) LIKE 'MANUAL-%'
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Replacement executions contain invalid account, date, or contract identity';
    END IF;

    -- Every requested replacement date must contain
    -- at least one incoming execution.
    --
    -- Prevents deletion of dates that have no replacement data.

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.unnest(p_execution_dates) AS requested_date(value)
        WHERE NOT EXISTS (
            SELECT 1
            FROM pg_catalog.jsonb_to_recordset(p_executions) AS x(
                date text
            )
            WHERE x.date = requested_date.value
        )
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Every replacement date must contain at least one execution';
    END IF;

    -- Lock and validate the exact broker connection.
    -- This lock is shared with the archive and update lifecycle.

    PERFORM 1
    FROM public.broker_connections AS bc
    WHERE bc.id = p_broker_connection_id
      AND bc.user_id = p_user_id
      AND bc.broker_account_id = p_account
      AND bc.is_active IS TRUE
      AND bc.deleted_at IS NULL
      AND bc.connection_version = p_connection_version
    FOR UPDATE OF bc;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'Broker connection changed or is no longer active';
    END IF;

    -- Delete the matching broker execution window.
    -- Never delete Manual Entry executions.

    DELETE FROM public.executions
    WHERE user_id = p_user_id
      AND account = p_account
      AND date = ANY(p_execution_dates)
      AND contract_key IS NOT NULL
      AND pg_catalog.upper(
            pg_catalog.btrim(contract_key)
          ) NOT LIKE 'MANUAL-%';

    -- Insert fresh normalized broker executions.

    INSERT INTO public.executions (
        id,
        broker_execution_id,
        broker_order_id,
        date,
        execution_timestamp,
        ticker,
        contract,
        contract_key,
        exchange,
        action,
        side,
        quantity,
        execution_price,
        execution_value,
        fees,
        currency,
        fee_currency,
        account,
        asset_type,
        multiplier,
        user_id
    )
    SELECT
        x.id,
        x.broker_execution_id,
        x.broker_order_id,
        x.date,
        x.execution_timestamp,
        x.ticker,
        x.contract,
        x.contract_key,
        x.exchange,
        x.action,
        x.side,
        x.quantity,
        x.execution_price,
        x.execution_value,
        x.fees,
        x.currency,
        x.fee_currency,
        x.account,
        x.asset_type,
        x.multiplier,
        p_user_id
    FROM pg_catalog.jsonb_to_recordset(p_executions) AS x(
        id text,
        broker_execution_id text,
        broker_order_id text,
        date text,
        execution_timestamp text,
        ticker text,
        contract text,
        contract_key text,
        exchange text,
        action text,
        side text,
        quantity numeric,
        execution_price numeric,
        execution_value numeric,
        fees numeric,
        currency text,
        fee_currency text,
        account text,
        asset_type text,
        multiplier numeric
    );

    GET DIAGNOSTICS inserted_count = ROW_COUNT;

    RETURN inserted_count;
END;
$function$;


-- ============================================================
-- 6. FUNCTION OWNERSHIP
-- ============================================================

ALTER FUNCTION public.create_or_restore_broker_connection(
    uuid, text, text, text, text, text
) OWNER TO postgres;

ALTER FUNCTION public.update_broker_connection(
    uuid, uuid, text, text, boolean, text
) OWNER TO postgres;

ALTER FUNCTION public.archive_broker_connection(
    uuid, uuid
) OWNER TO postgres;

ALTER FUNCTION public.replace_broker_executions_atomically(
    uuid, uuid, integer, text, text[], jsonb
) OWNER TO postgres;


-- ============================================================
-- 7. FUNCTION EXECUTION PRIVILEGES
--
-- These are privileged server operations.
-- Only the service_role may execute them.
-- ============================================================

REVOKE ALL ON FUNCTION public.create_or_restore_broker_connection(
    uuid, text, text, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_broker_connection(
    uuid, uuid, text, text, boolean, text
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.archive_broker_connection(
    uuid, uuid
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.replace_broker_executions_atomically(
    uuid, uuid, integer, text, text[], jsonb
) FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.create_or_restore_broker_connection(
    uuid, text, text, text, text, text
) TO service_role;

GRANT EXECUTE ON FUNCTION public.update_broker_connection(
    uuid, uuid, text, text, boolean, text
) TO service_role;

GRANT EXECUTE ON FUNCTION public.archive_broker_connection(
    uuid, uuid
) TO service_role;

GRANT EXECUTE ON FUNCTION public.replace_broker_executions_atomically(
    uuid, uuid, integer, text, text[], jsonb
) TO service_role;

-- Remove obsolete direct-write RLS policies.
-- All broker lifecycle mutations must use privileged RPCs.

DROP POLICY IF EXISTS
    "Users can insert own broker connections"
ON public.broker_connections;

DROP POLICY IF EXISTS
    "Users can update own broker connections"
ON public.broker_connections;

DROP POLICY IF EXISTS
    "Users can delete own broker connections"
ON public.broker_connections;


-- Restrict the read policy to authenticated users.

ALTER POLICY
    "Users can view own broker connections"
ON public.broker_connections
TO authenticated;

-- ============================================================
-- 8. REMOVE DIRECT TABLE PRIVILEGES
--
-- Authenticated clients:
--   - Read approved non-secret columns only.
--   - Cannot insert, update, delete, truncate, or alter grants.
--
-- Service role:
--   - May read all columns for server-side broker sync.
--   - May update sync metadata only.
--   - Cannot directly insert, delete, or truncate.
--
-- All lifecycle mutations use the privileged RPC functions.
-- ============================================================

REVOKE ALL PRIVILEGES
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


-- Remove any existing column-level privileges as well.

REVOKE SELECT (
    id,
    user_id,
    broker,
    flex_query_id,
    flex_token,
    is_active,
    created_at,
    updated_at,
    account_alias,
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    broker_account_id,
    deleted_at,
    connection_version
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


REVOKE INSERT (
    id,
    user_id,
    broker,
    flex_query_id,
    flex_token,
    is_active,
    created_at,
    updated_at,
    account_alias,
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    broker_account_id,
    deleted_at,
    connection_version
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


REVOKE UPDATE (
    id,
    user_id,
    broker,
    flex_query_id,
    flex_token,
    is_active,
    created_at,
    updated_at,
    account_alias,
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    broker_account_id,
    deleted_at,
    connection_version
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


REVOKE REFERENCES (
    id,
    user_id,
    broker,
    flex_query_id,
    flex_token,
    is_active,
    created_at,
    updated_at,
    account_alias,
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    broker_account_id,
    deleted_at,
    connection_version
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 9. AUTHENTICATED READ-ONLY ALLOWLIST
--
-- Flex token is intentionally excluded.
-- ============================================================

GRANT SELECT (
    id,
    user_id,
    broker,
    flex_query_id,
    is_active,
    created_at,
    updated_at,
    account_alias,
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    broker_account_id,
    deleted_at
)
ON TABLE public.broker_connections
TO authenticated;


-- ============================================================
-- 10. SERVER-ONLY TABLE ACCESS
-- ============================================================

GRANT SELECT
ON TABLE public.broker_connections
TO service_role;


GRANT UPDATE (
    last_sync_at,
    last_sync_status,
    last_sync_error,
    last_sync_execution_count,
    sync_cursor_date,
    updated_at
)
ON TABLE public.broker_connections
TO service_role;


-- ============================================================
-- MIGRATION COMPLETE
-- ============================================================

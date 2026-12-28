BEGIN;

-- ============================================================
-- 1. TOKEN VERIFICATION TIMESTAMP
-- ============================================================

ALTER TABLE public.broker_connections
    ADD COLUMN flex_token_verified_at timestamptz;

COMMENT ON COLUMN public.broker_connections.flex_token_verified_at IS
    'Timestamp when the currently configured Flex Token and Flex Query were last successfully verified with IBKR.';


-- ============================================================
-- 2. COLUMN PERMISSIONS
--
-- Authenticated users may read the timestamp.
-- Only the privileged RPC may update it.
-- ============================================================

REVOKE SELECT (
    flex_token_verified_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated;

GRANT SELECT (
    flex_token_verified_at
)
ON TABLE public.broker_connections
TO authenticated;

REVOKE INSERT (
    flex_token_verified_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;

REVOKE UPDATE (
    flex_token_verified_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;

REVOKE REFERENCES (
    flex_token_verified_at
)
ON TABLE public.broker_connections
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 3. AUTOMATICALLY CLEAR STALE VERIFICATION
--
-- Verification belongs to the saved Token + Query pair.
-- Changing either credential invalidates the previous result.
-- ============================================================

CREATE OR REPLACE FUNCTION public.reset_broker_connection_token_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.flex_token IS DISTINCT FROM OLD.flex_token
       OR NEW.flex_query_id IS DISTINCT FROM OLD.flex_query_id THEN

        NEW.flex_token_verified_at := NULL;

    END IF;

    RETURN NEW;
END;
$function$;

ALTER FUNCTION public.reset_broker_connection_token_verification()
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.reset_broker_connection_token_verification()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER broker_connections_reset_token_verification
BEFORE UPDATE OF flex_token, flex_query_id
ON public.broker_connections
FOR EACH ROW
EXECUTE FUNCTION public.reset_broker_connection_token_verification();


-- ============================================================
-- 4. RECORD TOKEN VERIFICATION
--
-- p_verified = TRUE:
--   Save the successful verification timestamp.
--
-- p_verified = FALSE:
--   Clear the previous verification after an explicit
--   IBKR token or query rejection.
--
-- The expected connection version prevents a stale test
-- from verifying a newer broker configuration.
-- ============================================================

CREATE FUNCTION public.set_broker_connection_token_verification(
    p_user_id uuid,
    p_broker_connection_id uuid,
    p_expected_connection_version integer,
    p_verified boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF p_user_id IS NULL
       OR p_broker_connection_id IS NULL
       OR p_expected_connection_version IS NULL
       OR p_expected_connection_version < 1
       OR p_verified IS NULL THEN

        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'Valid broker verification information is required';

    END IF;

    UPDATE public.broker_connections
    SET flex_token_verified_at =
        CASE
            WHEN p_verified
                THEN pg_catalog.clock_timestamp()
            ELSE NULL
        END
    WHERE id = p_broker_connection_id
      AND user_id = p_user_id
      AND connection_version = p_expected_connection_version
      AND is_active IS TRUE
      AND deleted_at IS NULL
      AND flex_token <> ''
      AND flex_query_id <> '';

    RETURN FOUND;
END;
$function$;

ALTER FUNCTION public.set_broker_connection_token_verification(
    uuid,
    uuid,
    integer,
    boolean
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.set_broker_connection_token_verification(
    uuid,
    uuid,
    integer,
    boolean
)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.set_broker_connection_token_verification(
    uuid,
    uuid,
    integer,
    boolean
)
TO service_role;

COMMIT;
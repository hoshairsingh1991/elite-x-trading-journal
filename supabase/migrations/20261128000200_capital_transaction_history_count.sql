BEGIN;

-- =========================================================
-- CAPITAL MANAGEMENT
-- FILTERED TRANSACTION HISTORY COUNT
-- =========================================================

-- =========================================================
-- 1. PRIVATE IMPLEMENTATION
-- =========================================================

CREATE FUNCTION capital_private.count_transactions_filtered_impl(
    p_status TEXT,
    p_transaction_type TEXT,
    p_account_id UUID,
    p_currency TEXT,
    p_start_date DATE,
    p_end_date DATE,
    p_broker_name TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_total_count BIGINT;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '28000';
    END IF;

    IF p_status IS NOT NULL
       AND p_status NOT IN (
           'PENDING',
           'COMPLETED',
           'CANCELLED'
       ) THEN
        RAISE EXCEPTION 'Invalid transaction status filter.'
            USING ERRCODE = '22023';
    END IF;

    IF p_transaction_type IS NOT NULL
       AND p_transaction_type NOT IN (
           'DEPOSIT',
           'WITHDRAWAL',
           'TRANSFER'
       ) THEN
        RAISE EXCEPTION 'Invalid transaction type filter.'
            USING ERRCODE = '22023';
    END IF;

    IF p_currency IS NOT NULL
       AND p_currency NOT IN (
           'CAD', 'USD', 'EUR', 'GBP', 'JPY', 'INR'
       ) THEN
        RAISE EXCEPTION 'Invalid currency filter.'
            USING ERRCODE = '22023';
    END IF;

    IF p_start_date IS NOT NULL
       AND p_end_date IS NOT NULL
       AND p_start_date > p_end_date THEN
        RAISE EXCEPTION
            'Start date cannot be after end date.'
            USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*)
    INTO v_total_count
    FROM capital_private.transactions AS t
    WHERE t.user_id = v_user_id

      AND (
          p_status IS NULL
          OR t.status = p_status
      )

      AND (
          p_transaction_type IS NULL
          OR t.transaction_type = p_transaction_type
      )

      AND (
          p_account_id IS NULL
          OR t.from_account_id = p_account_id
          OR t.to_account_id = p_account_id
      )

      AND (
          p_currency IS NULL
          OR t.currency = p_currency
          OR (
              t.transaction_type = 'TRANSFER'
              AND t.received_currency = p_currency
          )
      )

      AND (
          p_start_date IS NULL
          OR COALESCE(
              t.effective_date,
              t.transaction_date
          ) >= p_start_date
      )

      AND (
          p_end_date IS NULL
          OR COALESCE(
              t.effective_date,
              t.transaction_date
          ) <= p_end_date
      )

      AND (
          p_broker_name IS NULL
          OR EXISTS (
              SELECT 1
              FROM capital_private.accounts AS a
              WHERE a.user_id = v_user_id
                AND (
                    a.broker_name = p_broker_name
                    OR (
                        p_broker_name = 'Unassigned'
                        AND a.broker_name IS NULL
                    )
                )
                AND (
                    a.id = t.from_account_id
                    OR a.id = t.to_account_id
                )
          )
      );

    RETURN v_total_count;
END;
$function$;

ALTER FUNCTION capital_private.count_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) OWNER TO postgres;

REVOKE ALL ON FUNCTION capital_private.count_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION capital_private.count_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) TO authenticated;


-- =========================================================
-- 2. PUBLIC API WRAPPER
-- =========================================================

CREATE FUNCTION capital_api.count_transactions_filtered(
    p_status TEXT,
    p_transaction_type TEXT,
    p_account_id UUID,
    p_currency TEXT,
    p_start_date DATE,
    p_end_date DATE,
    p_broker_name TEXT
)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT capital_private.count_transactions_filtered_impl(
        p_status,
        p_transaction_type,
        p_account_id,
        p_currency,
        p_start_date,
        p_end_date,
        p_broker_name
    );
$function$;

ALTER FUNCTION capital_api.count_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) OWNER TO postgres;

REVOKE ALL ON FUNCTION capital_api.count_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION capital_api.count_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT
) TO authenticated;


-- =========================================================
-- 3. REFRESH POSTGREST SCHEMA CACHE
-- =========================================================

NOTIFY pgrst, 'reload schema';

COMMIT;
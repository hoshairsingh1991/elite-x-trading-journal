BEGIN;

-- =========================================================
-- CAPITAL MANAGEMENT
-- SERVER-SIDE BROKER FILTER FOR TRANSACTION HISTORY
-- =========================================================

-- =========================================================
-- 1. PRIVATE IMPLEMENTATION
-- =========================================================

CREATE FUNCTION capital_private.list_transactions_filtered_impl(
    p_status TEXT,
    p_transaction_type TEXT,
    p_account_id UUID,
    p_currency TEXT,
    p_start_date DATE,
    p_end_date DATE,
    p_broker_name TEXT,
    p_limit INTEGER,
    p_before_activity_date DATE,
    p_before_id UUID
)
RETURNS SETOF capital_private.transactions
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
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

    IF (p_before_activity_date IS NULL)
       <> (p_before_id IS NULL) THEN
        RAISE EXCEPTION
            'Both pagination cursor values must be provided together.'
            USING ERRCODE = '22023';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
        RAISE EXCEPTION
            'Page size must be between 1 and 100.'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT t.*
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

      -- Currency filter, including either side of transfers.
      AND (
          p_currency IS NULL
          OR t.currency = p_currency
          OR (
              t.transaction_type = 'TRANSFER'
              AND t.received_currency = p_currency
          )
      )

      -- Date filtering uses the canonical activity date.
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

      -- Server-side broker filtering.
      -- Match either account involved in the transaction.
      -- Account ownership is explicitly scoped to the user.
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
      )

      -- Descending keyset pagination.
      AND (
          p_before_activity_date IS NULL
          OR (
              COALESCE(
                  t.effective_date,
                  t.transaction_date
              ),
              t.id
          ) < (
              p_before_activity_date,
              p_before_id
          )
      )

    ORDER BY
        COALESCE(
            t.effective_date,
            t.transaction_date
        ) DESC,
        t.id DESC

    LIMIT p_limit;
END;
$function$;

ALTER FUNCTION capital_private.list_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) OWNER TO postgres;

REVOKE ALL ON FUNCTION capital_private.list_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION capital_private.list_transactions_filtered_impl(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) TO authenticated;


-- =========================================================
-- 2. PUBLIC API WRAPPER
-- =========================================================

CREATE FUNCTION capital_api.list_transactions_filtered(
    p_status TEXT,
    p_transaction_type TEXT,
    p_account_id UUID,
    p_currency TEXT,
    p_start_date DATE,
    p_end_date DATE,
    p_broker_name TEXT,
    p_limit INTEGER,
    p_before_activity_date DATE,
    p_before_id UUID
)
RETURNS TABLE (
    id UUID,
    transaction_type TEXT,
    status TEXT,
    amount NUMERIC,
    currency TEXT,
    from_account_id UUID,
    to_account_id UUID,
    received_amount NUMERIC,
    received_currency TEXT,
    exchange_rate NUMERIC,
    transaction_date DATE,
    effective_date DATE,
    method TEXT,
    counterparty_institution TEXT,
    reference_number TEXT,
    notes TEXT,
    reversal_of_transaction_id UUID,
    reversal_reason TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT
        t.id,
        t.transaction_type,
        t.status,
        t.amount,
        t.currency,
        t.from_account_id,
        t.to_account_id,
        t.received_amount,
        t.received_currency,
        t.exchange_rate,
        t.transaction_date,
        t.effective_date,
        t.method,
        t.counterparty_institution,
        t.reference_number,
        t.notes,
        t.reversal_of_transaction_id,
        t.reversal_reason,
        t.created_at,
        t.updated_at
    FROM capital_private.list_transactions_filtered_impl(
        p_status,
        p_transaction_type,
        p_account_id,
        p_currency,
        p_start_date,
        p_end_date,
        p_broker_name,
        p_limit,
        p_before_activity_date,
        p_before_id
    ) AS t;
$function$;

ALTER FUNCTION capital_api.list_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) OWNER TO postgres;

REVOKE ALL ON FUNCTION capital_api.list_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION capital_api.list_transactions_filtered(
    TEXT, TEXT, UUID, TEXT, DATE, DATE, TEXT,
    INTEGER, DATE, UUID
) TO authenticated;


-- =========================================================
-- 3. REFRESH POSTGREST SCHEMA CACHE
-- =========================================================

NOTIFY pgrst, 'reload schema';

COMMIT;
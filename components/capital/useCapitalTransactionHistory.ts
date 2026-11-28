"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type {
  CapitalTransaction,
  CurrencyCode,
} from "@/lib/capital/types";

import {
  countCapitalTransactions,
  loadCapitalTransactions,
  type CapitalTransactionCursor,
} from "@/lib/storage/supabaseCapitalTransactionStorage";

// =====================================================
// CONSTANTS
// =====================================================

const HISTORY_PAGE_SIZE = 6;

// =====================================================
// INPUT TYPES
// =====================================================

type UseCapitalTransactionHistoryOptions = {
  startDate: string | null;
  endDate: string | null;
  accountId: string | null;
  currency: CurrencyCode | null;
  broker: string;
  refreshKey: number;
};

// =====================================================
// HOOK
// =====================================================

export function useCapitalTransactionHistory({
  startDate,
  endDate,
  accountId,
  currency,
  broker,
  refreshKey,
}: UseCapitalTransactionHistoryOptions) {
  // ===================================================
  // STATE
  // ===================================================

  const [transactions, setTransactions] =
    useState<CapitalTransaction[]>([]);

  const [currentPage, setCurrentPage] = useState(1);

  const [totalCount, setTotalCount] = useState(0);

  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  // ===================================================
  // REFS
  // ===================================================

  const transactionsRef = useRef<CapitalTransaction[]>([]);

  const cursorRef =
    useRef<CapitalTransactionCursor | null>(null);

  const hasMoreRef = useRef(false);

  const requestVersionRef = useRef(0);

  const isFetchingRef = useRef(false);

  // ===================================================
  // SERVER FILTERS
  // ===================================================

  const serverFilters = useMemo(
    () => ({
      startDate,
      endDate,
      accountId,
      currency,
      brokerName: broker === "ALL" ? null : broker,
    }),
    [
      startDate,
      endDate,
      accountId,
      currency,
      broker,
    ]
  );

  // ===================================================
  // PAGE COUNT
  // ===================================================

  const pageCount = Math.ceil(
    totalCount / HISTORY_PAGE_SIZE
  );

  // ===================================================
  // APPEND SERVER BATCH
  // ===================================================

  const appendBatch = useCallback(
    (
      page: Awaited<ReturnType<typeof loadCapitalTransactions>>,
      requestVersion: number
    ) => {
      if (requestVersion !== requestVersionRef.current) {
        return;
      }

      const updatedTransactions = [
        ...transactionsRef.current,
        ...page.transactions,
      ];

      transactionsRef.current = updatedTransactions;

      cursorRef.current = page.nextCursor;

      hasMoreRef.current = page.hasMore;

      setTransactions(updatedTransactions);

      setHasMore(page.hasMore);
    },
    []
  );

  // ===================================================
  // FETCH UNTIL REQUIRED RECORD COUNT
  // ===================================================

  const fetchUntil = useCallback(
    async (
      requiredCount: number,
      requestVersion: number
    ) => {
      while (
        transactionsRef.current.length < requiredCount &&
        hasMoreRef.current
      ) {
        if (requestVersion !== requestVersionRef.current) {
          return;
        }

        const cursor = cursorRef.current;

        if (!cursor) {
          hasMoreRef.current = false;
          setHasMore(false);
          break;
        }

        const page = await loadCapitalTransactions(
          serverFilters,
          cursor
        );

        if (requestVersion !== requestVersionRef.current) {
          return;
        }

        appendBatch(page, requestVersion);
      }
    },
    [serverFilters, appendBatch]
  );

  // ===================================================
  // INITIAL LOAD / FILTER RESET
  // ===================================================

  useEffect(() => {
    const requestVersion = ++requestVersionRef.current;

    let active = true;

    transactionsRef.current = [];

    cursorRef.current = null;

    hasMoreRef.current = false;

    isFetchingRef.current = true;

    setTransactions([]);

    setCurrentPage(1);

    setTotalCount(0);

    setHasMore(false);

    setError(null);

    setLoading(true);

    async function loadInitialPage() {
      try {
        // Fetch the first transaction batch and exact
        // filtered count concurrently.
        const [page, count] = await Promise.all([
          loadCapitalTransactions(serverFilters, null),
          countCapitalTransactions(serverFilters),
        ]);

        if (
          !active ||
          requestVersion !== requestVersionRef.current
        ) {
          return;
        }

        setTotalCount(count);

        appendBatch(page, requestVersion);

        // Load additional batches only if the first
        // six visible records require them.
        await fetchUntil(
          Math.min(HISTORY_PAGE_SIZE, count),
          requestVersion
        );
      } catch (loadError) {
        if (
          active &&
          requestVersion === requestVersionRef.current
        ) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Failed to load transaction history."
          );
        }
      } finally {
        if (
          active &&
          requestVersion === requestVersionRef.current
        ) {
          isFetchingRef.current = false;
          setLoading(false);
        }
      }
    }

    void loadInitialPage();

    return () => {
      active = false;

      if (requestVersionRef.current === requestVersion) {
        requestVersionRef.current += 1;
      }
    };
  }, [
    serverFilters,
    appendBatch,
    fetchUntil,
    refreshKey,
  ]);

  // ===================================================
  // PAGE NAVIGATION
  // ===================================================

  const goToPage = useCallback(
    async (pageNumber: number) => {
      if (
        !Number.isInteger(pageNumber) ||
        pageNumber < 1 ||
        pageNumber > pageCount ||
        isFetchingRef.current
      ) {
        return;
      }

      if (pageNumber === currentPage) {
        return;
      }

      const pageStartIndex =
        (pageNumber - 1) * HISTORY_PAGE_SIZE;

      const requiredCount = Math.min(
        pageNumber * HISTORY_PAGE_SIZE,
        totalCount
      );

      // Navigate immediately when the required records
      // are already present in the local cache.
      if (requiredCount <= transactionsRef.current.length) {
        setCurrentPage(pageNumber);
        return;
      }

      const requestVersion = requestVersionRef.current;

      isFetchingRef.current = true;

      setLoading(true);

      setError(null);

      try {
        await fetchUntil(
          requiredCount,
          requestVersion
        );

        if (requestVersion !== requestVersionRef.current) {
          return;
        }

        if (pageStartIndex < transactionsRef.current.length) {
          setCurrentPage(pageNumber);
        }
      } catch (loadError) {
        if (requestVersion === requestVersionRef.current) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Failed to load transaction history."
          );
        }
      } finally {
        if (requestVersion === requestVersionRef.current) {
          isFetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [
      currentPage,
      pageCount,
      totalCount,
      fetchUntil,
    ]
  );

  // ===================================================
  // VISIBLE PAGE DATA
  // ===================================================

  const pageStartIndex =
    (currentPage - 1) * HISTORY_PAGE_SIZE;

  const pageTransactions = transactions.slice(
    pageStartIndex,
    pageStartIndex + HISTORY_PAGE_SIZE
  );

  const showingFrom =
    totalCount === 0 ? 0 : pageStartIndex + 1;

  const showingTo = Math.min(
    currentPage * HISTORY_PAGE_SIZE,
    totalCount
  );

  const hasPreviousPage = currentPage > 1;

  const hasNextPage = currentPage < pageCount;

  // ===================================================
  // RETURN
  // ===================================================

  return {
    transactions: pageTransactions,
    currentPage,
    pageCount,
    totalCount,
    showingFrom,
    showingTo,
    hasPreviousPage,
    hasNextPage,
    loading,
    error,
    goToPage,
  };
}
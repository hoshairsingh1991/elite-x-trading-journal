
import type {
  BrokerageAccount,
  CapitalTransaction,
} from "@/lib/capital/types";

import {
  formatMoney,
  formatDate,
} from "@/lib/capital/formatters";

import {
  getTypeLabel,
} from "@/lib/capital/calculations";

import {
  getAccountName,
  getAccountById,
} from "@/lib/capital/helpers";

import { StatusBadge } from "@/components/capital/StatusBadge";
import { TypeIcon } from "@/components/capital/CapitalTypeIcon";

import {
  CheckCircle2,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";


type RecentTransactionsTableProps = {
  transactions: CapitalTransaction[];
  accounts: BrokerageAccount[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onEdit: (transaction: CapitalTransaction) => void;
  onView: (transaction: CapitalTransaction) => void;
  onCompletePending: (transaction: CapitalTransaction) => void;
  onCancelPending: (transaction: CapitalTransaction) => void;
  onDelete: (transaction: CapitalTransaction) => void;

  currentPage: number;
  pageCount: number;
  showingFrom: number;
  showingTo: number;
  totalCount: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
  onPageChange: (page: number) => void;
};

function getAccountStatusLabel(
  account: BrokerageAccount | undefined
): string {
  if (!account) return "—";

  return account.status === "ACTIVE"
    ? "Active"
    : "Archived";
}

export default function RecentTransactionsTable({
  transactions,
  accounts,
  loading,
  error,
  onRetry,
  onEdit,
  onView,
  onCompletePending,
  onCancelPending,
  onDelete,
  currentPage,
  pageCount,
  showingFrom,
  showingTo,
  totalCount,
  hasPreviousPage,
  hasNextPage,
  onPageChange,
}: RecentTransactionsTableProps) {

  const placeholderRowCount = Math.max(
    0,
    6 - transactions.length
  );

    const visiblePageNumbers: Array<number | "ellipsis"> = (() => {
    if (pageCount <= 5) {
      return Array.from(
        { length: pageCount },
        (_, index) => index + 1
      );
    }

    if (currentPage <= 3) {
      return [1, 2, 3, 4, "ellipsis", pageCount];
    }

    if (currentPage >= pageCount - 2) {
      return [
        1,
        "ellipsis",
        pageCount - 3,
        pageCount - 2,
        pageCount - 1,
        pageCount,
      ];
    }

    return [
      1,
      "ellipsis",
      currentPage - 1,
      currentPage,
      currentPage + 1,
      "ellipsis",
      pageCount,
    ];
  })();

  return (
    <section className="relative left-3 mt-5 w-[98%] min-w-0 overflow-hidden rounded-[8px] border border-white/[0.07] bg-[#091321] shadow-[0_6px_20px_rgba(0,0,0,0.16)] transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_10px_28px_rgba(0,0,0,0.28)]">

      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">

        <div className="relative left-4">
          <div className="h-1" />

         <h2 className="text-[14px] font-semibold text-white">
  Transaction History
</h2>

<p className="mt-1 text-[12px] text-slate-500">
  Deposits, withdrawals and transfers
</p>

          <div className="h-1" />
        </div>

        <span className="relative right-4 inline-flex h-[28px] w-[80px] items-center justify-center rounded-[8px] border border-white/[0.07] bg-white/[0.03] px-1 text-[10px] text-slate-400">
          {transactions.length} transactions
        </span>

      </div>

      {/* TABLE */}
      <div className="overflow-x-auto">

        <table className="w-full table-fixed border-collapse text-left">

          <thead>
            <tr className="border-b border-white/[0.06] bg-white/[0.015]">

{[
  "Date",
  "Type",
  "Account / Description",
  "Method",
  "Amount",
  "Status",
  "Account Status",
  "Actions",
].map((heading) => (
                <th
                  key={heading}
                  className="whitespace-nowrap px-2 py-3 text-center text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500"
                >
                  {heading}
                </th>
              ))}

            </tr>
          </thead>

<tbody>
  {transactions.map((transaction) => {
    const isDeposit =
      transaction.type === "DEPOSIT";

    const isWithdrawal =
      transaction.type === "WITHDRAWAL";

    const description =
      transaction.type === "TRANSFER"
        ? `${getAccountName(accounts, transaction.fromAccountId)} → ${getAccountName(accounts, transaction.toAccountId)}`
        : transaction.type === "DEPOSIT"
          ? getAccountName(accounts, transaction.toAccountId)
          : getAccountName(accounts, transaction.fromAccountId);

    const accountStatus =
      transaction.type === "TRANSFER"
        ? `${getAccountStatusLabel(
            getAccountById(accounts, transaction.fromAccountId)
          )} → ${getAccountStatusLabel(
            getAccountById(accounts, transaction.toAccountId)
          )}`
        : transaction.type === "DEPOSIT"
          ? getAccountStatusLabel(
              getAccountById(accounts, transaction.toAccountId)
            )
          : getAccountStatusLabel(
              getAccountById(accounts, transaction.fromAccountId)
            );

    return (
<tr
  key={transaction.id}
  tabIndex={0}
  aria-label={`View ${getTypeLabel(transaction.type)} transaction details`}
  onClick={() => onView(transaction)}
  onKeyDown={(event) => {
    if (event.target !== event.currentTarget) return;

    if (event.key !== "Enter" && event.key !== " ") return;

    event.preventDefault();
    onView(transaction);
  }}
  className="h-[48px] cursor-pointer border-b border-white/[0.045] transition hover:bg-white/[0.025] focus-visible:outline focus-visible:outline-1 focus-visible:outline-blue-500/60"
>

                  <td className="px-2 py-3.5 text-center text-[12px] text-slate-400 tabular-nums">
                    {formatDate(transaction.date)}
                  </td>

                  <td className="px-2 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <TypeIcon type={transaction.type} />

                      <span className="whitespace-nowrap text-[12px] font-medium text-slate-300">
                        {getTypeLabel(transaction.type)}
                      </span>
                    </div>
                  </td>

                  <td className="px-2 py-3.5 text-center">

                    <p className="text-[12px] font-semibold text-slate-200">
                      {description}
                    </p>

                    {transaction.type !== "TRANSFER" && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        {transaction.counterpartyInstitution ||
                          transaction.referenceNumber}
                      </p>
                    )}

                  </td>



                  <td className="px-2 py-3.5 text-center text-[12px] text-slate-400">
                    {transaction.method}
                  </td>

                  <td
                    className={`px-2 py-3.5 text-center text-[12px] font-semibold tabular-nums ${
                      isDeposit
                        ? "text-emerald-400"
                        : isWithdrawal
                          ? "text-rose-400"
                          : "text-blue-300"
                    }`}
                  >
                    {isDeposit
                      ? "+"
                      : isWithdrawal
                        ? "−"
                        : ""}
                    {transaction.currency}{" "}
                    {formatMoney(transaction.amount)}
                  </td>

                  <td className="px-2 py-3.5 text-center">
                    <div className="flex justify-center">
                      <StatusBadge status={transaction.status} />
                    </div>
                  </td>

{/* ACCOUNT STATUS */}
<td className="px-2 py-3.5 text-center">
  <span
    className={`whitespace-nowrap text-[11px] font-semibold ${
      accountStatus.includes("Archived")
        ? "text-amber-400"
        : accountStatus === "—"
          ? "text-slate-500"
          : "text-emerald-400"
    }`}
  >
    {accountStatus}
  </span>
</td>

{/* ACTIONS */}
<td className="px-2 py-3.5 text-center">
  <div className="flex items-center justify-center gap-1.5">

    {transaction.status === "PENDING" ? (
      <>
        {/* COMPLETE */}
        <button
          type="button"
          title="Complete transaction"
          aria-label="Complete pending transaction"
          onClick={(event) => {
  event.stopPropagation();
  onCompletePending(transaction);
}}
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-500 transition-all duration-200 hover:scale-110 hover:bg-emerald-500/[0.08] hover:text-emerald-400"
        >
          <CheckCircle2 size={15} strokeWidth={1.8} />
        </button>

        {/* CANCEL */}
        <button
          type="button"
          title="Cancel transaction"
          aria-label="Cancel pending transaction"
          onClick={(event) => {
  event.stopPropagation();
  onCancelPending(transaction);
}}
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-500 transition-all duration-200 hover:scale-110 hover:bg-rose-500/[0.08] hover:text-rose-400"
        >
          <Trash2 size={14} strokeWidth={1.8} />
        </button>
      </>
    ) : (
      <>
        {/* EDIT — COMPLETED TRANSACTIONS ONLY */}
        {transaction.status === "COMPLETED" && (
          <button
            type="button"
            title="Edit transaction"
            aria-label="Edit transaction"
           onClick={(event) => {
  event.stopPropagation();
  onEdit(transaction);
}}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-500 transition-all duration-200 hover:scale-110 hover:bg-blue-500/[0.08] hover:text-blue-400"
          >
            <Pencil size={14} strokeWidth={1.8} />
          </button>
        )}

{/* ALIGN CANCELLED DELETE WITH OTHER DELETE ICONS */}
{transaction.status === "CANCELLED" && (
  <span
    aria-hidden="true"
    className="h-7 w-7 shrink-0"
  />
)}

        {/* DELETE — COMPLETED AND CANCELLED */}
        {(transaction.status === "COMPLETED" ||
          transaction.status === "CANCELLED") && (
          <button
            type="button"
            title="Delete transaction"
            aria-label="Delete transaction"
            onClick={(event) => {
  event.stopPropagation();
  onDelete(transaction);
}}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-500 transition-all duration-200 hover:scale-110 hover:bg-rose-500/[0.08] hover:text-rose-400"
          >
            <Trash2 size={14} strokeWidth={1.8} />
          </button>
        )}
      </>
    )}

  </div>
</td>

                </tr>
              );
            })}

            {!loading && !error && transactions.length > 0 &&
  Array.from({ length: placeholderRowCount }).map((_, index) => (
    <tr
      key={`placeholder-${index}`}
      className="h-[48px] border-b border-white/[0.045]"
    >
      {Array.from({ length: 8 }).map((_, cellIndex) => (
        <td
          key={cellIndex}
          className="px-2 py-3.5 text-center"
        >
          <span className="text-[12px] text-slate-700">
            —
          </span>
        </td>
      ))}
    </tr>
  ))}

{loading && (
  <tr>
    <td
     colSpan={8}
      className="px-5 py-10 text-center text-[12px] text-slate-500"
    >
      Loading transactions...
    </td>
  </tr>
)}

{!loading && error && (
  <tr>
    <td
      colSpan={8}
      className="px-5 py-10 text-center"
    >
      <div className="flex flex-col items-center gap-3">
        <p className="text-[12px] text-rose-400">
          Failed to load transactions.
        </p>

        <button
          type="button"
          onClick={onRetry}
          className="rounded-[6px] border border-white/[0.10] bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.08]"
        >
          Retry
        </button>
      </div>
    </td>
  </tr>
)}

{!loading && !error && transactions.length === 0 && (
<tr>
  <td
    colSpan={8}
    className="text-center text-[12px] text-slate-500"
    style={{ padding: "6px 10px" }}
  >
    No transactions match the selected filters.
  </td>
</tr>
)}

          </tbody>

        </table>

      </div>

        {/* ================================================= */}
        {/* PAGINATION */}
        {/* ================================================= */}

        <div className="flex h-[40px] items-center justify-between border-t border-white/[0.05] px-5">

          {/* RESULT COUNT */}

          <div className="translate-x-[20px] text-[12px] font-medium tracking-[0.02em] text-slate-500">
            {totalCount === 0 ? (
              loading ? "Loading transactions..." : "No transactions"
            ) : (
              <>
                Showing{" "}
                <span className="text-slate-400">
                  {showingFrom.toLocaleString()}
                </span>
                {"–"}
                <span className="text-slate-400">
                  {showingTo.toLocaleString()}
                </span>
                {" of "}
                <span className="text-slate-400">
                  {totalCount.toLocaleString()}
                </span>
              </>
            )}
          </div>

          {/* PAGE CONTROLS */}

          {pageCount > 1 && (
            <div className="flex items-center gap-1">

              {/* PREVIOUS */}

              <button
                type="button"
                onClick={() =>
                  onPageChange(currentPage - 1)
                }
                disabled={
                  !hasPreviousPage || loading
                }
                aria-label="Previous page"
                className="
                  flex
                  h-[30px]
                  w-[30px]
                  items-center
                  justify-center
                  rounded-[8px]
                  text-[14px]
                  text-slate-500
                  transition-all
                  hover:bg-white/[0.04]
                  hover:text-slate-300
                  disabled:pointer-events-none
                  disabled:opacity-30
                "
              >
                ‹
              </button>

              {/* PAGE NUMBERS */}

              {visiblePageNumbers.map((page, index) =>
                page === "ellipsis" ? (
                  <span
                    key={`ellipsis-${index}`}
                    className="
                      flex
                      h-[30px]
                      min-w-[30px]
                      items-center
                      justify-center
                      px-1
                      text-[12px]
                      text-slate-500
                    "
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={page}
                    type="button"
                    onClick={() =>
                      onPageChange(page)
                    }
                    disabled={loading}
                    aria-current={
                      currentPage === page
                        ? "page"
                        : undefined
                    }
                    className={`
                      flex
                      h-[30px]
                      min-w-[30px]
                      items-center
                      justify-center
                      rounded-[8px]
                      px-2
                      text-[12px]
                      font-semibold
                      transition-all
                      ${
                        currentPage === page
                          ? "bg-white/[0.08] text-slate-200"
                          : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-300"
                      }
                    `}
                  >
                    {page}
                  </button>
                )
              )}

              {/* NEXT */}

              <button
                type="button"
                onClick={() =>
                  onPageChange(currentPage + 1)
                }
                disabled={
                  !hasNextPage || loading
                }
                aria-label="Next page"
                className="
                  flex
                  h-[30px]
                  w-[30px]
                  items-center
                  justify-center
                  rounded-[8px]
                  text-[14px]
                  text-slate-500
                  transition-all
                  hover:bg-white/[0.04]
                  hover:text-slate-300
                  disabled:pointer-events-none
                  disabled:opacity-30
                "
              >
                ›
              </button>

            </div>
          )}

        </div>

    </section>
  );
}

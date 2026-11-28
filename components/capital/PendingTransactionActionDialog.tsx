
"use client";

import { useState } from "react";

import {
  CheckCircle2,
  X,
  XCircle,
} from "lucide-react";

import type { CapitalTransaction } from "@/lib/capital/types";

import {
  formatMoney,
  formatDate,
} from "@/lib/capital/formatters";

import {
  getTypeLabel,
} from "@/lib/capital/calculations";

type PendingTransactionActionDialogProps = {
  transaction: CapitalTransaction | null;
  action: "COMPLETE" | "CANCEL" | null;
  onClose: () => void;
  onComplete: (
    transaction: CapitalTransaction,
    effectiveDate: string
  ) => Promise<void>;
  onCancel: (
    transaction: CapitalTransaction
  ) => Promise<void>;
};

export default function PendingTransactionActionDialog({
  transaction,
  action,
  onClose,
  onComplete,
  onCancel,
}: PendingTransactionActionDialogProps) {
  const [effectiveDate, setEffectiveDate] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  if (
    !transaction ||
    !action ||
    transaction.status !== "PENDING"
  ) {
    return null;
  }

  const handleConfirm = async () => {
    if (isSaving) return;

    if (action === "COMPLETE" && !effectiveDate) {
      setError("Select the effective date before completing.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      if (action === "COMPLETE") {
        await onComplete(transaction, effectiveDate);
      } else {
        await onCancel(transaction);
      }

      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The transaction action could not be completed."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const isCompleting = action === "COMPLETE";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pending-transaction-dialog-title"
        className="w-full max-w-[440px] overflow-hidden rounded-[8px] border border-white/[0.09] bg-[#091321] shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
      >
         <div className="h-2" />
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">

          <div className="relative left-2 flex items-center gap-3">

            <div
className={`relative -top-1 flex h-9 w-9 items-center justify-center rounded-[8px] ${
  isCompleting
    ? "bg-emerald-500/[0.10] text-emerald-400"
    : "bg-rose-500/[0.10] text-rose-400"
}`}
            >
              {isCompleting ? (
                <CheckCircle2 size={18} />
              ) : (
                <XCircle size={18} />
              )}
            </div>

            <div>
              <h2
                id="pending-transaction-dialog-title"
                className="text-[14px] font-semibold text-white"
              >
                {isCompleting
                  ? "Complete transaction"
                  : "Cancel transaction"}
              </h2>

              <p className="mt-0.5 text-[11px] text-slate-500">
                Pending transaction
              </p>
               <div className="h-1" />
            </div>

          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close dialog"
           className="relative right-2 flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-500 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
          >
            <X size={16} />
          </button>

        </div>
 <div className="h-2" />

        {/* BODY */}
        <div className="space-y-4 px-5 py-5">

{/* TRANSACTION SUMMARY */}
<div className="relative left-2 w-[95%] rounded-[8px] border border-white/[0.07] bg-white/[0.025] p-4">
<div className="h-1" />
  <div className="relative left-2">
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-slate-400">
        {getTypeLabel(transaction.type)}
      </span>

<span className="relative -left-4 text-[10px] text-slate-500">
  {formatDate(transaction.date)}
</span>
    </div>

    <p className="mt-2 text-[18px] font-semibold text-white tabular-nums">
      {transaction.currency}{" "}
      {formatMoney(transaction.amount)}
    </p>
  </div>
<div className="h-1" />
</div>
<div className="h-2" />

{/* COMPLETE */}
{isCompleting ? (
  <div className="relative left-2 w-[95%] rounded-[8px] border border-white/[0.07] bg-white/[0.025] p-4">
    <div className="h-1" />

    <div className="relative left-2">
      <label
        htmlFor="pending-effective-date"
        className="mb-2 block text-[12px] font-medium text-slate-200"
      >
        Effective Date
        <span className="ml-1 text-rose-400">*</span>
      </label>
 <div className="h-1" />
      <input
        id="pending-effective-date"
        type="date"
        value={effectiveDate}
        onChange={(event) => {
          setEffectiveDate(event.target.value);
          setError("");
        }}
        disabled={isSaving}
        className="admin-date-input h-[40px] w-[95%] rounded-[8px] border border-white/[0.08] bg-[#0b1220] px-3 text-sm text-white outline-none focus:border-blue-500/50 disabled:opacity-50 [&::-webkit-datetime-edit]:pl-2"
      />
 <div className="h-1" />
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
        Enter the date the transaction was actually completed or posted.
      </p>
    </div>

    <div className="h-1" />
  </div>
) : (
  <div className="relative left-2 w-[95%] rounded-[8px] border border-white/[0.07] bg-white/[0.025] p-4">
    <div className="h-1" />

<p className="relative left-2 w-[calc(100%_-_0.5rem)] break-words text-[12px] leading-relaxed text-slate-400">
  This will mark the transaction as cancelled.
  The transaction will remain in your history and will not be deleted.
</p>

    <div className="h-1" />
  </div>
)}
 <div className="h-2" />
          {/* ERROR */}
          {error && (
            <p
              role="alert"
              className="rounded-[8px] border border-rose-500/20 bg-rose-500/[0.06] px-3 py-2.5 text-[11px] text-rose-400"
            >
              {error}
            </p>
          )}

        </div>
{/* FOOTER */}
<div className="flex items-center justify-end gap-2 border-t border-white/[0.07] bg-[#07111d] px-5 py-4">

  {/* KEEP PENDING */}
  <button
    type="button"
    onClick={onClose}
    disabled={isSaving}
    className="relative left-[-10px] top-[8px] h-[36px] w-[80px] shrink-0 whitespace-nowrap rounded-[8px] border border-white/[0.08] bg-white/[0.035] px-4 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.07] disabled:opacity-40"
  >
    Keep Pending
  </button>

  {/* CONFIRM ACTION */}
  <button
    type="button"
    onClick={handleConfirm}
    disabled={isSaving}
    className={`relative left-[-10px] top-[8px] h-[36px] w-[120px] shrink-0 whitespace-nowrap rounded-[8px] px-4 text-[11px] font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
      isCompleting
        ? "bg-emerald-600 hover:bg-emerald-500"
        : "bg-rose-600 hover:bg-rose-500"
    }`}
  >
    {isSaving
      ? "Processing..."
      : isCompleting
        ? "Confirm Completion"
        : "Confirm Cancellation"}
  </button>

</div>
<div className="h-4" />
      </div>
    </div>
  );
}

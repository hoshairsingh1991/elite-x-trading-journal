
"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";

import type { CapitalTransaction } from "@/lib/capital/types";

type DeleteTransactionDialogProps = {
  transaction: CapitalTransaction | null;
  onClose: () => void;
  onConfirm: (transaction: CapitalTransaction) => Promise<void>;
};

export default function DeleteTransactionDialog({
  transaction,
  onClose,
  onConfirm,
}: DeleteTransactionDialogProps) {
  const [isMounted, setIsMounted] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    setError(null);
    setIsConfirmingDelete(false);
  }, [transaction?.id]);

  useEffect(() => {
    if (!transaction || isConfirmingDelete) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [transaction, isConfirmingDelete, onClose]);

  const confirmDelete = async () => {
    if (!transaction || isConfirmingDelete) return;

    setIsConfirmingDelete(true);
    setError(null);

    try {
      await onConfirm(transaction);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to delete the transaction."
      );

      setIsConfirmingDelete(false);
    }
  };

  if (!transaction || !isMounted) {
    return null;
  }

  return createPortal(
    <>
      {/* DELETE CONFIRMATION MODAL */}
      <div
        className="
          fixed
          inset-0
          z-[9999]
          flex
          items-center
          justify-center
          bg-black/75
          p-4
          backdrop-blur-[5px]
        "
        onClick={() => {
          if (!isConfirmingDelete) {
            onClose();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-transaction-modal-title"
          aria-describedby="delete-transaction-modal-description"
          className="
            w-full
            max-w-[320px]
            min-h-[220px]
            rounded-[8px]
            border
            border-slate-700/70
            bg-gradient-to-br
            from-[#0d1625]
            to-[#080e19]
            p-6
            shadow-[0_24px_80px_rgba(0,0,0,0.65)]
            animate-in
            fade-in
            zoom-in-95
            duration-200
          "
          onClick={(event) => event.stopPropagation()}
        >
          {/* CENTERED DELETE ICON */}
          <div className="flex justify-center">
            <div
              className="
                relative
                left-[0px]
                top-[16px]
                flex
                h-[40px]
                w-[40px]
                items-center
                justify-center
                rounded-full
                border
                border-red-500/40
                bg-red-500/[0.09]
                text-red-400
                shadow-[0_0_35px_rgba(239,68,68,0.10)]
              "
            >
              <Trash2 size={24} strokeWidth={1.8} />
            </div>
          </div>

          {/* CENTERED TITLE */}
          <h3
            id="delete-transaction-modal-title"
            className="
              relative
              left-[0px]
              top-[30px]
              mt-6
              text-center
              text-[20px]
              font-semibold
              tracking-tight
              text-white
            "
          >
            Delete this transaction?
          </h3>

          {/* WARNING MESSAGE */}
          <p
            id="delete-transaction-modal-description"
            className="
              relative
              left-[0px]
              top-[36px]
              mx-auto
              mt-4
              max-w-[320px]
              text-center
              text-[13px]
              leading-[22px]
              text-slate-400
            "
          >
            This transaction will be permanently deleted.
            <span className="block">
              This action cannot be undone.
            </span>
          </p>

          {/* ERROR MESSAGE */}
          {error && (
            <p
              role="alert"
              className="
                relative
                top-[40px]
                mt-4
                text-center
                text-[11px]
                leading-[18px]
                text-red-400
              "
            >
              {error}
            </p>
          )}

          {/* DIVIDER */}
          <div
            className="
              relative
              top-[44px]
              mt-7
              h-px
              w-full
              bg-gradient-to-r
              from-transparent
              via-slate-700/70
              to-transparent
            "
          />

          {/* ACTION BUTTONS */}
          <div className="relative left-[30px] top-[56px] mt-6 flex gap-3 sm:gap-4">
            {/* CANCEL BUTTON */}
            <button
              type="button"
              onClick={onClose}
              disabled={isConfirmingDelete}
              className="
                flex
                h-[36px]
                w-[100px]
                shrink-0
                items-center
                justify-center
                rounded-[8px]
                border
                border-slate-700
                bg-white/[0.02]
                px-3
                text-[12px]
                font-medium
                text-slate-300
                transition-all
                duration-200
                hover:border-slate-500
                hover:bg-white/[0.06]
                hover:text-white
                active:scale-[0.98]
                disabled:cursor-not-allowed
                disabled:opacity-50
              "
            >
              Cancel
            </button>

            {/* DELETE BUTTON */}
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={isConfirmingDelete}
              className="
                flex
                h-[36px]
                w-[140px]
                shrink-0
                items-center
                justify-center
                gap-2
                rounded-[8px]
                border
                border-red-400/30
                bg-gradient-to-r
                from-red-600
                to-red-500
                px-3
                text-[12px]
                font-semibold
                text-white
                shadow-[0_4px_18px_rgba(239,68,68,0.15)]
                transition-all
                duration-200
                hover:from-red-500
                hover:to-red-400
                hover:shadow-[0_0_24px_rgba(239,68,68,0.25)]
                active:scale-[0.98]
                disabled:cursor-not-allowed
                disabled:opacity-50
              "
            >
              <Trash2 size={17} strokeWidth={1.9} />

              {isConfirmingDelete
                ? "Deleting..."
                : "Delete transaction"}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}

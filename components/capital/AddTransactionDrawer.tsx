
"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type {
  BrokerageAccount,
  CapitalTransaction,
  CurrencyCode,
  TransactionStatus,
  TransactionType,
} from "@/lib/capital/types";

import type {
  CreateCapitalTransactionInput,
  UpdateCapitalTransactionInput,
} from "@/lib/storage/supabaseCapitalTransactionStorage";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  ArrowDownLeft,
  ChevronDown,
  Pencil,
  Plus,
  X,
} from "lucide-react";

import { CURRENCY_ORDER } from "@/lib/capital/constants";

import {
  formatMoney,
  formatDate,
} from "@/lib/capital/formatters";

import {
  getTypeLabel,
} from "@/lib/capital/calculations";

import {
  getAccountName,
} from "@/lib/capital/helpers";

function TransactionDetailField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div
      className="min-w-0 rounded-[8px] border border-white/[0.07] bg-white/[0.025]"
      style={{ padding: "6px 10px" }}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">
        {label}
      </p>

      <p className="mt-1.5 break-words text-[13px] font-medium text-slate-200">
        {value || "—"}
      </p>
    </div>
  );
}

type TransactionDrawerMode = "create" | "view" | "edit";

interface AddTransactionDrawerProps {
  isOpen: boolean;
  mode: TransactionDrawerMode;
  selectedTransaction: CapitalTransaction | null;
  accounts: BrokerageAccount[];
  onClose: () => void;

  // Create mode
  onSubmit?: (
    transaction: CreateCapitalTransactionInput
  ) => Promise<void>;

  // Edit mode
  onUpdate?: (
    transaction: UpdateCapitalTransactionInput
  ) => Promise<void>;
}

export default function AddTransactionDrawer({
  isOpen,
  mode,
  selectedTransaction,
  accounts,
  onClose,
  onSubmit,
  onUpdate,
}: AddTransactionDrawerProps) {


  // =====================================================
  // FORM STATE
  // =====================================================

  const [formType, setFormType] =
    useState<TransactionType>("DEPOSIT");

const [formFromAccount, setFormFromAccount] = useState("");
const [formToAccount, setFormToAccount] = useState("");

const [formAmount, setFormAmount] =
  useState("");

const [formCurrency, setFormCurrency] =
  useState<CurrencyCode>("USD");

const [formReceivedAmount, setFormReceivedAmount] =
  useState("");

const [formReceivedCurrency, setFormReceivedCurrency] =
  useState<CurrencyCode>("USD");

  const [formExchangeRate, setFormExchangeRate] =
    useState("1");

const [formDate, setFormDate] = useState(
  new Date().toLocaleDateString("en-CA")
);

const [formEffectiveDate, setFormEffectiveDate] =
  useState("");

const [formStatus, setFormStatus] =
  useState<TransactionStatus | "">("");

const [formMethod, setFormMethod] =
  useState("");

const [formCounterparty, setFormCounterparty] =
  useState("");

  const [formReference, setFormReference] =
    useState("");

  const [formNotes, setFormNotes] =
    useState("");


  const [showAdditionalDetails, setShowAdditionalDetails] =
    useState(false);

 const [formError, setFormError] =
  useState("");

  const [isSaving, setIsSaving] = useState(false);

  const idempotencyRef = useRef<{
  fingerprint: string;
  key: string;
} | null>(null);



useEffect(() => {
  if (!isOpen) return;

  setFormError("");

// VIEW / EDIT MODE: Populate the form from the selected transaction.
if (mode !== "create" && selectedTransaction) {
    setFormType(selectedTransaction.type);

    setFormFromAccount(selectedTransaction.fromAccountId ?? "");
    setFormToAccount(selectedTransaction.toAccountId ?? "");

    setFormAmount(String(selectedTransaction.amount));
    setFormCurrency(selectedTransaction.currency);

    setFormReceivedAmount(
      selectedTransaction.receivedAmount === null
        ? ""
        : String(selectedTransaction.receivedAmount)
    );

    setFormReceivedCurrency(
      selectedTransaction.receivedCurrency ??
        selectedTransaction.currency
    );

    setFormExchangeRate(
      selectedTransaction.exchangeRate === null
        ? "1"
        : String(selectedTransaction.exchangeRate)
    );

    setFormDate(selectedTransaction.date);
    setFormEffectiveDate(
      selectedTransaction.effectiveDate ?? ""
    );

    setFormStatus(selectedTransaction.status);

    setFormMethod(selectedTransaction.method);
    setFormCounterparty(
      selectedTransaction.counterpartyInstitution
    );
    setFormReference(selectedTransaction.referenceNumber);
    setFormNotes(selectedTransaction.notes);


    setShowAdditionalDetails(
      Boolean(
        selectedTransaction.counterpartyInstitution ||
        selectedTransaction.referenceNumber ||
        selectedTransaction.notes
      )
    );

    return;
  }

  // CREATE MODE: Restore the existing blank defaults.
  setFormType("DEPOSIT");
  setFormAmount("");
  setFormCurrency("USD");

  setFormReceivedAmount("");
  setFormReceivedCurrency("USD");
  setFormExchangeRate("1");

  setFormFromAccount("");
  setFormToAccount("");

  setFormDate(new Date().toLocaleDateString("en-CA"));
  setFormEffectiveDate("");
  setFormStatus("");

  setFormMethod("");
  setFormCounterparty("");
  setFormReference("");
  setFormNotes("");

  setShowAdditionalDetails(false);
}, [isOpen, mode, selectedTransaction]);

  // =====================================================
  // FORM HANDLER
  // =====================================================


const handleSubmitTransaction = async (
  event: FormEvent<HTMLFormElement>
) => {
  event.preventDefault();

  if (mode === "view") return;

  if (isSaving) return;

  setFormError("");

 const isEditMode = mode === "edit";

 if (isEditMode && !selectedTransaction) {
  setFormError("Transaction is not available.");
  return;
}

if (mode === "create" && !onSubmit) {
  setFormError("Transaction creation is not available.");
  return;
}

  if (isEditMode && !onUpdate) {
    setFormError("Transaction update is not available.");
    return;
  }

  // EDIT MODE: The existing status cannot be changed here.
  if (mode === "edit" && selectedTransaction) {
    if (selectedTransaction.status === "CANCELLED") {
      setFormError("Cancelled transactions cannot be edited.");
      return;
    }

    if (formStatus !== selectedTransaction.status) {
      setFormError(
        "Transaction status cannot be changed while editing."
      );
      return;
    }
  }

  const status = selectedTransaction
    ? selectedTransaction.status
    : formStatus;

  // AMOUNT
  const amount = Number(formAmount);
  const receivedAmount = Number(formReceivedAmount);
  const exchangeRate = Number(formExchangeRate);

  if (!Number.isFinite(amount) || amount <= 0) {
    setFormError("Enter a valid transaction amount.");
    return;
  }

  // STATUS
  if (!status) {
    setFormError("Select a transaction status.");
    return;
  }

  // METHOD
  if (formType !== "TRANSFER" && !formMethod) {
    setFormError("Select a transaction method.");
    return;
  }

  // DATE VALIDATION
  const isValidDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const parsedDate = new Date(`${value}T00:00:00.000Z`);

    return (
      Number.isFinite(parsedDate.getTime()) &&
      parsedDate.toISOString().slice(0, 10) === value
    );
  };

  if (!isValidDate(formDate)) {
    setFormError("Enter a valid transaction date.");
    return;
  }



  // EFFECTIVE DATE
  const effectiveDate = selectedTransaction
    ? selectedTransaction.status === "COMPLETED"
      ? formEffectiveDate
      : null
    : status === "COMPLETED"
      ? formDate
      : null;

  if (
    status === "COMPLETED" &&
    (!effectiveDate || !isValidDate(effectiveDate))
  ) {
    setFormError("Enter a valid effective date.");
    return;
  }

  // ACCOUNT VALIDATION
  const activeAccounts = accounts.filter(
    (account) => account.status === "ACTIVE"
  );

  const selectedAccountExists = (
    accountId: string,
    retainedAccountId: string | null | undefined
  ) =>
    Boolean(accountId) &&
    (
      activeAccounts.some(
        (account) => account.id === accountId
      ) ||
      accountId === retainedAccountId
    );

  if (
    formType === "DEPOSIT" &&
    !selectedAccountExists(
      formToAccount,
      selectedTransaction?.toAccountId
    )
  ) {
    setFormError("Select a valid destination account.");
    return;
  }

  if (
    formType === "WITHDRAWAL" &&
    !selectedAccountExists(
      formFromAccount,
      selectedTransaction?.fromAccountId
    )
  ) {
    setFormError("Select a valid source account.");
    return;
  }

  if (formType === "TRANSFER") {
    if (
      !selectedAccountExists(
        formFromAccount,
        selectedTransaction?.fromAccountId
      )
    ) {
      setFormError("Select a valid source account.");
      return;
    }

    if (
      !selectedAccountExists(
        formToAccount,
        selectedTransaction?.toAccountId
      )
    ) {
      setFormError("Select a valid destination account.");
      return;
    }

    if (formFromAccount === formToAccount) {
      setFormError(
        "Source and destination accounts must be different."
      );
      return;
    }

    if (
      formReceivedCurrency !== formCurrency &&
      (
        !Number.isFinite(receivedAmount) ||
        receivedAmount <= 0 ||
        !Number.isFinite(exchangeRate) ||
        exchangeRate <= 0
      )
    ) {
      setFormError(
        "Enter a valid receiving amount and exchange rate."
      );
      return;
    }
  }

  const isTransfer = formType === "TRANSFER";

  // Shared fields used by both create and update operations.
  const transactionPayload = {
    transactionType: formType,

    amount,
    currency: formCurrency,

    fromAccountId:
      formType === "DEPOSIT"
        ? null
        : formFromAccount,

    toAccountId:
      formType === "WITHDRAWAL"
        ? null
        : formToAccount,

    receivedAmount: isTransfer
      ? formReceivedCurrency === formCurrency
        ? amount
        : receivedAmount
      : null,

    receivedCurrency: isTransfer
      ? formReceivedCurrency
      : null,

    exchangeRate:
      isTransfer && formReceivedCurrency !== formCurrency
        ? exchangeRate
        : isTransfer
          ? 1
          : null,

    transactionDate: formDate,
    effectiveDate,

    method: formMethod,

    counterpartyInstitution: isTransfer
      ? ""
      : formCounterparty,

    referenceNumber: formReference,
    notes: formNotes,
  };

  setIsSaving(true);

  try {
    // =====================================================
    // EDIT MODE
    // =====================================================

    if (mode === "edit" && selectedTransaction) {
      if (!onUpdate) {
        throw new Error(
          "Transaction update is not available."
        );
      }

      const updatePayload: UpdateCapitalTransactionInput = {
        transactionId: selectedTransaction.id,

        // Optimistic concurrency protection.
        // The backend rejects stale transaction versions.
        expectedUpdatedAt: selectedTransaction.updatedAt,

        ...transactionPayload,
      };

      await onUpdate(updatePayload);

      onClose();
      return;
    }

    // =====================================================
    // CREATE MODE
    // =====================================================

    const createPayload = {
      ...transactionPayload,
      status,
    };

    const fingerprint = JSON.stringify(createPayload);

    if (
      !idempotencyRef.current ||
      idempotencyRef.current.fingerprint !== fingerprint
    ) {
      idempotencyRef.current = {
        fingerprint,
        key: crypto.randomUUID(),
      };
    }

    const transaction: CreateCapitalTransactionInput = {
      ...createPayload,
      idempotencyKey: idempotencyRef.current.key,
    };

   if (!onSubmit) {
  throw new Error("Transaction creation is not available.");
}

await onSubmit(transaction);

    idempotencyRef.current = null;

    onClose();
  } catch (error) {
    console.error(
      selectedTransaction
        ? "Failed to update capital transaction:"
        : "Failed to create capital transaction:",
      error
    );

    setFormError(
      error instanceof Error
        ? error.message
        : "Failed to save transaction. Please try again."
    );
  } finally {
    setIsSaving(false);
  }
};

// =====================================================
// ACCOUNT OPTIONS
// =====================================================

const getSelectableAccounts = (
  originalAccountId: string | null | undefined
): BrokerageAccount[] => {
  const activeAccounts = accounts.filter(
    (account) => account.status === "ACTIVE"
  );

  // Create mode: only active accounts are selectable.
  if (!selectedTransaction || !originalAccountId) {
    return activeAccounts;
  }

  // Keep the original account available throughout edit mode,
  // even when the user temporarily selects another account.
  const originalAccount = accounts.find(
    (account) => account.id === originalAccountId
  );

  if (
    !originalAccount ||
    originalAccount.status === "ACTIVE"
  ) {
    return activeAccounts;
  }

  return [...activeAccounts, originalAccount];
};

  return (
    <>
      {/* BACKDROP */}

      <div
        onClick={onClose}
        className={`fixed inset-0 z-[9998] bg-black/60 backdrop-blur-sm transition-all duration-300 ${
          isOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      />

      {/* DRAWER */}

      <aside
        className={`fixed right-0 top-0 z-[9999] h-screen w-[420px] max-w-[96vw] overflow-x-hidden border-l border-white/[0.06] bg-[#07111d] transition-transform duration-300 ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-full flex-col overflow-x-hidden">

        {/* DRAWER HEADER */}

        <div className="shrink-0 px-7 pt-6 pb-5">

          <div className="flex items-center justify-between">

            <div>
<h2 className="translate-x-3 translate-y-2 text-[20px] leading-none font-bold tracking-tight text-white">
  {mode === "view"
    ? "Transaction Details"
    : mode === "edit"
      ? "Edit Transaction"
      : "Add Transaction"}
</h2>

<p className="mt-2 translate-x-3 translate-y-2 text-[12px] text-slate-400">
  {mode === "view"
    ? "Review the recorded brokerage capital movement."
    : mode === "edit"
      ? "Update the recorded brokerage capital movement."
      : "Record a brokerage capital movement."}
</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="-translate-x-2 translate-y-2 flex h-8 w-8 items-center justify-center rounded-[8px] border border-white/[0.06] bg-white/[0.02] text-slate-400 transition-all duration-200 hover:bg-white/[0.05] hover:text-white"
              aria-label="Close drawer"
            >
              <X size={20} />
            </button>

          </div>
          <div className="h-1" />
<div className="relative top-2 border-b border-white/10" />
        </div>
<div className="h-3" />


        {/* DRAWER BODY */}

{mode === "view" ? (
  selectedTransaction ? (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-[95%] space-y-5 px-5 py-6">
<div className="h-1" />
          {/* TRANSACTION SUMMARY */}
          <div
  className="translate-x-2 rounded-[8px] border border-white/[0.07] bg-white/[0.025]"
  style={{ padding: "6px 10px" }}
>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] font-semibold text-slate-300">
                {getTypeLabel(selectedTransaction.type)}
              </p>

<span
  className={`rounded-[6px] border text-[10px] font-semibold ${
    selectedTransaction.status === "COMPLETED"
      ? "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-400"
      : selectedTransaction.status === "PENDING"
        ? "border-amber-500/20 bg-amber-500/[0.08] text-amber-400"
        : "border-rose-500/20 bg-rose-500/[0.08] text-rose-400"
  }`}
  style={{ padding: "3px 3px" }}
>
  {selectedTransaction.status === "COMPLETED"
    ? "Completed"
    : selectedTransaction.status === "PENDING"
      ? "Pending"
      : "Cancelled"}
</span>
            </div>

<p
  className={`mt-3 text-[22px] font-bold tracking-tight tabular-nums ${
    selectedTransaction.type === "DEPOSIT"
      ? "text-emerald-400"
      : selectedTransaction.type === "WITHDRAWAL"
        ? "text-rose-400"
        : "text-blue-300"
  }`}
>
  {selectedTransaction.currency}{" "}
  {formatMoney(selectedTransaction.amount)}
</p>

            {selectedTransaction.type === "TRANSFER" &&
              selectedTransaction.receivedAmount !== null && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Amount received:{" "}
                  {selectedTransaction.receivedCurrency ?? selectedTransaction.currency}{" "}
                  {formatMoney(selectedTransaction.receivedAmount)}
                </p>
              )}
          </div>
<div className="h-2" />

{/* TRANSACTION DETAILS */}
<div className="translate-x-2">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
              Transaction Details
            </p>
 <div className="h-1" />
            <div className="grid grid-cols-2 gap-3">
              <TransactionDetailField
                label="Transaction Date"
                value={formatDate(selectedTransaction.date)}
              />

              <TransactionDetailField
                label="Effective Date"
                value={
                  selectedTransaction.effectiveDate
                    ? formatDate(selectedTransaction.effectiveDate)
                    : "—"
                }
              />

              {selectedTransaction.type === "DEPOSIT" && (
                <div className="col-span-2">
                  <TransactionDetailField
                    label="Deposit Into"
                    value={getAccountName(
                      accounts,
                      selectedTransaction.toAccountId
                    )}
                  />
                </div>
              )}

              {selectedTransaction.type === "WITHDRAWAL" && (
                <div className="col-span-2">
                  <TransactionDetailField
                    label="Withdraw From"
                    value={getAccountName(
                      accounts,
                      selectedTransaction.fromAccountId
                    )}
                  />
                </div>
              )}

              {selectedTransaction.type === "TRANSFER" && (
                <>
                  <TransactionDetailField
                    label="From Account"
                    value={getAccountName(
                      accounts,
                      selectedTransaction.fromAccountId
                    )}
                  />

                  <TransactionDetailField
                    label="To Account"
                    value={getAccountName(
                      accounts,
                      selectedTransaction.toAccountId
                    )}
                  />

                  <TransactionDetailField
                    label="Amount Sent"
                    value={`${selectedTransaction.currency} ${formatMoney(
                      selectedTransaction.amount
                    )}`}
                  />

                  <TransactionDetailField
                    label="Amount Received"
                    value={
                      selectedTransaction.receivedAmount !== null
                        ? `${selectedTransaction.receivedCurrency ?? selectedTransaction.currency} ${formatMoney(
                            selectedTransaction.receivedAmount
                          )}`
                        : "—"
                    }
                  />

                  <div className="col-span-2">
                    <TransactionDetailField
                      label="Exchange Rate"
                      value={
                        selectedTransaction.exchangeRate !== null
                          ? String(selectedTransaction.exchangeRate)
                          : "—"
                      }
                    />
                  </div>
                </>
              )}

              {selectedTransaction.type !== "TRANSFER" && (
                <>
                  <TransactionDetailField
                    label={
                      selectedTransaction.type === "DEPOSIT"
                        ? "Deposit Method"
                        : "Withdrawal Method"
                    }
                    value={selectedTransaction.method}
                  />

                  <TransactionDetailField
                    label={
                      selectedTransaction.type === "DEPOSIT"
                        ? "Source Institution"
                        : "Destination Institution"
                    }
                    value={selectedTransaction.counterpartyInstitution}
                  />
                </>
              )}

              <div className="col-span-2">
                <TransactionDetailField
                  label="Reference Number"
                  value={selectedTransaction.referenceNumber}
                />
              </div>
            </div>
          </div>
 <div className="h-2" />
          {/* NOTES */}
          <div className="translate-x-2">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
              Notes
            </p>
<div className="h-1" />
            <div
              className="min-h-[60px] whitespace-pre-wrap break-words rounded-[8px] border border-white/[0.07] bg-white/[0.025] text-[12px] leading-relaxed text-slate-300"
              style={{ padding: "6px 10px" }}
            >
              {selectedTransaction.notes || "No additional notes."}
            </div>
          </div>

          {/* REVERSAL INFORMATION */}
          {(selectedTransaction.reversalOfTransactionId ||
            selectedTransaction.reversalReason) && (
            <div className="translate-x-2">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                Reversal Information
              </p>

              <div className="grid grid-cols-2 gap-3">
                <TransactionDetailField
                  label="Original Transaction ID"
                  value={
                    selectedTransaction.reversalOfTransactionId ?? "—"
                  }
                />

                <TransactionDetailField
                  label="Reversal Reason"
                  value={selectedTransaction.reversalReason ?? "—"}
                />
              </div>
            </div>
          )}

        </div>
      </div>

      {/* VIEW FOOTER */}
      <div className="relative flex shrink-0 justify-end bg-[#07111d] px-8 py-5">
  <div
    className="absolute inset-x-0 -top-4 border-t border-white/10"
    aria-hidden="true"
  />

        <button
          type="button"
          onClick={onClose}
         className="h-10 w-[100px] -translate-x-2 -translate-y-2 rounded-[8px] border border-white/[0.08] text-[13px] font-medium text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
        >
          Close
        </button>

      </div>
    </>
  ) : (
    <div className="flex flex-1 items-center justify-center text-[12px] text-slate-500">
      Transaction details are unavailable.
    </div>
  )
) : mode === "edit" && !selectedTransaction ? (
  <div className="flex flex-1 items-center justify-center text-[12px] text-slate-500">
    Transaction details are unavailable.
  </div>
) : (
  <form
    onSubmit={handleSubmitTransaction}
    className="flex min-h-0 flex-1 flex-col"
  >

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">

            <div className="mx-auto w-[95%] space-y-8 px-5 py-6">

{/* TRANSACTION TYPE */}

<div className="relative left-2 top-0 w-[100%]">

  {/* SECTION LABEL */}
  <div className="relative left-2 top-0">
    <p className="mb-2.5 block text-[12px] font-medium text-slate-200">
      Transaction Type
    </p>
  </div>

  <div className="h-1" />

  {/* TRANSACTION TYPE BUTTONS */}
  <div className="grid grid-cols-3 gap-2">

    {([
      "DEPOSIT",
      "WITHDRAWAL",
      "TRANSFER",
    ] as TransactionType[]).map((type) => (
      <button
        key={type}
        type="button"
        onClick={() => {
          setFormType(type);
          setFormError("");
        }}
        className={`flex h-[65px] flex-col items-center justify-center gap-2 rounded-lg border text-[10px] font-semibold transition ${
          formType === type
            ? "border-blue-500/50 bg-blue-500/[0.10] text-white"
            : "border-white/[0.07] bg-white/[0.02] text-slate-500 hover:bg-white/[0.05]"
        }`}
      >
{type === "DEPOSIT" && (
  <span className={`relative top-[2px] flex h-7 w-7 items-center justify-center rounded-[8px] ${
    formType === type
      ? "bg-emerald-500/15 text-emerald-400"
      : "bg-emerald-500/[0.07] text-emerald-400/70"
  }`}>
    <ArrowDownToLine size={19} strokeWidth={2} />
  </span>
)}

{type === "WITHDRAWAL" && (
  <span className={`relative top-[2px] flex h-7 w-7 items-center justify-center rounded-[8px] ${
    formType === type
      ? "bg-rose-500/15 text-rose-400"
      : "bg-rose-500/[0.07] text-rose-400/70"
  }`}>
    <ArrowUpFromLine size={19} strokeWidth={2} />
  </span>
)}

{type === "TRANSFER" && (
  <span className={`relative top-[2px] flex h-7 w-7 items-center justify-center rounded-[8px] ${
    formType === type
      ? "bg-blue-500/15 text-blue-400"
      : "bg-blue-500/[0.07] text-blue-400/70"
  }`}>
    <ArrowLeftRight size={19} strokeWidth={2} />
  </span>
)}

        {type === "DEPOSIT"
          ? "Deposit"
          : type === "WITHDRAWAL"
            ? "Withdrawal"
            : "Transfer"}
      </button>
    ))}

  </div>

</div>

<div className="h-3" />

{/* ACCOUNT SELECTION */}

{formType === "DEPOSIT" && (
  <div className="relative left-2 top-0 w-[100%]">

    <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
      Deposit Into
    </label>

    <div className="h-1" />

    <select
      value={formToAccount}
      onChange={(event) =>
        setFormToAccount(event.target.value)
      }
      style={{ paddingLeft: "10px" }}
      className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
    >
      <option value="" disabled>
        Select account
      </option>

{getSelectableAccounts(
  selectedTransaction?.toAccountId
).map((account) => (
  <option key={account.id} value={account.id}>
    {account.name} · {account.broker}
    {account.status !== "ACTIVE" ? " · Archived" : ""}
  </option>
))}
    </select>

  </div>
)}

{formType === "WITHDRAWAL" && (
  <div className="relative left-2 top-0 w-[100%]">

    <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
      Withdraw From
    </label>

    <div className="h-1" />

    <select
      value={formFromAccount}
      onChange={(event) =>
        setFormFromAccount(event.target.value)
      }
      required
      style={{ paddingLeft: "10px" }}
      className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
    >
      <option value="" disabled>
        Select source account
      </option>

{getSelectableAccounts(
  selectedTransaction?.fromAccountId
).map((account) => (
  <option key={account.id} value={account.id}>
    {account.name} · {account.broker}
    {account.status !== "ACTIVE" ? " · Archived" : ""}
  </option>
))}
    </select>

  </div>
)}

{formType === "TRANSFER" && (
  <div className="relative left-2 top-0 w-[100%] space-y-5">

{/* FROM ACCOUNT */}
<div>
  <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
    From Account
  </label>

  <div className="h-1" />

  <select
    value={formFromAccount}
    onChange={(event) =>
      setFormFromAccount(event.target.value)
    }
    required
    style={{ paddingLeft: "10px" }}
    className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
  >
    <option value="" disabled>
      Select source account
    </option>

{getSelectableAccounts(
  selectedTransaction?.fromAccountId
).map((account) => (
  <option key={account.id} value={account.id}>
    {account.name} · {account.broker}
    {account.status !== "ACTIVE" ? " · Archived" : ""}
  </option>
))}
  </select>
</div>

{/* TRANSFER INDICATOR */}
<div className="relative top-[10px] flex justify-center">
  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-blue-500/20 bg-blue-500/[0.08] text-blue-400">
    <ArrowDownLeft size={15} />
  </span>
</div>

{/* TO ACCOUNT */}
    <div>
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        To Account
      </label>

      <div className="h-1" />

<select
  value={formToAccount}
  onChange={(event) =>
    setFormToAccount(event.target.value)
  }
  style={{ paddingLeft: "10px" }}
  className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
>
  <option value="" disabled>
    Select destination account
  </option>

{getSelectableAccounts(
  selectedTransaction?.toAccountId
).map((account) => (
  <option key={account.id} value={account.id}>
    {account.name} · {account.broker}
    {account.status !== "ACTIVE" ? " · Archived" : ""}
  </option>
))}
</select>
    </div>

  </div>
)}

<div className="h-3" />

{/* AMOUNT */}

{formType !== "TRANSFER" ? (
  <div className="relative left-2 top-0 w-[100%]">

    {/* AMOUNT LABEL */}
    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        Amount
      </label>
    </div>

    <div className="h-1" />

    <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2">

<input
  type="number"
  min="0.01"
  step="0.01"
  placeholder="e.g. 1000"
  value={formAmount}
  onChange={(event) =>
    setFormAmount(event.target.value)
  }
  style={{ paddingLeft: "10px" }}
  className="h-[40px] min-w-0 w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm font-semibold text-white outline-none focus:border-blue-500/50"
/>

      <select
        value={formCurrency}
        onChange={(event) =>
          setFormCurrency(
            event.target.value as CurrencyCode
          )
        }
        style={{ paddingLeft: "10px" }}
        className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
      >
        {CURRENCY_ORDER.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </select>

    </div>
  </div>
) : (
  <div className="relative left-2 top-0 w-[96%] space-y-5">

{/* AMOUNT SENT */}
<div className="relative left-0 top-0 w-[104%]">

      <div className="relative left-2 top-0">
        <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
          Amount Sent
        </label>
      </div>

      <div className="h-1" />

      <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2">

<input
  type="number"
  min="0.01"
  step="0.01"
  placeholder="e.g. 1000"
  value={formAmount}
  onChange={(event) =>
    setFormAmount(event.target.value)
  }
  style={{ paddingLeft: "10px" }}
  className="h-[40px] min-w-0 w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm font-semibold text-white outline-none focus:border-blue-500/50"
/>

        <select
          value={formCurrency}
          onChange={(event) =>
            setFormCurrency(
              event.target.value as CurrencyCode
            )
          }
          style={{ paddingLeft: "10px" }}
          className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
        >
          {CURRENCY_ORDER.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>

      </div>
    </div>
 <div className="h-3" />
{/* AMOUNT RECEIVED */}
<div className="relative left-0 top-0 w-[104%]">

      <div className="relative left-2 top-0">
        <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
          Amount Received
        </label>
      </div>

      <div className="h-1" />

      <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2">

<input
  type="number"
  min="0.01"
  step="0.01"
  placeholder="e.g. 1000"
  value={formReceivedAmount}
  onChange={(event) =>
    setFormReceivedAmount(event.target.value)
  }
  style={{ paddingLeft: "10px" }}
  className="h-[40px] min-w-0 w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm font-semibold text-white outline-none focus:border-blue-500/50"
/>

        <select
          value={formReceivedCurrency}
          onChange={(event) =>
            setFormReceivedCurrency(
              event.target.value as CurrencyCode
            )
          }
          style={{ paddingLeft: "10px" }}
          className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
        >
          {CURRENCY_ORDER.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>

      </div>
    </div>
<div className="h-3" />
{/* EXCHANGE RATE */}
{formCurrency !== formReceivedCurrency && (
  <div className="relative left-0 top-0 w-[104%]">

    {/* LABEL */}
    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        Exchange Rate
      </label>
    </div>

    <div className="h-1" />

    {/* INPUT */}
    <input
      type="number"
      min="0.00000001"
      step="any"
      value={formExchangeRate}
      onChange={(event) =>
        setFormExchangeRate(event.target.value)
      }
      style={{ paddingLeft: "10px" }}
      className="h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
    />

    {/* DESCRIPTION */}
    <p className="relative left-2 mt-2 text-[11px] leading-relaxed text-slate-500">
      Receiving currency units per one unit of sending currency.
    </p>

  </div>
)}

  </div>
)}

<div className="h-3" />

{/* DATE + STATUS */}

<div className="relative left-2 top-0 grid w-[100%] grid-cols-2 gap-3">

  {/* TRANSACTION DATE */}
  <div>
    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        Transaction Date
      </label>
    </div>

    <div className="h-1" />

    <input
      type="date"
      value={formDate}
      onChange={(event) =>
        setFormDate(event.target.value)
      }
      required
      style={{
        paddingLeft: "10px",
        colorScheme: "dark",
      }}
      className="admin-date-input h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
    />
  </div>

  {/* STATUS */}
  <div>
    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        Status
      </label>
    </div>

    <div className="h-1" />

    {selectedTransaction ? (
<div className="flex h-[40px] w-full items-center rounded-[8px] border border-white/[0.06] bg-[#0b1220] px-[10px] text-sm text-slate-300">
  <span
    className={
      selectedTransaction.status === "COMPLETED"
        ? "relative left-[8px]"
        : ""
    }
  >
    {selectedTransaction.status === "COMPLETED"
      ? "Completed"
      : selectedTransaction.status === "PENDING"
        ? "Pending"
        : "Cancelled"}
  </span>
</div>
    ) : (
      <select
        value={formStatus}
        onChange={(event) =>
          setFormStatus(
            event.target.value as TransactionStatus | ""
          )
        }
        required
        style={{ paddingLeft: "10px" }}
        className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
      >
        <option value="" disabled>
          Select status
        </option>
        <option value="COMPLETED">Completed</option>
        <option value="PENDING">Pending</option>
        <option value="CANCELLED">Cancelled</option>
      </select>
    )}
  </div>

</div>
 <div className="h-2" />
{/* EFFECTIVE DATE — COMPLETED TRANSACTION EDITS */}

{selectedTransaction?.status === "COMPLETED" && (
  <div className="relative left-2 top-0 w-[100%]">

    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        Effective Date
      </label>
    </div>

    <div className="h-1" />

    <input
      type="date"
      value={formEffectiveDate}
      onChange={(event) =>
        setFormEffectiveDate(event.target.value)
      }
      required
      style={{
        paddingLeft: "10px",
        colorScheme: "dark",
      }}
      className="admin-date-input h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
    />

    <p className="relative left-2 mt-2 text-[11px] leading-relaxed text-slate-500">
      Date the transaction was completed or posted.
    </p>

  </div>
)}

{/* METHOD */}
<div className="h-3" />
{formType !== "TRANSFER" && (
  <div className="relative left-2 top-0 w-[100%]">

    <div className="relative left-2 top-0">
      <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
        {formType === "DEPOSIT"
          ? "Deposit Method"
          : "Withdrawal Method"}
      </label>
    </div>

    <div className="h-1" />

<select
  value={formMethod}
  onChange={(event) =>
    setFormMethod(event.target.value)
  }
  required
  style={{ paddingLeft: "10px" }}
  className="drawer-select h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none focus:border-blue-500/50"
>
  <option value="" disabled>Select method</option>
  <option value="EFT">EFT</option>
  <option value="Bank wire">Bank wire</option>
  <option value="Bill payment">Bill payment</option>
  <option value="ACH">ACH</option>
  <option value="Cheque">Cheque</option>
  <option value="Other">Other</option>
</select>

  </div>
)}

<div className="h-3" />

{/* ADDITIONAL DETAILS */}

<div className="relative left-2 top-0 overflow-hidden rounded-[8px] border border-white/[0.06]">

  {/* TOP SPACING */}
  <div className="h-1.5" />

  {/* ACCORDION HEADER */}
  <button
    type="button"
    onClick={() =>
      setShowAdditionalDetails((current) => !current)
    }
    className="flex w-full items-center justify-between px-4 py-4 text-left transition hover:bg-white/[0.025]"
  >
    {/* LABEL POSITION */}
    <div className="relative left-2 top-0">
      <p className="text-[12px] font-semibold text-white">
        Additional Details
      </p>

      <p className="mt-1 text-[11px] text-slate-400">
        Reference, institution and notes
      </p>
    </div>

    {/* CHEVRON */}
    <ChevronDown
      size={16}
      className={`relative -left-2 top-0 text-slate-400 transition-transform ${
        showAdditionalDetails ? "rotate-180" : ""
      }`}
    />
  </button>

  {/* BOTTOM SPACING */}
  <div className="h-1.5" />

  {/* EXPANDED CONTENT */}
  {showAdditionalDetails && (
    <>
      <div className="border-t border-white/10" />

      <div className="relative left-2 top-0 w-[96%] space-y-5 px-4 py-5">
<div className="h-1" />
        {/* INSTITUTION */}
        {formType !== "TRANSFER" && (
          <div>
            <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
              {formType === "DEPOSIT"
                ? "Source Institution"
                : "Destination Institution"}
            </label>
<div className="h-1" />
          <input
  value={formCounterparty}
  onChange={(event) =>
    setFormCounterparty(event.target.value)
  }
  placeholder="Bank or financial institution"
  style={{ paddingLeft: "10px" }}
  className="h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none placeholder:text-slate-500 focus:border-blue-500/50"
/>
          </div>
        )}
<div className="h-1" />
{/* REFERENCE NUMBER */}
<div>
  <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
    Reference Number
  </label>

  <div className="h-1" />

  <input
    value={formReference}
    onChange={(event) =>
      setFormReference(event.target.value)
    }
    placeholder="Optional confirmation number"
    style={{ paddingLeft: "10px" }}
    className="h-[40px] w-full rounded-[8px] border border-white/[0.06] bg-[#0b1220] text-sm text-white outline-none placeholder:text-slate-500 focus:border-blue-500/50"
  />
</div>

<div className="h-1" />

{/* NOTES */}
<div>
  <label className="mb-2.5 block text-[12px] font-medium text-slate-200">
    Notes
  </label>

  <div className="h-1" />

  <textarea
    rows={3}
    value={formNotes}
    onChange={(event) =>
      setFormNotes(event.target.value)
    }
    placeholder="Add any additional information..."
    style={{ paddingLeft: "10px", paddingTop: "6px" }}
    className="w-full resize-none rounded-[8px] border border-white/[0.06] bg-[#0b1220] pr-4 pb-4 text-sm text-white outline-none placeholder:text-slate-500 focus:border-blue-500/50"
  />
</div>

<div className="h-1" />


      </div>
    </>
  )}

</div>
<div className="h-2" />
{/* FORM ERROR */}

{formError && (
  <p
    role="alert"
    className="translate-x-[8px] w-full max-w-[420px] min-h-[36px] rounded-[8px] border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-[12px] text-rose-400"
  >
    <span className="relative left-[8px] top-[8px] inline-block">
      {formError}
    </span>
  </p>
)}

          </div>
 </div>
 <div className="h-4" />
{/* DRAWER FOOTER */}

<div className="flex shrink-0 items-center justify-end gap-3 border-t border-white/10 bg-[#07111d] px-8 py-5 -translate-y-2">

  {/* CANCEL BUTTON */}
  <button
    type="button"
    onClick={onClose}
    className="h-10 w-[80px] -translate-x-4 translate-y-2 rounded-[8px] border border-white/[0.06] text-[14px] font-medium text-white transition-all duration-200 hover:bg-white/[0.05]"
  >
    Cancel
  </button>

  {/* ADD BUTTON */}
  <button
    type="submit"
    disabled={isSaving}
    className="inline-flex h-10 w-[150px] -translate-x-4 translate-y-2 items-center justify-center gap-2 rounded-[8px] bg-blue-600 text-[14px] font-semibold text-white transition-all duration-200 hover:bg-blue-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
  >
{selectedTransaction ? (
  <Pencil size={15} />
) : (
  <Plus size={15} />
)}

{isSaving
  ? "Saving..."
  : selectedTransaction
    ? "Save Changes"
    : "Save Transaction"}
  </button>

</div>
<div className="h-3" />
        </form>
)}
        </div>
      </aside>
    </>
  );

}

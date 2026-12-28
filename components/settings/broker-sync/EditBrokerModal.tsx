
"use client";

import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  LockKeyhole,
  Play,
  ShieldCheck,
  UserRound,
  LoaderCircle,
  X,
} from "lucide-react";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import VendorIcon from "@/components/common/VendorIcon";

type BrokerDiagnosticStatus =
  | "passed"
  | "failed"
  | "not_verified";

interface BrokerDiagnosticItem {
  status: BrokerDiagnosticStatus;
  message: string;
}

export interface BrokerConnectionTestResult {
  success: boolean;
  message?: string;
  error?: string;

  diagnostics?: {
    flexToken: BrokerDiagnosticItem;
    flexQuery: BrokerDiagnosticItem;
    dataRetrieval: BrokerDiagnosticItem;
    accountVerification?: BrokerDiagnosticItem;
  };
}

interface EditBrokerModalProps {
  isOpen: boolean;
  modalMode: "add" | "edit";
  brokerName: string | null;

  isBrokerActive: boolean;
  lastSyncAt: string | null;

  accountAlias: string;
  onAccountAliasChange: (value: string) => void;

  brokerAccountId: string;
  onBrokerAccountIdChange: (value: string) => void;

  queryId: string;
  onQueryIdChange: (value: string) => void;

  flexToken: string;
  onFlexTokenChange: (value: string) => void;

  flexTokenActivatedAt: string;
  onFlexTokenActivatedAtChange: (value: string) => void;

  flexTokenExpiresAt: string;
  onFlexTokenExpiresAtChange: (value: string) => void;

  flexTokenVerifiedAt: string | null;

  showFlexToken: boolean;
  onToggleFlexToken: () => Promise<void>;

  onTestConnection: (input: {
    flexToken?: string;
  }) => Promise<BrokerConnectionTestResult>;

  onClose: () => void;
onSave: (options: {
  replaceFlexToken: boolean;
  flexTokenActivatedAt: string;
  flexTokenExpiresAt: string;
}) => Promise<void>;
}

function formatLastSyncAt(value: string | null): string {
  if (!value) return "No sync recorded";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatLocalDateTimeInput(value: string): string {
  if (!value) return "";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "";
  }

  const pad = (value: number) =>
    String(value).padStart(2, "0");

  return [
    date.getFullYear(),
    "-",
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    "T",
    pad(date.getHours()),
    ":",
    pad(date.getMinutes()),
    ":",
    pad(date.getSeconds()),
  ].join("");
}

function localDateTimeInputToUtc(value: string): string {
  if (!value) return "";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "";
  }

  return date.toISOString();
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VALIDITY_WARNING_DAYS = 30;

function getTokenValidityRemaining(
  activatedAt: string,
  expiresAt: string,
  currentTime: number
): {
  label: string;
  className: string;
} {
  if (!activatedAt || !expiresAt) {
    return {
      label: "Unknown",
      className: "text-slate-400",
    };
  }

  const activationTime = Date.parse(activatedAt);
  const expirationTime = Date.parse(expiresAt);

  if (
    !Number.isFinite(activationTime) ||
    !Number.isFinite(expirationTime) ||
    expirationTime <= activationTime
  ) {
    return {
      label: "Invalid Dates",
      className: "text-red-400",
    };
  }

  if (currentTime < activationTime) {
    return {
      label: "Not Active Yet",
      className: "text-blue-400",
    };
  }

  const remainingMs = expirationTime - currentTime;

  if (remainingMs <= 0) {
    return {
      label: "Expired",
      className: "text-red-400",
    };
  }

  const daysRemaining = Math.ceil(
    remainingMs / MS_PER_DAY
  );

  return {
    label: `${daysRemaining} ${
      daysRemaining === 1 ? "day" : "days"
    } remaining`,
    className:
      daysRemaining <= VALIDITY_WARNING_DAYS
        ? "text-amber-400"
        : "text-emerald-400",
  };
}

function getDiagnosticStatusPresentation(
  status?: BrokerDiagnosticStatus
) {
  switch (status) {
    case "passed":
      return {
        label: "Passed",
        className:
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
      };

    case "failed":
      return {
        label: "Failed",
        className:
          "border-red-500/30 bg-red-500/10 text-red-400",
      };

    case "not_verified":
      return {
        label: "Not Verified",
        className:
          "border-amber-500/30 bg-amber-500/10 text-amber-400",
      };

    default:
      return {
        label: "Not Tested",
        className:
          "border-white/[0.10] bg-white/[0.04] text-slate-400",
      };
  }
}

export default function EditBrokerModal({
  isOpen,
  modalMode,
  brokerName,
  isBrokerActive,
  lastSyncAt,
  accountAlias,
  onAccountAliasChange,
  brokerAccountId,
  onBrokerAccountIdChange,
  queryId,
  onQueryIdChange,
  flexToken,
  onFlexTokenChange,
  flexTokenActivatedAt,
  onFlexTokenActivatedAtChange,
  flexTokenExpiresAt,
  onFlexTokenExpiresAtChange,
  flexTokenVerifiedAt,
  showFlexToken,
  onToggleFlexToken,
  onTestConnection,
  onClose,
  onSave,
}: EditBrokerModalProps) {

    const [isTokenReplacementMode, setIsTokenReplacementMode] =
  useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(() => Date.now());

  const [
  isTestingConnection,
  setIsTestingConnection,
] = useState(false);

const [
  connectionTestResult,
  setConnectionTestResult,
] = useState<BrokerConnectionTestResult | null>(null);

const flexTokenInputRef = useRef<HTMLInputElement>(null);
const testRequestIdRef = useRef(0);

const previousTokenValidityRef = useRef<{
  activatedAt: string;
  expiresAt: string;
} | null>(null);

useEffect(() => {
  // Invalidate any test started with the previous configuration.
  testRequestIdRef.current += 1;

  setConnectionTestResult(null);
  setIsTestingConnection(false);

  if (!isOpen) {
    setIsTokenReplacementMode(false);
  }

}, [
  isOpen,
  modalMode,
  brokerAccountId,
  queryId,
  flexToken,
  isTokenReplacementMode,
]);

useEffect(() => {
  setSaveError(null);
}, [
  isOpen,
  modalMode,
  accountAlias,
  brokerAccountId,
  queryId,
  flexToken,
]);

useEffect(() => {
  if (!isOpen) return;

  setCurrentTime(Date.now());

  const intervalId = window.setInterval(() => {
    setCurrentTime(Date.now());
  }, 60_000);

  return () => window.clearInterval(intervalId);
}, [isOpen]);

if (!isOpen) return null;

const validityRemaining = getTokenValidityRemaining(
  flexTokenActivatedAt,
  flexTokenExpiresAt,
  currentTime
);

const isEditMode = modalMode === "edit";

const isTokenVerified =
  isEditMode &&
  !isTokenReplacementMode &&
  Boolean(flexTokenVerifiedAt) &&
  Number.isFinite(Date.parse(flexTokenVerifiedAt ?? ""));

  const flexTokenStatus =
  getDiagnosticStatusPresentation(
    connectionTestResult?.diagnostics?.flexToken.status
  );

const flexQueryStatus =
  getDiagnosticStatusPresentation(
    connectionTestResult?.diagnostics?.flexQuery.status
  );

const dataRetrievalStatus =
  getDiagnosticStatusPresentation(
    connectionTestResult?.diagnostics?.dataRetrieval.status
  );

  const accountVerificationStatus =
  getDiagnosticStatusPresentation(
    connectionTestResult?.diagnostics?.accountVerification?.status
  );

const handleSave = async () => {
  if (isSaving || isTestingConnection) return;

  const replaceFlexToken =
    !isEditMode || isTokenReplacementMode;

  if (replaceFlexToken && !flexToken.trim()) {
    setSaveError(
      "Enter a Flex token before saving."
    );
    return;
  }

const hasActivationDate =
  Boolean(flexTokenActivatedAt);

const hasExpirationDate =
  Boolean(flexTokenExpiresAt);

// Both dates must be entered together.
if (hasActivationDate !== hasExpirationDate) {
  setSaveError(
    "Please provide both token activation and expiration dates."
  );
  return;
}

// New connections and replacement tokens require both dates.
if (
  replaceFlexToken &&
  (!hasActivationDate || !hasExpirationDate)
) {
  setSaveError(
    "Token activation and expiration dates are required."
  );
  return;
}

// Expiration must be later than activation.
if (
  hasActivationDate &&
  hasExpirationDate &&
  Date.parse(flexTokenExpiresAt) <=
    Date.parse(flexTokenActivatedAt)
) {
  setSaveError(
    "Token expiration must be later than activation."
  );
  return;
}

  setIsSaving(true);
  setSaveError(null);

  try {
await onSave({
  replaceFlexToken,
  flexTokenActivatedAt,
  flexTokenExpiresAt,
});
  } catch (error) {
    console.error(
      "FAILED TO SAVE BROKER CONNECTION:",
      error
    );

    setSaveError(
      error instanceof Error
        ? error.message
        : "Unable to save the broker connection. Please try again."
    );
  } finally {
    setIsSaving(false);
  }
};

// =============================================
// TEST BROKER CONNECTION
// =============================================

const handleTestConnection = async () => {
  if (isTestingConnection || isSaving) return;

  // =========================================
  // DETERMINE TOKEN SOURCE
  // =========================================

  const shouldSendToken =
    !isEditMode || isTokenReplacementMode;

  const suppliedToken = flexToken.trim();

  // =========================================
  // VALIDATE NEW TOKEN
  // =========================================

  if (shouldSendToken && !suppliedToken) {
    setConnectionTestResult({
      success: false,
      error: "Enter your Flex Web Service token before testing.",
    });

    return;
  }

  // =========================================
  // START CONNECTION TEST
  // =========================================

  const requestId = ++testRequestIdRef.current;

  setIsTestingConnection(true);
  setConnectionTestResult(null);

  try {
    const result = await onTestConnection(
      shouldSendToken
        ? { flexToken: suppliedToken }
        : {}
    );

    // Ignore results from an outdated configuration.
    if (testRequestIdRef.current !== requestId) {
      return;
    }

    setConnectionTestResult(result);

  } catch {
    // Ignore errors from an outdated configuration.
    if (testRequestIdRef.current !== requestId) {
      return;
    }

    setConnectionTestResult({
      success: false,
      error: "Unable to complete the IBKR connection test.",
    });

  } finally {
    // Only the latest request can update the loading state.
    if (testRequestIdRef.current === requestId) {
      setIsTestingConnection(false);
    }
  }
};

// =============================================
// BROKER DISPLAY
// =============================================

const normalizedBroker = brokerName?.trim() || "IBKR";

const displayBrokerName =
  normalizedBroker.toUpperCase() === "IBKR"
    ? "Interactive Brokers (IBKR)"
    : normalizedBroker;

  const inputClassName = `
    h-[38px]
    w-full
    min-w-0
    rounded-[8px]
    border
    border-white/[0.10]
    bg-[#050C18]
    px-3
    text-[13px]
    text-white
    outline-none
    transition-colors
    placeholder:text-slate-600
    focus:border-blue-500/60
    focus:ring-1
    focus:ring-blue-500/20
  `;

  const labelClassName = `
    text-[13px]
    font-medium
    text-slate-300
  `;

  return (
    <div
      className="
        fixed
        inset-0
        z-50
        flex
        items-center
        justify-center
        bg-[#02050B]/80
        backdrop-blur-md
      "
      style={{ padding: "20px" }}
    >
<div
  role="dialog"
  aria-modal="true"
  aria-labelledby="broker-modal-title"
  className="
    relative
    flex
    w-[896px]
    max-w-[calc(100vw-64px)]
    max-h-[calc(100vh-64px)]
    min-h-0
    flex-col
    overflow-hidden
    rounded-[8px]
    border
    border-white/[0.12]
    bg-[#081321]
    shadow-[0_25px_100px_rgba(0,0,0,0.65)]
  "
style={{
  width: "min(960px, calc(100vw - 64px))",
  height: "min(754px, calc(100vh - 64px))",
}}
>
        {/* ================================================= */}
        {/* HEADER */}
        {/* ================================================= */}

        <div
          className="
            flex
            shrink-0
            items-center
            justify-between
            border-b
            border-white/[0.08]
          "
          style={{ padding: "8px 20px" }}
        >
          <h2
            id="broker-modal-title"
            className="
              text-[23px]
              font-semibold
              tracking-tight
              text-white
            "
          >
            {isEditMode
              ? "Edit Broker"
              : "Add Broker Connection"}
          </h2>

          <button
  type="button"
  disabled={isSaving}
  onClick={onClose}
  aria-label="Close modal"
            className="
              flex
              h-9
              w-9
              items-center
              justify-center
              rounded-[8px]
              text-slate-400
              transition-colors
              hover:bg-white/[0.06]
              hover:text-white
            "
          >
            <X size={21} strokeWidth={1.8} />
          </button>
        </div>

{/* ================================================= */}
{/* SCROLLABLE CONTENT */}
{/* ================================================= */}

<div
  className="
    min-h-0
    flex-1
    overflow-y-scroll
    overscroll-contain
  "
  style={{ padding: "12px" }}
>
{/* ================================================= */}
{/* BROKER IDENTITY */}
{/* ================================================= */}

<div
className="
  grid
  items-center
  gap-4
  rounded-[8px]
  border
  border-white/[0.10]
  bg-gradient-to-r
  from-[#101D30]
  to-[#0B1728]
"
style={{
  padding: "10px 18px",
  gridTemplateColumns: "minmax(0, 1fr) auto auto",
}}
>
{/* BROKER IDENTITY */}

<div className="flex min-w-0 items-center gap-3">
  <VendorIcon
    vendor={normalizedBroker}
    size="sm"
  />

  <div className="min-w-0">
    <h3 className="truncate text-[17px] font-semibold text-white">
      {displayBrokerName}
    </h3>

    <p className="mt-1 truncate text-[12px] text-slate-400">
      Broker Integration
      <span className="mx-2 text-slate-600">·</span>
      {accountAlias || "Broker Account"}
    </p>
  </div>
</div>

{/* CONNECTION STATUS */}

<div
  className="
    flex
    items-center
    justify-center
    gap-2
    border-x
    border-white/[0.10]
  "
  style={{ padding: "0 24px" }}
>
  {isBrokerActive ? (
    <span
      style={{ padding: "6px 10px" }}
      className="
        inline-flex
        items-center
        gap-2
        whitespace-nowrap
        rounded-[8px]
        border
        border-emerald-500/40
        bg-emerald-500/10
        text-[12px]
        font-semibold
        text-emerald-400
      "
    >
      <CheckCircle2 size={17} />
      Active
    </span>
  ) : (
    <span
      style={{ padding: "6px 10px" }}
      className="
        inline-flex
        items-center
        gap-2
        whitespace-nowrap
        rounded-[8px]
        border
        border-white/10
        bg-white/[0.04]
        text-[12px]
        font-semibold
        text-slate-400
      "
    >
      Inactive
    </span>
  )}
</div>

{/* LAST SYNC */}

  <div className="flex items-center gap-3 pl-5">
    <CalendarDays
      size={25}
      strokeWidth={1.8}
      className="shrink-0 text-slate-400"
    />

    <div className="min-w-0">
      <p className="text-[11px] text-slate-400">
        Last Sync
      </p>

      <p className="mt-0.5 whitespace-nowrap text-[12px] font-semibold text-white">
        {formatLastSyncAt(lastSyncAt)}
      </p>
    </div>
  </div>
</div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

          {/* ================================================= */}
          {/* MAIN TWO-COLUMN LAYOUT */}
          {/* ================================================= */}

<div
  className="
    grid
    gap-4
  "
  style={{
    gridTemplateColumns:
      "minmax(0, 1.08fr) minmax(0, 0.92fr)",
  }}
>
            {/* ================================================= */}
            {/* LEFT COLUMN */}
            {/* ================================================= */}

            <div className="flex min-w-0 flex-col gap-4">

              {/* ============================================= */}
              {/* ACCOUNT CONFIGURATION */}
              {/* ============================================= */}

              <section
                className="
                  overflow-hidden
                  rounded-[8px]
                  border
                  border-white/[0.10]
                  bg-[#0D1929]
                "
              >
                {/* SECTION HEADER */}

                <div
                  className="
                    flex
                    items-center
                    gap-3
                    border-b
                    border-white/[0.08]
                  "
                  style={{ padding: "10px 18px" }}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-blue-500/10">
                    <UserRound
                      size={21}
                      className="text-blue-400"
                    />
                  </div>

                  <div>
                    <h3 className="text-[15px] font-semibold text-white">
                      Account Configuration
                    </h3>

                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Broker account details and Flex Query settings.
                    </p>
                  </div>
                </div>

                {/* FORM FIELDS */}

<div
  className="flex flex-col gap-3"
  style={{ padding: "16px 18px 19px" }}
>
  {/* ACCOUNT ALIAS */}

  <div
    className="grid items-center gap-3"
    style={{
      gridTemplateColumns: "135px minmax(0, 1fr)",
    }}
  >
    <label
      htmlFor="broker-account-alias"
      className={labelClassName}
    >
      Account Alias
      <span className="ml-1 text-red-400">*</span>
    </label>

    <input
      id="broker-account-alias"
      type="text"
      autoComplete="off"
      value={accountAlias}
      onChange={(event) =>
        onAccountAliasChange(event.target.value)
      }
      placeholder="e.g. Margin Account"
      style={{ padding: "0 12px" }}
      className={inputClassName}
    />
  </div>

  {/* BROKER ACCOUNT ID */}

  <div
    className="grid items-center gap-3"
    style={{
      gridTemplateColumns: "135px minmax(0, 1fr)",
    }}
  >
    <label
      htmlFor="broker-account-id"
      className={labelClassName}
    >
      Broker Account ID
      <span className="ml-1 text-red-400">*</span>
    </label>

<input
  id="broker-account-id"
  type="text"
  autoComplete="off"
  value={brokerAccountId}
  readOnly={isEditMode}
  onChange={(event) =>
    onBrokerAccountIdChange(event.target.value)
  }
  placeholder="e.g. U18458305"
  title={
    isEditMode
      ? "Broker Account ID cannot be changed after creation."
      : undefined
  }
  style={{
    padding: "0 12px",
    backgroundColor: isEditMode
      ? "#0A1422"
      : "#050C18",
  }}
  className={`${inputClassName} ${
    isEditMode
      ? "cursor-not-allowed text-slate-400"
      : ""
  }`}
/>
  </div>

  {/* QUERY ID */}

  <div
    className="grid items-center gap-3"
    style={{
      gridTemplateColumns: "135px minmax(0, 1fr)",
    }}
  >
    <label
      htmlFor="broker-query-id"
      className={labelClassName}
    >
      Query ID (Flex Query)
      <span className="ml-1 text-red-400">*</span>
    </label>

    <input
      id="broker-query-id"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={queryId}
      onChange={(event) =>
        onQueryIdChange(event.target.value)
      }
      placeholder="Enter Flex Query ID"
      style={{ padding: "0 12px" }}
      className={inputClassName}
    />
  </div>
</div>
              </section>


{/* ============================================= */}
{/* FLEX WEB SERVICE CREDENTIALS */}
{/* ============================================= */}

<section
  className="
    overflow-hidden
    rounded-[8px]
    border
    border-white/[0.10]
    bg-[#0D1929]
  "
>
  {/* SECTION HEADER */}

  <div
    className="
      flex
      items-center
      gap-3
      border-b
      border-white/[0.08]
    "
    style={{ padding: "10px 18px" }}
  >
    <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-blue-500/10">
      <KeyRound
        size={21}
        className="text-blue-400"
      />
    </div>

    <div>
      <h3 className="text-[15px] font-semibold text-white">
        Flex Web Service Credentials
      </h3>

      <p className="mt-0.5 text-[11px] text-slate-400">
        IBKR Flex Web Service token and validity period.
      </p>
    </div>
  </div>

  {/* CREDENTIAL CONTENT */}

  <div style={{ padding: "10px 16px" }}>

{/* FLEX TOKEN */}

<div
  className="grid items-center gap-1"
  style={{
    gridTemplateColumns: "90px minmax(0, 1fr)",
  }}
>
  <label
    htmlFor="broker-flex-token"
    className="
      text-[13px]
      font-medium
      text-slate-300
    "
  >
    Flex Token
    <span className="ml-1 text-red-400">*</span>
  </label>

  {/* TOKEN INPUT + UPDATE BUTTON */}

  <div className="flex min-w-0 items-center gap-3">

    <div className="relative min-w-0 flex-1">

      <input
        ref={flexTokenInputRef}
        id="broker-flex-token"
        type={
          showFlexToken && !isTokenReplacementMode
            ? "text"
            : "password"
        }
        autoComplete="new-password"
        value={flexToken}
        placeholder={
          isTokenReplacementMode
            ? "Enter new Flex Web Service token"
            : isEditMode
              ? "••••••••••••••••••••••••"
              : "Enter your Flex Web Service token"
        }
        onChange={(event) =>
          onFlexTokenChange(event.target.value)
        }
        style={{
          padding: "0 42px 0 12px",
          height: "36px",
        }}
        className="
          w-full
          rounded-[8px]
          border
          border-white/[0.10]
          bg-[#050C18]
          text-[13px]
          text-white
          outline-none
          transition-colors
          placeholder:text-slate-600
          focus:border-blue-500/60
          focus:ring-1
          focus:ring-blue-500/20
        "
      />

      {!isTokenReplacementMode && (
        <button
          type="button"
          onClick={() => {
            void onToggleFlexToken();
          }}
          aria-label={
            showFlexToken
              ? "Hide Flex Token"
              : "Reveal Flex Token"
          }
          className="
            absolute
            right-3
            top-1/2
            flex
            -translate-y-1/2
            items-center
            justify-center
            text-slate-400
            transition-colors
            hover:text-white
          "
        >
          {showFlexToken ? (
            <EyeOff size={18} />
          ) : (
            <Eye size={18} />
          )}
        </button>
      )}
    </div>

    {/* UPDATE TOKEN */}

    {isEditMode && (
      <button
        type="button"
        onClick={() => {
          // =========================================
          // START TOKEN REPLACEMENT
          // =========================================

          if (!isTokenReplacementMode) {
            // Preserve existing validity dates.
            previousTokenValidityRef.current = {
              activatedAt: flexTokenActivatedAt,
              expiresAt: flexTokenExpiresAt,
            };

            // Hide the saved token if currently visible.
            if (showFlexToken) {
              void onToggleFlexToken();
            }

            // Clear old token and validity information.
            onFlexTokenChange("");
            onFlexTokenActivatedAtChange("");
            onFlexTokenExpiresAtChange("");

            setIsTokenReplacementMode(true);

            flexTokenInputRef.current?.focus();

            return;
          }

          // =========================================
          // CANCEL TOKEN REPLACEMENT
          // =========================================

          const previousValidity =
            previousTokenValidityRef.current;

          // Restore original validity dates.
          if (previousValidity) {
            onFlexTokenActivatedAtChange(
              previousValidity.activatedAt
            );

            onFlexTokenExpiresAtChange(
              previousValidity.expiresAt
            );
          }

          previousTokenValidityRef.current = null;

          onFlexTokenChange("");

          setIsTokenReplacementMode(false);
        }}
        style={{
          padding: "0 16px",
          height: "36px",
          minWidth: "116px",
        }}
        className="
          shrink-0
          rounded-[8px]
          border
          border-white/[0.14]
          bg-white/[0.02]
          text-[12px]
          font-medium
          text-slate-300
          transition-all
          duration-200
          hover:border-blue-400/60
          hover:bg-blue-500/20
          hover:text-blue-300
          focus-visible:outline-none
          focus-visible:ring-2
          focus-visible:ring-blue-500/40
        "
      >
        {isTokenReplacementMode
          ? "Cancel Update"
          : "Update Token"}
      </button>
    )}

  </div>
</div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

    {/* TOKEN INFORMATION */}

    <div
      className="
        mt-4
        overflow-hidden
        rounded-[8px]
        border
        border-white/[0.09]
        bg-[#091423]
      "
    >
      <div className="grid grid-cols-2">

        {/* ACTIVATION DATE */}

        <div
          className="
            flex
            items-center
            gap-3
            border-b
            border-r
            border-white/[0.08]
          "
          style={{ padding: "12px" }}
        >
          <CalendarDays
            size={23}
            className="shrink-0 text-blue-400"
          />

          <div className="min-w-0">
            <p className="text-[11px] text-slate-400">
              Activation Date
            </p>

            <input
  id="flex-token-activated-at"
  type="datetime-local"
  step="1"
  aria-label="Flex token activation date and time"
  value={formatLocalDateTimeInput(flexTokenActivatedAt)}
  onChange={(event) =>
    onFlexTokenActivatedAtChange(
      localDateTimeInputToUtc(event.target.value)
    )
  }
style={{ transform: "translateY(4px)" }}
className="
  token-validity-date-input
  mt-1
  h-[34px]
  w-full
  min-w-0
    rounded-[8px]
    border
    border-white/[0.10]
    bg-[#050C18]
    px-2
    text-[11px]
    font-semibold
    text-slate-200
    outline-none
    focus:border-blue-500/60
    focus:ring-1
    focus:ring-blue-500/20
  "
/>
          </div>
        </div>

        {/* EXPIRATION DATE */}

        <div
          className="
            flex
            items-center
            gap-3
            border-b
            border-white/[0.08]
          "
          style={{ padding: "12px" }}
        >
          <CalendarDays
            size={23}
            className="shrink-0 text-blue-400"
          />

          <div className="min-w-0">
            <p className="text-[11px] text-slate-400">
              Expiration Date
            </p>

            <input
  id="flex-token-expires-at"
  type="datetime-local"
  step="1"
  aria-label="Flex token expiration date and time"
  value={formatLocalDateTimeInput(flexTokenExpiresAt)}
  onChange={(event) =>
    onFlexTokenExpiresAtChange(
      localDateTimeInputToUtc(event.target.value)
    )
  }
style={{ transform: "translateY(4px)" }}
className="
  token-validity-date-input
  mt-1
  h-[34px]
  w-full
  min-w-0
    rounded-[8px]
    border
    border-white/[0.10]
    bg-[#050C18]
    px-2
    text-[11px]
    font-semibold
    text-slate-200
    outline-none
    focus:border-blue-500/60
    focus:ring-1
    focus:ring-blue-500/20
  "
/>
          </div>
        </div>

        {/* VALIDITY REMAINING */}

        <div
          className="
            flex
            items-center
            gap-3
            border-r
            border-white/[0.08]
          "
          style={{ padding: "12px" }}
        >
          <Clock3
            size={23}
            className="shrink-0 text-blue-400"
          />

          <div className="min-w-0">
            <p className="text-[11px] text-slate-400">
              Validity Remaining
            </p>

            <p
  className={`mt-1 text-[12px] font-semibold ${validityRemaining.className}`}
>
  {validityRemaining.label}
</p>
          </div>
        </div>

{/* TOKEN STATUS */}

<div
  className="
    flex
    items-center
    gap-3
  "
  style={{ padding: "10px" }}
>
  <ShieldCheck
    size={23}
    className={`shrink-0 ${
      isTokenVerified ? "text-emerald-400" : "text-slate-400"
    }`}
  />

  <div className="min-w-0">
    <p className="text-[11px] text-slate-400">
      Token Status
    </p>

    <span
      style={{ padding: "3px 10px" }}
      className={`
        mt-1
        inline-flex
        rounded-[8px]
        border
        text-[11px]
        font-semibold
        ${
          isTokenVerified
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            : "border-white/[0.10] bg-white/[0.04] text-slate-400"
        }
      `}
    >
      {isTokenVerified ? "Verified" : "Not Verified"}
    </span>

    <p
  className="mt-1 text-[10px] text-slate-500"
  style={{ transform: "translateY(4px)" }}
>
      Last verified:{" "}
      {isTokenVerified
        ? formatLastSyncAt(flexTokenVerifiedAt)
        : "Never"}
    </p>
  </div>
</div>

      </div>
    </div>
  </div>
</section>

            </div>

            {/* ================================================= */}
            {/* RIGHT COLUMN */}
            {/* ================================================= */}

            <div className="min-w-0">
              <section
                className="
                  flex
                  h-full
                  flex-col
                  overflow-hidden
                  rounded-[8px]
                  border
                  border-white/[0.10]
                  bg-[#0D1929]
                "
              >
                {/* SECTION HEADER */}

                <div
                  className="
                    flex
                    items-center
                    gap-3
                    border-b
                    border-white/[0.08]
                  "
                  style={{ padding: "10px 18px" }}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-blue-500/10">
                    <Activity
                      size={22}
                      className="text-blue-400"
                    />
                  </div>

                  <div>
                    <h3 className="text-[15px] font-semibold text-white">
                      Connection Diagnostics
                    </h3>

                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Verify your IBKR Flex credentials and query configuration.
                    </p>
                  </div>
                </div>

                {/* DIAGNOSTIC CONTENT */}

                <div
                  className="flex flex-1 flex-col"
                  style={{ padding: "16px" }}
                >
                  {/* FLEX TOKEN STATUS */}

                  <div
                    className="
                      flex
                      items-center
                      gap-3
                      rounded-[8px]
                      border
                      border-white/[0.09]
                      bg-[#101E30]
                    "
                    style={{ padding: "10px" }}
                  >
                    <ShieldCheck
                      size={27}
                      className="shrink-0 text-slate-400"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-white">
                        Flex Token
                      </p>

                      <p className="mt-1 text-[11px] text-slate-400">
                        Authenticate with IBKR Flex Web Service.
                      </p>
                    </div>

<span
  style={{ padding: "6px 12px" }}
  className={`
    shrink-0
    inline-flex
    items-center
    justify-center
    rounded-[8px]
    border
    text-[10px]
    font-semibold
    whitespace-nowrap
    ${flexTokenStatus.className}
  `}
>
  {flexTokenStatus.label}
</span>
                  </div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

                  {/* FLEX QUERY STATUS */}

                  <div
                    className="
                      mt-3
                      flex
                      items-center
                      gap-3
                      rounded-[8px]
                      border
                      border-white/[0.09]
                      bg-[#101E30]
                    "
                    style={{ padding: "10px" }}
                  >
                    <FileText
                      size={27}
                      className="shrink-0 text-slate-400"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-white">
                        Flex Query
                      </p>

                      <p className="mt-1 text-[11px] text-slate-400">
                        Validate Flex Query configuration.
                      </p>
                    </div>

<span
  style={{ padding: "6px 12px" }}
  className={`
    shrink-0
    inline-flex
    items-center
    justify-center
    rounded-[8px]
    border
    text-[10px]
    font-semibold
    whitespace-nowrap
    ${flexQueryStatus.className}
  `}
>
  {flexQueryStatus.label}
</span>
                  </div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

                  {/* DATA RETRIEVAL STATUS */}

                  <div
                    className="
                      mt-3
                      flex
                      items-center
                      gap-3
                      rounded-[8px]
                      border
                      border-white/[0.09]
                      bg-[#101E30]
                    "
                    style={{ padding: "10px" }}
                  >
                    <Activity
                      size={27}
                      className="shrink-0 text-slate-400"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-white">
                        Data Retrieval
                      </p>

                      <p className="mt-1 text-[11px] text-slate-400">
                        Verify Flex statement data can be retrieved.
                      </p>
                    </div>

<span
  style={{ padding: "6px 12px" }}
  className={`
    shrink-0
    inline-flex
    items-center
    justify-center
    rounded-[8px]
    border
    text-[10px]
    font-semibold
    whitespace-nowrap
    ${dataRetrievalStatus.className}
  `}
>
  {dataRetrievalStatus.label}
</span>
                  </div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

{/* ACCOUNT VERIFICATION STATUS */}

<div
  className="
    mt-3
    flex
    items-center
    gap-3
    rounded-[8px]
    border
    border-white/[0.09]
    bg-[#101E30]
  "
  style={{ padding: "10px" }}
>
  <UserRound
    size={27}
    className="shrink-0 text-slate-400"
  />

  <div className="min-w-0 flex-1">
    <p className="text-[13px] font-semibold text-white">
      Account Verification
    </p>

    <p className="mt-1 text-[11px] text-slate-400">
      {connectionTestResult?.diagnostics?.accountVerification?.message ??
        "Verify the retrieved statement belongs to the configured broker account."}
    </p>
  </div>

  <span
    style={{ padding: "6px 12px" }}
    className={`
      shrink-0
      inline-flex
      items-center
      justify-center
      rounded-[8px]
      border
      text-[10px]
      font-semibold
      whitespace-nowrap
      ${accountVerificationStatus.className}
    `}
  >
    {accountVerificationStatus.label}
  </span>
</div>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

{/* TEST CONNECTION */}

<div className="mt-6">
  <button
    type="button"
    onClick={() => void handleTestConnection()}
    disabled={isTestingConnection || isSaving}
    aria-busy={isTestingConnection}
    className="
      flex
      h-[40px]
      w-full
      cursor-pointer
      items-center
      justify-center
      gap-2.5
      rounded-[8px]
      border
      border-blue-400/20
      bg-blue-600
      text-[14px]
      font-semibold
      text-white
      transition-opacity
      hover:bg-blue-500
      disabled:cursor-not-allowed
      disabled:opacity-70
    "
  >
    {isTestingConnection ? (
      <LoaderCircle
        size={18}
        className="animate-spin"
      />
    ) : (
      <Play
        size={18}
        fill="currentColor"
      />
    )}

    {isTestingConnection
      ? "Testing Connection..."
      : "Test Connection"}
  </button>

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>

                  </div>

                  {/* DIAGNOSTIC INFORMATION */}

                  <div
                    className="
                      mt-auto
                      pt-7
                    "
                  >
                    <div
                      className="
                        flex
                        items-start
                        gap-2.5
                        rounded-[8px]
                        border
                        border-blue-400/[0.12]
                        bg-blue-500/[0.04]
                      "
                      style={{ padding: "10px" }}
                    >
                      <Clock3
                        size={16}
                        className="mt-0.5 shrink-0 text-blue-400"
                      />

<p className="text-[11px] leading-relaxed text-slate-400">
  {connectionTestResult ? (
    connectionTestResult.error ||
    connectionTestResult.message ||
    (connectionTestResult.success
      ? "IBKR connection test completed successfully."
      : "IBKR connection test failed. Review the diagnostic statuses above.")
  ) : (
    "Run Test Connection to verify your IBKR credentials, Flex Query, and statement data retrieval. No executions are imported and no trading data is modified."
  )}
</p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>


{saveError && (
  <div
    role="alert"
    aria-live="polite"
    className="
      shrink-0
      border-t
      border-red-500/20
      bg-red-500/[0.05]
    "
    style={{ padding: "10px 22px" }}
  >
    <p className="text-[12px] font-medium text-red-400">
      {saveError}
    </p>
  </div>
)}

        {/* ================================================= */}
        {/* FOOTER */}
        {/* ================================================= */}

        <div
          className="
            flex
            shrink-0
            flex-col-reverse
            items-stretch
            justify-between
            gap-3
            border-t
            border-white/[0.09]
            bg-[#091321]
            sm:flex-row
            sm:items-center
          "
          style={{ padding: "14px 22px" }}
        >
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <LockKeyhole size={14} />

            <span>
              Broker configuration and credentials
            </span>
          </div>

          <div className="flex items-center justify-end gap-3">
<button
  type="button"
  disabled={isSaving}
  onClick={onClose}
  style={{ padding: "8px 20px" }}
  className="
    rounded-[8px]
    border
    border-white/[0.13]
    bg-white/[0.03]
    text-[13px]
    font-semibold
    text-slate-300
    transition-colors
    hover:bg-white/[0.08]
    hover:text-white
  "
>
  Cancel
</button>

<button
  type="button"
  disabled={isSaving || isTestingConnection}
  onClick={() => {
    void handleSave();
  }}
  aria-busy={isSaving}
  style={{ padding: "8px 20px" }}
  className="
    inline-flex
    items-center
    justify-center
    gap-2
    rounded-[8px]
    border
    border-blue-400/20
    bg-gradient-to-r
    from-blue-600
    to-blue-500
    text-[13px]
    font-semibold
    text-white
    shadow-[0_4px_15px_rgba(37,99,235,0.20)]
    transition-all
    hover:from-blue-500
    hover:to-blue-400
    hover:shadow-[0_4px_20px_rgba(37,99,235,0.30)]
    disabled:cursor-not-allowed
    disabled:opacity-70
  "
>
  {isSaving ? (
    <>
      <LoaderCircle size={15} className="animate-spin" />
      Saving...
    </>
  ) : (
    isEditMode ? "Save Changes" : "Add Broker"
  )}
</button>
          </div>
        </div>
      </div>
    </div>
  );
}

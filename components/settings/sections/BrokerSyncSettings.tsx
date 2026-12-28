"use client";

import {
  useEffect,
  useState,
} from "react";

import { supabase } from "@/lib/supabase";

import BrokerSyncOverview from "@/components/settings/broker-sync/BrokerSyncOverview";

import EditBrokerModal, {
  type BrokerConnectionTestResult,
} from "@/components/settings/broker-sync/EditBrokerModal";

import {
  Search,
  Pencil,
  Trash2,
  AlertCircle,
} from "lucide-react";

import VendorIcon from "@/components/common/VendorIcon";

import { createPortal } from "react-dom";

export default function BrokerSyncSettings() {

  const [
    brokerConnections,
    setBrokerConnections,
  ] = useState<any[]>([]);


  const [
    isEditModalOpen,
    setIsEditModalOpen,
  ] = useState(false);

  const [
    selectedBroker,
    setSelectedBroker,
  ] = useState<any>(null);

  const [
  brokerToArchive,
  setBrokerToArchive,
] = useState<any>(null);

const [
  isArchiving,
  setIsArchiving,
] = useState(false);

const [
  archiveError,
  setArchiveError,
] = useState<string | null>(null);

const [
  duplicateBrokerError,
  setDuplicateBrokerError,
] = useState<string | null>(null);

  const [
  modalMode,
  setModalMode,
] = useState<"add" | "edit">("edit");

  const [
    editAccountAlias,
    setEditAccountAlias,
  ] = useState("");

  const [
    editQueryId,
    setEditQueryId,
  ] = useState("");

  const [
    editFlexToken,
    setEditFlexToken,
  ] = useState("");

  const [
  editFlexTokenActivatedAt,
  setEditFlexTokenActivatedAt,
] = useState("");

const [
  editFlexTokenExpiresAt,
  setEditFlexTokenExpiresAt,
] = useState("");

  const [
  editBrokerAccountId,
  setEditBrokerAccountId,
] = useState("");

const [
  isSyncing,
  setIsSyncing,
] = useState(false);

const [
  showFlexToken,
  setShowFlexToken,
] = useState(false);

const [
  brokerSearchQuery,
  setBrokerSearchQuery,
] = useState("");

const [viewportSize, setViewportSize] = useState<{
  width: number;
  height: number;
} | null>(null);

useEffect(() => {
  const updateViewportSize = () => {
    setViewportSize({
      width: window.innerWidth,
      height: window.innerHeight,
    });
  };

  updateViewportSize();

  window.addEventListener("resize", updateViewportSize);

  return () => {
    window.removeEventListener("resize", updateViewportSize);
  };
}, []);

// =====================================
// SYNC ALL BROKERS
// =====================================

const handleSyncNow = async () => {

  try {

    setIsSyncing(true);

    const {
      data: {
        session,
      },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {

      console.error(
        "NO AUTHENTICATED SESSION"
      );

      return;
    }

    const response =
      await fetch(
        "/api/sync-all-brokers",
        {
          method: "POST",
          headers: {
            Authorization:
              `Bearer ${session.access_token}`,
          },
        }
      );

    const data =
      await response.json();

    console.log(
      "SYNC RESULT:",
      data
    );

    if (!response.ok || !data.success) {

      console.error(
        "SYNC FAILED:",
        data
      );

      return;
    }

    // Refresh the page to reload broker data
    window.location.reload();

  } catch (error) {

    console.error(
      "SYNC FAILED:",
      error
    );

  } finally {

    setIsSyncing(false);
  }

};

// =====================================
// TEST BROKER CONNECTION
// =====================================

const handleTestConnection = async (
  input: { flexToken?: string }
): Promise<BrokerConnectionTestResult> => {
  try {
    // =====================================
    // AUTHENTICATE USER
    // =====================================

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      return {
        success: false,
        error: "Your session has expired. Please sign in again.",
      };
    }

    // =====================================
    // VALIDATE EDIT MODE
    // =====================================

    if (
      modalMode === "edit" &&
      !selectedBroker?.id
    ) {
      return {
        success: false,
        error: "No broker connection selected for testing.",
      };
    }

    // =====================================
    // BUILD TEST REQUEST
    // =====================================

    const requestBody = {
      ...(modalMode === "edit"
        ? { brokerId: selectedBroker.id }
        : {}),

      brokerAccountId: editBrokerAccountId.trim(),
      queryId: editQueryId.trim(),

      ...(input.flexToken
        ? { flexToken: input.flexToken }
        : {}),
    };

    // =====================================
    // CALL DEDICATED TEST ENDPOINT
    // =====================================

    const response = await fetch(
      "/api/broker-connections/test",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      }
    );

    // =====================================
    // READ AND VALIDATE RESPONSE
    // =====================================

    const responseData: unknown =
      await response.json().catch(() => null);

    if (
      !responseData ||
      typeof responseData !== "object" ||
      !("success" in responseData) ||
      typeof responseData.success !== "boolean"
    ) {
      return {
        success: false,
        error: "The server returned an invalid connection-test response.",
      };
    }

    const result =
      responseData as BrokerConnectionTestResult;

    if (!response.ok && result.success) {
      return {
        success: false,
        error:
          result.error ||
          `Connection test failed with HTTP ${response.status}.`,
        diagnostics: result.diagnostics,
      };
    }

    // =====================================
    // REFRESH SAVED TOKEN VERIFICATION
    // =====================================

    const isSavedCredentialTest =
      modalMode === "edit" &&
      Boolean(selectedBroker?.id) &&
      !input.flexToken?.trim() &&
      editQueryId.trim() === selectedBroker.flex_query_id;

    const credentialsAccepted =
      result.diagnostics?.flexToken.status === "passed" &&
      result.diagnostics?.flexQuery.status === "passed";

    const credentialsExplicitlyRejected =
      result.diagnostics?.flexToken.status === "failed" ||
      result.diagnostics?.flexQuery.status === "failed";

    if (
      isSavedCredentialTest &&
      (credentialsAccepted || credentialsExplicitlyRejected)
    ) {
      const brokerId = selectedBroker.id;

      const {
        data: verificationData,
        error: verificationError,
      } = await supabase
        .from("broker_connections")
        .select("flex_token_verified_at")
        .eq("id", brokerId)
        .eq("user_id", session.user.id)
        .eq("is_active", true)
        .is("deleted_at", null)
        .maybeSingle();

      if (verificationError) {
        console.error(
          "FAILED TO REFRESH BROKER TOKEN VERIFICATION:",
          verificationError.code
        );
      } else if (verificationData) {
        setSelectedBroker((current: any) =>
          current?.id === brokerId
            ? {
                ...current,
                flex_token_verified_at:
                  verificationData.flex_token_verified_at,
              }
            : current
        );

        setBrokerConnections((current) =>
          current.map((broker) =>
            broker.id === brokerId
              ? {
                  ...broker,
                  flex_token_verified_at:
                    verificationData.flex_token_verified_at,
                }
              : broker
          )
        );
      }
    }

    return result;

  } catch {
    return {
      success: false,
      error: "Unable to reach the connection-test service. Please try again.",
    };
  }
};

// =====================================
// SAVE BROKER
// =====================================


const handleSaveBroker = async ({
  replaceFlexToken,
  flexTokenActivatedAt,
  flexTokenExpiresAt,
}: {
  replaceFlexToken: boolean;
  flexTokenActivatedAt: string;
  flexTokenExpiresAt: string;
}) => {

  // =====================================
  // AUTHENTICATE USER SESSION
  // =====================================

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error(
      "Your session has expired. Please sign in again."
    );
  }

  const isAddMode = modalMode === "add";

  if (!isAddMode && !selectedBroker?.id) {
    throw new Error(
      "No broker connection selected."
    );
  }

  const accountAlias = editAccountAlias.trim();
  const brokerAccountId = editBrokerAccountId.trim();
  const flexQueryId = editQueryId.trim();
  const newFlexToken = editFlexToken.trim();

  // =====================================
// DETECT WHAT CHANGED
// =====================================

const toTimestamp = (
  value: string | null | undefined
): number | null => {
  if (!value) return null;

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp)
    ? timestamp
    : null;
};

const validityDatesChanged =
  toTimestamp(flexTokenActivatedAt) !==
    toTimestamp(selectedBroker?.flex_token_activated_at) ||
  toTimestamp(flexTokenExpiresAt) !==
    toTimestamp(selectedBroker?.flex_token_expires_at);

const brokerSettingsChanged =
  isAddMode ||
  accountAlias !== selectedBroker?.account_alias ||
  flexQueryId !== selectedBroker?.flex_query_id;

const isDateOnlyUpdate =
  !isAddMode &&
  !replaceFlexToken &&
  !brokerSettingsChanged &&
  validityDatesChanged;

  if (
  !isAddMode &&
  !replaceFlexToken &&
  !brokerSettingsChanged &&
  !validityDatesChanged
) {
  setIsEditModalOpen(false);
  setShowFlexToken(false);
  setEditFlexToken("");
  return;
}

  // =====================================
  // VALIDATE FORM
  // =====================================

  if (!accountAlias || !flexQueryId) {
    throw new Error(
      "Account alias and Flex Query ID are required."
    );
  }

  if (isAddMode && !brokerAccountId) {
    throw new Error(
      "Broker Account ID is required."
    );
  }

  if (replaceFlexToken && !newFlexToken) {
    throw new Error(
      "A Flex token is required."
    );
  }

  // =====================================
  // BUILD REQUEST
  // =====================================

const toUtcTimestampOrNull = (
  value: string | null | undefined
): string | null => {
    if (!value) return null;

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
      throw new Error("Invalid token validity date.");
    }

    return date.toISOString();
  };

  const activationTimestamp =
    toUtcTimestampOrNull(flexTokenActivatedAt);

  const expirationTimestamp =
    toUtcTimestampOrNull(flexTokenExpiresAt);

  const updateTokenValidity =
    replaceFlexToken || validityDatesChanged;

  const endpoint = isAddMode
    ? "/api/broker-connections"
    : isDateOnlyUpdate
      ? `/api/broker-connections/${selectedBroker.id}/token-validity`
      : `/api/broker-connections/${selectedBroker.id}`;

const requestBody = isAddMode
  ? {
      accountAlias,
      brokerAccountId,
      flexQueryId,
      flexToken: newFlexToken,
      flexTokenActivatedAt: activationTimestamp,
      flexTokenExpiresAt: expirationTimestamp,
    }
  : isDateOnlyUpdate
    ? {
        expectedFlexTokenActivatedAt:
          toUtcTimestampOrNull(
            selectedBroker.flex_token_activated_at
          ),
        expectedFlexTokenExpiresAt:
          toUtcTimestampOrNull(
            selectedBroker.flex_token_expires_at
          ),
        flexTokenActivatedAt: activationTimestamp,
        flexTokenExpiresAt: expirationTimestamp,
      }
    : {
        accountAlias,
        flexQueryId,
        updateTokenValidity,
        ...(replaceFlexToken
          ? { flexToken: newFlexToken }
          : {}),
        ...(updateTokenValidity
          ? {
              expectedFlexTokenActivatedAt:
                toUtcTimestampOrNull(
                  selectedBroker.flex_token_activated_at
                ),
              expectedFlexTokenExpiresAt:
                toUtcTimestampOrNull(
                  selectedBroker.flex_token_expires_at
                ),
              flexTokenActivatedAt: activationTimestamp,
              flexTokenExpiresAt: expirationTimestamp,
            }
          : {}),
      };

  // =====================================
  // SAVE THROUGH SERVER API
  // =====================================

  const response = await fetch(endpoint, {
    method: isAddMode ? "POST" : "PATCH",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
    body: JSON.stringify(requestBody),
  });

  const responseData: unknown =
    await response.json().catch(() => null);

if (
  !responseData ||
  typeof responseData !== "object" ||
  !("success" in responseData) ||
  responseData.success !== true
) {
  const errorMessage =
    responseData &&
    typeof responseData === "object" &&
    "error" in responseData &&
    typeof responseData.error === "string"
      ? responseData.error
      : "Unable to save the broker connection.";

  if (isAddMode && response.status === 409) {
    setDuplicateBrokerError(
      "This broker account is already connected."
    );

    return;
  }

  throw new Error(errorMessage);
}

  // =====================================
  // UPDATE LOCAL BROKER LIST
  // =====================================

  if (isAddMode) {
    const responseId =
      "brokerConnectionId" in responseData &&
      typeof responseData.brokerConnectionId === "string"
        ? responseData.brokerConnectionId
        : null;

    if (!responseId) {
      throw new Error(
        "The server did not return a valid broker connection ID."
      );
    }

    const now = new Date().toISOString();

    const optimisticBroker = {
      id: responseId,
      user_id: session.user.id,
      broker: "IBKR",
      account_alias: accountAlias,
      broker_account_id: brokerAccountId,
      flex_query_id: flexQueryId,
      flex_token_activated_at: activationTimestamp,
      flex_token_expires_at: expirationTimestamp,
      flex_token_verified_at: null,
      is_active: true,
      created_at: now,
      updated_at: now,
      last_sync_at: null,
      last_sync_status: null,
      last_sync_error: null,
      last_sync_execution_count: null,
    };

    setBrokerConnections((current) => [
      ...current.filter(
        (broker) => broker.id !== responseId
      ),
      optimisticBroker,
    ]);

    // Retrieve the persisted row so restoration retains
    // its existing historical sync metadata.
    const {
      data: savedBroker,
      error: refreshError,
    } = await supabase
      .from("broker_connections")
      .select(`
        id,
        user_id,
        broker,
        account_alias,
        broker_account_id,
        flex_query_id,
        flex_token_activated_at,
        flex_token_expires_at,
        flex_token_verified_at,
        is_active,
        created_at,
        updated_at,
        last_sync_at,
        last_sync_status,
        last_sync_error,
        last_sync_execution_count
      `)
            .eq("id", responseId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!refreshError && savedBroker) {
      setBrokerConnections((current) =>
        current.map((broker) =>
          broker.id === responseId
            ? savedBroker
            : broker
        )
      );
    } else {
      console.error(
        "BROKER SAVED BUT REFRESH FAILED:",
        refreshError
      );
    }
} else {
  const brokerId = selectedBroker.id;

  let flexTokenVerifiedAt =
    selectedBroker.flex_token_verified_at ?? null;

  const credentialsMayHaveChanged =
    replaceFlexToken ||
    flexQueryId !== selectedBroker.flex_query_id;

  if (credentialsMayHaveChanged) {
    const {
      data: verificationData,
      error: verificationError,
    } = await supabase
      .from("broker_connections")
      .select("flex_token_verified_at")
      .eq("id", brokerId)
      .eq("user_id", session.user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (verificationError) {
      console.error(
        "FAILED TO REFRESH VERIFICATION AFTER CREDENTIAL UPDATE:",
        verificationError.code
      );

      // Fail closed instead of showing stale verification.
      flexTokenVerifiedAt = null;
    } else {
      flexTokenVerifiedAt =
        verificationData?.flex_token_verified_at ?? null;
    }
  }

  setBrokerConnections((current) =>
    current.map((broker) =>
      broker.id === brokerId
        ? {
            ...broker,
            account_alias: accountAlias,
            flex_query_id: flexQueryId,
            flex_token_verified_at: flexTokenVerifiedAt,
            ...(updateTokenValidity
              ? {
                  flex_token_activated_at: activationTimestamp,
                  flex_token_expires_at: expirationTimestamp,
                }
              : {}),
          }
        : broker
    )
  );
}

  // =====================================
  // CLOSE AND CLEAR MODAL
  // =====================================

  setShowFlexToken(false);
  setEditFlexToken("");
  setIsEditModalOpen(false);

};


// =====================================
// ARCHIVE BROKER CONNECTION
// =====================================

const handleArchiveBroker = async () => {
  if (!brokerToArchive?.id || isArchiving) {
    return;
  }

  setIsArchiving(true);
  setArchiveError(null);

  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      throw new Error(
        "Your session has expired. Please sign in again."
      );
    }

    const response = await fetch(
      `/api/broker-connections/${brokerToArchive.id}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      }
    );

    const responseData: unknown =
      await response.json().catch(() => null);

    const isSuccessfulResponse =
      responseData !== null &&
      typeof responseData === "object" &&
      "success" in responseData &&
      responseData.success === true;

    if (!response.ok || !isSuccessfulResponse) {
      const errorMessage =
        responseData !== null &&
        typeof responseData === "object" &&
        "error" in responseData &&
        typeof responseData.error === "string"
          ? responseData.error
          : "Unable to archive the broker connection.";

      throw new Error(errorMessage);
    }

    const archivedBrokerId = brokerToArchive.id;

    setBrokerConnections((current) =>
      current.filter(
        (connection) => connection.id !== archivedBrokerId
      )
    );

    setBrokerToArchive(null);
    setArchiveError(null);
  } catch (error) {
    setArchiveError(
      error instanceof Error
        ? error.message
        : "Unable to archive the broker connection."
    );
  } finally {
    setIsArchiving(false);
  }
};

// =====================================
// TOGGLE FLEX TOKEN VISIBILITY
// =====================================

const handleToggleFlexToken = async () => {

  // HIDE TOKEN

  if (showFlexToken) {
    setShowFlexToken(false);
    return;
  }

  // ADD MODE

  if (!selectedBroker) {
    setShowFlexToken(true);
    return;
  }

  // TOKEN ALREADY LOADED

  if (editFlexToken) {
    setShowFlexToken(true);
    return;
  }

  // LOAD TOKEN SECURELY

  try {
    const {
      data: {
        session,
      },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      console.error("NO AUTHENTICATED SESSION");
      return;
    }

    const response = await fetch(
      `/api/broker-connections/${selectedBroker.id}/token`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      console.error(
        "FAILED TO LOAD FLEX TOKEN:",
        data
      );
      return;
    }

    setEditFlexToken(data.flexToken || "");
    setShowFlexToken(true);

  } catch (error) {
    console.error(
      "FAILED TO LOAD FLEX TOKEN:",
      error
    );
  }
};

// =====================================
// LOAD BROKER CONNECTIONS
// =====================================

useEffect(() => {
  let isMounted = true;

  const loadBrokerConnections = async () => {
    const {
      data,
      error,
    } = await supabase
      .from("broker_connections")
      .select(`
        id,
        user_id,
        broker,
        account_alias,
        broker_account_id,
        flex_query_id,
        flex_token_activated_at,
        flex_token_expires_at,
        flex_token_verified_at,
        is_active,
        created_at,
        updated_at,
        last_sync_at,
        last_sync_status,
               last_sync_error,
        last_sync_execution_count
      `)
      .is("deleted_at", null);

    if (error) {
      console.error(
        "FAILED TO LOAD BROKER CONNECTIONS:",
        error
      );
      return;
    }

    if (isMounted) {
      setBrokerConnections(data ?? []);
    }
  };

  void loadBrokerConnections();

  return () => {
    isMounted = false;
  };
}, []);

// =====================================
// FILTER BROKER CONNECTIONS
// =====================================

  const normalizedSearchQuery =
    brokerSearchQuery.trim().toLowerCase();

  const filteredBrokerConnections =
    brokerConnections.filter((connection) => {

      if (!normalizedSearchQuery) return true;

      return [
        connection.broker,
        connection.account_alias,
        connection.broker_account_id,
        connection.flex_query_id,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedSearchQuery)
      );

    });

  // =====================================
  // RENDER
  // =====================================

  return (
    <>
      <div className="w-full text-white">

        {/* ===================================== */}
        {/* INVISIBLE SPACER */}
        {/* ===================================== */}

        <div className="h-[6px]" />

        {/* BROKER SYNC OVERVIEW */}

        <BrokerSyncOverview
          connections={brokerConnections}
          isSyncing={isSyncing}
          onSyncNow={handleSyncNow}
        />

        {/* SPACER */}

<div
  aria-hidden="true"
  style={{
    height: "12px",
    flexShrink: 0,
  }}
/>



        {/* ===================================== */}
        {/* PREMIUM CONTENT CARD */}
        {/* ===================================== */}

        <div
          className="
            rounded-[8px]
            border
            border-white/10
            bg-gradient-to-b
            from-[#0B1220]
            to-[#09101C]
            shadow-2xl
            px-[34px]
            py-8
            min-h-[150px]
          "
        >


{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[6px]" />
          {/* ===================================== */}
          {/* CARD HEADER */}
          {/* ===================================== */}

          <div
  className="
    relative
    left-[12px]
    flex
    items-center
    justify-between
    mb-8
  "
>

            <div>

              <h2
                className="
                  text-xl
                  font-semibold
                  mb-1
                "
              >
                Connected Brokers
              </h2>

              <p
                className="
                  text-sm
                  text-zinc-400
                "
              >
                Configure and manage
                broker synchronization.
              </p>

            </div>

<div
  className="
    relative
    right-[25px]
    flex
    items-center
    gap-3
  "
>
  {/* SEARCH ACCOUNTS */}

  <div className="relative">
    <Search
      className="
        pointer-events-none
        absolute
        left-3
        top-1/2
        h-4
        w-4
        -translate-y-1/2
        text-slate-400
      "
    />

    <input
      type="text"
      value={brokerSearchQuery}
      onChange={(event) =>
        setBrokerSearchQuery(event.target.value)
      }
      placeholder="Search accounts..."
      aria-label="Search broker accounts"
      style={{
        borderRadius: "8px",
        padding: "8px 12px 8px 36px",
        backgroundColor: "#060e1b",
      }}
      className="
        h-9
        w-[270px]
        border
        border-white/15
        text-[12px]
        text-white
        outline-none
        placeholder:text-slate-500
        focus:border-blue-500/50
      "
    />
  </div>

{/* ADD BROKER */}

<button
  type="button"
onClick={() => {
  setModalMode("add");
  setSelectedBroker(null);
  setEditAccountAlias("");
  setEditQueryId("");
  setEditFlexToken("");
  setEditFlexTokenActivatedAt("");
  setEditFlexTokenExpiresAt("");
  setEditBrokerAccountId("");
  setShowFlexToken(false);
  setIsEditModalOpen(true);
}}
  style={{
    borderRadius: "8px",
    padding: "8px 10px",
  }}
  className="
    group
    inline-flex
    items-center
    justify-center
    gap-2
    border
    border-blue-400/20
    bg-blue-600
    text-[12px]
    font-semibold
    text-white
    transition-colors
    hover:bg-blue-500
  "
>
  <span
    aria-hidden="true"
    className="
      inline-block
      transition-transform
      duration-500
      ease-in-out
      group-hover:rotate-[360deg]
    "
  >
    +
  </span>

  <span>Add Broker</span>
</button>
</div>

          </div>


          {/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[8px]" />

          {/* ===================================== */}
          {/* BROKER TABLE */}
          {/* ===================================== */}

<div className="px-[10px]">

  <div
    style={{
      borderRadius: "8px",
    }}
    className="
      relative
      left-[12px]
      w-[98%]
      overflow-hidden
      border
      border-white/10
    "
  >

    {/* TABLE */}


{/* TABLE HEADER */}

<div
  className="
    grid
    px-10
    py-3
    text-zinc-500
    border-b
    border-white/10
    bg-white/[0.02]
  "
  style={{
    gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
  }}
>
  <div className="text-center text-[15px] font-semibold">
    Broker
  </div>

  <div className="text-center text-[15px] font-semibold">
    Account Alias
  </div>

  <div className="text-center text-[15px] font-semibold">
    Broker Account ID
  </div>

  <div className="text-center text-[15px] font-semibold">
    Query ID
  </div>

  <div className="text-center text-[15px] font-semibold">
    Status
  </div>

  <div className="text-center text-[15px] font-semibold">
    Executions Processed
  </div>

  <div className="text-center text-[15px] font-semibold">
    Actions
  </div>
</div>


{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[4px]" />    

           {/* TABLE ROWS */}

{filteredBrokerConnections.map(
  (connection, index) => {

return (
  <div
    key={connection.id}
    className="
      group
      grid
      grid-cols-7
      items-center
      px-10
      py-3
      border-b
      border-white/5
    "
  >

{/* BROKER */}

<div className="flex items-center justify-center gap-2">
  <VendorIcon
    vendor={connection.broker ?? ""}
    size="sm"
  />

  <span className="text-[14px] font-semibold text-white">
    {connection.broker}
  </span>
</div>

{/* ACCOUNT ALIAS */}

<div
  className="
    text-center
    text-[14px]
    text-zinc-400
  "
>
  {connection.account_alias || "Primary"}
</div>

{/* BROKER ACCOUNT ID */}

<div
  className="
    text-center
    font-mono
    text-[13px]
    text-zinc-500
  "
>
  {connection.broker_account_id || "—"}
</div>

{/* QUERY ID */}

<div
  className="
    text-center
    text-zinc-400
    font-mono
    text-[14px]
  "
>
  {connection.flex_query_id}
</div>

{/* STATUS */}

<div className="flex justify-center">
  <div
    className={`
      inline-flex
      items-center
      gap-2
      text-[12px]
      font-medium
      ${connection.is_active === true
        ? "text-emerald-400"
        : "text-slate-400"
      }
    `}
  >
    <div
      className={`
        h-3
        w-3
        rounded-full
        ${connection.is_active === true
          ? "bg-emerald-500"
          : "bg-slate-600"
        }
      `}
    />

    {connection.is_active === true ? "ACTIVE" : "INACTIVE"}
  </div>
</div>

{/* EXECUTIONS PROCESSED */}

<div className="flex justify-center">
  <div
style={{
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "9px",
  width: "145px",
  padding: "5px 10px",
  borderRadius: "8px",
}}
  >
{/* SYNC STATUS INDICATOR */}

<div className="relative shrink-0">

  {/* GREEN STATUS DOT */}

  <div
    className={`peer h-3 w-3 rounded-full ${
      connection.last_sync_status === "success"
        ? "bg-emerald-500"
        : connection.last_sync_status === "error"
          ? "bg-red-500"
          : "bg-slate-600"
    }`}
  />

  {/* STATUS TOOLTIP */}

  <div
    style={{
      borderRadius: "8px",
      padding: "8px 12px",
    }}
    className={`
      pointer-events-none
      absolute
      left-1/2
      z-50
      hidden
      w-max
      max-w-[260px]
      -translate-x-1/2
      border
      border-white/[0.08]
      bg-[#071427]
      text-[12px]
      font-medium
      text-slate-300
      shadow-[0_0_25px_rgba(0,0,0,0.45)]
      peer-hover:block
      ${
        index === 0
          ? "top-full mt-2"
          : "top-[-12px] -translate-y-full"
      }
    `}
  >
        {connection.last_sync_status === "success" ? (
          <div className="flex flex-col items-center">
            <div className="text-[14px] font-bold text-emerald-400">
              Sync Successful
            </div>
            <div className="mt-1 text-center text-[13px] text-slate-300">
              {connection.last_sync_execution_count ?? 0} Executions Processed
            </div>
          </div>
        ) : connection.last_sync_status === "error" ? (
          <div className="flex flex-col items-center">
            <div className="text-[14px] font-bold text-red-400">
              Sync Failed
            </div>
            <div className="mt-1 max-w-[220px] text-center text-[13px] text-slate-300">
              {connection.last_sync_error || "Unknown error"}
            </div>
          </div>
        ) : (
          <div className="text-center text-[13px] text-slate-400">
            Never Synced
          </div>
        )}
      </div>
    </div>

    {/* EXECUTION COUNT */}

    {connection.last_sync_status === "success" ? (
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: "6px",
          whiteSpace: "nowrap",
        }}
      >
        <span className="text-[13px] font-semibold tabular-nums text-white">
          {connection.last_sync_execution_count ?? 0}
        </span>

        <span className="text-[11px] text-slate-400">
          executions
        </span>
      </div>
    ) : connection.last_sync_status === "error" ? (
      <span className="text-[12px] font-semibold text-red-400">
        Failed
      </span>
    ) : (
      <span className="text-[12px] text-slate-500">
        Never synced
      </span>
    )}
  </div>
</div>

        {/* ACTIONS */}

<div className="relative flex w-full items-center justify-center">

  {/* EDIT BUTTON */}
  <button
    type="button"
onClick={() => {
  setModalMode("edit");
  setSelectedBroker(connection);
  setEditAccountAlias(connection.account_alias || "");
  setEditBrokerAccountId(connection.broker_account_id || "");
  setEditQueryId(connection.flex_query_id || "");
    setEditFlexTokenActivatedAt(
    connection.flex_token_activated_at ?? ""
  );

  setEditFlexTokenExpiresAt(
    connection.flex_token_expires_at ?? ""
  );
  setEditFlexToken("");
  setShowFlexToken(false);
  setIsEditModalOpen(true);
}}
    className="
      group/edit
      inline-flex
      items-center
      gap-1.5
      text-[12px]
      font-medium
      text-zinc-400
      transition-colors
      hover:text-white
    "
  >
    <Pencil
      size={14}
      strokeWidth={1.8}
      className="transition-transform duration-200 group-hover/edit:scale-110"
    />
    Edit
  </button>

{/* ARCHIVE BUTTON */}
<button
  type="button"
  onClick={() => {
    setBrokerToArchive(connection);
    setArchiveError(null);
  }}
  aria-label={`Archive ${connection.account_alias || connection.broker_account_id}`}
  className="
    absolute
    right-10
    inline-flex
    items-center
    justify-center
    text-red-400
    opacity-0
    transition-all
    duration-200
    group-hover:opacity-100
    hover:scale-110
    hover:text-red-300
    focus-visible:opacity-100
    focus-visible:outline-none
  "
>
  <Trash2 size={16} strokeWidth={1.8} />
</button>

</div>

      </div>

      

    );
  }
)}



      </div> {/* TABLE CONTAINER */}
{/* SPACER BETWEEN HEADER AND TABLE */}

<div
  aria-hidden="true"
  style={{
    height: "10px",
    flexShrink: 0,
  }}
/>
          </div>

        </div>

{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[14px]" />        

{/* ===================================== */}
{/* SETUP CARDS */}
{/* ===================================== */}

<div
  className="
    mt-8
    grid
    grid-cols-2
    gap-6
    px-4
  "
>

 {/* FLEX WEB SERVICE CARD */}

<div
  className="
    rounded-[8px]
    border
    border-white/10
    bg-[#0B1220]
    p-8
    h-[360px]
  "
>
{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[12px]" />


  {/* ===================================== */}
  {/* FLEX WEB SERVICE ACTIVATION */}
  {/* ===================================== */}

  <div
    className="
      flex
      flex-col
      h-full
    "
  >

    {/* TITLE */}

    <h2
      className="
        text-center
        text-[20px]
        font-semibold
        text-white
        mb-3
      "
    >
      Flex Web Service Activation
    </h2>

    {/* SUBTITLE */}

    <p
      className="
        text-center
        text-[13px]
        text-zinc-400
        leading-relaxed
        px-8
        mb-10
      "
    >
      Activate the Interactive Brokers Flex Web Service
      and generate a token for automatic synchronization.
    </p>

    {/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[12px]" />

    {/* STEPS */}

    <div
  className="
    relative
    left-[20px]
    text-[14px]
    flex
    flex-col
    gap-5
  "
>

      <div>
        <span className="font-semibold text-blue-400">
          Step 1:
        </span>{" "}
        Log in to your IBKR Client Portal.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 2:
        </span>{" "}
        Navigate to Performance & Reports →
        Flex Queries.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 3:
        </span>{" "}
        Open Flex Web Service Configuration.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 4:
        </span>{" "}
        Enable Flex Web Service.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 5:
        </span>{" "}
        Generate a New Token.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 6:
        </span>{" "}
        Select your preferred expiration period.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 7:
        </span>{" "}
        Copy the generated token and paste it into
        Elite X.
      </div>

    </div>

  </div>

</div>

  {/* TRADE QUERY CARD */}

<div
  className="
    rounded-[8px]
    border
    border-white/10
    bg-[#0B1220]
    p-8
    h-[360px]
  "
>

  {/* ===================================== */}
  {/* INVISIBLE SPACER */}
  {/* ===================================== */}

  <div className="h-[12px]" />

  {/* ===================================== */}
  {/* TRADE CONFIRMATION QUERY */}
  {/* ===================================== */}

  <div
    className="
      flex
      flex-col
      h-full
    "
  >

    {/* TITLE */}

    <h2
      className="
        text-center
        text-[20px]
        font-semibold
        text-white
        mb-3
      "
    >
      Trade Confirmation Query Setup
    </h2>

    {/* SUBTITLE */}

    <p
      className="
        text-center
        text-[13px]
        text-zinc-400
        leading-relaxed
        px-8
        mb-10
      "
    >
      Create a Trade Confirmation Flex Query and
      generate a Query ID for Elite X synchronization.
    </p>

    {/* ===================================== */}
    {/* INVISIBLE SPACER */}
    {/* ===================================== */}

    <div className="h-[12px]" />

    {/* STEPS */}

    <div
      className="
        relative
        left-[20px]
        text-[14px]
        flex
        flex-col
        gap-5
      "
    >

      <div>
        <span className="font-semibold text-blue-400">
          Step 1:
        </span>{" "}
        Log in to your IBKR Client Portal.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 2:
        </span>{" "}
        Navigate to Performance & Reports →
        Flex Queries.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 3:
        </span>{" "}
        Create a new Trade Confirmation Query.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 4:
        </span>{" "}
        Name the query:
        <span className="text-blue-400">
          {" "}Elite X Trade Log
        </span>
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 5:
        </span>{" "}
        Select format:
        <span className="text-blue-400">
          {" "}CSV
        </span>
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 6:
        </span>{" "}
        Enable Trade Confirmation →
        Executions → Select All.
      </div>

      <div>
        <span className="font-semibold text-blue-400">
          Step 7:
        </span>{" "}
        Create the query and copy the Query ID
        into Elite X.
      </div>

    </div>

  </div>

</div>

</div>

    </div>

{/* LIVE SCREEN SIZE */}

<div
  className="flex justify-center"
  style={{ paddingTop: "6px" }}
>
  <div
    style={{
      borderRadius: "8px",
      padding: "6px 10px",
    }}
    className="
      inline-flex
      items-center
      gap-3
      border
      border-white/[0.08]
      bg-[#081321]
    "
  >
    <span className="text-[10px] font-medium text-slate-400">
      SCREEN SIZE
    </span>

    <span className="text-[13px] font-semibold tabular-nums text-white">
      {viewportSize
        ? `${viewportSize.width} × ${viewportSize.height}`
        : "—"}
    </span>
  </div>
</div>

<EditBrokerModal
  isOpen={isEditModalOpen}
  modalMode={modalMode}
  brokerName={selectedBroker?.broker ?? null}
  isBrokerActive={selectedBroker?.is_active === true}
  lastSyncAt={selectedBroker?.last_sync_at ?? null}

  accountAlias={editAccountAlias}
  onAccountAliasChange={setEditAccountAlias}

  brokerAccountId={editBrokerAccountId}
  onBrokerAccountIdChange={setEditBrokerAccountId}

  queryId={editQueryId}
  onQueryIdChange={setEditQueryId}

  flexToken={editFlexToken}
  onFlexTokenChange={setEditFlexToken}

  flexTokenActivatedAt={editFlexTokenActivatedAt}
  onFlexTokenActivatedAtChange={setEditFlexTokenActivatedAt}

  flexTokenExpiresAt={editFlexTokenExpiresAt}
  onFlexTokenExpiresAtChange={setEditFlexTokenExpiresAt}

flexTokenVerifiedAt={
  selectedBroker?.flex_query_id === editQueryId.trim()
    ? selectedBroker?.flex_token_verified_at ?? null
    : null
}

  showFlexToken={showFlexToken}
  onToggleFlexToken={handleToggleFlexToken}

  onTestConnection={handleTestConnection}

  onClose={() => {
    setShowFlexToken(false);
    setEditFlexToken("");
    setIsEditModalOpen(false);
  }}

  onSave={handleSaveBroker}
/>

{/* DUPLICATE BROKER ACCOUNT ERROR MODAL */}
{duplicateBrokerError &&
  createPortal(
    <div
      className="
        fixed
        inset-0
        z-[10000]
        flex
        items-center
        justify-center
        bg-black/75
        p-4
        backdrop-blur-[5px]
      "
      onClick={() => setDuplicateBrokerError(null)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="duplicate-broker-modal-title"
        aria-describedby="duplicate-broker-modal-description"
        className="
          w-full
          max-w-[320px]
          min-h-[200px]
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
        {/* CENTERED ERROR ICON */}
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
            <AlertCircle size={24} strokeWidth={1.8} />
          </div>
        </div>

        {/* CENTERED TITLE */}
        <h3
          id="duplicate-broker-modal-title"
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
          Account already connected
        </h3>

        {/* ERROR MESSAGE */}
        <p
          id="duplicate-broker-modal-description"
          className="
            relative
            left-[20px]
            top-[36px]
            mx-auto
            mt-4
            max-w-[280px]
            text-center
            text-[13px]
            leading-[22px]
            text-slate-400
          "
        >
          {duplicateBrokerError}
        </p>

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

        {/* DISMISS BUTTON */}
        <div className="relative top-[56px] mt-6 flex justify-center">
          <button
            type="button"
            autoFocus
            onClick={() => setDuplicateBrokerError(null)}
            className="
              flex
              h-[36px]
              w-[140px]
              shrink-0
              items-center
              justify-center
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
            "
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  )}



{/* ===================================== */}
{/* ARCHIVE BROKER CONFIRMATION MODAL */}
{/* ===================================== */}

{brokerToArchive !== null &&
  createPortal(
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
        if (!isArchiving) {
          setBrokerToArchive(null);
          setArchiveError(null);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-broker-modal-title"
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
        {/* CENTERED ARCHIVE ICON */}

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
          id="archive-broker-modal-title"
          className="
            relative
            left-[0px]
            top-[24px]
            mt-6
            text-center
            text-[20px]
            font-semibold
            tracking-tight
            text-white
          "
        >
          Archive this connection?
        </h3>

        {/* WARNING MESSAGE */}

        <p
          className="
            relative
            left-[0px]
            top-[28px]
            mx-auto
            mt-4
            max-w-[320px]
            text-center
            text-[13px]
            leading-[22px]
            text-slate-400
          "
        >
          <span className="block font-medium text-slate-300">
            {brokerToArchive.account_alias ||
              brokerToArchive.broker_account_id ||
              "Broker connection"}
          </span>

          Your saved Flex Token and Query ID will be cleared.
          <span className="block">
            Historical executions, trades, commissions and P&L
            will remain unchanged.
          </span>

          <span className="block text-amber-400/90">
            This does not revoke your IBKR token.
          </span>
        </p>

        {/* ERROR MESSAGE */}

        {archiveError && (
          <div
            role="alert"
            className="
              relative
              top-[40px]
              mt-4
              text-center
              text-[12px]
              leading-relaxed
              text-red-400
            "
          >
            {archiveError}
          </div>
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
            onClick={() => {
              setBrokerToArchive(null);
              setArchiveError(null);
            }}
            disabled={isArchiving}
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

          {/* ARCHIVE BUTTON */}

          <button
            type="button"
            onClick={() => void handleArchiveBroker()}
            disabled={isArchiving}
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

            {isArchiving
              ? "Archiving..."
              : "Archive account"}
          </button>

        </div>
      </div>
    </div>,
    document.body
  )}
</>



);

}
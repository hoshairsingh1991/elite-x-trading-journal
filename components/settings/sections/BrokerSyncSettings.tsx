"use client";

import {
  useEffect,
  useState,
} from "react";

import { supabase } from "@/lib/supabase";

import BrokerSyncOverview from "@/components/settings/broker-sync/BrokerSyncOverview";

import {
  RefreshCw,
  Eye,
  EyeOff,
  Search,
  Pencil,
  Trash2,
} from "lucide-react";

import VendorIcon from "@/components/common/VendorIcon";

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
// SAVE BROKER
// =====================================

const handleSaveBroker = async () => {

  // =====================================
  // ADD NEW BROKER
  // =====================================

  if (modalMode === "add") {

    const {
      data: authData,
    } = await supabase.auth.getUser();

    const user =
      authData.user;

    if (!user) {

      console.error(
        "NO AUTHENTICATED USER"
      );

      return;
    }

    const {
      data: newBroker,
      error,
    } = await supabase
      .from("broker_connections")


.insert({
  user_id: user.id,

  broker: "IBKR",

  account_alias:
    editAccountAlias.trim(),

  broker_account_id:
    editBrokerAccountId.trim(),

  flex_query_id:
    editQueryId.trim(),

  flex_token:
    editFlexToken.trim(),

  is_active: true,
})

.select(`
  id,
  user_id,
  broker,
  account_alias,
  broker_account_id,
  flex_query_id,
  is_active,
  created_at,
  updated_at,
  last_sync_at,
  last_sync_status,
  last_sync_error,
  last_sync_execution_count
`)
.single();

   if (error) {

  console.error(
    "BROKER INSERT ERROR:",
    error
  );

  return;
}

    setBrokerConnections([
      ...brokerConnections,
      newBroker,
    ]);

    setIsEditModalOpen(false);

    return;
  }

// =====================================
// EDIT EXISTING BROKER
// =====================================

if (!selectedBroker) {
  return;
}

const updatePayload: {
  account_alias: string;
  broker_account_id: string;
  flex_query_id: string;
  flex_token?: string;
} = {
  account_alias:
    editAccountAlias.trim(),

  broker_account_id:
    editBrokerAccountId.trim(),

  flex_query_id:
    editQueryId.trim(),
};

const newFlexToken =
  editFlexToken.trim();

if (newFlexToken) {
  updatePayload.flex_token =
    newFlexToken;
}

const { error } =
  await supabase
    .from("broker_connections")
    .update(updatePayload)
    .eq(
      "id",
      selectedBroker.id
    );

if (error) {

  console.error(
    "BROKER UPDATE ERROR:",
    error
  );

  return;
}

setBrokerConnections(

  brokerConnections.map(
    (broker) =>

      broker.id ===
      selectedBroker.id

        ? {
            ...broker,

            account_alias:
              editAccountAlias,

            broker_account_id:
              editBrokerAccountId,

            flex_query_id:
              editQueryId,
          }

        : broker
  )

);

setIsEditModalOpen(
  false
);

};

  // =====================================
  // LOAD BROKER CONNECTIONS
  // =====================================

  useEffect(() => {

    const loadBrokerConnections =
      async () => {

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
            is_active,
            created_at,
            updated_at,
            last_sync_at,
            last_sync_status,
            last_sync_error,
            last_sync_execution_count
          `);

        if (error) {
          console.log("UPDATE ERROR");
          console.log(error);
          console.log(JSON.stringify(error, null, 2));
          return;
        }

        setBrokerConnections(data || []);
      };

    loadBrokerConnections();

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
    setEditBrokerAccountId("");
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
    className="
      inline-flex
      items-center
      gap-2
      text-emerald-400
      text-[12px]
      font-medium
    "
  >
    <div
      className="
        w-3
        h-3
        rounded-full
        bg-green-700
      "
    />

    CONNECTED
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
      setEditFlexToken("");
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

  {/* DELETE ICON */}
  <span
    aria-hidden="true"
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
"
  >
    <Trash2 size={16} strokeWidth={1.8} />
  </span>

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
    rounded-3xl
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
    rounded-3xl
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

{isEditModalOpen && (

  <div
    className="
      fixed
      inset-0
      z-50
      flex
      items-center
      justify-center
      bg-black/70
      backdrop-blur-sm
    "
  >

    <div
      className="
        w-[600px]
        rounded-3xl
        border
        border-white/10
        bg-[#0B1220]
        shadow-2xl
        p-10
      "
    >

      {/* HEADER */}

      <h2
  className="
    text-center
    text-[28px]
    font-semibold
    text-white
    mb-12
  "
>
        Edit Broker
      </h2>

      {/* FORM */}

      <div
  className="
    relative
    space-y-10
  "
>


        {/* BROKER */}

        <div>

         <label
  className="
    relative
    left-[10px]
    block
    text-[20px]
    font-medium
    text-white
    mb-3
  "
>
  Broker
</label>

          <div
  className="
    relative
    left-[10px]
    w-[95%]
    rounded-xl
    bg-[#050816]
    border
    border-white/10
    py-4
  "
>
  <span
    className="
      relative
      left-[10px]
      text-white
    "
  >
    {selectedBroker?.broker}
  </span>
</div>

        </div>

        {/* ===================================== */}
    {/* INVISIBLE SPACER */}
    {/* ===================================== */}

    <div className="h-[12px]" />

        {/* ACCOUNT ALIAS */}

        <div>

          <label
            className="
    relative
    left-[10px]
    block
    text-[20px]
    font-medium
    text-white
    mb-3
            "
          >
            Account Alias
          </label>

          <input
  value={editAccountAlias}
  onChange={(e) =>
    setEditAccountAlias(
      e.target.value
    )
  }
  className="
    relative
    left-[10px]
    w-[95%]
    rounded-xl
    bg-[#050816]
    border
    border-white/10
    px-4
    py-4
    text-white
  "
/>


      </div>

{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[12px]" />

{/* BROKER ACCOUNT ID */}

<div>

  <label
    className="
      relative
      left-[10px]
      block
      text-[20px]
      font-medium
      text-white
      mb-3
    "
  >
    Broker Account ID
  </label>

  <input
    value={editBrokerAccountId}
    onChange={(e) =>
      setEditBrokerAccountId(
        e.target.value
      )
    }
    placeholder="e.g. U18458305"
    className="
      relative
      left-[10px]
      w-[95%]
      rounded-xl
      bg-[#050816]
      border
      border-white/10
      px-4
      py-4
      text-white
    "
  />

</div>

{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[12px]" />

{/* QUERY ID */}

<div>

  <label
    className="
      relative
      left-[10px]
      block
      text-[20px]
      font-medium
      text-white
      mb-3
    "
  >
    Query ID
  </label>

<input
  value={editQueryId}
  onChange={(e) =>
    setEditQueryId(
      e.target.value
    )
  }
  className="
    relative
    left-[10px]
    w-[95%]
    rounded-xl
    bg-[#050816]
    border
    border-white/10
    pl-[30px]
    py-4
    text-white
  "
/>
  

</div>

{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[12px]" />

{/* FLEX TOKEN */}

<label
  className="
    relative
    left-[10px]
    block
    text-[20px]
    font-medium
    text-white
    mb-3
  "
>
  Flex Token
</label>

<div
  className="
    relative
    left-[10px]
    w-[95%]
  "
>

  <input
    type={
      showFlexToken
        ? "text"
        : "password"
    }
    value={editFlexToken}
    placeholder={
      modalMode === "edit"
        ? "••••••••••••••••"
        : ""
    }
    onChange={(e) =>
      setEditFlexToken(
        e.target.value
      )
    }
    className="
      w-full
      rounded-xl
      bg-[#050816]
      border
      border-white/10
      px-4
      py-4
      pr-14
      text-white
      placeholder:text-slate-500
    "
  />

  <button
    type="button"
    onClick={async () => {

      // =====================================
      // HIDE TOKEN
      // =====================================

      if (showFlexToken) {

        setShowFlexToken(false);

        return;
      }

      // =====================================
      // ADD MODE
      // =====================================

      if (!selectedBroker) {

        setShowFlexToken(true);

        return;
      }

      // =====================================
      // TOKEN ALREADY LOADED
      // =====================================

      if (editFlexToken) {

        setShowFlexToken(true);

        return;
      }

      // =====================================
      // LOAD TOKEN SECURELY
      // =====================================

      try {

        const {
          data: {
            session,
          },
        } =
          await supabase.auth.getSession();

        if (
          !session?.access_token
        ) {

          console.error(
            "NO AUTHENTICATED SESSION"
          );

          return;
        }

        const response =
          await fetch(
            `/api/broker-connections/${selectedBroker.id}/token`,
            {
              method: "GET",
              headers: {
                Authorization:
                  `Bearer ${session.access_token}`,
              },
            }
          );

        const data =
          await response.json();

        if (
          !response.ok ||
          !data.success
        ) {

          console.error(
            "FAILED TO LOAD FLEX TOKEN:",
            data
          );

          return;
        }

        setEditFlexToken(
          data.flexToken || ""
        );

        setShowFlexToken(true);

      } catch (error) {

        console.error(
          "FAILED TO LOAD FLEX TOKEN:",
          error
        );

      }

    }}
    className="
      absolute
      right-4
      top-1/2
      -translate-y-1/2
      text-slate-400
      hover:text-white
      transition-colors
    "
    aria-label={
      showFlexToken
        ? "Hide Flex Token"
        : "Show Flex Token"
    }
  >

    {showFlexToken ? (
      <EyeOff size={20} />
    ) : (
      <Eye size={20} />
    )}

  </button>

</div>

{/* ===================================== */}
    {/* INVISIBLE SPACER */}
    {/* ===================================== */}

    <div className="h-[15px]" />

      {/* BUTTONS */}

     <div
  className="
    relative
    right-[20px]
    flex
    justify-end
    gap-4
    mt-10
  "
>

        <button
          onClick={() =>
            setIsEditModalOpen(false)
          }
          className="
          w-[80px]
            px-5
            py-3
            rounded-xl
            border
            border-white/10
            text-zinc-300
            hover:text-white
          "
        >
          Cancel
        </button>

        <button
  onClick={handleSaveBroker}
  className="
    w-[120px]
    px-5
    py-3
    rounded-xl
    bg-blue-500
    hover:bg-blue-400
    text-white
    font-semibold
    transition-all
  "
>
  {modalMode === "add"
  ? "Add Broker"
  : "Save Changes"}
</button>

      </div>

{/* ===================================== */}
{/* INVISIBLE SPACER */}
{/* ===================================== */}

<div className="h-[10px]" />

      </div>

    </div>

  </div>


)}


</>

);

}
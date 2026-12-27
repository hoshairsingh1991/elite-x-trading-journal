"use client";

import Sidebar from "@/components/layout/Sidebar";

import SettingsHeader
  from "@/components/settings/SettingsHeader";

import SettingsNavigation
  from "@/components/settings/SettingsNavigation";

import BrokerSyncSettings
  from "@/components/settings/sections/BrokerSyncSettings";

export default function SettingsPage() {
  return (
    <div
      className="
        flex
        min-h-screen
        gap-5
        bg-[#050816]
        px-5
        py-5
        text-white
      "
    >
      {/* MAIN APPLICATION SIDEBAR */}

      <Sidebar />

      {/* SETTINGS WORKSPACE */}

      <main
className="
  flex
  min-w-0
  flex-1
  flex-col
"
      >
        {/* SETTINGS HEADER */}

        <SettingsHeader />

        {/* SETTINGS NAVIGATION */}

        <div className="mb-5 mt-2">
          <SettingsNavigation activeSection="broker-sync" />
        </div>

{/* SPACER */}

<div
  aria-hidden="true"
  style={{
    height: "6px",
    flexShrink: 0,
  }}
/>


        {/* SETTINGS CONTENT */}

        <section
className="
  min-w-0
  overflow-x-hidden
  px-8
  pb-3
  pt-6
"
        >
          <BrokerSyncSettings />
        </section>

      </main>

      {/* RIGHT SPACER */}

      <div
        aria-hidden="true"
        className="w-[0px] shrink-0"
      />

    </div>
  );
}
"use client";

import { Settings, Bell } from "lucide-react";

import UserMenuV2
  from "@/components/layout/UserMenuV2";

export default function SettingsHeader() {
  return (
    <header
      className="
        relative
        z-[100]
        flex
        min-h-[72px]
        w-full
        items-center
        justify-between
        px-2
        py-3
      "
    >

      {/* MINIMAL MARKET CANDLESTICKS */}

      <svg
        aria-hidden="true"
        viewBox="0 0 300 60"
        className="
          pointer-events-none
          absolute
          right-[205px]
          top-3
          hidden
          h-[60px]
          w-[300px]
          opacity-[0.18]
          lg:block
        "
      >
        <g
          stroke="#3B82F6"
          strokeWidth="1"
          strokeLinecap="round"
          fill="#3B82F6"
        >
          <path d="M20 35 V53 M48 25 V48 M76 17 V44 M104 29 V52 M132 12 V40 M160 19 V46 M188 7 V37 M216 15 V42 M244 3 V31 M272 8 V34" />

          <rect x="17" y="40" width="6" height="9" rx="1" />
          <rect x="45" y="31" width="6" height="10" rx="1" />
          <rect x="73" y="23" width="6" height="13" rx="1" />
          <rect x="101" y="35" width="6" height="10" rx="1" />
          <rect x="129" y="18" width="6" height="13" rx="1" />
          <rect x="157" y="25" width="6" height="12" rx="1" />
          <rect x="185" y="13" width="6" height="15" rx="1" />
          <rect x="213" y="21" width="6" height="12" rx="1" />
          <rect x="241" y="9" width="6" height="14" rx="1" />
          <rect x="269" y="14" width="6" height="12" rx="1" />
        </g>
      </svg>
        
      {/* SETTINGS TITLE */}

      <div className="flex items-center gap-4">

        <div
          className="
            flex
            h-10
            w-10
            items-center
            justify-center
            rounded-full
            border
            border-blue-400/20
            bg-blue-500/10
            text-blue-400
          "
        >
          <Settings size={20} />
        </div>

        <div className="flex flex-col gap-1">

          <h1 className="text-[22px] font-semibold tracking-tight text-white">
            Settings
          </h1>

          <p className="text-[12px] text-zinc-400">
            Manage your account, integrations, and Elite X preferences.
          </p>

        </div>

      </div>

      {/* RIGHT ACTIONS */}

      <div className="flex items-center gap-5">

        {/* NOTIFICATIONS */}

        <div
          role="img"
          aria-label="Notifications"
          className="
            relative
            flex
            h-9
            w-9
            items-center
            justify-center
            text-zinc-300
          "
        >
          <Bell size={19} />

          <span
            className="
              absolute
              right-[7px]
              top-[6px]
              h-[7px]
              w-[7px]
              rounded-full
              border
              border-[#050816]
              bg-sky-400
            "
          />
        </div>

        <div className="h-7 w-px bg-white/10" />

        {/* USER MENU */}

        <UserMenuV2 />

      </div>

    </header>
  );
}
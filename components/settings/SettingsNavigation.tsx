"use client";

import {
  UserRound,
  ShieldCheck,
  Link2,
  Layers,
  Upload,
  Crown,
  CreditCard,
  Headset,
  type LucideIcon,
} from "lucide-react";

export type SettingsSection =
  | "profile"
  | "security"
  | "broker-sync"
  | "accounts"
  | "import"
  | "subscription"
  | "billing"
  | "support";

const navigationItems: {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
  available: boolean;
}[] = [
  {
    id: "profile",
    label: "Profile",
    icon: UserRound,
    available: true,
  },
{
  id: "security",
  label: "Security",
  icon: ShieldCheck,
  available: false,
},
  {
    id: "broker-sync",
    label: "Broker Sync",
    icon: Link2,
    available: true,
  },
  {
    id: "accounts",
    label: "Accounts",
    icon: Layers,
    available: false,
  },
  {
    id: "import",
    label: "Import",
    icon: Upload,
    available: false,
  },
  {
    id: "subscription",
    label: "Subscription",
    icon: Crown,
    available: false,
  },
  {
    id: "billing",
    label: "Billing",
    icon: CreditCard,
    available: false,
  },
  {
    id: "support",
    label: "Support",
    icon: Headset,
    available: false,
  },
];

interface SettingsNavigationProps {
  activeSection: SettingsSection;
}

export default function SettingsNavigation({
  activeSection,
}: SettingsNavigationProps) {
  return (
    <nav
      aria-label="Settings navigation"
      className="
        w-full
        overflow-x-auto
        rounded-[8px]
        border
        border-white/[0.10]
        bg-[#07101a]
        p-1
      "
    >
      <div className="flex min-w-[850px] items-center justify-between gap-1">

        {navigationItems.map((item) => {
          const isActive = activeSection === item.id;
          const Icon = item.icon;

          return (
            <div
              key={item.id}
              aria-current={isActive ? "page" : undefined}
              className={`
                flex
                h-[38px]
                flex-1
                items-center
                justify-center
                gap-2
                whitespace-nowrap
                rounded-[8px]
                border
                px-3
                text-[13px]
                font-medium
                transition-all
duration-200
ease-out

${
  isActive
    ? `
      border-blue-400/40
      bg-blue-500/10
      text-blue-400
      shadow-[inset_0_0_12px_rgba(59,130,246,0.08)]
      hover:bg-blue-500/[0.15]
    `
    : item.available
      ? `
        border-transparent
        text-zinc-300
        hover:border-white/[0.08]
        hover:bg-white/[0.04]
        hover:text-white
        hover:-translate-y-[1px]
      `
      : `
        border-transparent
        text-zinc-500
        opacity-75
      `
}

                ${
  item.available
    ? "cursor-pointer"
    : "cursor-not-allowed opacity-75"
}
              `}
            >
              <Icon
                size={17}
                strokeWidth={1.9}
                className="shrink-0"
              />

              <span>{item.label}</span>

              {!item.available && (
                <span
                  className="
                    rounded-[6px]
                    border
                    border-white/[0.08]
                    bg-white/[0.05]
                    px-1.5
                    py-0.5
                    text-[9px]
                    font-semibold
                    text-zinc-400
                  "
                >
                  Soon
                </span>
              )}
            </div>
          );
        })}

      </div>
    </nav>
  );
}
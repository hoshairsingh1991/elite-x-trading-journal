"use client";

import UserMenuV2
from "@/components/layout/UserMenuV2";

export default function Topbar() {

  return (

<header
  className="
    relative
    z-[100]
    flex
    h-[50px]
        items-center
        translate-y-2
        justify-end
        rounded-[28px]
        border
        border-white/[0.04]
        bg-[#07101a]
        px-7
        shadow-[0_0_30px_rgba(0,0,0,0.22)]
      "
    >

<UserMenuV2 />

    </header>
  );
}
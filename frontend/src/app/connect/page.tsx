"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectWhatsAppPage } from "@/components/ConnectWhatsAppPage";

function ConnectContent() {
  const params = useSearchParams();
  const mode = params.get("mode") === "register" ? "register" : "login";
  return <ConnectWhatsAppPage initialMode={mode} />;
}

export default function ConnectRoutePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center text-sm text-[#667781]">
          Loading connection portal...
        </div>
      }
    >
      <ConnectContent />
    </Suspense>
  );
}

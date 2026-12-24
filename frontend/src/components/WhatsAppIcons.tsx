"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, Users } from "lucide-react";
import { getInitials } from "@/lib/api";

export function WhatsAppBrandLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="WhatsApp Business Automation"
    >
      <path
        d="M18 3C9.716 3 3 9.716 3 18c0 2.65.69 5.14 1.9 7.3L3.2 32.8l7.7-1.66A14.92 14.92 0 0 0 18 33c8.284 0 15-6.716 15-15S26.284 3 18 3Z"
        fill="#25D366"
      />
      <path
        d="M24.6 21.3c-.36-.18-2.12-1.05-2.45-1.17-.33-.12-.57-.18-.81.18-.24.36-.93 1.17-1.14 1.41-.21.24-.42.27-.78.09-.36-.18-1.52-.56-2.9-1.79-1.07-.96-1.8-2.14-2.01-2.5-.21-.36-.02-.55.16-.73.16-.16.36-.42.54-.63.18-.21.24-.36.36-.6.12-.24.06-.45-.03-.63-.09-.18-.81-1.95-1.11-2.67-.29-.7-.59-.61-.81-.62h-.69c-.24 0-.63.09-.96.45-.33.36-1.26 1.23-1.26 3s1.29 3.48 1.47 3.72c.18.24 2.54 3.88 6.16 5.44.86.37 1.53.59 2.05.76.86.27 1.65.23 2.27.14.69-.1 2.12-.87 2.42-1.71.3-.84.3-1.56.21-1.71-.09-.15-.33-.24-.69-.42Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function MessageStatusTick({
  status,
  className = "",
}: {
  status: "sent" | "delivered" | "read" | "failed" | string;
  className?: string;
}) {
  if (status === "failed") {
    return (
      <span title="Delivery failed" className={`inline-flex items-center text-red-500 ${className}`}>
        <AlertCircle className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (status === "sent") {
    return (
      <svg
        width="16"
        height="11"
        viewBox="0 0 16 11"
        fill="none"
        className={`inline-block shrink-0 ${className}`}
        aria-label="Sent"
      >
        <path
          d="M11.15 1.35L5.2 7.3L2.85 4.95L1.8 6L5.2 9.4L12.2 2.4L11.15 1.35Z"
          fill="#667781"
        />
      </svg>
    );
  }
  const color = status === "read" ? "#53BDEB" : "#667781";
  return (
    <svg
      width="16"
      height="11"
      viewBox="0 0 16 11"
      fill="none"
      className={`inline-block shrink-0 ${className}`}
      aria-label={status === "read" ? "Read" : "Delivered"}
    >
      <path
        d="M11.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178l-6.19 7.636-2.405-2.272a.463.463 0 0 0-.336-.146.47.47 0 0 0-.343.146l-.311.31a.445.445 0 0 0-.14.337c0 .136.047.25.14.343l2.996 2.996a.724.724 0 0 0 .501.203.697.697 0 0 0 .546-.266l6.642-8.417a.497.497 0 0 0 .108-.299.441.441 0 0 0-.19-.374l-.333-.273Zm3.55 0a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178l-6.19 7.636-1.2-1.134-.65.814 1.662 1.662a.724.724 0 0 0 .501.203.697.697 0 0 0 .546-.266l6.642-8.417a.497.497 0 0 0 .108-.299.441.441 0 0 0-.19-.374l-.544-.273Z"
        fill={color}
      />
    </svg>
  );
}

export function Avatar({
  name,
  color = "#075E54",
  size = "md",
  isOnline = false,
  isGroup = false,
}: {
  name: string;
  color?: string;
  size?: "sm" | "md" | "lg";
  isOnline?: boolean;
  isGroup?: boolean;
}) {
  const dims =
    size === "sm"
      ? "w-8 h-8 text-xs"
      : size === "lg"
      ? "w-12 h-12 text-base"
      : "w-10 h-10 text-sm";

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dims} rounded-full flex items-center justify-center font-semibold text-white select-none shadow-sm`}
        style={{ backgroundColor: color || "#075E54" }}
      >
        {isGroup ? <Users className="w-4 h-4 text-white" /> : getInitials(name)}
      </div>
      {isOnline && !isGroup && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 block w-2.5 h-2.5 rounded-full bg-[#25D366] ring-2 ring-white"
        />
      )}
    </div>
  );
}

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => onDismiss(t.id)}
          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg border text-sm font-medium cursor-pointer transition-all ${
            t.type === "success"
              ? "bg-white border-[#25D366]/40 text-[#111B21]"
              : t.type === "error"
              ? "bg-white border-red-300 text-red-700"
              : "bg-white border-[#E9EDEF] text-[#111B21]"
          }`}
        >
          {t.type === "success" && <CheckCircle2 className="w-4 h-4 text-[#25D366] shrink-0" />}
          {t.type === "error" && <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />}
          {t.type === "info" && <Info className="w-4 h-4 text-[#075E54] shrink-0" />}
          <span className="leading-snug">{t.message}</span>
        </div>
      ))}
    </div>
  );
}

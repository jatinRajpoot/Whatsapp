"use client";

import React, { useState } from "react";
import {
  Archive,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  FileText,
  LogOut,
  Megaphone,
  MessageSquare,
  Radio,
  Settings,
  Users,
  UsersRound,
  Workflow,
} from "lucide-react";
import { NavSection } from "@/types";
import { Avatar, WhatsAppBrandLogo } from "./WhatsAppIcons";

interface SidebarNavProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  unreadTotal: number;
  businessName: string;
  connectionStatus: string;
  whatsappMode?: "none" | "demo" | "live";
  onLogout?: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "chats", label: "Chats", icon: MessageSquare },
  { id: "status", label: "Status", icon: CircleDot },
  { id: "channels", label: "Channels", icon: Radio },
  { id: "communities", label: "Communities", icon: UsersRound },
  { id: "archived", label: "Archived", icon: Archive },
  { id: "contacts", label: "Contacts", icon: Users },
  { id: "broadcasts", label: "Broadcast Lists", icon: Megaphone },
  { id: "automation", label: "Automation", icon: Workflow },
  { id: "scheduled", label: "Scheduled", icon: Calendar },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "templates", label: "Templates", icon: FileText },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

export function SidebarNav({
  activeSection,
  onSelect,
  unreadTotal,
  businessName,
  connectionStatus,
  whatsappMode = "demo",
  onLogout,
}: SidebarNavProps) {
  const [expanded, setExpanded] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  return (
    <>
      {/* Desktop / Tablet Left Navigation Rail */}
      <aside
        className={`hidden md:flex flex-col justify-between bg-[#F0F2F5] border-r border-[#E9EDEF] shrink-0 transition-all duration-200 select-none ${
          expanded ? "w-56" : "w-[68px]"
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Identity Header */}
          <div className="h-[60px] px-3.5 flex items-center justify-between border-b border-[#E9EDEF] bg-[#F0F2F5]">
            <button
              type="button"
              onClick={() => onSelect("chats")}
              className="flex items-center gap-2.5 min-w-0 text-left"
              title="WhatsApp Business Automation Platform"
            >
              <WhatsAppBrandLogo size={30} />
              {expanded && (
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#111B21] truncate leading-tight">
                    WA Automation
                  </div>
                  <div className="text-[11px] text-[#667781] truncate">
                    Business Suite
                  </div>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="p-1 rounded-md text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors"
              aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
              aria-expanded={expanded}
              title={expanded ? "Collapse navigation" : "Expand navigation"}
            >
              {expanded ? (
                <ChevronLeft className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Primary Navigation Items */}
          <nav className="py-2 px-2 flex flex-col gap-0.5 overflow-y-auto max-h-[calc(100vh-140px)]">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  title={!expanded ? item.label : undefined}
                  className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#075E54] text-white shadow-sm"
                      : "text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21]"
                  } ${!expanded ? "justify-center" : ""}`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {expanded && <span className="truncate">{item.label}</span>}
                  {item.id === "chats" && unreadTotal > 0 && (
                    <span
                      className={`${
                        expanded
                          ? "ml-auto px-1.5 py-0.5 text-[11px]"
                          : "absolute top-1.5 right-1.5 px-1 min-w-[17px] h-[17px] text-[10px] flex items-center justify-center"
                      } rounded-full bg-[#075E54] text-white font-semibold leading-none`}
                    >
                      {unreadTotal}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Profile, Mode & Logout */}
        <div className="p-2 border-t border-[#E9EDEF] bg-[#F0F2F5] space-y-1">
          <button
            type="button"
            onClick={() => onSelect("settings")}
            title={`${businessName} (${whatsappMode === "live" ? "Live Meta API" : "Demo Sandbox"})`}
            className={`w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-[#E9EDEF] transition-colors ${
              !expanded ? "justify-center" : ""
            }`}
          >
            <Avatar
              name={businessName || "Apex Commerce"}
              color="#075E54"
              size="sm"
              isOnline={whatsappMode === "live" && connectionStatus === "Connected"}
            />
            {expanded && (
              <div className="min-w-0 text-left">
                <div className="text-xs font-semibold text-[#111B21] truncate">
                  {businessName || "Apex Commerce"}
                </div>
                <div className="text-[11px] text-[#667781] flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      whatsappMode === "live" ? "bg-[#25D366]" : "bg-amber-500"
                    }`}
                  />
                  <span className="truncate">
                    {whatsappMode === "live" ? "Live Connected" : "Demo Sandbox"}
                  </span>
                </div>
              </div>
            )}
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Logout"
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#54656F] hover:bg-red-50 hover:text-red-600 transition-colors ${
                !expanded ? "justify-center" : ""
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {expanded && <span>Logout</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/30"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-[60px] right-2 w-52 bg-white rounded-xl shadow-xl border border-[#E9EDEF] py-1.5"
          >
            {NAV_ITEMS.slice(3).map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`w-full px-4 py-2.5 text-left text-sm flex items-center gap-3 ${
                    isActive
                      ? "bg-[#E7FCE3] text-[#075E54] font-semibold"
                      : "text-[#111B21] hover:bg-[#F0F2F5]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[56px] bg-white border-t border-[#E9EDEF] flex items-center justify-around px-1">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                setMobileMoreOpen(false);
              }}
              className={`relative flex flex-col items-center gap-0.5 px-2 py-1 rounded-md text-[10px] font-medium ${
                isActive ? "text-[#075E54]" : "text-[#667781]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label.split(" ")[0]}</span>
              {item.id === "chats" && unreadTotal > 0 && (
                <span className="absolute top-0.5 right-1 px-1 min-w-[15px] h-[15px] rounded-full bg-[#075E54] text-white text-[9px] flex items-center justify-center font-semibold">
                  {unreadTotal}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((p) => !p)}
          aria-label="More navigation sections"
          aria-expanded={mobileMoreOpen}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-md text-[10px] font-medium ${
            !["chats", "status", "channels", "communities"].includes(activeSection)
              ? "text-[#075E54]"
              : "text-[#54656F]"
          }`}
        >
          <Settings className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}

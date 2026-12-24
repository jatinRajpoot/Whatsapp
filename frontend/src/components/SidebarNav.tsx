"use client";

import React, { useState } from "react";
import {
  Archive,
  BarChart3,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  MessageSquareHeart,
  Radio,
  Send,
  Settings,
  Stethoscope,
  Users,
  UsersRound,
  Workflow,
  X,
} from "lucide-react";
import { NavSection } from "@/types";
import { Avatar } from "./WhatsAppIcons";

interface SidebarNavProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  unreadTotal: number;
  businessName: string;
  userRole?: string;
  connectionStatus: string;
  whatsappMode?: "none" | "demo" | "live";
  onLogout?: () => void;
}

interface NavEntry {
  id: NavSection;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_CLINIC_ITEMS: NavEntry[] = [
  { id: "clinic_dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard },
  { id: "enquiries", label: "Patient Enquiries", shortLabel: "Enquiries", icon: ClipboardList },
  { id: "patients", label: "Patient Management", shortLabel: "Patients", icon: Users },
  { id: "appointments", label: "Appointment & Slots", shortLabel: "Slots", icon: CalendarClock },
  { id: "teachers", label: "Teachers / Therapists", shortLabel: "Teachers", icon: Stethoscope },
  { id: "payments", label: "Payment Management", shortLabel: "Payments", icon: CreditCard },
  { id: "payment_slips", label: "Payment Slips", shortLabel: "Slips", icon: FileSpreadsheet },
  { id: "checklist", label: "Reception Checklist", shortLabel: "Checklist", icon: CheckSquare },
  { id: "followups", label: "Follow-up Automation", shortLabel: "Follow-ups", icon: Send },
  { id: "feedback", label: "Feedback Management", shortLabel: "Feedback", icon: MessageSquareHeart },
  { id: "wa_history", label: "WhatsApp History", shortLabel: "History", icon: History },
  { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
];

const WHATSAPP_SUITE_ITEMS: NavEntry[] = [
  { id: "chats", label: "WhatsApp Inbox", icon: MessageSquare },
  { id: "contacts", label: "CRM Contacts", icon: UsersRound },
  { id: "templates", label: "Approved Templates", icon: FileText },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "broadcasts", label: "Broadcast Lists", icon: Megaphone },
  { id: "automation", label: "Workflow Builder", icon: Workflow },
  { id: "scheduled", label: "Scheduled Messages", icon: Calendar },
  { id: "analytics", label: "WA Analytics", icon: BarChart3 },
  { id: "status", label: "Status Updates", icon: CircleDot },
  { id: "channels", label: "Channels", icon: Radio },
  { id: "archived", label: "Archived Chats", icon: Archive },
];

export function SidebarNav({
  activeSection,
  onSelect,
  unreadTotal,
  businessName,
  userRole = "Admin",
  connectionStatus,
  whatsappMode = "demo",
  onLogout,
}: SidebarNavProps) {
  const [expanded, setExpanded] = useState(true);
  const [waGroupOpen, setWaGroupOpen] = useState(
    WHATSAPP_SUITE_ITEMS.some((i) => i.id === activeSection)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const renderNavButton = (item: NavEntry, isCompact: boolean, closeMobile = false) => {
    const Icon = item.icon;
    const isActive = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelect(item.id);
          if (closeMobile) setMobileMenuOpen(false);
        }}
        aria-label={item.label}
        aria-current={isActive ? "page" : undefined}
        title={isCompact ? item.label : undefined}
        className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
          isActive
            ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        } ${isCompact ? "justify-center px-2" : ""}`}
      >
        <Icon className="w-[18px] h-[18px] shrink-0" />
        {!isCompact && <span className="truncate">{item.label}</span>}
        {item.id === "chats" && unreadTotal > 0 && (
          <span
            className={`${
              !isCompact
                ? "ml-auto px-1.5 py-0.5 text-[10px]"
                : "absolute top-1 right-1 px-1 min-w-[16px] h-[16px] text-[9px] flex items-center justify-center"
            } rounded-full ${
              isActive ? "bg-white text-indigo-700" : "bg-blue-600 text-white"
            } font-semibold leading-none`}
          >
            {unreadTotal}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col justify-between bg-white border-r border-slate-200 shrink-0 transition-all duration-200 select-none ${
          expanded ? "w-[244px]" : "w-[68px]"
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Header */}
          <div className="h-[60px] px-3.5 flex items-center justify-between border-b border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => onSelect("clinic_dashboard")}
              className="flex items-center gap-2.5 min-w-0 text-left"
              title="CareBridge Clinic & WhatsApp Automation"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Stethoscope className="w-5 h-5" />
              </div>
              {expanded && (
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate leading-tight">
                    CareBridge
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Clinic & WA Suite
                  </div>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
              title={expanded ? "Collapse navigation" : "Expand navigation"}
            >
              {expanded ? (
                <ChevronLeft className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Scrollable Nav */}
          <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
            {expanded && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Clinic Operations
              </div>
            )}
            {PRIMARY_CLINIC_ITEMS.map((item) => renderNavButton(item, !expanded))}

            <div className="pt-3 mt-3 border-t border-slate-100">
              {expanded ? (
                <button
                  type="button"
                  onClick={() => setWaGroupOpen((p) => !p)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-700"
                >
                  <span className="flex items-center gap-1.5">
                    <span>WhatsApp Suite</span>
                    {unreadTotal > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[9px] font-bold">
                        {unreadTotal}
                      </span>
                    )}
                  </span>
                  {waGroupOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <div className="h-1" />
              )}

              {(waGroupOpen || !expanded) && (
                <div className="mt-1 space-y-0.5">
                  {(expanded ? WHATSAPP_SUITE_ITEMS : WHATSAPP_SUITE_ITEMS.slice(0, 3)).map(
                    (item) => renderNavButton(item, !expanded)
                  )}
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Bottom Profile & Logout */}
        <div className="p-2.5 border-t border-slate-200 bg-slate-50/70 space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => onSelect("settings")}
            title={`${businessName} (${userRole})`}
            className={`w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-slate-200/60 transition-colors ${
              !expanded ? "justify-center" : ""
            }`}
          >
            <Avatar
              name={businessName || "CareBridge"}
              color="#4F46E5"
              size="sm"
              isOnline={whatsappMode === "live" && connectionStatus === "Connected"}
            />
            {expanded && (
              <div className="min-w-0 text-left flex-1">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {businessName || "CareBridge Clinic"}
                </div>
                <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      whatsappMode === "live" ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  <span className="truncate">{userRole}</span>
                </div>
              </div>
            )}
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Logout"
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors ${
                !expanded ? "justify-center px-2" : ""
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {expanded && <span>Logout</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Full Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-0 bottom-0 left-0 w-72 max-w-[85vw] bg-white shadow-2xl flex flex-col"
          >
            <div className="h-[58px] px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">CareBridge</div>
                  <div className="text-[10px] text-slate-500">{userRole}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Clinic Operations
              </div>
              {PRIMARY_CLINIC_ITEMS.map((item) => renderNavButton(item, false, true))}
              <div className="px-2 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                WhatsApp Suite
              </div>
              {WHATSAPP_SUITE_ITEMS.map((item) => renderNavButton(item, false, true))}
            </div>
            {onLogout && (
              <div className="p-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[58px] bg-white border-t border-slate-200 flex items-center justify-around px-1">
        {[
          PRIMARY_CLINIC_ITEMS[0], // Dashboard
          PRIMARY_CLINIC_ITEMS[1], // Enquiries
          PRIMARY_CLINIC_ITEMS[3], // Slots
          WHATSAPP_SUITE_ITEMS[0], // Chats
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-md text-[10px] font-medium ${
                isActive ? "text-indigo-600" : "text-slate-500"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.shortLabel || "Inbox"}</span>
              {item.id === "chats" && unreadTotal > 0 && (
                <span className="absolute top-0.5 right-1 px-1 min-w-[15px] h-[15px] rounded-full bg-blue-600 text-white text-[9px] flex items-center justify-center font-semibold">
                  {unreadTotal}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open menu"
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-md text-[10px] font-medium text-slate-500"
        >
          <Menu className="w-5 h-5" />
          <span>Menu</span>
        </button>
      </nav>
    </>
  );
}

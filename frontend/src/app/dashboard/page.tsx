"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { io, Socket } from "socket.io-client";
import { AnalyticsModule } from "@/components/AnalyticsModule";
import { AutomationSuite } from "@/components/AutomationSuite";
import { BroadcastsModule } from "@/components/BroadcastsModule";
import { CampaignsModule } from "@/components/CampaignsModule";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { ContactsModule } from "@/components/ContactsModule";
import {
  ChannelsModule,
  ScheduledMessagesModule,
  StatusModule,
} from "@/components/ExtrasModules";
import { SettingsModule } from "@/components/SettingsModule";
import { SidebarNav } from "@/components/SidebarNav";
import { TemplatesModule } from "@/components/TemplatesModule";
import { ToastContainer, ToastItem, WhatsAppBrandLogo } from "@/components/WhatsAppIcons";
import { API_BASE, apiRequest, clearAuthToken, getAuthToken } from "@/lib/api";
import {
  Contact,
  Conversation,
  IntegrationSettings,
  NavSection,
  Template,
  UserAccount,
} from "@/types";

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserAccount | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>("chats");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [settings, setSettings] = useState<IntegrationSettings | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [bootError, setBootError] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: ToastItem["type"], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const loadConversations = useCallback(async () => {
    const res = await apiRequest<{ conversations: Conversation[] }>("/api/conversations");
    setConversations(res.conversations);
    setActiveConversationId((curr) =>
      curr === null && res.conversations.length > 0 ? res.conversations[0].id : curr
    );
  }, []);

  const loadContacts = useCallback(async () => {
    const res = await apiRequest<{ contacts: Contact[] }>("/api/contacts");
    setContacts(res.contacts);
  }, []);

  const loadTemplates = useCallback(async () => {
    const res = await apiRequest<{ templates: Template[] }>("/api/templates");
    setTemplates(res.templates);
  }, []);

  const loadSettings = useCallback(async () => {
    const res = await apiRequest<{ settings: IntegrationSettings }>("/api/settings");
    setSettings(res.settings);
  }, []);

  const bootstrap = useCallback(async () => {
    setBootLoading(true);
    setLoadProgress(8);
    setBootError(null);
    const token = getAuthToken();
    if (!token) {
      router.replace("/connect");
      return;
    }

    const progressTimer = setInterval(() => {
      setLoadProgress((prev) => (prev < 88 ? prev + 7 : prev));
    }, 85);

    try {
      const authRes = await apiRequest<{ authenticated: boolean; user: UserAccount }>(
        "/api/auth/me"
      );
      if (!authRes.authenticated || !authRes.user) {
        clearInterval(progressTimer);
        clearAuthToken();
        router.replace("/connect");
        return;
      }
      setUser(authRes.user);
      setLoadProgress((prev) => Math.max(prev, 55));
      await Promise.all([
        loadConversations(),
        loadContacts(),
        loadTemplates(),
        loadSettings(),
      ]);
      clearInterval(progressTimer);
      setLoadProgress(100);
      await new Promise((resolve) => setTimeout(resolve, 420));
      notify(
        "success",
        `Welcome back, ${authRes.user.name}. Your conversations and automation workflows are ready.`
      );
    } catch (err: any) {
      clearInterval(progressTimer);
      if (String(err.message).toLowerCase().includes("authentication")) {
        clearAuthToken();
        router.replace("/connect");
        return;
      }
      setBootError(err.message || "Unable to load workspace");
    } finally {
      clearInterval(progressTimer);
      setBootLoading(false);
    }
  }, [loadConversations, loadContacts, loadTemplates, loadSettings, notify, router]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!user) return;
    const s = io(API_BASE, {
      transports: ["websocket", "polling"],
    });
    setSocket(s);

    s.on("conversation:updated", (updated: Conversation) => {
      if (!updated?.id) return;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        const next = exists
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [updated, ...prev];
        return [...next].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return (
            new Date(b.last_message_at || 0).getTime() -
            new Date(a.last_message_at || 0).getTime()
          );
        });
      });
    });

    return () => {
      s.disconnect();
    };
  }, [user]);

  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [conversations]
  );

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network error on logout
    }
    clearAuthToken();
    router.replace("/connect");
  };

  const handleOpenChatForContact = async (contactId: number) => {
    try {
      const res = await apiRequest<{ conversation: Conversation }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ is_group: false, contact_id: contactId }),
      });
      await loadConversations();
      setActiveConversationId(res.conversation.id);
      setActiveSection("chats");
    } catch (err: any) {
      notify("error", err.message);
    }
  };

  if (bootLoading) {
    const clampedPct = Math.min(100, Math.max(0, Math.round(loadProgress)));
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#F0F2F5] px-6 text-center">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#E9EDEF] shadow-lg p-8 flex flex-col items-center">
          <WhatsAppBrandLogo size={54} />

          <h2 className="mt-5 text-lg font-semibold text-[#111B21]">
            Welcome to WhatsApp Business Automation
          </h2>
          <p className="mt-1.5 text-xs text-[#667781] leading-relaxed">
            Preparing your unified customer inbox, automation workflows, and real-time analytics.
          </p>

          {/* Animated Zigzag Flow Line */}
          <div className="w-full mt-6 mb-3 overflow-hidden">
            <svg
              viewBox="0 0 320 26"
              className="w-full h-6"
              aria-hidden="true"
            >
              <path
                d="M 4 13 L 22 4 L 40 22 L 58 4 L 76 22 L 94 4 L 112 22 L 130 4 L 148 22 L 166 4 L 184 22 L 202 4 L 220 22 L 238 4 L 256 22 L 274 4 L 292 22 L 316 13"
                fill="none"
                stroke="#E9EDEF"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M 4 13 L 22 4 L 40 22 L 58 4 L 76 22 L 94 4 L 112 22 L 130 4 L 148 22 L 166 4 L 184 22 L 202 4 L 220 22 L 238 4 L 256 22 L 274 4 L 292 22 L 316 13"
                fill="none"
                stroke="#25D366"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-zigzag-flow"
                style={{
                  clipPath: `inset(0 ${100 - clampedPct}% 0 0)`,
                  transition: "clip-path 120ms linear",
                }}
              />
            </svg>
          </div>

          {/* Full 0-100% Progress Bar */}
          <div className="w-full h-2 rounded-full bg-[#E9EDEF] overflow-hidden">
            <div
              className="h-full bg-[#25D366] rounded-full transition-all duration-150 ease-out"
              style={{ width: `${clampedPct}%` }}
            />
          </div>

          <div className="mt-3 w-full flex items-center justify-between text-xs font-medium">
            <span className="text-[#111B21]">Loading your chats...</span>
            <span className="text-[#075E54] font-semibold tabular-nums">{clampedPct}%</span>
          </div>

          <div className="mt-5 pt-4 border-t border-[#F0F2F5] w-full text-[11px] text-[#667781]">
            End-to-end encrypted workspace session
          </div>
        </div>
      </div>
    );
  }

  if (bootError && conversations.length === 0) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#F0F2F5] p-6 text-center">
        <WhatsAppBrandLogo size={48} />
        <h2 className="mt-4 text-lg font-semibold text-[#111B21]">
          Backend API Connection Unavailable
        </h2>
        <p className="mt-1 text-sm text-[#667781] max-w-md">{bootError}</p>
        <button
          type="button"
          onClick={bootstrap}
          className="mt-4 px-5 py-2 rounded-lg bg-[#075E54] text-white text-sm font-medium hover:bg-[#064e46]"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const isLive = user?.whatsapp_mode === "live";

  return (
    <div className="h-screen w-screen flex flex-col bg-[#F0F2F5] overflow-hidden">
      {/* Clear distinction between Demo Sandbox Data vs Live Connected Meta WhatsApp */}
      <div
        className={`h-7 px-4 flex items-center justify-between text-[11px] font-medium shrink-0 border-b ${
          isLive
            ? "bg-[#E7FCE3] text-[#075E54] border-[#25D366]/30"
            : "bg-[#FFF8C5] text-[#5C4800] border-amber-200"
        }`}
      >
        <div className="flex items-center gap-2 truncate">
          <span
            className={`w-2 h-2 rounded-full ${isLive ? "bg-[#25D366]" : "bg-amber-500"}`}
          />
          <span className="truncate">
            {isLive
              ? `Live Meta Cloud API Connected (${user?.connected_phone || settings?.phone_number_display})`
              : "Demo Sandbox Mode — Showing sample customer conversations and analytics"}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!isLive && (
            <Link href="/connect" className="underline font-semibold hover:text-[#111B21]">
              Connect Live Meta Number
            </Link>
          )}
          <Link href="/" className="hover:underline hidden sm:inline">
            Public Site
          </Link>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SidebarNav
          activeSection={activeSection}
          onSelect={(section) => {
            setActiveSection(section);
            if (section === "communities" || section === "groups") {
              const firstGroup = conversations.find((c) => c.is_group);
              if (firstGroup) setActiveConversationId(firstGroup.id);
            } else if (section === "archived") {
              const firstArchived = conversations.find((c) => c.is_archived);
              if (firstArchived) setActiveConversationId(firstArchived.id);
            }
          }}
          unreadTotal={unreadTotal}
          businessName={settings?.business_name || user?.name || "Apex Commerce"}
          connectionStatus={settings?.connection_status || "Connected"}
          whatsappMode={user?.whatsapp_mode || "demo"}
          onLogout={handleLogout}
        />

        <main className="flex-1 flex min-w-0 h-full overflow-hidden pb-[56px] md:pb-0">
          {(activeSection === "chats" ||
            activeSection === "groups" ||
            activeSection === "communities" ||
            activeSection === "archived") && (
            <ChatWorkspace
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelectConversation={setActiveConversationId}
              onConversationsRefresh={loadConversations}
              contacts={contacts}
              templates={templates}
              defaultFilter={
                activeSection === "groups" || activeSection === "communities"
                  ? "groups"
                  : activeSection === "archived"
                  ? "archived"
                  : "all"
              }
              socket={socket}
              onNotify={notify}
            />
          )}

          {activeSection === "status" && <StatusModule onNotify={notify} />}

          {activeSection === "channels" && <ChannelsModule onNotify={notify} />}

          {activeSection === "contacts" && (
            <ContactsModule
              contacts={contacts}
              onRefresh={() => {
                loadContacts();
                loadConversations();
              }}
              onOpenChatForContact={handleOpenChatForContact}
              onNotify={notify}
            />
          )}

          {activeSection === "broadcasts" && (
            <BroadcastsModule contacts={contacts} onNotify={notify} />
          )}

          {activeSection === "automation" && <AutomationSuite onNotify={notify} />}

          {activeSection === "scheduled" && (
            <ScheduledMessagesModule conversations={conversations} onNotify={notify} />
          )}

          {activeSection === "campaigns" && (
            <CampaignsModule
              templates={templates}
              conversations={conversations}
              onNotify={notify}
            />
          )}

          {activeSection === "templates" && (
            <TemplatesModule
              templates={templates}
              onRefresh={loadTemplates}
              onNotify={notify}
            />
          )}

          {activeSection === "analytics" && <AnalyticsModule onNotify={notify} />}

          {activeSection === "settings" && (
            <SettingsModule
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

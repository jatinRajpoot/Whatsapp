"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  MessageSquare,
  Search,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { NavSection, PaginationMeta } from "@/types";

interface WhatsAppHistoryRow {
  id: number;
  conversation_id: number;
  contact_name: string;
  phone: string;
  direction: "Incoming" | "Outgoing";
  sender_name: string;
  content: string;
  msg_type: string;
  status: string;
  wa_message_id?: string;
  error_message?: string;
  created_at: string;
}

interface WhatsAppHistoryModuleProps {
  onNavigate: (section: NavSection) => void;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function WhatsAppHistoryModule({ onNavigate, onNotify }: WhatsAppHistoryModuleProps) {
  const [messages, setMessages] = useState<WhatsAppHistoryRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, per_page: 25, total: 0, pages: 1 });
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("All");
  const [status, setStatus] = useState("All");
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          per_page: "25",
          direction,
          status,
        });
        if (search.trim()) params.set("q", search.trim());
        const res = await apiRequest<{
          messages: WhatsAppHistoryRow[];
          pagination: PaginationMeta;
        }>(`/api/whatsapp/history?${params.toString()}`);
        setMessages(res.messages);
        setPagination(res.pagination);
      } catch (err: any) {
        onNotify("error", err.message);
      } finally {
        setLoading(false);
      }
    },
    [search, direction, status, onNotify]
  );

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <History className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              WhatsApp Message History
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Unified audit log of all incoming and outgoing WhatsApp Cloud API messages
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("chats")}
          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Open Live Inbox</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contact, phone, message text, or WAMID..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-indigo-500"
              />
            </div>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
            >
              <option value="All">All Directions</option>
              <option value="Incoming">Incoming</option>
              <option value="Outgoing">Outgoing</option>
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
            >
              <option value="All">All Statuses</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="read">Read</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Direction</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Content</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading history...</td></tr>
                  ) : messages.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No messages found.</td></tr>
                  ) : (
                    messages.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-500">
                          {new Date(m.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              m.direction === "Incoming"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {m.direction === "Incoming" ? (
                              <ArrowDownLeft className="w-3 h-3" />
                            ) : (
                              <ArrowUpRight className="w-3 h-3" />
                            )}
                            {m.direction}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{m.contact_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{m.phone}</div>
                        </td>
                        <td className="px-4 py-3 capitalize text-slate-600">{m.msg_type}</td>
                        <td className="px-4 py-3 max-w-md truncate text-slate-800" title={m.content}>
                          {m.content}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                              m.status === "failed"
                                ? "bg-red-50 text-red-700"
                                : m.status === "read"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {m.status}
                          </span>
                          {m.error_message && (
                            <div className="text-[10px] text-red-600 mt-0.5 truncate max-w-[160px]" title={m.error_message}>
                              {m.error_message}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {pagination.pages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.pages} ({pagination.total} messages)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => loadHistory(pagination.page - 1)}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => loadHistory(pagination.page + 1)}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

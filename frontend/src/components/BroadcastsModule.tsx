"use client";

import React, { useEffect, useState } from "react";
import { Check, Plus, Radio, Send, Trash2, Users, X } from "lucide-react";
import { apiRequest, formatListTimestamp } from "@/lib/api";
import { BroadcastList, Contact } from "@/types";
import { Avatar } from "./WhatsAppIcons";

interface BroadcastsModuleProps {
  contacts: Contact[];
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function BroadcastsModule({ contacts, onNotify }: BroadcastsModuleProps) {
  const [lists, setLists] = useState<BroadcastList[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedList, setSelectedList] = useState<BroadcastList | null>(null);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newContactIds, setNewContactIds] = useState<number[]>([]);

  const loadLists = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ broadcasts: BroadcastList[] }>("/api/broadcasts");
      setLists(res.broadcasts);
      if (res.broadcasts.length > 0 && !selectedList) {
        setSelectedList(res.broadcasts[0]);
      }
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLists();
  }, []);

  const handleCreate = async () => {
    if (!newName.trim()) {
      onNotify("error", "Broadcast list name is required");
      return;
    }
    try {
      const res = await apiRequest<{ broadcast: BroadcastList }>("/api/broadcasts", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          contact_ids: newContactIds,
        }),
      });
      setLists((prev) => [res.broadcast, ...prev]);
      setSelectedList(res.broadcast);
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setNewContactIds([]);
      onNotify("success", "Broadcast list created");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleSendBroadcast = async () => {
    if (!selectedList || !messageText.trim()) return;
    setSending(true);
    try {
      const res = await apiRequest<{ broadcast: BroadcastList; sent: number }>(
        `/api/broadcasts/${selectedList.id}/send`,
        {
          method: "POST",
          body: JSON.stringify({ message: messageText.trim() }),
        }
      );
      setLists((prev) => prev.map((l) => (l.id === res.broadcast.id ? res.broadcast : l)));
      setSelectedList(res.broadcast);
      setMessageText("");
      onNotify("success", `Broadcast sent to ${res.sent} recipients`);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/broadcasts/${id}`, { method: "DELETE" });
      const rem = lists.filter((l) => l.id !== id);
      setLists(rem);
      if (selectedList?.id === id) setSelectedList(rem[0] || null);
      onNotify("info", "Broadcast list deleted");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">Broadcast Lists</h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Send one-to-many direct WhatsApp messages to curated recipient lists
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="px-3.5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>New Broadcast List</span>
        </button>
      </header>

      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left List */}
        <aside className="w-full md:w-80 bg-white border-b md:border-b-0 md:border-r border-[#E9EDEF] overflow-y-auto shrink-0">
          {loading ? (
            <div className="p-6 text-sm text-[#667781]">Loading broadcast lists...</div>
          ) : lists.length === 0 ? (
            <div className="p-6 text-sm text-[#667781]">No broadcast lists yet.</div>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {lists.map((l) => {
                const active = selectedList?.id === l.id;
                return (
                  <div
                    key={l.id}
                    onClick={() => setSelectedList(l)}
                    className={`p-4 cursor-pointer transition-colors ${
                      active ? "bg-[#F0F2F5]" : "hover:bg-[#F8F9FA]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#111B21] truncate">
                        {l.name}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(l.id);
                        }}
                        className="p-1 text-[#667781] hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[#667781] mt-1 line-clamp-1">{l.description}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#54656F]">
                      <span>{l.contact_ids.length} recipients</span>
                      <span>{l.total_sent} total sent</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Detail & Compose */}
        <main className="flex-1 flex flex-col min-w-0 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
          {selectedList ? (
            <div className="max-w-3xl w-full mx-auto space-y-5">
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#111B21]">{selectedList.name}</h2>
                    <p className="text-xs text-[#667781] mt-0.5">{selectedList.description}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#E7FCE3] text-[#075E54] text-xs font-semibold">
                    {selectedList.contact_ids.length} Recipients
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-[#F0F2F5] flex flex-wrap gap-2">
                  {selectedList.contact_ids.map((cid) => {
                    const c = contacts.find((ct) => ct.id === cid);
                    if (!c) return null;
                    return (
                      <div
                        key={cid}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F0F2F5] text-xs"
                      >
                        <Avatar name={c.name} color={c.avatar_color} size="sm" />
                        <div>
                          <div className="font-medium text-[#111B21]">{c.name}</div>
                          <div className="text-[10px] text-[#667781]">{c.phone}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold text-[#111B21]">Compose Broadcast Message</h3>
                <textarea
                  rows={4}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Write an announcement or update to send individually to every contact in this list..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#667781]">
                    Last sent:{" "}
                    {selectedList.last_sent_at
                      ? formatListTimestamp(selectedList.last_sent_at)
                      : "Never"}
                  </span>
                  <button
                    type="button"
                    disabled={sending || !messageText.trim()}
                    onClick={handleSendBroadcast}
                    className="px-4 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? "Sending..." : "Send Broadcast"}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-[#667781]">
              Select or create a broadcast list.
            </div>
          )}
        </main>
      </div>

      {/* CREATE BROADCAST MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">New Broadcast List</h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">List Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">Description</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1.5">
                  Select Recipients ({newContactIds.length})
                </label>
                <div className="max-h-48 overflow-y-auto border border-[#E9EDEF] rounded-lg divide-y divide-[#F0F2F5]">
                  {contacts.map((c) => {
                    const checked = newContactIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setNewContactIds((p) =>
                            checked ? p.filter((id) => id !== c.id) : [...p, c.id]
                          )
                        }
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[#F8F9FA]"
                      >
                        <div>
                          <div className="text-xs font-medium text-[#111B21]">{c.name}</div>
                          <div className="text-[11px] text-[#667781]">{c.phone}</div>
                        </div>
                        {checked && <Check className="w-4 h-4 text-[#075E54]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreate}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white"
              >
                Create List
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Download,
  Edit3,
  MessageSquare,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { API_BASE, apiRequest, formatListTimestamp, formatTime } from "@/lib/api";
import { Contact, Message } from "@/types";
import { Avatar } from "./WhatsAppIcons";

interface ContactsModuleProps {
  contacts: Contact[];
  onRefresh: () => void;
  onOpenChatForContact: (contactId: number) => void;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

const SEGMENTS = ["All", "VIP", "Enterprise", "Customers", "Leads", "Support"];

export function ContactsModule({
  contacts,
  onRefresh,
  onOpenChatForContact,
  onNotify,
}: ContactsModuleProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [segment, setSegment] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);

  // Form state
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formCompany, setFormCompany] = useState("");
  const [formSegment, setFormSegment] = useState("Customers");
  const [formTags, setFormTags] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);

  // History drawer
  const [historyDrawer, setHistoryDrawer] = useState<{
    contact: Contact;
    messages: Message[];
  } | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filteredContacts = useMemo(() => {
    return contacts.filter((c) => {
      if (segment !== "All" && c.segment !== segment) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${c.name} ${c.phone} ${c.email} ${c.company} ${c.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, segment, searchQuery]);

  const openAddModal = () => {
    setEditingContact(null);
    setFormName("");
    setFormPhone("");
    setFormEmail("");
    setFormCompany("");
    setFormSegment("Customers");
    setFormTags("");
    setFormNotes("");
    setCustomFields([{ key: "Account Tier", value: "Standard" }]);
    setModalOpen(true);
  };

  const openEditModal = (c: Contact) => {
    setEditingContact(c);
    setFormName(c.name);
    setFormPhone(c.phone);
    setFormEmail(c.email);
    setFormCompany(c.company);
    setFormSegment(c.segment);
    setFormTags(c.tags.join(", "));
    setFormNotes(c.notes);
    setCustomFields(
      Object.entries(c.custom_fields || {}).map(([key, value]) => ({
        key,
        value: String(value),
      }))
    );
    setModalOpen(true);
  };

  const handleSaveContact = async () => {
    if (!formName.trim() || !formPhone.trim()) {
      onNotify("error", "Contact name and phone number are required");
      return;
    }
    const cfObj: Record<string, string> = {};
    customFields.forEach((f) => {
      if (f.key.trim()) cfObj[f.key.trim()] = f.value.trim();
    });
    const payload = {
      name: formName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      company: formCompany.trim(),
      segment: formSegment,
      tags: formTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      custom_fields: cfObj,
      notes: formNotes.trim(),
    };

    try {
      if (editingContact) {
        await apiRequest(`/api/contacts/${editingContact.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        onNotify("success", "Contact updated");
      } else {
        await apiRequest("/api/contacts", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onNotify("success", "Contact added to CRM");
      }
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDeleteContact = async (c: Contact) => {
    try {
      await apiRequest(`/api/contacts/${c.id}`, { method: "DELETE" });
      onNotify("info", `Deleted contact ${c.name}`);
      if (historyDrawer?.contact.id === c.id) setHistoryDrawer(null);
      onRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleImportFile = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiRequest<{ created: number; skipped: number }>("/api/contacts/import", {
        method: "POST",
        body: fd,
      });
      onNotify("success", `Imported ${res.created} contacts (${res.skipped} skipped)`);
      onRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const openHistory = async (c: Contact) => {
    try {
      const res = await apiRequest<{ contact: Contact; messages: Message[] }>(
        `/api/contacts/${c.id}/history`
      );
      setHistoryDrawer({ contact: res.contact, messages: res.messages });
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">Contacts CRM</h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Segment customers, manage custom fields, import CSV/Excel, and view history
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportFile(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="px-3 py-2 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-xs font-medium text-[#111B21] flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import</span>
          </button>
          <a
            href={`${API_BASE}/api/contacts/export`}
            className="px-3 py-2 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-xs font-medium text-[#111B21] flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export CSV</span>
          </a>
          <button
            type="button"
            onClick={openAddModal}
            className="px-3.5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add Contact</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col p-4 sm:p-6 overflow-y-auto pb-20 md:pb-6">
          {/* Search & Segment Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="relative flex-1 min-w-[240px] max-w-md bg-white rounded-lg border border-[#E9EDEF] px-3 py-2 flex items-center">
              <Search className="w-4 h-4 text-[#667781]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contacts by name, phone, company, or tag..."
                className="w-full pl-2.5 text-sm text-[#111B21] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {SEGMENTS.map((seg) => (
                <button
                  key={seg}
                  type="button"
                  onClick={() => setSegment(seg)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    segment === seg
                      ? "bg-[#075E54] text-white"
                      : "bg-white border border-[#E9EDEF] text-[#54656F] hover:bg-[#E9EDEF]"
                  }`}
                >
                  {seg}
                </button>
              ))}
            </div>
          </div>

          {/* Contacts Table */}
          <div className="bg-white rounded-xl border border-[#E9EDEF] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F9FA] border-b border-[#E9EDEF] text-[11px] font-semibold uppercase tracking-wider text-[#667781]">
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Segment</th>
                    <th className="py-3 px-4">Tags</th>
                    <th className="py-3 px-4">Custom Fields</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F5] text-sm">
                  {filteredContacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-[#667781]">
                        No contacts found matching your search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredContacts.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => openHistory(c)}
                        className="hover:bg-[#F8F9FA] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <Avatar
                              name={c.name}
                              color={c.avatar_color}
                              size="sm"
                              isOnline={c.is_online}
                            />
                            <div>
                              <div className="font-medium text-[#111B21]">{c.name}</div>
                              <div className="text-xs text-[#667781]">
                                {c.company || c.email || "Direct customer"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-[#111B21]">{c.phone}</td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#F0F2F5] text-[#111B21] text-xs font-medium">
                            {c.segment}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {c.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-[11px] font-medium"
                              >
                                <Tag className="w-2.5 h-2.5" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#667781]">
                          {Object.entries(c.custom_fields || {})
                            .slice(0, 2)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" | ") || "-"}
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap space-x-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenChatForContact(c.id)}
                            title="Message in WhatsApp Chat"
                            className="p-1.5 rounded-md text-[#075E54] hover:bg-[#E7FCE3]"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            title="Edit contact"
                            className="p-1.5 rounded-md text-[#54656F] hover:bg-[#F0F2F5]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteContact(c)}
                            title="Delete contact"
                            className="p-1.5 rounded-md text-[#54656F] hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Contact Detail & Conversation History Drawer */}
        {historyDrawer && (
          <aside className="hidden lg:flex w-96 bg-white border-l border-[#E9EDEF] flex-col shrink-0">
            <div className="px-4 py-3 border-b border-[#E9EDEF] bg-[#F8F9FA] flex items-center justify-between">
              <span className="text-sm font-semibold text-[#111B21]">
                Contact Profile & History
              </span>
              <button type="button" onClick={() => setHistoryDrawer(null)}>
                <X className="w-4 h-4 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 border-b border-[#E9EDEF] flex items-center gap-3">
              <Avatar
                name={historyDrawer.contact.name}
                color={historyDrawer.contact.avatar_color}
                size="lg"
                isOnline={historyDrawer.contact.is_online}
              />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[#111B21] truncate">
                  {historyDrawer.contact.name}
                </div>
                <div className="text-xs text-[#667781]">{historyDrawer.contact.phone}</div>
                <button
                  type="button"
                  onClick={() => onOpenChatForContact(historyDrawer.contact.id)}
                  className="mt-2 px-3 py-1 rounded-md bg-[#075E54] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Open Chat</span>
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#667781]">
                Recent Conversation History
              </div>
              {historyDrawer.messages.length === 0 ? (
                <div className="text-xs text-[#667781]">No messages exchanged yet.</div>
              ) : (
                historyDrawer.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg text-xs border ${
                      m.sender_type === "contact"
                        ? "bg-[#F0F2F5] border-[#E9EDEF]"
                        : "bg-[#DCF8C6]/60 border-[#25D366]/20"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#667781] mb-1">
                      <span className="font-semibold text-[#111B21]">
                        {m.sender_type === "contact" ? historyDrawer.contact.name : "Business"}
                      </span>
                      <span>
                        {formatListTimestamp(m.created_at)} {formatTime(m.created_at)}
                      </span>
                    </div>
                    <div className="text-[#111B21]">{m.content}</div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ADD / EDIT CONTACT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">
                {editingContact ? "Edit Contact" : "Add New Contact"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">Full Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    WhatsApp Phone
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+14155550199"
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">Email</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">Company</label>
                  <input
                    type="text"
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">Segment</label>
                  <select
                    value={formSegment}
                    onChange={(e) => setFormSegment(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                  >
                    {SEGMENTS.filter((s) => s !== "All").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    placeholder="VIP, Enterprise"
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#54656F]">Custom Fields</label>
                  <button
                    type="button"
                    onClick={() => setCustomFields((p) => [...p, { key: "", value: "" }])}
                    className="text-xs font-medium text-[#075E54] hover:underline"
                  >
                    + Add Field
                  </button>
                </div>
                <div className="space-y-2">
                  {customFields.map((cf, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={cf.key}
                        onChange={(e) =>
                          setCustomFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item))
                          )
                        }
                        placeholder="Field Name"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                      />
                      <input
                        type="text"
                        value={cf.value}
                        onChange={(e) =>
                          setCustomFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                          )
                        }
                        placeholder="Value"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCustomFields((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-[#667781] hover:text-red-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveContact}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white hover:bg-[#064e46]"
              >
                {editingContact ? "Save Changes" : "Create Contact"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

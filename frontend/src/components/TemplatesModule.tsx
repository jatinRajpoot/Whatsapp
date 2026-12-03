"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Template } from "@/types";

interface TemplatesModuleProps {
  templates: Template[];
  onRefresh: () => void;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function TemplatesModule({
  templates,
  onRefresh,
  onNotify,
}: TemplatesModuleProps) {
  const [search, setSearch] = useState("");
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [catFilter, setCatFilter] = useState("ALL");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);

  // Editor state
  const [name, setName] = useState("");
  const [category, setCategory] = useState<"MARKETING" | "UTILITY" | "AUTHENTICATION">("UTILITY");
  const [language, setLanguage] = useState("en_US");
  const [headerType, setHeaderType] = useState<"NONE" | "TEXT" | "IMAGE" | "DOCUMENT">("TEXT");
  const [headerText, setHeaderText] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [sampleValues, setSampleValues] = useState<string[]>(["Sophia", "ORD-9021"]);
  const [buttons, setButtons] = useState<{ type: string; text: string }[]>([]);
  const [status, setStatus] = useState<"APPROVED" | "PENDING" | "REJECTED">("APPROVED");

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (catFilter !== "ALL" && t.category !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!t.name.toLowerCase().includes(q) && !t.body_text.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [templates, catFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setName("order_dispatch_alert");
    setCategory("UTILITY");
    setLanguage("en_US");
    setHeaderType("TEXT");
    setHeaderText("Dispatch Notice - #{{1}}");
    setBodyText(
      "Hello {{1}}, your shipment #{{2}} has left our fulfillment center and is scheduled for delivery tomorrow."
    );
    setFooterText("Apex Commerce Logistics");
    setSampleValues(["Sophia", "ORD-90412"]);
    setButtons([{ type: "QUICK_REPLY", text: "Track Order" }]);
    setStatus("APPROVED");
    setEditorOpen(true);
  };

  const openEdit = (t: Template) => {
    setEditing(t);
    setName(t.name);
    setCategory(t.category);
    setLanguage(t.language);
    setHeaderType(t.header_type);
    setHeaderText(t.header_text);
    setBodyText(t.body_text);
    setFooterText(t.footer_text);
    setSampleValues(t.sample_values?.length ? t.sample_values : ["Customer", "12345"]);
    setButtons(t.buttons || []);
    setStatus(t.status);
    setEditorOpen(true);
  };

  const detectedVariables = useMemo(() => {
    const matches = `${headerText} ${bodyText}`.match(/\{\{\d+\}\}/g) || [];
    const nums = Array.from(new Set(matches.map((m) => Number(m.replace(/\D/g, ""))))).sort(
      (a, b) => a - b
    );
    return nums;
  }, [headerText, bodyText]);

  const renderPreviewText = (raw: string) => {
    let result = raw;
    detectedVariables.forEach((num, idx) => {
      const val = sampleValues[idx] || sampleValues[num - 1] || `[var_${num}]`;
      result = result.replaceAll(`{{${num}}}`, val);
    });
    return result;
  };

  const insertNextVariable = () => {
    const nextNum = detectedVariables.length ? Math.max(...detectedVariables) + 1 : 1;
    setBodyText((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}{{${nextNum}}}`);
    if (sampleValues.length < nextNum) {
      setSampleValues((prev) => [...prev, `Sample_${nextNum}`]);
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !bodyText.trim()) {
      onNotify("error", "Template name and body are required");
      return;
    }
    const payload = {
      name: name.trim(),
      category,
      language,
      header_type: headerType,
      header_text: headerText,
      body_text: bodyText,
      footer_text: footerText,
      buttons,
      sample_values: sampleValues,
      status,
    };

    try {
      if (editing) {
        await apiRequest(`/api/templates/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        onNotify("success", "Template updated");
      } else {
        await apiRequest("/api/templates", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onNotify("success", "Template created");
      }
      setEditorOpen(false);
      onRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDelete = async (t: Template) => {
    try {
      await apiRequest(`/api/templates/${t.id}`, { method: "DELETE" });
      onNotify("info", `Deleted template ${t.name}`);
      onRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const approvalBadge = (st: Template["status"]) => {
    if (st === "APPROVED") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-[11px] font-semibold">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (st === "PENDING") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-semibold">
          <Clock className="w-3 h-3" />
          Pending Review
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] font-semibold">
        <XCircle className="w-3 h-3" />
        Rejected
      </span>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">
              WhatsApp Templates
            </h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Manage Meta-approved message templates with dynamic variables and live preview
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncingMeta}
            onClick={async () => {
              setSyncingMeta(true);
              try {
                const res = await apiRequest<{ synced: number }>("/api/templates/sync-meta", {
                  method: "POST",
                });
                onNotify("success", `Synced ${res.synced} template(s) from Meta WABA`);
                onRefresh();
              } catch (err: any) {
                onNotify("error", err.message);
              } finally {
                setSyncingMeta(false);
              }
            }}
            className="px-3 py-2 rounded-lg border border-[#075E54] text-[#075E54] hover:bg-[#E7FCE3]/50 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingMeta ? "animate-spin" : ""}`} />
            <span>{syncingMeta ? "Syncing..." : "Sync from Meta WABA"}</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-3.5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create Template</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md bg-white rounded-lg border border-[#E9EDEF] px-3 py-2 flex items-center">
            <Search className="w-4 h-4 text-[#667781]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="w-full pl-2.5 text-sm text-[#111B21] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {["ALL", "UTILITY", "MARKETING", "AUTHENTICATION"].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium ${
                  catFilter === c
                    ? "bg-[#075E54] text-white"
                    : "bg-white border border-[#E9EDEF] text-[#54656F]"
                }`}
              >
                {c === "ALL" ? "All Categories" : c}
              </button>
            ))}
          </div>
        </div>

        {/* Template Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <div
              key={t.id}
              className="bg-white rounded-xl border border-[#E9EDEF] shadow-sm flex flex-col justify-between overflow-hidden"
            >
              <div className="p-4 border-b border-[#F0F2F5] flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold font-mono text-[#111B21] truncate">
                    {t.name}
                  </div>
                  <div className="text-[11px] text-[#667781] mt-0.5">
                    {t.category} • {t.language} • {t.usage_count.toLocaleString()} sends
                  </div>
                </div>
                {approvalBadge(t.status)}
              </div>

              <div className="p-4 wa-chat-wallpaper flex-1">
                <div className="bg-white rounded-lg p-3 shadow-sm border border-[#E9EDEF] text-xs space-y-1.5">
                  {t.header_type !== "NONE" && (
                    <div className="font-semibold text-[#111B21] flex items-center gap-1.5">
                      {t.header_type === "IMAGE" && <ImageIcon className="w-3.5 h-3.5 text-[#075E54]" />}
                      {t.header_type === "DOCUMENT" && <FileText className="w-3.5 h-3.5 text-[#075E54]" />}
                      <span>{t.header_text || `[${t.header_type} Header]`}</span>
                    </div>
                  )}
                  <div className="text-[#111B21] leading-relaxed whitespace-pre-wrap">
                    {t.body_text}
                  </div>
                  {t.footer_text && (
                    <div className="text-[11px] text-[#667781]">{t.footer_text}</div>
                  )}
                  {t.buttons && t.buttons.length > 0 && (
                    <div className="pt-1.5 border-t border-[#F0F2F5] space-y-1">
                      {t.buttons.map((b, i) => (
                        <div
                          key={i}
                          className="py-1 text-center rounded bg-[#F8F9FA] text-[#027EB5] font-medium"
                        >
                          {b.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-4 py-2.5 bg-white border-t border-[#E9EDEF] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(t)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-[#54656F] hover:bg-[#F0F2F5] flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(t)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* TEMPLATE EDITOR + LIVE WHATSAPP PREVIEW MODAL */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">
                {editing ? `Edit Template: ${editing.name}` : "Create WhatsApp Message Template"}
              </h3>
              <button type="button" onClick={() => setEditorOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#E9EDEF]">
              {/* Left Form */}
              <div className="p-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Template Name (snake_case)
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                    >
                      <option value="UTILITY">UTILITY</option>
                      <option value="MARKETING">MARKETING</option>
                      <option value="AUTHENTICATION">AUTHENTICATION</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Header Type
                    </label>
                    <select
                      value={headerType}
                      onChange={(e) => setHeaderType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                    >
                      <option value="NONE">None</option>
                      <option value="TEXT">Text</option>
                      <option value="IMAGE">Image</option>
                      <option value="DOCUMENT">Document</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Approval Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                    >
                      <option value="APPROVED">Approved</option>
                      <option value="PENDING">Pending Review</option>
                      <option value="REJECTED">Rejected</option>
                    </select>
                  </div>
                </div>

                {headerType !== "NONE" && (
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Header Text / Media Label
                    </label>
                    <input
                      type="text"
                      value={headerText}
                      onChange={(e) => setHeaderText(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#54656F]">
                      Message Body (supports {"{{1}}"}, {"{{2}}"})
                    </label>
                    <button
                      type="button"
                      onClick={insertNextVariable}
                      className="text-xs font-semibold text-[#075E54] hover:underline"
                    >
                      + Insert Variable
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    Footer Text (Optional)
                  </label>
                  <input
                    type="text"
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>

                {detectedVariables.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1.5">
                      Sample Variable Values (for Live Preview)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {detectedVariables.map((num, idx) => (
                        <input
                          key={num}
                          type="text"
                          value={sampleValues[idx] || ""}
                          onChange={(e) => {
                            const next = [...sampleValues];
                            next[idx] = e.target.value;
                            setSampleValues(next);
                          }}
                          placeholder={`Value for {{${num}}}`}
                          className="px-2.5 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#54656F]">
                      Interactive Buttons
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setButtons((prev) =>
                          prev.length < 3
                            ? [...prev, { type: "QUICK_REPLY", text: "Learn More" }]
                            : prev
                        )
                      }
                      className="text-xs font-medium text-[#075E54] hover:underline"
                    >
                      + Add Button
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {buttons.map((b, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={b.text}
                          onChange={(e) =>
                            setButtons((prev) =>
                              prev.map((item, idx) =>
                                idx === i ? { ...item, text: e.target.value } : item
                              )
                            )
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setButtons((p) => p.filter((_, idx) => idx !== i))}
                          className="text-[#667781] hover:text-red-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Live WhatsApp Preview */}
              <div className="p-5 wa-chat-wallpaper flex flex-col justify-center">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#54656F] mb-3 text-center">
                  Live WhatsApp Preview
                </div>
                <div className="max-w-sm w-full mx-auto bg-white rounded-xl shadow-md border border-[#E9EDEF] overflow-hidden">
                  <div className="p-3.5 space-y-2 text-sm">
                    {headerType !== "NONE" && (
                      <div className="font-semibold text-[#111B21] flex items-center gap-1.5">
                        {headerType === "IMAGE" && (
                          <div className="w-full h-28 rounded bg-[#F0F2F5] flex items-center justify-center text-xs text-[#667781]">
                            <ImageIcon className="w-5 h-5 mr-1.5" />
                            Header Media Attachment
                          </div>
                        )}
                        {headerType === "DOCUMENT" && (
                          <div className="w-full p-2.5 rounded bg-[#F0F2F5] flex items-center gap-2 text-xs text-[#111B21]">
                            <FileText className="w-4 h-4 text-[#075E54]" />
                            <span>{renderPreviewText(headerText || "Document.pdf")}</span>
                          </div>
                        )}
                        {headerType === "TEXT" && (
                          <span>{renderPreviewText(headerText)}</span>
                        )}
                      </div>
                    )}
                    <div className="text-[#111B21] whitespace-pre-wrap leading-relaxed">
                      {renderPreviewText(bodyText)}
                    </div>
                    {footerText && (
                      <div className="text-xs text-[#667781]">{footerText}</div>
                    )}
                    <div className="text-[10px] text-[#667781] text-right">12:04 PM</div>
                  </div>
                  {buttons.length > 0 && (
                    <div className="border-t border-[#E9EDEF] divide-y divide-[#E9EDEF]">
                      {buttons.map((b, i) => (
                        <div
                          key={i}
                          className="py-2.5 text-center text-xs font-medium text-[#027EB5] bg-white"
                        >
                          {b.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white hover:bg-[#064e46]"
              >
                {editing ? "Save Template" : "Submit Template"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

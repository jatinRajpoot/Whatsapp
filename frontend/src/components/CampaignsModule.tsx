"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Megaphone,
  Plus,
  Send,
  Upload,
  X,
} from "lucide-react";
import { apiRequest, formatListTimestamp, formatTime } from "@/lib/api";
import { Campaign, CampaignLog, Conversation, Template } from "@/types";

interface CampaignsModuleProps {
  templates: Template[];
  conversations: Conversation[];
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function CampaignsModule({
  templates,
  conversations,
  onNotify,
}: CampaignsModuleProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form
  const [name, setName] = useState("");
  const [targetType, setTargetType] = useState<"segment" | "group" | "upload">("segment");
  const [targetValue, setTargetValue] = useState("All Contacts");
  const [templateId, setTemplateId] = useState<number | "">("");
  const [sendMode, setSendMode] = useState<"now" | "schedule">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [uploadedRecipients, setUploadedRecipients] = useState<{ name: string; phone: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Report modal
  const [reportData, setReportData] = useState<{
    campaign: Campaign;
    logs: CampaignLog[];
  } | null>(null);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ campaigns: Campaign[] }>("/api/campaigns");
      setCampaigns(res.campaigns);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
    const firstApproved = templates.find((t) => t.status === "APPROVED");
    if (firstApproved) setTemplateId(firstApproved.id);
  }, []);

  const groups = conversations.filter((c) => c.is_group);
  const approvedTemplates = templates.filter((t) => t.status === "APPROVED");

  const handleUploadRecipients = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiRequest<{ recipients: { name: string; phone: string }[]; count: number }>(
        "/api/campaigns/parse-recipients",
        { method: "POST", body: fd }
      );
      setUploadedRecipients(res.recipients);
      setTargetValue(file.name);
      onNotify("success", `Parsed ${res.count} recipient(s) from ${file.name}`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleCreateCampaign = async () => {
    if (!name.trim()) {
      onNotify("error", "Campaign name is required");
      return;
    }
    if (targetType === "upload" && uploadedRecipients.length === 0) {
      onNotify("error", "Upload a CSV or Excel file with phone numbers");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ campaign: Campaign }>("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          template_id: templateId || null,
          target_type: targetType,
          target_value: targetValue,
          uploaded_recipients: uploadedRecipients,
          send_now: sendMode === "now",
          scheduled_at: sendMode === "schedule" ? scheduledAt : null,
        }),
      });
      setCampaigns((prev) => [res.campaign, ...prev]);
      setCreateOpen(false);
      setName("");
      setUploadedRecipients([]);
      onNotify(
        "success",
        sendMode === "now"
          ? `Campaign "${res.campaign.name}" dispatched`
          : `Campaign "${res.campaign.name}" scheduled`
      );
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openReport = async (camp: Campaign) => {
    try {
      const res = await apiRequest<{ campaign: Campaign; logs: CampaignLog[] }>(
        `/api/campaigns/${camp.id}/logs`
      );
      setReportData(res);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDispatchNow = async (campId: number) => {
    try {
      const res = await apiRequest<{ campaign: Campaign }>(`/api/campaigns/${campId}/send`, {
        method: "POST",
      });
      setCampaigns((prev) => prev.map((c) => (c.id === campId ? res.campaign : c)));
      onNotify("success", `Campaign "${res.campaign.name}" dispatched`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const statusBadge = (status: Campaign["status"]) => {
    const map: Record<string, string> = {
      Completed: "bg-[#E7FCE3] text-[#075E54] border-[#25D366]/30",
      Running: "bg-blue-50 text-blue-700 border-blue-200",
      Scheduled: "bg-amber-50 text-amber-700 border-amber-200",
      Draft: "bg-[#F0F2F5] text-[#54656F] border-[#D1D7DB]",
      Failed: "bg-red-50 text-red-700 border-red-200",
    };
    return map[status] || map.Draft;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">
              Bulk Messaging Campaigns
            </h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Launch template broadcasts to CRM segments, groups, or CSV/Excel lists
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="px-4 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Create Campaign</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="bg-white rounded-xl border border-[#E9EDEF] shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#111B21]">Campaign History</h2>
            <span className="text-xs text-[#667781]">{campaigns.length} campaigns</span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-[#667781]">Loading campaigns...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F9FA] border-b border-[#E9EDEF] text-[11px] font-semibold uppercase tracking-wider text-[#667781]">
                    <th className="py-3 px-4">Campaign</th>
                    <th className="py-3 px-4">Template</th>
                    <th className="py-3 px-4">Audience</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Delivered / Read</th>
                    <th className="py-3 px-4">Failed</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F5] text-sm">
                  {campaigns.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8F9FA] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#111B21]">{c.name}</div>
                        <div className="text-xs text-[#667781]">
                          {c.scheduled_at && c.status === "Scheduled"
                            ? `Scheduled: ${formatListTimestamp(c.scheduled_at)} ${formatTime(c.scheduled_at)}`
                            : `Created ${formatListTimestamp(c.created_at)}`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#54656F]">
                        {c.template_name}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#111B21]">
                        <div>{c.target_value}</div>
                        <div className="text-[#667781]">{c.total_recipients} recipients</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusBadge(
                            c.status
                          )}`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span className="text-[#075E54] font-semibold">
                          {c.delivered_count}
                        </span>{" "}
                        <span className="text-[#667781]">/ {c.read_count} read</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={
                            c.failed_count > 0 ? "text-red-600 font-semibold" : "text-[#667781]"
                          }
                        >
                          {c.failed_count}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        {c.status === "Scheduled" && (
                          <button
                            type="button"
                            onClick={() => handleDispatchNow(c.id)}
                            className="px-2.5 py-1 rounded-md bg-[#25D366] text-white text-xs font-medium hover:bg-[#1ebe5d]"
                          >
                            Send Now
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openReport(c)}
                          className="px-2.5 py-1 rounded-md border border-[#D1D7DB] text-xs font-medium text-[#111B21] hover:bg-[#F0F2F5]"
                        >
                          View Report
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* CREATE CAMPAIGN MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">New WhatsApp Campaign</h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">
                  Campaign Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., January Product Release Announcement"
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">
                  Approved WhatsApp Template
                </label>
                <select
                  value={templateId}
                  onChange={(e) => setTemplateId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                >
                  {approvedTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1.5">
                  Target Audience Source
                </label>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {(
                    [
                      { id: "segment", label: "CRM Segment" },
                      { id: "group", label: "Contact Group" },
                      { id: "upload", label: "Upload CSV / Excel" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTargetType(opt.id)}
                      className={`py-2 px-3 rounded-lg border text-xs font-medium ${
                        targetType === opt.id
                          ? "border-[#075E54] bg-[#E7FCE3]/50 text-[#075E54]"
                          : "border-[#E9EDEF] text-[#54656F]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {targetType === "segment" && (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                  >
                    <option value="All Contacts">All Contacts</option>
                    <option value="VIP">VIP</option>
                    <option value="Enterprise">Enterprise</option>
                    <option value="Customers">Customers</option>
                    <option value="Leads">Leads</option>
                    <option value="Support">Support</option>
                  </select>
                )}

                {targetType === "group" && (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                  >
                    <option value="">Select a group...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={String(g.id)}>
                        {g.group_name} ({g.group_members.length} members)
                      </option>
                    ))}
                  </select>
                )}

                {targetType === "upload" && (
                  <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[#D1D7DB] rounded-lg cursor-pointer hover:border-[#075E54] bg-[#F8F9FA]">
                    <FileSpreadsheet className="w-6 h-6 text-[#075E54] mb-1.5" />
                    <span className="text-xs font-medium text-[#111B21]">
                      Click to upload .csv or .xlsx contact list
                    </span>
                    <span className="text-[11px] text-[#667781] mt-0.5">
                      Columns: Name, Phone
                    </span>
                    <input
                      type="file"
                      accept=".csv,.xlsx"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadRecipients(f);
                      }}
                    />
                    {uploadedRecipients.length > 0 && (
                      <span className="mt-2 px-2.5 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-xs font-semibold">
                        {uploadedRecipients.length} contacts loaded
                      </span>
                    )}
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1.5">
                  Delivery Schedule
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSendMode("now")}
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${
                      sendMode === "now"
                        ? "border-[#075E54] bg-[#E7FCE3]/50 text-[#075E54]"
                        : "border-[#E9EDEF] text-[#54656F]"
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Immediately</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendMode("schedule")}
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${
                      sendMode === "schedule"
                        ? "border-[#075E54] bg-[#E7FCE3]/50 text-[#075E54]"
                        : "border-[#E9EDEF] text-[#54656F]"
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Schedule Date & Time</span>
                  </button>
                </div>
                {sendMode === "schedule" && (
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="mt-2 w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                )}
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
                disabled={submitting}
                onClick={handleCreateCampaign}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white hover:bg-[#064e46] disabled:opacity-60"
              >
                {submitting
                  ? "Processing..."
                  : sendMode === "now"
                  ? "Send Campaign"
                  : "Schedule Campaign"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CAMPAIGN DELIVERY REPORT MODAL */}
      {reportData && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-[#111B21]">
                  {reportData.campaign.name} - Delivery Report
                </h3>
                <p className="text-xs text-[#667781]">
                  Template: {reportData.campaign.template_name}
                </p>
              </div>
              <button type="button" onClick={() => setReportData(null)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-3 p-4 bg-[#F8F9FA] border-b border-[#E9EDEF] text-center">
              <div>
                <div className="text-xs text-[#667781]">Total</div>
                <div className="text-lg font-bold text-[#111B21]">
                  {reportData.campaign.total_recipients}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#667781]">Delivered</div>
                <div className="text-lg font-bold text-[#075E54]">
                  {reportData.campaign.delivered_count}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#667781]">Read</div>
                <div className="text-lg font-bold text-[#027EB5]">
                  {reportData.campaign.read_count}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#667781]">Failed</div>
                <div className="text-lg font-bold text-red-600">
                  {reportData.campaign.failed_count}
                </div>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#F0F2F5]">
              {reportData.logs.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#667781]">
                  No recipient delivery logs recorded yet.
                </div>
              ) : (
                reportData.logs.map((log) => (
                  <div key={log.id} className="px-5 py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-[#111B21]">
                        {log.contact_name || "Recipient"}
                      </div>
                      <div className="text-[#667781]">{log.phone}</div>
                      {log.error_message && (
                        <div className="text-red-600 mt-0.5">{log.error_message}</div>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-medium capitalize ${
                        log.status === "failed"
                          ? "bg-red-50 text-red-700"
                          : log.status === "read"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-[#E7FCE3] text-[#075E54]"
                      }`}
                    >
                      {log.status === "failed" ? (
                        <AlertCircle className="w-3 h-3" />
                      ) : log.status === "read" ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {log.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Appointment, FollowUpMessageLog, FollowUpRule, Patient } from "@/types";

interface FollowUpsModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function FollowUpsModule({ onNotify }: FollowUpsModuleProps) {
  const [tab, setTab] = useState<"rules" | "logs">("rules");
  const [rules, setRules] = useState<FollowUpRule[]>([]);
  const [logs, setLogs] = useState<FollowUpMessageLog[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingReminders, setProcessingReminders] = useState(false);

  const [showSendModal, setShowSendModal] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendForm, setSendForm] = useState({
    patient_id: "",
    appointment_id: "",
    message_type: "first_session_followup",
    use_template: true,
    message_body: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, lRes] = await Promise.all([
        apiRequest<{ rules: FollowUpRule[] }>("/api/followups/rules"),
        apiRequest<{ logs: FollowUpMessageLog[] }>("/api/followups/logs?per_page=50"),
      ]);
      setRules(rRes.rules);
      setLogs(lRes.logs);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
    Promise.all([
      apiRequest<{ patients: Patient[] }>("/api/patients?per_page=100"),
      apiRequest<{ appointments: Appointment[] }>("/api/appointments?per_page=100"),
    ])
      .then(([pRes, aRes]) => {
        setPatients(pRes.patients);
        setAppointments(aRes.appointments);
      })
      .catch(() => {});
  }, [loadData]);

  const handleSaveRule = async (rule: FollowUpRule) => {
    try {
      await apiRequest(`/api/followups/rules/${rule.id}`, {
        method: "PUT",
        body: JSON.stringify(rule),
      });
      onNotify("success", `Updated "${rule.name}"`);
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleProcessReminders = async () => {
    setProcessingReminders(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/followups/process-reminders", {
        method: "POST",
      });
      onNotify("success", res.message);
      setTab("logs");
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setProcessingReminders(false);
    }
  };

  const handleSendManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendForm.patient_id) {
      onNotify("error", "Select a patient first.");
      return;
    }
    setSending(true);
    try {
      await apiRequest("/api/followups/send", {
        method: "POST",
        body: JSON.stringify({
          ...sendForm,
          patient_id: Number(sendForm.patient_id),
          appointment_id: sendForm.appointment_id ? Number(sendForm.appointment_id) : null,
        }),
      });
      onNotify("success", "Follow-up WhatsApp message dispatched.");
      setShowSendModal(false);
      setTab("logs");
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSending(false);
    }
  };

  const handleRetry = async (logId: number) => {
    try {
      await apiRequest(`/api/followups/logs/${logId}/retry`, { method: "POST" });
      onNotify("success", "Retry attempt dispatched.");
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Send className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Follow-up Automation
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Template-compliant WhatsApp welcome, reminders, and post-session follow-ups
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={processingReminders}
            onClick={handleProcessReminders}
            className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{processingReminders ? "Sending..." : "Send Tomorrow Reminders"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSendModal(true)}
            className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send Follow-up</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="inline-flex rounded-lg bg-white p-1 border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setTab("rules")}
              className={`px-3.5 py-1.5 rounded-md font-semibold ${tab === "rules" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              Automation Rules ({rules.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("logs")}
              className={`px-3.5 py-1.5 rounded-md font-semibold ${tab === "logs" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              Delivery History ({logs.length})
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
            <strong>Meta WhatsApp Policy Compliance:</strong> Business-initiated messages outside the 24-hour customer service window automatically use approved WhatsApp Business Cloud API templates configured below.
          </div>

          {tab === "rules" ? (
            <div className="space-y-4">
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading rules...</div>
              ) : (
                rules.map((rule) => (
                  <div key={rule.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{rule.name}</div>
                        <div className="text-[11px] font-mono text-indigo-600">
                          Trigger: {rule.trigger_event}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={rule.is_active}
                          onChange={(e) => {
                            const updated = { ...rule, is_active: e.target.checked };
                            setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
                            handleSaveRule(updated);
                          }}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>{rule.is_active ? "Active" : "Paused"}</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Approved Meta Template Name
                        </label>
                        <input
                          value={rule.template_name}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, template_name: e.target.value } : r))
                            )
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Interval / Delay (Hours)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={rule.delay_hours}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, delay_hours: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Message Body Preview / Variables
                      </label>
                      <textarea
                        rows={2}
                        value={rule.message_body}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) => (r.id === rule.id ? { ...r, message_body: e.target.value } : r))
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleSaveRule(rule)}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        Save Rule
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="px-4 py-3">Recipient</th>
                      <th className="px-4 py-3">Type / Template</th>
                      <th className="px-4 py-3">Message</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {logs.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No follow-up messages logged yet.</td></tr>
                    ) : (
                      logs.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{l.recipient_name || "Patient"}</div>
                            <div className="text-[11px] font-mono text-slate-500">{l.phone}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium capitalize">{l.message_type.replaceAll("_", " ")}</div>
                            <div className="text-[10px] font-mono text-indigo-600">{l.template_name || "text"}</div>
                          </td>
                          <td className="px-4 py-3 max-w-xs truncate text-slate-700" title={l.content}>
                            {l.content}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-500">
                            {l.delivery_mode}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                                l.status === "failed"
                                  ? "bg-red-50 text-red-700"
                                  : l.status === "read"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {l.status}
                            </span>
                            {l.error_message && (
                              <div className="text-[10px] text-red-600 mt-0.5 max-w-[180px] truncate" title={l.error_message}>
                                {l.error_message}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {l.status === "failed" && (
                              <button
                                type="button"
                                onClick={() => handleRetry(l.id)}
                                className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {showSendModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendManual}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Send WhatsApp Follow-up</h2>
              <button type="button" onClick={() => setShowSendModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Patient *</label>
                <select
                  required
                  value={sendForm.patient_id}
                  onChange={(e) => setSendForm({ ...sendForm, patient_id: e.target.value, appointment_id: "" })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Message Type</label>
                <select
                  value={sendForm.message_type}
                  onChange={(e) => setSendForm({ ...sendForm, message_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="welcome">Welcome Message</option>
                  <option value="confirmation">Appointment Confirmation</option>
                  <option value="reminder">Appointment Reminder</option>
                  <option value="first_session_followup">First Therapy Session Follow-up</option>
                </select>
              </div>
              {sendForm.patient_id && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Link Appointment (Optional)</label>
                  <select
                    value={sendForm.appointment_id}
                    onChange={(e) => setSendForm({ ...sendForm, appointment_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">None</option>
                    {appointments
                      .filter((a) => String(a.patient_id) === sendForm.patient_id)
                      .map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.appointment_date} {a.start_time} — {a.service_name} ({a.teacher_names})
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Custom Message Override (Optional)</label>
                <textarea
                  rows={3}
                  value={sendForm.message_body}
                  onChange={(e) => setSendForm({ ...sendForm, message_body: e.target.value })}
                  placeholder="Leave blank to use configured template body..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowSendModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {sending ? "Sending..." : "Send Template Message"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

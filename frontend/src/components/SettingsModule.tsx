"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  UserCheck,
  Webhook,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { ClinicSettings, IntegrationSettings, TeamMember } from "@/types";
import { Avatar } from "./WhatsAppIcons";

interface SettingsModuleProps {
  settings: IntegrationSettings | null;
  onSettingsUpdated: (next: IntegrationSettings) => void;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
  onLogout?: () => void;
}

const ROLE_PERMISSIONS: Record<string, string[]> = {
  Admin: ["Full Clinic & API Settings", "Manage Teachers & Checklist Items", "Manage Team & RBAC", "Patients, Slots & Payments", "WhatsApp Suite"],
  Receptionist: ["Enquiries & Patient Registration", "Slot Booking & Teacher Assignment", "Payments & PDF Slips", "Daily Checklist & Follow-ups", "WhatsApp Inbox"],
  "Teacher/Therapist": ["View Assigned Appointments", "Update Attendance & Session Notes", "View Patient Profiles", "View Feedback Summary"],
  Manager: ["Automations & Campaigns", "Templates & Analytics", "Enquiries & Follow-ups", "Chat Inbox"],
  Agent: ["Chat Inbox", "Manage Contacts", "Insert Approved Templates"],
  Viewer: ["Read-Only View", "View Analytics Reports"],
};

export function SettingsModule({
  settings,
  onSettingsUpdated,
  onNotify,
  onLogout,
}: SettingsModuleProps) {
  const [tab, setTab] = useState<"clinic" | "api" | "profile" | "team">("clinic");
  const [clinicForm, setClinicForm] = useState<ClinicSettings>({
    clinic_name: "",
    clinic_address: "",
    clinic_phone: "",
    clinic_email: "",
    clinic_reg_number: "",
    currency: "INR",
    receipt_prefix: "RCP",
    patient_id_prefix: "PAT",
    auto_create_patient_account: true,
    send_welcome_whatsapp: true,
    send_appointment_confirmation: true,
    send_payment_receipt_whatsapp: false,
    reminder_hours_before: 24,
    followup_delay_hours: 24,
    feedback_delay_hours: 2,
    welcome_template_name: "clinic_patient_welcome",
    appointment_template_name: "clinic_appointment_confirm",
    reminder_template_name: "clinic_appointment_reminder",
    followup_template_name: "clinic_first_session_followup",
    feedback_template_name: "clinic_feedback_request",
    payment_template_name: "clinic_payment_receipt",
    public_app_url: "http://localhost:3000",
  });
  const [savingClinic, setSavingClinic] = useState(false);
  const [form, setForm] = useState<IntegrationSettings>({
    business_name: "",
    profile_status: "",
    profile_email: "",
    phone_number_display: "",
    phone_number_id: "",
    waba_id: "",
    api_version: "v20.0",
    webhook_url: "",
    has_webhook_verify_token: false,
    webhook_verify_token_masked: "",
    has_access_token: false,
    access_token_masked: "",
    connection_status: "Connected",
    business_hours_enabled: true,
    business_hours_start: "09:00",
    business_hours_end: "18:00",
    away_message_enabled: true,
  });

  // Write-only token inputs (never pre-populated with secrets)
  const [newAccessToken, setNewAccessToken] = useState("");
  const [newVerifyToken, setNewVerifyToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  // Team & RBAC
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<TeamMember["role"]>("Agent");

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  useEffect(() => {
    apiRequest<{ members: TeamMember[] }>("/api/team")
      .then((res) => setTeam(res.members))
      .catch(() => {});
    apiRequest<{ settings: ClinicSettings }>("/api/clinic/settings")
      .then((res) => setClinicForm(res.settings))
      .catch(() => {});
  }, []);

  const handleSaveClinicSettings = async () => {
    setSavingClinic(true);
    try {
      const res = await apiRequest<{ settings: ClinicSettings }>("/api/clinic/settings", {
        method: "PUT",
        body: JSON.stringify(clinicForm),
      });
      setClinicForm(res.settings);
      onNotify("success", "Clinic & patient automation settings saved");
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSavingClinic(false);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        business_name: form.business_name,
        profile_status: form.profile_status,
        profile_email: form.profile_email,
        phone_number_display: form.phone_number_display,
        phone_number_id: form.phone_number_id,
        waba_id: form.waba_id,
        api_version: form.api_version,
        webhook_url: form.webhook_url,
        business_hours_enabled: form.business_hours_enabled,
        business_hours_start: form.business_hours_start,
        business_hours_end: form.business_hours_end,
        away_message_enabled: form.away_message_enabled,
        notification_sound: form.notification_sound ?? true,
        desktop_notifications: form.desktop_notifications ?? true,
        email_alerts: form.email_alerts ?? false,
      };
      if (newAccessToken.trim()) payload.access_token = newAccessToken.trim();
      if (newVerifyToken.trim()) payload.webhook_verify_token = newVerifyToken.trim();

      const res = await apiRequest<{ settings: IntegrationSettings }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      onSettingsUpdated(res.settings);
      setForm(res.settings);
      setNewAccessToken("");
      setNewVerifyToken("");
      onNotify("success", "Settings saved securely");
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await apiRequest<{
        result: { ok: boolean; status: string; message: string };
        settings: IntegrationSettings;
      }>("/api/settings/test-connection", { method: "POST" });
      onSettingsUpdated(res.settings);
      setForm(res.settings);
      onNotify(res.result.ok ? "success" : "error", res.result.message);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setTesting(false);
    }
  };

  const handleAddMember = async () => {
    if (!memberName.trim() || !memberEmail.trim()) {
      onNotify("error", "Name and email are required");
      return;
    }
    try {
      const res = await apiRequest<{ member: TeamMember }>("/api/team", {
        method: "POST",
        body: JSON.stringify({
          name: memberName.trim(),
          email: memberEmail.trim(),
          role: memberRole,
        }),
      });
      setTeam((prev) => [...prev, res.member]);
      setMemberName("");
      setMemberEmail("");
      onNotify("success", `Added ${res.member.name} as ${res.member.role}`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleRoleChange = async (member: TeamMember, nextRole: TeamMember["role"]) => {
    try {
      const res = await apiRequest<{ member: TeamMember }>(`/api/team/${member.id}`, {
        method: "PUT",
        body: JSON.stringify({ role: nextRole }),
      });
      setTeam((prev) => prev.map((m) => (m.id === member.id ? res.member : m)));
      onNotify("success", `Updated ${member.name}'s role to ${nextRole}`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleRemoveMember = async (id: number) => {
    try {
      await apiRequest(`/api/team/${id}`, { method: "DELETE" });
      setTeam((prev) => prev.filter((m) => m.id !== id));
      onNotify("info", "Team member removed");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">
              Settings & Meta Cloud Integration
            </h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Configure WhatsApp Business API credentials, webhooks, profile, and RBAC team roles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#F0F2F5] p-1 border border-[#E9EDEF]">
            {(
              [
                { id: "clinic", label: "Clinic & Patients" },
                { id: "api", label: "WhatsApp API" },
                { id: "profile", label: "Profile & Hours" },
                { id: "team", label: "Team & RBAC" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  tab === t.id ? "bg-white text-[#075E54] shadow-sm" : "text-[#667781]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {tab === "clinic" && (
            <div className="space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Clinic Profile & Receipt Header
                  </h2>
                  <p className="text-xs text-slate-500">
                    Printed on generated PDF payment slips and referenced in automated WhatsApp messages.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Clinic Name</label>
                    <input
                      type="text"
                      value={clinicForm.clinic_name}
                      onChange={(e) => setClinicForm({ ...clinicForm, clinic_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Registration / GST No.</label>
                    <input
                      type="text"
                      value={clinicForm.clinic_reg_number}
                      onChange={(e) => setClinicForm({ ...clinicForm, clinic_reg_number: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Clinic Phone</label>
                    <input
                      type="text"
                      value={clinicForm.clinic_phone}
                      onChange={(e) => setClinicForm({ ...clinicForm, clinic_phone: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Clinic Email</label>
                    <input
                      type="email"
                      value={clinicForm.clinic_email}
                      onChange={(e) => setClinicForm({ ...clinicForm, clinic_email: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Clinic Address</label>
                    <input
                      type="text"
                      value={clinicForm.clinic_address}
                      onChange={(e) => setClinicForm({ ...clinicForm, clinic_address: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Currency Code</label>
                    <input
                      type="text"
                      value={clinicForm.currency}
                      onChange={(e) => setClinicForm({ ...clinicForm, currency: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Receipt Prefix / Patient ID Prefix</label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={clinicForm.receipt_prefix}
                        onChange={(e) => setClinicForm({ ...clinicForm, receipt_prefix: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                        placeholder="RCP"
                      />
                      <input
                        type="text"
                        value={clinicForm.patient_id_prefix}
                        onChange={(e) => setClinicForm({ ...clinicForm, patient_id_prefix: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                        placeholder="PAT"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Public App URL (for Feedback Links)</label>
                    <input
                      type="text"
                      value={clinicForm.public_app_url}
                      onChange={(e) => setClinicForm({ ...clinicForm, public_app_url: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Automatic vs Manual Patient Account Creation
                  </h2>
                  <p className="text-xs text-slate-500">
                    Control whether converting an enquiry automatically creates a unique patient account and sends WhatsApp notifications.
                  </p>
                </div>
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-slate-900">Enable Automatic Patient Account Creation</div>
                      <div className="text-xs text-slate-500">Automatically generates Patient ID on enquiry conversion and blocks duplicates by phone number.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={clinicForm.auto_create_patient_account}
                      onChange={(e) => setClinicForm({ ...clinicForm, auto_create_patient_account: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-slate-900">Send Welcome WhatsApp Template on Registration</div>
                      <div className="text-xs text-slate-500">Uses official approved template for business-initiated messages.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={clinicForm.send_welcome_whatsapp}
                      onChange={(e) => setClinicForm({ ...clinicForm, send_welcome_whatsapp: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-slate-900">Send Appointment Confirmation on Slot Booking</div>
                      <div className="text-xs text-slate-500">Includes child name, date, time, service, and assigned therapist names.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={clinicForm.send_appointment_confirmation}
                      onChange={(e) => setClinicForm({ ...clinicForm, send_appointment_confirmation: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-slate-900">Send WhatsApp Receipt Notification After Payment</div>
                      <div className="text-xs text-slate-500">Notifies parent/guardian with receipt number when payment is marked Paid.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={clinicForm.send_payment_receipt_whatsapp}
                      onChange={(e) => setClinicForm({ ...clinicForm, send_payment_receipt_whatsapp: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Reminder Before (Hours)</label>
                    <input
                      type="number"
                      min={1}
                      value={clinicForm.reminder_hours_before}
                      onChange={(e) => setClinicForm({ ...clinicForm, reminder_hours_before: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">First Session Follow-up (Hours)</label>
                    <input
                      type="number"
                      min={1}
                      value={clinicForm.followup_delay_hours}
                      onChange={(e) => setClinicForm({ ...clinicForm, followup_delay_hours: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Feedback Request Delay (Hours)</label>
                    <input
                      type="number"
                      min={0}
                      value={clinicForm.feedback_delay_hours}
                      onChange={(e) => setClinicForm({ ...clinicForm, feedback_delay_hours: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={savingClinic}
                    onClick={handleSaveClinicSettings}
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingClinic ? "Saving..." : "Save Clinic Settings"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "api" && (
            <>
              {/* Connection Status Banner */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      form.connection_status === "Connected"
                        ? "bg-[#E7FCE3] text-[#075E54]"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#111B21]">
                      Meta WhatsApp Cloud API Status:{" "}
                      <span
                        className={
                          form.connection_status === "Connected"
                            ? "text-[#075E54]"
                            : "text-amber-700"
                        }
                      >
                        {form.connection_status}
                      </span>
                    </div>
                    <div className="text-xs text-[#667781]">
                      Business Number: {form.phone_number_display} • Graph API {form.api_version}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTestConnection}
                  className="px-4 py-2 rounded-lg border border-[#075E54] text-[#075E54] hover:bg-[#E7FCE3]/50 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`} />
                  <span>{testing ? "Verifying..." : "Test Connection"}</span>
                </button>
              </div>

              {/* Meta App (.env) Configuration Status */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#111B21]">
                      Meta App & Business Portfolio (.env)
                    </div>
                    <div className="text-xs text-[#667781]">
                      Loaded securely on backend from <code>backend/.env</code> (App Secret is never sent to browser).
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiRequest<{ ok: boolean; message: string }>(
                          "/api/meta/verify-app",
                          { method: "POST" }
                        );
                        onNotify(res.ok ? "success" : "error", res.message);
                      } catch (err: any) {
                        onNotify("error", err.message);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold"
                  >
                    Verify Meta App with Graph API
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                  <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E9EDEF]">
                    <div className="text-[#667781]">Meta App ID</div>
                    <div className="font-mono font-semibold text-[#111B21] mt-0.5">
                      {form.meta_app_id || "Not configured"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E9EDEF]">
                    <div className="text-[#667781]">Meta Business ID</div>
                    <div className="font-mono font-semibold text-[#111B21] mt-0.5">
                      {form.meta_business_id || "Not configured"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E9EDEF]">
                    <div className="text-[#667781]">Meta App Secret</div>
                    <div className="font-mono font-semibold text-[#111B21] mt-0.5">
                      {form.has_meta_app_secret
                        ? form.meta_app_secret_masked
                        : "Not configured"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Meta Business Account Credentials */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21]">
                  <KeyRound className="w-4 h-4 text-[#075E54]" />
                  <span>Meta Business Account & Token Configuration</span>
                </div>
                <p className="text-xs text-[#667781]">
                  Access tokens are stored exclusively on the backend server and never returned in plaintext to the browser.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Phone Number ID
                    </label>
                    <input
                      type="text"
                      value={form.phone_number_id}
                      onChange={(e) => setForm({ ...form, phone_number_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      WhatsApp Business Account ID (WABA ID)
                    </label>
                    <input
                      type="text"
                      value={form.waba_id}
                      onChange={(e) => setForm({ ...form, waba_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Permanent System User Access Token
                    </label>
                    <input
                      type="password"
                      value={newAccessToken}
                      onChange={(e) => setNewAccessToken(e.target.value)}
                      placeholder={
                        form.has_access_token
                          ? `Configured (${form.access_token_masked}) - enter new token to rotate`
                          : "Enter Meta Graph API Bearer token"
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Graph API Version
                    </label>
                    <select
                      value={form.api_version}
                      onChange={(e) => setForm({ ...form, api_version: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                    >
                      <option value="v20.0">v20.0</option>
                      <option value="v19.0">v19.0</option>
                      <option value="v18.0">v18.0</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Webhook Configuration */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21]">
                  <Webhook className="w-4 h-4 text-[#075E54]" />
                  <span>Webhook Configuration</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Callback URL
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={form.webhook_url}
                        onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
                        className="flex-1 px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(form.webhook_url);
                          onNotify("info", "Webhook URL copied");
                        }}
                        className="p-2 rounded-lg border border-[#D1D7DB] hover:bg-[#F0F2F5]"
                        title="Copy URL"
                      >
                        <Copy className="w-4 h-4 text-[#54656F]" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">
                      Webhook Verify Token
                    </label>
                    <input
                      type="password"
                      value={newVerifyToken}
                      onChange={(e) => setNewVerifyToken(e.target.value)}
                      placeholder={
                        form.has_webhook_verify_token
                          ? `Configured (${form.webhook_verify_token_masked})`
                          : "Enter verify token"
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveSettings}
                    className="px-5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save API Configuration"}
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === "profile" && (
            <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21]">
                <UserCheck className="w-4 h-4 text-[#075E54]" />
                <span>Business Profile & Operating Hours</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    Verified Business Name
                  </label>
                  <input
                    type="text"
                    value={form.business_name}
                    onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    Display Phone Number
                  </label>
                  <input
                    type="text"
                    value={form.phone_number_display}
                    onChange={(e) => setForm({ ...form, phone_number_display: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    WhatsApp Profile Status
                  </label>
                  <input
                    type="text"
                    value={form.profile_status}
                    onChange={(e) => setForm({ ...form, profile_status: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                    Support Email
                  </label>
                  <input
                    type="email"
                    value={form.profile_email}
                    onChange={(e) => setForm({ ...form, profile_email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#F0F2F5] space-y-3">
                <label className="flex items-center gap-2.5 text-sm text-[#111B21] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.business_hours_enabled}
                    onChange={(e) =>
                      setForm({ ...form, business_hours_enabled: e.target.checked })
                    }
                    className="rounded border-[#D1D7DB] text-[#075E54]"
                  />
                  <span>Enable Business Hours & Automated Away Replies</span>
                </label>
                <div className="grid grid-cols-2 gap-4 max-w-sm">
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">Opens</label>
                    <input
                      type="time"
                      value={form.business_hours_start}
                      onChange={(e) => setForm({ ...form, business_hours_start: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] mb-1">Closes</label>
                    <input
                      type="time"
                      value={form.business_hours_end}
                      onChange={(e) => setForm({ ...form, business_hours_end: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F0F2F5] space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#667781]">
                  Notification Settings
                </div>
                <label className="flex items-center gap-2.5 text-sm text-[#111B21] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notification_sound ?? true}
                    onChange={(e) => setForm({ ...form, notification_sound: e.target.checked })}
                    className="rounded border-[#D1D7DB] text-[#075E54]"
                  />
                  <span>Play sound for incoming WhatsApp messages</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#111B21] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.desktop_notifications ?? true}
                    onChange={(e) => setForm({ ...form, desktop_notifications: e.target.checked })}
                    className="rounded border-[#D1D7DB] text-[#075E54]"
                  />
                  <span>Show browser desktop notifications</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#111B21] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.email_alerts ?? false}
                    onChange={(e) => setForm({ ...form, email_alerts: e.target.checked })}
                    className="rounded border-[#D1D7DB] text-[#075E54]"
                  />
                  <span>Email digest for failed campaign deliveries</span>
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSettings}
                  className="px-5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold"
                >
                  Save Profile Settings
                </button>
              </div>
            </div>
          )}

          {tab === "team" && (
            <div className="space-y-6">
              {/* Invite / Add Team Member */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] mb-3">
                  <Shield className="w-4 h-4 text-[#075E54]" />
                  <span>Team Management & Role-Based Access Control (RBAC)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Full Name"
                    className="px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                  <input
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="Work Email"
                    className="px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                  />
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as TeamMember["role"])}
                    className="px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Receptionist">Receptionist</option>
                    <option value="Teacher/Therapist">Teacher/Therapist</option>
                    <option value="Manager">Manager</option>
                    <option value="Agent">Agent</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddMember}
                    className="px-4 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Member</span>
                  </button>
                </div>

                <div className="mt-5 divide-y divide-[#F0F2F5]">
                  {team.map((m) => (
                    <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={m.name} color={m.avatar_color} size="sm" />
                        <div>
                          <div className="text-sm font-medium text-[#111B21]">{m.name}</div>
                          <div className="text-xs text-[#667781]">{m.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={m.role}
                          onChange={(e) =>
                            handleRoleChange(m, e.target.value as TeamMember["role"])
                          }
                          className="px-2.5 py-1 rounded-md border border-[#D1D7DB] text-xs font-medium bg-white"
                        >
                          <option value="Admin">Admin</option>
                          <option value="Receptionist">Receptionist</option>
                          <option value="Teacher/Therapist">Teacher/Therapist</option>
                          <option value="Manager">Manager</option>
                          <option value="Agent">Agent</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.id)}
                          className="p-1.5 rounded-md text-[#667781] hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RBAC Permissions Matrix */}
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-[#111B21] mb-3">
                  Role Permission Reference
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {Object.entries(ROLE_PERMISSIONS).map(([role, perms]) => (
                    <div key={role} className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E9EDEF]">
                      <div className="text-xs font-bold text-[#075E54] uppercase mb-2">{role}</div>
                      <ul className="space-y-1 text-[11px] text-[#54656F]">
                        {perms.map((p) => (
                          <li key={p}>• {p}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

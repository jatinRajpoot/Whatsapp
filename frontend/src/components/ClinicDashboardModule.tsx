"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  RefreshCw,
  Star,
  Stethoscope,
  Users,
} from "lucide-react";
import { apiRequest, formatCurrency } from "@/lib/api";
import { Appointment, FollowUpMessageLog, NavSection, PatientEnquiry } from "@/types";

interface ClinicDashboardProps {
  onNavigate: (section: NavSection) => void;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

interface DashboardPayload {
  today: string;
  tomorrow: string;
  currency: string;
  auto_create_patient_account: boolean;
  kpis: {
    total_patients: number;
    today_appointments: number;
    tomorrow_appointments: number;
    cancelled_rescheduled_today: number;
    new_enquiries: number;
    total_enquiries: number;
    active_teachers: number;
    pending_payments_count: number;
    pending_amount: number;
    revenue_collected: number;
    checklist_completed: number;
    checklist_total: number;
    checklist_percentage: number;
    feedback_count: number;
    average_rating: number;
    payment_slips_count: number;
  };
  today_schedule: Appointment[];
  tomorrow_schedule: Appointment[];
  recent_enquiries: PatientEnquiry[];
  recent_followups: FollowUpMessageLog[];
}

const STATUS_BADGE: Record<string, string> = {
  Confirmed: "bg-blue-50 text-blue-700 border-blue-200",
  Scheduled: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Cancelled: "bg-red-50 text-red-700 border-red-200",
  Rescheduled: "bg-amber-50 text-amber-700 border-amber-200",
  "No-Show": "bg-slate-100 text-slate-600 border-slate-200",
};

export function ClinicDashboardModule({ onNavigate, onNotify }: ClinicDashboardProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardPayload>("/api/clinic/dashboard");
      setData(res);
    } catch (err: any) {
      onNotify("error", err.message || "Failed to load clinic dashboard");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading healthcare dashboard...
      </div>
    );
  }

  const k = data?.kpis;
  const currency = data?.currency || "INR";

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <LayoutDashboard className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900">
              Reception & Clinic Dashboard
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Real-time overview for {data?.today || "today"} — Auto Patient Creation:{" "}
              <span className={data?.auto_create_patient_account ? "text-emerald-600 font-semibold" : "text-amber-600 font-semibold"}>
                {data?.auto_create_patient_account ? "Enabled" : "Manual Only"}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Primary KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate("appointments")}
              className="text-left bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-blue-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Today&apos;s Appointments</span>
                <CalendarClock className="w-4 h-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{k?.today_appointments ?? 0}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {k?.tomorrow_appointments ?? 0} tomorrow • {k?.cancelled_rescheduled_today ?? 0} cancelled/resch.
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("enquiries")}
              className="text-left bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-indigo-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Open Enquiries</span>
                <ClipboardList className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{k?.new_enquiries ?? 0}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {k?.total_enquiries ?? 0} total enquiries logged
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("payments")}
              className="text-left bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-emerald-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Collected Revenue</span>
                <CreditCard className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 truncate">
                {formatCurrency(k?.revenue_collected ?? 0, currency)}
              </div>
              <div className="mt-1 text-[11px] text-amber-600 font-medium">
                {k?.pending_payments_count ?? 0} pending ({formatCurrency(k?.pending_amount ?? 0, currency)})
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("checklist")}
              className="text-left bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-purple-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Daily Checklist</span>
                <CheckSquare className="w-4 h-4 text-purple-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{k?.checklist_percentage ?? 0}%</div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all"
                  style={{ width: `${k?.checklist_percentage ?? 0}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {k?.checklist_completed ?? 0} of {k?.checklist_total ?? 0} tasks done
              </div>
            </button>
          </div>

          {/* Secondary Metric Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate("patients")}
              className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between hover:border-blue-300"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="text-xs text-slate-500">Active Patients</div>
                  <div className="text-lg font-bold text-slate-900">{k?.total_patients ?? 0}</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("teachers")}
              className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between hover:border-indigo-300"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="text-xs text-slate-500">Active Therapists</div>
                  <div className="text-lg font-bold text-slate-900">{k?.active_teachers ?? 0}</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("feedback")}
              className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between hover:border-purple-300"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Star className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="text-xs text-slate-500">Average Feedback</div>
                  <div className="text-lg font-bold text-slate-900">
                    {k?.average_rating ? `${k.average_rating} / 5` : "No reviews"}
                  </div>
                </div>
              </div>
              <span className="text-xs text-slate-500">{k?.feedback_count ?? 0} reviews</span>
            </button>
          </div>

          {/* Today's Appointments Table (with assigned Teacher Names!) */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Today&apos;s Therapy Schedule ({data?.today})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live slots showing assigned teachers/therapists and attendance
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("appointments")}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Manage Slots
                </button>
              </div>
              {(!data?.today_schedule || data.today_schedule.length === 0) ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No appointments scheduled for today.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5">Time</th>
                        <th className="px-4 py-2.5">Patient</th>
                        <th className="px-4 py-2.5">Service</th>
                        <th className="px-4 py-2.5">Assigned Therapist(s)</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.today_schedule.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                            {a.start_time} - {a.end_time}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{a.patient_name}</div>
                            <div className="text-[11px] text-slate-500">{a.patient_code}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">{a.service_name}</td>
                          <td className="px-4 py-3">
                            {a.teacher_names ? (
                              <div className="flex flex-wrap gap-1">
                                {a.teachers.map((t) => (
                                  <span
                                    key={t.id}
                                    className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-[11px] font-medium"
                                  >
                                    {t.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-600 text-[11px]">
                                <AlertCircle className="w-3 h-3" /> Unassigned
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                STATUS_BADGE[a.status] || "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {a.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Right Column: Recent Enquiries & Follow-ups */}
            <div className="space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Recent Enquiries</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("enquiries")}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    View All
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(data?.recent_enquiries || []).map((e) => (
                    <div key={e.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{e.patient_name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {e.required_service || "General"} • {e.enquiry_source}
                        </div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {e.status}
                      </span>
                    </div>
                  ))}
                  {(!data?.recent_enquiries || data.recent_enquiries.length === 0) && (
                    <div className="p-4 text-xs text-slate-500 text-center">No enquiries yet.</div>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Recent WhatsApp Logs</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("followups")}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Automation
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(data?.recent_followups || []).map((l) => (
                    <div key={l.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{l.recipient_name || l.phone}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {l.message_type.replaceAll("_", " ")} • {l.delivery_mode}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                          l.status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {l.status}
                      </span>
                    </div>
                  ))}
                  {(!data?.recent_followups || data.recent_followups.length === 0) && (
                    <div className="p-4 text-xs text-slate-500 text-center">No automated messages logged.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

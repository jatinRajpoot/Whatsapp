"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  History,
  Plus,
  Search,
  UserCog,
  X,
} from "lucide-react";
import { apiRequest, getTodayISO } from "@/lib/api";
import { Appointment, Patient, Teacher, TherapyService } from "@/types";

interface AppointmentsModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

const STATUS_OPTIONS = ["Scheduled", "Confirmed", "Completed", "Cancelled", "Rescheduled", "No-Show"] as const;

const STATUS_BADGE: Record<string, string> = {
  Confirmed: "bg-blue-50 text-blue-700 border-blue-200",
  Scheduled: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Cancelled: "bg-red-50 text-red-700 border-red-200",
  Rescheduled: "bg-amber-50 text-amber-700 border-amber-200",
  "No-Show": "bg-slate-100 text-slate-600 border-slate-200",
};

export function AppointmentsModule({ onNotify }: AppointmentsModuleProps) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [services, setServices] = useState<TherapyService[]>([]);
  const [allTeachers, setAllTeachers] = useState<Teacher[]>([]);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [loading, setLoading] = useState(true);

  // Slot booking modal state
  const [showBookModal, setShowBookModal] = useState(false);
  const [booking, setBooking] = useState(false);
  const [bookForm, setBookForm] = useState({
    patient_id: "",
    service_name: "",
    appointment_date: getTodayISO(),
    start_time: "10:00",
    duration_minutes: 45,
    teacher_ids: [] as number[],
    notes: "",
    is_first_session: false,
    send_confirmation: true,
  });

  // Live available teacher fetch for slot booking dropdown (Fixes Feature 7)
  const [availTeachers, setAvailTeachers] = useState<Teacher[]>([]);
  const [unavailTeachers, setUnavailTeachers] = useState<Teacher[]>([]);
  const [availMessage, setAvailMessage] = useState("");
  const [loadingAvail, setLoadingAvail] = useState(false);

  // Appointment detail / reassign teacher modal
  const [activeAppt, setActiveAppt] = useState<Appointment | null>(null);
  const [reassignIds, setReassignIds] = useState<number[]>([]);
  const [reassignAvail, setReassignAvail] = useState<Teacher[]>([]);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ per_page: "50" });
      if (search.trim()) params.set("q", search.trim());
      if (dateFilter) params.set("date", dateFilter);
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (teacherFilter) params.set("teacher_id", teacherFilter);
      const res = await apiRequest<{ appointments: Appointment[] }>(`/api/appointments?${params.toString()}`);
      setAppointments(res.appointments);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [search, dateFilter, statusFilter, teacherFilter, onNotify]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  useEffect(() => {
    Promise.all([
      apiRequest<{ patients: Patient[] }>("/api/patients?per_page=100"),
      apiRequest<{ services: TherapyService[] }>("/api/clinic/services?active_only=true"),
      apiRequest<{ teachers: Teacher[] }>("/api/teachers?active_only=true"),
    ])
      .then(([pRes, sRes, tRes]) => {
        setPatients(pRes.patients);
        setServices(sRes.services);
        setAllTeachers(tRes.teachers);
        if (sRes.services[0]) {
          setBookForm((prev) => ({
            ...prev,
            service_name: prev.service_name || sRes.services[0].name,
            duration_minutes: sRes.services[0].duration_minutes || 45,
          }));
        }
      })
      .catch(() => {});
  }, []);

  // Fetch available teachers whenever service, date, start_time, or duration changes in the booking modal
  const fetchAvailableForBooking = useCallback(async () => {
    if (!showBookModal) return;
    setLoadingAvail(true);
    try {
      const params = new URLSearchParams({
        date: bookForm.appointment_date,
        start_time: bookForm.start_time,
        duration: String(bookForm.duration_minutes || 45),
      });
      if (bookForm.service_name) params.set("service", bookForm.service_name);
      const res = await apiRequest<{
        teachers: Teacher[];
        unavailable: Teacher[];
        message: string;
      }>(`/api/teachers/available?${params.toString()}`);
      setAvailTeachers(res.teachers || []);
      setUnavailTeachers(res.unavailable || []);
      setAvailMessage(res.message || "");
      // Prune any selected teacher ID that became unavailable
      setBookForm((prev) => ({
        ...prev,
        teacher_ids: prev.teacher_ids.filter((id) =>
          (res.teachers || []).some((t) => t.id === id)
        ),
      }));
    } catch (err: any) {
      setAvailTeachers([]);
      setAvailMessage(err.message || "Unable to fetch available teachers.");
    } finally {
      setLoadingAvail(false);
    }
  }, [
    showBookModal,
    bookForm.appointment_date,
    bookForm.start_time,
    bookForm.duration_minutes,
    bookForm.service_name,
  ]);

  useEffect(() => {
    fetchAvailableForBooking();
  }, [fetchAvailableForBooking]);

  const toggleBookingTeacher = (tid: number) => {
    setBookForm((prev) => ({
      ...prev,
      teacher_ids: prev.teacher_ids.includes(tid)
        ? prev.teacher_ids.filter((id) => id !== tid)
        : [...prev.teacher_ids, tid],
    }));
  };

  const handleBookSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookForm.patient_id) {
      onNotify("error", "Please select a patient.");
      return;
    }
    if (bookForm.teacher_ids.length === 0) {
      onNotify("error", "Please assign at least one available teacher/therapist.");
      return;
    }
    setBooking(true);
    try {
      await apiRequest("/api/appointments", {
        method: "POST",
        body: JSON.stringify({
          ...bookForm,
          patient_id: Number(bookForm.patient_id),
        }),
      });
      onNotify("success", "Therapy slot booked and teacher(s) assigned.");
      setShowBookModal(false);
      setBookForm((prev) => ({ ...prev, patient_id: "", teacher_ids: [], notes: "" }));
      loadAppointments();
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setBooking(false);
    }
  };

  const handleQuickUpdate = async (appt: Appointment, patch: Record<string, any>) => {
    try {
      await apiRequest(`/api/appointments/${appt.id}`, {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      onNotify("success", `Updated ${appt.appointment_code}`);
      loadAppointments();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const openManageTeachers = async (appt: Appointment) => {
    try {
      const [detRes, avRes] = await Promise.all([
        apiRequest<{ appointment: Appointment }>(`/api/appointments/${appt.id}`),
        apiRequest<{ teachers: Teacher[] }>(
          `/api/teachers/available?date=${encodeURIComponent(appt.appointment_date)}&start_time=${encodeURIComponent(
            appt.start_time
          )}&end_time=${encodeURIComponent(appt.end_time)}&service=${encodeURIComponent(
            appt.service_name
          )}&exclude_appointment_id=${appt.id}`
        ),
      ]);
      setActiveAppt(detRes.appointment);
      setReassignIds(detRes.appointment.teacher_ids || []);
      setReassignAvail(avRes.teachers || []);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleSaveReassign = async () => {
    if (!activeAppt) return;
    if (reassignIds.length === 0) {
      onNotify("error", "Keep at least one therapist assigned to the slot.");
      return;
    }
    try {
      const res = await apiRequest<{ appointment: Appointment }>(
        `/api/appointments/${activeAppt.id}/teachers`,
        {
          method: "PUT",
          body: JSON.stringify({ teacher_ids: reassignIds, notes: "Updated via slot booking manager" }),
        }
      );
      setActiveAppt(res.appointment);
      onNotify("success", "Teacher assignment updated and logged.");
      loadAppointments();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Appointment & Slot Booking
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Real-time therapist availability filtering, multi-teacher assignment, and double-booking prevention
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowBookModal(true)}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Book Slot</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Filters */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search patient, therapist, service..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-indigo-500"
              />
            </div>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
            >
              <option value="All">All Statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All Teachers / Therapists</option>
              {allTeachers.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Appointments Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Slot / Date</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Assigned Teacher(s) / Therapist(s)</th>
                    <th className="px-4 py-3">Attendance</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Loading appointments...
                      </td>
                    </tr>
                  ) : appointments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No slots found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    appointments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">
                            {a.appointment_date}
                          </div>
                          <div className="text-[11px] font-mono text-indigo-600">
                            {a.start_time} - {a.end_time}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{a.patient_name}</div>
                          <div className="text-[11px] text-slate-500">{a.patient_code}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{a.service_name}</div>
                          {a.is_first_session && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-semibold">
                              First Session
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {a.teachers && a.teachers.length > 0 ? (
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
                            <span className="text-amber-600 text-[11px] font-medium">No teacher assigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={a.attendance_status}
                            onChange={(e) => handleQuickUpdate(a, { attendance_status: e.target.value })}
                            className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px]"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Present">Present</option>
                            <option value="Absent">Absent</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={a.status}
                            onChange={(e) => handleQuickUpdate(a, { status: e.target.value })}
                            className={`px-2 py-1 rounded-full border text-[11px] font-semibold ${
                              STATUS_BADGE[a.status] || "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openManageTeachers(a)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <UserCog className="w-3.5 h-3.5" />
                            <span>Teachers & History</span>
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
      </div>

      {/* Book Slot Modal with Live Teacher Availability */}
      {showBookModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleBookSlot}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">Book Child Therapy Slot</h2>
              <button type="button" onClick={() => setShowBookModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Select Patient *</label>
                  <select
                    required
                    value={bookForm.patient_id}
                    onChange={(e) => setBookForm({ ...bookForm, patient_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Choose patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name} ({p.patient_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Therapy Service *</label>
                  <select
                    required
                    value={bookForm.service_name}
                    onChange={(e) => {
                      const svc = services.find((s) => s.name === e.target.value);
                      setBookForm({
                        ...bookForm,
                        service_name: e.target.value,
                        duration_minutes: svc?.duration_minutes || 45,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Select service...</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.duration_minutes} mins)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    required
                    type="date"
                    value={bookForm.appointment_date}
                    onChange={(e) => setBookForm({ ...bookForm, appointment_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Start Time *</label>
                    <input
                      required
                      type="time"
                      value={bookForm.start_time}
                      onChange={(e) => setBookForm({ ...bookForm, start_time: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Duration (min)</label>
                    <input
                      type="number"
                      min={15}
                      step={15}
                      value={bookForm.duration_minutes}
                      onChange={(e) => setBookForm({ ...bookForm, duration_minutes: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Available Teachers Dropdown / Multi-select */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-900">
                    Assign Available Teacher(s) / Therapist(s) *
                  </label>
                  <span className="text-[11px] text-slate-500">
                    {loadingAvail ? "Checking availability..." : availMessage}
                  </span>
                </div>

                {/* Single-select quick dropdown for fast receptionist booking */}
                <select
                  value={bookForm.teacher_ids[0] ? String(bookForm.teacher_ids[0]) : ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setBookForm((prev) => ({
                      ...prev,
                      teacher_ids: val ? [val, ...prev.teacher_ids.slice(1).filter((id) => id !== val)] : [],
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">
                    {loadingAvail
                      ? "Loading active therapists..."
                      : availTeachers.length === 0
                      ? "No teacher available for selected service & slot"
                      : "Select primary teacher / therapist..."}
                  </option>
                  {availTeachers.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.name} — {t.specialization || "Therapist"} ({t.available_start}-{t.available_end})
                    </option>
                  ))}
                </select>

                {availTeachers.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] text-slate-500">
                      Click to assign one or more eligible therapists to this slot:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availTeachers.map((t) => {
                        const selected = bookForm.teacher_ids.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => toggleBookingTeacher(t.id)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
                              selected
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-white text-slate-700 border-slate-300 hover:border-indigo-400"
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5" />}
                            <span>{t.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : !loadingAvail ? (
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">No active teacher available for this slot.</div>
                      <div>Try changing the date, time, or therapy service.</div>
                    </div>
                  </div>
                ) : null}

                {unavailTeachers.length > 0 && (
                  <details className="text-[11px] text-slate-500 pt-1">
                    <summary className="cursor-pointer hover:text-slate-700">
                      Why are {unavailTeachers.length} other active therapist(s) hidden?
                    </summary>
                    <ul className="mt-1.5 space-y-1 pl-3">
                      {unavailTeachers.map((t) => (
                        <li key={t.id}>
                          <strong className="text-slate-700">{t.name}:</strong> {t.availability_reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookForm.is_first_session}
                    onChange={(e) => setBookForm({ ...bookForm, is_first_session: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Mark as first therapy session</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookForm.send_confirmation}
                    onChange={(e) => setBookForm({ ...bookForm, send_confirmation: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Send WhatsApp confirmation template</span>
                </label>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Session Notes</label>
                <textarea
                  rows={2}
                  value={bookForm.notes}
                  onChange={(e) => setBookForm({ ...bookForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowBookModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={booking || bookForm.teacher_ids.length === 0}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {booking ? "Booking..." : "Confirm Slot"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Assigned Teachers & Assignment History Modal */}
      {activeAppt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeAppt.patient_name} — {activeAppt.appointment_code}
                </h2>
                <p className="text-xs text-slate-500">
                  {activeAppt.service_name} • {activeAppt.appointment_date} ({activeAppt.start_time}-{activeAppt.end_time})
                </p>
              </div>
              <button type="button" onClick={() => setActiveAppt(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-5 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="font-semibold text-slate-900">Update Assigned Teacher(s)</div>
                <div className="flex flex-wrap gap-2">
                  {reassignAvail.map((t) => {
                    const selected = reassignIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setReassignIds((prev) =>
                            prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 ${
                          selected
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                        <span>{t.name}</span>
                      </button>
                    );
                  })}
                  {reassignAvail.length === 0 && (
                    <span className="text-amber-700">No eligible teachers free for this slot.</span>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveReassign}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                  >
                    Save Assignment
                  </button>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-slate-900 flex items-center gap-1.5 mb-2.5">
                  <History className="w-4 h-4 text-slate-500" />
                  <span>Assignment History</span>
                </h3>
                <div className="space-y-2">
                  {(activeAppt.assignment_history || []).map((h) => (
                    <div key={h.id} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-800">{h.teacher_name}</span>{" "}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            h.action === "removed" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {h.action}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          By {h.performed_by} {h.notes ? `• ${h.notes}` : ""}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400 shrink-0">
                        {new Date(h.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

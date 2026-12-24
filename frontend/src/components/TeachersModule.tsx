"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Edit2,
  Plus,
  Search,
  Stethoscope,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Teacher, TherapyService } from "@/types";
import { Avatar } from "./WhatsAppIcons";

interface TeachersModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function TeachersModule({ onNotify }: TeachersModuleProps) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [services, setServices] = useState<TherapyService[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    employee_id: "",
    phone: "",
    email: "",
    specialization: "",
    qualifications: "",
    available_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    available_start: "09:00",
    available_end: "17:30",
    assigned_services: [] as string[],
    status: "Active" as "Active" | "Inactive",
    notes: "",
  });

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      const res = await apiRequest<{ teachers: Teacher[] }>(`/api/teachers?${params.toString()}`);
      setTeachers(res.teachers);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, onNotify]);

  useEffect(() => {
    loadTeachers();
  }, [loadTeachers]);

  useEffect(() => {
    apiRequest<{ services: TherapyService[] }>("/api/clinic/services?active_only=true")
      .then((res) => setServices(res.services))
      .catch(() => {});
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: "",
      employee_id: `EMP-${100 + teachers.length + 1}`,
      phone: "",
      email: "",
      specialization: "",
      qualifications: "",
      available_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      available_start: "09:00",
      available_end: "17:30",
      assigned_services: services[0] ? [services[0].name] : [],
      status: "Active",
      notes: "",
    });
    setShowModal(true);
  };

  const openEdit = (t: Teacher) => {
    setEditing(t);
    setForm({
      name: t.name,
      employee_id: t.employee_id,
      phone: t.phone,
      email: t.email,
      specialization: t.specialization,
      qualifications: t.qualifications,
      available_days: t.available_days || [],
      available_start: t.available_start || "09:00",
      available_end: t.available_end || "17:00",
      assigned_services: t.assigned_services || [],
      status: t.status,
      notes: t.notes || "",
    });
    setShowModal(true);
  };

  const toggleArrayValue = (arr: string[], value: string) =>
    arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.employee_id.trim()) {
      onNotify("error", "Teacher name and Employee ID are required.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/teachers/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(form),
        });
        onNotify("success", `Updated ${form.name}`);
      } else {
        await apiRequest("/api/teachers", {
          method: "POST",
          body: JSON.stringify(form),
        });
        onNotify("success", `Added ${form.name}`);
      }
      setShowModal(false);
      loadTeachers();
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (t: Teacher) => {
    const next = t.status === "Active" ? "Inactive" : "Active";
    try {
      await apiRequest(`/api/teachers/${t.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: next }),
      });
      onNotify("success", `${t.name} marked ${next}`);
      loadTeachers();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Teacher & Therapist Management
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Manage specializations, schedules, assigned services, and active availability
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Teacher</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, Employee ID, specialization, or phone..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {["All", "Active", "Inactive"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    statusFilter === st
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading teachers & therapists...</div>
          ) : teachers.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No teachers/therapists found.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {teachers.map((t) => (
                <div
                  key={t.id}
                  className={`bg-white rounded-xl border p-4 shadow-sm flex flex-col justify-between gap-3 ${
                    t.status === "Active" ? "border-slate-200" : "border-slate-200 opacity-75"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={t.name} color={t.avatar_color} size="md" isOnline={t.status === "Active"} />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 truncate">{t.name}</div>
                          <div className="text-[11px] font-mono text-indigo-700">{t.employee_id}</div>
                          <div className="text-xs text-slate-500 truncate">{t.specialization || "Therapist"}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleStatus(t)}
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                          t.status === "Active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {t.status}
                      </button>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1">
                      <div>
                        <span className="font-medium text-slate-700">Phone:</span> {t.phone || "-"}
                      </div>
                      <div>
                        <span className="font-medium text-slate-700">Timings:</span>{" "}
                        <span className="font-mono">{t.available_start} - {t.available_end}</span>
                      </div>
                      <div>
                        <span className="font-medium text-slate-700">Days:</span>{" "}
                        {(t.available_days || []).join(", ") || "Not set"}
                      </div>
                      {t.qualifications && (
                        <div className="text-[11px] text-slate-500 line-clamp-2">{t.qualifications}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(t.assigned_services || []).map((svc) => (
                        <span
                          key={svc}
                          className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 text-[10px] font-medium"
                        >
                          {svc}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex justify-end">
                    <button
                      type="button"
                      onClick={() => openEdit(t)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Profile</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? `Edit ${editing.name}` : "Add Teacher / Therapist"}
              </h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employee ID *</label>
                <input
                  required
                  value={form.employee_id}
                  onChange={(e) => setForm({ ...form, employee_id: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Specialization</label>
                <input
                  value={form.specialization}
                  onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                  placeholder="e.g. Speech-Language Pathologist"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as "Active" | "Inactive" })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Qualifications</label>
                <input
                  value={form.qualifications}
                  onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                  placeholder="e.g. M.Sc. SLP, RCI Certified"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Available From</label>
                <input
                  type="time"
                  value={form.available_start}
                  onChange={(e) => setForm({ ...form, available_start: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Available Until</label>
                <input
                  type="time"
                  value={form.available_end}
                  onChange={(e) => setForm({ ...form, available_end: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1.5">Available Days</label>
                <div className="flex flex-wrap gap-2">
                  {WEEK_DAYS.map((day) => {
                    const checked = form.available_days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, available_days: toggleArrayValue(form.available_days, day) })
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          checked
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-600 border-slate-300"
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1.5">Assigned Therapy Services</label>
                <div className="flex flex-wrap gap-2">
                  {services.map((s) => {
                    const checked = form.assigned_services.includes(s.name);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            assigned_services: toggleArrayValue(form.assigned_services, s.name),
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                          checked
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-slate-600 border-slate-300"
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {saving ? "Saving..." : editing ? "Save Changes" : "Add Teacher"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Star, Stethoscope } from "lucide-react";
import { API_BASE } from "@/lib/api";

interface FeedbackMeta {
  clinic_name: string;
  patient_name: string;
  guardian_name: string;
  therapist_name: string;
  appointment_date: string;
  is_submitted: boolean;
}

function RatingInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium text-slate-800">{label}</div>
      <div className="flex items-center gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${label} ${n} out of 5`}
            className={`p-2 rounded-lg border transition-colors ${
              n <= value
                ? "bg-amber-50 border-amber-300 text-amber-500"
                : "bg-white border-slate-200 text-slate-300 hover:border-amber-200"
            }`}
          >
            <Star className={`w-6 h-6 ${n <= value ? "fill-amber-400" : ""}`} />
          </button>
        ))}
        <span className="ml-1 text-xs font-semibold text-slate-600">{value} / 5</span>
      </div>
    </div>
  );
}

export default function PublicFeedbackPage({ params }: { params: { token: string } }) {
  const { token } = params;
  const [meta, setMeta] = useState<FeedbackMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [overallRating, setOverallRating] = useState(5);
  const [staffRating, setStaffRating] = useState(5);
  const [therapyRating, setTherapyRating] = useState(5);
  const [comments, setComments] = useState("");

  useEffect(() => {
    fetch(`${API_BASE}/api/public/feedback/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Invalid feedback link.");
        setMeta(data);
        if (data.is_submitted) setSubmitted(true);
      })
      .catch((err: any) => setError(err.message || "Unable to load feedback form."))
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/public/feedback/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: meta?.patient_name,
          guardian_name: meta?.guardian_name,
          therapist_name: meta?.therapist_name,
          appointment_date: meta?.appointment_date,
          overall_rating: overallRating,
          staff_rating: staffRating,
          therapy_rating: therapyRating,
          comments,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit feedback.");
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-blue-600 to-indigo-600" />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {meta?.clinic_name || "Patient Feedback Form"}
              </h1>
              <p className="text-xs text-slate-500">
                Share your experience to help us improve our care
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading feedback form...</div>
          ) : submitted ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h2 className="text-lg font-semibold text-slate-900">Thank you for your feedback!</h2>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                Your response has been securely recorded. We appreciate your trust in our team.
              </p>
            </div>
          ) : error && !meta ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Patient Name</span>
                  <strong className="text-slate-900">{meta?.patient_name}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Parent / Guardian</span>
                  <strong className="text-slate-900">{meta?.guardian_name || "-"}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Therapist / Teacher</span>
                  <strong className="text-indigo-700">{meta?.therapist_name || "-"}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Appointment Date</span>
                  <strong className="text-slate-900 font-mono">{meta?.appointment_date || "-"}</strong>
                </div>
              </div>

              <RatingInput
                label="Overall Experience Rating"
                value={overallRating}
                onChange={setOverallRating}
              />
              <RatingInput
                label="Staff Behaviour Rating"
                value={staffRating}
                onChange={setStaffRating}
              />
              <RatingInput
                label="Therapy Satisfaction Rating"
                value={therapyRating}
                onChange={setTherapyRating}
              />

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Suggestions or Comments
                </label>
                <textarea
                  rows={4}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Share anything that went well or how we can improve..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? "Submitting..." : "Submit Feedback"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

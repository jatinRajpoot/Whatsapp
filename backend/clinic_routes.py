from datetime import datetime, timedelta, timezone
from functools import wraps
import json
import uuid

from flask import Blueprint, Response, g, jsonify, request
from sqlalchemy import or_

from clinic_services import (
    check_teacher_availability,
    create_patient_account,
    create_payment_slip_for_payment,
    find_patient_by_phone,
    generate_payment_slip_pdf,
    generate_unique_code,
    get_clinic_settings,
    minutes_to_time,
    render_template_text,
    send_clinic_whatsapp_message,
)
from models import (
    ActivityLog,
    Appointment,
    AppointmentTeacher,
    ChecklistEntry,
    ChecklistItem,
    ClinicSettings,
    Contact,
    Conversation,
    EnquiryFollowUp,
    FeedbackRequest,
    FollowUpMessageLog,
    FollowUpRule,
    Message,
    Patient,
    PatientEnquiry,
    PatientFeedback,
    Payment,
    PaymentSlip,
    Teacher,
    TeacherAssignmentHistory,
    TherapyService,
    db,
)

clinic_bp = Blueprint("clinic", __name__)

_socketio_ref = None


def init_clinic_blueprint(socketio_instance):
    global _socketio_ref
    _socketio_ref = socketio_instance
    return clinic_bp


def _current_user_name() -> str:
    u = getattr(g, "current_user", None)
    return u.name if u else "System"


def _current_user_role() -> str:
    u = getattr(g, "current_user", None)
    return u.role if u else "Viewer"


def require_roles(*allowed_roles):
    """Enforce role-based permissions using the authenticated session user."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = getattr(g, "current_user", None)
            if not user:
                return jsonify({"error": "Authentication required"}), 401
            role = (user.role or "").strip()
            if role == "Admin" or role in allowed_roles:
                return fn(*args, **kwargs)
            return jsonify({"error": f"Insufficient permissions. Required role: {', '.join(allowed_roles)}"}), 403
        return wrapper
    return decorator


def _parse_pagination():
    try:
        page = max(1, int(request.args.get("page", 1)))
    except ValueError:
        page = 1
    try:
        per_page = min(100, max(5, int(request.args.get("per_page", 20))))
    except ValueError:
        per_page = 20
    return page, per_page


def _compute_end_time(start_time: str, duration_minutes: int) -> str:
    try:
        hh, mm = start_time.split(":")
        total = int(hh) * 60 + int(mm) + int(duration_minutes or 45)
        return minutes_to_time(total)
    except Exception:
        return start_time


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


# =====================================================================
# 1. Clinic Dashboard, Settings & Therapy Services
# =====================================================================

@clinic_bp.route("/api/clinic/dashboard", methods=["GET"])
def clinic_dashboard():
    today = _today_str()
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")

    today_appts = (
        Appointment.query.filter_by(appointment_date=today)
        .order_by(Appointment.start_time.asc())
        .all()
    )
    tomorrow_appts = Appointment.query.filter_by(appointment_date=tomorrow).all()

    total_patients = Patient.query.filter_by(status="Active").count()
    new_enquiries = PatientEnquiry.query.filter(PatientEnquiry.status.in_(["New", "Follow-up Required"])).count()
    total_enquiries = PatientEnquiry.query.count()
    active_teachers = Teacher.query.filter_by(status="Active").count()

    paid_payments = Payment.query.filter_by(status="Paid").all()
    pending_payments = Payment.query.filter(Payment.status.in_(["Pending", "Partial"])).all()
    revenue_collected = round(sum(float(p.amount or 0) for p in paid_payments), 2)
    pending_amount = round(sum(float(p.amount or 0) for p in pending_payments), 2)

    active_items = ChecklistItem.query.filter_by(is_active=True).count()
    completed_today = (
        ChecklistEntry.query.join(ChecklistItem, ChecklistEntry.item_id == ChecklistItem.id)
        .filter(
            ChecklistEntry.entry_date == today,
            ChecklistEntry.is_completed.is_(True),
            ChecklistItem.is_active.is_(True),
        )
        .count()
    )
    checklist_pct = round((completed_today / active_items) * 100) if active_items else 0

    feedbacks = PatientFeedback.query.all()
    avg_rating = (
        round(
            sum((f.overall_rating + f.staff_rating + f.therapy_rating) / 3.0 for f in feedbacks) / len(feedbacks),
            2,
        )
        if feedbacks
        else 0
    )

    cancelled_rescheduled_today = sum(1 for a in today_appts if a.status in ("Cancelled", "Rescheduled"))
    recent_enquiries = PatientEnquiry.query.order_by(PatientEnquiry.created_at.desc()).limit(5).all()
    recent_logs = FollowUpMessageLog.query.order_by(FollowUpMessageLog.created_at.desc()).limit(6).all()
    settings = get_clinic_settings()

    return jsonify({
        "today": today,
        "tomorrow": tomorrow,
        "currency": settings.currency or "INR",
        "kpis": {
            "total_patients": total_patients,
            "today_appointments": len(today_appts),
            "tomorrow_appointments": len(tomorrow_appts),
            "cancelled_rescheduled_today": cancelled_rescheduled_today,
            "new_enquiries": new_enquiries,
            "total_enquiries": total_enquiries,
            "active_teachers": active_teachers,
            "pending_payments_count": len(pending_payments),
            "pending_amount": pending_amount,
            "revenue_collected": revenue_collected,
            "checklist_completed": completed_today,
            "checklist_total": active_items,
            "checklist_percentage": checklist_pct,
            "feedback_count": len(feedbacks),
            "average_rating": avg_rating,
            "payment_slips_count": PaymentSlip.query.count(),
        },
        "today_schedule": [a.to_dict() for a in today_appts],
        "tomorrow_schedule": [a.to_dict() for a in tomorrow_appts],
        "recent_enquiries": [e.to_dict() for e in recent_enquiries],
        "recent_followups": [l.to_dict() for l in recent_logs],
        "auto_create_patient_account": bool(settings.auto_create_patient_account),
    })


@clinic_bp.route("/api/clinic/settings", methods=["GET"])
def get_clinic_settings_route():
    return jsonify({"settings": get_clinic_settings().to_dict()})


@clinic_bp.route("/api/clinic/settings", methods=["PUT"])
@require_roles("Admin")
def update_clinic_settings_route():
    s = get_clinic_settings()
    data = request.get_json() or {}
    for field in (
        "clinic_name",
        "clinic_address",
        "clinic_phone",
        "clinic_email",
        "clinic_reg_number",
        "currency",
        "receipt_prefix",
        "patient_id_prefix",
        "welcome_template_name",
        "appointment_template_name",
        "reminder_template_name",
        "followup_template_name",
        "feedback_template_name",
        "payment_template_name",
        "public_app_url",
    ):
        if field in data:
            setattr(s, field, str(data[field] or "").strip())

    for bfield in (
        "auto_create_patient_account",
        "send_welcome_whatsapp",
        "send_appointment_confirmation",
        "send_payment_receipt_whatsapp",
    ):
        if bfield in data:
            setattr(s, bfield, bool(data[bfield]))

    for ifield in ("reminder_hours_before", "followup_delay_hours", "feedback_delay_hours"):
        if ifield in data:
            try:
                setattr(s, ifield, max(0, int(data[ifield])))
            except (ValueError, TypeError):
                pass

    s.updated_at = datetime.now(timezone.utc)
    db.session.add(
        ActivityLog(
            event_type="clinic_settings",
            title="Clinic settings updated",
            description=f"Auto patient creation: {'Enabled' if s.auto_create_patient_account else 'Disabled'}",
            status="info",
        )
    )
    db.session.commit()
    return jsonify({"settings": s.to_dict()})


@clinic_bp.route("/api/clinic/services", methods=["GET"])
def list_services():
    active_only = request.args.get("active_only", "").lower() == "true"
    q = TherapyService.query
    if active_only:
        q = q.filter_by(is_active=True)
    items = q.order_by(TherapyService.name.asc()).all()
    return jsonify({"services": [i.to_dict() for i in items]})


@clinic_bp.route("/api/clinic/services", methods=["POST"])
@require_roles("Admin")
def create_service():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Service name is required"}), 400
    if TherapyService.query.filter_by(name=name).first():
        return jsonify({"error": "A service with this name already exists"}), 409
    svc = TherapyService(
        name=name,
        code=(data.get("code") or name[:3].upper()).strip().upper(),
        duration_minutes=max(15, int(data.get("duration_minutes") or 45)),
        fee_amount=max(0.0, float(data.get("fee_amount") or 0)),
        description=(data.get("description") or "").strip(),
        is_active=bool(data.get("is_active", True)),
    )
    db.session.add(svc)
    db.session.commit()
    return jsonify({"service": svc.to_dict()}), 201


@clinic_bp.route("/api/clinic/services/<int:sid>", methods=["PUT"])
@require_roles("Admin")
def update_service(sid):
    svc = TherapyService.query.get_or_404(sid)
    data = request.get_json() or {}
    if "name" in data and data["name"].strip():
        svc.name = data["name"].strip()
    if "code" in data:
        svc.code = data["code"].strip().upper()
    if "duration_minutes" in data:
        svc.duration_minutes = max(15, int(data["duration_minutes"] or 45))
    if "fee_amount" in data:
        svc.fee_amount = max(0.0, float(data["fee_amount"] or 0))
    if "description" in data:
        svc.description = data["description"].strip()
    if "is_active" in data:
        svc.is_active = bool(data["is_active"])
    db.session.commit()
    return jsonify({"service": svc.to_dict()})


# =====================================================================
# 2. Patient Management (Feature 4: Auto vs Manual)
# =====================================================================

@clinic_bp.route("/api/patients", methods=["GET"])
def list_patients():
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    source = (request.args.get("creation_source") or "").strip()
    sort_by = request.args.get("sort_by", "created_at")
    sort_dir = request.args.get("sort_dir", "desc")
    page, per_page = _parse_pagination()

    query = Patient.query
    if status and status != "All":
        query = query.filter_by(status=status)
    if source and source != "All":
        query = query.filter_by(creation_source=source)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Patient.name.ilike(like),
                Patient.patient_code.ilike(like),
                Patient.phone.ilike(like),
                Patient.guardian_name.ilike(like),
                Patient.primary_service.ilike(like),
            )
        )

    sort_col = {
        "name": Patient.name,
        "patient_code": Patient.patient_code,
        "status": Patient.status,
        "created_at": Patient.created_at,
    }.get(sort_by, Patient.created_at)
    query = query.order_by(sort_col.asc() if sort_dir == "asc" else sort_col.desc())

    total = query.count()
    items = query.offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        "patients": [p.to_dict() for p in items],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
        "auto_create_enabled": bool(get_clinic_settings().auto_create_patient_account),
    })


@clinic_bp.route("/api/patients", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def create_patient_manual():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    guardian_name = (data.get("guardian_name") or "").strip()
    if not name or not phone:
        return jsonify({"error": "Patient name and phone number are required."}), 400

    patient, err, created = create_patient_account(
        name=name,
        phone=phone,
        guardian_name=guardian_name,
        email=data.get("email", ""),
        age=data.get("age", ""),
        gender=data.get("gender", ""),
        date_of_birth=data.get("date_of_birth", ""),
        address=data.get("address", ""),
        medical_notes=data.get("medical_notes", ""),
        primary_service=data.get("primary_service", ""),
        creation_source="manual",
        created_by=_current_user_name(),
        send_welcome=data.get("send_welcome"),
        socketio=_socketio_ref,
    )
    if not created:
        status_code = 409 if patient is not None else 400
        return jsonify({"error": err, "existing_patient": patient.to_dict() if patient else None}), status_code

    db.session.commit()
    return jsonify({"patient": patient.to_dict(), "message": f"Patient account {patient.patient_code} created successfully."}), 201


@clinic_bp.route("/api/patients/<int:pid>", methods=["GET"])
def get_patient_detail(pid):
    patient = Patient.query.get_or_404(pid)
    appointments = (
        Appointment.query.filter_by(patient_id=patient.id)
        .order_by(Appointment.appointment_date.desc(), Appointment.start_time.desc())
        .all()
    )
    payments = (
        Payment.query.filter_by(patient_id=patient.id)
        .order_by(Payment.payment_date.desc(), Payment.id.desc())
        .all()
    )
    slips = (
        PaymentSlip.query.filter_by(patient_id=patient.id)
        .order_by(PaymentSlip.issued_at.desc())
        .all()
    )
    feedbacks = (
        PatientFeedback.query.filter_by(patient_id=patient.id)
        .order_by(PatientFeedback.submitted_at.desc())
        .all()
    )
    message_logs = (
        FollowUpMessageLog.query.filter_by(patient_id=patient.id)
        .order_by(FollowUpMessageLog.created_at.desc())
        .limit(30)
        .all()
    )
    return jsonify({
        "patient": patient.to_dict(),
        "appointments": [a.to_dict() for a in appointments],
        "payments": [p.to_dict() for p in payments],
        "payment_slips": [s.to_dict() for s in slips],
        "feedbacks": [f.to_dict() for f in feedbacks],
        "message_logs": [l.to_dict() for l in message_logs],
    })


@clinic_bp.route("/api/patients/<int:pid>", methods=["PUT"])
@require_roles("Admin", "Receptionist", "Manager")
def update_patient(pid):
    patient = Patient.query.get_or_404(pid)
    data = request.get_json() or {}
    if "phone" in data and data["phone"].strip() != patient.phone:
        dup = find_patient_by_phone(data["phone"])
        if dup and dup.id != patient.id:
            return jsonify({"error": f"Phone number already assigned to {dup.patient_code} ({dup.name})."}), 409
        from clinic_services import format_display_phone, normalize_phone
        patient.phone = format_display_phone(data["phone"])
        patient.phone_normalized = normalize_phone(data["phone"])

    for field in ("name", "guardian_name", "email", "age", "gender", "date_of_birth", "address", "medical_notes", "primary_service", "status"):
        if field in data:
            setattr(patient, field, str(data[field] or "").strip())

    patient.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"patient": patient.to_dict()})


@clinic_bp.route("/api/patients/<int:pid>", methods=["DELETE"])
@require_roles("Admin")
def delete_patient(pid):
    patient = Patient.query.get_or_404(pid)
    has_records = Payment.query.filter_by(patient_id=pid).first() or Appointment.query.filter_by(patient_id=pid).first()
    if has_records:
        patient.status = "Inactive"
        db.session.commit()
        return jsonify({"ok": True, "deactivated": True, "message": "Patient has linked records and was marked Inactive to preserve history."})
    db.session.delete(patient)
    db.session.commit()
    return jsonify({"ok": True, "deleted": True})


# =====================================================================
# 3. Patient Enquiries (Feature 2)
# =====================================================================

@clinic_bp.route("/api/enquiries", methods=["GET"])
def list_enquiries():
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    source = (request.args.get("source") or "").strip()
    page, per_page = _parse_pagination()

    query = PatientEnquiry.query
    if status and status != "All":
        query = query.filter_by(status=status)
    if source and source != "All":
        query = query.filter_by(enquiry_source=source)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                PatientEnquiry.patient_name.ilike(like),
                PatientEnquiry.guardian_name.ilike(like),
                PatientEnquiry.phone.ilike(like),
                PatientEnquiry.enquiry_code.ilike(like),
                PatientEnquiry.required_service.ilike(like),
            )
        )

    query = query.order_by(PatientEnquiry.created_at.desc())
    total = query.count()
    items = query.offset((page - 1) * per_page).limit(per_page).all()

    status_counts = {
        s: PatientEnquiry.query.filter_by(status=s).count()
        for s in ("New", "Contacted", "Interested", "Follow-up Required", "Converted", "Not Interested")
    }

    return jsonify({
        "enquiries": [e.to_dict() for e in items],
        "status_counts": status_counts,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


@clinic_bp.route("/api/enquiries", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def create_enquiry():
    data = request.get_json() or {}
    patient_name = (data.get("patient_name") or "").strip()
    phone = (data.get("phone") or "").strip()
    if not patient_name or not phone:
        return jsonify({"error": "Patient/Child name and phone number are required."}), 400

    enq = PatientEnquiry(
        enquiry_code=generate_unique_code(PatientEnquiry, "enquiry_code", "ENQ"),
        patient_name=patient_name,
        guardian_name=(data.get("guardian_name") or "").strip(),
        phone=phone,
        email=(data.get("email") or "").strip(),
        age=str(data.get("age") or "").strip(),
        gender=(data.get("gender") or "").strip(),
        enquiry_date=(data.get("enquiry_date") or _today_str()).strip(),
        required_service=(data.get("required_service") or "").strip(),
        preferred_time_slot=(data.get("preferred_time_slot") or "").strip(),
        enquiry_source=(data.get("enquiry_source") or "Walk-in").strip(),
        notes=(data.get("notes") or "").strip(),
        status=(data.get("status") or "New").strip(),
        follow_up_date=(data.get("follow_up_date") or "").strip(),
        assigned_to=(data.get("assigned_to") or _current_user_name()).strip(),
    )
    db.session.add(enq)
    db.session.flush()
    db.session.add(
        ActivityLog(
            event_type="enquiry",
            title=f"New enquiry: {enq.patient_name} ({enq.enquiry_code})",
            description=f"{enq.required_service or 'General'} | Source: {enq.enquiry_source} | Phone: {enq.phone}",
            status="info",
        )
    )
    db.session.commit()
    return jsonify({"enquiry": enq.to_dict(include_follow_ups=True)}), 201


@clinic_bp.route("/api/enquiries/<int:eid>", methods=["GET"])
def get_enquiry_detail(eid):
    enq = PatientEnquiry.query.get_or_404(eid)
    return jsonify({"enquiry": enq.to_dict(include_follow_ups=True)})


@clinic_bp.route("/api/enquiries/<int:eid>", methods=["PUT"])
@require_roles("Admin", "Receptionist", "Manager")
def update_enquiry(eid):
    enq = PatientEnquiry.query.get_or_404(eid)
    data = request.get_json() or {}
    for field in (
        "patient_name",
        "guardian_name",
        "phone",
        "email",
        "age",
        "gender",
        "enquiry_date",
        "required_service",
        "preferred_time_slot",
        "enquiry_source",
        "notes",
        "status",
        "follow_up_date",
        "assigned_to",
    ):
        if field in data:
            setattr(enq, field, str(data[field] or "").strip())
    enq.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"enquiry": enq.to_dict(include_follow_ups=True)})


@clinic_bp.route("/api/enquiries/<int:eid>/follow-ups", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def add_enquiry_followup(eid):
    enq = PatientEnquiry.query.get_or_404(eid)
    data = request.get_json() or {}
    note = (data.get("note") or "").strip()
    if not note:
        return jsonify({"error": "Follow-up note is required."}), 400
    status_after = (data.get("status_after") or "").strip()
    next_date = (data.get("next_follow_up_date") or "").strip()

    fu = EnquiryFollowUp(
        enquiry_id=enq.id,
        note=note,
        outcome=(data.get("outcome") or "").strip(),
        next_follow_up_date=next_date,
        status_after=status_after or enq.status,
        created_by=_current_user_name(),
    )
    db.session.add(fu)
    if status_after:
        enq.status = status_after
    if next_date:
        enq.follow_up_date = next_date
    enq.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"follow_up": fu.to_dict(), "enquiry": enq.to_dict(include_follow_ups=True)}), 201


@clinic_bp.route("/api/enquiries/<int:eid>/convert", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def convert_enquiry_to_patient(eid):
    enq = PatientEnquiry.query.get_or_404(eid)
    data = request.get_json(silent=True) or {}
    settings = get_clinic_settings()

    if enq.converted_patient_id:
        existing = Patient.query.get(enq.converted_patient_id)
        if existing:
            return jsonify({
                "enquiry": enq.to_dict(include_follow_ups=True),
                "patient": existing.to_dict(),
                "already_converted": True,
                "message": f"Enquiry was already converted to patient {existing.patient_code}.",
            })

    force_create = bool(data.get("force", False))
    if not settings.auto_create_patient_account and not force_create:
        return jsonify({
            "error": "Automatic patient account creation is disabled in Settings. Enable it or use manual patient registration.",
            "auto_create_disabled": True,
        }), 409

    patient, err, created = create_patient_account(
        name=enq.patient_name,
        phone=enq.phone,
        guardian_name=enq.guardian_name,
        email=enq.email,
        age=enq.age,
        gender=enq.gender,
        primary_service=enq.required_service,
        medical_notes=enq.notes,
        creation_source="automatic" if settings.auto_create_patient_account else "enquiry",
        enquiry_id=enq.id,
        created_by=_current_user_name(),
        send_welcome=data.get("send_welcome"),
        socketio=_socketio_ref,
    )
    if not patient:
        return jsonify({"error": err or "Could not create patient account."}), 400

    enq.status = "Converted"
    enq.converted_patient_id = patient.id
    enq.updated_at = datetime.now(timezone.utc)
    db.session.add(
        EnquiryFollowUp(
            enquiry_id=enq.id,
            note=f"{'Created new' if created else 'Linked existing'} patient account {patient.patient_code}.",
            outcome="Converted",
            status_after="Converted",
            created_by=_current_user_name(),
        )
    )
    db.session.commit()
    return jsonify({
        "enquiry": enq.to_dict(include_follow_ups=True),
        "patient": patient.to_dict(),
        "created_new_patient": created,
        "message": (
            f"Converted to new patient {patient.patient_code}."
            if created
            else f"Linked to existing patient {patient.patient_code} (duplicate phone prevented)."
        ),
    }), 201 if created else 200


# =====================================================================
# 4. Teachers / Therapists & Availability (Features 6 & 7)
# =====================================================================

@clinic_bp.route("/api/teachers", methods=["GET"])
def list_teachers():
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    service = (request.args.get("service") or "").strip()
    active_only = request.args.get("active_only", "").lower() == "true"

    query = Teacher.query
    if active_only or status == "Active":
        query = query.filter_by(status="Active")
    elif status and status != "All":
        query = query.filter_by(status=status)

    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Teacher.name.ilike(like),
                Teacher.employee_id.ilike(like),
                Teacher.specialization.ilike(like),
                Teacher.phone.ilike(like),
            )
        )

    items = query.order_by(Teacher.name.asc()).all()
    results = []
    for t in items:
        d = t.to_dict()
        if service and service != "All":
            svcs = [s.lower() for s in d["assigned_services"]]
            if not any(service.lower() in s or s in service.lower() for s in svcs):
                continue
        results.append(d)

    return jsonify({"teachers": results})


@clinic_bp.route("/api/teachers/available", methods=["GET"])
def get_available_teachers():
    """Return active teachers eligible and free for a given service/date/time slot."""
    date_str = (request.args.get("date") or _today_str()).strip()
    start_time = (request.args.get("start_time") or "10:00").strip()
    duration = int(request.args.get("duration") or 45)
    end_time = (request.args.get("end_time") or _compute_end_time(start_time, duration)).strip()
    service_name = (request.args.get("service") or "").strip()
    exclude_raw = request.args.get("exclude_appointment_id")
    exclude_id = int(exclude_raw) if exclude_raw and str(exclude_raw).isdigit() else None

    active_teachers = Teacher.query.filter_by(status="Active").order_by(Teacher.name.asc()).all()
    available = []
    unavailable = []

    for teacher in active_teachers:
        ok, reason = check_teacher_availability(
            teacher,
            date_str=date_str,
            start_time=start_time,
            end_time=end_time,
            service_name=service_name,
            exclude_appointment_id=exclude_id,
        )
        t_dict = teacher.to_dict()
        t_dict["available"] = ok
        t_dict["availability_reason"] = reason
        if ok:
            available.append(t_dict)
        else:
            unavailable.append(t_dict)

    message = (
        f"{len(available)} active therapist(s) available."
        if available
        else f"No teacher/therapist is available for {service_name or 'this service'} on {date_str} ({start_time}-{end_time})."
    )
    return jsonify({
        "teachers": available,
        "unavailable": unavailable,
        "date": date_str,
        "start_time": start_time,
        "end_time": end_time,
        "service": service_name,
        "message": message,
    })


@clinic_bp.route("/api/teachers", methods=["POST"])
@require_roles("Admin")
def create_teacher():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    employee_id = (data.get("employee_id") or "").strip().upper()
    if not name or not employee_id:
        return jsonify({"error": "Teacher/Therapist name and Employee ID are required."}), 400
    if Teacher.query.filter_by(employee_id=employee_id).first():
        return jsonify({"error": f"Employee ID '{employee_id}' already exists."}), 409

    colors = ["#2563EB", "#4F46E5", "#7C3AED", "#0284C7", "#0D9488", "#1D4ED8"]
    t = Teacher(
        employee_id=employee_id,
        name=name,
        phone=(data.get("phone") or "").strip(),
        email=(data.get("email") or "").strip(),
        specialization=(data.get("specialization") or "").strip(),
        qualifications=(data.get("qualifications") or "").strip(),
        available_days_json=json.dumps(data.get("available_days") or ["Mon", "Tue", "Wed", "Thu", "Fri"]),
        available_start=(data.get("available_start") or "09:00").strip(),
        available_end=(data.get("available_end") or "17:00").strip(),
        assigned_services_json=json.dumps(data.get("assigned_services") or []),
        status=(data.get("status") or "Active").strip(),
        avatar_color=data.get("avatar_color") or colors[Teacher.query.count() % len(colors)],
        notes=(data.get("notes") or "").strip(),
    )
    db.session.add(t)
    db.session.add(
        ActivityLog(
            event_type="teacher",
            title=f"Teacher added: {t.name} ({t.employee_id})",
            description=f"{t.specialization} | Services: {', '.join(data.get('assigned_services') or [])}",
            status="success",
        )
    )
    db.session.commit()
    return jsonify({"teacher": t.to_dict()}), 201


@clinic_bp.route("/api/teachers/<int:tid>", methods=["PUT"])
@require_roles("Admin")
def update_teacher(tid):
    t = Teacher.query.get_or_404(tid)
    data = request.get_json() or {}
    if "employee_id" in data and data["employee_id"].strip().upper() != t.employee_id:
        new_id = data["employee_id"].strip().upper()
        if Teacher.query.filter_by(employee_id=new_id).first():
            return jsonify({"error": f"Employee ID '{new_id}' already exists."}), 409
        t.employee_id = new_id
    for field in ("name", "phone", "email", "specialization", "qualifications", "available_start", "available_end", "status", "avatar_color", "notes"):
        if field in data:
            setattr(t, field, str(data[field] or "").strip())
    if "available_days" in data:
        t.available_days_json = json.dumps(data["available_days"])
    if "assigned_services" in data:
        t.assigned_services_json = json.dumps(data["assigned_services"])
    t.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"teacher": t.to_dict()})


@clinic_bp.route("/api/teachers/<int:tid>", methods=["DELETE"])
@require_roles("Admin")
def delete_teacher(tid):
    t = Teacher.query.get_or_404(tid)
    linked = AppointmentTeacher.query.filter_by(teacher_id=tid).first()
    if linked:
        t.status = "Inactive"
        db.session.commit()
        return jsonify({"ok": True, "deactivated": True, "message": "Teacher has linked appointments and was set to Inactive."})
    db.session.delete(t)
    db.session.commit()
    return jsonify({"ok": True, "deleted": True})


# =====================================================================
# 5. Appointments & Slot Booking (Features 6 & 7)
# =====================================================================

@clinic_bp.route("/api/appointments", methods=["GET"])
def list_appointments():
    date_flt = (request.args.get("date") or "").strip()
    date_from = (request.args.get("date_from") or "").strip()
    date_to = (request.args.get("date_to") or "").strip()
    status = (request.args.get("status") or "").strip()
    teacher_id = (request.args.get("teacher_id") or "").strip()
    patient_id = (request.args.get("patient_id") or "").strip()
    q = (request.args.get("q") or "").strip().lower()
    page, per_page = _parse_pagination()

    query = Appointment.query
    if date_flt:
        query = query.filter_by(appointment_date=date_flt)
    if date_from:
        query = query.filter(Appointment.appointment_date >= date_from)
    if date_to:
        query = query.filter(Appointment.appointment_date <= date_to)
    if status and status != "All":
        query = query.filter_by(status=status)
    if patient_id and patient_id.isdigit():
        query = query.filter_by(patient_id=int(patient_id))

    all_appts = query.order_by(Appointment.appointment_date.desc(), Appointment.start_time.asc()).all()
    serialized = []
    for a in all_appts:
        d = a.to_dict()
        if teacher_id and teacher_id.isdigit() and int(teacher_id) not in d["teacher_ids"]:
            continue
        if q:
            hay = f"{d['appointment_code']} {d['patient_name']} {d['patient_code']} {d['service_name']} {d['teacher_names']} {d['patient_phone']}".lower()
            if q not in hay:
                continue
        serialized.append(d)

    total = len(serialized)
    start = (page - 1) * per_page
    paged = serialized[start : start + per_page]

    return jsonify({
        "appointments": paged,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


@clinic_bp.route("/api/appointments/<int:aid>", methods=["GET"])
def get_appointment_detail(aid):
    appt = Appointment.query.get_or_404(aid)
    return jsonify({"appointment": appt.to_dict(include_history=True)})


@clinic_bp.route("/api/appointments", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def create_appointment():
    data = request.get_json() or {}
    patient_id = data.get("patient_id")
    service_name = (data.get("service_name") or "").strip()
    appointment_date = (data.get("appointment_date") or "").strip()
    start_time = (data.get("start_time") or "").strip()
    duration = int(data.get("duration_minutes") or 45)
    end_time = (data.get("end_time") or _compute_end_time(start_time, duration)).strip()
    teacher_ids = data.get("teacher_ids") or []

    if not patient_id or not service_name or not appointment_date or not start_time:
        return jsonify({"error": "Patient, service, date, and start time are required."}), 400

    patient = Patient.query.get(int(patient_id))
    if not patient:
        return jsonify({"error": "Selected patient not found."}), 404

    if not teacher_ids:
        return jsonify({"error": "Please assign at least one available teacher/therapist."}), 400

    # Validate every selected teacher's eligibility and prevent double-booking
    valid_teachers = []
    for tid in teacher_ids:
        teacher = Teacher.query.get(int(tid))
        if not teacher:
            return jsonify({"error": f"Teacher ID {tid} not found."}), 404
        ok, reason = check_teacher_availability(teacher, appointment_date, start_time, end_time, service_name)
        if not ok:
            return jsonify({"error": f"{teacher.name} is unavailable: {reason}"}), 409
        valid_teachers.append(teacher)

    svc = TherapyService.query.filter_by(name=service_name).first()
    fee_amount = float(data["fee_amount"]) if data.get("fee_amount") not in (None, "") else (svc.fee_amount if svc else 0.0)

    is_first = bool(data.get("is_first_session", Appointment.query.filter_by(patient_id=patient.id).count() == 0))

    appt = Appointment(
        appointment_code=generate_unique_code(Appointment, "appointment_code", "APT"),
        patient_id=patient.id,
        service_id=svc.id if svc else None,
        service_name=service_name,
        appointment_date=appointment_date,
        start_time=start_time,
        end_time=end_time,
        duration_minutes=duration,
        status=(data.get("status") or "Confirmed").strip(),
        attendance_status="Pending",
        is_first_session=is_first,
        fee_amount=fee_amount,
        notes=(data.get("notes") or "").strip(),
        created_by=_current_user_name(),
    )
    db.session.add(appt)
    db.session.flush()

    for idx, teacher in enumerate(valid_teachers):
        db.session.add(
            AppointmentTeacher(
                appointment_id=appt.id,
                teacher_id=teacher.id,
                role_label="Primary Therapist" if idx == 0 else "Co-Therapist",
                is_active=True,
                assigned_by=_current_user_name(),
            )
        )
        db.session.add(
            TeacherAssignmentHistory(
                appointment_id=appt.id,
                teacher_id=teacher.id,
                action="assigned",
                teacher_name=teacher.name,
                performed_by=_current_user_name(),
                notes=f"Booked for {service_name} on {appointment_date} {start_time}-{end_time}.",
            )
        )

    settings = get_clinic_settings()
    if data.get("send_confirmation", settings.send_appointment_confirmation):
        rule = FollowUpRule.query.filter_by(trigger_event="appointment_confirmed", is_active=True).first()
        teacher_names_str = ", ".join(t.name for t in valid_teachers)
        body_tpl = (
            rule.message_body
            if rule and rule.message_body
            else "Appointment Confirmed for {{patient_name}} ({{service_name}}). Date: {{date}}, Time: {{time}}, Therapist: {{therapist}}. Please arrive 10 minutes early."
        )
        body = render_template_text(
            body_tpl,
            {
                "patient_name": patient.name,
                "service_name": service_name,
                "date": appointment_date,
                "time": f"{start_time} - {end_time}",
                "therapist": teacher_names_str,
                "clinic_name": settings.clinic_name,
            },
        )
        send_clinic_whatsapp_message(
            patient=patient,
            phone=patient.phone,
            recipient_name=patient.guardian_name or patient.name,
            message_type="confirmation",
            body_text=body,
            template_name=(rule.template_name if rule else settings.appointment_template_name) or "clinic_appointment_confirm",
            template_params=[patient.name, service_name, appointment_date, f"{start_time}-{end_time}", teacher_names_str],
            use_template=rule.use_template if rule else True,
            appointment_id=appt.id,
            rule_id=rule.id if rule else None,
            socketio=_socketio_ref,
        )

    db.session.commit()
    return jsonify({"appointment": appt.to_dict(include_history=True)}), 201


@clinic_bp.route("/api/appointments/<int:aid>", methods=["PUT"])
@require_roles("Admin", "Receptionist", "Teacher/Therapist", "Manager")
def update_appointment(aid):
    appt = Appointment.query.get_or_404(aid)
    data = request.get_json() or {}

    new_date = (data.get("appointment_date") or appt.appointment_date).strip()
    new_start = (data.get("start_time") or appt.start_time).strip()
    new_dur = int(data.get("duration_minutes") or appt.duration_minutes or 45)
    new_end = (data.get("end_time") or _compute_end_time(new_start, new_dur)).strip()
    new_service = (data.get("service_name") or appt.service_name).strip()

    # Check if teacher assignment list changed or date/time changed
    new_teacher_ids = data.get("teacher_ids")
    current_active_links = [l for l in appt.teacher_links if l.is_active]
    current_ids = [l.teacher_id for l in current_active_links]
    check_ids = [int(i) for i in new_teacher_ids] if new_teacher_ids is not None else current_ids

    if (new_date != appt.appointment_date or new_start != appt.start_time or new_end != appt.end_time or new_teacher_ids is not None):
        if data.get("status", appt.status) not in ("Cancelled", "No-Show"):
            for tid in check_ids:
                teacher = Teacher.query.get(tid)
                if not teacher:
                    return jsonify({"error": f"Teacher ID {tid} not found."}), 404
                ok, reason = check_teacher_availability(
                    teacher, new_date, new_start, new_end, new_service, exclude_appointment_id=appt.id
                )
                if not ok:
                    return jsonify({"error": f"{teacher.name} is unavailable: {reason}"}), 409

    appt.appointment_date = new_date
    appt.start_time = new_start
    appt.duration_minutes = new_dur
    appt.end_time = new_end
    appt.service_name = new_service
    if "status" in data:
        appt.status = data["status"]
    if "attendance_status" in data:
        appt.attendance_status = data["attendance_status"]
    if "notes" in data:
        appt.notes = data["notes"]
    if "fee_amount" in data:
        appt.fee_amount = float(data["fee_amount"] or 0)
    if "is_first_session" in data:
        appt.is_first_session = bool(data["is_first_session"])

    if new_teacher_ids is not None:
        new_id_set = set(int(i) for i in new_teacher_ids)
        curr_id_set = set(current_ids)
        removed_ids = curr_id_set - new_id_set
        added_ids = new_id_set - curr_id_set

        for link in current_active_links:
            if link.teacher_id in removed_ids:
                link.is_active = False
                db.session.add(
                    TeacherAssignmentHistory(
                        appointment_id=appt.id,
                        teacher_id=link.teacher_id,
                        action="removed",
                        teacher_name=link.teacher.name if link.teacher else "",
                        performed_by=_current_user_name(),
                        notes="Removed from slot.",
                    )
                )

        for tid in added_ids:
            t = Teacher.query.get(tid)
            if t:
                db.session.add(
                    AppointmentTeacher(
                        appointment_id=appt.id,
                        teacher_id=t.id,
                        role_label="Primary Therapist" if len(new_id_set) == 1 else "Co-Therapist",
                        is_active=True,
                        assigned_by=_current_user_name(),
                    )
                )
                db.session.add(
                    TeacherAssignmentHistory(
                        appointment_id=appt.id,
                        teacher_id=t.id,
                        action="assigned",
                        teacher_name=t.name,
                        performed_by=_current_user_name(),
                        notes="Added to slot.",
                    )
                )

    appt.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"appointment": appt.to_dict(include_history=True)})


@clinic_bp.route("/api/appointments/<int:aid>/teachers", methods=["PUT"])
@require_roles("Admin", "Receptionist", "Manager")
def update_appointment_teachers(aid):
    appt = Appointment.query.get_or_404(aid)
    data = request.get_json() or {}
    teacher_ids = [int(i) for i in (data.get("teacher_ids") or [])]

    for tid in teacher_ids:
        t = Teacher.query.get(tid)
        if not t:
            return jsonify({"error": f"Teacher ID {tid} not found."}), 404
        ok, reason = check_teacher_availability(
            t, appt.appointment_date, appt.start_time, appt.end_time, appt.service_name, exclude_appointment_id=appt.id
        )
        if not ok:
            return jsonify({"error": f"{t.name} is unavailable: {reason}"}), 409

    active_links = [l for l in appt.teacher_links if l.is_active]
    curr_map = {l.teacher_id: l for l in active_links}
    new_set = set(teacher_ids)

    for tid, link in curr_map.items():
        if tid not in new_set:
            link.is_active = False
            db.session.add(
                TeacherAssignmentHistory(
                    appointment_id=appt.id,
                    teacher_id=tid,
                    action="removed",
                    teacher_name=link.teacher.name if link.teacher else "",
                    performed_by=_current_user_name(),
                    notes=(data.get("notes") or "Removed by staff").strip(),
                )
            )

    for idx, tid in enumerate(teacher_ids):
        if tid not in curr_map:
            t = Teacher.query.get(tid)
            db.session.add(
                AppointmentTeacher(
                    appointment_id=appt.id,
                    teacher_id=tid,
                    role_label="Primary Therapist" if idx == 0 else "Co-Therapist",
                    is_active=True,
                    assigned_by=_current_user_name(),
                )
            )
            db.session.add(
                TeacherAssignmentHistory(
                    appointment_id=appt.id,
                    teacher_id=tid,
                    action="assigned",
                    teacher_name=t.name if t else "",
                    performed_by=_current_user_name(),
                    notes=(data.get("notes") or "Assigned by staff").strip(),
                )
            )

    appt.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"appointment": appt.to_dict(include_history=True)})


@clinic_bp.route("/api/appointments/<int:aid>", methods=["DELETE"])
@require_roles("Admin", "Receptionist")
def delete_appointment(aid):
    appt = Appointment.query.get_or_404(aid)
    appt.status = "Cancelled"
    appt.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"ok": True, "appointment": appt.to_dict()})


# =====================================================================
# 6. Payments & Payment Slips (Feature 1)
# =====================================================================

@clinic_bp.route("/api/payments", methods=["GET"])
def list_payments():
    q = (request.args.get("q") or "").strip().lower()
    status = (request.args.get("status") or "").strip()
    mode = (request.args.get("payment_mode") or "").strip()
    patient_id = (request.args.get("patient_id") or "").strip()
    page, per_page = _parse_pagination()

    query = Payment.query
    if status and status != "All":
        query = query.filter_by(status=status)
    if mode and mode != "All":
        query = query.filter_by(payment_mode=mode)
    if patient_id and patient_id.isdigit():
        query = query.filter_by(patient_id=int(patient_id))

    all_rows = query.order_by(Payment.payment_date.desc(), Payment.id.desc()).all()
    filtered = []
    for p in all_rows:
        d = p.to_dict()
        if q:
            hay = f"{d['payment_code']} {d['patient_name']} {d['patient_code']} {d['phone']} {d['transaction_id']} {d['receipt_number'] or ''} {d['service_details']}".lower()
            if q not in hay:
                continue
        filtered.append(d)

    total_collected = round(sum(r["amount"] for r in filtered if r["status"] == "Paid"), 2)
    total_pending = round(sum(r["amount"] for r in filtered if r["status"] in ("Pending", "Partial")), 2)

    total = len(filtered)
    start = (page - 1) * per_page
    return jsonify({
        "payments": filtered[start : start + per_page],
        "summary": {
            "total_collected": total_collected,
            "total_pending": total_pending,
            "count": total,
        },
        "currency": get_clinic_settings().currency or "INR",
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


@clinic_bp.route("/api/payments", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def create_payment():
    data = request.get_json() or {}
    patient_id = data.get("patient_id")
    amount = data.get("amount")
    service_details = (data.get("service_details") or "").strip()
    transaction_id = (data.get("transaction_id") or "").strip()
    idempotency_key = (data.get("idempotency_key") or "").strip() or None
    status = (data.get("status") or "Paid").strip()

    if not patient_id or not service_details or amount in (None, ""):
        return jsonify({"error": "Patient, service details, and amount are required."}), 400
    try:
        amount_val = float(amount)
        if amount_val <= 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({"error": "Payment amount must be a positive number."}), 400

    # Duplicate guards: idempotency key or identical transaction_id
    if idempotency_key:
        dup = Payment.query.filter_by(idempotency_key=idempotency_key).first()
        if dup:
            return jsonify({"error": "Duplicate payment request prevented.", "payment": dup.to_dict()}), 409
    if transaction_id:
        dup_txn = Payment.query.filter_by(patient_id=int(patient_id), transaction_id=transaction_id).first()
        if dup_txn:
            return jsonify({"error": f"Duplicate transaction ID '{transaction_id}' already recorded ({dup_txn.payment_code}).", "payment": dup_txn.to_dict()}), 409

    patient = Patient.query.get(int(patient_id))
    if not patient:
        return jsonify({"error": "Patient not found."}), 404

    payment = Payment(
        payment_code=generate_unique_code(Payment, "payment_code", "PAY"),
        patient_id=patient.id,
        appointment_id=int(data["appointment_id"]) if data.get("appointment_id") else None,
        service_details=service_details,
        amount=amount_val,
        payment_date=(data.get("payment_date") or _today_str()).strip(),
        payment_mode=(data.get("payment_mode") or "UPI").strip(),
        transaction_id=transaction_id,
        status=status,
        notes=(data.get("notes") or "").strip(),
        recorded_by=_current_user_name(),
        idempotency_key=idempotency_key,
    )
    db.session.add(payment)
    db.session.flush()

    slip = None
    if status == "Paid" and bool(data.get("auto_generate_slip", True)):
        slip, _created = create_payment_slip_for_payment(payment, generation_mode="automatic", issued_by=_current_user_name())
        settings = get_clinic_settings()
        if settings.send_payment_receipt_whatsapp:
            rule = FollowUpRule.query.filter_by(trigger_event="payment_receipt", is_active=True).first()
            body = render_template_text(
                rule.message_body if rule else "Payment Received: {{patient_name}} paid {{amount}} via {{payment_mode}}. Receipt #: {{receipt_number}}.",
                {
                    "patient_name": patient.name,
                    "amount": f"{settings.currency} {amount_val:.2f}",
                    "payment_mode": payment.payment_mode,
                    "service_details": payment.service_details,
                    "receipt_number": slip.receipt_number,
                },
            )
            send_clinic_whatsapp_message(
                patient=patient,
                phone=patient.phone,
                recipient_name=patient.guardian_name or patient.name,
                message_type="payment_receipt",
                body_text=body,
                template_name=(rule.template_name if rule else settings.payment_template_name) or "clinic_payment_receipt",
                template_params=[patient.name, f"{settings.currency} {amount_val:.2f}", payment.payment_mode, payment.service_details, slip.receipt_number],
                use_template=True,
                appointment_id=payment.appointment_id,
                rule_id=rule.id if rule else None,
                socketio=_socketio_ref,
            )

    db.session.commit()
    return jsonify({
        "payment": payment.to_dict(),
        "slip": slip.to_dict() if slip else None,
        "message": f"Payment recorded.{f' Receipt {slip.receipt_number} generated automatically.' if slip else ''}",
    }), 201


@clinic_bp.route("/api/payments/<int:pid>", methods=["PUT"])
@require_roles("Admin", "Receptionist", "Manager")
def update_payment(pid):
    payment = Payment.query.get_or_404(pid)
    data = request.get_json() or {}
    old_status = payment.status
    for field in ("service_details", "payment_date", "payment_mode", "transaction_id", "status", "notes"):
        if field in data:
            setattr(payment, field, str(data[field] or "").strip())
    if "amount" in data:
        payment.amount = max(0.01, float(data["amount"]))
    payment.updated_at = datetime.now(timezone.utc)

    slip = payment.slip
    if payment.status == "Paid" and not slip and old_status != "Paid":
        slip, _created = create_payment_slip_for_payment(payment, generation_mode="automatic", issued_by=_current_user_name())
    elif slip:
        slip.payment_status = payment.status
        slip.payment_mode = payment.payment_mode
        slip.transaction_id = payment.transaction_id or ""
        slip.amount = payment.amount

    db.session.commit()
    return jsonify({"payment": payment.to_dict(), "slip": slip.to_dict() if slip else None})


@clinic_bp.route("/api/payment-slips", methods=["GET"])
def list_payment_slips():
    q = (request.args.get("q") or "").strip()
    patient_id = (request.args.get("patient_id") or "").strip()
    page, per_page = _parse_pagination()

    query = PaymentSlip.query
    if patient_id and patient_id.isdigit():
        query = query.filter_by(patient_id=int(patient_id))
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                PaymentSlip.receipt_number.ilike(like),
                PaymentSlip.patient_name_snapshot.ilike(like),
                PaymentSlip.phone_snapshot.ilike(like),
                PaymentSlip.patient_code_snapshot.ilike(like),
                PaymentSlip.transaction_id.ilike(like),
            )
        )

    query = query.order_by(PaymentSlip.issued_at.desc())
    total = query.count()
    items = query.offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        "slips": [s.to_dict() for s in items],
        "clinic": get_clinic_settings().to_dict(),
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


@clinic_bp.route("/api/payment-slips/generate", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def generate_manual_slip():
    data = request.get_json() or {}
    payment_id = data.get("payment_id")
    if not payment_id:
        return jsonify({"error": "payment_id is required."}), 400
    payment = Payment.query.get_or_404(int(payment_id))

    existing = PaymentSlip.query.filter_by(payment_id=payment.id).first()
    if existing:
        return jsonify({
            "error": f"Duplicate receipt prevented: Receipt {existing.receipt_number} already exists for this payment.",
            "slip": existing.to_dict(),
        }), 409

    slip, _created = create_payment_slip_for_payment(payment, generation_mode="manual", issued_by=_current_user_name())
    db.session.commit()
    return jsonify({"slip": slip.to_dict(), "message": f"Receipt {slip.receipt_number} generated."}), 201


@clinic_bp.route("/api/payment-slips/<int:sid>", methods=["GET"])
def get_payment_slip_detail(sid):
    slip = PaymentSlip.query.get_or_404(sid)
    return jsonify({"slip": slip.to_dict(), "clinic": get_clinic_settings().to_dict()})


@clinic_bp.route("/api/payment-slips/<int:sid>/pdf", methods=["GET"])
def download_payment_slip_pdf(sid):
    slip = PaymentSlip.query.get_or_404(sid)
    settings = get_clinic_settings()
    pdf_bytes = generate_payment_slip_pdf(slip, settings)
    download = request.args.get("download", "0") == "1"
    disposition = "attachment" if download else "inline"
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{slip.receipt_number}.pdf"',
            "Cache-Control": "no-store",
        },
    )


# =====================================================================
# 7. Reception Daily Checklist (Feature 3)
# =====================================================================

@clinic_bp.route("/api/checklist/daily", methods=["GET"])
def get_daily_checklist():
    date_str = (request.args.get("date") or _today_str()).strip()
    items = ChecklistItem.query.filter_by(is_active=True).order_by(ChecklistItem.sort_order.asc(), ChecklistItem.id.asc()).all()
    entries = {
        e.item_id: e
        for e in ChecklistEntry.query.filter_by(entry_date=date_str).all()
    }

    rows = []
    completed_count = 0
    for item in items:
        entry = entries.get(item.id)
        done = bool(entry and entry.is_completed)
        if done:
            completed_count += 1
        rows.append({
            "item_id": item.id,
            "title": item.title,
            "description": item.description or "",
            "category": item.category or "Operations",
            "sort_order": item.sort_order or 0,
            "is_completed": done,
            "completed_by": entry.completed_by if entry else "",
            "completed_at": entry.to_dict()["completed_at"] if entry else None,
            "notes": entry.notes if entry else "",
        })

    total = len(rows)
    pct = round((completed_count / total) * 100) if total else 0

    tomorrow = (datetime.strptime(date_str, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d") if len(date_str) == 10 else ""
    day_summary = {
        "appointments_count": Appointment.query.filter_by(appointment_date=date_str).count(),
        "tomorrow_appointments_count": Appointment.query.filter_by(appointment_date=tomorrow).count() if tomorrow else 0,
        "cancelled_rescheduled_count": Appointment.query.filter(
            Appointment.appointment_date == date_str, Appointment.status.in_(["Cancelled", "Rescheduled"])
        ).count(),
        "new_enquiries_count": PatientEnquiry.query.filter_by(status="New").count(),
        "pending_payments_count": Payment.query.filter(Payment.status.in_(["Pending", "Partial"])).count(),
        "feedback_pending_count": FeedbackRequest.query.filter_by(is_submitted=False).count(),
    }

    return jsonify({
        "date": date_str,
        "items": rows,
        "completed_count": completed_count,
        "pending_count": total - completed_count,
        "total_count": total,
        "completion_percentage": pct,
        "day_summary": day_summary,
    })


@clinic_bp.route("/api/checklist/toggle", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def toggle_checklist_item():
    data = request.get_json() or {}
    item_id = data.get("item_id")
    date_str = (data.get("date") or _today_str()).strip()
    is_completed = bool(data.get("is_completed", True))
    notes = (data.get("notes") or "").strip()

    if not item_id:
        return jsonify({"error": "item_id is required."}), 400
    item = ChecklistItem.query.get_or_404(int(item_id))

    entry = ChecklistEntry.query.filter_by(item_id=item.id, entry_date=date_str).first()
    if not entry:
        entry = ChecklistEntry(item_id=item.id, entry_date=date_str)
        db.session.add(entry)
    entry.is_completed = is_completed
    entry.completed_by = _current_user_name() if is_completed else ""
    entry.completed_at = datetime.now(timezone.utc) if is_completed else None
    if "notes" in data:
        entry.notes = notes

    db.session.commit()
    return jsonify({"entry": entry.to_dict()})


@clinic_bp.route("/api/checklist/history", methods=["GET"])
def checklist_history():
    days = min(30, max(3, int(request.args.get("days", 14))))
    active_total = ChecklistItem.query.filter_by(is_active=True).count()
    active_ids = {i.id for i in ChecklistItem.query.filter_by(is_active=True).all()}
    history = []
    now = datetime.now(timezone.utc)
    for offset in range(days):
        d_str = (now - timedelta(days=offset)).strftime("%Y-%m-%d")
        done = (
            ChecklistEntry.query.filter(
                ChecklistEntry.entry_date == d_str,
                ChecklistEntry.is_completed.is_(True),
                ChecklistEntry.item_id.in_(active_ids) if active_ids else False,
            ).count()
            if active_ids
            else 0
        )
        pct = round((done / active_total) * 100) if active_total else 0
        history.append({
            "date": d_str,
            "completed": done,
            "pending": max(0, active_total - done),
            "total": active_total,
            "percentage": pct,
        })
    return jsonify({"history": history})


@clinic_bp.route("/api/checklist/items", methods=["GET"])
def list_checklist_items():
    items = ChecklistItem.query.order_by(ChecklistItem.sort_order.asc(), ChecklistItem.id.asc()).all()
    return jsonify({"items": [i.to_dict() for i in items]})


@clinic_bp.route("/api/checklist/items", methods=["POST"])
@require_roles("Admin")
def create_checklist_item():
    data = request.get_json() or {}
    title = (data.get("title") or "").strip()
    if not title:
        return jsonify({"error": "Task title is required."}), 400
    next_order = (ChecklistItem.query.count() or 0) + 1
    item = ChecklistItem(
        title=title,
        description=(data.get("description") or "").strip(),
        category=(data.get("category") or "Operations").strip(),
        sort_order=int(data.get("sort_order") or next_order),
        is_active=bool(data.get("is_active", True)),
    )
    db.session.add(item)
    db.session.commit()
    return jsonify({"item": item.to_dict()}), 201


@clinic_bp.route("/api/checklist/items/<int:iid>", methods=["PUT"])
@require_roles("Admin")
def update_checklist_item(iid):
    item = ChecklistItem.query.get_or_404(iid)
    data = request.get_json() or {}
    for field in ("title", "description", "category"):
        if field in data:
            setattr(item, field, str(data[field] or "").strip())
    if "sort_order" in data:
        item.sort_order = int(data["sort_order"] or 0)
    if "is_active" in data:
        item.is_active = bool(data["is_active"])
    db.session.commit()
    return jsonify({"item": item.to_dict()})


@clinic_bp.route("/api/checklist/items/<int:iid>", methods=["DELETE"])
@require_roles("Admin")
def delete_checklist_item(iid):
    item = ChecklistItem.query.get_or_404(iid)
    item.is_active = False
    db.session.commit()
    return jsonify({"ok": True})


# =====================================================================
# 8. Follow-up Automation & WhatsApp Message History (Feature 5A)
# =====================================================================

@clinic_bp.route("/api/followups/rules", methods=["GET"])
def list_followup_rules():
    rules = FollowUpRule.query.order_by(FollowUpRule.id.asc()).all()
    return jsonify({"rules": [r.to_dict() for r in rules]})


@clinic_bp.route("/api/followups/rules/<int:rid>", methods=["PUT"])
@require_roles("Admin", "Manager")
def update_followup_rule(rid):
    rule = FollowUpRule.query.get_or_404(rid)
    data = request.get_json() or {}
    for field in ("name", "template_name", "message_body"):
        if field in data:
            setattr(rule, field, str(data[field] or "").strip())
    if "delay_hours" in data:
        rule.delay_hours = max(0, int(data["delay_hours"] or 0))
    if "use_template" in data:
        rule.use_template = bool(data["use_template"])
    if "is_active" in data:
        rule.is_active = bool(data["is_active"])
    rule.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"rule": rule.to_dict()})


@clinic_bp.route("/api/followups/logs", methods=["GET"])
def list_followup_logs():
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    mtype = (request.args.get("message_type") or "").strip()
    page, per_page = _parse_pagination()

    query = FollowUpMessageLog.query
    if status and status != "All":
        query = query.filter_by(status=status)
    if mtype and mtype != "All":
        query = query.filter_by(message_type=mtype)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                FollowUpMessageLog.recipient_name.ilike(like),
                FollowUpMessageLog.phone.ilike(like),
                FollowUpMessageLog.content.ilike(like),
                FollowUpMessageLog.template_name.ilike(like),
            )
        )

    query = query.order_by(FollowUpMessageLog.created_at.desc())
    total = query.count()
    items = query.offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        "logs": [l.to_dict() for l in items],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


@clinic_bp.route("/api/followups/send", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def send_manual_followup():
    data = request.get_json() or {}
    patient_id = data.get("patient_id")
    appointment_id = data.get("appointment_id")
    message_type = (data.get("message_type") or "first_session_followup").strip()

    patient = Patient.query.get(int(patient_id)) if patient_id else None
    appt = Appointment.query.get(int(appointment_id)) if appointment_id else None
    if not patient and appt:
        patient = appt.patient
    if not patient:
        return jsonify({"error": "Select a valid patient."}), 400

    settings = get_clinic_settings()
    rule_event_map = {
        "welcome": "registration",
        "confirmation": "appointment_confirmed",
        "reminder": "appointment_reminder",
        "first_session_followup": "first_session_followup",
        "feedback_request": "feedback_request",
        "payment_receipt": "payment_receipt",
    }
    rule = FollowUpRule.query.filter_by(trigger_event=rule_event_map.get(message_type, message_type)).first()
    therapist = appt.to_dict()["teacher_names"] if appt else "our care team"

    vars_map = {
        "clinic_name": settings.clinic_name,
        "patient_name": patient.name,
        "guardian_name": patient.guardian_name or "Parent/Guardian",
        "patient_code": patient.patient_code,
        "service_name": appt.service_name if appt else (patient.primary_service or "Therapy"),
        "date": appt.appointment_date if appt else _today_str(),
        "time": f"{appt.start_time}-{appt.end_time}" if appt else "",
        "therapist": therapist or "our care team",
    }

    template_name = (data.get("template_name") or (rule.template_name if rule else "")).strip()
    raw_body = (data.get("message_body") or (rule.message_body if rule else "")).strip()
    if not raw_body:
        raw_body = "Hello {{guardian_name}}, this is a care update from {{clinic_name}} regarding {{patient_name}}."
    body_text = render_template_text(raw_body, vars_map)

    params = [vars_map["guardian_name"], vars_map["patient_name"], therapist or "our care team"]
    if message_type == "welcome":
        params = [vars_map["guardian_name"], vars_map["patient_name"], vars_map["patient_code"], vars_map["clinic_name"]]
    elif message_type in ("confirmation", "reminder"):
        params = [vars_map["patient_name"], vars_map["service_name"], vars_map["date"], vars_map["time"], vars_map["therapist"]]

    log = send_clinic_whatsapp_message(
        patient=patient,
        phone=patient.phone,
        recipient_name=patient.guardian_name or patient.name,
        message_type=message_type,
        body_text=body_text,
        template_name=template_name,
        template_params=params,
        use_template=bool(data.get("use_template", True)),
        appointment_id=appt.id if appt else None,
        rule_id=rule.id if rule else None,
        socketio=_socketio_ref,
    )
    db.session.commit()
    return jsonify({"log": log.to_dict()}), 201


@clinic_bp.route("/api/followups/logs/<int:lid>/retry", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def retry_followup_log(lid):
    log = FollowUpMessageLog.query.get_or_404(lid)
    if log.status != "failed":
        return jsonify({"error": "Only failed messages can be retried."}), 400
    params = json.loads(log.template_params_json or "[]")
    new_log = send_clinic_whatsapp_message(
        patient=log.patient,
        phone=log.phone,
        recipient_name=log.recipient_name,
        message_type=log.message_type,
        body_text=log.content,
        template_name=log.template_name,
        template_params=params or None,
        use_template=bool(log.template_name),
        appointment_id=log.appointment_id,
        rule_id=log.rule_id,
        socketio=_socketio_ref,
    )
    new_log.retry_count = (log.retry_count or 0) + 1
    db.session.commit()
    return jsonify({"log": new_log.to_dict()})


@clinic_bp.route("/api/followups/process-reminders", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def process_due_reminders():
    """Dispatch WhatsApp template reminders for tomorrow's active appointments."""
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    settings = get_clinic_settings()
    rule = FollowUpRule.query.filter_by(trigger_event="appointment_reminder", is_active=True).first()
    if not rule:
        return jsonify({"sent": 0, "message": "Appointment reminder rule is disabled."})

    appts = Appointment.query.filter(
        Appointment.appointment_date == tomorrow,
        Appointment.status.in_(["Scheduled", "Confirmed", "Rescheduled"]),
    ).all()

    sent_count = 0
    for appt in appts:
        already = FollowUpMessageLog.query.filter_by(
            appointment_id=appt.id, message_type="reminder"
        ).first()
        if already:
            continue
        ad = appt.to_dict()
        therapist = ad["teacher_names"] or "Assigned Therapist"
        body = render_template_text(
            rule.message_body,
            {
                "patient_name": ad["patient_name"],
                "service_name": ad["service_name"],
                "date": ad["appointment_date"],
                "time": f"{ad['start_time']} - {ad['end_time']}",
                "therapist": therapist,
                "clinic_name": settings.clinic_name,
            },
        )
        send_clinic_whatsapp_message(
            patient=appt.patient,
            phone=appt.patient.phone,
            recipient_name=appt.patient.guardian_name or appt.patient.name,
            message_type="reminder",
            body_text=body,
            template_name=rule.template_name or settings.reminder_template_name,
            template_params=[ad["patient_name"], ad["service_name"], ad["appointment_date"], f"{ad['start_time']}-{ad['end_time']}", therapist],
            use_template=True,
            appointment_id=appt.id,
            rule_id=rule.id,
            socketio=_socketio_ref,
        )
        sent_count += 1

    db.session.commit()
    return jsonify({"sent": sent_count, "target_date": tomorrow, "message": f"Dispatched {sent_count} appointment reminder(s) for {tomorrow}."})


@clinic_bp.route("/api/whatsapp/history", methods=["GET"])
def whatsapp_message_history():
    q = (request.args.get("q") or "").strip().lower()
    direction = (request.args.get("direction") or "All").strip()
    status = (request.args.get("status") or "All").strip()
    page, per_page = _parse_pagination()

    msgs = (
        Message.query.order_by(Message.created_at.desc())
        .limit(500)
        .all()
    )
    convs = {c.id: c for c in Conversation.query.all()}

    results = []
    for m in msgs:
        conv = convs.get(m.conversation_id)
        contact_name = conv.group_name if (conv and conv.is_group) else (conv.contact.name if (conv and conv.contact) else "Unknown")
        phone = "" if (conv and conv.is_group) else (conv.contact.phone if (conv and conv.contact) else "")
        dir_label = "Incoming" if m.sender_type == "contact" else "Outgoing"

        if direction != "All" and dir_label != direction:
            continue
        if status != "All" and (m.status or "").lower() != status.lower():
            continue
        if q:
            hay = f"{contact_name} {phone} {m.content} {m.sender_name} {m.wa_message_id}".lower()
            if q not in hay:
                continue

        d = m.to_dict()
        d["contact_name"] = contact_name
        d["phone"] = phone
        d["direction"] = dir_label
        results.append(d)

    total = len(results)
    start = (page - 1) * per_page
    return jsonify({
        "messages": results[start : start + per_page],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": (total + per_page - 1) // per_page if total else 1,
        },
    })


# =====================================================================
# 9. Feedback Requests & Public Feedback Form (Feature 5B)
# =====================================================================

@clinic_bp.route("/api/feedback", methods=["GET"])
def list_feedback():
    q = (request.args.get("q") or "").strip().lower()
    feedbacks = PatientFeedback.query.order_by(PatientFeedback.submitted_at.desc()).all()
    rows = []
    for f in feedbacks:
        d = f.to_dict()
        if q:
            hay = f"{d['patient_name']} {d['guardian_name']} {d['therapist_name']} {d['comments']}".lower()
            if q not in hay:
                continue
        rows.append(d)

    count = len(feedbacks)
    avg_overall = round(sum(f.overall_rating for f in feedbacks) / count, 2) if count else 0
    avg_staff = round(sum(f.staff_rating for f in feedbacks) / count, 2) if count else 0
    avg_therapy = round(sum(f.therapy_rating for f in feedbacks) / count, 2) if count else 0
    five_star = sum(1 for f in feedbacks if f.overall_rating == 5)

    settings = get_clinic_settings()
    base_url = settings.public_app_url or "http://localhost:3000"
    requests_list = FeedbackRequest.query.order_by(FeedbackRequest.created_at.desc()).limit(50).all()

    return jsonify({
        "feedbacks": rows,
        "requests": [r.to_dict(base_url=base_url) for r in requests_list],
        "summary": {
            "total_responses": count,
            "average_overall": avg_overall,
            "average_staff": avg_staff,
            "average_therapy": avg_therapy,
            "average_combined": round((avg_overall + avg_staff + avg_therapy) / 3.0, 2) if count else 0,
            "five_star_count": five_star,
            "pending_requests": FeedbackRequest.query.filter_by(is_submitted=False).count(),
        },
    })


@clinic_bp.route("/api/feedback/requests", methods=["POST"])
@require_roles("Admin", "Receptionist", "Manager")
def create_feedback_request():
    data = request.get_json() or {}
    patient_id = data.get("patient_id")
    appointment_id = data.get("appointment_id")
    send_whatsapp = bool(data.get("send_whatsapp", True))

    patient = Patient.query.get(int(patient_id)) if patient_id else None
    appt = Appointment.query.get(int(appointment_id)) if appointment_id else None
    if not patient and appt:
        patient = appt.patient
    if not patient:
        return jsonify({"error": "Select a valid patient."}), 400

    # Prevent duplicate unsubmitted request for same appointment
    if appt:
        existing = FeedbackRequest.query.filter_by(appointment_id=appt.id).first()
        if existing:
            settings = get_clinic_settings()
            return jsonify({
                "request": existing.to_dict(base_url=settings.public_app_url or "http://localhost:3000"),
                "already_exists": True,
                "message": "A feedback link already exists for this appointment.",
            })

    therapist_names = (appt.to_dict()["teacher_names"] if appt else "") or (data.get("therapist_names") or "Clinic Care Team")
    appt_date = appt.appointment_date if appt else (data.get("appointment_date") or _today_str())

    req_obj = FeedbackRequest(
        token=uuid.uuid4().hex,
        patient_id=patient.id,
        appointment_id=appt.id if appt else None,
        therapist_names=therapist_names,
        appointment_date=appt_date,
        is_submitted=False,
        sent_at=datetime.now(timezone.utc) if send_whatsapp else None,
    )
    db.session.add(req_obj)
    db.session.flush()

    settings = get_clinic_settings()
    base_url = settings.public_app_url or "http://localhost:3000"
    feedback_url = f"{base_url.rstrip('/')}/feedback/{req_obj.token}"

    wa_log = None
    if send_whatsapp:
        rule = FollowUpRule.query.filter_by(trigger_event="feedback_request", is_active=True).first()
        body_tpl = (
            rule.message_body
            if rule and rule.message_body
            else "Hello {{guardian_name}}, thank you for visiting {{clinic_name}} with {{patient_name}}. Please share your feedback here: {{feedback_url}}"
        )
        body = render_template_text(
            body_tpl,
            {
                "guardian_name": patient.guardian_name or "Parent/Guardian",
                "clinic_name": settings.clinic_name,
                "patient_name": patient.name,
                "feedback_url": feedback_url,
            },
        )
        wa_log = send_clinic_whatsapp_message(
            patient=patient,
            phone=patient.phone,
            recipient_name=patient.guardian_name or patient.name,
            message_type="feedback_request",
            body_text=body,
            template_name=(rule.template_name if rule else settings.feedback_template_name) or "clinic_feedback_request",
            template_params=[patient.guardian_name or patient.name, settings.clinic_name, patient.name, feedback_url],
            use_template=True,
            appointment_id=appt.id if appt else None,
            rule_id=rule.id if rule else None,
            socketio=_socketio_ref,
        )

    db.session.commit()
    return jsonify({
        "request": req_obj.to_dict(base_url=base_url),
        "whatsapp_log": wa_log.to_dict() if wa_log else None,
    }), 201


@clinic_bp.route("/api/public/feedback/<string:token>", methods=["GET"])
def public_get_feedback_form(token):
    req_obj = FeedbackRequest.query.filter_by(token=token).first()
    if not req_obj:
        return jsonify({"error": "Invalid or expired feedback link."}), 404
    settings = get_clinic_settings()
    return jsonify({
        "clinic_name": settings.clinic_name,
        "patient_name": req_obj.patient.name if req_obj.patient else "",
        "guardian_name": req_obj.patient.guardian_name if req_obj.patient else "",
        "therapist_name": req_obj.therapist_names or "",
        "appointment_date": req_obj.appointment_date or "",
        "is_submitted": bool(req_obj.is_submitted),
    })


@clinic_bp.route("/api/public/feedback/<string:token>", methods=["POST"])
def public_submit_feedback(token):
    req_obj = FeedbackRequest.query.filter_by(token=token).first()
    if not req_obj:
        return jsonify({"error": "Invalid or expired feedback link."}), 404
    if req_obj.is_submitted or PatientFeedback.query.filter_by(request_id=req_obj.id).first():
        return jsonify({"error": "Feedback has already been submitted for this session. Thank you!"}), 409

    data = request.get_json() or {}
    try:
        overall = int(data.get("overall_rating", 0))
        staff = int(data.get("staff_rating", 0))
        therapy = int(data.get("therapy_rating", 0))
    except (ValueError, TypeError):
        return jsonify({"error": "Ratings must be numbers between 1 and 5."}), 400

    if not all(1 <= r <= 5 for r in (overall, staff, therapy)):
        return jsonify({"error": "All ratings (Overall, Staff Behaviour, Therapy Satisfaction) must be between 1 and 5."}), 400

    fb = PatientFeedback(
        request_id=req_obj.id,
        patient_id=req_obj.patient_id,
        appointment_id=req_obj.appointment_id,
        patient_name=(data.get("patient_name") or (req_obj.patient.name if req_obj.patient else "")).strip(),
        guardian_name=(data.get("guardian_name") or (req_obj.patient.guardian_name if req_obj.patient else "")).strip(),
        therapist_name=(data.get("therapist_name") or req_obj.therapist_names or "").strip(),
        appointment_date=(data.get("appointment_date") or req_obj.appointment_date or "").strip(),
        overall_rating=overall,
        staff_rating=staff,
        therapy_rating=therapy,
        comments=(data.get("comments") or "").strip()[:2000],
    )
    req_obj.is_submitted = True
    db.session.add(fb)
    db.session.add(
        ActivityLog(
            event_type="feedback",
            title=f"Feedback submitted by {fb.guardian_name or fb.patient_name}",
            description=f"Overall: {overall}/5 | Staff: {staff}/5 | Therapy: {therapy}/5",
            status="success",
        )
    )
    db.session.commit()
    return jsonify({"ok": True, "message": "Thank you for sharing your valuable feedback!", "feedback": fb.to_dict()}), 201

from datetime import datetime, timedelta, timezone
import io
import json
import logging
import os
import random
import uuid

try:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (
        HRFlowable,
        Paragraph,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )
    _HAS_REPORTLAB = True
except ImportError:
    _HAS_REPORTLAB = False

from models import (
    ActivityLog,
    Appointment,
    AppointmentTeacher,
    ClinicSettings,
    Contact,
    Conversation,
    FollowUpMessageLog,
    FollowUpRule,
    IntegrationSettings,
    Message,
    Patient,
    Payment,
    PaymentSlip,
    Teacher,
    Template,
    db,
)
from whatsapp_cloud import WhatsAppCloudClient

logger = logging.getLogger("clinic_services")

DAY_ABBR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
AVATAR_COLORS = ["#2563EB", "#4F46E5", "#0284C7", "#7C3AED", "#0D9488", "#1D4ED8"]


def normalize_phone(raw_phone: str) -> str:
    """Normalize phone into digits-only canonical key (last 10 digits if >10 for duplicate check)."""
    digits = "".join(ch for ch in (raw_phone or "") if ch.isdigit())
    if len(digits) > 10:
        # Preserve country code for full E.164 display, but key on digits
        return digits
    return digits


def phone_last10(raw_phone: str) -> str:
    digits = "".join(ch for ch in (raw_phone or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else digits


def format_display_phone(raw_phone: str) -> str:
    cleaned = (raw_phone or "").strip()
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if not digits:
        return ""
    if cleaned.startswith("+"):
        return f"+{digits}"
    if len(digits) == 10:
        return f"+91{digits}"
    return f"+{digits}"


def get_clinic_settings() -> ClinicSettings:
    settings = ClinicSettings.query.first()
    if not settings:
        settings = ClinicSettings()
        db.session.add(settings)
        db.session.commit()
    return settings


def generate_unique_code(model, column_name: str, prefix: str) -> str:
    year = datetime.now(timezone.utc).strftime("%Y")
    base_prefix = f"{prefix}-{year}-"
    col = getattr(model, column_name)
    existing = db.session.query(col).filter(col.like(f"{base_prefix}%")).all()
    max_num = 0
    for (val,) in existing:
        if not val:
            continue
        tail = str(val).replace(base_prefix, "")
        if tail.isdigit():
            max_num = max(max_num, int(tail))
    return f"{base_prefix}{max_num + 1:04d}"


def find_patient_by_phone(raw_phone: str) -> Patient | None:
    norm = normalize_phone(raw_phone)
    last10 = phone_last10(raw_phone)
    if not norm:
        return None
    p = Patient.query.filter_by(phone_normalized=norm).first()
    if p:
        return p
    if last10 and len(last10) == 10:
        candidates = Patient.query.filter(Patient.phone_normalized.like(f"%{last10}")).all()
        for c in candidates:
            if phone_last10(c.phone_normalized) == last10:
                return c
    return None


def find_or_create_contact_and_conversation(
    name: str,
    phone: str,
    email: str = "",
    segment: str = "Patients",
    notes: str = "",
) -> tuple[Contact, Conversation]:
    display_phone = format_display_phone(phone)
    last10 = phone_last10(phone)
    digits = normalize_phone(phone)

    contact = Contact.query.filter(
        Contact.phone.in_([phone.strip(), display_phone, digits, f"+{digits}"])
    ).first()
    if not contact and last10 and len(last10) == 10:
        all_contacts = Contact.query.filter(Contact.phone.like(f"%{last10}")).all()
        for c in all_contacts:
            if phone_last10(c.phone) == last10:
                contact = c
                break

    if not contact:
        contact = Contact(
            name=name,
            phone=display_phone or phone.strip(),
            email=email or "",
            company="Clinic Patient",
            segment=segment,
            tags_json=json.dumps(["Patient"]),
            avatar_color=random.choice(AVATAR_COLORS),
            notes=notes or "Registered clinic patient.",
        )
        db.session.add(contact)
        db.session.flush()
    else:
        tags = json.loads(contact.tags_json or "[]")
        if "Patient" not in tags:
            tags.append("Patient")
            contact.tags_json = json.dumps(tags)

    conv = Conversation.query.filter_by(contact_id=contact.id, is_group=False).first()
    if not conv:
        conv = Conversation(
            contact_id=contact.id,
            is_group=False,
            last_message_preview="Patient account linked",
            last_message_sender="system",
            last_message_status="read",
        )
        db.session.add(conv)
        db.session.flush()

    return contact, conv


def is_customer_service_window_open(conv: Conversation | None) -> bool:
    if not conv or conv.is_group or not conv.id:
        return False
    last_inbound = (
        db.session.query(db.func.max(Message.created_at))
        .filter(Message.conversation_id == conv.id, Message.sender_type == "contact")
        .scalar()
    )
    if last_inbound is None:
        return False
    if last_inbound.tzinfo is None:
        last_inbound = last_inbound.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - last_inbound) < timedelta(hours=24)


def render_template_text(body: str, variables: dict) -> str:
    text = body or ""
    for k, v in variables.items():
        text = text.replace(f"{{{{{k}}}}}", str(v if v is not None else ""))
    return text


def send_clinic_whatsapp_message(
    patient: Patient | None,
    phone: str,
    recipient_name: str,
    message_type: str,
    body_text: str,
    template_name: str = "",
    template_params: list[str] | None = None,
    use_template: bool = True,
    appointment_id: int | None = None,
    rule_id: int | None = None,
    socketio=None,
) -> FollowUpMessageLog:
    """
    Dispatch a clinic WhatsApp message using Meta Business Cloud API safely.
    Always uses approved templates for business-initiated messages when the
    24-hour customer service window is closed (or when use_template=True).
    """
    display_phone = format_display_phone(phone)
    contact, conv = find_or_create_contact_and_conversation(
        name=recipient_name or (patient.name if patient else "Patient"),
        phone=display_phone,
        email=patient.email if patient else "",
    )

    wa_settings = IntegrationSettings.query.first()
    client = WhatsAppCloudClient(
        wa_settings.phone_number_id if wa_settings else "",
        wa_settings.access_token_secret if wa_settings else "",
        wa_settings.api_version if wa_settings else "v20.0",
    )

    window_open = is_customer_service_window_open(conv)
    template_obj = Template.query.filter_by(name=template_name).first() if template_name else None
    template_lang = template_obj.language if template_obj else "en_US"

    delivery_mode = "sandbox"
    status = "sent"
    wamid = ""
    error_message = ""
    used_template = template_name if (use_template or not window_open) else ""

    if client.is_live_configured:
        if not WhatsAppCloudClient.is_valid_e164_phone(display_phone):
            delivery_mode = "live_template" if used_template else "live_text"
            status = "failed"
            error_message = f"Invalid E.164 phone number '{display_phone}'. Include country code (e.g. +919876543210)."
        elif not window_open or use_template:
            if not template_name:
                delivery_mode = "live_template"
                status = "failed"
                error_message = "24-hour customer service window is closed and no approved WhatsApp template is configured."
            else:
                delivery_mode = "live_template"
                res = client.send_template_message(
                    display_phone,
                    template_name,
                    template_lang,
                    template_params or None,
                )
                status = res.get("status", "failed")
                wamid = res.get("wamid", "")
                if status == "failed":
                    error_message = res.get("error", "Meta template dispatch failed.")
                elif template_obj:
                    template_obj.usage_count = (template_obj.usage_count or 0) + 1
        else:
            delivery_mode = "live_text"
            res = client.send_text_message(display_phone, body_text)
            status = res.get("status", "failed")
            wamid = res.get("wamid", "")
            if status == "failed":
                error_message = res.get("error", "Meta text message dispatch failed.")
    else:
        delivery_mode = "sandbox"
        status = "sent"
        wamid = f"wamid.sandbox.{uuid.uuid4().hex[:16]}"

    now = datetime.now(timezone.utc)
    # Persist into unified WhatsApp messages thread so chat & history stay in sync
    msg = Message(
        conversation_id=conv.id,
        sender_type="automation",
        sender_name=f"Clinic Automation ({message_type.replace('_', ' ').title()})",
        content=body_text,
        msg_type="template" if used_template else "text",
        status="failed" if status == "failed" else ("sent" if client.is_live_configured else "delivered"),
        wa_message_id=wamid,
        error_message=error_message,
        created_at=now,
    )
    db.session.add(msg)
    conv.last_message_preview = body_text[:95]
    conv.last_message_sender = "agent"
    conv.last_message_status = msg.status
    conv.last_message_at = now

    log = FollowUpMessageLog(
        rule_id=rule_id,
        patient_id=patient.id if patient else None,
        appointment_id=appointment_id,
        conversation_id=conv.id,
        recipient_name=recipient_name or (patient.name if patient else ""),
        phone=display_phone,
        message_type=message_type,
        template_name=used_template,
        template_params_json=json.dumps(template_params or []),
        content=body_text,
        delivery_mode=delivery_mode,
        status=status,
        wa_message_id=wamid,
        error_message=error_message,
        scheduled_for=now,
        sent_at=now if status != "failed" else None,
    )
    db.session.add(log)
    db.session.add(
        ActivityLog(
            event_type="clinic_whatsapp",
            title=f"WhatsApp {message_type.replace('_', ' ').title()} ({status})",
            description=f"To {recipient_name} ({display_phone}) via {delivery_mode}. {error_message}".strip(),
            status="error" if status == "failed" else "success",
        )
    )
    db.session.flush()

    if socketio:
        try:
            socketio.emit("message:new", msg.to_dict())
            socketio.emit("conversation:updated", conv.to_dict())
        except Exception:
            pass

    return log


def create_patient_account(
    name: str,
    phone: str,
    guardian_name: str = "",
    email: str = "",
    age: str = "",
    gender: str = "",
    date_of_birth: str = "",
    address: str = "",
    medical_notes: str = "",
    primary_service: str = "",
    creation_source: str = "manual",
    enquiry_id: int | None = None,
    created_by: str = "System",
    send_welcome: bool | None = None,
    socketio=None,
) -> tuple[Patient | None, str | None, bool]:
    """
    Create a unique patient record linked to WhatsApp contact/conversation.
    Returns (patient, error_message, was_created).
    """
    clean_name = (name or "").strip()
    display_phone = format_display_phone(phone)
    norm_phone = normalize_phone(phone)

    if not clean_name:
        return None, "Patient name is required.", False
    if not norm_phone or len(norm_phone) < 7:
        return None, "A valid phone number is required.", False

    existing = find_patient_by_phone(phone)
    if existing:
        return existing, f"A patient account already exists for this phone number ({existing.patient_code} - {existing.name}).", False

    settings = get_clinic_settings()
    patient_code = generate_unique_code(Patient, "patient_code", settings.patient_id_prefix or "PAT")
    contact, _conv = find_or_create_contact_and_conversation(
        name=clean_name,
        phone=display_phone,
        email=email,
        segment="Patients",
        notes=f"Patient ID: {patient_code}. Guardian: {guardian_name or 'N/A'}.",
    )

    patient = Patient(
        patient_code=patient_code,
        name=clean_name,
        guardian_name=(guardian_name or "").strip(),
        phone=display_phone,
        phone_normalized=norm_phone,
        email=(email or "").strip(),
        age=str(age or "").strip(),
        gender=(gender or "").strip(),
        date_of_birth=(date_of_birth or "").strip(),
        address=(address or "").strip(),
        medical_notes=(medical_notes or "").strip(),
        primary_service=(primary_service or "").strip(),
        status="Active",
        creation_source=creation_source,
        contact_id=contact.id,
        enquiry_id=enquiry_id,
        created_by=created_by,
    )
    db.session.add(patient)
    db.session.flush()

    db.session.add(
        ActivityLog(
            event_type="patient",
            title=f"Patient registered: {patient.name} ({patient.patient_code})",
            description=f"Source: {creation_source} | Guardian: {patient.guardian_name or 'N/A'} | Phone: {patient.phone}",
            status="success",
        )
    )

    should_send = settings.send_welcome_whatsapp if send_welcome is None else bool(send_welcome)
    if should_send:
        rule = FollowUpRule.query.filter_by(trigger_event="registration", is_active=True).first()
        tpl_name = (rule.template_name if rule else settings.welcome_template_name) or "clinic_patient_welcome"
        body_tpl = (
            rule.message_body
            if rule and rule.message_body
            else "Welcome to {{clinic_name}}, {{guardian_name}}. Patient account for {{patient_name}} has been created (ID: {{patient_code}}). Reply here for appointments or support."
        )
        body_text = render_template_text(
            body_tpl,
            {
                "clinic_name": settings.clinic_name,
                "guardian_name": patient.guardian_name or "Parent/Guardian",
                "patient_name": patient.name,
                "patient_code": patient.patient_code,
            },
        )
        send_clinic_whatsapp_message(
            patient=patient,
            phone=patient.phone,
            recipient_name=patient.guardian_name or patient.name,
            message_type="welcome",
            body_text=body_text,
            template_name=tpl_name,
            template_params=[patient.guardian_name or patient.name, patient.name, patient.patient_code, settings.clinic_name],
            use_template=rule.use_template if rule else True,
            rule_id=rule.id if rule else None,
            socketio=socketio,
        )

    return patient, None, True


def _time_to_minutes(hhmm: str) -> int:
    try:
        parts = (hhmm or "00:00").strip().split(":")
        return int(parts[0]) * 60 + int(parts[1])
    except (ValueError, IndexError):
        return 0


def minutes_to_time(total_minutes: int) -> str:
    total_minutes = max(0, min(23 * 60 + 59, total_minutes))
    return f"{total_minutes // 60:02d}:{total_minutes % 60:02d}"


def check_teacher_availability(
    teacher: Teacher,
    date_str: str,
    start_time: str,
    end_time: str,
    service_name: str = "",
    exclude_appointment_id: int | None = None,
) -> tuple[bool, str]:
    """
    Validate if a teacher is eligible and free for the requested slot.
    Returns (is_available, reason).
    """
    if not teacher or (teacher.status or "Active") != "Active":
        return False, "Teacher is inactive."

    # Service eligibility check
    assigned_services = json.loads(teacher.assigned_services_json or "[]")
    if service_name and assigned_services:
        normalized_target = service_name.strip().lower()
        matches = any(
            s.strip().lower() == normalized_target
            or normalized_target in s.strip().lower()
            or s.strip().lower() in normalized_target
            for s in assigned_services
            if s
        )
        if not matches:
            return False, f"Not assigned to '{service_name}'."

    # Day-of-week check
    try:
        dt = datetime.strptime(date_str, "%Y-%m-%d")
        day_name = DAY_ABBR[dt.weekday()]
    except ValueError:
        return False, "Invalid date format."

    avail_days = [d.strip()[:3].title() for d in json.loads(teacher.available_days_json or "[]") if d]
    if avail_days and day_name not in avail_days:
        return False, f"Unavailable on {day_name} (works: {', '.join(avail_days)})."

    # Working hours check
    req_start = _time_to_minutes(start_time)
    req_end = _time_to_minutes(end_time)
    if req_end <= req_start:
        return False, "End time must be after start time."

    work_start = _time_to_minutes(teacher.available_start or "09:00")
    work_end = _time_to_minutes(teacher.available_end or "17:00")
    if req_start < work_start or req_end > work_end:
        return False, f"Outside working hours ({teacher.available_start} - {teacher.available_end})."

    # Double-booking conflict check
    links = (
        AppointmentTeacher.query.join(Appointment, AppointmentTeacher.appointment_id == Appointment.id)
        .filter(
            AppointmentTeacher.teacher_id == teacher.id,
            AppointmentTeacher.is_active.is_(True),
            Appointment.appointment_date == date_str,
            Appointment.status.notin_(["Cancelled", "No-Show"]),
        )
        .all()
    )
    for link in links:
        if exclude_appointment_id and link.appointment_id == exclude_appointment_id:
            continue
        appt = link.appointment
        a_start = _time_to_minutes(appt.start_time)
        a_end = _time_to_minutes(appt.end_time)
        if req_start < a_end and req_end > a_start:
            return False, f"Already booked ({appt.start_time}-{appt.end_time}, {appt.appointment_code})."

    return True, "Available"


def create_payment_slip_for_payment(
    payment: Payment,
    generation_mode: str = "manual",
    issued_by: str = "System",
) -> tuple[PaymentSlip, bool]:
    """
    Create a payment slip for a payment, preventing duplicates via unique payment_id.
    Returns (slip, was_created).
    """
    existing = PaymentSlip.query.filter_by(payment_id=payment.id).first()
    if existing:
        return existing, False

    settings = get_clinic_settings()
    receipt_number = generate_unique_code(PaymentSlip, "receipt_number", settings.receipt_prefix or "RCP")
    patient = payment.patient or Patient.query.get(payment.patient_id)

    slip = PaymentSlip(
        receipt_number=receipt_number,
        payment_id=payment.id,
        patient_id=payment.patient_id,
        patient_code_snapshot=patient.patient_code if patient else "",
        patient_name_snapshot=patient.name if patient else "Unknown Patient",
        guardian_name_snapshot=patient.guardian_name if patient else "",
        phone_snapshot=patient.phone if patient else "",
        payment_date=payment.payment_date,
        amount=float(payment.amount or 0),
        payment_mode=payment.payment_mode,
        service_details=payment.service_details,
        transaction_id=payment.transaction_id or "",
        payment_status=payment.status,
        generation_mode=generation_mode,
        issued_by=issued_by,
    )
    db.session.add(slip)
    db.session.flush()

    db.session.add(
        ActivityLog(
            event_type="payment_slip",
            title=f"Payment slip generated: {receipt_number}",
            description=f"{slip.patient_name_snapshot} | {settings.currency} {slip.amount:.2f} | {slip.payment_mode} ({generation_mode})",
            status="success",
        )
    )
    return slip, True


def _pdf_escape(text: str) -> str:
    s = str(text or "").replace("\r", " ").replace("\n", " ")
    # Replace non-ASCII currency/punctuation cleanly for standard Type1 Helvetica
    s = s.replace("\u20b9", "INR ").replace("\u2013", "-").replace("\u2014", "-")
    s = s.encode("latin-1", "replace").decode("latin-1")
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _generate_pure_python_pdf(slip: PaymentSlip, settings: ClinicSettings) -> bytes:
    """
    Dependency-free standards-compliant PDF 1.4 generator for A4 payment receipts.
    Produces a crisp, printable healthcare payment receipt using standard PDF fonts.
    """
    page_w, page_h = 595.28, 841.89  # A4 in points
    margin = 42.0
    content_w = page_w - 2 * margin
    cmds: list[str] = []

    def set_fill(r, g, b):
        cmds.append(f"{r:.3f} {g:.3f} {b:.3f} rg")

    def set_stroke(r, g, b, lw=0.75):
        cmds.append(f"{lw:.2f} w {r:.3f} {g:.3f} {b:.3f} RG")

    def rect(x, y, w, h, fill=False, stroke=True):
        op = "B" if (fill and stroke) else ("f" if fill else "S")
        cmds.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re {op}")

    def line(x1, y1, x2, y2):
        cmds.append(f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")

    def text(x, y, txt, size=9.5, font="F1"):
        cmds.append(f"BT /{font} {size:.1f} Tf {x:.2f} {y:.2f} Td ({_pdf_escape(txt)}) Tj ET")

    def text_right(xr, y, txt, size=9.5, font="F1"):
        # Approximate Helvetica width cleanly for right alignment
        avg = size * (0.53 if font == "F2" else 0.49)
        est_w = len(_pdf_escape(txt)) * avg
        text(max(margin, xr - est_w), y, txt, size=size, font=font)

    def text_center(xc, y, txt, size=9.5, font="F1"):
        avg = size * (0.53 if font == "F2" else 0.49)
        est_w = len(_pdf_escape(txt)) * avg
        text(xc - est_w / 2.0, y, txt, size=size, font=font)

    currency = settings.currency or "INR"

    # Outer subtle border card
    set_stroke(0.886, 0.910, 0.941, 1.0)
    rect(margin - 12, 48, content_w + 24, page_h - 90, fill=False, stroke=True)

    # Top brand accent bar
    set_fill(0.145, 0.388, 0.922)  # Blue 600
    rect(margin - 12, page_h - 50, content_w + 24, 8, fill=True, stroke=False)

    # Header section
    y = page_h - 82
    set_fill(0.118, 0.227, 0.541)  # Indigo/Blue dark
    text(margin, y, settings.clinic_name or "CareBridge Child Therapy Center", size=16.5, font="F2")
    set_fill(0.310, 0.275, 0.898)  # Indigo 600
    text_right(page_w - margin, y + 2, "PAYMENT RECEIPT", size=13, font="F2")

    set_fill(0.392, 0.455, 0.545)  # Slate 500
    text(margin, y - 16, settings.clinic_address or "", size=8.5, font="F1")
    text(margin, y - 28, f"Phone: {settings.clinic_phone or ''}  |  Email: {settings.clinic_email or ''}", size=8.5, font="F1")
    text(margin, y - 40, f"Reg. No: {settings.clinic_reg_number or 'N/A'}", size=8.5, font="F1")

    set_fill(0.059, 0.090, 0.165)
    text_right(page_w - margin, y - 16, f"Receipt #: {slip.receipt_number}", size=9.5, font="F2")
    set_fill(0.392, 0.455, 0.545)
    text_right(page_w - margin, y - 28, f"Payment Date: {slip.payment_date}", size=8.8, font="F1")
    if (slip.payment_status or "").lower() == "paid":
        set_fill(0.024, 0.373, 0.275)
    else:
        set_fill(0.118, 0.227, 0.541)
    text_right(page_w - margin, y - 40, f"Status: {(slip.payment_status or 'Paid').upper()}", size=8.8, font="F2")

    # Divider
    y -= 56
    set_stroke(0.310, 0.275, 0.898, 1.5)
    line(margin, y, page_w - margin, y)

    # Info Grid (Patient & Payment details)
    y -= 20
    box_h = 112
    col_mid = margin + content_w / 2.0
    set_fill(0.973, 0.980, 0.988)
    rect(margin, y - 20, content_w, 22, fill=True, stroke=False)
    set_stroke(0.796, 0.835, 0.882, 0.7)
    rect(margin, y - box_h, content_w, box_h + 2, fill=False, stroke=True)
    line(col_mid, y - box_h, col_mid, y + 2)
    line(margin, y - 20, page_w - margin, y - 20)

    set_fill(0.278, 0.333, 0.412)
    text(margin + 10, y - 13, "PATIENT INFORMATION", size=8.2, font="F2")
    text(col_mid + 10, y - 13, "PAYMENT DETAILS", size=8.2, font="F2")

    rows = [
        ("Patient Name", slip.patient_name_snapshot or "-", "Payment Mode", slip.payment_mode or "-"),
        ("Patient ID", slip.patient_code_snapshot or "-", "Transaction ID", slip.transaction_id or "N/A"),
        ("Parent / Guardian", slip.guardian_name_snapshot or "-", "Payment Date", slip.payment_date or "-"),
        ("Contact Number", slip.phone_snapshot or "-", "Generated Mode", (slip.generation_mode or "manual").title()),
    ]
    ry = y - 38
    for l1, v1, l2, v2 in rows:
        set_fill(0.392, 0.455, 0.545)
        text(margin + 10, ry, l1, size=8.5, font="F2")
        set_fill(0.059, 0.090, 0.165)
        text(margin + 100, ry, v1[:34], size=9.2, font="F1")

        set_fill(0.392, 0.455, 0.545)
        text(col_mid + 10, ry, l2, size=8.5, font="F2")
        set_fill(0.059, 0.090, 0.165)
        text(col_mid + 96, ry, v2[:32], size=9.2, font="F1")

        ry -= 22
        if ry > y - box_h + 10:
            set_stroke(0.910, 0.925, 0.945, 0.5)
            line(margin, ry + 14, page_w - margin, ry + 14)

    # Line items table
    y = y - box_h - 30
    set_fill(0.118, 0.227, 0.541)
    rect(margin, y - 24, content_w, 26, fill=True, stroke=False)
    set_fill(1, 1, 1)
    text(margin + 12, y - 15, "#", size=9, font="F2")
    text(margin + 42, y - 15, "Service / Therapy Details", size=9, font="F2")
    text_center(page_w - margin - 135, y - 15, "Status", size=9, font="F2")
    text_right(page_w - margin - 12, y - 15, f"Amount ({currency})", size=9, font="F2")

    # Item row
    row_y = y - 56
    set_stroke(0.796, 0.835, 0.882, 0.7)
    rect(margin, row_y, content_w, 32, fill=False, stroke=True)
    set_fill(0.059, 0.090, 0.165)
    text(margin + 12, row_y + 12, "1", size=9.5, font="F1")
    text(margin + 42, row_y + 12, (slip.service_details or "Therapy Session")[:54], size=9.5, font="F1")
    text_center(page_w - margin - 135, row_y + 12, slip.payment_status or "Paid", size=9.2, font="F2")
    text_right(page_w - margin - 12, row_y + 12, f"{float(slip.amount or 0):,.2f}", size=9.5, font="F2")

    # Total box
    tot_y = row_y - 34
    tot_w = 215.0
    tot_x = page_w - margin - tot_w
    set_fill(0.925, 0.992, 0.961)  # Emerald 50
    set_stroke(0.024, 0.373, 0.275, 1.0)
    rect(tot_x, tot_y, tot_w, 28, fill=True, stroke=True)
    set_fill(0.024, 0.373, 0.275)
    text(tot_x + 12, tot_y + 10, "TOTAL PAID", size=9.5, font="F2")
    text_right(page_w - margin - 12, tot_y + 10, f"{currency} {float(slip.amount or 0):,.2f}", size=10.5, font="F2")

    # Metadata & Signatory
    issued_str = slip.issued_at.strftime("%Y-%m-%d %H:%M UTC") if slip.issued_at else ""
    meta_y = tot_y - 46
    set_fill(0.392, 0.455, 0.545)
    text(margin, meta_y, f"Issued By: {slip.issued_by or 'Front Desk'}    |    Generated On: {issued_str}", size=8.5, font="F1")

    sig_y = meta_y - 54
    set_stroke(0.580, 0.639, 0.722, 0.8)
    line(page_w - margin - 160, sig_y + 14, page_w - margin, sig_y + 14)
    text_right(page_w - margin - 32, sig_y, "Authorized Signatory", size=8.5, font="F2")
    text(margin, sig_y + 6, "This is a computer-generated payment receipt.", size=8.2, font="F1")
    text(margin, sig_y - 6, "Valid without physical signature unless stamped.", size=8.2, font="F1")

    # Footer
    foot_y = 76
    set_stroke(0.886, 0.910, 0.941, 0.8)
    line(margin, foot_y + 18, page_w - margin, foot_y + 18)
    set_fill(0.392, 0.455, 0.545)
    text_center(
        page_w / 2.0,
        foot_y + 4,
        f"Thank you for trusting {settings.clinic_name}. Billing support: {settings.clinic_email}",
        size=8.0,
        font="F1",
    )

    stream = "\n".join(cmds).encode("latin-1", "replace")
    objs: list[bytes] = []
    objs.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objs.append(b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n")
    objs.append(
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] "
        b"/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n"
    )
    objs.append(b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
    objs.append(b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n")
    objs.append(
        f"6 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii")
        + stream
        + b"\nendstream\nendobj\n"
    )

    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(pdf)


def generate_payment_slip_pdf(slip: PaymentSlip, settings: ClinicSettings) -> bytes:
    """Generate a clean, professional printable PDF payment receipt."""
    if not _HAS_REPORTLAB:
        return _generate_pure_python_pdf(slip, settings)

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Receipt {slip.receipt_number}",
    )

    styles = getSampleStyleSheet()
    brand_blue = colors.HexColor("#1E3A8A")
    accent_indigo = colors.HexColor("#4F46E5")
    slate_dark = colors.HexColor("#0F172A")
    slate_mid = colors.HexColor("#475569")
    slate_light = colors.HexColor("#F8FAFC")
    border_col = colors.HexColor("#CBD5E1")
    emerald_bg = colors.HexColor("#ECFDF5")
    emerald_txt = colors.HexColor("#065F46")

    title_style = ParagraphStyle(
        "ClinicTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=17,
        textColor=brand_blue,
        spaceAfter=2,
    )
    sub_style = ParagraphStyle(
        "ClinicSub",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        textColor=slate_mid,
        leading=12,
    )
    label_style = ParagraphStyle(
        "Label",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        textColor=slate_mid,
    )
    value_style = ParagraphStyle(
        "Value",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        textColor=slate_dark,
        leading=13,
    )

    currency = settings.currency or "INR"
    elements = []

    # Header band
    header_table = Table(
        [
            [
                [
                    Paragraph(settings.clinic_name or "CareBridge Child Therapy Center", title_style),
                    Paragraph(settings.clinic_address or "", sub_style),
                    Paragraph(
                        f"Phone: {settings.clinic_phone or ''}  |  Email: {settings.clinic_email or ''}",
                        sub_style,
                    ),
                    Paragraph(f"Reg. No: {settings.clinic_reg_number or 'N/A'}", sub_style),
                ],
                [
                    Paragraph(
                        "PAYMENT RECEIPT",
                        ParagraphStyle(
                            "RcptTitle",
                            parent=styles["Normal"],
                            fontName="Helvetica-Bold",
                            fontSize=13,
                            textColor=accent_indigo,
                            alignment=2,
                        ),
                    ),
                    Spacer(1, 3),
                    Paragraph(
                        f"<b>Receipt #:</b> {slip.receipt_number}",
                        ParagraphStyle("RcptMeta", parent=styles["Normal"], fontSize=9.5, alignment=2, textColor=slate_dark),
                    ),
                    Paragraph(
                        f"<b>Date:</b> {slip.payment_date}",
                        ParagraphStyle("RcptMeta2", parent=styles["Normal"], fontSize=9, alignment=2, textColor=slate_mid),
                    ),
                    Paragraph(
                        f"<b>Status:</b> {slip.payment_status}",
                        ParagraphStyle("RcptMeta3", parent=styles["Normal"], fontSize=9, alignment=2, textColor=emerald_txt if slip.payment_status == 'Paid' else brand_blue),
                    ),
                ],
            ]
        ],
        colWidths=[112 * mm, 62 * mm],
    )
    header_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    elements.append(header_table)
    elements.append(HRFlowable(width="100%", thickness=1.5, color=accent_indigo, spaceAfter=12))

    # Patient & Payment Details Grid
    info_data = [
        [Paragraph("PATIENT INFORMATION", label_style), "", Paragraph("PAYMENT DETAILS", label_style), ""],
        [Paragraph("Patient Name", label_style), Paragraph(slip.patient_name_snapshot or "-", value_style), Paragraph("Payment Mode", label_style), Paragraph(slip.payment_mode or "-", value_style)],
        [Paragraph("Patient ID", label_style), Paragraph(slip.patient_code_snapshot or "-", value_style), Paragraph("Transaction ID", label_style), Paragraph(slip.transaction_id or "N/A", value_style)],
        [Paragraph("Parent / Guardian", label_style), Paragraph(slip.guardian_name_snapshot or "-", value_style), Paragraph("Payment Date", label_style), Paragraph(slip.payment_date or "-", value_style)],
        [Paragraph("Contact Number", label_style), Paragraph(slip.phone_snapshot or "-", value_style), Paragraph("Issued Mode", label_style), Paragraph((slip.generation_mode or "manual").title(), value_style)],
    ]
    info_table = Table(info_data, colWidths=[35 * mm, 52 * mm, 35 * mm, 52 * mm])
    info_table.setStyle(
        TableStyle(
            [
                ("SPAN", (0, 0), (1, 0)),
                ("SPAN", (2, 0), (3, 0)),
                ("BACKGROUND", (0, 0), (-1, 0), slate_light),
                ("LINEBELOW", (0, 0), (-1, 0), 0.75, border_col),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    elements.append(info_table)
    elements.append(Spacer(1, 14))

    # Service Line Item Table
    items_data = [
        ["#", "Service / Therapy Description", "Payment Status", f"Amount ({currency})"],
        ["1", slip.service_details or "Therapy Session", slip.payment_status or "Paid", f"{float(slip.amount or 0):,.2f}"],
        ["", "", "Total Amount", f"{currency} {float(slip.amount or 0):,.2f}"],
    ]
    items_table = Table(items_data, colWidths=[12 * mm, 92 * mm, 32 * mm, 38 * mm])
    items_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), brand_blue),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9.5),
                ("ALIGN", (0, 0), (0, -1), "CENTER"),
                ("ALIGN", (2, 0), (2, -1), "CENTER"),
                ("ALIGN", (3, 0), (3, -1), "RIGHT"),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, 1), 9.5),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, 1), 0.5, border_col),
                ("BACKGROUND", (2, 2), (-1, 2), emerald_bg),
                ("TEXTCOLOR", (2, 2), (-1, 2), emerald_txt),
                ("FONTNAME", (2, 2), (-1, 2), "Helvetica-Bold"),
                ("FONTSIZE", (2, 2), (-1, 2), 10.5),
                ("LINEABOVE", (2, 2), (-1, 2), 1, emerald_txt),
                ("LINEBELOW", (2, 2), (-1, 2), 1, emerald_txt),
                ("BOX", (2, 2), (-1, 2), 0.75, emerald_txt),
            ]
        )
    )
    elements.append(items_table)
    elements.append(Spacer(1, 18))

    # Footer / Signatures
    issued_str = slip.issued_at.strftime("%Y-%m-%d %H:%M UTC") if slip.issued_at else ""
    elements.append(
        Paragraph(
            f"<b>Issued By:</b> {slip.issued_by or 'Front Desk'} &nbsp;&nbsp;|&nbsp;&nbsp; <b>Generated On:</b> {issued_str}",
            sub_style,
        )
    )
    elements.append(Spacer(1, 20))
    sig_table = Table(
        [
            [
                Paragraph("This is a computer-generated receipt and requires no physical signature unless stamped.", sub_style),
                Paragraph(
                    "___________________________<br/>Authorized Signatory",
                    ParagraphStyle("Sig", parent=sub_style, alignment=2),
                ),
            ]
        ],
        colWidths=[112 * mm, 62 * mm],
    )
    sig_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM")]))
    elements.append(sig_table)
    elements.append(Spacer(1, 14))
    elements.append(HRFlowable(width="100%", thickness=0.5, color=border_col, spaceAfter=6))
    elements.append(
        Paragraph(
            f"Thank you for trusting {settings.clinic_name}. For billing queries contact {settings.clinic_email}.",
            ParagraphStyle("Foot", parent=sub_style, alignment=1, fontSize=8),
        )
    )

    doc.build(elements)
    return buffer.getvalue()

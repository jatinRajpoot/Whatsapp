from datetime import datetime, timedelta, timezone
import json
import uuid

from werkzeug.security import generate_password_hash

from clinic_services import find_or_create_contact_and_conversation, normalize_phone
from models import (
    Appointment,
    AppointmentTeacher,
    ChecklistEntry,
    ChecklistItem,
    ClinicSettings,
    EnquiryFollowUp,
    FeedbackRequest,
    FollowUpMessageLog,
    FollowUpRule,
    Patient,
    PatientEnquiry,
    PatientFeedback,
    Payment,
    PaymentSlip,
    Teacher,
    TeacherAssignmentHistory,
    TeamMember,
    Template,
    TherapyService,
    UserAccount,
    db,
)


def seed_clinic_data():
    """Idempotently seed healthcare/child-therapy clinic records without affecting existing WA data."""
    now = datetime.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")
    yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")
    tomorrow = (now + timedelta(days=1)).strftime("%Y-%m-%d")

    # 1. Clinic Settings
    if ClinicSettings.query.first() is None:
        db.session.add(ClinicSettings())
        db.session.flush()

    # 2. Additional RBAC staff users (Admin already exists in main seed.py)
    extra_users = [
        ("Riya Sharma", "reception@carebridgeclinic.in", "+919811044551", "Reception@2026", "Receptionist"),
        ("Dr. Ananya Rao", "therapist@carebridgeclinic.in", "+919811044552", "Therapist@2026", "Teacher/Therapist"),
    ]
    for name, email, phone, pw, role in extra_users:
        if not UserAccount.query.filter_by(email=email).first():
            db.session.add(
                UserAccount(
                    name=name,
                    email=email,
                    phone=phone,
                    password_hash=generate_password_hash(pw),
                    role=role,
                    whatsapp_connected=False,
                    whatsapp_mode="demo",
                )
            )
        if not TeamMember.query.filter_by(email=email).first():
            db.session.add(
                TeamMember(
                    name=name,
                    email=email,
                    role=role,
                    status="Active",
                    avatar_color="#4F46E5" if role == "Receptionist" else "#2563EB",
                    last_active=now - timedelta(minutes=10),
                )
            )

    # 3. Therapy Services
    if TherapyService.query.first() is None:
        services = [
            TherapyService(name="Speech Therapy", code="SPT", duration_minutes=45, fee_amount=1200.0, description="Pediatric speech, articulation, and language development."),
            TherapyService(name="Occupational Therapy", code="OCT", duration_minutes=45, fee_amount=1350.0, description="Fine motor skills, sensory regulation, and daily living independence."),
            TherapyService(name="Behavioral Therapy (ABA)", code="ABA", duration_minutes=60, fee_amount=1600.0, description="Structured behavioral intervention and social skill building."),
            TherapyService(name="Special Education", code="SED", duration_minutes=45, fee_amount=1100.0, description="Individualized learning plans for developmental and academic needs."),
            TherapyService(name="Physiotherapy", code="PHT", duration_minutes=45, fee_amount=1250.0, description="Pediatric motor coordination, posture, and mobility therapy."),
            TherapyService(name="Sensory Integration", code="SEN", duration_minutes=45, fee_amount=1400.0, description="Guided sensory processing and calming therapy sessions."),
        ]
        db.session.add_all(services)
        db.session.flush()

    services_by_name = {s.name: s for s in TherapyService.query.all()}

    # 4. Teachers / Therapists (includes 1 Inactive to test filtering)
    if Teacher.query.first() is None:
        teachers = [
            Teacher(
                employee_id="EMP-101",
                name="Dr. Ananya Rao",
                phone="+919811011201",
                email="ananya.rao@carebridgeclinic.in",
                specialization="Speech-Language Pathologist",
                qualifications="M.Sc. Speech-Language Pathology, RCI Certified",
                available_days_json=json.dumps(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
                available_start="09:00",
                available_end="18:00",
                assigned_services_json=json.dumps(["Speech Therapy", "Special Education"]),
                status="Active",
                avatar_color="#2563EB",
            ),
            Teacher(
                employee_id="EMP-102",
                name="Kabir Malhotra",
                phone="+919811011202",
                email="kabir.m@carebridgeclinic.in",
                specialization="Occupational Therapist",
                qualifications="MOT (Pediatrics), Sensory Integration Certified",
                available_days_json=json.dumps(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
                available_start="09:30",
                available_end="18:30",
                assigned_services_json=json.dumps(["Occupational Therapy", "Sensory Integration"]),
                status="Active",
                avatar_color="#4F46E5",
            ),
            Teacher(
                employee_id="EMP-103",
                name="Dr. Meera Iyer",
                phone="+919811011203",
                email="meera.iyer@carebridgeclinic.in",
                specialization="Behavioral Therapist (BCBA)",
                qualifications="M.Phil. Clinical Psychology, BCBA",
                available_days_json=json.dumps(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]),
                available_start="08:30",
                available_end="19:00",
                assigned_services_json=json.dumps(["Behavioral Therapy (ABA)", "Speech Therapy"]),
                status="Active",
                avatar_color="#7C3AED",
            ),
            Teacher(
                employee_id="EMP-104",
                name="Siddharth Verma",
                phone="+919811011204",
                email="siddharth.v@carebridgeclinic.in",
                specialization="Pediatric Physiotherapist",
                qualifications="MPT (Pediatric Neurology)",
                available_days_json=json.dumps(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
                available_start="09:00",
                available_end="17:30",
                assigned_services_json=json.dumps(["Physiotherapy", "Sensory Integration", "Occupational Therapy"]),
                status="Active",
                avatar_color="#0284C7",
            ),
            Teacher(
                employee_id="EMP-105",
                name="Neha Kulkarni",
                phone="+919811011205",
                email="neha.k@carebridgeclinic.in",
                specialization="Special Educator",
                qualifications="B.Ed. Special Education (Autism & LD)",
                available_days_json=json.dumps(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
                available_start="10:00",
                available_end="18:00",
                assigned_services_json=json.dumps(["Special Education", "Behavioral Therapy (ABA)"]),
                status="Active",
                avatar_color="#0D9488",
            ),
            Teacher(
                employee_id="EMP-106",
                name="Vikram Joshi",
                phone="+919811011206",
                email="vikram.j@carebridgeclinic.in",
                specialization="Speech Therapist (On Leave)",
                qualifications="BASLP",
                available_days_json=json.dumps(["Mon", "Wed", "Fri"]),
                available_start="09:00",
                available_end="13:00",
                assigned_services_json=json.dumps(["Speech Therapy"]),
                status="Inactive",
                avatar_color="#64748B",
                notes="Temporarily on sabbatical leave.",
            ),
        ]
        db.session.add_all(teachers)
        db.session.flush()

    teacher_map = {t.employee_id: t for t in Teacher.query.all()}

    # 5. Approved WhatsApp Templates for Healthcare Automation
    clinic_templates = [
        (
            "clinic_patient_welcome",
            "UTILITY",
            "Welcome to {{4}}, {{1}}. The patient account for {{2}} has been successfully created with Patient ID {{3}}. Please reply here for any scheduling assistance.",
        ),
        (
            "clinic_appointment_confirm",
            "UTILITY",
            "Appointment Confirmed for {{1}} ({{2}}). Date: {{3}}, Time: {{4}}, Therapist: {{5}}. Please arrive 10 minutes early.",
        ),
        (
            "clinic_appointment_reminder",
            "UTILITY",
            "Reminder: {{1}} has a {{2}} session scheduled on {{3}} at {{4}} with {{5}}. Reply CONFIRM or contact front desk to reschedule.",
        ),
        (
            "clinic_first_session_followup",
            "UTILITY",
            "Hello {{1}}, we hope {{2}} had a comfortable first therapy session with {{3}}. Please share any questions or observations with our care team.",
        ),
        (
            "clinic_feedback_request",
            "UTILITY",
            "Hello {{1}}, thank you for visiting {{2}} with {{3}}. We value your feedback. Please take 1 minute to complete this form: {{4}}",
        ),
        (
            "clinic_payment_receipt",
            "UTILITY",
            "Payment Received: {{1}} paid {{2}} via {{3}} for {{4}}. Receipt Number: {{5}}. Thank you for choosing our clinic.",
        ),
    ]
    for tpl_name, cat, body in clinic_templates:
        if not Template.query.filter_by(name=tpl_name).first():
            db.session.add(
                Template(
                    name=tpl_name,
                    category=cat,
                    language="en_US",
                    header_type="NONE",
                    body_text=body,
                    footer_text="CareBridge Child Therapy Center",
                    status="APPROVED",
                )
            )
    db.session.flush()

    # 6. Patients (linked to Contacts/Conversations)
    if Patient.query.first() is None:
        patients_seed = [
            ("PAT-2026-0001", "Aarav Khanna", "Rajesh Khanna", "+919820100101", "rajesh.khanna@example.in", "6", "Male", "Speech Therapy", "automatic"),
            ("PAT-2026-0002", "Diya Patel", "Sneha Patel", "+919820100102", "sneha.patel@example.in", "5", "Female", "Occupational Therapy", "enquiry"),
            ("PAT-2026-0003", "Vihaan Deshmukh", "Amit Deshmukh", "+919820100103", "amit.d@example.in", "7", "Male", "Behavioral Therapy (ABA)", "manual"),
            ("PAT-2026-0004", "Anaya Singh", "Pooja Singh", "+919820100104", "pooja.singh@example.in", "4", "Female", "Sensory Integration", "enquiry"),
            ("PAT-2026-0005", "Reyansh Nair", "Suresh Nair", "+919820100105", "suresh.nair@example.in", "8", "Male", "Special Education", "manual"),
            ("PAT-2026-0006", "Myra Kapoor", "Karan Kapoor", "+919820100106", "karan.kapoor@example.in", "5", "Female", "Physiotherapy", "automatic"),
        ]
        for code, name, guardian, phone, email, age, gender, service, src in patients_seed:
            contact, _conv = find_or_create_contact_and_conversation(name, phone, email, segment="Patients")
            db.session.add(
                Patient(
                    patient_code=code,
                    name=name,
                    guardian_name=guardian,
                    phone=phone,
                    phone_normalized=normalize_phone(phone),
                    email=email,
                    age=age,
                    gender=gender,
                    primary_service=service,
                    status="Active",
                    creation_source=src,
                    contact_id=contact.id,
                    address="Sector 14, New Delhi",
                    created_by="Riya Sharma",
                )
            )
        db.session.flush()

    patient_map = {p.patient_code: p for p in Patient.query.all()}

    # 7. Patient Enquiries
    if PatientEnquiry.query.first() is None:
        enquiries_seed = [
            ("ENQ-2026-0001", "Ishaan Mehta", "Nitin Mehta", "+919833000201", "5", "Male", today, "Speech Therapy", "10:00 AM - 12:00 PM", "WhatsApp", "New", tomorrow, "Delayed speech milestones, parent requested initial assessment.", None),
            ("ENQ-2026-0002", "Saanvi Bansal", "Ritika Bansal", "+919833000202", "6", "Female", today, "Occupational Therapy", "04:00 PM - 06:00 PM", "Website", "Contacted", tomorrow, "Looking for fine motor coordination therapy twice a week.", None),
            ("ENQ-2026-0003", "Kian Chatterjee", "Arjun Chatterjee", "+919833000203", "4", "Male", yesterday, "Behavioral Therapy (ABA)", "11:00 AM - 01:00 PM", "Walk-in", "Interested", today, "Visited clinic for tour; reviewing package fee structure.", None),
            ("ENQ-2026-0004", "Aadhya Joshi", "Priyanka Joshi", "+919833000204", "7", "Female", yesterday, "Special Education", "03:00 PM - 05:00 PM", "Referral", "Follow-up Required", today, "Asked to call back after school hours to finalize assessment slot.", None),
            ("ENQ-2026-0005", "Diya Patel", "Sneha Patel", "+919820100102", "5", "Female", (now - timedelta(days=5)).strftime("%Y-%m-%d"), "Occupational Therapy", "10:00 AM - 11:00 AM", "Instagram", "Converted", "", "Converted to registered patient account.", patient_map.get("PAT-2026-0002").id if patient_map.get("PAT-2026-0002") else None),
            ("ENQ-2026-0006", "Arnav Saxena", "Deepak Saxena", "+919833000206", "9", "Male", (now - timedelta(days=3)).strftime("%Y-%m-%d"), "Physiotherapy", "05:00 PM - 06:00 PM", "Phone Call", "Not Interested", "", "Moved to a different city.", None),
        ]
        for code, pname, gname, phone, age, gender, edate, svc, slot, src, st, fud, notes, conv_pid in enquiries_seed:
            enq = PatientEnquiry(
                enquiry_code=code,
                patient_name=pname,
                guardian_name=gname,
                phone=phone,
                age=age,
                gender=gender,
                enquiry_date=edate,
                required_service=svc,
                preferred_time_slot=slot,
                enquiry_source=src,
                status=st,
                follow_up_date=fud,
                notes=notes,
                assigned_to="Riya Sharma",
                converted_patient_id=conv_pid,
            )
            db.session.add(enq)
            db.session.flush()
            if st in ("Contacted", "Interested", "Follow-up Required"):
                db.session.add(
                    EnquiryFollowUp(
                        enquiry_id=enq.id,
                        note=f"Initial call completed regarding {svc}. {notes}",
                        outcome="Parent responded positively" if st != "Follow-up Required" else "Requested callback",
                        next_follow_up_date=fud,
                        status_after=st,
                        created_by="Riya Sharma",
                    )
                )

    # 8. Appointments & Teacher Assignments
    if Appointment.query.first() is None:
        appts_seed = [
            ("APT-2026-0001", "PAT-2026-0001", "Speech Therapy", today, "10:00", "10:45", 45, "Confirmed", "Present", True, ["EMP-101"]),
            ("APT-2026-0002", "PAT-2026-0002", "Occupational Therapy", today, "11:00", "11:45", 45, "Scheduled", "Pending", False, ["EMP-102"]),
            ("APT-2026-0003", "PAT-2026-0003", "Behavioral Therapy (ABA)", today, "14:00", "15:00", 60, "Confirmed", "Pending", True, ["EMP-103"]),
            ("APT-2026-0004", "PAT-2026-0004", "Sensory Integration", today, "16:00", "16:45", 45, "Cancelled", "Absent", False, ["EMP-102", "EMP-104"]),
            ("APT-2026-0005", "PAT-2026-0005", "Special Education", tomorrow, "10:30", "11:15", 45, "Scheduled", "Pending", False, ["EMP-105"]),
            ("APT-2026-0006", "PAT-2026-0006", "Physiotherapy", tomorrow, "12:00", "12:45", 45, "Rescheduled", "Pending", True, ["EMP-104"]),
            ("APT-2026-0007", "PAT-2026-0001", "Speech Therapy", yesterday, "10:00", "10:45", 45, "Completed", "Present", True, ["EMP-101"]),
            ("APT-2026-0008", "PAT-2026-0002", "Occupational Therapy", yesterday, "15:00", "15:45", 45, "Completed", "Present", False, ["EMP-102"]),
        ]
        for code, pcode, svc_name, adate, stime, etime, dur, status, att, is_first, t_codes in appts_seed:
            patient = patient_map.get(pcode)
            svc = services_by_name.get(svc_name)
            if not patient:
                continue
            appt = Appointment(
                appointment_code=code,
                patient_id=patient.id,
                service_id=svc.id if svc else None,
                service_name=svc_name,
                appointment_date=adate,
                start_time=stime,
                end_time=etime,
                duration_minutes=dur,
                status=status,
                attendance_status=att,
                is_first_session=is_first,
                fee_amount=svc.fee_amount if svc else 1200.0,
                notes="Initial baseline assessment & parent counseling." if is_first else "Regular therapy session.",
                created_by="Riya Sharma",
            )
            db.session.add(appt)
            db.session.flush()
            for idx, tc in enumerate(t_codes):
                teacher = teacher_map.get(tc)
                if teacher:
                    db.session.add(
                        AppointmentTeacher(
                            appointment_id=appt.id,
                            teacher_id=teacher.id,
                            role_label="Primary Therapist" if idx == 0 else "Co-Therapist",
                            is_active=True,
                            assigned_by="Riya Sharma",
                        )
                    )
                    db.session.add(
                        TeacherAssignmentHistory(
                            appointment_id=appt.id,
                            teacher_id=teacher.id,
                            action="assigned",
                            teacher_name=teacher.name,
                            performed_by="Riya Sharma",
                            notes=f"Assigned for {svc_name} slot.",
                        )
                    )

    appt_map = {a.appointment_code: a for a in Appointment.query.all()}

    # 9. Payments & Payment Slips
    if Payment.query.first() is None:
        payments_seed = [
            ("PAY-2026-0001", "PAT-2026-0001", "APT-2026-0007", "Speech Therapy Session (Initial)", 1200.0, yesterday, "UPI", "UPI4089123456", "Paid", "RCP-2026-0001", "automatic"),
            ("PAY-2026-0002", "PAT-2026-0002", "APT-2026-0008", "Occupational Therapy Session", 1350.0, yesterday, "Cash", "CASH-0012", "Paid", "RCP-2026-0002", "manual"),
            ("PAY-2026-0003", "PAT-2026-0001", "APT-2026-0001", "Speech Therapy Session", 1200.0, today, "Bank Transfer", "NEFT99301847", "Paid", "RCP-2026-0003", "automatic"),
            ("PAY-2026-0004", "PAT-2026-0003", "APT-2026-0003", "Behavioral Therapy (ABA) Session", 1600.0, today, "UPI", "", "Pending", None, None),
            ("PAY-2026-0005", "PAT-2026-0005", "APT-2026-0005", "Special Education Package (4 Sessions)", 4400.0, today, "Card", "TXN-CARD-8841", "Partial", None, None),
        ]
        for pcode, pat_code, apt_code, details, amt, pdate, mode, txn, st, rcp, gmode in payments_seed:
            patient = patient_map.get(pat_code)
            appt = appt_map.get(apt_code)
            if not patient:
                continue
            pay = Payment(
                payment_code=pcode,
                patient_id=patient.id,
                appointment_id=appt.id if appt else None,
                service_details=details,
                amount=amt,
                payment_date=pdate,
                payment_mode=mode,
                transaction_id=txn,
                status=st,
                recorded_by="Riya Sharma",
            )
            db.session.add(pay)
            db.session.flush()
            if rcp and st == "Paid":
                db.session.add(
                    PaymentSlip(
                        receipt_number=rcp,
                        payment_id=pay.id,
                        patient_id=patient.id,
                        patient_code_snapshot=patient.patient_code,
                        patient_name_snapshot=patient.name,
                        guardian_name_snapshot=patient.guardian_name or "",
                        phone_snapshot=patient.phone,
                        payment_date=pdate,
                        amount=amt,
                        payment_mode=mode,
                        service_details=details,
                        transaction_id=txn,
                        payment_status=st,
                        generation_mode=gmode or "automatic",
                        issued_by="Riya Sharma",
                    )
                )

    # 10. Reception Daily Checklist Items (exact 10 required items)
    if ChecklistItem.query.first() is None:
        checklist_seed = [
            ("Check today's appointments", "Review full schedule and confirm slot times.", "Scheduling", 1),
            ("Verify patient attendance", "Mark arrivals and follow up with late patients.", "Attendance", 2),
            ("Confirm therapy/teacher availability", "Verify all assigned therapists are present and free.", "Staffing", 3),
            ("Verify pending payments", "Check unpaid and partial invoices for today's sessions.", "Billing", 4),
            ("Generate payment slips", "Issue PDF receipts for all completed payments.", "Billing", 5),
            ("Contact new enquiries", "Call or WhatsApp newly received patient enquiries.", "Enquiries", 6),
            ("Send follow-up messages", "Dispatch welcome, reminder, and first-session follow-ups.", "Communication", 7),
            ("Collect patient feedback", "Send feedback form links for completed sessions.", "Quality", 8),
            ("Check cancelled and rescheduled slots", "Offer freed slots to waitlisted families.", "Scheduling", 9),
            ("Verify tomorrow's appointments", "Confirm therapist assignments and send reminders.", "Scheduling", 10),
        ]
        items = []
        for title, desc, cat, order in checklist_seed:
            item = ChecklistItem(title=title, description=desc, category=cat, sort_order=order, is_active=True)
            db.session.add(item)
            items.append(item)
        db.session.flush()

        # Seed yesterday as 9/10 completed and today as 3/10 completed for real history
        for idx, item in enumerate(items):
            if idx < 9:
                db.session.add(
                    ChecklistEntry(
                        item_id=item.id,
                        entry_date=yesterday,
                        is_completed=True,
                        completed_by="Riya Sharma",
                        completed_at=now - timedelta(days=1, hours=2),
                    )
                )
            if idx < 3:
                db.session.add(
                    ChecklistEntry(
                        item_id=item.id,
                        entry_date=today,
                        is_completed=True,
                        completed_by="Riya Sharma",
                        completed_at=now - timedelta(minutes=30 - idx * 5),
                    )
                )

    # 11. Follow-up Automation Rules
    if FollowUpRule.query.first() is None:
        rules = [
            FollowUpRule(
                name="New Patient Welcome Message",
                trigger_event="registration",
                delay_hours=0,
                template_name="clinic_patient_welcome",
                message_body="Welcome to {{clinic_name}}, {{guardian_name}}. Patient account for {{patient_name}} has been created (ID: {{patient_code}}). Reply here for appointments or support.",
                use_template=True,
                is_active=True,
            ),
            FollowUpRule(
                name="Appointment Confirmation",
                trigger_event="appointment_confirmed",
                delay_hours=0,
                template_name="clinic_appointment_confirm",
                message_body="Appointment Confirmed for {{patient_name}} ({{service_name}}). Date: {{date}}, Time: {{time}}, Therapist: {{therapist}}. Please arrive 10 minutes early.",
                use_template=True,
                is_active=True,
            ),
            FollowUpRule(
                name="Pre-Appointment Reminder",
                trigger_event="appointment_reminder",
                delay_hours=24,
                template_name="clinic_appointment_reminder",
                message_body="Reminder: {{patient_name}} has a {{service_name}} session scheduled on {{date}} at {{time}} with {{therapist}}. Reply CONFIRM or contact front desk to reschedule.",
                use_template=True,
                is_active=True,
            ),
            FollowUpRule(
                name="First Therapy Session Follow-up",
                trigger_event="first_session_followup",
                delay_hours=24,
                template_name="clinic_first_session_followup",
                message_body="Hello {{guardian_name}}, we hope {{patient_name}} had a comfortable first therapy session with {{therapist}}. Please share any questions with our care team.",
                use_template=True,
                is_active=True,
            ),
            FollowUpRule(
                name="Post-Session Feedback Request",
                trigger_event="feedback_request",
                delay_hours=2,
                template_name="clinic_feedback_request",
                message_body="Hello {{guardian_name}}, thank you for visiting {{clinic_name}} with {{patient_name}}. Please share your feedback here: {{feedback_url}}",
                use_template=True,
                is_active=True,
            ),
            FollowUpRule(
                name="Payment Receipt Notification",
                trigger_event="payment_receipt",
                delay_hours=0,
                template_name="clinic_payment_receipt",
                message_body="Payment Received: {{patient_name}} paid {{amount}} via {{payment_mode}} for {{service_details}}. Receipt Number: {{receipt_number}}.",
                use_template=True,
                is_active=True,
            ),
        ]
        db.session.add_all(rules)
        db.session.flush()

    # 12. Feedback Requests & Submitted Feedback
    if FeedbackRequest.query.first() is None:
        p1 = patient_map.get("PAT-2026-0001")
        p2 = patient_map.get("PAT-2026-0002")
        p3 = patient_map.get("PAT-2026-0003")
        a7 = appt_map.get("APT-2026-0007")
        a8 = appt_map.get("APT-2026-0008")
        if p1 and p2 and p3:
            r1 = FeedbackRequest(
                token=uuid.uuid4().hex,
                patient_id=p1.id,
                appointment_id=a7.id if a7 else None,
                therapist_names="Dr. Ananya Rao",
                appointment_date=yesterday,
                is_submitted=True,
                sent_at=now - timedelta(hours=20),
            )
            r2 = FeedbackRequest(
                token=uuid.uuid4().hex,
                patient_id=p2.id,
                appointment_id=a8.id if a8 else None,
                therapist_names="Kabir Malhotra",
                appointment_date=yesterday,
                is_submitted=True,
                sent_at=now - timedelta(hours=18),
            )
            r3 = FeedbackRequest(
                token="demo-feedback-pending-01",
                patient_id=p3.id,
                appointment_id=appt_map.get("APT-2026-0003").id if appt_map.get("APT-2026-0003") else None,
                therapist_names="Dr. Meera Iyer",
                appointment_date=today,
                is_submitted=False,
                sent_at=now - timedelta(hours=1),
            )
            db.session.add_all([r1, r2, r3])
            db.session.flush()

            db.session.add_all([
                PatientFeedback(
                    request_id=r1.id,
                    patient_id=p1.id,
                    appointment_id=a7.id if a7 else None,
                    patient_name=p1.name,
                    guardian_name=p1.guardian_name,
                    therapist_name="Dr. Ananya Rao",
                    appointment_date=yesterday,
                    overall_rating=5,
                    staff_rating=5,
                    therapy_rating=5,
                    comments="Dr. Ananya was very patient and explained home speech exercises clearly.",
                    submitted_at=now - timedelta(hours=15),
                ),
                PatientFeedback(
                    request_id=r2.id,
                    patient_id=p2.id,
                    appointment_id=a8.id if a8 else None,
                    patient_name=p2.name,
                    guardian_name=p2.guardian_name,
                    therapist_name="Kabir Malhotra",
                    appointment_date=yesterday,
                    overall_rating=4,
                    staff_rating=5,
                    therapy_rating=4,
                    comments="Great sensory setup and polite reception staff. Waiting lounge could have more seating.",
                    submitted_at=now - timedelta(hours=12),
                ),
            ])

    # 13. Initial Follow-up Message Logs
    if FollowUpMessageLog.query.first() is None:
        p1 = patient_map.get("PAT-2026-0001")
        p2 = patient_map.get("PAT-2026-0002")
        if p1 and p2:
            db.session.add_all([
                FollowUpMessageLog(
                    patient_id=p1.id,
                    recipient_name=p1.guardian_name,
                    phone=p1.phone,
                    message_type="welcome",
                    template_name="clinic_patient_welcome",
                    content="Welcome to CareBridge Child Therapy & Wellness Center, Rajesh Khanna. Patient account for Aarav Khanna has been created (ID: PAT-2026-0001).",
                    delivery_mode="sandbox",
                    status="read",
                    sent_at=now - timedelta(days=2),
                ),
                FollowUpMessageLog(
                    patient_id=p2.id,
                    recipient_name=p2.guardian_name,
                    phone=p2.phone,
                    message_type="confirmation",
                    template_name="clinic_appointment_confirm",
                    content="Appointment Confirmed for Diya Patel (Occupational Therapy). Date: Today, Time: 11:00, Therapist: Kabir Malhotra.",
                    delivery_mode="sandbox",
                    status="delivered",
                    sent_at=now - timedelta(hours=3),
                ),
            ])

    db.session.commit()

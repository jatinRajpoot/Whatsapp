from datetime import datetime, timedelta, timezone
import json
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def utcnow():
    return datetime.now(timezone.utc)


def iso_dt(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


class TeamMember(db.Model):
    __tablename__ = "team_members"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False)
    role = db.Column(db.String(40), nullable=False, default="Agent")  # Admin, Manager, Agent, Viewer
    status = db.Column(db.String(40), nullable=False, default="Active")
    avatar_color = db.Column(db.String(20), nullable=False, default="#075E54")
    last_active = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "status": self.status,
            "avatar_color": self.avatar_color,
            "last_active": iso_dt(self.last_active),
        }


class Contact(db.Model):
    __tablename__ = "contacts"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    phone = db.Column(db.String(40), unique=True, nullable=False)
    email = db.Column(db.String(180), default="")
    company = db.Column(db.String(140), default="")
    segment = db.Column(db.String(60), default="Customers")
    tags_json = db.Column(db.Text, default="[]")
    custom_fields_json = db.Column(db.Text, default="{}")
    avatar_color = db.Column(db.String(20), default="#075E54")
    is_online = db.Column(db.Boolean, default=False)
    last_seen = db.Column(db.DateTime, default=utcnow)
    notes = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "phone": self.phone,
            "email": self.email or "",
            "company": self.company or "",
            "segment": self.segment or "Customers",
            "tags": json.loads(self.tags_json or "[]"),
            "custom_fields": json.loads(self.custom_fields_json or "{}"),
            "avatar_color": self.avatar_color or "#075E54",
            "is_online": bool(self.is_online),
            "last_seen": iso_dt(self.last_seen),
            "notes": self.notes or "",
            "created_at": iso_dt(self.created_at),
        }


class Conversation(db.Model):
    __tablename__ = "conversations"
    id = db.Column(db.Integer, primary_key=True)
    contact_id = db.Column(db.Integer, db.ForeignKey("contacts.id"), nullable=True)
    is_group = db.Column(db.Boolean, default=False)
    group_name = db.Column(db.String(140), default="")
    group_description = db.Column(db.Text, default="")
    group_members_json = db.Column(db.Text, default="[]")
    is_pinned = db.Column(db.Boolean, default=False)
    is_favorite = db.Column(db.Boolean, default=False)
    is_archived = db.Column(db.Boolean, default=False)
    unread_count = db.Column(db.Integer, default=0)
    status = db.Column(db.String(30), default="open")
    assigned_to = db.Column(db.String(120), default="Unassigned")
    last_message_preview = db.Column(db.Text, default="")
    last_message_status = db.Column(db.String(20), default="read")
    last_message_sender = db.Column(db.String(20), default="contact")
    last_message_at = db.Column(db.DateTime, default=utcnow)

    contact = db.relationship("Contact", lazy="joined")

    def to_dict(self, last_inbound_at=None, _inbound_loaded=False):
        contact_data = self.contact.to_dict() if self.contact else None
        if not _inbound_loaded and not self.is_group and self.id:
            last_inbound_at = (
                db.session.query(db.func.max(Message.created_at))
                .filter(Message.conversation_id == self.id, Message.sender_type == "contact")
                .scalar()
            )
        window_open = False
        window_expires_at = None
        if not self.is_group and last_inbound_at is not None:
            inbound_utc = (
                last_inbound_at.replace(tzinfo=timezone.utc)
                if last_inbound_at.tzinfo is None
                else last_inbound_at
            )
            expires = inbound_utc + timedelta(hours=24)
            window_open = datetime.now(timezone.utc) < expires
            window_expires_at = iso_dt(expires)
        return {
            "id": self.id,
            "contact_id": self.contact_id,
            "contact": contact_data,
            "is_group": bool(self.is_group),
            "group_name": self.group_name or "",
            "group_description": self.group_description or "",
            "group_members": json.loads(self.group_members_json or "[]"),
            "display_name": self.group_name if self.is_group else (contact_data["name"] if contact_data else "Unknown"),
            "avatar_color": "#128C7E" if self.is_group else (contact_data["avatar_color"] if contact_data else "#075E54"),
            "is_online": False if self.is_group else (contact_data["is_online"] if contact_data else False),
            "last_seen": None if self.is_group else (contact_data["last_seen"] if contact_data else None),
            "phone": "" if self.is_group else (contact_data["phone"] if contact_data else ""),
            "is_pinned": bool(self.is_pinned),
            "is_favorite": bool(self.is_favorite),
            "is_archived": bool(self.is_archived),
            "unread_count": self.unread_count or 0,
            "status": self.status or "open",
            "assigned_to": self.assigned_to or "Unassigned",
            "last_message_preview": self.last_message_preview or "",
            "last_message_status": self.last_message_status or "read",
            "last_message_sender": self.last_message_sender or "contact",
            "last_message_at": iso_dt(self.last_message_at),
            "last_inbound_at": iso_dt(last_inbound_at),
            "customer_service_window_open": window_open,
            "window_expires_at": window_expires_at,
        }


class BroadcastList(db.Model):
    __tablename__ = "broadcast_lists"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, default="")
    contact_ids_json = db.Column(db.Text, default="[]")
    total_sent = db.Column(db.Integer, default=0)
    last_sent_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "contact_ids": json.loads(self.contact_ids_json or "[]"),
            "total_sent": self.total_sent or 0,
            "last_sent_at": iso_dt(self.last_sent_at),
            "created_at": iso_dt(self.created_at),
        }


class Message(db.Model):
    __tablename__ = "messages"
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=False, index=True)
    sender_type = db.Column(db.String(20), nullable=False, default="agent")  # agent, contact, automation, system
    sender_name = db.Column(db.String(120), default="")
    content = db.Column(db.Text, default="")
    msg_type = db.Column(db.String(30), default="text")  # text, image, document, audio, interactive, template
    media_url = db.Column(db.Text, default="")
    media_name = db.Column(db.String(200), default="")
    media_size = db.Column(db.String(40), default="")
    audio_duration = db.Column(db.String(20), default="")
    status = db.Column(db.String(20), default="sent")  # sent, delivered, read, failed
    wa_message_id = db.Column(db.String(160), default="", index=True)
    error_message = db.Column(db.Text, default="")
    reply_to_id = db.Column(db.Integer, nullable=True)
    reply_preview_json = db.Column(db.Text, default="")
    forwarded_from = db.Column(db.Boolean, default=False)
    interactive_data_json = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "conversation_id": self.conversation_id,
            "sender_type": self.sender_type,
            "sender_name": self.sender_name or "",
            "content": self.content or "",
            "msg_type": self.msg_type or "text",
            "media_url": self.media_url or "",
            "media_name": self.media_name or "",
            "media_size": self.media_size or "",
            "audio_duration": self.audio_duration or "",
            "status": self.status or "sent",
            "wa_message_id": self.wa_message_id or "",
            "error_message": self.error_message or "",
            "reply_to_id": self.reply_to_id,
            "reply_preview": json.loads(self.reply_preview_json) if self.reply_preview_json else None,
            "forwarded_from": bool(self.forwarded_from),
            "interactive_data": json.loads(self.interactive_data_json) if self.interactive_data_json else None,
            "created_at": iso_dt(self.created_at),
        }


class Automation(db.Model):
    __tablename__ = "automations"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, default="")
    category = db.Column(db.String(60), default="auto_reply")
    is_active = db.Column(db.Boolean, default=True)
    is_published = db.Column(db.Boolean, default=True)
    trigger_type = db.Column(db.String(60), default="keyword")
    trigger_keywords_json = db.Column(db.Text, default="[]")
    nodes_json = db.Column(db.Text, default="[]")
    edges_json = db.Column(db.Text, default="[]")
    executions_count = db.Column(db.Integer, default=0)
    success_count = db.Column(db.Integer, default=0)
    updated_at = db.Column(db.DateTime, default=utcnow)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "category": self.category or "auto_reply",
            "is_active": bool(self.is_active),
            "is_published": bool(self.is_published),
            "trigger_type": self.trigger_type or "keyword",
            "trigger_keywords": json.loads(self.trigger_keywords_json or "[]"),
            "nodes": json.loads(self.nodes_json or "[]"),
            "edges": json.loads(self.edges_json or "[]"),
            "executions_count": self.executions_count or 0,
            "success_count": self.success_count or 0,
            "updated_at": iso_dt(self.updated_at),
            "created_at": iso_dt(self.created_at),
        }


class Template(db.Model):
    __tablename__ = "templates"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), unique=True, nullable=False)
    category = db.Column(db.String(40), default="UTILITY")  # MARKETING, UTILITY, AUTHENTICATION
    language = db.Column(db.String(20), default="en_US")
    header_type = db.Column(db.String(20), default="NONE")  # NONE, TEXT, IMAGE, DOCUMENT
    header_text = db.Column(db.String(200), default="")
    body_text = db.Column(db.Text, nullable=False)
    footer_text = db.Column(db.String(120), default="")
    buttons_json = db.Column(db.Text, default="[]")
    sample_values_json = db.Column(db.Text, default="[]")
    status = db.Column(db.String(30), default="APPROVED")  # APPROVED, PENDING, REJECTED
    usage_count = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category or "UTILITY",
            "language": self.language or "en_US",
            "header_type": self.header_type or "NONE",
            "header_text": self.header_text or "",
            "body_text": self.body_text or "",
            "footer_text": self.footer_text or "",
            "buttons": json.loads(self.buttons_json or "[]"),
            "sample_values": json.loads(self.sample_values_json or "[]"),
            "status": self.status or "APPROVED",
            "usage_count": self.usage_count or 0,
            "created_at": iso_dt(self.created_at),
        }


class Campaign(db.Model):
    __tablename__ = "campaigns"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    template_id = db.Column(db.Integer, db.ForeignKey("templates.id"), nullable=True)
    target_type = db.Column(db.String(40), default="segment")  # segment, group, upload
    target_value = db.Column(db.String(160), default="All Contacts")
    total_recipients = db.Column(db.Integer, default=0)
    sent_count = db.Column(db.Integer, default=0)
    delivered_count = db.Column(db.Integer, default=0)
    read_count = db.Column(db.Integer, default=0)
    failed_count = db.Column(db.Integer, default=0)
    status = db.Column(db.String(30), default="Draft")  # Completed, Running, Scheduled, Draft, Failed
    scheduled_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    template = db.relationship("Template", lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "template_id": self.template_id,
            "template_name": self.template.name if self.template else "Custom Message",
            "target_type": self.target_type or "segment",
            "target_value": self.target_value or "",
            "total_recipients": self.total_recipients or 0,
            "sent_count": self.sent_count or 0,
            "delivered_count": self.delivered_count or 0,
            "read_count": self.read_count or 0,
            "failed_count": self.failed_count or 0,
            "status": self.status or "Draft",
            "scheduled_at": iso_dt(self.scheduled_at),
            "created_at": iso_dt(self.created_at),
        }


class CampaignLog(db.Model):
    __tablename__ = "campaign_logs"
    id = db.Column(db.Integer, primary_key=True)
    campaign_id = db.Column(db.Integer, db.ForeignKey("campaigns.id"), nullable=False, index=True)
    contact_id = db.Column(db.Integer, nullable=True)
    contact_name = db.Column(db.String(140), default="")
    phone = db.Column(db.String(40), nullable=False)
    status = db.Column(db.String(30), default="delivered")  # sent, delivered, read, failed
    error_message = db.Column(db.String(255), default="")
    sent_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "campaign_id": self.campaign_id,
            "contact_id": self.contact_id,
            "contact_name": self.contact_name or "",
            "phone": self.phone,
            "status": self.status,
            "error_message": self.error_message or "",
            "sent_at": iso_dt(self.sent_at),
        }


class ActivityLog(db.Model):
    __tablename__ = "activity_logs"
    id = db.Column(db.Integer, primary_key=True)
    event_type = db.Column(db.String(50), nullable=False)
    title = db.Column(db.String(180), nullable=False)
    description = db.Column(db.Text, default="")
    status = db.Column(db.String(30), default="info")  # success, warning, error, info
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "event_type": self.event_type,
            "title": self.title,
            "description": self.description or "",
            "status": self.status or "info",
            "created_at": iso_dt(self.created_at),
        }


class IntegrationSettings(db.Model):
    __tablename__ = "integration_settings"
    id = db.Column(db.Integer, primary_key=True)
    business_name = db.Column(db.String(160), default="Apex Commerce Solutions")
    profile_status = db.Column(db.String(200), default="Official WhatsApp Business Account")
    profile_email = db.Column(db.String(180), default="support@apexcommerce.io")
    phone_number_display = db.Column(db.String(40), default="+1 (415) 890-4420")
    phone_number_id = db.Column(db.String(100), default="")
    waba_id = db.Column(db.String(100), default="")
    api_version = db.Column(db.String(20), default="v20.0")
    webhook_url = db.Column(db.String(255), default="https://api.yourdomain.com/api/webhook/whatsapp")
    webhook_verify_token = db.Column(db.String(120), default="")
    # Stored server-side only; never serialized in full to the frontend.
    access_token_secret = db.Column(db.Text, default="")
    connection_status = db.Column(db.String(40), default="Connected")
    business_hours_enabled = db.Column(db.Boolean, default=True)
    business_hours_start = db.Column(db.String(10), default="09:00")
    business_hours_end = db.Column(db.String(10), default="18:00")
    away_message_enabled = db.Column(db.Boolean, default=True)
    notification_sound = db.Column(db.Boolean, default=True)
    desktop_notifications = db.Column(db.Boolean, default=True)
    email_alerts = db.Column(db.Boolean, default=False)
    updated_at = db.Column(db.DateTime, default=utcnow)

    @staticmethod
    def _mask_secret(secret):
        if not secret:
            return ""
        if len(secret) <= 8:
            return "*" * len(secret)
        return f"{secret[:4]}{'*' * 12}{secret[-4:]}"

    def to_safe_dict(self):
        return {
            "id": self.id,
            "business_name": self.business_name,
            "profile_status": self.profile_status,
            "profile_email": self.profile_email,
            "phone_number_display": self.phone_number_display,
            "phone_number_id": self.phone_number_id,
            "waba_id": self.waba_id,
            "api_version": self.api_version,
            "webhook_url": self.webhook_url,
            "has_webhook_verify_token": bool(self.webhook_verify_token),
            "webhook_verify_token_masked": self._mask_secret(self.webhook_verify_token),
            "has_access_token": bool(self.access_token_secret),
            "access_token_masked": self._mask_secret(self.access_token_secret),
            "connection_status": self.connection_status,
            "business_hours_enabled": bool(self.business_hours_enabled),
            "business_hours_start": self.business_hours_start,
            "business_hours_end": self.business_hours_end,
            "away_message_enabled": bool(self.away_message_enabled),
            "notification_sound": bool(self.notification_sound),
            "desktop_notifications": bool(self.desktop_notifications),
            "email_alerts": bool(self.email_alerts),
            "updated_at": iso_dt(self.updated_at),
        }


class DailyMetric(db.Model):
    __tablename__ = "daily_metrics"
    id = db.Column(db.Integer, primary_key=True)
    date_label = db.Column(db.String(20), nullable=False)
    date_iso = db.Column(db.String(20), nullable=False)
    messages_sent = db.Column(db.Integer, default=0)
    messages_received = db.Column(db.Integer, default=0)
    delivered = db.Column(db.Integer, default=0)
    read = db.Column(db.Integer, default=0)
    replied = db.Column(db.Integer, default=0)
    failed = db.Column(db.Integer, default=0)
    automation_triggered = db.Column(db.Integer, default=0)

    def to_dict(self):
        return {
            "id": self.id,
            "date_label": self.date_label,
            "date_iso": self.date_iso,
            "messages_sent": self.messages_sent,
            "messages_received": self.messages_received,
            "delivered": self.delivered,
            "read": self.read,
            "replied": self.replied,
            "failed": self.failed,
            "automation_triggered": self.automation_triggered,
        }


class UserAccount(db.Model):
    __tablename__ = "user_accounts"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False)
    phone = db.Column(db.String(40), default="")
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(40), default="Admin")
    whatsapp_connected = db.Column(db.Boolean, default=False)
    whatsapp_mode = db.Column(db.String(20), default="none")  # none, demo, live
    connected_phone = db.Column(db.String(40), default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "phone": self.phone or "",
            "role": self.role or "Admin",
            "whatsapp_connected": bool(self.whatsapp_connected),
            "whatsapp_mode": self.whatsapp_mode or "none",
            "connected_phone": self.connected_phone or "",
            "created_at": iso_dt(self.created_at),
        }


class StatusUpdate(db.Model):
    __tablename__ = "status_updates"
    id = db.Column(db.Integer, primary_key=True)
    author_name = db.Column(db.String(140), nullable=False)
    author_color = db.Column(db.String(20), default="#075E54")
    caption = db.Column(db.Text, nullable=False)
    bg_color = db.Column(db.String(20), default="#075E54")
    views_count = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "author_name": self.author_name,
            "author_color": self.author_color,
            "caption": self.caption,
            "bg_color": self.bg_color,
            "views_count": self.views_count or 0,
            "created_at": iso_dt(self.created_at),
        }


class Channel(db.Model):
    __tablename__ = "channels"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, default="")
    followers_count = db.Column(db.Integer, default=0)
    verified = db.Column(db.Boolean, default=True)
    last_post = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "followers_count": self.followers_count or 0,
            "verified": bool(self.verified),
            "last_post": self.last_post or "",
            "created_at": iso_dt(self.created_at),
        }


class ScheduledMessage(db.Model):
    __tablename__ = "scheduled_messages"
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=False)
    content = db.Column(db.Text, nullable=False)
    scheduled_for = db.Column(db.DateTime, nullable=False)
    status = db.Column(db.String(30), default="scheduled")  # scheduled, sent, cancelled
    created_at = db.Column(db.DateTime, default=utcnow)

    conversation = db.relationship("Conversation", lazy="joined")

    def to_dict(self):
        conv_name = "Contact"
        if self.conversation:
            conv_name = self.conversation.group_name if self.conversation.is_group else (self.conversation.contact.name if self.conversation.contact else "Contact")
        return {
            "id": self.id,
            "conversation_id": self.conversation_id,
            "recipient_name": conv_name,
            "content": self.content,
            "scheduled_for": iso_dt(self.scheduled_for),
            "status": self.status,
            "created_at": iso_dt(self.created_at),
        }


# =====================================================================
# Healthcare / Child Therapy Clinic Management Models
# =====================================================================


class ClinicSettings(db.Model):
    __tablename__ = "clinic_settings"
    id = db.Column(db.Integer, primary_key=True)
    clinic_name = db.Column(db.String(180), default="CareBridge Child Therapy & Wellness Center")
    clinic_address = db.Column(db.Text, default="42 Wellness Avenue, Medical District, New Delhi 110001")
    clinic_phone = db.Column(db.String(40), default="+91 98110 44550")
    clinic_email = db.Column(db.String(180), default="frontdesk@carebridgeclinic.in")
    clinic_reg_number = db.Column(db.String(100), default="REG-CLINIC-2026-0041")
    currency = db.Column(db.String(10), default="INR")
    receipt_prefix = db.Column(db.String(20), default="RCP")
    patient_id_prefix = db.Column(db.String(20), default="PAT")
    auto_create_patient_account = db.Column(db.Boolean, default=True)
    send_welcome_whatsapp = db.Column(db.Boolean, default=True)
    send_appointment_confirmation = db.Column(db.Boolean, default=True)
    send_payment_receipt_whatsapp = db.Column(db.Boolean, default=False)
    reminder_hours_before = db.Column(db.Integer, default=24)
    followup_delay_hours = db.Column(db.Integer, default=24)
    feedback_delay_hours = db.Column(db.Integer, default=2)
    welcome_template_name = db.Column(db.String(120), default="clinic_patient_welcome")
    appointment_template_name = db.Column(db.String(120), default="clinic_appointment_confirm")
    reminder_template_name = db.Column(db.String(120), default="clinic_appointment_reminder")
    followup_template_name = db.Column(db.String(120), default="clinic_first_session_followup")
    feedback_template_name = db.Column(db.String(120), default="clinic_feedback_request")
    payment_template_name = db.Column(db.String(120), default="clinic_payment_receipt")
    public_app_url = db.Column(db.String(255), default="http://localhost:3000")
    updated_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "clinic_name": self.clinic_name,
            "clinic_address": self.clinic_address or "",
            "clinic_phone": self.clinic_phone or "",
            "clinic_email": self.clinic_email or "",
            "clinic_reg_number": self.clinic_reg_number or "",
            "currency": self.currency or "INR",
            "receipt_prefix": self.receipt_prefix or "RCP",
            "patient_id_prefix": self.patient_id_prefix or "PAT",
            "auto_create_patient_account": bool(self.auto_create_patient_account),
            "send_welcome_whatsapp": bool(self.send_welcome_whatsapp),
            "send_appointment_confirmation": bool(self.send_appointment_confirmation),
            "send_payment_receipt_whatsapp": bool(self.send_payment_receipt_whatsapp),
            "reminder_hours_before": self.reminder_hours_before or 24,
            "followup_delay_hours": self.followup_delay_hours or 24,
            "feedback_delay_hours": self.feedback_delay_hours or 2,
            "welcome_template_name": self.welcome_template_name or "",
            "appointment_template_name": self.appointment_template_name or "",
            "reminder_template_name": self.reminder_template_name or "",
            "followup_template_name": self.followup_template_name or "",
            "feedback_template_name": self.feedback_template_name or "",
            "payment_template_name": self.payment_template_name or "",
            "public_app_url": self.public_app_url or "http://localhost:3000",
            "updated_at": iso_dt(self.updated_at),
        }


class TherapyService(db.Model):
    __tablename__ = "therapy_services"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), unique=True, nullable=False)
    code = db.Column(db.String(30), default="")
    duration_minutes = db.Column(db.Integer, default=45)
    fee_amount = db.Column(db.Float, default=1000.0)
    description = db.Column(db.Text, default="")
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "code": self.code or "",
            "duration_minutes": self.duration_minutes or 45,
            "fee_amount": float(self.fee_amount or 0),
            "description": self.description or "",
            "is_active": bool(self.is_active),
            "created_at": iso_dt(self.created_at),
        }


class Patient(db.Model):
    __tablename__ = "patients"
    id = db.Column(db.Integer, primary_key=True)
    patient_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    name = db.Column(db.String(140), nullable=False)
    guardian_name = db.Column(db.String(140), default="")
    phone = db.Column(db.String(40), unique=True, nullable=False, index=True)
    phone_normalized = db.Column(db.String(30), unique=True, nullable=False, index=True)
    email = db.Column(db.String(180), default="")
    age = db.Column(db.String(20), default="")
    gender = db.Column(db.String(30), default="")
    date_of_birth = db.Column(db.String(20), default="")
    address = db.Column(db.Text, default="")
    medical_notes = db.Column(db.Text, default="")
    primary_service = db.Column(db.String(140), default="")
    status = db.Column(db.String(30), default="Active")  # Active, Inactive
    creation_source = db.Column(db.String(30), default="manual")  # automatic, manual, enquiry
    contact_id = db.Column(db.Integer, db.ForeignKey("contacts.id"), nullable=True)
    enquiry_id = db.Column(db.Integer, nullable=True)
    created_by = db.Column(db.String(120), default="System")
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    contact = db.relationship("Contact", lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "patient_code": self.patient_code,
            "name": self.name,
            "guardian_name": self.guardian_name or "",
            "phone": self.phone,
            "email": self.email or "",
            "age": self.age or "",
            "gender": self.gender or "",
            "date_of_birth": self.date_of_birth or "",
            "address": self.address or "",
            "medical_notes": self.medical_notes or "",
            "primary_service": self.primary_service or "",
            "status": self.status or "Active",
            "creation_source": self.creation_source or "manual",
            "contact_id": self.contact_id,
            "enquiry_id": self.enquiry_id,
            "created_by": self.created_by or "System",
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }


class PatientEnquiry(db.Model):
    __tablename__ = "patient_enquiries"
    id = db.Column(db.Integer, primary_key=True)
    enquiry_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    patient_name = db.Column(db.String(140), nullable=False)
    guardian_name = db.Column(db.String(140), default="")
    phone = db.Column(db.String(40), nullable=False, index=True)
    email = db.Column(db.String(180), default="")
    age = db.Column(db.String(20), default="")
    gender = db.Column(db.String(30), default="")
    enquiry_date = db.Column(db.String(20), nullable=False)
    required_service = db.Column(db.String(140), default="")
    preferred_time_slot = db.Column(db.String(80), default="")
    enquiry_source = db.Column(db.String(80), default="Walk-in")
    notes = db.Column(db.Text, default="")
    status = db.Column(db.String(40), default="New")  # New, Contacted, Interested, Follow-up Required, Converted, Not Interested
    follow_up_date = db.Column(db.String(20), default="")
    assigned_to = db.Column(db.String(120), default="Front Desk")
    converted_patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    converted_patient = db.relationship("Patient", lazy="joined", foreign_keys=[converted_patient_id])
    follow_ups = db.relationship(
        "EnquiryFollowUp",
        backref="enquiry",
        lazy="dynamic",
        cascade="all, delete-orphan",
        order_by="EnquiryFollowUp.created_at.desc()",
    )

    def to_dict(self, include_follow_ups=False):
        data = {
            "id": self.id,
            "enquiry_code": self.enquiry_code,
            "patient_name": self.patient_name,
            "guardian_name": self.guardian_name or "",
            "phone": self.phone,
            "email": self.email or "",
            "age": self.age or "",
            "gender": self.gender or "",
            "enquiry_date": self.enquiry_date,
            "required_service": self.required_service or "",
            "preferred_time_slot": self.preferred_time_slot or "",
            "enquiry_source": self.enquiry_source or "Walk-in",
            "notes": self.notes or "",
            "status": self.status or "New",
            "follow_up_date": self.follow_up_date or "",
            "assigned_to": self.assigned_to or "Front Desk",
            "converted_patient_id": self.converted_patient_id,
            "converted_patient_code": self.converted_patient.patient_code if self.converted_patient else None,
            "follow_up_count": self.follow_ups.count(),
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }
        if include_follow_ups:
            data["follow_ups"] = [f.to_dict() for f in self.follow_ups.all()]
        return data


class EnquiryFollowUp(db.Model):
    __tablename__ = "enquiry_follow_ups"
    id = db.Column(db.Integer, primary_key=True)
    enquiry_id = db.Column(db.Integer, db.ForeignKey("patient_enquiries.id"), nullable=False, index=True)
    note = db.Column(db.Text, nullable=False)
    outcome = db.Column(db.String(80), default="")
    next_follow_up_date = db.Column(db.String(20), default="")
    status_after = db.Column(db.String(40), default="")
    created_by = db.Column(db.String(120), default="Receptionist")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "enquiry_id": self.enquiry_id,
            "note": self.note,
            "outcome": self.outcome or "",
            "next_follow_up_date": self.next_follow_up_date or "",
            "status_after": self.status_after or "",
            "created_by": self.created_by or "Receptionist",
            "created_at": iso_dt(self.created_at),
        }


class Teacher(db.Model):
    __tablename__ = "teachers"
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.String(40), unique=True, nullable=False, index=True)
    name = db.Column(db.String(140), nullable=False)
    phone = db.Column(db.String(40), default="")
    email = db.Column(db.String(180), default="")
    specialization = db.Column(db.String(160), default="")
    qualifications = db.Column(db.Text, default="")
    available_days_json = db.Column(db.Text, default='["Mon","Tue","Wed","Thu","Fri"]')
    available_start = db.Column(db.String(10), default="09:00")
    available_end = db.Column(db.String(10), default="17:00")
    assigned_services_json = db.Column(db.Text, default="[]")
    status = db.Column(db.String(20), default="Active")  # Active, Inactive
    avatar_color = db.Column(db.String(20), default="#4F46E5")
    notes = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "employee_id": self.employee_id,
            "name": self.name,
            "phone": self.phone or "",
            "email": self.email or "",
            "specialization": self.specialization or "",
            "qualifications": self.qualifications or "",
            "available_days": json.loads(self.available_days_json or "[]"),
            "available_start": self.available_start or "09:00",
            "available_end": self.available_end or "17:00",
            "assigned_services": json.loads(self.assigned_services_json or "[]"),
            "status": self.status or "Active",
            "is_active": (self.status or "Active") == "Active",
            "avatar_color": self.avatar_color or "#4F46E5",
            "notes": self.notes or "",
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }


class Appointment(db.Model):
    __tablename__ = "appointments"
    id = db.Column(db.Integer, primary_key=True)
    appointment_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=False, index=True)
    service_id = db.Column(db.Integer, db.ForeignKey("therapy_services.id"), nullable=True)
    service_name = db.Column(db.String(140), nullable=False)
    appointment_date = db.Column(db.String(20), nullable=False, index=True)  # YYYY-MM-DD
    start_time = db.Column(db.String(10), nullable=False)  # HH:MM
    end_time = db.Column(db.String(10), nullable=False)  # HH:MM
    duration_minutes = db.Column(db.Integer, default=45)
    status = db.Column(db.String(30), default="Scheduled")  # Scheduled, Confirmed, Completed, Cancelled, Rescheduled, No-Show
    attendance_status = db.Column(db.String(20), default="Pending")  # Pending, Present, Absent
    is_first_session = db.Column(db.Boolean, default=False)
    fee_amount = db.Column(db.Float, default=0.0)
    notes = db.Column(db.Text, default="")
    created_by = db.Column(db.String(120), default="Receptionist")
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    patient = db.relationship("Patient", lazy="joined")
    service = db.relationship("TherapyService", lazy="joined")
    teacher_links = db.relationship(
        "AppointmentTeacher",
        backref="appointment",
        lazy="joined",
        cascade="all, delete-orphan",
    )

    def to_dict(self, include_history=False):
        active_teachers = []
        for link in (self.teacher_links or []):
            if link.is_active and link.teacher:
                active_teachers.append({
                    "id": link.teacher.id,
                    "employee_id": link.teacher.employee_id,
                    "name": link.teacher.name,
                    "specialization": link.teacher.specialization or "",
                    "phone": link.teacher.phone or "",
                    "avatar_color": link.teacher.avatar_color or "#4F46E5",
                    "role_label": link.role_label or "Primary Therapist",
                    "status": link.teacher.status or "Active",
                })
        teacher_names = ", ".join(t["name"] for t in active_teachers)
        data = {
            "id": self.id,
            "appointment_code": self.appointment_code,
            "patient_id": self.patient_id,
            "patient_code": self.patient.patient_code if self.patient else "",
            "patient_name": self.patient.name if self.patient else "Unknown Patient",
            "guardian_name": self.patient.guardian_name if self.patient else "",
            "patient_phone": self.patient.phone if self.patient else "",
            "service_id": self.service_id,
            "service_name": self.service_name,
            "appointment_date": self.appointment_date,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "duration_minutes": self.duration_minutes or 45,
            "status": self.status or "Scheduled",
            "attendance_status": self.attendance_status or "Pending",
            "is_first_session": bool(self.is_first_session),
            "fee_amount": float(self.fee_amount or 0),
            "notes": self.notes or "",
            "teachers": active_teachers,
            "teacher_ids": [t["id"] for t in active_teachers],
            "teacher_names": teacher_names,
            "created_by": self.created_by or "Receptionist",
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }
        if include_history:
            hist = (
                TeacherAssignmentHistory.query.filter_by(appointment_id=self.id)
                .order_by(TeacherAssignmentHistory.created_at.desc())
                .all()
            )
            data["assignment_history"] = [h.to_dict() for h in hist]
        return data


class AppointmentTeacher(db.Model):
    __tablename__ = "appointment_teachers"
    id = db.Column(db.Integer, primary_key=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False, index=True)
    role_label = db.Column(db.String(60), default="Primary Therapist")
    is_active = db.Column(db.Boolean, default=True)
    assigned_by = db.Column(db.String(120), default="Receptionist")
    assigned_at = db.Column(db.DateTime, default=utcnow)

    teacher = db.relationship("Teacher", lazy="joined")


class TeacherAssignmentHistory(db.Model):
    __tablename__ = "teacher_assignment_history"
    id = db.Column(db.Integer, primary_key=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=True)
    action = db.Column(db.String(30), nullable=False)  # assigned, removed, replaced
    teacher_name = db.Column(db.String(140), default="")
    previous_teacher_name = db.Column(db.String(140), default="")
    performed_by = db.Column(db.String(120), default="Receptionist")
    notes = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "appointment_id": self.appointment_id,
            "teacher_id": self.teacher_id,
            "action": self.action,
            "teacher_name": self.teacher_name or "",
            "previous_teacher_name": self.previous_teacher_name or "",
            "performed_by": self.performed_by or "Receptionist",
            "notes": self.notes or "",
            "created_at": iso_dt(self.created_at),
        }


class Payment(db.Model):
    __tablename__ = "payments"
    id = db.Column(db.Integer, primary_key=True)
    payment_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=False, index=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=True)
    service_details = db.Column(db.String(220), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    payment_date = db.Column(db.String(20), nullable=False, index=True)
    payment_mode = db.Column(db.String(40), default="UPI")  # Cash, UPI, Bank Transfer, Card, Insurance
    transaction_id = db.Column(db.String(120), default="")
    status = db.Column(db.String(30), default="Paid")  # Paid, Pending, Partial, Refunded, Failed
    notes = db.Column(db.Text, default="")
    recorded_by = db.Column(db.String(120), default="Receptionist")
    idempotency_key = db.Column(db.String(120), unique=True, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    patient = db.relationship("Patient", lazy="joined")
    appointment = db.relationship("Appointment", lazy="joined")
    slip = db.relationship("PaymentSlip", backref="payment", uselist=False, lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "payment_code": self.payment_code,
            "patient_id": self.patient_id,
            "patient_code": self.patient.patient_code if self.patient else "",
            "patient_name": self.patient.name if self.patient else "Unknown Patient",
            "guardian_name": self.patient.guardian_name if self.patient else "",
            "phone": self.patient.phone if self.patient else "",
            "appointment_id": self.appointment_id,
            "appointment_code": self.appointment.appointment_code if self.appointment else None,
            "service_details": self.service_details,
            "amount": float(self.amount or 0),
            "payment_date": self.payment_date,
            "payment_mode": self.payment_mode,
            "transaction_id": self.transaction_id or "",
            "status": self.status,
            "notes": self.notes or "",
            "recorded_by": self.recorded_by or "Receptionist",
            "has_slip": self.slip is not None,
            "receipt_number": self.slip.receipt_number if self.slip else None,
            "slip_id": self.slip.id if self.slip else None,
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }


class PaymentSlip(db.Model):
    __tablename__ = "payment_slips"
    id = db.Column(db.Integer, primary_key=True)
    receipt_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    payment_id = db.Column(db.Integer, db.ForeignKey("payments.id"), unique=True, nullable=False, index=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=False, index=True)
    patient_code_snapshot = db.Column(db.String(40), nullable=False)
    patient_name_snapshot = db.Column(db.String(140), nullable=False)
    guardian_name_snapshot = db.Column(db.String(140), default="")
    phone_snapshot = db.Column(db.String(40), default="")
    payment_date = db.Column(db.String(20), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    payment_mode = db.Column(db.String(40), nullable=False)
    service_details = db.Column(db.String(220), nullable=False)
    transaction_id = db.Column(db.String(120), default="")
    payment_status = db.Column(db.String(30), default="Paid")
    generation_mode = db.Column(db.String(20), default="automatic")  # automatic, manual
    issued_by = db.Column(db.String(120), default="System")
    issued_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "receipt_number": self.receipt_number,
            "payment_id": self.payment_id,
            "patient_id": self.patient_id,
            "patient_code": self.patient_code_snapshot,
            "patient_name": self.patient_name_snapshot,
            "guardian_name": self.guardian_name_snapshot or "",
            "phone": self.phone_snapshot or "",
            "payment_date": self.payment_date,
            "amount": float(self.amount or 0),
            "payment_mode": self.payment_mode,
            "service_details": self.service_details,
            "transaction_id": self.transaction_id or "",
            "payment_status": self.payment_status,
            "generation_mode": self.generation_mode,
            "issued_by": self.issued_by or "System",
            "issued_at": iso_dt(self.issued_at),
        }


class ChecklistItem(db.Model):
    __tablename__ = "checklist_items"
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, default="")
    category = db.Column(db.String(60), default="Operations")
    sort_order = db.Column(db.Integer, default=0)
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description or "",
            "category": self.category or "Operations",
            "sort_order": self.sort_order or 0,
            "is_active": bool(self.is_active),
            "created_at": iso_dt(self.created_at),
        }


class ChecklistEntry(db.Model):
    __tablename__ = "checklist_entries"
    __table_args__ = (
        db.UniqueConstraint("item_id", "entry_date", name="uq_checklist_item_date"),
    )
    id = db.Column(db.Integer, primary_key=True)
    item_id = db.Column(db.Integer, db.ForeignKey("checklist_items.id"), nullable=False, index=True)
    entry_date = db.Column(db.String(20), nullable=False, index=True)  # YYYY-MM-DD
    is_completed = db.Column(db.Boolean, default=False)
    completed_by = db.Column(db.String(120), default="")
    completed_at = db.Column(db.DateTime, nullable=True)
    notes = db.Column(db.Text, default="")

    item = db.relationship("ChecklistItem", lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "item_id": self.item_id,
            "entry_date": self.entry_date,
            "is_completed": bool(self.is_completed),
            "completed_by": self.completed_by or "",
            "completed_at": iso_dt(self.completed_at),
            "notes": self.notes or "",
        }


class FollowUpRule(db.Model):
    __tablename__ = "follow_up_rules"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    trigger_event = db.Column(db.String(60), unique=True, nullable=False)
    # registration, appointment_confirmed, appointment_reminder, first_session_followup, feedback_request, payment_receipt
    delay_hours = db.Column(db.Integer, default=0)
    template_name = db.Column(db.String(140), default="")
    message_body = db.Column(db.Text, default="")
    use_template = db.Column(db.Boolean, default=True)
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "trigger_event": self.trigger_event,
            "delay_hours": self.delay_hours or 0,
            "template_name": self.template_name or "",
            "message_body": self.message_body or "",
            "use_template": bool(self.use_template),
            "is_active": bool(self.is_active),
            "created_at": iso_dt(self.created_at),
            "updated_at": iso_dt(self.updated_at),
        }


class FollowUpMessageLog(db.Model):
    __tablename__ = "follow_up_message_logs"
    id = db.Column(db.Integer, primary_key=True)
    rule_id = db.Column(db.Integer, db.ForeignKey("follow_up_rules.id"), nullable=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=True, index=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=True)
    recipient_name = db.Column(db.String(140), default="")
    phone = db.Column(db.String(40), nullable=False)
    message_type = db.Column(db.String(60), default="manual")
    template_name = db.Column(db.String(140), default="")
    template_params_json = db.Column(db.Text, default="[]")
    content = db.Column(db.Text, default="")
    delivery_mode = db.Column(db.String(30), default="sandbox")  # live_template, live_text, sandbox
    status = db.Column(db.String(30), default="sent")  # queued, sent, delivered, read, failed, skipped
    wa_message_id = db.Column(db.String(160), default="", index=True)
    error_message = db.Column(db.Text, default="")
    retry_count = db.Column(db.Integer, default=0)
    scheduled_for = db.Column(db.DateTime, nullable=True)
    sent_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    patient = db.relationship("Patient", lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "rule_id": self.rule_id,
            "patient_id": self.patient_id,
            "patient_code": self.patient.patient_code if self.patient else None,
            "appointment_id": self.appointment_id,
            "conversation_id": self.conversation_id,
            "recipient_name": self.recipient_name or "",
            "phone": self.phone,
            "message_type": self.message_type,
            "template_name": self.template_name or "",
            "content": self.content or "",
            "delivery_mode": self.delivery_mode or "sandbox",
            "status": self.status or "sent",
            "wa_message_id": self.wa_message_id or "",
            "error_message": self.error_message or "",
            "retry_count": self.retry_count or 0,
            "scheduled_for": iso_dt(self.scheduled_for),
            "sent_at": iso_dt(self.sent_at),
            "created_at": iso_dt(self.created_at),
        }


class FeedbackRequest(db.Model):
    __tablename__ = "feedback_requests"
    id = db.Column(db.Integer, primary_key=True)
    token = db.Column(db.String(64), unique=True, nullable=False, index=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=False, index=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=True)
    therapist_names = db.Column(db.String(255), default="")
    appointment_date = db.Column(db.String(20), default="")
    is_submitted = db.Column(db.Boolean, default=False)
    sent_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    patient = db.relationship("Patient", lazy="joined")
    appointment = db.relationship("Appointment", lazy="joined")

    def to_dict(self, base_url="http://localhost:3000"):
        return {
            "id": self.id,
            "token": self.token,
            "feedback_url": f"{base_url.rstrip('/')}/feedback/{self.token}",
            "patient_id": self.patient_id,
            "patient_name": self.patient.name if self.patient else "",
            "guardian_name": self.patient.guardian_name if self.patient else "",
            "phone": self.patient.phone if self.patient else "",
            "appointment_id": self.appointment_id,
            "appointment_code": self.appointment.appointment_code if self.appointment else None,
            "therapist_names": self.therapist_names or "",
            "appointment_date": self.appointment_date or "",
            "is_submitted": bool(self.is_submitted),
            "sent_at": iso_dt(self.sent_at),
            "created_at": iso_dt(self.created_at),
        }


class PatientFeedback(db.Model):
    __tablename__ = "patient_feedbacks"
    id = db.Column(db.Integer, primary_key=True)
    request_id = db.Column(db.Integer, db.ForeignKey("feedback_requests.id"), unique=True, nullable=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.id"), nullable=False, index=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey("appointments.id"), nullable=True)
    patient_name = db.Column(db.String(140), nullable=False)
    guardian_name = db.Column(db.String(140), default="")
    therapist_name = db.Column(db.String(200), default="")
    appointment_date = db.Column(db.String(20), default="")
    overall_rating = db.Column(db.Integer, nullable=False)
    staff_rating = db.Column(db.Integer, nullable=False)
    therapy_rating = db.Column(db.Integer, nullable=False)
    comments = db.Column(db.Text, default="")
    submitted_at = db.Column(db.DateTime, default=utcnow)

    patient = db.relationship("Patient", lazy="joined")

    def to_dict(self):
        avg = round((self.overall_rating + self.staff_rating + self.therapy_rating) / 3.0, 2)
        return {
            "id": self.id,
            "request_id": self.request_id,
            "patient_id": self.patient_id,
            "patient_code": self.patient.patient_code if self.patient else "",
            "appointment_id": self.appointment_id,
            "patient_name": self.patient_name,
            "guardian_name": self.guardian_name or "",
            "therapist_name": self.therapist_name or "",
            "appointment_date": self.appointment_date or "",
            "overall_rating": self.overall_rating,
            "staff_rating": self.staff_rating,
            "therapy_rating": self.therapy_rating,
            "average_rating": avg,
            "comments": self.comments or "",
            "submitted_at": iso_dt(self.submitted_at),
        }

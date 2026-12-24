import csv
from datetime import datetime, timedelta, timezone
from functools import wraps
import io
import json
import logging
import mimetypes
import os
import random
import re
import threading
import time
from urllib.parse import quote, unquote

from flask import Flask, Response, g, jsonify, request, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
import openpyxl
import requests as http_requests
from sqlalchemy.orm import joinedload
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

from automation_engine import execute_automations_for_message
from clinic_routes import init_clinic_blueprint
from clinic_seed import seed_clinic_data
from models import (
    ActivityLog,
    Automation,
    BroadcastList,
    Campaign,
    CampaignLog,
    Channel,
    Contact,
    Conversation,
    DailyMetric,
    FollowUpMessageLog,
    IntegrationSettings,
    Message,
    ScheduledMessage,
    StatusUpdate,
    TeamMember,
    Template,
    UserAccount,
    db,
)
from seed import seed_database
from whatsapp_cloud import WhatsAppCloudClient

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("wa_platform")


def _load_env_file():
    env_path = os.path.join(BASE_DIR, ".env")
    if not os.path.exists(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


_load_env_file()

META_APP_ID = os.environ.get("META_APP_ID", "")
META_APP_SECRET = os.environ.get("META_APP_SECRET", "")
META_BUSINESS_ID = os.environ.get("META_BUSINESS_ID", "")
META_API_VERSION = os.environ.get("META_API_VERSION", "v20.0")

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("FLASK_SECRET_KEY", "wa-platform-dev-secret-change-in-prod")
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get(
    "DATABASE_URL",
    f"sqlite:///{os.path.join(BASE_DIR, 'whatsapp_platform.db')}",
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024  # 25 MB upload limit

CORS(app, resources={r"/api/*": {"origins": "*"}}, supports_credentials=True)
db.init_app(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")
token_serializer = URLSafeTimedSerializer(app.config["SECRET_KEY"])
app.register_blueprint(init_clinic_blueprint(socketio))


def _create_session_token(user_id: int) -> str:
    return token_serializer.dumps({"uid": user_id}, salt="wa-auth-session")


def _verify_session_token(token: str) -> UserAccount | None:
    if not token:
        return None
    try:
        data = token_serializer.loads(token, salt="wa-auth-session", max_age=86400 * 7)
        return UserAccount.query.get(data.get("uid"))
    except (BadSignature, SignatureExpired):
        return None


def _extract_token() -> str:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return request.cookies.get("wa_session", "")


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = _verify_session_token(_extract_token())
        if not user:
            return jsonify({"error": "Authentication required"}), 401
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


@app.before_request
def enforce_api_auth():
    if request.method == "OPTIONS":
        return None
    path = request.path or ""
    if not path.startswith("/api/"):
        return None
    public_prefixes = (
        "/api/health",
        "/api/contact-inquiry",
        "/api/auth/register",
        "/api/auth/login",
        "/api/auth/logout",
        "/api/auth/me",
        "/api/webhook/whatsapp",
        "/api/public/feedback/",
        "/api/uploads/",
        "/api/sample-files/",
    )
    if any(path.startswith(p) for p in public_prefixes):
        return None
    user = _verify_session_token(_extract_token())
    if not user:
        return jsonify({"error": "Authentication required"}), 401
    g.current_user = user
    return None


@app.after_request
def add_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


with app.app_context():
    db.create_all()
    # Lightweight schema migration if existing DB lacks wa_message_id or error_message
    for _col_sql in (
        "ALTER TABLE messages ADD COLUMN wa_message_id VARCHAR(160) DEFAULT ''",
        "ALTER TABLE messages ADD COLUMN error_message TEXT DEFAULT ''",
    ):
        _col_name = _col_sql.split("ADD COLUMN ")[1].split()[0]
        try:
            db.session.execute(db.text(f"SELECT {_col_name} FROM messages LIMIT 1"))
        except Exception:
            db.session.rollback()
            try:
                db.session.execute(db.text(_col_sql))
                db.session.commit()
            except Exception:
                db.session.rollback()

    seed_database()
    seed_clinic_data()
    # Sync .env WhatsApp Cloud credentials into IntegrationSettings
    _s = IntegrationSettings.query.first()
    if _s:
        if os.environ.get("META_PHONE_NUMBER_ID"):
            _s.phone_number_id = os.environ["META_PHONE_NUMBER_ID"]
        if os.environ.get("META_WABA_ID"):
            _s.waba_id = os.environ["META_WABA_ID"]
        if os.environ.get("META_ACCESS_TOKEN"):
            _s.access_token_secret = os.environ["META_ACCESS_TOKEN"]
        if os.environ.get("META_WEBHOOK_VERIFY_TOKEN"):
            _s.webhook_verify_token = os.environ["META_WEBHOOK_VERIFY_TOKEN"]
        if os.environ.get("META_WEBHOOK_URL"):
            _s.webhook_url = os.environ["META_WEBHOOK_URL"]
        if META_API_VERSION:
            _s.api_version = META_API_VERSION

        _client = WhatsAppCloudClient(_s.phone_number_id, _s.access_token_secret, _s.api_version)
        if _client.is_live_configured:
            _check = _client.verify_connection()
            if _check.get("ok"):
                _s.connection_status = "Connected"
                if _check.get("display_phone_number"):
                    _s.phone_number_display = _check["display_phone_number"]
                _admin = UserAccount.query.first()
                if _admin:
                    _admin.whatsapp_connected = True
                    _admin.whatsapp_mode = "live"
                    _admin.connected_phone = _s.phone_number_display
            if _s.waba_id:
                WhatsAppCloudClient.subscribe_waba_to_app(_s.waba_id, _s.access_token_secret, _s.api_version)
        db.session.commit()


def _schedule_status_progression(message_id: int, conversation_id: int):
    """Simulate realistic WhatsApp delivery -> read tick progression over Socket.IO."""

    def worker():
        time.sleep(0.9)
        with app.app_context():
            msg = Message.query.get(message_id)
            conv = Conversation.query.get(conversation_id)
            if not msg:
                return
            if msg.status == "sent":
                msg.status = "delivered"
                if conv and conv.last_message_sender == "agent":
                    conv.last_message_status = "delivered"
                db.session.commit()
                socketio.emit("message:status", {"id": msg.id, "conversation_id": conversation_id, "status": "delivered"})
                socketio.emit("conversation:updated", conv.to_dict() if conv else {})

        time.sleep(1.8)
        with app.app_context():
            msg = Message.query.get(message_id)
            conv = Conversation.query.get(conversation_id)
            if not msg:
                return
            if msg.status in ("sent", "delivered"):
                msg.status = "read"
                if conv and conv.last_message_sender == "agent":
                    conv.last_message_status = "read"
                db.session.commit()
                socketio.emit("message:status", {"id": msg.id, "conversation_id": conversation_id, "status": "read"})
                socketio.emit("conversation:updated", conv.to_dict() if conv else {})

    threading.Thread(target=worker, daemon=True).start()


def _find_contact_by_wa_phone(raw_phone: str) -> Contact | None:
    """Match an incoming Meta WhatsApp ID/phone against local contacts."""
    digits = "".join(ch for ch in (raw_phone or "") if ch.isdigit())
    if not digits:
        return None
    candidates = [raw_phone, f"+{digits}", digits]
    if len(digits) > 10:
        candidates.append(digits[-10:])
    return Contact.query.filter(Contact.phone.in_(candidates)).first()


def _is_customer_service_window_open(conv: Conversation) -> bool:
    """Return True if the contact sent an inbound WhatsApp message within the last 24 hours."""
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


def _dispatch_live_message(
    conv: Conversation,
    msg: Message,
    template_name: str = "",
    template_language: str = "en_US",
    template_params: list | None = None,
) -> dict:
    """Dispatch an outbound message through Meta Cloud API when live credentials are active."""
    settings = IntegrationSettings.query.first()
    if not settings or not conv.contact or not conv.contact.phone:
        return {"mode": "sandbox", "status": "sent"}

    client = WhatsAppCloudClient(settings.phone_number_id, settings.access_token_secret, settings.api_version)
    if not client.is_live_configured:
        return {"mode": "sandbox", "status": "sent"}

    phone = conv.contact.phone.strip()
    if msg.msg_type == "template" and template_name:
        meta_result = client.send_template_message(
            phone, template_name, template_language or "en_US", template_params or None
        )
    elif msg.msg_type in ("image", "video", "audio", "document") and (msg.media_url or "").startswith("/api/uploads/"):
        stored_name = unquote(msg.media_url.split("/api/uploads/", 1)[1])
        file_path = os.path.join(UPLOAD_DIR, os.path.basename(stored_name))
        if os.path.exists(file_path):
            mime_type = mimetypes.guess_type(file_path)[0] or "application/octet-stream"
            up_res = client.upload_media(file_path, mime_type)
            if up_res.get("ok"):
                caption = msg.content if msg.content and msg.content != msg.media_name else ""
                meta_result = client.send_media_message(
                    phone, msg.msg_type, up_res["media_id"], caption=caption, filename=msg.media_name
                )
            else:
                meta_result = {"mode": "live", "status": "failed", "error": up_res.get("error", "Media upload failed")}
        else:
            meta_result = {"mode": "live", "status": "failed", "error": "Uploaded media file not found on server."}
    elif msg.msg_type == "interactive" and msg.interactive_data_json:
        meta_result = client.send_interactive_message(phone, json.loads(msg.interactive_data_json))
    else:
        meta_result = client.send_text_message(phone, msg.content)

    if meta_result.get("mode") == "live":
        msg.wa_message_id = meta_result.get("wamid", "")
        msg.status = meta_result.get("status", "sent")
        if msg.status == "failed":
            msg.error_message = meta_result.get("error", "Meta Cloud API delivery failed")
            db.session.add(ActivityLog(
                event_type="whatsapp_error",
                title=f"Delivery failed to {conv.contact.name}",
                description=f"{phone}: {msg.error_message}",
                status="error",
            ))
        conv.last_message_status = msg.status
        db.session.commit()
    return meta_result


# --- Health & Public Inquiry ---
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "service": "whatsapp-business-platform-api", "timestamp": datetime.now(timezone.utc).isoformat()})


@app.route("/api/contact-inquiry", methods=["POST"])
def contact_inquiry():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()[:120]
    email = (data.get("email") or "").strip()[:180]
    message = (data.get("message") or "").strip()[:2000]
    if not name or not email or not message:
        return jsonify({"error": "Name, email, and message are required"}), 400
    if not _EMAIL_RE.match(email):
        return jsonify({"error": "Please provide a valid email address"}), 400
    db.session.add(ActivityLog(
        event_type="inquiry",
        title=f"Website inquiry from {name}",
        description=f"{email}: {message[:160]}",
        status="info",
    ))
    db.session.commit()
    return jsonify({"ok": True, "message": "Thank you. Our solutions team will respond shortly."}), 201


# --- Authentication & WhatsApp Onboarding ---
@app.route("/api/auth/register", methods=["POST"])
def register_user():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()

    if not name or not _EMAIL_RE.match(email) or len(password) < 6:
        return jsonify({"error": "Name, valid email, and password (min 6 characters) are required"}), 400
    if UserAccount.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists"}), 409

    user = UserAccount(
        name=name,
        email=email,
        phone=phone,
        password_hash=generate_password_hash(password),
        role="Admin",
        whatsapp_connected=False,
        whatsapp_mode="none",
    )
    db.session.add(user)
    db.session.commit()
    token = _create_session_token(user.id)
    return jsonify({"token": token, "user": user.to_dict()}), 201


@app.route("/api/auth/login", methods=["POST"])
def login_user():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    user = UserAccount.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid email or password"}), 401

    token = _create_session_token(user.id)
    return jsonify({"token": token, "user": user.to_dict()})


@app.route("/api/auth/logout", methods=["POST"])
def logout_user():
    return jsonify({"ok": True})


@app.route("/api/auth/me", methods=["GET"])
def get_current_user():
    user = _verify_session_token(_extract_token())
    if not user:
        return jsonify({"authenticated": False, "user": None}), 401
    s = IntegrationSettings.query.first()
    return jsonify({
        "authenticated": True,
        "user": user.to_dict(),
        "whatsapp_status": s.connection_status if s else "Not Configured",
    })


@app.route("/api/auth/connect-whatsapp", methods=["POST"])
@require_auth
def connect_whatsapp():
    data = request.get_json() or {}
    mode = data.get("mode", "demo")
    phone = (data.get("phone") or "").strip()
    user: UserAccount = g.current_user

    if mode == "demo":
        user.whatsapp_connected = False
        user.whatsapp_mode = "demo"
        if phone:
            user.connected_phone = phone
        db.session.commit()
        return jsonify({
            "user": user.to_dict(),
            "connected_live": False,
            "mode": "demo",
            "message": "Entered workspace in Demo Sandbox mode. Live WhatsApp numbers require Meta Cloud API verification.",
        })

    # Live Meta Cloud API verification
    phone_number_id = (data.get("phone_number_id") or "").strip()
    waba_id = (data.get("waba_id") or "").strip()
    access_token = (data.get("access_token") or "").strip()

    if not phone_number_id or not access_token:
        return jsonify({"error": "Phone Number ID and Meta Access Token are required for live connection"}), 400
    if access_token.startswith("demo_"):
        return jsonify({"error": "Demo tokens cannot be used for live Meta Cloud API connection"}), 400

    client = WhatsAppCloudClient(phone_number_id, access_token, "v20.0")
    result = client.verify_connection()
    if not result.get("ok"):
        return jsonify({"error": result.get("message", "Meta Cloud API verification failed"), "result": result}), 400

    s = IntegrationSettings.query.first()
    if s:
        s.phone_number_id = phone_number_id
        if waba_id:
            s.waba_id = waba_id
        s.access_token_secret = access_token
        s.connection_status = "Connected"
        if result.get("display_phone_number"):
            s.phone_number_display = result["display_phone_number"]

    user.whatsapp_connected = True
    user.whatsapp_mode = "live"
    user.connected_phone = result.get("display_phone_number") or phone
    db.session.commit()
    return jsonify({
        "user": user.to_dict(),
        "connected_live": True,
        "mode": "live",
        "message": result.get("message", "Connected to Meta WhatsApp Cloud API"),
    })


@app.route("/api/auth/otp/request", methods=["POST"])
def request_meta_otp():
    """Request phone number verification code using official Meta Cloud API when configured."""
    data = request.get_json() or {}
    phone_number_id = (data.get("phone_number_id") or "").strip()
    access_token = (data.get("access_token") or "").strip()
    code_method = data.get("code_method", "SMS")

    if not phone_number_id or not access_token or access_token.startswith("demo_"):
        return jsonify({
            "error": "Live Meta Cloud API Phone Number ID and System User Access Token are required to send an official WhatsApp OTP code."
        }), 400

    try:
        resp = http_requests.post(
            f"https://graph.facebook.com/v20.0/{phone_number_id}/request_code",
            headers={"Authorization": f"Bearer {access_token}"},
            json={"code_method": code_method, "language": "en_US"},
            timeout=10,
        )
        res_data = resp.json()
        if resp.ok:
            return jsonify({"ok": True, "message": f"Verification code dispatched via {code_method}."})
        return jsonify({"error": res_data.get("error", {}).get("message", "Meta OTP request failed")}), 400
    except http_requests.RequestException as exc:
        return jsonify({"error": f"Network error contacting Meta Graph API: {exc}"}), 502


@app.route("/api/auth/otp/verify", methods=["POST"])
def verify_meta_otp():
    data = request.get_json() or {}
    phone_number_id = (data.get("phone_number_id") or "").strip()
    access_token = (data.get("access_token") or "").strip()
    code = (data.get("code") or "").strip()

    if not phone_number_id or not access_token or not code:
        return jsonify({"error": "Phone Number ID, Access Token, and 6-digit OTP code are required"}), 400

    try:
        resp = http_requests.post(
            f"https://graph.facebook.com/v20.0/{phone_number_id}/verify_code",
            headers={"Authorization": f"Bearer {access_token}"},
            json={"code": code},
            timeout=10,
        )
        res_data = resp.json()
        if resp.ok:
            return jsonify({"ok": True, "message": "Phone number verified with Meta Cloud API."})
        return jsonify({"error": res_data.get("error", {}).get("message", "Invalid verification code")}), 400
    except http_requests.RequestException as exc:
        return jsonify({"error": f"Network error contacting Meta Graph API: {exc}"}), 502


# --- Socket.IO events ---
@socketio.on("connect")
def handle_connect():
    emit("connected", {"status": "ok"})


@socketio.on("conversation:join")
def handle_join(data):
    conv_id = data.get("conversation_id")
    if conv_id:
        join_room(f"conv_{conv_id}")


# --- Conversations & Messages ---
@app.route("/api/conversations", methods=["GET"])
@require_auth
def list_conversations():
    flt = (request.args.get("filter") or "all").lower()
    q = (request.args.get("q") or "").strip().lower()

    convs = (
        Conversation.query.options(joinedload(Conversation.contact))
        .order_by(Conversation.is_pinned.desc(), Conversation.last_message_at.desc())
        .all()
    )
    inbound_rows = (
        db.session.query(Message.conversation_id, db.func.max(Message.created_at))
        .filter(Message.sender_type == "contact")
        .group_by(Message.conversation_id)
        .all()
    )
    inbound_map = {cid: ts for cid, ts in inbound_rows}
    results = []
    for c in convs:
        d = c.to_dict(last_inbound_at=inbound_map.get(c.id), _inbound_loaded=True)
        if flt == "archived":
            if not d["is_archived"]:
                continue
        else:
            if d["is_archived"] and flt == "all":
                continue
        if flt == "unread" and d["unread_count"] <= 0:
            continue
        if flt == "favorites" and not d["is_favorite"]:
            continue
        if flt == "groups" and not d["is_group"]:
            continue
        if q:
            haystack = f"{d['display_name']} {d['phone']} {d['last_message_preview']}".lower()
            if q not in haystack:
                continue
        results.append(d)
    return jsonify({"conversations": results})


@app.route("/api/conversations", methods=["POST"])
def create_conversation():
    data = request.get_json() or {}
    is_group = bool(data.get("is_group", False))

    if is_group:
        group_name = (data.get("group_name") or "").strip()
        if not group_name:
            return jsonify({"error": "Group name is required"}), 400
        member_ids = data.get("group_members", [])
        conv = Conversation(
            is_group=True,
            group_name=group_name,
            group_description=data.get("group_description", ""),
            group_members_json=json.dumps(member_ids),
            last_message_preview="Group created",
            last_message_sender="system",
            last_message_status="read",
        )
        db.session.add(conv)
        db.session.flush()
        sys_msg = Message(
            conversation_id=conv.id,
            sender_type="system",
            sender_name="System",
            content=f"Group '{group_name}' created with {len(member_ids)} participants.",
            msg_type="text",
            status="read",
        )
        db.session.add(sys_msg)
        db.session.commit()
        socketio.emit("conversation:updated", conv.to_dict())
        return jsonify({"conversation": conv.to_dict()}), 201

    contact_id = data.get("contact_id")
    if not contact_id:
        return jsonify({"error": "contact_id is required"}), 400
    existing = Conversation.query.filter_by(contact_id=contact_id, is_group=False).first()
    if existing:
        return jsonify({"conversation": existing.to_dict()})

    contact = Contact.query.get(contact_id)
    if not contact:
        return jsonify({"error": "Contact not found"}), 404

    conv = Conversation(
        contact_id=contact.id,
        is_group=False,
        last_message_preview="Conversation started",
        last_message_sender="system",
        last_message_status="read",
    )
    db.session.add(conv)
    db.session.commit()
    socketio.emit("conversation:updated", conv.to_dict())
    return jsonify({"conversation": conv.to_dict()}), 201


@app.route("/api/conversations/<int:conv_id>", methods=["PATCH"])
@require_auth
def update_conversation(conv_id):
    conv = Conversation.query.get_or_404(conv_id)
    data = request.get_json() or {}
    if "is_pinned" in data:
        conv.is_pinned = bool(data["is_pinned"])
    if "is_favorite" in data:
        conv.is_favorite = bool(data["is_favorite"])
    if "is_archived" in data:
        conv.is_archived = bool(data["is_archived"])
    if "unread_count" in data:
        conv.unread_count = int(data["unread_count"])
    if "status" in data:
        conv.status = data["status"]
    if "assigned_to" in data:
        conv.assigned_to = data["assigned_to"]
    if "group_members" in data and conv.is_group:
        conv.group_members_json = json.dumps(data["group_members"])
    if "group_name" in data and conv.is_group:
        conv.group_name = data["group_name"]
    db.session.commit()
    d = conv.to_dict()
    socketio.emit("conversation:updated", d)
    return jsonify({"conversation": d})


@app.route("/api/conversations/<int:conv_id>/messages", methods=["GET"])
def get_messages(conv_id):
    conv = Conversation.query.get_or_404(conv_id)
    if conv.unread_count > 0:
        conv.unread_count = 0
        db.session.commit()
        socketio.emit("conversation:updated", conv.to_dict())

    messages = Message.query.filter_by(conversation_id=conv_id).order_by(Message.created_at.asc(), Message.id.asc()).all()
    return jsonify({"messages": [m.to_dict() for m in messages], "conversation": conv.to_dict()})


@app.route("/api/conversations/<int:conv_id>/messages", methods=["POST"])
def send_message(conv_id):
    conv = Conversation.query.get_or_404(conv_id)
    data = request.get_json() or {}

    sender_type = data.get("sender_type", "agent")
    content = (data.get("content") or "").strip()
    msg_type = data.get("msg_type", "text")
    media_url = data.get("media_url", "")
    media_name = data.get("media_name", "")
    media_size = data.get("media_size", "")
    audio_duration = data.get("audio_duration", "")
    reply_to_id = data.get("reply_to_id")
    interactive_data = data.get("interactive_data")

    if not content and not media_url:
        return jsonify({"error": "Message content or attachment is required"}), 400

    # Enforce Meta 24-hour customer service window for live non-template outbound messages
    if sender_type == "agent" and not conv.is_group and conv.contact:
        _settings = IntegrationSettings.query.first()
        _client = (
            WhatsAppCloudClient(_settings.phone_number_id, _settings.access_token_secret, _settings.api_version)
            if _settings
            else None
        )
        if _client and _client.is_live_configured:
            if not WhatsAppCloudClient.is_valid_e164_phone(conv.contact.phone):
                return jsonify({
                    "error": f"Invalid phone number '{conv.contact.phone}' for {conv.contact.name}. Include country code (e.g. +919050583424).",
                }), 400
            if msg_type != "template" and not _is_customer_service_window_open(conv):
                logger.info(
                    "Blocked live non-template send to conv=%s (%s): 24h customer service window closed",
                    conv.id,
                    conv.contact.phone,
                )
                return jsonify({
                    "error": f"24-hour customer service window is closed for {conv.contact.name}. Send an approved WhatsApp template message first to open the conversation.",
                    "window_closed": True,
                }), 422

    reply_preview = None
    if reply_to_id:
        ref = Message.query.get(reply_to_id)
        if ref:
            reply_preview = {"sender": ref.sender_name or ("You" if ref.sender_type == "agent" else "Contact"), "content": ref.content[:120] or ref.media_name}

    sender_name = data.get("sender_name") or ("Aarav Mehta" if sender_type == "agent" else (conv.contact.name if conv.contact else "Customer"))

    msg = Message(
        conversation_id=conv.id,
        sender_type=sender_type,
        sender_name=sender_name,
        content=content or media_name,
        msg_type=msg_type,
        media_url=media_url,
        media_name=media_name,
        media_size=media_size,
        audio_duration=audio_duration,
        status="sent" if sender_type == "agent" else "read",
        reply_to_id=reply_to_id,
        reply_preview_json=json.dumps(reply_preview) if reply_preview else "",
        interactive_data_json=json.dumps(interactive_data) if interactive_data else "",
    )
    db.session.add(msg)

    conv.last_message_preview = (content or media_name)[:95]
    conv.last_message_sender = "agent" if sender_type in ("agent", "automation") else "contact"
    conv.last_message_status = msg.status
    conv.last_message_at = datetime.now(timezone.utc)
    if sender_type == "contact":
        conv.unread_count = (conv.unread_count or 0) + 1

    # Update today's metric
    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    metric = DailyMetric.query.filter_by(date_iso=today_iso).first()
    if not metric:
        metric = DailyMetric.query.order_by(DailyMetric.id.desc()).first()
    if metric:
        if sender_type in ("agent", "automation"):
            metric.messages_sent += 1
            metric.delivered += 1
        else:
            metric.messages_received += 1

    db.session.commit()

    # Dispatch via Meta Cloud API if live token is configured
    meta_result = {"mode": "sandbox", "status": "sent"}
    if sender_type == "agent":
        meta_result = _dispatch_live_message(
            conv,
            msg,
            template_name=(data.get("template_name") or "").strip(),
            template_language=(data.get("template_language") or "en_US").strip(),
            template_params=data.get("template_params") or None,
        )

    msg_dict = msg.to_dict()
    socketio.emit("message:new", msg_dict)
    socketio.emit("conversation:updated", conv.to_dict())

    if sender_type == "agent" and meta_result.get("mode") != "live":
        _schedule_status_progression(msg.id, conv.id)

    # If this is an incoming customer message (or simulated incoming), evaluate automation workflows
    automated_msgs = []
    if sender_type == "contact":
        created = execute_automations_for_message(conv, conv.contact, content, is_new_conversation=False)
        for am in created:
            am_dict = am.to_dict()
            automated_msgs.append(am_dict)
            socketio.emit("message:new", am_dict)
        if created:
            socketio.emit("conversation:updated", conv.to_dict())

    return jsonify({"message": msg_dict, "automated_responses": automated_msgs, "meta_result": meta_result}), 201


@app.route("/api/messages/forward", methods=["POST"])
def forward_message():
    data = request.get_json() or {}
    message_id = data.get("message_id")
    target_ids = data.get("target_conversation_ids", [])

    orig = Message.query.get_or_404(message_id)
    if not target_ids:
        return jsonify({"error": "Select at least one target conversation"}), 400

    forwarded = []
    for cid in target_ids:
        conv = Conversation.query.get(cid)
        if not conv:
            continue
        m = Message(
            conversation_id=conv.id,
            sender_type="agent",
            sender_name="Aarav Mehta",
            content=orig.content,
            msg_type=orig.msg_type,
            media_url=orig.media_url,
            media_name=orig.media_name,
            media_size=orig.media_size,
            audio_duration=orig.audio_duration,
            status="sent",
            forwarded_from=True,
        )
        db.session.add(m)
        db.session.flush()
        conv.last_message_preview = (m.content or m.media_name)[:95]
        conv.last_message_sender = "agent"
        conv.last_message_status = "sent"
        conv.last_message_at = datetime.now(timezone.utc)
        res = _dispatch_live_message(conv, m)
        forwarded.append(m.to_dict())
        socketio.emit("message:new", m.to_dict())
        socketio.emit("conversation:updated", conv.to_dict())
        if res.get("mode") != "live":
            _schedule_status_progression(m.id, conv.id)

    db.session.commit()
    return jsonify({"forwarded": forwarded})


# --- File Upload & Serving ---
@app.route("/api/upload", methods=["POST"])
def upload_file():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400
    f = request.files["file"]
    if not f.filename:
        return jsonify({"error": "Empty filename"}), 400

    filename = secure_filename(f.filename)
    timestamp = int(time.time() * 1000)
    stored_name = f"{timestamp}_{filename}"
    save_path = os.path.join(UPLOAD_DIR, stored_name)
    f.save(save_path)
    size_bytes = os.path.getsize(save_path)
    size_label = f"{round(size_bytes / 1024, 1)} KB" if size_bytes < 1024 * 1024 else f"{round(size_bytes / (1024 * 1024), 2)} MB"

    ext = os.path.splitext(filename)[1].lower()
    hint = (request.form.get("kind") or "").lower()
    if ext in (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"):
        file_kind = "image"
    elif hint == "video" or ext in (".mp4", ".mov", ".avi", ".mkv", ".m4v"):
        file_kind = "video"
    elif ext in (".webm", ".mp3", ".wav", ".ogg", ".m4a"):
        file_kind = "audio"
    else:
        file_kind = "document"

    return jsonify({
        "url": f"/api/uploads/{quote(stored_name)}",
        "name": filename,
        "size": size_label,
        "kind": file_kind,
    })


@app.route("/api/uploads/<path:filename>", methods=["GET"])
def serve_upload(filename):
    ext = os.path.splitext(filename)[1].lower()
    force_download = ext in (".svg", ".html", ".htm", ".js", ".xml", ".xhtml")
    resp = send_from_directory(UPLOAD_DIR, filename, as_attachment=force_download)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.route("/api/sample-files/<path:filename>", methods=["GET"])
def serve_sample_file(filename):
    content = f"Apex Commerce Solutions - Sample Document\nFile: {filename}\nGenerated for WhatsApp Business Automation Platform preview.\n"
    return Response(content, mimetype="text/plain", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# --- Contacts CRM ---
@app.route("/api/contacts", methods=["GET"])
def list_contacts():
    q = (request.args.get("q") or "").strip().lower()
    segment = (request.args.get("segment") or "All").strip()
    tag = (request.args.get("tag") or "").strip()

    contacts = Contact.query.order_by(Contact.created_at.desc()).all()
    results = []
    for c in contacts:
        d = c.to_dict()
        if segment and segment != "All" and d["segment"] != segment:
            continue
        if tag and tag not in d["tags"]:
            continue
        if q:
            hay = f"{d['name']} {d['phone']} {d['email']} {d['company']} {' '.join(d['tags'])}".lower()
            if q not in hay:
                continue
        results.append(d)
    return jsonify({"contacts": results})


@app.route("/api/contacts", methods=["POST"])
def create_contact():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    if not name or not phone:
        return jsonify({"error": "Name and phone number are required"}), 400
    if Contact.query.filter_by(phone=phone).first():
        return jsonify({"error": "A contact with this phone number already exists"}), 409

    colors = ["#075E54", "#128C7E", "#2B6CB0", "#2F855A", "#4A5568", "#553C9A"]
    c = Contact(
        name=name,
        phone=phone,
        email=(data.get("email") or "").strip(),
        company=(data.get("company") or "").strip(),
        segment=data.get("segment", "Customers"),
        tags_json=json.dumps(data.get("tags", [])),
        custom_fields_json=json.dumps(data.get("custom_fields", {})),
        avatar_color=data.get("avatar_color") or random.choice(colors),
        notes=data.get("notes", ""),
    )
    db.session.add(c)
    db.session.flush()

    # Automatically create a conversation thread so CRM and Chat stay unified
    conv = Conversation(
        contact_id=c.id,
        last_message_preview="Contact added to CRM",
        last_message_sender="system",
        last_message_status="read",
    )
    db.session.add(conv)
    db.session.commit()
    return jsonify({"contact": c.to_dict(), "conversation_id": conv.id}), 201


@app.route("/api/contacts/<int:contact_id>", methods=["PUT"])
def update_contact(contact_id):
    c = Contact.query.get_or_404(contact_id)
    data = request.get_json() or {}
    for field in ("name", "phone", "email", "company", "segment", "notes", "avatar_color"):
        if field in data:
            setattr(c, field, data[field])
    if "tags" in data:
        c.tags_json = json.dumps(data["tags"])
    if "custom_fields" in data:
        c.custom_fields_json = json.dumps(data["custom_fields"])
    db.session.commit()
    return jsonify({"contact": c.to_dict()})


@app.route("/api/contacts/<int:contact_id>", methods=["DELETE"])
def delete_contact(contact_id):
    c = Contact.query.get_or_404(contact_id)
    convs = Conversation.query.filter_by(contact_id=c.id).all()
    for conv in convs:
        Message.query.filter_by(conversation_id=conv.id).delete()
        db.session.delete(conv)
    db.session.delete(c)
    db.session.commit()
    return jsonify({"ok": True})


@app.route("/api/contacts/<int:contact_id>/history", methods=["GET"])
def contact_history(contact_id):
    c = Contact.query.get_or_404(contact_id)
    conv = Conversation.query.filter_by(contact_id=c.id, is_group=False).first()
    msgs = []
    if conv:
        msgs = [m.to_dict() for m in Message.query.filter_by(conversation_id=conv.id).order_by(Message.created_at.desc()).limit(30).all()]
    return jsonify({"contact": c.to_dict(), "conversation_id": conv.id if conv else None, "messages": msgs})


@app.route("/api/contacts/import", methods=["POST"])
def import_contacts():
    if "file" not in request.files:
        return jsonify({"error": "CSV or XLSX file is required"}), 400
    f = request.files["file"]
    fname = (f.filename or "").lower()

    rows = []
    if fname.endswith(".xlsx"):
        wb = openpyxl.load_workbook(f, read_only=True)
        ws = wb.active
        iter_rows = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip().lower() for h in next(iter_rows, [])]
        for r in iter_rows:
            rows.append({headers[i]: str(r[i] or "").strip() for i in range(min(len(headers), len(r)))})
    else:
        raw = f.read().decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(raw))
        for r in reader:
            rows.append({(k or "").strip().lower(): (v or "").strip() for k, v in r.items()})

    created = 0
    skipped = 0
    for r in rows:
        name = r.get("name") or r.get("full name") or ""
        phone = r.get("phone") or r.get("phone number") or r.get("mobile") or ""
        if not name or not phone:
            skipped += 1
            continue
        if Contact.query.filter_by(phone=phone).first():
            skipped += 1
            continue
        tags = [t.strip() for t in (r.get("tags") or "").split(",") if t.strip()]
        c = Contact(
            name=name,
            phone=phone,
            email=r.get("email", ""),
            company=r.get("company", ""),
            segment=r.get("segment", "Customers") or "Customers",
            tags_json=json.dumps(tags),
        )
        db.session.add(c)
        db.session.flush()
        db.session.add(Conversation(contact_id=c.id, last_message_preview="Imported contact", last_message_sender="system"))
        created += 1

    db.session.commit()
    return jsonify({"created": created, "skipped": skipped})


@app.route("/api/contacts/export", methods=["GET"])
def export_contacts():
    contacts = Contact.query.order_by(Contact.id.asc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Name", "Phone", "Email", "Company", "Segment", "Tags"])
    for c in contacts:
        tags = ", ".join(json.loads(c.tags_json or "[]"))
        writer.writerow([c.name, c.phone, c.email or "", c.company or "", c.segment or "", tags])
    return Response(buf.getvalue(), mimetype="text/csv", headers={"Content-Disposition": 'attachment; filename="whatsapp_contacts_export.csv"'})


# --- Broadcast Lists ---
@app.route("/api/broadcasts", methods=["GET"])
def list_broadcasts():
    items = BroadcastList.query.order_by(BroadcastList.created_at.desc()).all()
    return jsonify({"broadcasts": [b.to_dict() for b in items]})


@app.route("/api/broadcasts", methods=["POST"])
def create_broadcast():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Broadcast list name is required"}), 400
    b = BroadcastList(
        name=name,
        description=data.get("description", ""),
        contact_ids_json=json.dumps(data.get("contact_ids", [])),
    )
    db.session.add(b)
    db.session.commit()
    return jsonify({"broadcast": b.to_dict()}), 201


@app.route("/api/broadcasts/<int:bid>/send", methods=["POST"])
def send_broadcast(bid):
    b = BroadcastList.query.get_or_404(bid)
    data = request.get_json() or {}
    text = (data.get("message") or "").strip()
    if not text:
        return jsonify({"error": "Broadcast message text is required"}), 400

    contact_ids = json.loads(b.contact_ids_json or "[]")
    sent = 0
    for cid in contact_ids:
        conv = Conversation.query.filter_by(contact_id=cid, is_group=False).first()
        if not conv:
            c = Contact.query.get(cid)
            if not c:
                continue
            conv = Conversation(contact_id=c.id)
            db.session.add(conv)
            db.session.flush()
        msg = Message(
            conversation_id=conv.id,
            sender_type="agent",
            sender_name="Broadcast",
            content=text,
            msg_type="text",
            status="sent",
        )
        db.session.add(msg)
        db.session.flush()
        conv.last_message_preview = text[:95]
        conv.last_message_sender = "agent"
        conv.last_message_status = "sent"
        conv.last_message_at = datetime.now(timezone.utc)
        res = _dispatch_live_message(conv, msg)
        if res.get("mode") != "live":
            msg.status = "delivered"
            conv.last_message_status = "delivered"
            _schedule_status_progression(msg.id, conv.id)
        socketio.emit("message:new", msg.to_dict())
        socketio.emit("conversation:updated", conv.to_dict())
        if res.get("status") != "failed":
            sent += 1

    b.total_sent = (b.total_sent or 0) + sent
    b.last_sent_at = datetime.now(timezone.utc)
    db.session.add(ActivityLog(event_type="broadcast", title=f"Broadcast sent: {b.name}", description=f"Dispatched message to {sent} recipients.", status="success"))
    db.session.commit()
    return jsonify({"broadcast": b.to_dict(), "sent": sent})


@app.route("/api/broadcasts/<int:bid>", methods=["DELETE"])
def delete_broadcast(bid):
    b = BroadcastList.query.get_or_404(bid)
    db.session.delete(b)
    db.session.commit()
    return jsonify({"ok": True})


# --- Automations ---
@app.route("/api/automations", methods=["GET"])
def list_automations():
    items = Automation.query.order_by(Automation.id.asc()).all()
    return jsonify({"automations": [a.to_dict() for a in items]})


@app.route("/api/automations", methods=["POST"])
def create_automation():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Automation name is required"}), 400

    default_nodes = [
        {"id": "n1", "type": "trigger", "label": "Incoming Message", "x": 80, "y": 140, "data": {"trigger": data.get("trigger_type", "keyword"), "keywords": ", ".join(data.get("trigger_keywords", ["hello"]))}},
        {"id": "n2", "type": "message", "label": "Auto Response", "x": 380, "y": 140, "data": {"text": "Hello {{name}}, thanks for reaching out. How can we help?"}},
    ]
    default_edges = [{"id": "e1", "source": "n1", "target": "n2"}]

    a = Automation(
        name=name,
        description=data.get("description", ""),
        category=data.get("category", "keyword"),
        is_active=bool(data.get("is_active", True)),
        is_published=bool(data.get("is_published", True)),
        trigger_type=data.get("trigger_type", "keyword"),
        trigger_keywords_json=json.dumps(data.get("trigger_keywords", ["hello"])),
        nodes_json=json.dumps(data.get("nodes") or default_nodes),
        edges_json=json.dumps(data.get("edges") or default_edges),
    )
    db.session.add(a)
    db.session.add(ActivityLog(event_type="automation", title=f"Created workflow: {name}", description="New automation workflow saved.", status="info"))
    db.session.commit()
    return jsonify({"automation": a.to_dict()}), 201


@app.route("/api/automations/<int:aid>", methods=["PUT"])
def update_automation(aid):
    a = Automation.query.get_or_404(aid)
    data = request.get_json() or {}
    for field in ("name", "description", "category", "trigger_type"):
        if field in data:
            setattr(a, field, data[field])
    if "is_active" in data:
        a.is_active = bool(data["is_active"])
    if "is_published" in data:
        a.is_published = bool(data["is_published"])
    if "trigger_keywords" in data:
        a.trigger_keywords_json = json.dumps(data["trigger_keywords"])
    if "nodes" in data:
        a.nodes_json = json.dumps(data["nodes"])
        # Keep trigger keywords synced with trigger node if edited on canvas
        for n in data["nodes"]:
            if n.get("type") == "trigger":
                kw_str = n.get("data", {}).get("keywords", "")
                if kw_str:
                    a.trigger_keywords_json = json.dumps([k.strip() for k in kw_str.split(",") if k.strip()])
                if n.get("data", {}).get("trigger"):
                    a.trigger_type = n["data"]["trigger"]
    if "edges" in data:
        a.edges_json = json.dumps(data["edges"])
    a.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"automation": a.to_dict()})


@app.route("/api/automations/<int:aid>", methods=["DELETE"])
def delete_automation(aid):
    a = Automation.query.get_or_404(aid)
    db.session.delete(a)
    db.session.commit()
    return jsonify({"ok": True})


@app.route("/api/automations/<int:aid>/test", methods=["POST"])
def test_automation(aid):
    a = Automation.query.get_or_404(aid)
    data = request.get_json() or {}
    sample_input = (data.get("message") or "").strip()
    nodes = json.loads(a.nodes_json or "[]")
    edges = json.loads(a.edges_json or "[]")
    node_map = {n["id"]: n for n in nodes}
    trigger_nodes = [n for n in nodes if n.get("type") == "trigger"]
    if not trigger_nodes:
        return jsonify({"steps": [], "matched": False})

    trace = []
    queue = [e["target"] for e in edges if e["source"] == trigger_nodes[0]["id"]]
    visited = set()
    while queue and len(trace) < 10:
        nid = queue.pop(0)
        if nid in visited or nid not in node_map:
            continue
        visited.add(nid)
        n = node_map[nid]
        ntype = n.get("type")
        ndata = n.get("data", {})
        if ntype == "condition":
            kw = (ndata.get("contains") or "").lower()
            branch = "true" if (not kw or kw in sample_input.lower()) else "false"
            trace.append({"node": n.get("label"), "type": ntype, "output": f"Condition evaluated to {branch.upper()}"})
            queue.extend([e["target"] for e in edges if e["source"] == nid and e.get("condition") in (None, branch)])
        elif ntype == "message":
            trace.append({"node": n.get("label"), "type": ntype, "output": ndata.get("text", "").replace("{{name}}", "Sample Contact")})
            queue.extend([e["target"] for e in edges if e["source"] == nid])
        elif ntype in ("interactive_buttons", "interactive_list"):
            trace.append({"node": n.get("label"), "type": ntype, "output": ndata.get("body", "")})
            queue.extend([e["target"] for e in edges if e["source"] == nid])
        elif ntype == "delay":
            trace.append({"node": n.get("label"), "type": ntype, "output": f"Delay {ndata.get('duration', 5)} {ndata.get('unit', 'seconds')}"})
            queue.extend([e["target"] for e in edges if e["source"] == nid])
        elif ntype == "tag_contact":
            trace.append({"node": n.get("label"), "type": ntype, "output": f"Applied tag: {ndata.get('tag', '')}"})
            queue.extend([e["target"] for e in edges if e["source"] == nid])

    return jsonify({"matched": True, "steps": trace})


# --- Templates ---
@app.route("/api/templates", methods=["GET"])
def list_templates():
    items = Template.query.order_by(Template.created_at.desc()).all()
    return jsonify({"templates": [t.to_dict() for t in items]})


@app.route("/api/templates", methods=["POST"])
def create_template():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip().lower().replace(" ", "_")
    body = (data.get("body_text") or "").strip()
    if not name or not body:
        return jsonify({"error": "Template name and body text are required"}), 400
    if Template.query.filter_by(name=name).first():
        return jsonify({"error": "Template name already exists"}), 409

    t = Template(
        name=name,
        category=data.get("category", "UTILITY"),
        language=data.get("language", "en_US"),
        header_type=data.get("header_type", "NONE"),
        header_text=data.get("header_text", ""),
        body_text=body,
        footer_text=data.get("footer_text", ""),
        buttons_json=json.dumps(data.get("buttons", [])),
        sample_values_json=json.dumps(data.get("sample_values", [])),
        status=data.get("status", "APPROVED"),
    )
    db.session.add(t)
    db.session.add(ActivityLog(event_type="template", title=f"Template created: {name}", description=f"Category: {t.category} | Status: {t.status}", status="info"))
    db.session.commit()
    return jsonify({"template": t.to_dict()}), 201


@app.route("/api/templates/<int:tid>", methods=["PUT"])
def update_template(tid):
    t = Template.query.get_or_404(tid)
    data = request.get_json() or {}
    for field in ("category", "language", "header_type", "header_text", "body_text", "footer_text", "status"):
        if field in data:
            setattr(t, field, data[field])
    if "name" in data:
        t.name = data["name"].strip().lower().replace(" ", "_")
    if "buttons" in data:
        t.buttons_json = json.dumps(data["buttons"])
    if "sample_values" in data:
        t.sample_values_json = json.dumps(data["sample_values"])
    db.session.commit()
    return jsonify({"template": t.to_dict()})


@app.route("/api/templates/<int:tid>", methods=["DELETE"])
def delete_template(tid):
    t = Template.query.get_or_404(tid)
    db.session.delete(t)
    db.session.commit()
    return jsonify({"ok": True})


@app.route("/api/templates/sync-meta", methods=["POST"])
def sync_meta_templates():
    s = IntegrationSettings.query.first()
    if not s:
        return jsonify({"error": "Integration settings not found"}), 400
    res = WhatsAppCloudClient.fetch_waba_templates(s.waba_id, s.access_token_secret, s.api_version)
    if not res.get("ok"):
        return jsonify({"error": res.get("message", "Unable to sync Meta templates")}), 400

    synced = 0
    for mt in res.get("templates", []):
        name = mt.get("name", "")
        if not name:
            continue
        body_text = ""
        header_type = "NONE"
        header_text = ""
        footer_text = ""
        buttons = []
        for comp in mt.get("components", []):
            ctype = comp.get("type", "")
            if ctype == "BODY":
                body_text = comp.get("text", "")
            elif ctype == "HEADER":
                header_type = comp.get("format", "TEXT")
                header_text = comp.get("text", "")
            elif ctype == "FOOTER":
                footer_text = comp.get("text", "")
            elif ctype == "BUTTONS":
                buttons = [{"type": b.get("type", "QUICK_REPLY"), "text": b.get("text", "")} for b in comp.get("buttons", [])]

        existing = Template.query.filter_by(name=name).first()
        if existing:
            existing.category = mt.get("category", existing.category)
            existing.language = mt.get("language", existing.language)
            existing.status = mt.get("status", existing.status)
            if body_text:
                existing.body_text = body_text
            existing.header_type = header_type
            existing.header_text = header_text
            existing.footer_text = footer_text
            existing.buttons_json = json.dumps(buttons)
        else:
            db.session.add(Template(
                name=name,
                category=mt.get("category", "UTILITY"),
                language=mt.get("language", "en_US"),
                header_type=header_type,
                header_text=header_text,
                body_text=body_text or "(Media / Carousel Template)",
                footer_text=footer_text,
                buttons_json=json.dumps(buttons),
                status=mt.get("status", "APPROVED"),
            ))
        synced += 1

    db.session.add(ActivityLog(event_type="template", title=f"Synced {synced} templates from Meta WABA", description=f"WABA ID: {s.waba_id}", status="success"))
    db.session.commit()
    return jsonify({"synced": synced, "templates": [t.to_dict() for t in Template.query.order_by(Template.created_at.desc()).all()]})


# --- Campaigns ---
@app.route("/api/campaigns", methods=["GET"])
def list_campaigns():
    items = Campaign.query.order_by(Campaign.created_at.desc()).all()
    return jsonify({"campaigns": [c.to_dict() for c in items]})


@app.route("/api/campaigns/parse-recipients", methods=["POST"])
def parse_campaign_recipients():
    if "file" not in request.files:
        return jsonify({"error": "File is required"}), 400
    f = request.files["file"]
    fname = (f.filename or "").lower()
    recipients = []

    if fname.endswith(".xlsx"):
        wb = openpyxl.load_workbook(f, read_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip().lower() for h in next(it, [])]
        for r in it:
            row = {headers[i]: str(r[i] or "").strip() for i in range(min(len(headers), len(r)))}
            phone = row.get("phone") or row.get("phone number") or row.get("mobile") or ""
            name = row.get("name") or row.get("full name") or "Recipient"
            if phone:
                recipients.append({"name": name, "phone": phone})
    else:
        raw = f.read().decode("utf-8-sig", errors="replace")
        for row in csv.DictReader(io.StringIO(raw)):
            norm = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
            phone = norm.get("phone") or norm.get("phone number") or norm.get("mobile") or ""
            name = norm.get("name") or norm.get("full name") or "Recipient"
            if phone:
                recipients.append({"name": name, "phone": phone})

    return jsonify({"recipients": recipients, "count": len(recipients)})


@app.route("/api/campaigns", methods=["POST"])
def create_campaign():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Campaign name is required"}), 400

    template_id = data.get("template_id")
    target_type = data.get("target_type", "segment")
    target_value = data.get("target_value", "All Contacts")
    uploaded_recipients = data.get("uploaded_recipients", [])
    scheduled_at_str = data.get("scheduled_at")
    send_now = bool(data.get("send_now", True))

    if target_type == "upload" and uploaded_recipients:
        recipients = uploaded_recipients
    elif target_type == "segment" and target_value != "All Contacts":
        recipients = [{"id": c.id, "name": c.name, "phone": c.phone} for c in Contact.query.filter_by(segment=target_value).all()]
    elif target_type == "group":
        group_conv = Conversation.query.filter_by(id=int(target_value), is_group=True).first() if str(target_value).isdigit() else None
        member_ids = json.loads(group_conv.group_members_json or "[]") if group_conv else []
        recipients = [{"id": c.id, "name": c.name, "phone": c.phone} for c in Contact.query.filter(Contact.id.in_(member_ids)).all()] if member_ids else []
    else:
        recipients = [{"id": c.id, "name": c.name, "phone": c.phone} for c in Contact.query.all()]

    scheduled_dt = None
    if scheduled_at_str and not send_now:
        try:
            scheduled_dt = datetime.fromisoformat(scheduled_at_str.replace("Z", "+00:00"))
        except ValueError:
            scheduled_dt = None

    camp = Campaign(
        name=name,
        template_id=template_id,
        target_type=target_type,
        target_value=str(target_value),
        total_recipients=len(recipients),
        status="Scheduled" if (scheduled_dt and not send_now) else "Completed",
        scheduled_at=scheduled_dt,
    )
    db.session.add(camp)
    db.session.flush()

    if send_now or not scheduled_dt:
        delivered = 0
        read = 0
        failed = 0
        tpl = Template.query.get(template_id) if template_id else None
        settings = IntegrationSettings.query.first()
        client = WhatsAppCloudClient(
            settings.phone_number_id if settings else "",
            settings.access_token_secret if settings else "",
            settings.api_version if settings else "v20.0",
        )
        for idx, rec in enumerate(recipients):
            if client.is_live_configured and tpl:
                send_res = client.send_template_message(
                    rec["phone"], tpl.name, tpl.language or "en_US"
                )
                if send_res.get("status") == "failed":
                    st = "failed"
                    err = send_res.get("error", "Meta Cloud API delivery failed")
                    failed += 1
                else:
                    st = "sent"
                    err = ""
                    delivered += 1
            else:
                if len(recipients) > 3 and idx == len(recipients) - 1 and rec["phone"].endswith("0000"):
                    st = "failed"
                    err = "131026: Recipient number unreachable"
                    failed += 1
                elif idx % 4 == 3:
                    st = "delivered"
                    err = ""
                    delivered += 1
                else:
                    st = "read"
                    err = ""
                    delivered += 1
                    read += 1

            db.session.add(CampaignLog(
                campaign_id=camp.id,
                contact_id=rec.get("id"),
                contact_name=rec.get("name", ""),
                phone=rec["phone"],
                status=st,
                error_message=err,
            ))

        camp.sent_count = len(recipients)
        camp.delivered_count = delivered
        camp.read_count = read
        camp.failed_count = failed
        if tpl:
            tpl.usage_count = (tpl.usage_count or 0) + len(recipients)

        db.session.add(ActivityLog(
            event_type="campaign",
            title=f"Campaign sent: {camp.name}",
            description=f"Sent to {len(recipients)} recipients ({delivered} delivered, {failed} failed).",
            status="success" if failed == 0 else "warning",
        ))
    else:
        db.session.add(ActivityLog(
            event_type="campaign",
            title=f"Campaign scheduled: {camp.name}",
            description=f"Scheduled for {len(recipients)} recipients.",
            status="info",
        ))

    db.session.commit()
    return jsonify({"campaign": camp.to_dict()}), 201


@app.route("/api/campaigns/<int:cid>/logs", methods=["GET"])
def campaign_logs(cid):
    camp = Campaign.query.get_or_404(cid)
    logs = CampaignLog.query.filter_by(campaign_id=cid).order_by(CampaignLog.id.asc()).all()
    return jsonify({"campaign": camp.to_dict(), "logs": [l.to_dict() for l in logs]})


@app.route("/api/campaigns/<int:cid>/send", methods=["POST"])
def dispatch_scheduled_campaign(cid):
    camp = Campaign.query.get_or_404(cid)
    if camp.status == "Completed":
        return jsonify({"campaign": camp.to_dict()})
    contacts = Contact.query.all()
    tpl = Template.query.get(camp.template_id) if camp.template_id else None
    settings = IntegrationSettings.query.first()
    client = WhatsAppCloudClient(
        settings.phone_number_id if settings else "",
        settings.access_token_secret if settings else "",
        settings.api_version if settings else "v20.0",
    )
    delivered = 0
    read = 0
    failed = 0
    for c in contacts:
        if client.is_live_configured and tpl:
            send_res = client.send_template_message(c.phone, tpl.name, tpl.language or "en_US")
            if send_res.get("status") == "failed":
                st = "failed"
                err = send_res.get("error", "Meta Cloud API delivery failed")
                failed += 1
            else:
                st = "sent"
                err = ""
                delivered += 1
        else:
            st = "read"
            err = ""
            delivered += 1
            read += 1
        db.session.add(CampaignLog(campaign_id=camp.id, contact_id=c.id, contact_name=c.name, phone=c.phone, status=st, error_message=err))

    camp.total_recipients = len(contacts)
    camp.sent_count = len(contacts)
    camp.delivered_count = delivered
    camp.read_count = read
    camp.failed_count = failed
    camp.status = "Completed"
    db.session.add(ActivityLog(event_type="campaign", title=f"Scheduled campaign executed: {camp.name}", description=f"Dispatched to {len(contacts)} contacts ({delivered} sent/delivered, {failed} failed).", status="success" if failed == 0 else "warning"))
    db.session.commit()
    return jsonify({"campaign": camp.to_dict()})


# --- Dashboard & Analytics ---
@app.route("/api/dashboard", methods=["GET"])
def dashboard_overview():
    metrics = DailyMetric.query.order_by(DailyMetric.id.asc()).all()
    total_sent = sum(m.messages_sent for m in metrics)
    total_received = sum(m.messages_received for m in metrics)
    total_delivered = sum(m.delivered for m in metrics)
    total_failed = sum(m.failed for m in metrics)
    active_campaigns = Campaign.query.filter(Campaign.status.in_(["Running", "Scheduled"])).count()
    total_contacts = Contact.query.count()
    active_automations = Automation.query.filter_by(is_active=True).count()
    activities = ActivityLog.query.order_by(ActivityLog.created_at.desc()).limit(12).all()
    automations = Automation.query.order_by(Automation.executions_count.desc()).all()

    return jsonify({
        "kpis": {
            "total_messages_sent": total_sent,
            "total_messages_received": total_received,
            "active_campaigns": active_campaigns,
            "total_contacts": total_contacts,
            "successful_deliveries": total_delivered,
            "failed_messages": total_failed,
            "active_automations": active_automations,
            "delivery_rate": round((total_delivered / total_sent) * 100, 1) if total_sent else 0,
        },
        "chart_data": [m.to_dict() for m in metrics],
        "recent_activity": [a.to_dict() for a in activities],
        "top_automations": [a.to_dict() for a in automations],
    })


@app.route("/api/analytics", methods=["GET"])
def analytics_report():
    days = int(request.args.get("days", 14))
    metrics = DailyMetric.query.order_by(DailyMetric.id.asc()).all()
    if days < len(metrics):
        metrics = metrics[-days:]

    total_sent = sum(m.messages_sent for m in metrics)
    total_delivered = sum(m.delivered for m in metrics)
    total_read = sum(m.read for m in metrics)
    total_replied = sum(m.replied for m in metrics)
    total_failed = sum(m.failed for m in metrics)

    campaigns = Campaign.query.order_by(Campaign.created_at.desc()).all()
    automations = Automation.query.order_by(Automation.executions_count.desc()).all()

    return jsonify({
        "summary": {
            "total_sent": total_sent,
            "delivery_rate": round((total_delivered / total_sent) * 100, 1) if total_sent else 0,
            "read_rate": round((total_read / total_delivered) * 100, 1) if total_delivered else 0,
            "reply_rate": round((total_replied / total_read) * 100, 1) if total_read else 0,
            "failure_rate": round((total_failed / total_sent) * 100, 1) if total_sent else 0,
        },
        "timeseries": [m.to_dict() for m in metrics],
        "campaigns": [c.to_dict() for c in campaigns],
        "automations": [a.to_dict() for a in automations],
    })


def _safe_settings_payload(s: IntegrationSettings | None) -> dict:
    payload = s.to_safe_dict() if s else {}
    payload["meta_app_id"] = META_APP_ID
    payload["meta_business_id"] = META_BUSINESS_ID
    payload["has_meta_app_secret"] = bool(META_APP_SECRET)
    payload["meta_app_secret_masked"] = IntegrationSettings._mask_secret(META_APP_SECRET)
    return payload


# --- Settings, Team & RBAC ---
@app.route("/api/settings", methods=["GET"])
def get_settings():
    s = IntegrationSettings.query.first()
    return jsonify({"settings": _safe_settings_payload(s)})


@app.route("/api/settings", methods=["PUT"])
def update_settings():
    s = IntegrationSettings.query.first()
    if not s:
        s = IntegrationSettings()
        db.session.add(s)
    data = request.get_json() or {}
    for field in (
        "business_name",
        "profile_status",
        "profile_email",
        "phone_number_display",
        "phone_number_id",
        "waba_id",
        "api_version",
        "webhook_url",
        "business_hours_start",
        "business_hours_end",
    ):
        if field in data:
            setattr(s, field, data[field])

    for bool_field in ("business_hours_enabled", "away_message_enabled", "notification_sound", "desktop_notifications", "email_alerts"):
        if bool_field in data:
            setattr(s, bool_field, bool(data[bool_field]))

    # Write-only secret updates: only overwrite if non-empty new token provided
    new_token = (data.get("access_token") or "").strip()
    if new_token:
        s.access_token_secret = new_token

    new_verify = (data.get("webhook_verify_token") or "").strip()
    if new_verify:
        s.webhook_verify_token = new_verify

    s.updated_at = datetime.now(timezone.utc)
    db.session.add(ActivityLog(event_type="settings", title="Integration settings updated", description="Updated WhatsApp Business API & profile settings.", status="info"))
    db.session.commit()
    return jsonify({"settings": _safe_settings_payload(s)})


@app.route("/api/settings/test-connection", methods=["POST"])
def test_connection():
    s = IntegrationSettings.query.first()
    if not s:
        return jsonify({"ok": False, "status": "Not Configured", "message": "Settings record not initialized."}), 400
    client = WhatsAppCloudClient(s.phone_number_id, s.access_token_secret, s.api_version)
    result = client.verify_connection()
    s.connection_status = result.get("status", "Verification Failed")
    db.session.commit()
    return jsonify({"result": result, "settings": _safe_settings_payload(s)})


@app.route("/api/meta/verify-app", methods=["POST"])
def verify_meta_app_route():
    result = WhatsAppCloudClient.verify_meta_app(
        META_APP_ID, META_APP_SECRET, META_BUSINESS_ID, META_API_VERSION
    )
    if result.get("ok"):
        db.session.add(ActivityLog(
            event_type="meta_app",
            title=f"Meta App verified: {result.get('app_name') or META_APP_ID}",
            description=result.get("message", ""),
            status="success",
        ))
        db.session.commit()
    return jsonify(result), (200 if result.get("ok") else 400)


@app.route("/api/meta/oauth-url", methods=["GET"])
def meta_oauth_url():
    if not META_APP_ID:
        return jsonify({"error": "META_APP_ID is not configured in .env"}), 400
    redirect_uri = request.args.get("redirect_uri") or "http://localhost:3000/connect"
    scopes = "whatsapp_business_management,whatsapp_business_messaging,business_management"
    url = (
        f"https://www.facebook.com/{META_API_VERSION}/dialog/oauth"
        f"?client_id={quote(META_APP_ID)}"
        f"&redirect_uri={quote(redirect_uri)}"
        f"&scope={quote(scopes)}"
        f"&response_type=code"
    )
    return jsonify({"url": url, "app_id": META_APP_ID, "business_id": META_BUSINESS_ID})


@app.route("/api/meta/oauth-exchange", methods=["POST"])
def meta_oauth_exchange():
    data = request.get_json() or {}
    code = (data.get("code") or "").strip()
    redirect_uri = (data.get("redirect_uri") or "http://localhost:3000/connect").strip()
    exch = WhatsAppCloudClient.exchange_oauth_code(
        META_APP_ID, META_APP_SECRET, redirect_uri, code, META_API_VERSION
    )
    if not exch.get("ok"):
        return jsonify(exch), 400

    token = exch["access_token"]
    discovered = WhatsAppCloudClient.discover_waba_numbers(META_BUSINESS_ID, token, META_API_VERSION)
    s = IntegrationSettings.query.first()
    if s:
        s.access_token_secret = token
        if discovered.get("wabas"):
            first_waba = discovered["wabas"][0]
            s.waba_id = first_waba["id"]
            if first_waba.get("phone_numbers"):
                first_phone = first_waba["phone_numbers"][0]
                s.phone_number_id = first_phone.get("id", s.phone_number_id)
                s.phone_number_display = first_phone.get("display_phone_number", s.phone_number_display)
        s.connection_status = "Connected"

    user: UserAccount = g.current_user
    user.whatsapp_connected = True
    user.whatsapp_mode = "live"
    if s and s.phone_number_display:
        user.connected_phone = s.phone_number_display
    db.session.commit()
    return jsonify({
        "ok": True,
        "user": user.to_dict(),
        "wabas": discovered.get("wabas", []),
        "settings": _safe_settings_payload(s),
    })


@app.route("/api/team", methods=["GET"])
def list_team():
    members = TeamMember.query.order_by(TeamMember.id.asc()).all()
    return jsonify({"members": [m.to_dict() for m in members]})


@app.route("/api/team", methods=["POST"])
def add_team_member():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    if not name or not email:
        return jsonify({"error": "Name and email are required"}), 400
    if TeamMember.query.filter_by(email=email).first():
        return jsonify({"error": "Team member email already exists"}), 409
    m = TeamMember(
        name=name,
        email=email,
        role=data.get("role", "Agent"),
        status=data.get("status", "Active"),
        avatar_color=data.get("avatar_color", "#128C7E"),
    )
    db.session.add(m)
    db.session.commit()
    return jsonify({"member": m.to_dict()}), 201


@app.route("/api/team/<int:mid>", methods=["PUT"])
def update_team_member(mid):
    m = TeamMember.query.get_or_404(mid)
    data = request.get_json() or {}
    for field in ("name", "email", "role", "status"):
        if field in data:
            setattr(m, field, data[field])
    db.session.commit()
    return jsonify({"member": m.to_dict()})


@app.route("/api/team/<int:mid>", methods=["DELETE"])
def delete_team_member(mid):
    m = TeamMember.query.get_or_404(mid)
    db.session.delete(m)
    db.session.commit()
    return jsonify({"ok": True})


# --- Statuses, Channels & Scheduled Messages ---
@app.route("/api/statuses", methods=["GET"])
def list_statuses():
    items = StatusUpdate.query.order_by(StatusUpdate.created_at.desc()).all()
    return jsonify({"statuses": [s.to_dict() for s in items]})


@app.route("/api/statuses", methods=["POST"])
def create_status():
    data = request.get_json() or {}
    caption = (data.get("caption") or "").strip()
    if not caption:
        return jsonify({"error": "Status caption is required"}), 400
    s = StatusUpdate(
        author_name=g.current_user.name if getattr(g, "current_user", None) else "Business Account",
        author_color="#075E54",
        caption=caption,
        bg_color=data.get("bg_color", "#075E54"),
        views_count=1,
    )
    db.session.add(s)
    db.session.commit()
    return jsonify({"status_item": s.to_dict()}), 201


@app.route("/api/channels", methods=["GET"])
def list_channels():
    items = Channel.query.order_by(Channel.followers_count.desc()).all()
    return jsonify({"channels": [c.to_dict() for c in items]})


@app.route("/api/channels", methods=["POST"])
def create_channel():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Channel name is required"}), 400
    c = Channel(
        name=name,
        description=(data.get("description") or "").strip(),
        followers_count=1,
        verified=True,
        last_post="Channel created.",
    )
    db.session.add(c)
    db.session.commit()
    return jsonify({"channel": c.to_dict()}), 201


@app.route("/api/channels/<int:cid>/post", methods=["POST"])
def post_to_channel(cid):
    c = Channel.query.get_or_404(cid)
    data = request.get_json() or {}
    post_text = (data.get("content") or "").strip()
    if not post_text:
        return jsonify({"error": "Post content is required"}), 400
    c.last_post = post_text
    db.session.add(ActivityLog(event_type="channel", title=f"Channel update: {c.name}", description=post_text[:120], status="info"))
    db.session.commit()
    return jsonify({"channel": c.to_dict()})


@app.route("/api/scheduled-messages", methods=["GET"])
def list_scheduled_messages():
    items = ScheduledMessage.query.order_by(ScheduledMessage.scheduled_for.asc()).all()
    return jsonify({"scheduled_messages": [m.to_dict() for m in items]})


@app.route("/api/scheduled-messages", methods=["POST"])
def create_scheduled_message():
    data = request.get_json() or {}
    conv_id = data.get("conversation_id")
    content = (data.get("content") or "").strip()
    sched_str = (data.get("scheduled_for") or "").strip()
    if not conv_id or not content or not sched_str:
        return jsonify({"error": "Conversation, message content, and schedule time are required"}), 400
    try:
        dt = datetime.fromisoformat(sched_str.replace("Z", "+00:00"))
    except ValueError:
        return jsonify({"error": "Invalid scheduled_for timestamp"}), 400
    sm = ScheduledMessage(conversation_id=int(conv_id), content=content, scheduled_for=dt, status="scheduled")
    db.session.add(sm)
    db.session.commit()
    return jsonify({"scheduled_message": sm.to_dict()}), 201


@app.route("/api/scheduled-messages/<int:sm_id>", methods=["DELETE"])
def cancel_scheduled_message(sm_id):
    sm = ScheduledMessage.query.get_or_404(sm_id)
    db.session.delete(sm)
    db.session.commit()
    return jsonify({"ok": True})


# --- Meta WhatsApp Cloud API Webhook ---
@app.route("/api/webhook/whatsapp", methods=["GET"])
def verify_whatsapp_webhook():
    mode = request.args.get("hub.mode")
    token = request.args.get("hub.verify_token")
    challenge = request.args.get("hub.challenge")
    s = IntegrationSettings.query.first()
    expected = (s.webhook_verify_token if s and s.webhook_verify_token else os.environ.get("META_WEBHOOK_VERIFY_TOKEN", ""))
    if mode == "subscribe" and token and token == expected:
        logger.info("Meta webhook GET verification succeeded.")
        return Response(challenge or "", status=200, mimetype="text/plain")
    logger.warning("Meta webhook GET verification failed (mode=%s).", mode)
    return jsonify({"error": "Webhook verification failed"}), 403


@app.route("/api/webhook/whatsapp", methods=["POST"])
def receive_whatsapp_webhook():
    sig_header = request.headers.get("X-Hub-Signature-256", "")
    if META_APP_SECRET:
        if not WhatsAppCloudClient.verify_webhook_signature(request.get_data(), sig_header, META_APP_SECRET):
            logger.warning("Rejected webhook POST: invalid or missing X-Hub-Signature-256")
            return jsonify({"error": "Invalid X-Hub-Signature-256"}), 403

    payload = request.get_json() or {}
    entries = payload.get("entry", [])
    logger.info("Meta webhook POST received: entries=%d", len(entries))
    settings = IntegrationSettings.query.first()
    wa_client = (
        WhatsAppCloudClient(settings.phone_number_id, settings.access_token_secret, settings.api_version)
        if settings
        else None
    )
    processed = 0

    for entry in entries:
        for change in entry.get("changes", []):
            value = change.get("value", {})
            contacts_meta = {c.get("wa_id"): c.get("profile", {}).get("name", "") for c in value.get("contacts", [])}
            for incoming in value.get("messages", []):
                wa_from = incoming.get("from", "")
                wa_msg_id = incoming.get("id", "")
                if not wa_from:
                    continue
                if wa_msg_id and Message.query.filter_by(wa_message_id=wa_msg_id).first():
                    continue

                raw_ts = incoming.get("timestamp")
                try:
                    msg_dt = datetime.fromtimestamp(int(raw_ts), tz=timezone.utc) if raw_ts else datetime.now(timezone.utc)
                except (ValueError, TypeError, OSError):
                    msg_dt = datetime.now(timezone.utc)

                phone = wa_from if wa_from.startswith("+") else f"+{wa_from}"
                in_type = incoming.get("type", "text")
                msg_type = "text"
                media_url = ""
                media_name = ""
                media_size = ""
                text_body = ""

                if in_type == "text":
                    text_body = incoming.get("text", {}).get("body", "")
                elif in_type == "interactive":
                    inter = incoming.get("interactive", {})
                    text_body = (
                        inter.get("button_reply", {}).get("title")
                        or inter.get("list_reply", {}).get("title")
                        or "Interactive reply"
                    )
                elif in_type == "button":
                    text_body = incoming.get("button", {}).get("text", "") or "Template button reply"
                elif in_type in ("image", "video", "audio", "document", "sticker"):
                    media_obj = incoming.get(in_type, {})
                    msg_type = in_type if in_type != "sticker" else "image"
                    media_name = media_obj.get("filename", "")
                    caption = media_obj.get("caption", "")
                    media_id = media_obj.get("id", "")
                    if media_id and wa_client and wa_client.is_live_configured:
                        dl = wa_client.download_media(media_id, UPLOAD_DIR, fallback_name=media_name)
                        if dl.get("ok"):
                            media_url = f"/api/uploads/{quote(dl['stored_name'])}"
                            media_name = media_name or dl.get("name", "")
                            media_size = dl.get("size", "")
                    text_body = caption or media_name or f"[{in_type.title()}]"
                elif in_type == "location":
                    loc = incoming.get("location", {})
                    text_body = f"Location shared: {loc.get('name', '')} ({loc.get('latitude')}, {loc.get('longitude')})".strip()
                elif in_type == "reaction":
                    rx = incoming.get("reaction", {})
                    text_body = f"Reacted {rx.get('emoji', '')}".strip() or "Reaction"
                else:
                    text_body = f"[{in_type} message]"

                contact = _find_contact_by_wa_phone(wa_from)
                is_new = False
                if not contact:
                    is_new = True
                    contact = Contact(
                        name=contacts_meta.get(wa_from) or f"WhatsApp User {wa_from[-4:]}",
                        phone=phone,
                        segment="Leads",
                        tags_json=json.dumps(["Webhook Inbound"]),
                    )
                    db.session.add(contact)
                    db.session.flush()
                elif contacts_meta.get(wa_from) and contact.name.startswith("WhatsApp User"):
                    contact.name = contacts_meta[wa_from]

                conv = Conversation.query.filter_by(contact_id=contact.id, is_group=False).first()
                if not conv:
                    conv = Conversation(contact_id=contact.id)
                    db.session.add(conv)
                    db.session.flush()

                msg = Message(
                    conversation_id=conv.id,
                    sender_type="contact",
                    sender_name=contact.name,
                    content=text_body or "[Media Message]",
                    msg_type=msg_type,
                    media_url=media_url,
                    media_name=media_name,
                    media_size=media_size,
                    status="read",
                    wa_message_id=wa_msg_id,
                    created_at=msg_dt,
                )
                db.session.add(msg)
                conv.last_message_preview = (text_body or "[Media Message]")[:95]
                conv.last_message_sender = "contact"
                conv.last_message_status = "read"
                conv.last_message_at = msg_dt
                conv.unread_count = (conv.unread_count or 0) + 1

                today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                metric = DailyMetric.query.filter_by(date_iso=today_iso).first()
                if metric:
                    metric.messages_received += 1

                db.session.add(ActivityLog(
                    event_type="webhook",
                    title=f"Inbound WhatsApp from {contact.name}",
                    description=(text_body or "[Media Message]")[:120],
                    status="info",
                ))
                db.session.commit()
                logger.info("Saved inbound WhatsApp message id=%s from=%s wamid=%s", msg.id, phone, wa_msg_id)

                socketio.emit("message:new", msg.to_dict())
                socketio.emit("conversation:updated", conv.to_dict())

                created = execute_automations_for_message(conv, contact, text_body, is_new_conversation=is_new)
                for am in created:
                    socketio.emit("message:new", am.to_dict())
                if created:
                    socketio.emit("conversation:updated", conv.to_dict())
                processed += 1

            # Process real Meta delivery, read & failure receipt webhooks
            for st_evt in value.get("statuses", []):
                wamid = st_evt.get("id", "")
                new_status = st_evt.get("status", "")
                if not wamid or new_status not in ("sent", "delivered", "read", "failed"):
                    continue
                err_text = ""
                if new_status == "failed":
                    errs = st_evt.get("errors") or []
                    if errs:
                        e0 = errs[0]
                        code = e0.get("code", "")
                        title = e0.get("title") or e0.get("message") or "Delivery failed"
                        details = e0.get("error_data", {}).get("details", "")
                        err_text = f"{code}: {title}" if code else title
                        if details and details not in err_text:
                            err_text = f"{err_text} ({details})"
                msg = Message.query.filter_by(wa_message_id=wamid).first()
                if msg:
                    msg.status = new_status
                    if err_text:
                        msg.error_message = err_text
                        db.session.add(ActivityLog(
                            event_type="whatsapp_error",
                            title="Webhook delivery failure",
                            description=f"WAMID {wamid[:24]}...: {err_text}",
                            status="error",
                        ))
                    flog = FollowUpMessageLog.query.filter_by(wa_message_id=wamid).first()
                    if flog:
                        flog.status = new_status
                        if err_text:
                            flog.error_message = err_text
                    conv = Conversation.query.get(msg.conversation_id)
                    if conv and conv.last_message_sender == "agent":
                        conv.last_message_status = new_status
                    db.session.commit()
                    logger.info("Webhook status update wamid=%s -> %s %s", wamid, new_status, err_text)
                    socketio.emit("message:status", {
                        "id": msg.id,
                        "conversation_id": msg.conversation_id,
                        "status": new_status,
                        "error_message": msg.error_message or "",
                    })
                    if conv:
                        socketio.emit("conversation:updated", conv.to_dict())
                    processed += 1

    return jsonify({"ok": True, "processed": processed}), 200


if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=False, allow_unsafe_werkzeug=True)

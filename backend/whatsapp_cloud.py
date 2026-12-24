import hashlib
import hmac
import logging
import mimetypes
import os
import time
import requests

logger = logging.getLogger("whatsapp_cloud")


class WhatsAppCloudClient:
    """Client for Meta WhatsApp Cloud API & Meta App Graph API."""

    def __init__(self, phone_number_id: str, access_token: str, api_version: str = "v20.0"):
        self.phone_number_id = (phone_number_id or "").strip()
        self.access_token = (access_token or "").strip()
        self.api_version = (api_version or "v20.0").strip()

    @property
    def is_live_configured(self) -> bool:
        return (
            bool(self.phone_number_id)
            and bool(self.access_token)
            and not self.access_token.startswith("demo_")
        )

    @staticmethod
    def format_wa_phone(raw_phone: str) -> str:
        """Normalize phone number into Meta Cloud API digits-only E.164 format."""
        return "".join(ch for ch in (raw_phone or "") if ch.isdigit())

    @staticmethod
    def is_valid_e164_phone(raw_phone: str) -> bool:
        """Require explicit country code (e.g. +91...) and valid E.164 digit length."""
        cleaned = (raw_phone or "").strip()
        digits = "".join(ch for ch in cleaned if ch.isdigit())
        if len(digits) < 11 or len(digits) > 15:
            return bool(cleaned.startswith("+") and 8 <= len(digits) <= 15)
        return True

    @staticmethod
    def verify_webhook_signature(raw_body: bytes, signature_header: str, app_secret: str) -> bool:
        """Verify Meta X-Hub-Signature-256 HMAC header using META_APP_SECRET."""
        if not app_secret or not signature_header or not signature_header.startswith("sha256="):
            return False
        expected = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        received = signature_header.split("sha256=", 1)[1].strip()
        return hmac.compare_digest(expected, received)

    @staticmethod
    def verify_meta_app(app_id: str, app_secret: str, business_id: str = "", api_version: str = "v20.0") -> dict:
        """Verify Meta App ID + App Secret directly against Meta Graph API."""
        if not app_id or not app_secret:
            return {"ok": False, "message": "META_APP_ID and META_APP_SECRET are not configured."}

        app_token = f"{app_id}|{app_secret}"
        try:
            resp = requests.get(
                f"https://graph.facebook.com/{api_version}/{app_id}",
                params={"fields": "id,name,link", "access_token": app_token},
                timeout=10,
            )
            data = resp.json()
            if not resp.ok:
                return {
                    "ok": False,
                    "message": data.get("error", {}).get("message", "Meta Graph API rejected App credentials."),
                }

            result = {
                "ok": True,
                "app_id": data.get("id", app_id),
                "app_name": data.get("name", ""),
                "business_id": business_id,
                "message": f"Verified Meta App '{data.get('name', app_id)}' (ID: {data.get('id', app_id)}) with Graph API.",
            }

            if business_id:
                b_resp = requests.get(
                    f"https://graph.facebook.com/{api_version}/{business_id}",
                    params={"fields": "id,name", "access_token": app_token},
                    timeout=10,
                )
                if b_resp.ok:
                    b_data = b_resp.json()
                    result["business_name"] = b_data.get("name", "")
                    result["message"] += f" Business: {b_data.get('name', business_id)}."
            return result
        except requests.RequestException as exc:
            return {"ok": False, "message": f"Network error reaching Meta Graph API: {exc}"}

    @staticmethod
    def exchange_oauth_code(app_id: str, app_secret: str, redirect_uri: str, code: str, api_version: str = "v20.0") -> dict:
        """Exchange Meta OAuth authorization code for a user access token."""
        if not app_id or not app_secret or not code:
            return {"ok": False, "message": "App ID, App Secret, and OAuth code are required."}
        try:
            resp = requests.get(
                f"https://graph.facebook.com/{api_version}/oauth/access_token",
                params={
                    "client_id": app_id,
                    "client_secret": app_secret,
                    "redirect_uri": redirect_uri,
                    "code": code,
                },
                timeout=10,
            )
            data = resp.json()
            if resp.ok and data.get("access_token"):
                return {"ok": True, "access_token": data["access_token"], "expires_in": data.get("expires_in")}
            return {"ok": False, "message": data.get("error", {}).get("message", "OAuth code exchange failed.")}
        except requests.RequestException as exc:
            return {"ok": False, "message": f"Network error exchanging OAuth code: {exc}"}

    @staticmethod
    def discover_waba_numbers(business_id: str, user_token: str, api_version: str = "v20.0") -> dict:
        """Discover WhatsApp Business Accounts and Phone Number IDs under a Meta Business ID."""
        if not business_id or not user_token:
            return {"ok": False, "wabas": [], "message": "Business ID and Access Token are required."}
        try:
            resp = requests.get(
                f"https://graph.facebook.com/{api_version}/{business_id}/owned_whatsapp_business_accounts",
                headers={"Authorization": f"Bearer {user_token}"},
                timeout=10,
            )
            data = resp.json()
            if not resp.ok:
                return {"ok": False, "wabas": [], "message": data.get("error", {}).get("message", "Failed to list WABAs.")}

            wabas = []
            for w in data.get("data", []):
                wid = w.get("id")
                p_resp = requests.get(
                    f"https://graph.facebook.com/{api_version}/{wid}/phone_numbers",
                    headers={"Authorization": f"Bearer {user_token}"},
                    timeout=10,
                )
                phones = p_resp.json().get("data", []) if p_resp.ok else []
                wabas.append({"id": wid, "name": w.get("name", ""), "phone_numbers": phones})
            return {"ok": True, "wabas": wabas}
        except requests.RequestException as exc:
            return {"ok": False, "wabas": [], "message": str(exc)}

    def send_text_message(self, to_phone: str, body: str) -> dict:
        if not self.is_live_configured:
            return {
                "mode": "sandbox",
                "status": "sent",
                "message": "Dispatched in local simulation mode (configure live Meta token in Settings for live Graph API delivery).",
            }

        wa_to = self.format_wa_phone(to_phone)
        if not self.is_valid_e164_phone(to_phone):
            return {
                "mode": "live",
                "status": "failed",
                "error": f"Invalid recipient number '{to_phone}'. Include country code (e.g. +919050583424).",
            }

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": wa_to,
            "type": "text",
            "text": {"preview_url": False, "body": body},
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=10)
            data = resp.json()
            logger.info("Meta send_text_message to=%s status=%s body=%s", wa_to, resp.status_code, data)
            if resp.ok:
                wamid = (data.get("messages") or [{}])[0].get("id", "")
                return {"mode": "live", "status": "sent", "wamid": wamid, "meta_response": data}
            return {
                "mode": "live",
                "status": "failed",
                "error": data.get("error", {}).get("message", "Meta Graph API error"),
                "error_code": data.get("error", {}).get("code"),
            }
        except requests.RequestException as exc:
            logger.error("Meta send_text_message network error: %s", exc)
            return {"mode": "live", "status": "failed", "error": str(exc)}

    def send_template_message(
        self,
        to_phone: str,
        template_name: str,
        language: str = "en_US",
        body_params: list[str] | None = None,
    ) -> dict:
        if not self.is_live_configured:
            return {"mode": "sandbox", "status": "sent", "wamid": ""}

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        template_obj: dict = {
            "name": template_name,
            "language": {"code": language or "en_US"},
        }
        if body_params:
            template_obj["components"] = [
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": str(p)} for p in body_params],
                }
            ]
        payload = {
            "messaging_product": "whatsapp",
            "to": to_phone.replace("+", "").replace(" ", "").replace("-", ""),
            "type": "template",
            "template": template_obj,
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=10)
            data = resp.json()
            if resp.ok:
                wamid = (data.get("messages") or [{}])[0].get("id", "")
                return {"mode": "live", "status": "sent", "wamid": wamid, "meta_response": data}
            return {
                "mode": "live",
                "status": "failed",
                "error": data.get("error", {}).get("message", "Meta template send failed"),
                "error_code": data.get("error", {}).get("code"),
            }
        except requests.RequestException as exc:
            return {"mode": "live", "status": "failed", "error": str(exc)}

    def send_interactive_message(self, to_phone: str, interactive_data: dict) -> dict:
        if not self.is_live_configured:
            return {"mode": "sandbox", "status": "sent", "wamid": ""}

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        itype = interactive_data.get("type", "buttons")
        interactive_payload: dict = {"body": {"text": interactive_data.get("body", "")}}
        if interactive_data.get("header"):
            interactive_payload["header"] = {"type": "text", "text": interactive_data["header"]}
        if interactive_data.get("footer"):
            interactive_payload["footer"] = {"text": interactive_data["footer"]}

        if itype == "list":
            interactive_payload["type"] = "list"
            interactive_payload["action"] = {
                "button": interactive_data.get("button_label", "Options")[:20],
                "sections": interactive_data.get("sections", []),
            }
        else:
            interactive_payload["type"] = "button"
            buttons = [
                {"type": "reply", "reply": {"id": b.get("id", f"b_{i}"), "title": str(b.get("title", "Option"))[:20]}}
                for i, b in enumerate((interactive_data.get("buttons") or [])[:3])
            ]
            interactive_payload["action"] = {"buttons": buttons}

        payload = {
            "messaging_product": "whatsapp",
            "to": to_phone.replace("+", "").replace(" ", "").replace("-", ""),
            "type": "interactive",
            "interactive": interactive_payload,
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=10)
            data = resp.json()
            if resp.ok:
                wamid = (data.get("messages") or [{}])[0].get("id", "")
                return {"mode": "live", "status": "sent", "wamid": wamid}
            return {
                "mode": "live",
                "status": "failed",
                "error": data.get("error", {}).get("message", "Interactive message failed"),
            }
        except requests.RequestException as exc:
            return {"mode": "live", "status": "failed", "error": str(exc)}

    def upload_media(self, file_path: str, mime_type: str = "application/octet-stream") -> dict:
        """Upload a local media file to Meta WhatsApp Cloud Media API and return its media_id."""
        if not self.is_live_configured:
            return {"ok": False, "error": "Live Meta Cloud API credentials not configured."}
        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/media"
        headers = {"Authorization": f"Bearer {self.access_token}"}
        try:
            with open(file_path, "rb") as fh:
                resp = requests.post(
                    url,
                    headers=headers,
                    data={"messaging_product": "whatsapp", "type": mime_type},
                    files={"file": (file_path.split("\\")[-1].split("/")[-1], fh, mime_type)},
                    timeout=20,
                )
            data = resp.json()
            if resp.ok and data.get("id"):
                return {"ok": True, "media_id": data["id"]}
            return {
                "ok": False,
                "error": data.get("error", {}).get("message", "Meta media upload failed"),
            }
        except (OSError, requests.RequestException) as exc:
            return {"ok": False, "error": str(exc)}

    def send_media_message(
        self,
        to_phone: str,
        media_type: str,
        media_id: str,
        caption: str = "",
        filename: str = "",
    ) -> dict:
        """Send an uploaded media_id (image, video, audio, document) via Meta WhatsApp Cloud API."""
        if not self.is_live_configured:
            return {"mode": "sandbox", "status": "sent", "wamid": ""}

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        media_obj: dict = {"id": media_id}
        if caption and media_type in ("image", "video", "document"):
            media_obj["caption"] = caption
        if filename and media_type == "document":
            media_obj["filename"] = filename

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", "").replace(" ", "").replace("-", ""),
            "type": media_type,
            media_type: media_obj,
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=12)
            data = resp.json()
            if resp.ok:
                wamid = (data.get("messages") or [{}])[0].get("id", "")
                return {"mode": "live", "status": "sent", "wamid": wamid, "meta_response": data}
            return {
                "mode": "live",
                "status": "failed",
                "error": data.get("error", {}).get("message", "Meta media send failed"),
                "error_code": data.get("error", {}).get("code"),
            }
        except requests.RequestException as exc:
            return {"mode": "live", "status": "failed", "error": str(exc)}

    @staticmethod
    def subscribe_waba_to_app(waba_id: str, access_token: str, api_version: str = "v20.0") -> dict:
        """Subscribe a WhatsApp Business Account to the Meta App so webhooks deliver incoming messages."""
        if not waba_id or not access_token or access_token.startswith("demo_"):
            return {"ok": False, "message": "Live WABA ID and Access Token are required."}
        try:
            resp = requests.post(
                f"https://graph.facebook.com/{api_version}/{waba_id}/subscribed_apps",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=10,
            )
            data = resp.json()
            logger.info("Meta subscribe_waba_to_app waba=%s status=%s body=%s", waba_id, resp.status_code, data)
            if resp.ok and data.get("success"):
                return {"ok": True, "message": f"WABA {waba_id} subscribed to Meta App webhooks."}
            return {
                "ok": False,
                "message": data.get("error", {}).get("message", "Failed to subscribe WABA to Meta App."),
            }
        except requests.RequestException as exc:
            logger.error("Meta subscribe_waba_to_app error: %s", exc)
            return {"ok": False, "message": str(exc)}

    def download_media(self, media_id: str, upload_dir: str, fallback_name: str = "") -> dict:
        """Download inbound WhatsApp media from Meta Graph API to local uploads directory."""
        if not self.is_live_configured or not media_id:
            return {"ok": False}
        headers = {"Authorization": f"Bearer {self.access_token}"}
        try:
            meta_resp = requests.get(
                f"https://graph.facebook.com/{self.api_version}/{media_id}",
                headers=headers,
                timeout=10,
            )
            if not meta_resp.ok:
                return {"ok": False}
            meta_info = meta_resp.json()
            media_url = meta_info.get("url")
            mime_type = meta_info.get("mime_type", "")
            if not media_url:
                return {"ok": False}

            bin_resp = requests.get(media_url, headers=headers, timeout=15)
            if not bin_resp.ok:
                return {"ok": False}

            ext = mimetypes.guess_extension(mime_type.split(";")[0].strip()) or ""
            base_name = fallback_name or f"wa_{media_id}{ext}"
            if not os.path.splitext(base_name)[1] and ext:
                base_name += ext
            stored_name = f"{int(time.time() * 1000)}_{os.path.basename(base_name)}"
            os.makedirs(upload_dir, exist_ok=True)
            save_path = os.path.join(upload_dir, stored_name)
            with open(save_path, "wb") as fh:
                fh.write(bin_resp.content)
            size_bytes = len(bin_resp.content)
            size_label = f"{round(size_bytes / 1024, 1)} KB" if size_bytes < 1024 * 1024 else f"{round(size_bytes / (1024 * 1024), 2)} MB"
            return {"ok": True, "stored_name": stored_name, "name": base_name, "size": size_label}
        except (OSError, requests.RequestException) as exc:
            logger.warning("Failed downloading inbound Meta media %s: %s", media_id, exc)
            return {"ok": False}

    @staticmethod
    def fetch_waba_templates(waba_id: str, access_token: str, api_version: str = "v20.0") -> dict:
        if not waba_id or not access_token or access_token.startswith("demo_"):
            return {"ok": False, "templates": [], "message": "Live WABA ID and Access Token are required."}
        try:
            resp = requests.get(
                f"https://graph.facebook.com/{api_version}/{waba_id}/message_templates",
                params={"limit": 50},
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=10,
            )
            data = resp.json()
            if not resp.ok:
                return {"ok": False, "templates": [], "message": data.get("error", {}).get("message", "Failed to fetch Meta templates.")}
            return {"ok": True, "templates": data.get("data", [])}
        except requests.RequestException as exc:
            return {"ok": False, "templates": [], "message": str(exc)}

    def verify_connection(self) -> dict:
        if not self.phone_number_id or not self.access_token:
            return {
                "ok": False,
                "status": "Not Configured",
                "message": "Phone Number ID and Access Token are required.",
            }
        if self.access_token.startswith("demo_"):
            return {
                "ok": True,
                "status": "Connected",
                "mode": "sandbox",
                "message": "Sandbox Meta Cloud API bridge verified and active.",
            }

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}"
        headers = {"Authorization": f"Bearer {self.access_token}"}
        try:
            resp = requests.get(url, headers=headers, timeout=10)
            data = resp.json()
            if resp.ok:
                return {
                    "ok": True,
                    "status": "Connected",
                    "mode": "live",
                    "verified_name": data.get("verified_name", ""),
                    "display_phone_number": data.get("display_phone_number", ""),
                    "message": "Connected to Meta WhatsApp Cloud API.",
                }
            return {
                "ok": False,
                "status": "Verification Failed",
                "message": data.get("error", {}).get("message", "Unable to verify credentials with Meta Graph API."),
            }
        except requests.RequestException as exc:
            return {
                "ok": False,
                "status": "Verification Failed",
                "message": f"Network error reaching Meta Graph API: {exc}",
            }

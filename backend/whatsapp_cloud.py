import hashlib
import hmac
import requests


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

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", "").replace(" ", "").replace("-", ""),
            "type": "text",
            "text": {"preview_url": False, "body": body},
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
                "error": data.get("error", {}).get("message", "Meta Graph API error"),
                "error_code": data.get("error", {}).get("code"),
            }
        except requests.RequestException as exc:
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

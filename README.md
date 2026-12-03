# WhatsApp Business Automation Platform

Enterprise WhatsApp Business messaging, visual workflow automation, bulk campaign management, CRM contacts, approved message templates, and real-time analytics platform.

## Architecture

- **Frontend (`frontend/`)**: Next.js 14 (React, TypeScript), Tailwind CSS, Lucide React icons, Socket.IO Client.
- **Backend (`backend/`)**: Python Flask REST API, Flask-SocketIO (real-time messaging & delivery receipts), SQLAlchemy + SQLite database, Meta WhatsApp Cloud API integration & webhook handler, `openpyxl` for Excel/CSV imports.

## Running Locally

### 1. Start the Python Flask Backend (Port 5000)

```powershell
cd whatsapp-business-platform\backend
.\venv\Scripts\python.exe app.py
```

The backend automatically initializes `whatsapp_platform.db` and seeds realistic sample conversations, contacts, broadcast lists, groups, templates, campaigns, analytics metrics, and automation workflows.

### 2. Start the Next.js Frontend (Port 3000)

```powershell
cd whatsapp-business-platform\frontend
npm run dev
```

Open `http://localhost:3000` in your browser.

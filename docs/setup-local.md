# Local setup (see root README for the step-by-step)

1. Backend: `cd backend`, create `.venv`, `pip install -r requirements-dev.txt`,
   copy `.env.example` → `.env`, run `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`.
   (Dev demo seeds automatically when the DB is empty and `APP_ENV != production`.)
2. Admin web: `cd admin-web`, `npm install`, `npm run dev` → http://127.0.0.1:5173
3. Mobile (Expo Go, no Android Studio / dev client): `cd mobile`, `npm install`,
   set `expo.extra.apiBaseUrl` in `app.json` to your PC LAN IP, `npx expo start`,
   scan the QR code with the Expo Go app on your phone.
4. Optional worker: `cd worker`, `python main.py`. (The API also runs the
   rollup/stale-sweep/retention maintenance cycle in-process every
   `MAINTENANCE_INTERVAL_SECONDS` when `MAINTENANCE_ENABLED=true`, so the
   worker is not required for Atmos data upkeep.)
5. Serial gateway (Atmos hardware): copy `device-gateway/.env.example` →
   `device-gateway/.env` (device id/key from registration, port COM3,
   `EAUTO_FIRMWARE_DEVICE_ID=atmos-001`). Prefer the backend-managed route:
   log in as admin and use `POST /api/v1/admin/gateway/start|stop` (or the
   Start/Stop gateway buttons in the mobile app's Atmos landing/station
   pages). Manual equivalent: `powershell -File device-gateway/run-gateway.ps1`.
   Close the Arduino Serial Monitor first — only one app can own COM3.
6. Super-admin bootstrap: `cd backend`, `python -m app.cli create-superadmin`.

Demo credentials (dev seed only):
superadmin@eauto.local / Superadmin@123 (must set a new password at first sign-in) · demo@eauto.local / DemoUser123!

Set/update the super-admin in the configured MongoDB at any time:
`python -m app.cli ensure-superadmin --email superadmin@eauto.local --password "Superadmin@123"`

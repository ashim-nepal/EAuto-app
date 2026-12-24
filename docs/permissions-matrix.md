# Permissions matrix (spec §8.2)

Permission keys: project.view, telemetry.view, telemetry.export, logs.view,
logs.delete, alerts.view, alerts.acknowledge, device.view, device.manage,
device.control.local, device.control.remote, automation.view,
automation.manage, project.settings.manage, project.users.manage.

Presets: viewer / operator / project_admin (see `backend/app/core/permissions.py`).
Super-admin bypasses project grants; platform `admin` manages within scope but
cannot grant super-admin or use super-admin-only health/audit endpoints.

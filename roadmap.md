# Site recovery
- [x] Repair station lookup and search with an explicitly limited public historical timetable fallback; design preserved and no invented railway inventory.
- [x] Verify default New Delhi–Patna search and Mission AI Delhi–Patna flow; four regression tests passed.
- [x] Record external blockers and do not start Phase 10.
- [ ] Restore Render's real database connection: blocked by unavailable Render account access/credentials. Its /health, /stations/resolve and /smart-search still return HTTP 500 DNS errors. Live availability and current operating schedules remain unverified. Published app requires publishing the verified recovery changes.
# Namuun admin: D1 + Firebase staged implementation

**Not deployed.** New isolated Cloudflare D1 database; do not reuse another app's DB. This fallback avoids additional Supabase project charges. No identity, secret, real patient, or owner address is committed here.

## Setup gates (production owner/operator)
- Firebase Spark: enable Google provider only, authorized domain `namuun.site`, exact project ID. Do not expose private service credentials. Client's public Firebase configuration is not an authorization boundary.
- Worker bindings: `DB` (new D1, apply schema.sql once), `FIREBASE_PROJECT_ID`, `ADMIN_EMAIL` (approved owner email only, as environment secret), optional `BOOKING_INTAKE_SECRET` (at least 32 random characters, secret binding). No fallback auth.
- Deploy Worker only after tests and configuration verification. Route official path `namuun.site/admin/api/*` or a dedicated API Worker called from that official origin, never intercept the public booking site. This backend does not serve a UI. Public demo must stay purely mock and never call API.
- Worker accepts only signed Firebase Google ID tokens, exact project issuer/audience, trusted Google X509 keys, verified email, provider Google, valid expiry/auth time and subject; 12-hour auth freshness. The owner row is created **only on actual verified owner Google sign-in**. No anyone-can-sign-up admin access.
- Owner adds allowlisted staff emails in Admin UI, role admin or psychologist. Staff first verified login binds Firebase UID. Disabled staff immediately lose DB access even with previously issued valid token. Owner is protected from removal via application. Ownership change requires operator-reviewed migration.
- Enable Firebase Authentication with Identity Platform TOTP MFA. The Worker independently enforces the signed reserved `firebase.sign_in_second_factor === 'totp'` claim on **every admin data query and RPC** except own-profile `claim_staff_access`. Enrollment, Google upstream 2FA, and phone MFA do not qualify. A verified, allowlisted Google identity without a TOTP-confirmed session receives only its own profile with `mfa_required: true`; no records, mutations or booking-expiry maintenance. Re-authenticate using TOTP after enrollment. Public server-to-server intake is unchanged. Real device MFA and production configuration still require verification. Do not connect clinical records; this system is booking metadata only, not a medical chart.
- No journal, self-assessment, diagnosis or clinical notes fields. Store minimal patient contact/appointment schedule only. Keep staff email list private, take care with screenshots/exports, and do not disclose client info in Telegram beyond approved minimal booking notification.
- Free D1/Firebase tiers have usage limits; no billing upgrade without authorization. No automatic paid service.

## API
All POST JSON. Staff calls with `Authorization: Bearer <Firebase ID token>`, CORS official origin only; result `{data,error,count?}`. Query shape:
```json
{"table":"bookings","select":"id,start_at,status,clients(full_name),services(name),psychologists(display_name)","filters":[{"column":"status","op":"eq","value":"pending"}],"order":{"column":"start_at","ascending":true},"limit":100}
```
Supported tables are profiles, psychologists, services, psychologist_services, working_hours, availability_exceptions, clients, bookings, booking_events, notification_jobs. The select projection is interpreted as a request hint; server returns only its fixed allowed columns, with booking relation objects. Filters whitelist known columns and operators eq/neq/gte/gt/lte/lt/in. No raw SQL, table mutation or arbitrary joins. count exact/head supported; single true or maybe supported. Psychologists only see own profiles/calendar/assigned clients; admins see workspace data; only owner may manage staff and view staff audit.
RPC shape `{"name":"booking_manage","args":{"p_action":"create","p_payload":{...}}}`.
- claim_staff_access() returns only `{id,full_name,role,is_active,mfa_required}`; signed TOTP-confirmed token yields false, otherwise true.
- staff_access_manage(p_action: add/enable/disable,p_email,p_full_name,p_role). Only owner; no further owner creation.
- staff_access_list(), staff_audit_list(), owner only.
- psychologist_manage actions save/enable/disable/set_hours/add_exception/remove_exception/set_services. Set weekday 0 Sunday to 6 Saturday. Working hours use Ulaanbaatar UTC+8. Set service_ids from existing service UUIDs. Add exception start_at/end_at with explicit time offset; remove via exception_id.
- booking_manage create/reschedule/confirm/cancel/complete; p_payload {id,psychologist_id,service_id,start_at,status,client_id OR full_name/phone/email,mode,timezone,location}. Start must include Z or explicit offset, whole-minute. End is the service duration computed server-side. Online mode requires IANA timezone, location and valid email. DB triggers enforce working hours, exceptions, conflicts, protect future appointments, and audit events. Admin booking defaults confirmed, website pending 2h.
- workspace_record_manage client_save/service_save/notification_retry. Notification retry queues only.
- `/api/intake` **server to server only**, Bearer intake secret (not Firebase ID token). Upstream existing booking Worker must retain Turnstile, validation, rate limits and privacy notice. Input `request_key` random stable idempotency key (16-120 chars), `service_id` or exact `service_name`, optional psychologist_id, start_at ISO explicit offset, full_name, phone, mode, timezone, location and email (online required). Never send quiz, journal or clinical details. Returns opaque id/status/start_at/duplicate. Build and test integration without submitting real requests. No secret exposed to browser.
- Queue statuses and audit events are implemented; online email/calendar reminder delivery and Telegram transport require separate explicitly configured sender/approved existing worker. Do not present queue as sent or fabricate a real meeting.
- `GET`, anonymous access, other origins, unsupported tables/filters, bogus signatures and public intake without its distinct secret fail closed.

## Local test
`node --experimental-sqlite cloudflare-admin/test.mjs` (Node 24, no files written by DB, synthetic RSA and synthetic contacts only).
Valid signature + 10 invalid token cases; 1FA and phone-MFA query/mutation denials, claim-only response and tampered MFA token denial; API integration tested with in-memory SQLite D1 adapter: owner bootstrap, unauthorized login, role separation, staff disable, queries, bookings, overlap, appointment guards, notification status, idempotence, malicious filters, prohibited origins and intake secret. Real Cloudflare D1 execution and actual Firebase token not tested until deployment.


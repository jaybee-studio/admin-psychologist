-- Namuun website REQUEST inbox: additive, isolated booking metadata only.
-- Public intake never invents a clinician, service, appointment, or confirmation.
CREATE TABLE IF NOT EXISTS website_requests(
 id TEXT PRIMARY KEY,
 request_key TEXT NOT NULL UNIQUE CHECK(length(request_key) BETWEEN 16 AND 120),
 full_name TEXT NOT NULL CHECK(length(full_name) BETWEEN 1 AND 120),
 phone TEXT NOT NULL CHECK(length(phone) BETWEEN 6 AND 40),
 email TEXT,
 mode TEXT NOT NULL CHECK(mode IN('onsite','online')),
 timezone TEXT NOT NULL,
 location TEXT,
 service_name TEXT NOT NULL CHECK(length(service_name) BETWEEN 1 AND 120),
 requested_start_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','converted','cancelled')),
 assigned_booking_id TEXT UNIQUE REFERENCES bookings(id),
 created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 CHECK((status='converted' AND assigned_booking_id IS NOT NULL) OR (status<>'converted' AND assigned_booking_id IS NULL)),
 CHECK(mode<>'online' OR (coalesce(length(location),0)>0 AND coalesce(length(email),0)>0))
);
CREATE INDEX IF NOT EXISTS website_requests_inbox_idx ON website_requests(status,created_at);
-- Final decisions cannot be silently reopened or reassigned. A converted booking
-- may later be modified through the existing booking workflow, not the request.
CREATE TRIGGER IF NOT EXISTS website_request_final_status BEFORE UPDATE OF status,assigned_booking_id ON website_requests
WHEN OLD.status<>'pending' AND (NEW.status<>OLD.status OR NEW.assigned_booking_id IS NOT OLD.assigned_booking_id)
BEGIN SELECT RAISE(ABORT,'request_already_decided'); END;


-- Keep the booking inbox and downstream notification channel resistant to repeats.
CREATE INDEX IF NOT EXISTS website_requests_phone_time_idx ON website_requests(phone,created_at);
CREATE TRIGGER IF NOT EXISTS website_requests_rate_limit BEFORE INSERT ON website_requests
WHEN NOT EXISTS(SELECT 1 FROM website_requests WHERE request_key=NEW.request_key)
 AND (SELECT count(*) FROM website_requests WHERE phone=NEW.phone AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')) >= 5
BEGIN SELECT RAISE(ABORT,'website_request_rate_limit'); END;

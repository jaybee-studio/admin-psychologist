-- Namuun admin D1 baseline (NEW isolated database only). No personal data.
-- All writes are through authenticated Worker; DB triggers enforce calendar consistency.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS profiles(
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, access_subject TEXT UNIQUE,
 full_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('super_admin','admin','psychologist')),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN(0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON profiles(role) WHERE role='super_admin';
CREATE TRIGGER IF NOT EXISTS owner_protect_update BEFORE UPDATE ON profiles WHEN OLD.role='super_admin' AND
 (NEW.role<>OLD.role OR NEW.is_active<>1 OR NEW.email<>OLD.email)
BEGIN SELECT RAISE(ABORT,'protected_owner'); END;
CREATE TRIGGER IF NOT EXISTS owner_protect_delete BEFORE DELETE ON profiles WHEN OLD.role='super_admin'
BEGIN SELECT RAISE(ABORT,'protected_owner'); END;
CREATE TABLE IF NOT EXISTS psychologists(
 id TEXT PRIMARY KEY, profile_id TEXT UNIQUE REFERENCES profiles(id), email TEXT UNIQUE COLLATE NOCASE,
 display_name TEXT NOT NULL, specialties TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(specialties)),
 bio TEXT NOT NULL DEFAULT '',photo_url TEXT,is_available INTEGER NOT NULL DEFAULT 1 CHECK(is_available IN(0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS services(
 id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',
 duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 15 AND 240),price REAL NOT NULL CHECK(price>=0),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN(0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS psychologist_services(
 psychologist_id TEXT NOT NULL REFERENCES psychologists(id),service_id TEXT NOT NULL REFERENCES services(id),
 PRIMARY KEY(psychologist_id,service_id)
);
CREATE TABLE IF NOT EXISTS working_hours(
 id TEXT PRIMARY KEY,psychologist_id TEXT NOT NULL REFERENCES psychologists(id),weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 start_time TEXT NOT NULL CHECK(length(start_time)=5),end_time TEXT NOT NULL CHECK(length(end_time)=5 AND end_time>start_time),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN(0,1)),UNIQUE(psychologist_id,weekday,start_time,end_time)
);
CREATE TABLE IF NOT EXISTS availability_exceptions(
 id TEXT PRIMARY KEY,psychologist_id TEXT NOT NULL REFERENCES psychologists(id),start_at TEXT NOT NULL,end_at TEXT NOT NULL CHECK(end_at>start_at),
 reason TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS clients(
 id TEXT PRIMARY KEY,full_name TEXT NOT NULL,phone TEXT NOT NULL,email TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS bookings(
 id TEXT PRIMARY KEY,client_id TEXT NOT NULL REFERENCES clients(id),psychologist_id TEXT NOT NULL REFERENCES psychologists(id),
 service_id TEXT NOT NULL REFERENCES services(id),start_at TEXT NOT NULL,end_at TEXT NOT NULL CHECK(end_at>start_at),
 status TEXT NOT NULL CHECK(status IN('pending','confirmed','completed','cancelled','expired')),hold_expires_at TEXT,
 source TEXT NOT NULL DEFAULT 'website',mode TEXT NOT NULL CHECK(mode IN('onsite','online')),
 timezone TEXT NOT NULL DEFAULT 'Asia/Ulaanbaatar',location TEXT,booking_email TEXT,price_snapshot REAL NOT NULL DEFAULT 0 CHECK(price_snapshot>=0),
 request_key TEXT UNIQUE,updated_by TEXT REFERENCES profiles(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 CHECK(mode<>'online' OR (coalesce(length(location),0)>0 AND coalesce(length(booking_email),0)>0))
);
CREATE INDEX IF NOT EXISTS booking_calendar_idx ON bookings(psychologist_id,start_at,end_at,status);
CREATE INDEX IF NOT EXISTS booking_client_idx ON bookings(client_id);
CREATE TABLE IF NOT EXISTS booking_events(
 id TEXT PRIMARY KEY DEFAULT(lower(hex(randomblob(16)))),booking_id TEXT NOT NULL REFERENCES bookings(id),
 actor_id TEXT REFERENCES profiles(id),event_type TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS notification_jobs(
 id TEXT PRIMARY KEY DEFAULT(lower(hex(randomblob(16)))),booking_id TEXT REFERENCES bookings(id),recipient TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN('booking_received','booking_confirmed','booking_cancelled','appointment_reminder')),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','processing','sent','failed')),
 scheduled_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),sent_at TEXT,error_message TEXT,
 created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS staff_audit(
 id TEXT PRIMARY KEY DEFAULT(lower(hex(randomblob(16)))),actor_id TEXT REFERENCES profiles(id),
 event_type TEXT NOT NULL,target_id TEXT,created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- This view has no direct network access. Both insert and update triggers enforce it.
CREATE VIEW IF NOT EXISTS future_bookings AS SELECT * FROM bookings WHERE status IN('pending','confirmed') AND
 end_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND (status='confirmed' OR hold_expires_at IS NULL OR hold_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'));
-- Check changes to calendar ranges. Midnight/weekday use the center's Asia/Ulaanbaatar UTC+8.
CREATE TRIGGER IF NOT EXISTS booking_slot_insert BEFORE INSERT ON bookings
WHEN NEW.status IN ('pending','confirmed')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM psychologists p JOIN psychologist_services ps ON ps.psychologist_id=p.id JOIN services s ON s.id=ps.service_id
  WHERE p.id=NEW.psychologist_id AND ps.service_id=NEW.service_id AND p.is_available=1 AND s.is_active=1) THEN RAISE(ABORT,'service_or_psychologist_unavailable') END;
 SELECT CASE WHEN date(NEW.start_at,'+8 hours')<>date(NEW.end_at,'+8 hours') OR NOT EXISTS(SELECT 1 FROM working_hours h
  WHERE h.psychologist_id=NEW.psychologist_id AND h.is_active=1 AND h.weekday=CAST(strftime('%w',NEW.start_at,'+8 hours') AS INTEGER)
  AND h.start_time<=strftime('%H:%M',NEW.start_at,'+8 hours') AND h.end_time>=strftime('%H:%M',NEW.end_at,'+8 hours'))
  THEN RAISE(ABORT,'outside_working_hours') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM availability_exceptions a WHERE a.psychologist_id=NEW.psychologist_id AND a.start_at<NEW.end_at AND a.end_at>NEW.start_at)
  THEN RAISE(ABORT,'blocked_time') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM bookings b WHERE b.psychologist_id=NEW.psychologist_id  AND b.status IN('pending','confirmed')
  AND (b.status='confirmed' OR b.hold_expires_at IS NULL OR b.hold_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  AND b.start_at<NEW.end_at AND b.end_at>NEW.start_at) THEN RAISE(ABORT,'booking_overlap') END;
END;
CREATE TRIGGER IF NOT EXISTS booking_slot_update BEFORE UPDATE OF psychologist_id,service_id,start_at,end_at,status ON bookings
WHEN NEW.status IN ('pending','confirmed')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM psychologists p JOIN psychologist_services ps ON ps.psychologist_id=p.id JOIN services s ON s.id=ps.service_id
  WHERE p.id=NEW.psychologist_id AND ps.service_id=NEW.service_id AND p.is_available=1 AND s.is_active=1) THEN RAISE(ABORT,'service_or_psychologist_unavailable') END;
 SELECT CASE WHEN date(NEW.start_at,'+8 hours')<>date(NEW.end_at,'+8 hours') OR NOT EXISTS(SELECT 1 FROM working_hours h
  WHERE h.psychologist_id=NEW.psychologist_id AND h.is_active=1 AND h.weekday=CAST(strftime('%w',NEW.start_at,'+8 hours') AS INTEGER)
  AND h.start_time<=strftime('%H:%M',NEW.start_at,'+8 hours') AND h.end_time>=strftime('%H:%M',NEW.end_at,'+8 hours'))
  THEN RAISE(ABORT,'outside_working_hours') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM availability_exceptions a WHERE a.psychologist_id=NEW.psychologist_id AND a.start_at<NEW.end_at AND a.end_at>NEW.start_at)
  THEN RAISE(ABORT,'blocked_time') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM bookings b WHERE b.psychologist_id=NEW.psychologist_id AND b.id<>OLD.id AND b.status IN('pending','confirmed')
  AND (b.status='confirmed' OR b.hold_expires_at IS NULL OR b.hold_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  AND b.start_at<NEW.end_at AND b.end_at>NEW.start_at) THEN RAISE(ABORT,'booking_overlap') END;
END;
CREATE TRIGGER IF NOT EXISTS booking_event_insert AFTER INSERT ON bookings BEGIN
 INSERT INTO booking_events(booking_id,actor_id,event_type) VALUES(NEW.id,NEW.updated_by,CASE WHEN NEW.source='website' THEN 'website_requested' ELSE 'created' END);
 INSERT INTO notification_jobs(booking_id,recipient,type) SELECT NEW.id,NEW.booking_email,'booking_received' WHERE NEW.source='website' AND NEW.booking_email IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS booking_event_update AFTER UPDATE OF status,start_at,end_at,psychologist_id,service_id ON bookings
WHEN OLD.status<>NEW.status OR OLD.start_at<>NEW.start_at OR OLD.end_at<>NEW.end_at OR OLD.psychologist_id<>NEW.psychologist_id OR OLD.service_id<>NEW.service_id
BEGIN
 INSERT INTO booking_events(booking_id,actor_id,event_type) VALUES(NEW.id,NEW.updated_by,CASE WHEN OLD.status<>NEW.status THEN NEW.status ELSE 'rescheduled' END);
 UPDATE notification_jobs SET status='failed',error_message='Superseded' WHERE booking_id=NEW.id AND status='queued' AND (type='appointment_reminder' OR NEW.status='cancelled');
 INSERT INTO notification_jobs(booking_id,recipient,type)
  SELECT NEW.id,NEW.booking_email,CASE WHEN NEW.status='confirmed' THEN 'booking_confirmed' ELSE 'booking_cancelled' END
  WHERE NEW.booking_email IS NOT NULL AND NEW.status<>OLD.status AND NEW.status IN('confirmed','cancelled');
END;
CREATE TRIGGER IF NOT EXISTS exception_conflict BEFORE INSERT ON availability_exceptions
WHEN EXISTS(SELECT 1 FROM future_bookings b WHERE b.psychologist_id=NEW.psychologist_id AND b.start_at<NEW.end_at AND b.end_at>NEW.start_at)
BEGIN SELECT RAISE(ABORT,'exception_conflicts_with_booking'); END;
CREATE TRIGGER IF NOT EXISTS hours_overlap BEFORE INSERT ON working_hours WHEN NEW.is_active=1 AND EXISTS(SELECT 1 FROM working_hours h WHERE
 h.psychologist_id=NEW.psychologist_id AND h.weekday=NEW.weekday AND h.is_active=1 AND h.start_time<NEW.end_time AND h.end_time>NEW.start_time)
BEGIN SELECT RAISE(ABORT,'working_hours_overlap'); END;
CREATE TRIGGER IF NOT EXISTS disable_psychologist BEFORE UPDATE OF is_available ON psychologists WHEN OLD.is_available=1 AND NEW.is_available=0
AND EXISTS(SELECT 1 FROM future_bookings WHERE psychologist_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'future_bookings_exist'); END;
CREATE TRIGGER IF NOT EXISTS disable_service BEFORE UPDATE OF is_active ON services WHEN OLD.is_active=1 AND NEW.is_active=0
AND EXISTS(SELECT 1 FROM future_bookings WHERE service_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'future_bookings_exist'); END;
-- In-transaction guard rows; insert and remove in the SAME D1 batch as mutations.
CREATE TABLE IF NOT EXISTS mutation_guard(id TEXT PRIMARY KEY,actor_id TEXT REFERENCES profiles(id),actor_role TEXT,psychologist_id TEXT REFERENCES psychologists(id),guard_type TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS guard_active_staff BEFORE INSERT ON mutation_guard
WHEN NEW.guard_type='actor' AND NOT EXISTS(SELECT 1 FROM profiles WHERE id=NEW.actor_id AND is_active=1 AND role=NEW.actor_role)
BEGIN SELECT RAISE(ABORT,'staff_disabled'); END;
CREATE TRIGGER IF NOT EXISTS guard_schedule BEFORE INSERT ON mutation_guard WHEN NEW.guard_type='schedule' AND EXISTS(
 SELECT 1 FROM future_bookings b WHERE b.psychologist_id=NEW.psychologist_id AND (
 NOT EXISTS(SELECT 1 FROM psychologist_services ps WHERE ps.psychologist_id=b.psychologist_id AND ps.service_id=b.service_id)
 OR NOT EXISTS(SELECT 1 FROM working_hours h WHERE h.psychologist_id=b.psychologist_id AND h.is_active=1 AND
 h.weekday=CAST(strftime('%w',b.start_at,'+8 hours') AS INTEGER) AND h.start_time<=strftime('%H:%M',b.start_at,'+8 hours') AND h.end_time>=strftime('%H:%M',b.end_at,'+8 hours'))
 )) BEGIN SELECT RAISE(ABORT,'schedule_conflicts_with_booking'); END;


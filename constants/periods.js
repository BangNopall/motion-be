// Single source of truth for rapor periods and member-facing release times (2026 term).
const RAPOR_RANGES = {
	1: { start: "2026-01-01", end: "2026-05-30" },
	2: { start: "2026-05-31", end: "2026-09-08" },
	3: { start: "2026-09-09", end: "2026-12-31" },
	// Junior Staff farewell rapor: mentoring from 18 Oct up to farewell day.
	4: { start: "2026-10-18", end: "2026-12-17" },
};
const WHOLE_YEAR = { start: "2026-01-01", end: "2026-12-31" };

const getRaporDateRange = (turn) => ({ ...(RAPOR_RANGES[Number(turn)] || WHOLE_YEAR) });

const BEST_STAFF_RELEASE_AT = {
	3: "2026-11-23T19:30:00+07:00",
	4: "2026-12-17T19:30:00+07:00",
};
const FAREWELL_RELEASE_AT = "2026-12-17T19:30:00+07:00";
const RAPOR_TURN_3_RELEASE_AT = "2026-11-23T19:30:00+07:00";

// Junior Staff is jabatan 10 (supabase/migrations/20261216000000_junior_staff.sql).
const JUNIOR_STAFF_JABATAN_ID = 10;

const isReleased = (releaseAt) => !releaseAt || Date.now() >= Date.parse(releaseAt);

module.exports = {
	BEST_STAFF_RELEASE_AT,
	FAREWELL_RELEASE_AT,
	JUNIOR_STAFF_JABATAN_ID,
	RAPOR_TURN_3_RELEASE_AT,
	getRaporDateRange,
	isReleased,
};

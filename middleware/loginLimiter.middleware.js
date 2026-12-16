// shortcut: per-instance memory on Vercel, move to Upstash/Redis if abuse continues
const IP_MAX = 30;
const IP_WINDOW_MS = 60 * 1000;
const NIM_MAX_FAILED = 5;
const NIM_WINDOW_MS = 15 * 60 * 1000;
const MESSAGE = "Terlalu banyak percobaan login. Coba lagi nanti.";

const ipHits = new Map(); // ip -> { count, resetAt }
const nimFails = new Map(); // nim -> { count, resetAt }
let nextPruneAt = 0;

// Drop expired entries (at most once a minute) so the maps stay bounded.
const prune = (now) => {
	if (now < nextPruneAt) return;
	nextPruneAt = now + IP_WINDOW_MS;
	for (const map of [ipHits, nimFails]) {
		for (const [key, entry] of map) {
			if (entry.resetAt <= now) map.delete(key);
		}
	}
};

const live = (map, key, now) => {
	const entry = map.get(key);
	return entry && entry.resetAt > now ? entry : null;
};

const loginLimiter = (req, res, next) => {
	const now = Date.now();
	prune(now);

	const ipEntry = live(ipHits, req.ip, now) || { count: 0, resetAt: now + IP_WINDOW_MS };
	ipEntry.count += 1;
	ipHits.set(req.ip, ipEntry);

	const nim = String(req.body?.nim ?? "").trim();
	const blocked =
		ipEntry.count > IP_MAX || (nim && (live(nimFails, nim, now)?.count ?? 0) >= NIM_MAX_FAILED);
	if (blocked) {
		return res.status(429).json({ status: "error", message: MESSAGE });
	}

	res.on("finish", () => {
		if (!nim) return;
		if (res.statusCode === 200) return nimFails.delete(nim);
		if (res.statusCode !== 401) return;
		const entry = live(nimFails, nim, Date.now()) || { count: 0, resetAt: Date.now() + NIM_WINDOW_MS };
		entry.count += 1;
		nimFails.set(nim, entry);
	});
	return next();
};

module.exports = { loginLimiter };

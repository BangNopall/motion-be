-- Junior Staff farewell rapor moves from period 3 to its own period 4
-- (kegiatan 2026-10-18 .. 2026-12-17, see constants/periods.js).
update public.motion24_rapor r
set rapor_ke = 4
from public."motion24_anggotaBEM" a
where a.nim = r.nim
	and a.id_jabatan = 10
	and r.rapor_ke = 3;

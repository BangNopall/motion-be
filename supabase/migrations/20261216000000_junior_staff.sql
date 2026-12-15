-- Junior Staff: own jabatan (id 10, referenced by the frontends) with its own KPI set,
-- and Best Junior Staff stored as bestStaff phase 4.

insert into public.motion24_jabatan (id_jabatan, jabatan)
values (10, 'Junior Staff')
on conflict (id_jabatan) do nothing;

select setval(
	pg_get_serial_sequence('public.motion24_jabatan', 'id_jabatan'),
	greatest((select max(id_jabatan) from public.motion24_jabatan), 1)
);

do $$
declare
	v_learning integer;
	v_performance integer;
	v_personal integer;
	v_values integer;
begin
	if exists (select 1 from public.motion24_aspek where id_jabatan = 10) then
		return;
	end if;

	insert into public.motion24_aspek (aspek, id_jabatan) values ('Learning Agility', 10) returning id_aspek into v_learning;
	insert into public.motion24_aspek (aspek, id_jabatan) values ('Performance', 10) returning id_aspek into v_performance;
	insert into public.motion24_aspek (aspek, id_jabatan) values ('Personal Skills', 10) returning id_aspek into v_personal;
	insert into public.motion24_aspek (aspek, id_jabatan) values ('Cabinet Values', 10) returning id_aspek into v_values;

	insert into public."motion24_detailAspek" (id_aspek, sub_aspek, deskripsi) values
	(v_learning, 'Learning Agility', 'Menunjukkan kemampuan untuk belajar dan beradaptasi dalam lingkungan SGE FILKOM melalui keterbukaan terhadap arahan dan evaluasi, inisiatif dalam mengembangkan kompetensi diri, serta komitmen dalam menjalankan setiap tanggung jawab yang diberikan.'),
	(v_performance, 'Integrity', 'Berfokus pada optimalisasi kontribusi melalui keterlibatan aktif, penyelesaian tanggung jawab yang diberikan secara efektif, serta konsistensi dalam menerapkan nilai-nilai organisasi selama proses pengembangan diri di SGE FILKOM.'),
	(v_personal, 'Professionalism', 'Mampu berkoordinasi secara efektif dalam tim melalui pendekatan pemecahan masalah yang objektif dan rasional, serta menunjukkan kedisiplinan dalam manajemen waktu dan penentuan skala prioritas guna mencapai tujuan bersama dan membangun sikap profesional yang berintegritas.');

	-- Cabinet Values are identical to Staff (id_jabatan 1).
	insert into public."motion24_detailAspek" (id_aspek, sub_aspek, deskripsi)
	select v_values, d.sub_aspek, d.deskripsi
	from public."motion24_detailAspek" d
	join public.motion24_aspek a on a.id_aspek = d.id_aspek
	where a.id_jabatan = 1 and a.aspek = 'Cabinet Values'
	order by d.id_subaspek;
end $$;

alter table public."motion24_bestStaff"
	drop constraint if exists "motion24_bestStaff_phase_check";

alter table public."motion24_bestStaff"
	add constraint "motion24_bestStaff_phase_check" check (phase between 1 and 4);

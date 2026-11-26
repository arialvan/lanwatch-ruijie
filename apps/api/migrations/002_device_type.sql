-- Jenis perangkat yang dipilih admin (ROUTER, CCTV, PC, ...). Kosong = otomatis.
alter table devices add column type_override text;

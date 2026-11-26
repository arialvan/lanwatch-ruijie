-- Perangkat di LAN (kunci = MAC).
create table devices (
  mac         text primary key,              -- huruf kecil, pemisah ':'
  ip          inet,
  name        text,                          -- nama dari router (net_tml_list)
  hostname    text,                          -- hostname DHCP
  alias       text,                          -- nama yang diberi admin (mis. "Laptop Keuangan - Budi")
  type        text,                          -- PC / MOBILE / PRINTER / ...
  vendor      text,
  router      text,                          -- perangkat Ruijie yang dilewati (dev_name)
  port        text,                          -- port LAN gateway
  intf        text,                          -- interface/VLAN (br-lan_21 ...)
  online      boolean not null default false,
  online_since timestamptz,
  known       boolean not null default false, -- ditandai dikenal oleh admin
  note        text,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index devices_ip_idx on devices (ip);

-- Total harian per IP (penghitung harian router + koreksi reset).
create table ip_day (
  day        date not null,
  ip         inet not null,
  mac        text,
  up_base    bigint not null default 0,
  down_base  bigint not null default 0,
  up_last    bigint not null default 0,
  down_last  bigint not null default 0,
  online_sec bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, ip)
);

-- Total harian per IP x aplikasi.
create table ip_app_day (
  day        date not null,
  ip         inet not null,
  app        text not null,
  up_base    bigint not null default 0,
  down_base  bigint not null default 0,
  up_last    bigint not null default 0,
  down_last  bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, ip, app)
);
create index ip_app_day_app_idx on ip_app_day (day, app);

create table app_groups (
  app   text primary key,
  grp   text not null
);

-- Laju trafik total LAN per menit (untuk grafik).
create table traffic_minute (
  ts       timestamptz primary key,
  up_bps   bigint not null,   -- bit/detik (satuan realtime router)
  down_bps bigint not null,
  online   int not null
);

-- Log URL/domain dari router (aktif bila fitur "URL log" router dinyalakan).
create table url_log (
  id    bigserial primary key,
  ts    timestamptz not null,
  ip    inet,
  host  text not null,
  url   text,
  threat text
);
create unique index url_log_uniq on url_log (ts, ip, host);
create index url_log_ip_idx on url_log (ip, ts desc);

create table alerts (
  id        bigserial primary key,
  key       text not null,                 -- kunci dedupe
  type      text not null,                 -- new_device | upload | cloud_upload | ratio | sessions | threat
  severity  text not null,                 -- info | warning | critical
  ip        inet,
  mac       text,
  summary   text not null,
  detail    jsonb not null default '{}',
  count     int not null default 1,
  status    text not null default 'open',  -- open | ack
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now()
);
create unique index alerts_key_uniq on alerts (key);
create index alerts_last_idx on alerts (last_at desc);

-- Jejak audit tindakan admin (blokir/pulihkan).
create table actions (
  id      bigserial primary key,
  ts      timestamptz not null default now(),
  actor   text not null,
  action  text not null,                   -- block_device | unblock_device | block_ip | unblock_ip | ...
  target  text not null,
  reason  text,
  ok      boolean not null,
  error   text
);

create table settings (
  key   text primary key,
  value jsonb not null
);

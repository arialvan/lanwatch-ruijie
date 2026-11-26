-- Banyak router Ruijie Reyee: kredensial terenkripsi + kemampuan hasil deteksi.
create table routers (
  id            serial primary key,
  name          text not null,
  host          text not null unique,          -- mis. http://192.168.110.1
  username      text not null default 'admin',
  password_enc  text not null,                 -- AES-256-GCM (lib/secret.ts)
  model         text,
  product_type  text,                          -- egw (gateway) | ehr | ap | esw | ...
  os_version    text,
  forward_mode  text,                          -- ROUTER | AP | BRIDGE ...
  caps          jsonb not null default '{}',   -- {clients, users, flow, apps, acl, urllog, ...}
  enabled       boolean not null default true,
  last_ok_at    timestamptz,
  last_error    text,
  created_at    timestamptz not null default now()
);

-- Informasi tambahan dari AP / user_list.
alter table devices
  add column router_id int references routers(id) on delete set null,  -- gateway yang dilewati
  add column ap_id     int references routers(id) on delete set null,  -- AP Ruijie tempat device tersambung
  add column ap_name   text,
  add column ssid      text,
  add column band      text,
  add column rssi      int,
  add column conn      text;                                           -- wire | wireless

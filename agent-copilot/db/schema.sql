-- Schema for the demo.
-- Left out on purpose: RLS, mailbox sync tables, worker tables. They arrive with the steps that need them.

create table demo_state (
  id    boolean primary key default true check (id),
  today date not null
);

create table members (
  id    uuid primary key default gen_random_uuid(),
  key   text not null unique,          -- demo identity switcher; replaced by Google sign-in later
  name  text not null,
  email text not null unique,
  role  text not null check (role in ('lead','agent','assistant')),
  style text not null default ''       -- how this person writes, used for their reply drafts
);

create table contacts (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  organization text,
  email        text unique
);

create table deals (
  id                   uuid primary key default gen_random_uuid(),
  side                 text not null check (side in ('buyer','seller')),
  stage                text not null
                       check (stage in ('active_search','listed','under_contract','closed','cancelled')),
  property_address     text,
  owner_member_id      uuid not null references members(id),
  purchase_price_cents bigint check (purchase_price_cents > 0),
  acceptance_date      date,
  updated_at           timestamptz not null default now()
);

create table deal_members (
  deal_id   uuid not null references deals(id) on delete cascade,
  member_id uuid not null references members(id),
  primary key (deal_id, member_id)
);

create table deal_parties (
  deal_id    uuid not null references deals(id) on delete cascade,
  contact_id uuid not null references contacts(id),
  role       text not null check (role in
             ('client','lender','escrow','title','other_agent','inspector','other')),
  primary key (deal_id, contact_id, role)
);

create table documents (
  id               uuid primary key default gen_random_uuid(),
  deal_id          uuid not null references deals(id),
  kind             text not null default 'unknown' check (kind in
                   ('purchase_agreement','counter_offer','addendum','other','unknown')),
  filename         text not null,
  sha256           text not null,
  page_count       integer,
  uploaded_by      uuid not null references members(id),
  status           text not null default 'extracting' check (status in
                   ('extracting','needs_review','activated','failed')),
  unreadable_pages integer[] not null default '{}',
  error_code       text,
  extraction_started_at timestamptz not null default now(),
  activated_at     timestamptz,
  created_at       timestamptz not null default now(),
  unique (deal_id, sha256)
);

-- A conversation without a deal is visible only to the members whose mailbox it is in.
create table conversations (
  id                 uuid primary key default gen_random_uuid(),
  deal_id            uuid references deals(id),
  suggested_deal_id  uuid references deals(id),
  member_ids         uuid[] not null,
  subject            text not null,
  needs_reply        boolean not null default false,
  is_urgent          boolean not null default false,
  assignee_member_id uuid not null references members(id),
  triage_status      text not null default 'pending' check (triage_status in ('pending','done','failed')),
  triage_started_at  timestamptz not null default now(),
  error_code         text,
  last_email_at      timestamptz not null
);

create table emails (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction       text not null check (direction in ('inbound','outbound')),
  from_name       text not null,
  from_email      text not null,
  to_email        text not null,
  sent_at         timestamptz not null,
  body_text       text not null
);
create index on emails (conversation_id, sent_at);

create table milestones (
  id           uuid primary key default gen_random_uuid(),
  deal_id      uuid not null references deals(id) on delete cascade,
  kind         text not null,
  label        text not null,
  due_date     date,
  rule         jsonb,
  status       text not null default 'pending' check (status in ('pending','done','waived')),
  completed_on date,
  source       text not null,
  confirmed_by uuid not null references members(id),   -- nothing exists without a person confirming it
  updated_at   timestamptz not null default now(),
  check (status <> 'done' or completed_on is not null)
);
create unique index milestones_kind on milestones (deal_id, kind) where kind <> 'custom';
create index on milestones (due_date) where status = 'pending';

create table proposals (
  id             uuid primary key default gen_random_uuid(),
  position       integer not null,
  deal_id        uuid not null references deals(id) on delete cascade,
  document_id    uuid references documents(id) on delete cascade,
  email_id       uuid references emails(id) on delete cascade,
  target         text not null check (target in ('deal_field','milestone','party')),
  target_key     text not null,
  label          text not null,
  value          jsonb not null,
  previous_value jsonb,
  calculation    text,
  quote          text not null,
  page           integer,
  quote_verified boolean not null default false,
  status         text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  decided_value  jsonb,
  decided_by     uuid references members(id),
  decided_at     timestamptz,
  check (num_nonnulls(document_id, email_id) = 1),
  check (status = 'pending' or decided_by is not null),
  check (status <> 'confirmed' or decided_value is not null)
);
create index on proposals (document_id);
create index on proposals (email_id);

create table outbound_messages (
  id                uuid primary key default gen_random_uuid(),
  deal_id           uuid not null references deals(id),
  conversation_id   uuid not null references conversations(id) on delete cascade,
  author_member_id  uuid not null references members(id),
  to_email          text not null,
  subject           text not null,
  ai_segments       jsonb,                          -- what the AI wrote, before any edit
  facts             jsonb not null default '[]',    -- the confirmed facts used in the draft
  facts_seen        text not null default '',       -- everything known when it was written; used to notice changes
  body              text not null default '',
  open_placeholders text[] not null default '{}',
  no_draft_reason   text,
  status            text not null default 'generating' check (status in ('generating','ready','failed','sent','skipped')),
  error_code        text,
  approved_by       uuid references members(id),
  sent_at           timestamptz,
  version           integer not null default 1,
  created_at        timestamptz not null default now(),
  -- The last safeguard for "nothing goes out without a person": these hold even if the code above has a bug.
  constraint human_approved check (status <> 'sent' or (approved_by is not null and sent_at is not null)),
  constraint no_placeholder_sent check (status <> 'sent' or cardinality(open_placeholders) = 0)
);
create unique index one_open_reply on outbound_messages (conversation_id) where status in ('generating','ready','failed');

create table audit_log (
  id              bigint generated always as identity primary key,
  actor_member_id uuid references members(id),
  action          text not null,
  entity_type     text not null,
  entity_id       uuid not null,
  detail          jsonb not null default '{}',
  created_at      timestamptz not null default now()
);

create table ai_runs (
  id             bigint generated always as identity primary key,
  task           text not null,
  model          text not null,
  prompt_version text not null,
  input_tokens   integer not null,
  output_tokens  integer not null,
  latency_ms     integer not null,
  outcome        text not null,
  created_at     timestamptz not null default now()
);

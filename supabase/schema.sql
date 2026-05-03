-- ═══════════════════════════════════════════════════════
-- HYPERTENSION MANAGEMENT TOOL — SUPABASE SCHEMA
-- Run this SQL in Supabase SQL Editor
-- ═══════════════════════════════════════════════════════

-- Enable UUID generation
create extension if not exists "uuid-ossp";

-- ─── Encounters table (one row per tool usage) ───
create table encounters (
  id uuid primary key default uuid_generate_v4(),
  created_at timestamptz default now(),
  module text not null check (module in ('initial', 'titration')),
  country text not null check (country in ('ca', 'us')),
  
  -- Patient demographics
  sex text,
  age_range text,
  bmi numeric(4,1),
  smoking text check (smoking in ('current', 'ex', 'never')),
  pregnant text,
  desires_pregnancy text,
  
  -- Comorbidities (stored as JSONB for flexibility)
  comorbidities jsonb default '{}',
  high_cvd_risk boolean default false,
  cvd_risk_score numeric(5,1),
  
  -- Blood pressure
  bp_method text,
  sbp integer,
  dbp integer,
  diagnosis text,
  out_of_office_arranged text, -- 'hbpm' or 'abpm' or null
  
  -- Labs
  egfr integer,
  potassium numeric(3,1),
  acr numeric(8,1),
  
  -- Secondary HTN
  secondary_checks jsonb default '{}',
  secondary_alerts jsonb default '[]',
  workup_planned jsonb default '[]',
  
  -- Treatment
  treatment_decision text,
  needs_pharmacotherapy boolean default false,
  selected_medications jsonb default '[]',
  
  -- Titration-specific (Module B)
  current_medications jsonb default '[]',
  adherence text,
  side_effects jsonb default '[]',
  at_target boolean,
  titration_step text,
  
  -- Outputs
  clinical_note text,
  follow_up_weeks text
);

-- ─── Index for querying ───
create index idx_encounters_created on encounters (created_at desc);
create index idx_encounters_module on encounters (module);

-- ─── Row Level Security ───
-- For now, allow all inserts (tool is anonymous)
-- You can add authentication later
alter table encounters enable row level security;

create policy "Allow anonymous inserts" on encounters
  for insert with check (true);

create policy "Allow anonymous selects" on encounters
  for select using (true);

-- ─── Optional: View for recent encounters ───
create or replace view recent_encounters as
  select 
    id,
    created_at,
    module,
    country,
    sex,
    age_range,
    sbp,
    dbp,
    diagnosis,
    treatment_decision,
    selected_medications,
    follow_up_weeks
  from encounters
  order by created_at desc
  limit 100;

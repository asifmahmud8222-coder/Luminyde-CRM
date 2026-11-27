-- Apply this migration before the default-stage and policy migration.
alter type public.lead_stage add value if not exists 'Created' before 'Prospects';

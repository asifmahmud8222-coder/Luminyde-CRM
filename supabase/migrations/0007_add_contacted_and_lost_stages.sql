-- Add Contacted and Lost stages to the lead_stage enum.
alter type public.lead_stage add value if not exists 'Contacted' after 'Prospects';
alter type public.lead_stage add value if not exists 'Lost' after 'Won';

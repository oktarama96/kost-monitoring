-- Run each statement outside a transaction after migrate.sql.
CREATE INDEX CONCURRENTLY IF NOT EXISTS rooms_kost_name_idx ON public.rooms (kost_id, room_name, id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS tenants_room_stay_idx ON public.tenants (room_id, check_out_date, check_in_date DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS bills_period_room_idx ON public.bills (year, month, room_id);

-- HIT or SKIP?: only admins may open a test room (TEST ONLY questions).
-- Regular rooms stay open to every active dashboard employee; nothing else in
-- hos_rpc changes. Same guarded in-place pattern as the Inspiration migration
-- 20261109234404: refuse to apply if the deployed definition is not the
-- expected one, instead of silently overwriting it.
DO $migration$
DECLARE
  definition text;
  old_expression text := $old$  if (select count(*) from public.hos_rooms where owner_id=p_actor and created_at>now()-interval '1 hour')>=20 then raise exception 'rate_limited'; end if;$old$;
  new_expression text := $new$  if (select count(*) from public.hos_rooms where owner_id=p_actor and created_at>now()-interval '1 hour')>=20 then raise exception 'rate_limited'; end if;
  -- Test rooms are for admins only (enforced here, not only in the UI).
  if coalesce((p_payload->>'test_mode')::boolean,false) and staff.role<>'admin' then raise exception 'forbidden'; end if;$new$;
BEGIN
  SELECT pg_get_functiondef('public.hos_rpc(text,uuid,text,jsonb)'::regprocedure) INTO definition;
  IF definition IS NULL OR position(old_expression IN definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected hos_rpc definition; migration not applied';
  END IF;
  IF position('Test rooms are for admins only' IN definition) > 0 THEN
    RETURN; -- already applied
  END IF;
  EXECUTE replace(definition, old_expression, new_expression);
END
$migration$;
-- create or replace keeps existing grants; restate them explicitly anyway.
revoke all on function public.hos_rpc(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hos_rpc(text,uuid,text,jsonb) to service_role;

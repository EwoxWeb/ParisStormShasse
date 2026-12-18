-- =====================================================================
-- Migration v21 : rendre le motif des ajustements de points facultatif
-- À lancer UNE SEULE FOIS (après la v20).
-- =====================================================================

begin;

create or replace function public.admin_adjust_player_points(
  p_twitch_name text,
  p_delta integer,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(p_twitch_name), '');
  v_reason text := nullif(btrim(p_reason), '');
  v_user_id uuid;
  v_avatar text;
begin
  if not (select public.is_admin()) then raise exception 'ADMIN_REQUIS'; end if;
  if v_name is null or char_length(v_name) > 25 then raise exception 'PSEUDO_INVALIDE'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'AJUSTEMENT_INVALIDE'; end if;
  if v_reason is not null and (char_length(v_reason) < 2 or char_length(v_reason) > 500) then
    raise exception 'MOTIF_INVALIDE';
  end if;

  select h.user_id, h.twitch_avatar into v_user_id, v_avatar
  from public.point_history h
  where lower(h.twitch_name) = lower(v_name) and h.user_id is not null
  order by h.created_at desc limit 1;
  if v_user_id is null then
    select b.user_id, b.twitch_avatar into v_user_id, v_avatar
    from public.bets b
    where lower(b.twitch_name) = lower(v_name) and b.user_id is not null
    order by b.created_at desc limit 1;
  end if;

  insert into public.point_history
    (event_type, user_id, twitch_name, twitch_avatar, points, reason)
  values ('adjustment', v_user_id, v_name, v_avatar, p_delta, v_reason);
end;
$$;

revoke execute on function public.admin_adjust_player_points(text, integer, text) from public, anon;
grant execute on function public.admin_adjust_player_points(text, integer, text) to authenticated;

commit;

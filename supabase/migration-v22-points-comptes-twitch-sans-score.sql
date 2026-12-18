-- =====================================================================
-- Migration v22 : associer les ajouts de points aux comptes Twitch connectés
-- À lancer UNE SEULE FOIS (après la v21).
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
  v_account_name text;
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
  if v_user_id is null then
    select i.user_id,
           coalesce(i.identity_data->>'preferred_username', i.identity_data->>'user_name',
                    i.identity_data->>'name', i.identity_data->>'nickname',
                    i.identity_data->>'slug', i.identity_data->>'full_name'),
           case
             when coalesce(i.identity_data->>'avatar_url', i.identity_data->>'picture')
                  ~ '^https://static-cdn\.jtvnw\.net/'
             then coalesce(i.identity_data->>'avatar_url', i.identity_data->>'picture')
           end
    into v_user_id, v_account_name, v_avatar
    from auth.identities i
    where i.provider = 'twitch'
      and lower(coalesce(i.identity_data->>'preferred_username', i.identity_data->>'user_name',
                         i.identity_data->>'name', i.identity_data->>'nickname',
                         i.identity_data->>'slug', i.identity_data->>'full_name')) = lower(v_name)
    order by i.created_at desc
    limit 1;
    if v_user_id is not null then v_name := v_account_name; end if;
  end if;

  insert into public.point_history
    (event_type, user_id, twitch_name, twitch_avatar, points, reason)
  values ('adjustment', v_user_id, v_name, v_avatar, p_delta, v_reason);
end;
$$;

revoke execute on function public.admin_adjust_player_points(text, integer, text) from public, anon;
grant execute on function public.admin_adjust_player_points(text, integer, text) to authenticated;

commit;

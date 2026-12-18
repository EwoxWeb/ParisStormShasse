-- =====================================================================
-- Migration v18 : méthode de shasse et points bonus selon la méthode
-- À lancer UNE SEULE FOIS (après la v17).
-- =====================================================================

begin;

alter table public.hunts
  add column method text
  check (method in ('hordes', 'sos', 'fishing_chain', 'reset_random', 'masuda', 'expeditions', 'friend_safari', 'navidex'));

alter table public.point_history
  add column hunt_method text;

alter table public.hunt_points_archive
  add column hunt_method text;

alter table public.hunt_points_archive
  drop constraint if exists hunt_points_archive_points_check;

alter table public.hunt_points_archive
  add constraint hunt_points_archive_points_check check (points between 1 and 10);

update public.site_content
set leaderboard_content = jsonb_set(
  leaderboard_content,
  '{sections}',
  (
    select jsonb_agg(
      case when jsonb_typeof(section->'items') = 'array' then
        jsonb_set(
          section,
          '{items}',
          coalesce((
            select jsonb_agg(
              case when item = '"Nombre pile = 5 points"'::jsonb
                then '"Nombre pile = points selon la méthode de shasse."'::jsonb
                else item end
              order by item_order
            )
            from jsonb_array_elements(section->'items') with ordinality as section_items(item, item_order)
          ), '[]'::jsonb)
        )
        else section
      end
      order by section_order
    )
    from jsonb_array_elements(leaderboard_content->'sections') with ordinality as sections(section, section_order)
  ),
  false
)
where id = 1
  and jsonb_typeof(leaderboard_content->'sections') = 'array'
  and case
    when jsonb_typeof(leaderboard_content->'sections') = 'array'
      then jsonb_array_length(leaderboard_content->'sections') > 0
    else false
  end;

create or replace function public.archive_hunt_points_before_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.result is null or old.result_at is null
     or old.result_at < '2026-11-22T17:03:13.148Z'::timestamptz then
    return old;
  end if;

  with best_bets as (
    select user_id, manual_player_id, twitch_name, twitch_avatar, guess, created_at
    from (
      select b.*,
        row_number() over (
          partition by coalesce(b.user_id::text, 'm:' || b.manual_player_id::text)
          order by abs(b.guess - old.result), b.created_at
        ) as bet_pick
      from public.bets b
      where b.hunt_id = old.id
    ) ranked_bets
    where bet_pick = 1
  ),
  standings as (
    select *,
      row_number() over (order by abs(guess - old.result), created_at) as player_rank
    from best_bets
  )
  insert into public.hunt_points_archive
    (hunt_id, player_key, user_id, twitch_name, twitch_avatar, hunt_method, points)
  select old.id,
    coalesce(user_id::text, 'm:' || manual_player_id::text),
    user_id,
    twitch_name,
    twitch_avatar,
    old.method,
    case when guess = old.result then
           case old.method
             when 'hordes' then 7
             when 'sos' then 6
             when 'fishing_chain' then 5
             when 'reset_random' then 10
             when 'masuda' then 7
             when 'expeditions' then 5
             when 'friend_safari' then 7
             when 'navidex' then 8
             else 5
           end
         when player_rank = 1 then 3
         when player_rank = 2 then 2
         when player_rank = 3 then 1
         else 0 end
  from standings
  where guess = old.result or player_rank <= 3
  on conflict (hunt_id, player_key) do nothing;

  return old;
end;
$$;

create or replace function public.record_hunt_point_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_settlement_id uuid;
begin
  if tg_op = 'UPDATE' and old.status = 'finished' and old.result is not null then
    if new.status <> 'finished' or new.result is distinct from old.result then
      insert into public.point_history
        (event_key, settlement_id, event_type, hunt_id, hunt_title, platform, user_id,
         twitch_name, twitch_avatar, guesses, winning_result, hunt_method, points, reason, created_at)
      select 'reversal:' || gen_random_uuid()::text, h.settlement_id, 'reversal',
        old.id, old.title, old.platform, h.user_id, h.twitch_name, h.twitch_avatar,
        h.guesses, old.result, h.hunt_method, -h.points,
        'Résultat annulé ou modifié par le streamer', now()
      from public.point_history h
      where h.event_type = 'hunt' and h.hunt_id = old.id
        and h.settlement_id is not null
        and not exists (
          select 1 from public.point_history r
          where r.event_type = 'reversal' and r.settlement_id = h.settlement_id
        );
      if new.status <> 'finished' or new.result is null then return new; end if;
    else
      if exists (
        select 1 from public.point_history h
        where h.event_type = 'hunt' and h.hunt_id = new.id
          and h.settlement_id is not null
          and not exists (
            select 1 from public.point_history r
            where r.event_type = 'reversal' and r.settlement_id = h.settlement_id
          )
      ) then
        update public.point_history h
        set hunt_title = new.title, platform = new.platform
        where h.event_type = 'hunt' and h.hunt_id = new.id
          and h.settlement_id is not null
          and not exists (
            select 1 from public.point_history r
            where r.event_type = 'reversal' and r.settlement_id = h.settlement_id
          );
        return new;
      end if;
    end if;
  end if;

  if new.status <> 'finished' or new.result is null or new.result_at is null
     or new.result_at < '2026-11-22T17:03:13.148Z'::timestamptz then
    return new;
  end if;

  v_settlement_id := gen_random_uuid();
  with ranked_bets as (
    select b.*,
      array_agg(b.guess) over (
        partition by coalesce(b.user_id::text, 'm:' || b.manual_player_id::text)
        order by b.slot rows between unbounded preceding and unbounded following
      ) as guesses,
      row_number() over (
        partition by coalesce(b.user_id::text, 'm:' || b.manual_player_id::text)
        order by abs(b.guess - new.result), b.created_at
      ) as bet_pick
    from public.bets b
    where b.hunt_id = new.id
  ),
  best_bets as (
    select * from ranked_bets where bet_pick = 1
  ),
  standings as (
    select *,
      row_number() over (order by abs(guess - new.result), created_at) as player_rank
    from best_bets
  )
  insert into public.point_history
    (event_key, settlement_id, event_type, hunt_id, hunt_title, platform, user_id, twitch_name,
     twitch_avatar, guesses, winning_result, hunt_method, points, created_at)
  select 'hunt:' || v_settlement_id::text || ':' || coalesce(user_id::text, 'm:' || manual_player_id::text),
    v_settlement_id,
    'hunt', new.id, new.title, new.platform, user_id, twitch_name,
    twitch_avatar, guesses, new.result, new.method,
    case when guess = new.result then
           case new.method
             when 'hordes' then 7
             when 'sos' then 6
             when 'fishing_chain' then 5
             when 'reset_random' then 10
             when 'masuda' then 7
             when 'expeditions' then 5
             when 'friend_safari' then 7
             when 'navidex' then 8
             else 5
           end
         when player_rank = 1 then 3
         when player_rank = 2 then 2
         when player_rank = 3 then 1
         else 0 end,
    new.result_at
  from standings
  where guess = new.result or player_rank <= 3;

  return new;
end;
$$;

commit;

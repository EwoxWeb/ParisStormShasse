-- =====================================================================
--  Paris Shiny — schéma complet (INSTALLATION NEUVE uniquement)
--  Une chasse = une console (Switch ou 3DS), 2 paris max par compte et par chasse.
--  Si ta base existe déjà, utilise les fichiers migration-*.sql à la place.
--  Installation neuve : lance ce fichier, PUIS migration-v6-securite.sql, PUIS migration-v7-joueurs-manuels.sql.
-- =====================================================================

create table public.hunts (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 80),
  pokemon     text check (char_length(pokemon) <= 40),
  method      text check (method in ('hordes', 'sos', 'fishing_chain', 'reset_random', 'masuda', 'expeditions', 'friend_safari', 'navidex')),
  platform    text not null check (platform in ('switch', '3ds')),
  status      text not null default 'open' check (status in ('open', 'closed', 'finished')),
  closes_at   timestamptz,
  result      integer check (result > 0),
  result_at   timestamptz,
  created_at  timestamptz not null default now(),
  check (status <> 'finished' or result is not null)
);

create or replace function public.set_hunt_result_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'finished' and new.result is not null then
    if tg_op = 'INSERT' then
      new.result_at := now();
    elsif old.status <> 'finished' or old.result is distinct from new.result then
      new.result_at := now();
    else
      new.result_at := old.result_at;
    end if;
  else
    new.result_at := null;
  end if;
  return new;
end;
$$;

create trigger hunts_set_result_at before insert or update on public.hunts
  for each row execute function public.set_hunt_result_at();

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.bets (
  id            uuid primary key default gen_random_uuid(),
  hunt_id       uuid not null references public.hunts (id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  twitch_name   text not null default '',
  twitch_avatar text,
  slot          smallint not null check (slot in (1, 2)),
  guess         integer not null check (guess between 1 and 10000000),
  created_at    timestamptz not null default now(),
  unique (hunt_id, user_id, slot),
  unique (hunt_id, user_id, guess)
);
create index bets_hunt_idx on public.bets (hunt_id);

-- Pseudo Twitch lu côté serveur + limite de 2 paris + pas deux fois le même nombre
create or replace function public.set_bet_identity()
returns trigger language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  new.user_id := auth.uid();
  select count(*) into n from public.bets where hunt_id = new.hunt_id and user_id = new.user_id;
  if n >= 2 then raise exception 'LIMITE_2_PARIS'; end if;
  if exists (select 1 from public.bets
             where hunt_id = new.hunt_id and user_id = new.user_id and guess = new.guess) then
    raise exception 'PARI_DEJA_JOUE';
  end if;
  new.slot := case when exists (select 1 from public.bets
                                where hunt_id = new.hunt_id and user_id = new.user_id and slot = 1)
                   then 2 else 1 end;
  select coalesce(u.raw_user_meta_data->>'preferred_username',
                  u.raw_user_meta_data->>'user_name',
                  u.raw_user_meta_data->>'name', 'inconnu'),
         coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture')
  into new.twitch_name, new.twitch_avatar
  from auth.users u where u.id = new.user_id;
  return new;
end;
$$;

create trigger bets_set_identity before insert on public.bets
  for each row execute function public.set_bet_identity();

create table public.hunt_points_archive (
  hunt_id       uuid not null,
  player_key    text not null,
  user_id       uuid,
  twitch_name   text not null,
  twitch_avatar text,
  hunt_method   text,
  points        integer not null check (points between 1 and 10),
  archived_at   timestamptz not null default now(),
  primary key (hunt_id, player_key)
);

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
      dense_rank() over (
        partition by (guess = old.result)
        order by abs(guess - old.result)
      ) as player_rank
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

create trigger hunts_archive_points_before_delete
  before delete on public.hunts
  for each row execute function public.archive_hunt_points_before_delete();

create table public.point_history (
  id              uuid primary key default gen_random_uuid(),
  event_key       text unique,
  settlement_id   uuid,
  event_type      text not null check (event_type in ('hunt', 'adjustment', 'legacy', 'reversal')),
  hunt_id         uuid,
  hunt_title      text,
  platform        text,
  user_id         uuid,
  twitch_name     text not null,
  twitch_avatar   text,
  hunt_method     text,
  guesses         integer[] not null default '{}',
  winning_result  integer,
  points          integer not null check (points <> 0),
  reason          text,
  created_at      timestamptz not null default now()
);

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
        h.guesses, old.result, h.hunt_method, -h.points, 'Résultat annulé ou modifié par le streamer', now()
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
      dense_rank() over (
        partition by (guess = new.result)
        order by abs(guess - new.result)
      ) as player_rank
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

create trigger hunts_record_point_history
  after insert or update on public.hunts
  for each row execute function public.record_hunt_point_history();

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

create or replace function public.place_two_bets(p_hunt uuid, p_guess1 integer, p_guess2 integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'COMPTE_TWITCH_REQUIS'; end if;
  if p_guess1 is null or p_guess2 is null
     or p_guess1 not between 1 and 10000000
     or p_guess2 not between 1 and 10000000 then
    raise exception 'NOMBRES_INVALIDES';
  end if;
  if p_guess1 = p_guess2 then raise exception 'PARI_DEJA_JOUE'; end if;

  insert into public.bets (hunt_id, guess) values (p_hunt, p_guess1);
  insert into public.bets (hunt_id, guess) values (p_hunt, p_guess2);
end;
$$;
revoke execute on function public.place_two_bets(uuid, integer, integer) from public, anon;
grant execute on function public.place_two_bets(uuid, integer, integer) to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create table public.site_content (
  id          smallint primary key default 1 check (id = 1),
  rules       jsonb not null check (jsonb_typeof(rules) = 'object'),
  leaderboard jsonb not null check (jsonb_typeof(leaderboard) = 'array'),
  leaderboard_content jsonb not null check (jsonb_typeof(leaderboard_content) = 'object')
);

insert into public.site_content (id, rules, leaderboard, leaderboard_content) values (
  1,
  '{
    "title": "Fonctionnement des paris chez NovaStorm",
    "sections": [
      {"title": "", "paragraphs": [{"text": "Je shasse presque toujours avec 2 consoles différentes (Switch à gauche et DS/3DS à droite). Tu peux donc parier 2 chiffres pour chacune de mes deux shasses et ce n’importe quand.", "highlight": false, "lead": ""}], "items": [], "listStyle": "none"},
      {"title": "Comment parier ?", "paragraphs": [
        {"text": "Pour parier, il te suffit d’écrire “!sw” pour la shasse en cours sur Switch ou bien “!ds” pour celle sur 3DS/DS.", "highlight": false, "lead": ""},
        {"text": "Le bot va alors te répondre en te donnant un lien. Clique dessus : tu vas atterrir sur un formulaire dans lequel tu devras entrer ton pseudo Twitch, ainsi que les deux chiffres sur lesquels tu paries. Tu peux mettre n’importe quels chiffres mais choisis bien ! Tu ne pourras plus les modifier après. Clique sur “Valider mon pari” et voilà ! Ton pari est enregistré !", "highlight": false, "lead": ""},
        {"text": "Il m’arrive parfois de shasser avec un ami, Foxier. Tu pourras également parier sur ses shasses avec la commande “!fx”.", "highlight": false, "lead": "Nouveauté : "}
      ], "items": [], "listStyle": "none"},
      {"title": "Mais… à quoi ça sert ?", "paragraphs": [{"text": "Bon déjà… pour le fun ! Et puis tu peux aussi gagner des récompenses qui en valent la peine ! Pour les voir, écris “!top” dans le chat.", "highlight": false, "lead": ""}], "items": [], "listStyle": "none"}
    ],
    "linkPrefix": "Ou clique ",
    "linkText": "ici",
    "linkSuffix": ".",
    "rewardsUrl": "https://ewoxweb.github.io/ParisStormShasse/#classement",
    "footer": "Les résultats de chaque pari seront toujours affichés en live. Si tu as des questions, le chat du live est fait pour ça !"
  }'::jsonb,
  '[
    {"name": "Finity", "points": 10},
    {"name": "Dylho", "points": 9},
    {"name": "Pokemaz", "points": 5},
    {"name": "Ewox", "points": 2}
  ]'::jsonb,
  '{
    "title": "Classement des paris — Saison 2",
    "sections": [
      {"title": "", "paragraphs": [
        {"text": "Voici le classement des paris, soyez le premier à atteindre 35 points pour mettre fin à la Saison 2 !", "highlight": false, "lead": ""},
        {"text": "Désormais il m’arrivera de shasser avec un ami (Foxier), vous pouvez également parier sur ses shasses.", "highlight": true, "lead": "NOUVEAU : "}
      ], "items": [], "listStyle": "none"},
      {"title": "Récompenses pour les 6 premiers", "paragraphs": [], "items": [
        "Un grade VIP à vie sur la chaîne.",
        "Un sub offert (1 mois).",
        "Gagne ta place dans le prochain Battle Royal (avec Foxier, moi et quelqu’un tiré au sort).",
        "Choisis un jeu/fan game Pokémon que je ferai en stream (seul ou avec Foxier).",
        "Une carte cadeau Nintendo de 10 €.",
        "Impose-moi un défi pour une prochaine shasse (dans la limite du raisonnable)."
      ], "listStyle": "ordered"},
      {"title": "Attribution des points", "paragraphs": [], "items": [
        "Nombre pile = points selon la méthode de shasse.",
        "1er groupe après les paris parfaits = 3 points",
        "2ème groupe après les paris parfaits = 2 points",
        "3ème groupe après les paris parfaits = 1 point",
        "À écart égal, les joueurs partagent le même rang et les mêmes points ; les rangs suivants tiennent compte des places occupées."
      ], "listStyle": "unordered"},
      {"title": "", "paragraphs": [{"text": "Utilise la commande Ctrl+F puis tape ton pseudo pour te trouver dans la liste !", "highlight": false, "lead": ""}], "items": [], "listStyle": "none"}
    ],
    "scoreTitle": "Classement",
    "winnerTemplate": "Seuil des 35 points atteint par {name} ({points} points) !",
    "scoreLabelTemplate": "{points} pts",
    "emptyScoreText": "—",
    "scoreHint": "Les scores de départ sont conservés ; les points des nouvelles shasses terminées sont ajoutés automatiquement."
  }'::jsonb
);

alter table public.site_content enable row level security;
revoke all on table public.site_content from public, anon, authenticated;
grant select on table public.site_content to anon, authenticated;
grant update on table public.site_content to authenticated;
create policy "site_content_read" on public.site_content for select to anon, authenticated
  using (true);
create policy "site_content_update_admin" on public.site_content for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.hunts  enable row level security;
alter table public.admins enable row level security;
alter table public.bets   enable row level security;

create policy "hunts_read"   on public.hunts for select using (true);
create policy "hunts_insert" on public.hunts for insert with check (public.is_admin());
create policy "hunts_update" on public.hunts for update using (public.is_admin()) with check (public.is_admin());
create policy "hunts_delete" on public.hunts for delete using (public.is_admin());

create policy "admins_read_self" on public.admins for select using (user_id = auth.uid());

-- Paris : lecture limitée (voir ci-dessous), ajout si la chasse est ouverte, aucune modification
-- ni suppression par les joueurs (seul un admin peut supprimer).
-- chacun voit ses paris ; les admins voient tout ; tout devient visible une fois le résultat publié
create policy "bets_read" on public.bets for select using (
  user_id = auth.uid()
  or public.is_admin()
  or exists (select 1 from public.hunts h where h.id = hunt_id and h.status = 'finished')
);
create policy "bets_insert" on public.bets for insert
with check (
  auth.uid() is not null
  and user_id = auth.uid()
  and exists (
    select 1 from public.hunts h
    where h.id = hunt_id and h.status = 'open' and h.result is null
      and (h.closes_at is null or h.closes_at > now())
  )
);
create policy "bets_delete_admin" on public.bets for delete using (public.is_admin());

alter table public.hunt_points_archive enable row level security;
revoke all on table public.hunt_points_archive from public, anon, authenticated;
grant select on table public.hunt_points_archive to anon, authenticated;
create policy "hunt_points_archive_read" on public.hunt_points_archive for select to anon, authenticated
  using (true);

alter table public.point_history enable row level security;
revoke all on table public.point_history from public, anon, authenticated;
grant select on table public.point_history to anon, authenticated;
create policy "point_history_read" on public.point_history for select to anon, authenticated
  using (true);

-- Devenir admin : connecte-toi une fois sur le site, puis (pseudo en minuscules) :
--   insert into public.admins (user_id)
--   select i.user_id from auth.identities i
--   where i.provider = 'twitch'
--     and lower(coalesce(i.identity_data->>'preferred_username', i.identity_data->>'user_name', i.identity_data->>'name')) = 'TON_PSEUDO_TWITCH';

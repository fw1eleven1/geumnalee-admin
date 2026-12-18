-- Apply after schema.sql. See docs/translations.md for granting editor access.
begin;

create table if not exists public.menu_translations (
  tapas_id uuid references public.tapas on delete cascade,
  wine_id uuid references public.wines on delete cascade,
  kind text generated always as (case when wine_id is null then 'tapas' else 'wines' end) stored,
  item_id uuid generated always as (coalesce(tapas_id, wine_id)) stored,
  locale text not null check (locale in ('en','ja')),
  draft jsonb,
  draft_hash text,
  published jsonb,
  published_hash text,
  reviewed_by uuid references auth.users on delete set null,
  published_at timestamptz,
  revision integer not null default 1,
  primary key (kind, item_id, locale),
  check (num_nonnulls(tapas_id, wine_id) = 1)
);
alter table public.menu_translations enable row level security;
revoke all on public.menu_translations from public, anon, authenticated;

-- Only text affecting a translation participates in the source fingerprint.
create or replace view public.menu_translation_sources as
  select s.*, md5(jsonb_build_array(s.name,s.label,s.source)::text) as source_hash
  from (
    select 'tapas'::text as kind, t.id as item_id, t.name, ''::text as label,
      t.display_order, t.is_active as visible,
      jsonb_build_object('name',t.name,'desc',coalesce(t.description,'')) as source
    from public.tapas t
    union all
    select 'wines', w.id, w.name, w.eng_name, w.display_order,
      (not w.is_unused and (w.is_active or exists (
        select 1 from public.glass_wines g where g.wine_id=w.id and g.is_active
      ))),
      jsonb_build_object('desc',coalesce(w.description,''),'opinion',coalesce(w.opinion,''),
        'vivino',case when w.vivino ~ '[가-힣]' then w.vivino else '' end)
    from public.wines w
  ) s;
revoke all on public.menu_translation_sources from public, anon, authenticated;

-- These owner-rights views are the only read paths. No direct table grants.
create or replace view public.menu_translation_editor with (security_barrier=true) as
  select s.*, l.locale, t.draft, t.published, t.published_at, coalesce(t.revision,0) as revision,
    coalesce(t.draft_hash=s.source_hash,false) as draft_current,
    coalesce(t.published_hash=s.source_hash,false) as published_current
  from public.menu_translation_sources s cross join (values ('en'),('ja')) l(locale)
  left join public.menu_translations t using(kind,item_id,locale)
  where exists (select 1 from public.admin_users where id=auth.uid() and role='admin')
    -- Public visibility can also come from a glass listing. Editing requires the wine itself to be active.
    and (s.kind='tapas' or exists (
      select 1 from public.wines w where w.id=s.item_id and w.is_active and not w.is_unused
    ));
revoke all on public.menu_translation_editor from public, anon, authenticated;
grant select on public.menu_translation_editor to authenticated;

create or replace view public.menu_translation_public with (security_barrier=true) as
  select t.kind,t.item_id,t.locale,t.published
  from public.menu_translations t join public.menu_translation_sources s using(kind,item_id)
  where s.visible and t.published_hash=s.source_hash and t.published is not null;
revoke all on public.menu_translation_public from public, anon, authenticated;
grant select on public.menu_translation_public to anon, authenticated;

create or replace function public.save_menu_translation(
  p_kind text, p_id uuid, p_locale text, p_hash text, p_revision integer,
  p_action text, p_content jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.menu_translation_sources%rowtype;
  t public.menu_translations%rowtype;
  field text;
  content jsonb := '{}'::jsonb;
  value text;
begin
  if not exists (select 1 from public.admin_users where id=auth.uid() and role='admin') then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if p_kind='tapas' then
    perform 1 from public.tapas where id=p_id for update;
  elsif p_kind='wines' then
    perform 1 from public.wines where id=p_id and is_active and not is_unused for update;
    if not found then raise exception 'inactive_wine'; end if;
  else
    raise exception 'invalid_kind';
  end if;
  select * into s from public.menu_translation_sources where kind=p_kind and item_id=p_id;
  if not found or p_hash is distinct from s.source_hash then raise exception 'source_changed'; end if;
  select * into t from public.menu_translations where kind=p_kind and item_id=p_id and locale=p_locale;
  if p_revision is distinct from coalesce(t.revision,0) then raise exception 'translation_changed'; end if;

  if p_action='unpublish' then
    if t.published is null then raise exception 'not_published'; end if;
    -- Keep any newer edits when withdrawing the public version.
    update public.menu_translations set draft=coalesce(draft,published),
      draft_hash=coalesce(draft_hash,published_hash),published=null,published_hash=null,
      published_at=null, reviewed_by=null, revision=revision+1
    where kind=p_kind and item_id=p_id and locale=p_locale;
    return;
  end if;
  if p_action is null or p_action not in ('draft','publish') then raise exception 'invalid_action'; end if;
  for field in select jsonb_object_keys(s.source) loop
    if btrim(s.source->>field)='' then continue; end if;
    value := btrim(p_content->>field);
    if jsonb_typeof(p_content->field) is distinct from 'string'
       or length(value)>(case when field='name' then 255 else 5000 end)
       or (p_action='publish' and value !~ '[^[:space:]]') then
      raise exception 'invalid_content';
    end if;
    content := content || jsonb_build_object(field,value);
  end loop;
  if content='{}'::jsonb then raise exception 'no_text'; end if;

  insert into public.menu_translations(tapas_id,wine_id,locale,draft,draft_hash,
    published,published_hash,reviewed_by,published_at)
  values (case when p_kind='tapas' then p_id end, case when p_kind='wines' then p_id end,
    p_locale, case when p_action='draft' then content end, case when p_action='draft' then p_hash end,
    case when p_action='publish' then content else t.published end,
    case when p_action='publish' then p_hash else t.published_hash end,
    case when p_action='publish' then auth.uid() else t.reviewed_by end,
    case when p_action='publish' then now() else t.published_at end)
  on conflict(kind,item_id,locale) do update set draft=excluded.draft,draft_hash=excluded.draft_hash,
    published=excluded.published,published_hash=excluded.published_hash,reviewed_by=excluded.reviewed_by,
    published_at=excluded.published_at, revision=public.menu_translations.revision+1;
end;
$$;
revoke all on function public.save_menu_translation(text,uuid,text,text,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_menu_translation(text,uuid,text,text,integer,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;

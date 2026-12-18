-- Isolated PostgreSQL fixture only. Requires auth.uid() reading app.uid (docs/translations.md).
begin;
do $$ begin
  if current_setting('app.test_fixture',true) is distinct from 'isolated' then
    raise exception 'Run only on the isolated test database';
  end if;
end $$;
insert into auth.users values ('10000000-0000-4000-8000-000000000001');
insert into admin_users(id,email) values ('10000000-0000-4000-8000-000000000001','editor@example.test');
insert into tapas(id,name,description,price,category) values
('20000000-0000-4000-8000-000000000001','문어 스테이크','버터 감자와 로메스코 소스',28000,'main');
insert into wines(id,name,eng_name,description,price,category,type,is_active) values
('30000000-0000-4000-8000-000000000001','폰테비로','Ponteviro','풍성한 과실미',85000,'conventional','Red',false);
insert into glass_wines(wine_id,glass_price) values ('30000000-0000-4000-8000-000000000001',16000);
set local role authenticated;
do $$
begin
  assert not exists(select from menu_translation_editor);
  begin
    perform save_menu_translation('tapas',null,'en','',0,'draft','{}');
    raise exception 'non-admin write';
  exception when insufficient_privilege then null;
  end;
end $$;
set local app.uid='10000000-0000-4000-8000-000000000001';
do $$
declare
  s menu_translation_editor%rowtype;
  content jsonb := '{"name":"Octopus","desc":"Butter potatoes","secret":"never public"}';
begin
  select * into strict s from menu_translation_editor where kind='tapas' and locale='en';
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,0,'draft',content);
  assert not exists (select from menu_translation_public);
  begin
    perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,0,'publish',content);
    raise exception 'lost update';
  exception when others then assert sqlerrm='translation_changed'; end;
  begin
    perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,1,'publish','{"name":"A"}');
    raise exception 'incomplete translation';
  exception when others then assert sqlerrm='invalid_content'; end;
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,1,'publish',content);
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,2,'draft','{"name":"Next","desc":""}');
  assert (select published->>'name'='Octopus' and not published?'secret' from menu_translation_public);
  assert (select count(*)=2 from menu_translation_editor where kind='wines' and visible and not wine_active);
end $$;
reset role;
update wines set is_active=true;
set local role authenticated;
do $$
declare s menu_translation_editor%rowtype;
begin
  select * into strict s from menu_translation_editor where kind='wines' and locale='ja';
  assert s.visible;
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,0,'publish','{"desc":"豊かな果実味"}');
end $$;
reset role;
update wines set is_active=false;
set local role authenticated;
do $$
declare s menu_translation_editor%rowtype;
begin
  select * into strict s from menu_translation_editor where kind='wines' and locale='en';
  assert not s.wine_active;
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,0,'draft','{"desc":"Fruit"}');
  begin
    perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,1,'publish','{"desc":"Fruit"}');
    raise exception 'inactive wine published';
  exception when others then assert sqlerrm='inactive_wine'; end;
end $$;
reset role;
update tapas set price=30000;
set local role anon;
do $$
begin
  assert (select count(*)=2 from menu_translation_public);
  assert not has_table_privilege('anon','menu_translations','SELECT');
  assert not has_table_privilege('anon','menu_translation_editor','SELECT');
  assert not has_function_privilege('anon','save_menu_translation(text,uuid,text,text,integer,text,jsonb)','EXECUTE');
end $$;
reset role;
update tapas set description='새로운 재료';
update wines set is_unused=true, is_active=true;
set local role authenticated;
do $$
declare s menu_translation_editor%rowtype;
begin
  assert not exists (select from menu_translation_public);
  select * into strict s from menu_translation_editor where kind='wines' and locale='en';
  assert s.wine_unused and not s.wine_active and s.draft_current;
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,1,'draft','{"desc":"Fresh fruit"}');
  assert not exists (select from menu_translation_public);
  select * into strict s from menu_translation_editor where kind='tapas' and locale='en';
  assert not s.draft_current and not s.published_current;
  begin
    perform save_menu_translation(s.kind,s.item_id,s.locale,'stale',3,'publish',s.published);
    raise exception 'old source published';
  exception when others then assert sqlerrm='source_changed'; end;
  perform save_menu_translation(s.kind,s.item_id,s.locale,s.source_hash,3,'unpublish',null);
  assert (select draft->>'name'='Next' and published is null from menu_translation_editor where kind='tapas' and locale='en');
end $$;
reset role;
delete from tapas;
delete from wines;
do $$ begin assert not exists (select from menu_translations); end $$;
rollback;

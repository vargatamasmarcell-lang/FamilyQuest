-- FamilyQuest V0.8. A fotó a hozzá tartozó hellyel azonos tranzakcióban változik.
begin;
create table if not exists public.familyquest_journals (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    revision bigint not null check (revision > 0),
    places jsonb not null check (jsonb_typeof(places) = 'array'
        and octet_length(places::text) <= 12582912)
);
alter table public.familyquest_journals enable row level security;
revoke all on public.familyquest_journals from public, anon, authenticated;
grant select, insert, update (revision, places) on public.familyquest_journals to authenticated;

drop policy if exists familyquest_owner on public.familyquest_journals;
create policy familyquest_owner on public.familyquest_journals for all to authenticated
    using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Az elavult kliens megkapja az ütköző változatot. A verzióellenőrzés és
-- az írás egyetlen SQL utasítás, így két eszköz nem írhatja felül egymást.
create or replace function public.familyquest_sync(
    p_owner uuid, p_revision bigint, p_places jsonb default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    v_revision bigint;
    v_places jsonb;
begin
    if auth.uid() is null or p_owner is distinct from auth.uid() then
        raise exception 'Wrong owner' using errcode = '42501';
    end if;
    if p_places is not null then
        if p_revision = 0 then
            insert into public.familyquest_journals(owner_id,revision,places)
                values (p_owner,1,p_places) on conflict do nothing
                returning revision into v_revision;
        else
            update public.familyquest_journals set places=p_places, revision=revision+1
                where owner_id=p_owner and revision=p_revision
                returning revision into v_revision;
        end if;
        if found then
            return jsonb_build_object('revision',v_revision,'saved',true);
        end if;
    end if;
    select revision,places into v_revision,v_places from public.familyquest_journals
        where owner_id=p_owner;
    if not found then
        return jsonb_build_object('revision',0,'places','[]'::jsonb);
    end if;
    if v_revision = p_revision then
        return jsonb_build_object('revision',v_revision);
    end if;
    return jsonb_build_object('revision',v_revision,'places',v_places);
end;
$$;
revoke all on function public.familyquest_sync(uuid,bigint,jsonb) from public, anon;
grant execute on function public.familyquest_sync(uuid,bigint,jsonb) to authenticated;
commit;

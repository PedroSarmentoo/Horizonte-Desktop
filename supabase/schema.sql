-- Horizonte Desktop: espelho chave→texto na nuvem (Supabase).
-- Rode uma vez no SQL Editor do projeto. Pode rodar de novo sem estragar nada.

create table if not exists public.kv (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null,
  value      text        not null,
  version    bigint      not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.kv enable row level security;

drop policy if exists "kv_dono_le" on public.kv;
create policy "kv_dono_le" on public.kv
  for select to authenticated using (user_id = auth.uid());

-- O app grava só pelas funções abaixo, que checam a versão e impedem sobrescrever
-- dados mais novos de outro aparelho. A policy de escrita (no fim do arquivo) existe
-- porque as funções rodam com os direitos do usuário; ela só alcança as linhas dele.

-- Grava uma chave. p_expected_version = 0 para chave nova.
-- Devolve a nova versão; se a versão da nuvem for diferente, lança 'conflito'.
create or replace function public.kv_put(p_key text, p_value text, p_expected_version bigint)
returns bigint
language plpgsql
security invoker
as $$
declare
  v_new bigint;
begin
  if auth.uid() is null then
    raise exception 'não autenticado' using errcode = '28000';
  end if;

  if p_expected_version = 0 then
    insert into public.kv (user_id, key, value, version)
    values (auth.uid(), p_key, p_value, 1)
    on conflict (user_id, key) do nothing
    returning version into v_new;
  else
    update public.kv
       set value = p_value, version = version + 1, updated_at = now()
     where user_id = auth.uid() and key = p_key and version = p_expected_version
    returning version into v_new;
  end if;

  if v_new is null then
    raise exception 'conflito' using errcode = 'P0001',
      detail = 'A nuvem tem uma versão diferente desta chave.';
  end if;
  return v_new;
end;
$$;

-- Remove uma chave (também checando a versão).
create or replace function public.kv_remove(p_key text, p_expected_version bigint)
returns void
language plpgsql
security invoker
as $$
begin
  if auth.uid() is null then
    raise exception 'não autenticado' using errcode = '28000';
  end if;
  delete from public.kv
   where user_id = auth.uid() and key = p_key and version = p_expected_version;
  if not found and exists (select 1 from public.kv where user_id = auth.uid() and key = p_key) then
    raise exception 'conflito' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.kv_put(text, text, bigint) from public, anon;
revoke all on function public.kv_remove(text, bigint) from public, anon;
grant execute on function public.kv_put(text, text, bigint) to authenticated;
grant execute on function public.kv_remove(text, bigint) to authenticated;

-- Escrita limitada ao próprio dono (as funções acima rodam como security invoker).
drop policy if exists "kv_dono_escreve" on public.kv;
create policy "kv_dono_escreve" on public.kv
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Projetos novos do Supabase podem não dar acesso automático às tabelas novas.
grant select, insert, update, delete on public.kv to authenticated;

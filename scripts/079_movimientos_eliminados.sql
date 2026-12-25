-- 079 — Un movimiento borrado no desaparece: queda archivado y se puede recuperar
--
-- Pegar ENTERO en Supabase → SQL Editor → Run. Se puede ejecutar dos veces.
--
-- En octubre de 2026 alguien borró dos ingresos de Castellón. No quedó rastro de
-- quién ni cuándo, y el descuadre no se vio hasta el arqueo de diciembre.
--
-- Es una tabla aparte y no una columna «eliminado» en `movimiento` a propósito:
-- los saldos, los informes, la API y el MCP suman desde `movimiento` por decenas
-- de sitios, y bastaría con que uno olvidara el filtro para que un movimiento
-- borrado volviera a contar. Fuera de la tabla no cuenta en ninguno.
--
-- Lo hace un trigger y no la app porque se borra desde varios sitios (la
-- pantalla, el borrado de una cuenta, el SQL Editor).

create table if not exists public.movimiento_eliminado (
  id uuid primary key default gen_random_uuid(),
  movimiento_id uuid not null,
  delegacion_id uuid,
  cuenta_id uuid not null,
  -- El nombre se copia: si lo que se borra es la cuenta, ya no habrá de dónde leerlo.
  cuenta_nombre text,
  fecha date not null,
  concepto text,
  importe numeric not null,
  external_id text,
  -- La fila entera, y las de sus adjuntos. El fichero de Storage no se toca al
  -- borrar un movimiento, así que con la fila basta para recuperarlo.
  datos jsonb not null,
  archivos jsonb not null default '[]'::jsonb,
  eliminado_en timestamptz not null default now(),
  -- NULL cuando no lo borra una persona con sesión (SQL Editor, service role).
  eliminado_por uuid,
  restaurado_en timestamptz,
  restaurado_por uuid
);

comment on table public.movimiento_eliminado is
  'Movimientos borrados, archivados por trigger. No cuentan en ningún saldo. Se recuperan con mcm_restaurar_movimientos().';

create unique index if not exists movimiento_eliminado_vigente_idx
  on public.movimiento_eliminado (movimiento_id) where restaurado_en is null;
create index if not exists movimiento_eliminado_delegacion_idx
  on public.movimiento_eliminado (delegacion_id, eliminado_en desc) where restaurado_en is null;
create index if not exists movimiento_eliminado_external_idx
  on public.movimiento_eliminado (cuenta_id, external_id) where restaurado_en is null;

-- Solo lectura desde la app: nadie puede vaciar ni retocar el archivo.
alter table public.movimiento_eliminado enable row level security;
revoke all on public.movimiento_eliminado from anon, authenticated;
grant select on public.movimiento_eliminado to authenticated;
grant all on public.movimiento_eliminado to service_role;

drop policy if exists "Ver movimientos eliminados" on public.movimiento_eliminado;
create policy "Ver movimientos eliminados"
  on public.movimiento_eliminado for select to authenticated
  using (
    (select public.is_gestor_central())
    or exists (
      select 1 from public.membresia mb
       where mb.delegacion_id = movimiento_eliminado.delegacion_id
         and mb.usuario_id = (select auth.uid())
    )
  );

-- ── Al borrar: archivar ──────────────────────────────────────────────────────
-- BEFORE, para que los adjuntos (ON DELETE CASCADE) todavía estén.
create or replace function public.mcm_movimiento_archivar_al_borrar()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.movimiento_eliminado (
    movimiento_id, delegacion_id, cuenta_id, cuenta_nombre,
    fecha, concepto, importe, external_id, datos, archivos, eliminado_por
  )
  values (
    old.id, old.delegacion_id, old.cuenta_id,
    (select c.nombre from public.cuenta c where c.id = old.cuenta_id),
    old.fecha, old.concepto, old.importe, old.external_id, to_jsonb(old),
    coalesce(
      (select jsonb_agg(to_jsonb(a)) from public.movimiento_archivo a where a.movimiento_id = old.id),
      '[]'::jsonb
    ),
    auth.uid()
  );
  return old;
end;
$$;

drop trigger if exists movimiento_archivar_al_borrar on public.movimiento;
create trigger movimiento_archivar_al_borrar
  before delete on public.movimiento
  for each row execute function public.mcm_movimiento_archivar_al_borrar();

-- ── Al volver a entrar: deja de estar eliminado ──────────────────────────────
-- Vale para la recuperación y para el mismo apunte reimportado del banco: si ya
-- está otra vez en la cuenta, ofrecer recuperarlo lo duplicaría.
create or replace function public.mcm_movimiento_marcar_restaurado()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.movimiento_eliminado
     set restaurado_en = now(), restaurado_por = auth.uid()
   where restaurado_en is null
     and (movimiento_id = new.id
          or (cuenta_id = new.cuenta_id and external_id = new.external_id));
  return null;
end;
$$;

drop trigger if exists movimiento_marcar_restaurado on public.movimiento;
create trigger movimiento_marcar_restaurado
  after insert on public.movimiento
  for each row execute function public.mcm_movimiento_marcar_restaurado();

-- ── Recuperar ────────────────────────────────────────────────────────────────
-- Vuelve la fila original, con su id. Lo que ya no exista (una categoría o una
-- factura borradas) o esté ocupado (un pago MCM que ya se saldó con otro
-- movimiento) vuelve vacío en vez de impedir la recuperación.
create or replace function public.mcm_restaurar_movimientos(p_movimiento_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_columnas text;
  v_fila public.movimiento_eliminado;
  v_datos jsonb;
  v_pago uuid;
  v_total integer := 0;
begin
  -- Todas menos las calculadas, para que una columna nueva no obligue a tocar esto.
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_columnas
    from pg_attribute
   where attrelid = 'public.movimiento'::regclass
     and attnum > 0 and not attisdropped and attgenerated = '';

  for v_fila in
    select * from public.movimiento_eliminado
     where movimiento_id = any (p_movimiento_ids) and restaurado_en is null
     order by fecha, id
     for update
  loop
    if not (
      public.is_gestor_central()
      or exists (
        select 1 from public.membresia mb
         where mb.delegacion_id = v_fila.delegacion_id
           and mb.usuario_id = auth.uid()
           and mb.rol in ('tesorero', 'gestor_central')
      )
    ) then
      raise exception 'No tienes permiso para recuperar movimientos de esta delegación' using errcode = '42501';
    end if;

    if not exists (select 1 from public.cuenta where id = v_fila.cuenta_id) then
      raise exception 'No se puede recuperar «%»: la cuenta «%» ya no existe',
        v_fila.concepto, coalesce(v_fila.cuenta_nombre, 'sin nombre');
    end if;

    v_datos := v_fila.datos;
    if not exists (select 1 from public.categoria where id = (v_datos->>'categoria_id')::uuid) then
      v_datos := v_datos || '{"categoria_id": null}';
    end if;
    if not exists (select 1 from public.contacto where id = (v_datos->>'contacto_id')::uuid) then
      v_datos := v_datos || '{"contacto_id": null}';
    end if;
    if not exists (select 1 from public.factura where id = (v_datos->>'factura_id')::uuid) then
      v_datos := v_datos || '{"factura_id": null}';
    end if;
    if not exists (select 1 from auth.users where id = (v_datos->>'creado_por')::uuid) then
      v_datos := v_datos || jsonb_build_object('creado_por', auth.uid());
    end if;
    select id into v_pago from public.pago_mcm
     where id = (v_datos->>'pago_mcm_id')::uuid and movimiento_id is null;
    if v_pago is null then
      v_datos := v_datos || '{"pago_mcm_id": null}';
    end if;

    begin
      execute format(
        'insert into public.movimiento (%1$s) select %1$s from jsonb_populate_record(null::public.movimiento, $1)',
        v_columnas
      ) using v_datos;
    exception when unique_violation then
      raise exception 'No se puede recuperar «%» (% €, %): ya hay un movimiento igual en la cuenta',
        v_fila.concepto, v_fila.importe, to_char(v_fila.fecha, 'DD/MM/YYYY') using errcode = '23505';
    end;

    if v_pago is not null then
      update public.pago_mcm set movimiento_id = v_fila.movimiento_id where id = v_pago;
    end if;

    insert into public.movimiento_archivo
      select * from jsonb_populate_recordset(null::public.movimiento_archivo, v_fila.archivos)
      on conflict do nothing;

    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;

-- Las funciones nacen con EXECUTE para PUBLIC (ver 074).
revoke execute on function public.mcm_movimiento_archivar_al_borrar() from public, anon, authenticated;
revoke execute on function public.mcm_movimiento_marcar_restaurado() from public, anon, authenticated;
revoke execute on function public.mcm_restaurar_movimientos(uuid[]) from public, anon;
grant execute on function public.mcm_restaurar_movimientos(uuid[]) to authenticated;

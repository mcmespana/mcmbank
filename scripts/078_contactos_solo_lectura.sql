-- 078 — Quien tiene «solo lectura» en una delegación no crea, cambia ni borra sus contactos
--
-- Pegar ENTERO en Supabase → SQL Editor → Run. Se puede ejecutar dos veces.
--
-- Hasta ahora, para los contactos propios de una delegación (personas MCM y
-- destinatarios, con IBAN) bastaba con ser miembro: también «solo_lectura».
-- Ahora hace falta ser tesorero o gestor_central, como ya pasa con las
-- adopciones (contacto_delegacion), los adjuntos y los informes. Leer no cambia.
-- Los proveedores globales siguen igual que en el 061.

drop policy if exists "Users can insert contactos in their delegations" on public.contacto;
create policy "Users can insert contactos in their delegations"
  on public.contacto for insert
  with check (
    (
      es_global = false
      and exists (
        select 1 from public.membresia mb
         where mb.delegacion_id = contacto.delegacion_id and mb.usuario_id = auth.uid()
           and mb.rol in ('tesorero', 'gestor_central')
      )
    )
    or (
      es_global = true
      and tipo = 'proveedor'
      and exists (
        select 1 from public.membresia mb
         where mb.usuario_id = auth.uid() and mb.rol in ('tesorero', 'gestor_central')
      )
    )
    or (
      es_global = true
      and exists (
        select 1 from public.membresia mb
         where mb.usuario_id = auth.uid() and mb.rol = 'gestor_central'
      )
    )
  );

drop policy if exists "Users can update contactos in their delegations" on public.contacto;
create policy "Users can update contactos in their delegations"
  on public.contacto for update
  using (
    (
      es_global = false
      and exists (
        select 1 from public.membresia mb
         where mb.delegacion_id = contacto.delegacion_id and mb.usuario_id = auth.uid()
           and mb.rol in ('tesorero', 'gestor_central')
      )
    )
    or (
      es_global = true
      and tipo = 'proveedor'
      and exists (
        select 1 from public.membresia mb
         where mb.usuario_id = auth.uid() and mb.rol in ('tesorero', 'gestor_central')
      )
    )
    or (
      es_global = true
      and exists (
        select 1 from public.membresia mb
         where mb.usuario_id = auth.uid() and mb.rol = 'gestor_central'
      )
    )
  );

drop policy if exists "Users can delete contactos in their delegations" on public.contacto;
create policy "Users can delete contactos in their delegations"
  on public.contacto for delete
  using (
    (
      es_global = false
      and exists (
        select 1 from public.membresia mb
         where mb.delegacion_id = contacto.delegacion_id and mb.usuario_id = auth.uid()
           and mb.rol in ('tesorero', 'gestor_central')
      )
    )
    or (
      es_global = true
      and exists (
        select 1 from public.membresia mb
         where mb.usuario_id = auth.uid() and mb.rol = 'gestor_central'
      )
    )
  );

-- ── Comprobación: las tres políticas tienen que mencionar 'tesorero' ─────────
select policyname, cmd,
       coalesce(qual, '') || coalesce(with_check, '') like '%tesorero%' as exige_tesorero
  from pg_policies
 where schemaname = 'public' and tablename = 'contacto' and cmd in ('INSERT', 'UPDATE', 'DELETE')
 order by cmd;

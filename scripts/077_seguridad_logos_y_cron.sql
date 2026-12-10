-- 077 — Auditoría de seguridad del 10/12/2026
--
-- Pegar ENTERO en Supabase → SQL Editor → Run. Se puede ejecutar dos veces sin
-- problema. Al final hay consultas para comprobar que ha quedado bien.

-- 1) Logos de proveedores: solo los escribe el servidor.
--    Hasta ahora cualquier persona con sesión (también «solo lectura») podía
--    subir, cambiar o borrar el logo de cualquier proveedor directamente en el
--    almacén de ficheros. La app ya los sube y los borra desde el servidor
--    (lib/services/logo-proveedor.ts, con service role), que no necesita estas
--    políticas. Verlos sigue siendo público, como hasta ahora.
drop policy if exists "Usuarios autenticados suben logos" on storage.objects;
drop policy if exists "Usuarios autenticados actualizan logos" on storage.objects;
drop policy if exists "Usuarios autenticados borran logos" on storage.objects;

-- 2) Nadie de fuera puede lanzar la sincronización del banco ni la función de
--    alta de perfil. El 055 se lo quitó a anon y authenticated, pero en
--    Postgres las funciones nacen con permiso para PUBLIC y lo heredaban de
--    ahí (lo mismo que arregló el 074). pg_cron y el trigger de alta siguen
--    funcionando: no dependen de este permiso.
revoke execute on function public.trigger_bank_sync_cron() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ── Comprobación (las tres filas tienen que dar false / 0) ────────────────────
select
  has_function_privilege('anon', 'public.trigger_bank_sync_cron()', 'execute') as anon_lanza_sync,
  has_function_privilege('authenticated', 'public.trigger_bank_sync_cron()', 'execute') as usuario_lanza_sync,
  (select count(*) from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname like 'Usuarios autenticados % logos') as politicas_escritura_logos;

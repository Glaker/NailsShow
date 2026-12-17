#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Aplica todas las migraciones de supabase/migrations, en orden y cada una en
# su transacción, contra la base que se le indique.
#
#   bash supabase/tests/aplicar_migraciones.sh <url de psql>
#
# Lo usan el CI (contra el Supabase local de `supabase start`) y
# reconstruir.sh (contra un clúster descartable).
#
# Por qué no `supabase db reset`: algunas cargas iniciales firman a nombre de
# cuentas del proyecto alojado, que en una base vacía no existen. Se siembran
# justo antes de la migración que las necesita: las mismas cuentas de arranque
# que supabase/tests/pglite/reconstruir.mjs y scripts/practica/armar_practica.mjs.
# ---------------------------------------------------------------------------
set -euo pipefail

URL="${1:?Uso: aplicar_migraciones.sh <url de psql>}"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
p() { psql "$URL" -q -X -v ON_ERROR_STOP=1 "$@"; }
# Las cargas de datos de la base real que se saltean: la misma lista que
# SOLO_PRODUCCION en supabase/tests/pglite/reconstruir.mjs (una sola fuente).
SOLO_PRODUCCION="$(sed -n '/SOLO_PRODUCCION = new Set/,/^\]);/p' "$RAIZ/supabase/tests/pglite/reconstruir.mjs" \
  | grep -o "[0-9]\{14\}_[^']*\.sql")"

# El CI levanta Supabase sin storage-api: si faltan sus tablas, las del andamio.
if [[ "$(p -tAc "select to_regclass('storage.buckets') is null")" == t ]]; then
  sed -n '/^-- Almacén de archivos/,$p' "$RAIZ/supabase/tests/andamio.sql" \
    | sed 's/^create schema storage/create schema if not exists storage/' | p -1
fi

for f in "$RAIZ"/supabase/migrations/*.sql; do
  b="$(basename "$f")"
  if grep -qxF "$b" <<<"$SOLO_PRODUCCION"; then
    printf '  %-64s omitida (solo producción)\n' "$b"
    continue
  fi
  # Mezcla esquema con el arreglo de OP-2026-0008, que en una base vacía no existe: solo el esquema.
  if [[ "$b" == 20261113130000_* ]]; then
    printf '  %-64s ' "$b"
    sed '/-- Órdenes con 135SAN/,$d' "$f" | p -1 >/dev/null
    echo ok
    continue
  fi
  case "$b" in
    20260910140000_*)
      p -c "insert into core.usuarios (id, nombre_completo, email, rol, sector, es_dt_titular)
            values ('a5898868-e25d-4123-bcd9-fbe217f6ca19','Cuenta de verificación',
                    'verificacion@nailshow.com.ar','ADMINISTRADOR_SISTEMA','ADMINISTRACION',false)
            on conflict do nothing;" ;;
    20260922190000_*)
      p -c "insert into core.usuarios (nombre_completo, email, rol, sector)
            values ('Suplente DT','salta.agustin@gmail.com','OPERARIO','PRODUCCION')
            on conflict do nothing;" ;;
    20260924120000_*)
      p -c "insert into core.usuarios (nombre_completo, email, rol, sector)
            values ('Mati','corporativo.nailshow@gmail.com','OPERARIO','ADMINISTRACION')
            on conflict do nothing;" ;;
    # Anula a nombre de la cuenta real de Administración: tiene que existir activa.
    20261020120000_*)
      p -c "insert into core.usuarios (nombre_completo, email, rol, sector)
            values ('Administración','nailshowargentina@hotmail.com','ADMINISTRACION','ADMINISTRACION')
            on conflict (email) do nothing;" ;;
    # La carga de Romero (y la de cajas, 20261102130000) cita productos que en
    # la base real se dieron de alta desde la pantalla, sin migración.
    20261030120100_*)
      p -c "insert into gmp.productos (codigo_interno, nombre, vida_util_meses)
            values ('NS-399','Sanitizante PAZ 1L',36), ('NS-397','Sanitizante AMOR 1L',36), ('NS-398','Sanitizante AIRE 1L',36),
                   ('NST - 512','NAIL TIPS NATURAL CURVA C X100',36),
                   ('195','REMOVEDOR DE LITRO',36), ('79','VIA LACTEA 45GR',36)
            on conflict (codigo_interno) do nothing;" ;;
  esac
  printf '  %-64s ' "$b"
  p -1 -f "$f" >/dev/null
  echo ok
done

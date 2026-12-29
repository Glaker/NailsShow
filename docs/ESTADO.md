# Estado del proyecto y plan — handoff entre sesiones

Última actualización: 2026-10-16 (revisión de seguridad al final del archivo).
Este archivo es el punto de entrada de cada sesión nueva. Las reglas permanentes
están en `CLAUDE.md`; acá va el estado y el plan, que cambian.

---

## Objetivo inmediato

**Demo para el dueño de Nail Show.** No es el sistema completo. El recorte de
alcance es deliberado y está listado más abajo, con lo diferido explícito para
que nadie lo confunda con descartado.

---

## Infraestructura (verificada, andando)

| Pieza    | Valor                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| Repo     | `Glaker/NailsShow`, rama `main`                                                                                |
| Supabase | ref `yxpzsxkefqfuhyvslkfw`, sa-east-1, Postgres **17.6.1**                                                     |
| Vercel   | preset Vite, deploy automático desde `main`                                                                    |
| Env vars | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` con la publishable key (`sb_publishable_…`), no la legacy `anon` |

### Cómo se accede a la base (importante: no es MCP)

No hay MCP de Supabase para este proyecto. El único MCP configurado
(`supabase-local`) apunta a **otro** proyecto (`/home/gg/equdata`, ref
`badjjdcftdfjzigwnblg`) y no debe usarse acá.

El acceso real es por dos vías, ambas verificadas:

1. **Supabase CLI**, autenticada con un personal access token (`sbp_…`).
   Habilita `db push`, `gen types --linked` y `config push`.

   **El token va en `SUPABASE_ACCESS_TOKEN`, no en el keyring.** Persistido en
   `~/.zshenv` (el shell del Bash tool de Claude es zsh) y como variable
   universal de fish (el shell interactivo). El keyring guardaba un
   PAT de **otra** cuenta —la dueña de `equdata`/`AgroControl`, org
   `pmdgdtezwvyijgrrlovm`—, que no tiene acceso a NailsShow (org
   `oorfhopbocfwlduednqi`) y devolvía 403 sin que se notara que era la cuenta
   equivocada. La variable de entorno precede al keyring y sobrevive entre
   sesiones. Da acceso a toda la cuenta: se revoca en Dashboard → Account →
   Access Tokens.

2. **Management API con el mismo `SUPABASE_ACCESS_TOKEN`**, que corre SQL
   arbitrario sin contraseña de base. Es la vía para verificar una carga o
   consultar el catálogo, y la que conviene usar por defecto:

   ```sh
   curl -s -X POST \
     "https://api.supabase.com/v1/projects/yxpzsxkefqfuhyvslkfw/database/query" \
     -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"query":"select count(*) from gmp.insumos_catalogo;"}'
   ```

   Corre como superusuario: sirve para **consultar**, no para hacer DDL suelto
   (CLAUDE.md §6, el esquema lo cambian las migraciones).

3. **`psql` contra el pooler de sesión**, con la contraseña de la base pasada por
   `PGPASSWORD` en cada comando. Habilita DDL, consultas y pgTAP. La contraseña
   **no** está persistida en ningún lado: si sólo hace falta consultar, usar la
   vía 2 y no pedirla.

   ```
   postgresql://postgres.yxpzsxkefqfuhyvslkfw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres
   ```

   La conexión **directa** (`db.<ref>.supabase.co`) no sirve desde esta máquina:
   resuelve a IPv6 y no hay ruta v6. Usar siempre el pooler.

### Qué funciona sin Docker y qué no

| Comando                                          | ¿Anda?                             |
| ------------------------------------------------ | ---------------------------------- |
| `supabase db push`                               | Sí                                 |
| `supabase gen types typescript --linked`         | Sí                                 |
| `supabase config push` (registra el hook de JWT) | Sí                                 |
| `psql` + pgTAP contra el pooler                  | **Sí**                             |
| `supabase db dump` / `db diff` / `db reset`      | No, piden Docker aun contra remoto |
| `supabase test db`                               | No, solo apunta a `127.0.0.1`      |

---

## Estado de la base

Al 2026-09-04 la fase 1 recortada está **aplicada y verificada contra el
proyecto alojado**. Seis migraciones, todas por `supabase db push`:

| Migración                                          | Qué trae                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| `20260904140000_esquemas_y_enumeraciones`          | `core`, `gmp`, `comercial` + enums del Anexo A que usa la fase 1         |
| `20260904140100_core_identidad_y_auditoria`        | `core.usuarios`, `core.auditoria`, trigger genérico, hook de JWT, RLS    |
| `20260904140200_gmp_maestros`                      | `depositos` (con los diez de los POE), `proveedores`, `insumos_catalogo` |
| `20260904140300_gmp_recepcion_lotes_rotulos`       | `recepciones`, `lotes_insumo`, `rotulos`, contadores, máquina de estado  |
| `20260904140400_gmp_vistas_tablero`                | vistas de lectura del tablero y del listado de lotes                     |
| `20260904150000_numeracion_por_defecto_y_roles…`   | correlativos opcionales en el INSERT + rol exigido por transición        |
| `20260904160000_correcciones_auditoria_y_rotulado` | `db_role` real, y rotulado solo en los estados que I.20.2 rotula         |

El hook de access token está aplicado al proyecto alojado con
`supabase config push`. Inyecta `rol`, `roles`, `usuario_id`, `sector`, `nombre`
y `es_dt_titular` en el JWT.

`comercial` existe y está vacío: se creó para fijar la dirección de dependencia
desde el principio, no porque esta fase lo pueble.

### Qué está implementado, regla por regla

| Regla                                  | Dónde vive                                                          |
| -------------------------------------- | ------------------------------------------------------------------- |
| RN-01 protocolo de análisis            | `gmp.fn_validar_lote_insumo` + precondición de cuarentena           |
| RN-02 bulto disparejo se cuenta        | `CHECK lotes_insumo_rn02_conteo_obligatorio`                        |
| RN-03 pesada de pigmentos              | `gmp.fn_validar_lote_insumo`                                        |
| RN-04 color por estado                 | `gmp.color_rotulo()` + columna generada `rotulos.color`             |
| RN-05 el rótulo no se modifica         | `gmp.fn_rotulo_inmutable` + índice de un solo vigente por entidad   |
| RN-44 etiquetas por plancha            | columna generada `lotes_insumo.total_etiquetas`                     |
| RN-48 inflamables al depósito exterior | `gmp.fn_validar_lote_insumo`                                        |
| RN-49 el usuario no se borra           | sin política ni GRANT de DELETE + `CHECK usuarios_baja_consistente` |
| RN-50 auditoría de toda escritura      | `core.fn_auditar` adjuntado a las siete tablas de negocio           |
| §5.1 máquina de estado del lote        | `gmp.fn_transicion_lote_insumo`, con el rol exigido por transición  |
| §3.3 matriz de permisos                | políticas RLS por tabla, más triggers donde RLS no alcanza          |

### Verificación hecha contra la base real

Se corrió el circuito completo por PostgREST con una sesión de usuario. Dieron
lo esperado, incluidos los rechazos:

- El hook inyecta rol y roles; un usuario con `roles_adicionales` los recibe en
  el token siguiente, no en el vigente.
- Alta de proveedor como `ADMINISTRADOR_SISTEMA`: **rechazada** por RLS (42501).
  Es correcto, §3.3 no le da esa atribución.
- Lote sin protocolo de un insumo que lo exige: **rechazado**, RN-01.
- Bultos dispares sin conteo: **rechazado**, RN-02.
- Numeración: `00001/2026` y `RI-00001/2026`, sin huecos.
- Rotulado: amarillo en cuarentena, gris en análisis, verde aprobado, uno solo
  vigente y cadena de reemplazos completa.
- `CUARENTENA → APROBADO` salteando el muestreo: **rechazada**, §5.1.
- Modificar un rótulo: **rechazado**, RN-05.
- Borrar un lote: **rechazado**, sin GRANT de DELETE.
- Auditoría: un asiento por escritura, con autor, valores anterior y posterior.

Dos defectos aparecieron en esa verificación y se corrigieron en la migración
`…160000`:

1. **`db_role` guardaba siempre `postgres`.** El trigger de auditoría es
   SECURITY DEFINER, así que `current_user` dentro de él es el dueño de la
   función y no quien pidió la escritura. La columna de detección de CLAUDE.md
   §5 quedaba inservible: todo parecía privilegiado y por lo tanto nada lo
   parecía. Ahora se lee del claim `role` del JWT, que es justamente donde una
   clave de servicio se delata.
2. **Se emitía rótulo para `MUESTREADO`.** I.20.2 rotula cuatro estados y ése no
   es uno. Quedaba un R.20.2.1 con color «SIN_ROTULO» y, peor, el material
   perdía su rótulo amarillo justo mientras seguía en cuarentena.

### Repaso de la fase 1 (2026-09-04)

Se revisó lo construido y aparecieron cuatro defectos, todos corregidos y
verificados:

1. **La serie diaria del tablero multiplicaba.** El `LEFT JOIN` contra lotes
   repetía la fila de la recepción una vez por lote, así que `count(r.id)`
   contaba una recepción de tres lotes como tres. El gráfico exageraba
   justo los días de más trabajo, que son los que uno mira.
2. **La recepción y el lote se podían editar enteros.** Las políticas RLS
   decidían _quién_ podía hacer UPDATE, pero no _sobre qué_. Administración
   podía cambiarle el proveedor a una recepción registrada, y un operario la
   cantidad de bultos de un lote. Ahora la recepción solo admite su carga
   administrativa diferida y el lote solo el avance de su circuito; lo demás lo
   rechaza un trigger, con el mensaje que indica el camino correcto (no
   conformidad PG.60.18 y registro rectificativo).
3. **La vista informaba el color derivado del estado, no el del rótulo puesto.**
   Con el lote en `MUESTREADO` decía «SIN_ROTULO» mientras en el tambor seguía,
   correctamente, el amarillo de cuarentena. La distinción importa: `estado` es
   dónde está el lote en el circuito, `color_rotulo` es qué cartel tiene encima.
4. **La transición a `MUESTREADO` se podía forzar sin muestreo.** §5.1 lo pone
   como precondición y estaba escrito solo en el documento. Ahora lo exige la
   base.

Además se agregó `core.verificar_invariantes()`, que lee el catálogo y contesta
con datos si las invariantes estructurales de §3 se cumplen. Es el sujeto de las
pruebas pgTAP pendientes, y mientras no existan se puede consultar. Al
2026-09-04 las cinco exigibles dan verde.

Esa misma función dejó a la vista un dato que conviene no perder: **el rol
`postgres` tiene `BYPASSRLS`**, igual que `service_role`, `supabase_admin`,
`supabase_etl_admin` y `supabase_read_only_user`. Son cinco roles que saltean
RLS. `CLAUDE.md` §3.5 afirma que «ni siquiera el rol postgres de la aplicación
la puede saltear»: eso es cierto para la aplicación, que corre como
`authenticated` y no saltea nada, pero no para `postgres`. La afirmación del
documento hay que precisarla, y el número —cinco— es el que conviene tener
contestado antes de que lo pregunte un inspector.

---

## Muestreo (I.50.4)

Cierra el hueco que quedaba en `CUARENTENA → MUESTREADO`, que hasta el
2026-09-04 avanzaba el estado sin registrar nada.

`gmp.registrar_muestreo()` hace tres cosas en una sola transacción: registra el
muestreo, emite la etiqueta R.50.4.1 que exige RN-07 y avanza el lote. Van
juntas porque separarlas dejaría, aunque sea un instante, material muestreado
sin identificar.

Las cinco verificaciones previas de RN-10 son bloqueantes de verdad: no alcanza
con registrarlas. Si el contenedor no está íntegro, no está limpio, el rotulado
no corresponde o el lote no coincide con el certificado, la base rechaza el
muestreo y el mensaje indica que lo que corresponde es abrir una no conformidad,
no tomar la muestra igual.

Dos detalles que valen la pena:

- **La etiqueta R.50.4.1 no lleva ninguno de los cuatro colores de I.20.2.** Ese
  POE define esos colores para comunicar el estado de calidad de un material, y
  esto identifica una muestra. Pintarla de amarillo diría algo que el POE no
  dijo.
- **El rótulo amarillo del lote sigue puesto.** Entre el muestreo y el inicio
  del análisis el material avanzó en el circuito pero sigue en cuarentena, y su
  cartel tiene que decir eso.

Queda fuera, y anotado: RN-09 (envases a muestrear por presentación de producto
terminado) y RN-12 (ventana de «inmediatamente» del granel, D-07). Los dos
aplican a circuitos de producto que todavía no existen.

---

## Stock de insumos (fase 10 recortada) — 2026-09-10

Primer poblamiento de `comercial`. Hasta acá el esquema existía vacío, solo
para fijar la dirección de dependencia.

**Aplicado y verificado contra el proyecto alojado.** Las dos migraciones se
pushearon con `supabase db push` (Postgres 17.6). Sobre la base alojada se
confirmó: las tres tablas nuevas con `ENABLE` y `FORCE` RLS (invariante 3),
`core.tablas_sin_auditoria()` en vacío (invariante 6) y `movimientos_stock` sin
`GRANT` de UPDATE ni DELETE (RN-54). Los tipos del cliente se regeneraron con
`npm run db:types` desde la base real. El circuito funcional —inserts y
rechazos— se verificó con 46 pruebas contra un Postgres local; **no** se corrió
contra la base alojada para no ensuciarla con datos de prueba que el trigger de
auditoría no deja borrar (está en cero para el arranque real).

**Recorte deliberado: el stock no está valorizado.** §4.12.2 define
`costo_unitario` NOT NULL sobre cada movimiento, y en el sistema no hay ningún
dato de costo: `gmp.recepciones.monto` es el total del remito, no un precio por
insumo, y la recepción fiscal de la factura (RN-65) es de una fase posterior.
Poner un costo ahora obligaría a inventarlo. Un stock valorizado con números
inventados es peor que uno sin valorizar: el segundo se sabe incompleto, el
primero se cree exacto. Cuando llegue la valorización, agrega columnas; no
reescribe nada.

### Migraciones

| Migración                                    | Qué trae                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `20260910160000_gmp_bloqueos_lote`           | `gmp.bloqueos_lote`, `gmp.lote_despachable()`, `impedimento_despacho()` |
| `20260910170000_comercial_stock_movimientos` | artículos, libro de movimientos, saldos, kardex, operaciones            |

### Reglas implementadas

| Regla                              | Dónde vive                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| RN-51 solo se despacha lo liberado | `gmp.impedimento_despacho()`, invocada desde `comercial`                        |
| RN-52 el lote bloqueado no sale    | `gmp.bloqueos_lote` + la misma función                                          |
| RN-54 el movimiento no se edita    | sin GRANT de UPDATE/DELETE + `trg_movimiento_inmutable` + anulación por inverso |
| §3.3 ajuste de inventario          | políticas RLS sobre `movimientos_stock` (DT, ADM, GP)                           |

`gmp.bloqueos_lote` se escribió **antes** que el módulo de retiro de mercado a
propósito: el consumidor —los movimientos de salida— nace en la misma tanda, y
sin la autoridad en `gmp` el esquema `comercial` habría tenido que evaluar por
su cuenta si un lote está liberado, que es lo que CLAUDE.md §4 prohíbe. Lo que
falta de la fase de retiro es el disparador automático del bloqueo, no el
bloqueo.

### Tres apartamientos del documento de alcance, con su motivo

1. **La clave primaria de `movimientos_stock` es `uuid`, no `bigserial`.** El
   trigger genérico de auditoría hace `(to_jsonb(new) ->> 'id')::uuid` para
   llenar `core.auditoria.registro_id`. Una tabla de negocio con clave entera
   **rompe la auditoría en tiempo de ejecución**, y la invariante 6 no se
   negocia. El orden del kardex, que es lo que `bigserial` daba, lo da la
   columna `orden` como identidad.
2. **El puntero de anulación va en el movimiento que anula, no en el anulado.**
   §4.12.2 pone `anulado_por_id` en el original, lo que obliga a hacerle UPDATE
   cuando se lo anula — y RN-54 dice que un movimiento no se edita nunca. El
   campo se llama `anula_a_movimiento_id`, «está anulado» se deriva, y la regla
   se cumple sin la excepción que la ponía a prueba. De paso respeta CLAUDE.md
   §6, que reserva el sufijo `*_por` para referencias a `core.usuarios`.
3. **La carga a stock es un acto explícito, no un efecto de la recepción.**
   `gmp.recepciones.cargado_a_stock` existía desde la fase 1 sin que nadie lo
   escribiera; éste es su acto. Un trigger sobre `gmp.lotes_insumo` que
   escribiera en `comercial` habría invertido la dirección de dependencia sin
   que ninguna clave foránea lo delatara.

### Un defecto evitado que vale anotar

La primera versión de la política de levantamiento de bloqueo habilitaba solo a
`DIRECCION_TECNICA` en el `USING`. **Un UPDATE que RLS filtra no falla: afecta
cero filas.** Control de Calidad habría apretado «levantar», no habría pasado
nada, y la pantalla habría informado éxito. Ahora la política deja pasar la
fila a los tres roles que pueden bloquear y el trigger reserva el levantamiento
a DT con un mensaje escrito. El mismo cuidado está en el cliente:
`useLevantarBloqueo` trata «cero filas» como error.

La misma trampa obligó a que `comercial.transferir_deposito()` **no** toque
`gmp.lotes_insumo.deposito_actual_id`: `lotes_insumo_update_circuito` no incluye
a `ADMINISTRACION`, que sí mueve stock. Desde ahora `deposito_actual_id` es la
aproximación de fase 1 —un lote, un depósito— y la existencia por depósito la
contesta `comercial.v_existencias`, que admite que un lote esté repartido.

### Frontend

- **Stock** (`/stock`) reemplaza a «Material en planta». Existencia por
  artículo con desglose por lote y depósito, filtros por bajo mínimo y por
  material retenido. Distingue en la misma fila **cuánto hay** de **cuánto se
  puede despachar**: confundirlos es prometer mercadería que no puede salir.
- **Recepciones** gana la acción «Cargar a stock», con confirmación.
- **Ficha del lote** gana dos paneles: existencia por depósito con transferencia,
  ajuste, descarte y muestra; y bloqueos, con su historial completo incluidos
  los levantados.
- `gmp.v_existencias_recibidas` sigue en la base pero ya no tiene pantalla: la
  existencia real la contesta `comercial`.

### Verificación

`supabase/tests/` levanta un PostgreSQL descartable con `initdb`, reproduce las
dieciséis migraciones desde cero y corre **46 pruebas funcionales** con sesiones
de usuario reales: 46 en verde. Aproximadamente la mitad verifica un rechazo.
Esto destraba lo que la deuda 4 daba por bloqueado: `db reset`, `db diff` y
`test db` piden Docker, pero `initdb` no.

**No reemplaza la suite pgTAP**, que sigue siendo la evidencia de calificación
operacional. Cubre el mismo terreno y hoy corre, que es la diferencia entre
tener una verificación y tener una intención.

---

## Estado del frontend

Aplicación completa sobre las siete tablas, en producción de datos reales desde
el primer día.

- **Ingreso.** Correo y contraseña, sin verificación de correo. El primer
  registro queda como administrador del sistema; los siguientes entran
  desactivados y con una pantalla que explica qué falta (ver D-12).
- **Tablero.** Indicadores accionables, gráfico de ingreso de lotes de 30 días
  (SVG propio, sin biblioteca de gráficos), lotes por estado, y la lista de lo
  que está en cuarentena esperando muestreo.
- **Recepciones.** Alta con sus lotes en un solo formulario, con las
  verificaciones de I.20.1 y la emisión del rótulo de cuarentena en el mismo
  acto.
- **Lotes.** Búsqueda por número interno o lote del proveedor, filtro por
  estado en la URL, ficha con historial de rótulos y avance de estado con
  confirmación.
- **Muestreo.** Formulario de I.50.4 en el orden del POE: primero las cinco
  verificaciones previas, después la muestra. Mientras alguna no esté conforme
  el botón está deshabilitado y la pantalla dice por qué. El tamaño de muestra
  viene sugerido con el criterio que lo produjo a la vista, y apartarse pide
  justificación.
- **Rótulos.** El R.20.2.1 del lote y la etiqueta R.50.4.1 de la muestra se
  imprimen en A6 apaisado con los campos del registro y un QR que lleva a la
  ficha del lote. La hoja de impresión oculta todo lo demás.
- **Maestros.** Catálogo de insumos, proveedores con dictamen de DT, depósitos.
- **Usuarios.** Rol, roles adicionales, sector y baja lógica.
- **Auditoría.** Últimas 200 escrituras con autor, momento, valores y rol de
  base, con las escrituras privilegiadas marcadas.

Diseño: violeta y ciruela, por identidad del cliente. La condición que cualquier
color de marca tiene que cumplir en este sistema es no competir con los cuatro
colores reservados de I.20.2, y la cumple. Barra lateral en escritorio; en
teléfono, barra inferior con las cuatro pantallas de uso diario y un botón «+»
abajo a la derecha que despliega la navegación completa.

Dependencias nuevas, ambas justificadas: `@tabler/icons-react` (la navegación se
apoya en iconos, se usa con guantes) y `qrcode` (el QR del rótulo). El gráfico
del tablero está escrito a mano justamente para no sumar una tercera.

---

## Cuenta de verificación

La verificación del circuito creó la primera cuenta del sistema, y por lo tanto
es la que quedó como administradora:

```
verificacion@nailshow.com.ar
```

La contraseña se entregó por chat. **Hay que rotarla o desactivar la cuenta**
en cuanto el dueño tenga la suya, por la misma razón que las credenciales de la
sección de deuda: quedó en un transcript.

Los datos que cargó esa verificación (un proveedor, un insumo, una recepción y
dos lotes) **no se pueden borrar**: la invariante 1 se aplica también a los
datos de prueba, y así tiene que ser. Están identificados y son pocos.

---

## Carga de materias primas (2026-09-11)

Entraron las **40 materias primas** que faltaban (migración
`20260911140000_carga_materias_primas.sql`). El catálogo pasa de 300 a 340
ítems y por primera vez tiene material real sobre el cual RN-01 y RN-03 se
ejercen: `requiere_protocolo` en las 40, `requiere_pesada_recepcion` en los 29
pigmentos. Esto contesta la mayor parte de D-15.

Verificado contra la base alojada el 2026-09-11: 340 ítems, 41 de tipo
`MATERIA_PRIMA` —los 40 nuevos más `MP-0001` «Nitrocelulosa E 1/2 s», el insumo
de prueba del 2026-09-04 que no se puede borrar por la invariante 1—, con 29
pesadas y 11 sin pesada, todos con protocolo. La auditoría registró los 40
asientos de INSERT con `db_role = 'postgres'`, que es lo correcto para una
migración: no es una escritura privilegiada de las que vigila CLAUDE.md §5.

### Unidad de medida: gramos, y la columna queda nullable

El archivo llegó sin unidad. La migración
`20260911130000_insumos_unidad_medida_pendiente.sql` relajó el `NOT NULL` en vez
de inventar un `kg`, con la misma lógica con la que `gmp.productos` dejó `tipo`
y `forma_cosmetica` en `text`: mejor que la ignorancia se vea a que quede
disfrazada de dato. A cambio, `gmp.fn_validar_lote_insumo` **rechaza la
recepción** de un lote cuyo insumo no tenga unidad confirmada.

La Gerencia confirmó **gramos** para las 40, y
`20260911150000_materias_primas_unidad_gramos.sql` las completó. Verificado: 40
en `g`, **cero ítems sin unidad en todo el catálogo**, y los 40 ya son
recepcionables.

**El `NOT NULL` no se restauró**, aunque la migración `…130000` lo había
anunciado: el catálogo se carga por tandas desde planillas y ya llegó una sin
unidad, así que poder decir «pendiente» sirve de forma permanente; y el
`NOT NULL` nunca fue la protección real —garantizaba que hubiera algo escrito,
no que fuera cierto—, esa es la precondición de recepción, que queda vigente. El
razonamiento completo está en el encabezado de `…150000` y en R-03. La interfaz
que muestra «sin definir» y deshabilita esos insumos en el selector de recepción
queda en su lugar, lista para la próxima tanda incompleta.

D-16 y D-17 quedaron **resueltas** el mismo día (ver R-03 y R-04 en
`docs/DECISIONES_ABIERTAS.md`): gramos, y los ordinales romanos de los pigmentos
se dejan tal cual vinieron por indicación de la Gerencia, anomalías incluidas
—XXIV repetido, y el salto de XXVII a XXXI—, porque son la denominación del
papel y la identidad la lleva `codigo_interno`.

### Lo que sigue abierto: inflamables

`es_inflamable` está en `false` en las 40 por indicación de la Gerencia, «por
ahora». Con fragancias, esencias y monómero en la lista, conviene volver a
preguntarlo y no leer ese `false` como una respuesta. Mientras siga así,
**RN-48 y el depósito exterior `INF` no se ejercen sobre ningún ítem**: la regla
está implementada y sin material al cual aplicarse.

Se dijo que es «editable después», y conviene precisarlo: la base lo permite
—`insumos_catalogo` tiene política de UPDATE para DT, GP y SYS—, pero **no hay
pantalla de edición de insumo**; `/insumos` sólo da de alta. Hoy el cambio va
por migración. Si se espera que lo toquen ellos desde la aplicación, hay que
construir esa edición primero.

---

## Catálogo de productos y cuenta de Nazarena (2026-09-11)

### Los 483 productos están cargados

`20260911170000_carga_productos.sql`. El archivo traía **dos columnas**, código
y nombre, así que `variedad`, `tipo` y `forma_cosmetica` quedaron en NULL: no
hay de dónde sacarlos. `tipo` y `forma_cosmetica` siguen en `text` esperando que
algún archivo fije su vocabulario; éste no lo fijó.

**`origen` pasó a admitir NULL** (`20260911160000`). Estaba
`not null default 'FABRICADO'`, y dejar correr el default habría escrito «esto
se fabrica en planta» en las 483 filas, que es falso —los «Nail Tips» son
importados y los pinceles no se fabrican— y no es cosmético: `origen` decide qué
recorrido de producción le toca al producto. **Cuando se construya el circuito
de producción, la orden tiene que rechazar un producto sin `origen`**, igual que
la recepción rechaza un insumo sin unidad. Esa precondición es parte del alcance
de esa fase; hoy no existe porque no existe el circuito.

**Vida útil 36 meses en los 483**, por indicación de la Gerencia. Escrita en las
filas y no como `DEFAULT` de la columna, para que un producto futuro no nazca
afirmando tres años sin que nadie lo haya dicho de él.

**Cuatro decisiones abiertas salieron de esta carga**, y la primera importa más
que las otras tres juntas:

- **D-18: ~108 de los 483 no son producto cosmético.** Pinceles, fresas, limas,
  tijeras, dappen dishes, nail tips, exhibidores. Están en el catálogo que
  gobierna orden de producción, liberación de lote y retiro de mercado. Hay que
  separarlos, y `tipo` es el lugar (COSMETICO / ACCESORIO).
- **D-19:** los 36 meses son un provisorio; la vida útil sale del estudio de
  estabilidad y es por producto. Y los ítems de D-18 directamente no vencen.
- **D-20:** 36 nombres vienen cortados en 40 caracteres, varios a mitad de
  palabra, y uno con el carácter final dañado (`176`, «DISEí» por «DISEÑO»).
- **D-21:** `136` y `138` traen «no se usa» en el nombre y quedaron activos.

### Nazarena: cuenta creada y nómina cerrada

Cuenta `naza@nailshow.com`, **GERENCIA_PRODUCCION**, sector PRODUCCION, activa.
Creada por el registro público de Auth —que da de alta como OPERARIO
desactivado, porque el rol nunca se lee de los metadatos del alta— y promovida
por `20260911190000_alta_gerencia_produccion.sql`. La promoción va en migración
a propósito: así la asignación de permisos tiene historial en el repositorio.

**Rotar la contraseña.** Se transmitió por chat, igual que la de
`verificacion@nailshow.com.ar`. Una credencial que quedó en un transcript no es
una credencial.

El pedido era «todo menos ver usuarios y auditoría». Auditoría ya estaba cerrada
(`auditoria_select_supervision` es de DT, GERENCIA y SYS). **Usuarios no lo
estaba**: `usuarios_select_authenticated` daba la nómina completa a cualquier rol
con sesión. Esa política tenía un motivo bueno —sin resolver el nombre del autor,
cada registro muestra un uuid— pero pagaba de más: entregaba la ficha entera,
con documento, email, sector y fecha de baja, a quien supiera pedirla por la API.

`20260911180000_nomina_restringida.sql` separa las dos cosas:

- `core.v_nomina` (id, nombre, rol, activo) la lee cualquier usuario con sesión.
  Es lo que la trazabilidad necesita. **Deliberadamente sin `security_invoker`**:
  corre con los privilegios del dueño y no aplica el RLS de la tabla base, que es
  el punto. No es un atajo del tipo que vigila §5 —no hay `service_role`, no
  escribe, y lo que expone es lo que el sistema está obligado a mostrar.
- `core.usuarios` la leen DT, GERENCIA y SYS, más cada uno su propia ficha.
- Las tres vistas que resolvían autor (`gmp.v_muestreos`, `gmp.v_bloqueos_lote`,
  `comercial.v_kardex`) pasaron a unir contra `core.v_nomina`. Se
  reescribieron desde `pg_get_viewdef`, no de memoria, para no perder nada en el
  camino.

Verificado contra la base con `SET LOCAL ROLE authenticated` y sus claims:

| Qué                                      | Resultado                           |
| ---------------------------------------- | ----------------------------------- |
| `core.usuarios`                          | **1 fila** (la suya)                |
| `core.auditoria`                         | **0 filas**                         |
| `core.v_nomina`                          | 2 filas — resuelve nombres de autor |
| `gmp.productos` / `gmp.insumos_catalogo` | 483 / 340                           |
| registrar movimientos de stock           | **sí**                              |
| alta y edición de artículos              | **sí**                              |
| alta de proveedor, maestros técnicos     | **sí**                              |
| leer auditoría, administrar usuarios     | **no**                              |

La navegación ya escondía `/usuarios` y `/auditoria` para su rol, así que el
cambio fue sólo de RLS: la interfaz ya estaba alineada.

---

## Edición de los maestros (2026-09-11)

Faltaba lo más básico y se notaba: el catálogo sólo se podía dar de alta. Los
`es_inflamable` de las 40 materias primas y los `origen` de los 483 productos se
señalaron dos veces como «editables después» sin que hubiera dónde editarlos.

Ahora **al hacer clic en cualquier fila de `/insumos` o `/productos` se abre la
ficha en un modal**, con los mismos campos del alta más un interruptor de
`activo`. Es el mismo componente para alta y edición: separarlos en dos habría
sido duplicar reglas para que después se desincronicen. El `key` del modal
fuerza el remontaje al cambiar de ficha, porque Mantine conserva los valores
iniciales del formulario anterior.

`/insumos` ganó además un buscador por nombre y código. Con 340 ítems, la tabla
sin filtro hacía inservible la edición por fila; `/productos` ya lo tenía.

### El código interno se congela cuando hay existencia

> **Sin efecto desde 2026-10-30 (D-codigo-editable-1):** el código se puede
> cambiar con lotes o stock; `comercial.fn_articulo_sigue_insumo` lleva el
> cambio al SKU y la descripción del artículo.

`20260911200000_maestros_identidad_del_codigo.sql`. Es el único campo que la
edición no puede dejar suelto.

`codigo_interno` no es un atributo, es la identidad de negocio. Cuando un insumo
entra a stock por primera vez, `comercial.articulo_de_insumo()` copia ese código
como `sku`. La copia es deliberada —el artículo es de `comercial` y no puede
depender de `gmp` fila por fila— pero significa que cambiar el código después
deja el SKU citando un código que ya no existe, sin que falle nada: simplemente
dejan de coincidir.

Propagar el cambio a `comercial.articulos` desde un trigger de `gmp` invertiría
la dirección de dependencia de la invariante 7, que es exactamente el motivo por
el que `articulo_de_insumo()` vive en `comercial`. Así que el criterio es otro:
el código se corrige mientras el insumo sea sólo una ficha, y se congela en
cuanto tiene lotes o artículo de stock. Un error de tipeo se arregla el día que
se carga; si ya hay material recibido contra ese código, el código es el que
figura en el papel.

El resto de la ficha se edita siempre, y la auditoría guarda el valor anterior
de cada campo (RN-50).

**`gmp.productos` todavía no lleva el resguardo equivalente** porque nada copia
su código: no hay lotes de producto ni artículo de stock de producto terminado.
Cuando se cree cualquiera de los dos, **hay que espejar este trigger ahí**.

### Verificación

Con la sesión de Nazarena (`SET LOCAL ROLE authenticated` y sus claims), en una
transacción revertida al final para no ensuciar la auditoría, que es append-only:

| Caso                                                | Resultado     |
| --------------------------------------------------- | ------------- |
| editar ficha de insumo (nombre, unidad, inflamable) | OK            |
| cambiar código de un insumo sin lotes ni stock      | OK, editable  |
| cambiar código de un insumo con artículo de stock   | **rechazado** |
| editar ficha de producto (origen, tipo, activo)     | OK            |

Confirmado después que no quedó ninguna fila tocada ni asiento de auditoría de
la prueba.

---

## Qué sigue

0. **RETOMAR ACÁ — separar producto cosmético de accesorio (D-18).** Es lo que
   dejó pendiente la carga del catálogo, y bloquea al circuito de producción:
   hoy `gmp.productos` tiene 108 herramientas conviviendo con los cosméticos, y
   una orden de producción sobre un pincel no significa nada. Se resuelve
   poniendo vocabulario en `tipo` (COSMETICO / ACCESORIO) en cuanto la Gerencia
   confirme, y de paso es la ocasión de promover `tipo` a enum, que era el plan
   desde que se creó la tabla. Detrás vienen D-19 (vida útil real), D-20
   (nombres truncados) y D-21 (dos ítems a desactivar).

   Después: el circuito de **producción para stock** —registrar qué se produjo y
   qué insumos consumió (baja por `SALIDA_CONSUMO_PRODUCCION`, hoy bloqueada en
   `comercial.fn_validar_movimiento` a la espera de este circuito)—. Quedó
   pendiente de decidir: consumo solo, o consumo + entrada de producto terminado
   al stock (esto último arrastra presentaciones y numeración de lote, bloqueada
   por I.40.25 / D-04). **Cuando se construya, la orden de producción tiene que
   rechazar un producto sin `origen`**, que hoy está en NULL en los 483.

1. **Circuito de stock contra la base alojada, con datos reales.** El DDL ya
   está aplicado y lo estructural verificado en producción, pero el circuito
   funcional (cargar una recepción a stock, transferir, bloquear, anular) se
   probó contra un Postgres local, no contra la alojada, para no dejarle datos
   de prueba imborrables. Conviene correrlo una vez apenas entre el primer lote
   real, o con datos de prueba si se acepta que quedan.

2. **Control de calidad de insumos (I.50.5)** con especificaciones (§4.6) y el
   motor de evaluación de §7.3. Es lo que hoy hace que `EN_ANALISIS → APROBADO`
   sea un botón y no un dictamen: falta la contraparte de lo que se acaba de
   hacer con el muestreo. **Ojo:** choca con D-02, que define quién firma el
   veredicto, y esa la contesta Dirección Técnica.
3. **Suite pgTAP.** `core.verificar_invariantes()` ya contesta las cinco
   invariantes exigibles; falta envolverla en pruebas que fallen el merge. Es
   barato y es evidencia de calificación operacional. Requiere conexión SQL
   directa, y la contraseña de la base es una de las que hay que rotar.
4. **Firma electrónica.** Bloqueada por D-01.
5. **No conformidades (PG.60.18).** El muestreo ya registra signos de no
   conformidad y varios mensajes de error remiten a ese procedimiento, pero el
   módulo no existe. Cada mensaje que dice «corresponde abrir una no
   conformidad» es hoy una instrucción al operario, no un flujo del sistema.

### Diferido, no descartado

- Firma electrónica con hash canónico + script de verificación en Python
- Separación de funciones configurable (§3.4 del alcance)
- Suite pgTAP completa
- Módulo `comercial`

---

## Trampas conocidas

- **Recursión infinita en RLS.** `core.rol()` debe leer el rol del _claim del
  JWT_, no consultar `core.usuarios`. Una política de `core.usuarios` que
  consulta `core.usuarios` recursa sin fin. Ya está en `CLAUDE.md` §7.
- **Cambio de rol y token.** Un cambio de rol no surte efecto hasta la renovación
  del JWT. Por eso una baja de usuario debe además revocar sesiones.
- **El hook de JWT no basta con declararlo en `config.toml`.** Hay que aplicarlo
  al proyecto alojado con `supabase config push`.
- **Columnas generadas:** `date + interval` devuelve `timestamp` y necesita cast
  explícito a `date`.
- **`current_user` dentro de una función SECURITY DEFINER** es el dueño de la
  función, no quien pidió la operación. Costó un defecto real en la columna
  `db_role` de la auditoría. Para saber quién pidió la escritura hay que leer el
  claim `role` del JWT o el GUC `role`, que sí sobreviven al cambio de contexto.
- **El generador de tipos no conoce los triggers.** Una columna `NOT NULL` sin
  `DEFAULT` que llena un `BEFORE INSERT` sale como obligatoria en el tipo del
  cliente. Se resuelve con un `DEFAULT` vacío que el trigger pisa siempre.
- **PostgREST no da transacción entre llamadas.** El alta de recepción con sus
  lotes son varias llamadas: si falla la segunda, la recepción ya quedó escrita
  y no se puede borrar. Cuando el circuito crezca, esa operación pasa a una
  función de base.

---

## Deuda y riesgos abiertos

### 1. Rotar credenciales — pendiente, con prioridad

Durante la sesión del 2026-09-04 se pegaron en el chat, y por lo tanto quedaron
en el transcript:

- el **personal access token** de Supabase (`sbp_…`), que administra toda la cuenta
- la **contraseña de la base** del proyecto

Ambas hay que rotarlas:

- PAT: Dashboard → Account → Access Tokens
- Contraseña: Dashboard → Settings → Database

A eso se suma, desde esta sesión, la contraseña de la cuenta
`verificacion@nailshow.com.ar`, que también viajó por chat y además es hoy la
única cuenta con rol de administrador del sistema. Rotarla o desactivar la
cuenta apenas el dueño tenga la suya.

Esto es más urgente que cortar el acceso de escritura, porque el alcance del PAT
es la cuenta entera, no un proyecto.

### 2. Deriva del historial de migraciones

Se trabaja directo contra el proyecto cloud, sin `db reset`. Si se ejecuta DDL
suelto por `psql`, la base queda en un estado que el repo no describe, y el
control de cambios de GAMP 5 deja de tener respaldo.

**Regla, ahora en `CLAUDE.md` §6:** toda migración se escribe primero como
archivo en `supabase/migrations/` con su encabezado, y recién después se aplica.

### 3. Pasar el acceso a solo lectura cuando entren datos reales

En cuanto el cliente empiece a cargar datos de producción, revocar el acceso de
escritura de las herramientas de desarrollo. Es un cambio de minutos y olvidarlo
es caro.

### 4. Calificación operacional (OQ)

La suite pgTAP completa es la evidencia de OQ bajo GAMP 5. Queda pendiente para
antes de producción, no antes del demo. **No está bloqueada por infraestructura:**
pgTAP corre contra esta base. Es una decisión de alcance, no una limitación.

---

## Decisiones abiertas que van a bloquear más adelante

El detalle completo, con quién decide y qué bloquea cada una, está en
`docs/DECISIONES_ABIERTAS.md`. Resumen:

Ninguna bloquea la fase 1 recortada. Las dos primeras requieren decisión de
Dirección Técnica, no del equipo de desarrollo.

1. **Estándar de firma electrónica** (§9.2 pregunta 8 del alcance): ¿equivalencia
   con firma digital de la Ley 25.506, o firma electrónica avanzada con
   trazabilidad? Cambia la infraestructura de forma sustancial. Bloquea la firma.
2. **Inconsistencia 12** (§10): ¿el veredicto de calidad lo escribe Control de
   Calidad o Dirección Técnica? Define el sujeto de la política RLS sobre
   `controles_calidad.veredicto`.
3. **POE I.40.25 ausente**: regla de formación del número de lote. Bloquea producción.
4. **POE I.20.3 ausente**: criterio de rotación de stock. Bloquea expedición.
5. **PG.60.1 v03**: el organigrama vigente declara 7 personas y la nómina real es
   de 11. La matriz de permisos deriva de él. Bloqueante para producción.

---

## Contexto humano

Hay un contacto dentro de la planta que va a dar feedback iterativo. Vale oro,
pero sus pedidos van a chocar con las invariantes. El clásico:

> «¿No se puede editar este registro que quedó mal cargado?»

La respuesta correcta no es hacerlo ni negarse en seco. Es el camino que los
propios POE ya definen: **registro rectificativo que apunta al original, con no
conformidad abierta según PG.60.18**. El dato erróneo queda visible junto a su
corrección, que es exactamente lo que BPF pide.

Ceder una vez ahí destruye el valor probatorio del sistema entero, y no de forma
gradual: si existe una credencial capaz de alterar un registro firmado, ningún
registro del sistema prueba nada. El razonamiento completo está en §3.5 del
documento de alcance y vale leerlo entero antes de la primera conversación
incómoda.

---

## Saldo inicial de apertura (2026-09-16, sin verificar contra la base)

Implementado a partir de `docs/ESPEC_SALDO_INICIAL.md`. Cinco migraciones
nuevas, en este orden (dos van solas por la restricción de Postgres de no usar
un valor de enum agregado en la misma transacción que lo agrega):

| Migración                                                 | Qué trae                                                                                                                                            |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260916120000_gmp_estado_saldo_apertura`                | agrega `SALDO_APERTURA` a `gmp.estado_calidad_enum`                                                                                                 |
| `20260916130000_gmp_migracion_apertura`                   | `gmp.migracion_apertura`, columnas nuevas en `lotes_insumo`, exención del circuito de calidad para ese estado, depósito `APE`, color de rótulo AZUL |
| `20260916140000_comercial_tipo_movimiento_saldo_apertura` | agrega `ENTRADA_SALDO_APERTURA` a `comercial.tipo_movimiento_enum`                                                                                  |
| `20260916150000_comercial_cargar_apertura_a_stock`        | `comercial.cargar_apertura_a_stock()`, `comercial.deshacer_apertura()`                                                                              |
| `20260916160000_carga_saldo_apertura`                     | los datos: 336 de 647 renglones de `inventario_apertura.csv`, generados por `scripts/apertura/generar_migracion.mjs`                                |

**No se aplicaron todavía** (`supabase db push` pendiente) ni se corrieron
contra el proyecto alojado: esta sesión no tuvo acceso a la base. Antes de
darlas por buenas falta lo de siempre — `db push` y, si hay pgTAP para el
circuito de lotes, correrlo.

**Apartamiento deliberado de §6 del documento de la carga.** El documento pide
que la carga se deshaga con `delete from movimientos where migracion_id = …`.
Eso borra un registro de negocio, y la invariante 1 de CLAUDE.md (más RN-54) lo
prohíben sin excepción para scripts de migración; `comercial.movimientos_stock`
ni siquiera tiene GRANT de DELETE. `comercial.deshacer_apertura()` cumple el
mismo requisito —reversión completa en una sola llamada— anulando cada
movimiento con `comercial.anular_movimiento()` (ya existente, RN-54), no
borrándolo. El razonamiento completo está en la cabecera de `…130000`.

**Cobertura real: 336 de 647 códigos (52%).** Los 294 restantes —herramientas,
mobiliario (código `550`), merchandising, libros, y materias primas/semielaborados
que la planilla trae pero que todavía no están en `gmp.insumos_catalogo`— quedan
fuera a propósito: clasificarlos (`tipo_insumo_enum`, `requiere_protocolo`,
`es_inflamable`) es una decisión de catálogo que le corresponde a la Gerencia, no
algo que se pueda inferir de un nombre de planilla. Lista completa en
`scripts/apertura/pendientes.md` y las tres decisiones abiertas D-22, D-23 y D-24
de `docs/DECISIONES_ABIERTAS.md`. El color de fila del CSV (`color_origen`) se
guardó como metadato crudo sin interpretar: su significado también está abierto
(D-22).

**Reconciliación de conteo.** El CSV adjunto trae 647 renglones parseables; el
documento de la carga declara 650. La diferencia (3) es de la transcripción del
archivo a este repositorio, no de la lógica de importación; si aparece el xlsx
original convendría re-generar `scripts/apertura/inventario_apertura.csv` desde
la fuente y volver a correr el generador.

---

## Front de pedidos para quien carga y quien revisa (2026-09-23, sin verificar contra la base)

Sólo front, sin migraciones: todo corre sobre `20260917120000`. Dos usuarios con
preguntas distintas: quien **carga** pedidos (Administración, «Mati», todavía sin
cuenta) y quien los **recibe** y decide qué comprar (Gerencia de Producción,
Nazarena).

- **`/pedidos`** es una bandeja por estado —para revisar, en producción,
  borradores, cerrados— con la vista en la URL. Arranca en «borradores» para
  Administración y en «para revisar» para GP/DT. Ordena por entrega.
- **Alta en un solo formulario** (`FormularioPedido`), con productos incluidos y
  dos salidas: guardar borrador o enviar a producción. Cabecera primero, todos
  los renglones en un único INSERT, y recién después la confirmación: si algo
  falla queda un borrador, nunca un pedido enviado a medias.
- **Ficha del pedido.** Botones del paso siguiente en vez de un selector libre
  de estado. Renglones editables sólo en borrador. Marca los productos **sin
  lista de materiales**: antes la ficha decía «se puede fabricar» también
  cuando ningún producto tenía lista, que es «no sé», no «hay».
- **Compras pendientes (`/compras`)**, primera pantalla sobre
  `comercial.avisos_compra`. Desde los faltantes se anota uno o todos; la
  lista sigue por comprar → pedido al proveedor → resuelto, o descartado con
  motivo. Avisa cuando el mismo insumo está anotado para dos pedidos, porque
  cada uno se explotó contra el mismo disponible.

### Pendientes de base que este front deja a la vista

1. **Transiciones de estado sin control en la base.** La pantalla sólo ofrece
   el paso siguiente, pero `pedidos_actualiza` deja poner cualquier valor, y
   los renglones se pueden editar con el pedido ya enviado. Falta un trigger.
2. **`avisos_compra.resuelto_por` lo llena el cliente.** No tiene default ni
   trigger; el autor real igual queda en `core.auditoria`.
3. **Numeración de pedido** sugerida por el cliente (`P-0001`), protegida sólo
   por el UNIQUE. No es comprobante fiscal, así que RN-55 no aplica, pero un
   contador en base sería más limpio.
4. **La explosión cubre sólo acondicionamiento.** El granel sigue en cero hasta
   que `gmp.productos` tenga contenido por unidad.
5. **Rol de quien carga pedidos.** Se asumió `ADMINISTRACION`, que es el que la
   matriz §3.3 habilita para «Registrar pedido» y el que PG.60.1 asigna a
   «Recepción de pedidos». Falta confirmarlo y crear la cuenta.

**No se verificó contra la base alojada**: los tipos no conocen estas tablas
(siguen los tipos puente de `consultasComercial.ts`) y esta sesión no tuvo
acceso. Antes de darlo por bueno: confirmar que `20260917120000` está aplicada,
`npm run db:types`, y recorrer el circuito con una cuenta de cada rol.

---

## Recetas de C.V.D., faltantes sumados y «Terminado» (2026-09-23, sin aplicar)

Tres migraciones nuevas, **escritas y reproducidas desde cero sobre PGlite**
(Postgres 18 en WASM, instalado fuera del repo porque esta máquina no tiene
Postgres ni Docker), con 23 pruebas funcionales en verde usando sesiones reales
de Gerencia de Producción y de Administración. **No se aplicaron** al proyecto
alojado (`supabase db push` pendiente) ni se regeneraron los tipos.

| Migración                                                   | Qué trae                                                                                                              |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `20260923120000_gmp_lote_consumible_en_produccion`          | `gmp.impedimento_consumo()`: qué lote se puede usar en producción (incluye saldo de apertura, R-05)                   |
| `20260923130000_comercial_consumo_y_faltantes_consolidados` | disponible recalculado, `faltantes_en_curso()`, `pedido_consumos`, `terminar_pedido()`, estados del pedido en la base |
| `20260923140000_carga_lista_materiales_cvd`                 | 91 renglones de lista de materiales para 25 productos, generados desde la hoja C.V.D.                                 |

**Esto cierra los pendientes 1 de la sección anterior**: la base ahora controla
las transiciones del pedido, los productos solo se tocan en borrador, y
`CUMPLIDO` solo se alcanza con «Terminado».

### Circuito

1. Administración carga el pedido. Los productos con receta aparecen primero en
   el selector.
2. Al enviarlo, aparece en la bandeja de Gerencia de Producción. La ficha dice
   qué falta; `/pedidos` muestra **el total sumado de todos los pedidos en
   curso**, con lo que aporta cada pedido debajo de cada insumo. Se suma la
   necesidad antes de comparar con el stock: sumar faltantes por pedido da un
   número falso.
3. «Terminado» abre la receta con cantidades editables. Una diferencia exige
   motivo, y se puede agregar un insumo que no está en la receta. Al confirmar,
   en una sola transacción: registra el consumo teórico y real, baja stock lote
   por lote (vence primero, R-06) y cierra el pedido. Si algo no alcanza, no
   baja nada y dice qué falta.

Un `SALIDA_CONSUMO_PRODUCCION` solo se acepta si apunta a un consumo registrado
del mismo insumo y no excede lo declarado: no hay baja suelta que ningún pedido
explique. El producto terminado **no** entra al stock (sigue D-04).

### Carga de recetas

Cadena reproducible en `scripts/lista_materiales/`: `extraer_cvd.mjs` (xlsx →
`cvd_celeste.csv`, solo celdas celestes), `decisiones.mjs` (qué bloque es qué
producto, en qué unidad está cada cantidad, con qué densidad se convierte, cada
una con su razón), `generar_migracion.mjs` (→ migración + `pendientes.md`). El
xlsx es el mismo de la carga de apertura (mismo sha256). Los líquidos se pasan a
gramos con `gmp.densidad_a(…, 20)` y la columna nueva
`materiales_acondicionamiento.origen` guarda celda, unidad original y densidad.
113 renglones quedaron afuera con su motivo (D-27); las unidades leídas esperan
confirmación (D-28).

### Lo que va a pasar al usarlo hoy, y por qué

**El saldo de apertura no es un conteo (D-26).** La carga del 22/09 guardó la
cantidad del envase de compra: 1 g de alcohol, 1 g de agua. Con eso, casi todo
va a figurar como faltante y «Terminado» va a rechazar. El circuito está bien;
los saldos no. Hace falta un conteo físico cargado como ajuste de inventario.

### Para aplicarlo

1. `supabase db push` (las tres en orden).
2. `npm run db:types`, y borrar los tipos puente de `consultasComercial.ts`.
3. Recorrer el circuito con la cuenta de Nazarena y una de Administración.
4. Crear la cuenta de Mati con rol `ADMINISTRACION` (supuesto, ver la sección
   anterior).

### Pedido del codirector técnico, sin hacer

~~Cargar fórmulas en %V/V además de %P/P.~~ Hecho el 2026-10-28
(`20261028120000`, D-consumo-orden-1): `gmp.formulas_fabricacion.base_porcentaje`
dice cómo se lee `porcentaje_pp`, y `gmp.calcular_lote` lo respeta.

### Segunda tanda del mismo día: insumos faltantes, unidades y saldo provisorio

Por indicación del codirector técnico, dos migraciones más, también **sin
aplicar** y reproducidas desde cero en PGlite (24 pruebas de pedidos + 14 de
conteo, en verde):

| Migración                                                          | Qué trae                                                                                       |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `20260923135000_gmp_alta_insumos_listas_materiales`                | 25 insumos nuevos (cierres, etiquetas, cremas, primer/bonder/removedor a granel); esencia a ml |
| `20260923150000_comercial_conteo_inventario_y_apertura_provisoria` | `conteos_inventario`, `registrar_conteo()`, saldo provisorio de 66 materias primas             |

`20260923140000` (recetas) se regeneró antes de aplicarse: ahora son **142
renglones en 26 productos**. El orden de aplicación es 120000 → 130000 → 135000
→ 140000 → 150000.

**El saldo de apertura sigue siendo una estimación (D-26).** Se corrigió a
«1 envase × contenido» de la planilla (monómero ≈ 182 kg, agua ≈ 10 kg), como
conteo provisorio y a nombre del codirector técnico, con ajuste de inventario:
el 1 original queda en el kardex. La pantalla **Conteo de inventario**
(`/conteo`) imprime la planilla para el depósito y carga lo contado; cada
conteo lleva el saldo a lo contado con un ajuste sobre el lote de apertura, y
nunca toca lotes con recepción.

Criterios propios a confirmar: D-29 (granel líquido en ml,
inflamables, densidad del alcohol del sanitizante, toalla).

### Acceso a la base desde esta máquina (2026-09-23)

**Las cinco migraciones del 2026-09-23 siguen sin aplicar.** En la máquina
Windows del codirector técnico la CLI está logueada con una cuenta que **no**
ve el proyecto de la app:

- Proyecto de la app: `yxpzsxkefqfuhyvslkfw`, en la organización del
  colaborador que lo administra. Es al que apunta `.env`.
- Proyecto que ve la CLI: `ungcuiiuqkmdjcaeyzae`, también llamado
  «NailsShow», de la cuenta del codirector técnico. Se creó por error y está
  **pausado**. `supabase/.temp/linked-project.json` apunta a él: **no hacer
  `db push` con ese vínculo.**

Camino acordado: que el dueño de la organización invite al codirector técnico
(Team → Invite), y recién entonces `supabase login` + `supabase link
--project-ref yxpzsxkefqfuhyvslkfw`. Ojo: `npm run db:types` redirige a
`src/lib/database.types.ts` y, si la CLI falla, deja ese archivo **vacío**. Se
restaura con `git checkout -- src/lib/database.types.ts`.

**Actualización, mismo día.** Apareció un token con acceso al proyecto de la
app y la CLI quedó vinculada a `yxpzsxkefqfuhyvslkfw`. Estaban pendientes 12
migraciones (desde `20260921090000`), no solo las del 23/09. En la base real no
había ninguna DT titular marcada, así que la carga de saldo de apertura
(`20260922200000`, todavía sin aplicar) se corrigió para asentarse a nombre de
la Dirección Técnica activa: la titular si existe, si no la suplente. Decisión
del codirector técnico.

---

## Pedidos del codirector técnico en espera (2026-09-24)

Anotados para charlarlos antes de encarar; **no empezar sin esa conversación**.

1. **Dar de baja un lote o el stock de una materia prima que no se usa.**
   Ojo al hablarlo: por las invariantes 1 y 8 y por RN-54, un lote o un
   movimiento no se borra. Lo que existe hoy y probablemente cubre el pedido:
   descarte (`SALIDA_DESCARTE`, con motivo) para sacar el stock, y desactivar
   el insumo en el catálogo para que deje de ofrecerse. Hay que ver qué
   necesita exactamente: que no aparezca en listas, que no cuente en faltantes,
   o que salga del depósito.
2. **Entorno «Tercerizado»** (especificado por el codirector técnico el
   2026-09-24). Nail Show hace producción para terceros (p. ej. «Navi»):
   - **Entorno aparte para Nazarena**, con colores un poco más oscuros, para
     que se distinga a simple vista de Nail Show.
   - **Clientes tercerizados en cuadritos.** Al elegir uno se ve, simple, su
     stock, su producción y sus pedidos.
   - **Stock aparte** con insumos de nombre genérico («envase cristal 100 cc»),
     **sin proveedor**: los proveedores son surtidos e imposibles de registrar
     uno por uno.
   - **Insumos compartidos** (alcohol, etc.): pueden ser stock del tercerizado
     o de Nail Show, y Nazarena **elige de cuál** consumir.
   - **Ingreso de stock = recepción automática**, sin pestaña de recepción: al
     agregar stock. El control de calidad lo hace la DT igual que con el resto.
   - **Pedidos**: Matias elige «Nail Show» o «Tercerizados»; en tercerizados,
     elige el cliente y puede **agregar un cliente nuevo** (que a Nazarena le
     aparece en los cuadritos).
   - **Vista constante para Nazarena** de los pedidos de Nail Show y de los
     tercerizados, lo más gráfica y amigable posible.
   - **Quitar stock** por roto, discontinuado, etc.
   - **Reservar insumos** para un cliente, sea Nail Show o un tercerizado.

   Respuestas del codirector técnico (2026-09-24):
   - **Productos del tercerizado**: pueden ser totalmente nuevos o un producto
     que Nail Show ya fabrica con otra etiqueta. Las dos opciones.
   - **De qué stock se consume**: al pasar el pedido a «En producción», el
     sistema le pregunta a Nazarena, insumo por insumo, si sale del stock de
     Nail Show o del del tercerizado.
   - **Colores más oscuros**: solo dentro de la sección Tercerizados.
   - **Front y back** de todo.

   **Hecho** el 2026-09-24 (20260924150000 a 150300, aplicadas). Ver la sección
   «Tercerizados» más abajo.

3. **Procedimiento de cada fórmula** (2026-09-24). Al preparar el lote tiene que
   aparecer el «Procedimiento» de la fórmula de ese SKU, editable por
   Nazarena, el codirector técnico y Anabella (DT titular). El texto está en
   los POE de cada producto. **Hecho** el 2026-09-24 (20260924140000, versionado).

4. **Stock de seguridad y punto de pedido por SKU** (2026-09-24). Planilla
   `Stock_Seguridad_ROP_NailShow(1).xlsx` (603 SKU; SS, ROP, demanda mensual
   y lead time por SKU, metodología en su hoja LEEME). Que Nazarena vea, por
   SKU, qué tiene que producir o pedir, **desagregado** entre lo que falta
   para el stock disponible y lo que falta para el stock de seguridad. El SS se
   cubre de a poco, según pueda: **Nazarena edita cuánto puede producir**
   (meta propia de SS por SKU), la de la planilla queda como referencia.
   Decisión: el stock de producto terminado sale de un **depósito de PT en
   fábrica** (como Calle 5), con stock inicial contado, que suma la producción
   para stock y descuentan los pedidos entregados.
   **Hecho** el 2026-09-25 (20260925100000/100100). Ver la sección «Stock de
   seguridad» más abajo.

5. **Batch record en PDF, generado por lote** (2026-09-24). Para la DT
   (codirector técnico y Anabella): descargar el batch record de cada lote,
   que es la suma de todos los registros del proceso. Se **genera al
   descargarlo** desde los datos guardados en cada paso, no se va acumulando.
   Tiene que ser **idéntico a los modelos** de `C:UsersSikulOneDriveDocumentosNailShowPOE´S`
   (controles de calidad y especificaciones de cada proceso hasta la puesta
   en venta). La DT solo marca «aprobado» y ya se puede vender; la firma
   física del batch record queda pendiente aparte.
6. **Procedimientos y especificaciones faltantes.** Nazarena, el codirector
   técnico y Anabella escriben procedimientos (ya está, punto 3) y
   **especificaciones**; para Nazarena la especificación es opcional y la
   completa la DT. Todo entra en el batch record.
7. **Precios y descuentos** (hoja «UTILIDAD» de la planilla de inventario):
   cargar los precios de todos los productos; Matias pone un **descuento por
   cliente**, general o por producto, y puede **cambiar los precios** en
   forma definitiva desde una pantalla.
8. **Rol «Ventas» para Matias**, distinto del de Nazarena.
9. **Stock y Recepción unificados** para Nazarena: una sola pestaña Stock,
   desde donde carga la recepción.
10. **Inicio de Nazarena**: saludo, pedidos pendientes y un calendario con las
    fechas.
11. **Planificación**: calendario de pedidos donde Nazarena elige el día de
    producción y cuántos días se extiende, y un **diagrama de Gantt** con lo
    que se produce, por cuántos días, en paralelo, para estirar o recortar.
12. **Trazabilidad completa del lote producido** (qué caja, qué proveedor…).
    Choca con D-04: no hay lote de producto terminado mientras falte el POE
    de numeración.
13. **Diego, administración contable**: pestañas Stock, Facturas y Ventas;
    inicio con gráficos de ventas y facturación (barras y torta); Ventas con
    todos los movimientos de dinero (efectivo, transferencia, cheque…).
14. **Destino del producto aprobado**: «Mayorista», «Depósito Calle 5»,
    «CABA» u «Otro». Calle 5 se actualiza solo (solo productos Nail Show).
    Silveira, «Encargada de stock final» (rol ENCARGADA_STOCK, ya existe),
    corrige ese stock si falta o sobra.
15. **Cantidad producida en «Terminado»**: si se produjo menos, el pedido
    queda incompleto y pendiente para Nazarena; si se produjo de más, el
    sistema pregunta adónde va el sobrante (stock de seguridad en Nail Show,
    Calle 5, u otro).
16. **Ventas sin factura: NO se construye.** Se pidió poder vender «en negro»
    (sin factura, descontando stock). Una función para que una venta no
    llegue a ARCA facilita evasión fiscal y no va en este sistema. Lo que sí
    rige: toda salida de mercadería descuenta stock con su registro.

**Orden acordado:** facturación (front) → Tercerizados → stock de seguridad →
el resto de la cola. Todo front y back, commiteado y en servicio.

---

## Facturación electrónica ARCA (2026-09-24, en homologación)

Emisión de facturas desde los pedidos a través de Afip SDK. **Ambiente de
homologación**: el CUIT es el de demostración de Afip SDK (20409378472), no el
de Nail Show, y los comprobantes no son fiscales.

| Pieza                                          | Qué es                                                                                                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260924130000_comercial_clientes_y_facturas` | clientes con condición frente al IVA, precio en los renglones, configuración fiscal, `comercial.facturas`, `preparar_factura()`, `registrar_resultado_factura()` |
| `supabase/functions/emitir-factura`            | Edge Function: recibe `pedido_id`, pide el número a ARCA, envía y registra                                                                                       |
| `supabase/functions/_shared/arca.ts`           | armado y lectura de los cuerpos de Afip SDK, sin Deno, probado con Vitest                                                                                        |

**Formas de la API verificadas, no supuestas**: documentación de Afip SDK más
llamadas reales en homologación (auth, FECompUltimoAutorizado, FECAESolicitar,
FECompConsultar, FEParamGetCondicionIvaReceptor). ARCA contesta HTTP 200 aunque
rechace: el resultado se lee de `Resultado` y los motivos de Observaciones y
Errors.

**Qué se probó.** 10 pruebas unitarias del armado con respuestas reales, y 18
de punta a punta: la base local con la migración, y emisiones reales en
homologación (B a consumidor final, A a responsable inscripto y a
monotributista, un rechazo 10016 registrado con su motivo, inmutabilidad,
permisos).

**Tres cosas a decidir** (D-30, D-31, D-32): A y no B a monotributistas (ARCA
rechaza B); quién emite (GERENCIA_PRODUCCION agregado a la matriz por
indicación); y que antes de producción el resultado no lo pueda registrar la
sesión del usuario.

**Front hecho y en servicio** (2026-09-24): clientes, precio por renglón,
«Emitir factura» en la ficha del pedido y listado de facturas.

**Ojo con homologación.** El CUIT de demostración es compartido por todos los
usuarios de Afip SDK. Si otro emite una Factura B con fecha posterior a hoy,
ARCA rechaza la nuestra con 10016 (número o fecha) hasta que pase esa fecha:
pasó el 2026-09-24 con una B de otro usuario fechada el 25/09. No ocurre con
el CUIT propio en producción.

**Camino a producción (2026-12-17).** Cuatro partes, cada una en su PR:

1. **Emisores y puntos de venta** (`20261217130000`): pestaña «Emisores» en
   Facturas, punto de venta por emisor y canal, emisor sugerido según el cobro,
   tope del monotributo. Ver D-37. Prueba: `probar_emisores.mjs`.
2. **IVA sobre el total** (`20261217140000`): neto e IVA salen del total con IVA
   de cada alícuota, como en Holistor. Cada renglón guarda precio de lista,
   bonificación y subtotal con IVA, y su neto cierra exacto con el de la factura.
   Prueba: `probar_iva_total.mjs`, con dos facturas reales de Holistor. Falta
   confirmar en homologación que ARCA acepta esos importes.

3. **Factura imprimible con QR** (`20261217160000`): «Ver / imprimir» en cada
   comprobante autorizado (`/facturas/:id/imprimir`), A4, con los datos de emisor
   y receptor guardados al emitir. Ni pendientes ni rechazadas (RN-58). En
   producción no se emite si al emisor le faltan domicilio, Ingresos Brutos o
   inicio de actividades. Pruebas: `probar_factura_imprimible.mjs`,
   `facturaImpresa.test.ts` y `e2e/factura-impresa.spec.ts`. El N° de cliente y
   el renglón de envío no se imprimen: no existen en la app.

4. **Nota de crédito sobre una factura de Holistor** (`20261217170000`): botón en
   «Facturas». La Edge Function consulta la original en ARCA (FECompConsultar),
   guarda la respuesta en `comercial.facturas_externas` y emite la nota, total o
   parcial, en el punto de venta de la app. No entra en la cuenta corriente: la
   factura original tampoco está. Ver D-nc-factura-holistor-1. Prueba:
   `probar_nota_credito_externa.mjs`. Falta emitir una en homologación.

**Documento de la factura de compra** (`20261217180000`, 2026-12-17): en «Cargar
comprobante» se adjunta el PDF o la foto, se ve en pantalla y el QR de ARCA
completa tipo, número, fecha y total (`comprobanteCompra.ts`, con jsQR: en el
navegador, sin servicio externo). El neto y el IVA no están en el QR: en un PDF
se buscan por cuenta exacta; si no cierran, se completan a mano. El archivo queda
en el almacén privado `comprobantes-proveedor`, con su SHA-256 como nombre, sin
reemplazo ni borrado. Pruebas: `probar_adjunto_comprobante.mjs`,
`comprobanteCompra.test.ts`, `e2e/factura-compra.spec.ts`.

**Factura X desde la app y bloqueo resuelto (`20261223180000`, 2026-12-23).**
Despacho emite la X con pedido o sin él, y el pedido de venta ya se puede
facturar electrónicamente: pide las cantidades y, autorizada en producción, baja
el stock una sola vez (D-facturacion-iva-total-1, opción 1; D-factura-x-app-1).
Prueba: `probar_emitir_factura_x.mjs`.

**Producción (`20261224120000`).** Emiten Nail Show SRL (punto 4) y Athene del
Plata SRL (punto 3); el emisor de demostración queda de baja y cada cuenta de
fondos tiene su emisor (D-37). Certificados y claves son secretos de la función
(`AFIP_CERT_<CUIT>`, `AFIP_KEY_<CUIT>`). **Falta:** certificado y punto de venta
de Nazarena, y el control diario contra ARCA (FECompConsultar).

---

## Tercerizados (2026-09-24, aplicado y en servicio)

Producción para terceros («Navi» y otros), según la especificación del
codirector técnico (ítem 2 de la cola).

| Pieza                                        | Qué es                                                                                                                                                                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260924150000_comercial_enum_tercerizados` | `ENTRADA_PROVISTO_TERCERO` y motivo `DISCONTINUADO`                                                                                                                                                                                          |
| `20260924150100_gmp_tercerizados`            | `gmp.terceros`; titular del lote (`lotes_insumo.tercero_id`, inmutable); insumos genéricos (`T-nnnnn`); productos del tercero (`TP-nnnnn`, nuevos o con `producto_base_id` y lista copiada); depósito `TER`; `gmp.ingresar_insumo_tercero()` |
| `20260924150200_comercial_tercerizados`      | pedidos de tercero; `pedido_origen_insumos` y `pasar_a_produccion()`; disponible y faltantes por titular; reservas con titular y beneficiario; `ingresar_stock_tercero()`; «Terminado» consumiendo del titular                               |
| `20260924150300_gmp_terceros_paleta`         | el color del cuadrito no puede ser uno de los de rótulo                                                                                                                                                                                      |

**Decisiones de diseño.**

- El titular es un dato del lote, no un stock aparte: kardex, calidad,
  bloqueos y vencimiento funcionan igual para los dos.
- «Sin proveedor» = proveedor genérico «Provisto por <cliente>», creado solo y
  PENDIENTE. La recepción existe (con número) aunque Nazarena no la cargue a
  mano; el material entra en CUARENTENA con rótulo y lo aprueba Calidad.
- RN-01, RN-03 y RN-48 siguen rigiendo para el material del tercero.
- El stock de Nail Show (`v_stock_por_articulo`, `v_disponible_por_insumo`,
  faltantes, compras) ya no cuenta lotes de terceros.
- Reserva: aparta stock de un titular para un beneficiario. Para los pedidos
  del beneficiario está disponible; para los demás no. «Terminado» descuenta
  lo usado de la reserva. El stock de un tercero solo se reserva para él.
- Pedido tercerizado: no pasa a producción sin elegir el origen de cada
  insumo; lo propio del cliente sale siempre de su stock. En «Terminado» se
  puede corregir el origen.

**Front.** Sección `/tercerizados` con fondo y cabecera más oscuros:
cuadritos por cliente, ficha con pestañas Pedidos, Stock (agregar, quitar por
lote, reservas), Productos y Producción. En pedidos: «Para Nail Show /
Tercerizado» con alta de cliente en el momento, insignia de color en la
bandeja, **tablero** por columnas (vista inicial de Producción), selección de
origen al pasar a producción. Reservas también en el Stock de Nail Show.

**Probado.** 33 pruebas en la base local (recepción automática, RN-01/48,
segregación de stock, reservas, origen, «Terminado», permisos, invariantes) y
las suites anteriores sin regresión.

**Defecto previo corregido de paso.** El formulario de movimiento manual
(ajuste y descarte) no mandaba `motivo_tipo`, que la base exige desde
20260917100000: fallaba siempre. Ahora pide «Por qué» (incluye Discontinuado).

**Queda abierto.**

- La calculadora de lote no usa todavía la fórmula del producto base para un
  producto tercerizado con otra etiqueta: hoy hay que elegir el producto de
  Nail Show.
- ~~«Quitar producto» fallaba por el DELETE~~: resuelto en 20260924170000
  (renglón anulado).

---

## Densidad de mezclas en la calculadora de lote (2026-09-24, aplicado y en servicio)

Pedido del codirector técnico: usar la planilla nueva de densidades, que
agrega pares binarios para calcular cuánto se contrae el volumen al mezclar.

| Pieza                                          | Qué es                                                                                                                                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260924160000_gmp_mezclas_volumen_exceso`    | `gmp.pares_volumen_exceso`, `gmp.densidad_composicion`, `gmp.etanol_agua_crc`; `gmp.densidad_mezcla()`, `gmp.densidad_mezcla_formula()`, `gmp.grado_alcoholico_a_pp()`; `calcular_lote()` con densidad estimada (D-33) |
| `20260924160100_carga_mezclas_volumen_exceso`  | generada por `scripts/densidades/generar_mezclas.mjs`: 24 pares, 101 filas CRC, composición de las 5 densidades viejas                                                                                                 |
| `src/features/produccion/calculoLote.ts`       | `densidadMezcla()` y `gradoAlcoholicoAPP()`, espejo de la base                                                                                                                                                         |
| `src/features/produccion/mezclas.fixture.json` | generado desde la planilla: compuestos, pares, 12 resultados de referencia, tabla CRC                                                                                                                                  |

**Los 91 compuestos no cambiaron** (verificado contra la base): lo nuevo son
los pares y la tabla CRC.

**Modelo.** ρ = 1 / [Σ wᵢ/ρᵢ + V^E·Σ wᵢ/Mᵢ], V^E por Redlich-Kister con
Muggianu para más de dos componentes. Par sin datos = ideal (se avisa);
componente sin masa molar = suma volumen, fuera del V^E (se avisa).
«Etanol 96 GL» se descompone en etanol 93,84 % + agua (tabla CRC); «Agua
desionizada», «Isopropanol», «Etanol absoluto» y «Acetato de butilo» son
sinónimos de compuestos de la tabla.

**Pantalla.** La calculadora muestra el volumen real de la mezcla contra la
suma de volúmenes, cuánto se contrae y la densidad estimada del granel; si la
fórmula no tiene densidad medida, el volumen objetivo usa la estimada y lo
avisa. Conversor °GL → % P/P al pie (antes estaba sin implementar a propósito
por falta de tabla).

**Probado.** Base (PGlite) y cliente reproducen los 12 resultados de la hoja
«Mezclas (teoría)» con error < 2·10⁻⁶ g/cm³; °GL 96 → 93,84 y 70 → 62,39.

---

## Borrar pedido, quitar producto y densidad estándar (2026-09-24, aplicado y en servicio)

Respuestas del codirector técnico a las cuatro preguntas del día.

| Pieza                                                      | Qué es                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `20260924170000_comercial_borrar_pedido_y_quitar_producto` | `comercial.eliminar_pedido()` y renglón `anulado`; necesidad, factura, transición, «Terminado» y la regla del tercero ignoran los anulados |
| `20260924170100_gmp_densidad_producto_estimada`            | vigente = densidad medida o estimable; una vigente solo admite cambiar la densidad medida; 377 v1 corregida (R-07)                         |

**Borrar pedido.** No es un DELETE (la auditoría los rechaza en toda tabla de
negocio): el pedido queda CANCELADO con `eliminado_en/por` y motivo, sale de
todas las bandejas, libera sus reservas y descarta sus avisos de compra. No se
borra un pedido terminado ni uno con factura autorizada o en curso.
**Quitar producto** (borrador): el renglón queda anulado y deja de contar; el
mismo producto se puede volver a agregar.

**Productos tercerizados con otra etiqueta**: se confirmó que tomen la fórmula
de Nail Show (se elige el producto base en la calculadora).

Probado: 16 pruebas nuevas en la base local y todas las suites anteriores.

---

## Stock de seguridad y depósito de PT en fábrica (2026-09-25, aplicado y en servicio)

| Pieza                                      | Qué es                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260925100000_comercial_stock_seguridad` | depósito PTF; `ENTRADA_PRODUCCION` en `movimientos_pt` (solo de un pedido terminado, hasta lo pedido); pedidos `para_stock` y entrega (`entregar_pedido()`, también desde stock sin producir); `registrar_conteo_pt()`; `stock_seguridad_sku`, `metas_stock_seguridad` (append-only), `alta_producto_de_sku()`, vista `v_stock_seguridad`; «Terminado» suma a PTF |
| `20260925100100_carga_stock_seguridad`     | generada por `scripts/stock_seguridad/generar_migracion.mjs`: 603 SKU, 458 vinculados con producto                                                                                                                                                                                                                                                                |

**Cuenta** (por SKU): posición = en fábrica − comprometido con clientes
(producidos y no entregados) + en producción para stock. Falta para el
disponible = demanda del lead time − posición; falta para el SS = meta de SS −
lo que sobra de la posición. La suma es el punto de pedido con la meta propia
menos la posición. Los pedidos de clientes sin producir no cuentan: se producen
con su propia cantidad.

**Circuito.** «Terminado» de un pedido de Nail Show suma su cantidad a PTF (los
tercerizados no: el producto es del cliente). «Entregar» lo saca de PTF; un
pedido enviado se puede entregar directo del stock, sin producir. «Producir
para stock» (desde la pantalla de stock de seguridad) arma un pedido para
stock enviado a producción.

**Pantallas.** `/stock-seguridad` (qué producir o comprar, meta de SS editable
con la de la planilla como referencia, alta del producto de un SKU que no está
en el catálogo) y `/producto-terminado` (stock en fábrica, con «Contar» para
el conteo inicial; misma pantalla que Calle 5, que ahora también cuenta).

**Pendiente para usarlo.** Contar el stock inicial en fábrica: hasta entonces
todo SKU figura sin stock. 145 SKU de la planilla no están en el catálogo (67
activos: esmaltes tradicionales, packs, tips): se dan de alta desde la
pantalla, uno por uno, a propósito (que alguien confirme que es un producto).

Probado: 17 pruebas en la base local y las suites anteriores sin regresión.

---

## Cola de pendientes, segunda tanda (2026-09-29)

Pedidos de la conducción del proyecto del 2026-09-29, más el documento
`Requerimientos_App_Administracion_Nail_Show.docx` (carpeta `App/`, fuera del
repo). Siguen la numeración de la cola del 2026-09-24.

### Revisión del stock tal como está hoy

- **Siete entradas de menú** tocan stock: Recepciones, Lotes de insumo, Stock,
  Stock de seguridad, Stock en fábrica, Conteo y Calle 5.
- **Dos libros**: `comercial.movimientos_stock` (insumos, siempre con lote) y
  `comercial.movimientos_pt` (producto terminado, en PTF y C5, lote como texto).
  Se separaron a propósito (cabecera de `20260922230000`): no se unifican.
- **Calle 5 no participa del circuito de pedidos.** «Terminado» suma siempre a
  PTF y `entregar_pedido()` saca siempre de PTF. Calle 5 solo se mueve a mano,
  producto por producto, con «Entra / Sale» en `/punto-venta`.
- **Las reservas son solo de insumos** (`comercial.reservas`, titular y
  beneficiario). No hay reserva de producto terminado.

### Los pedidos

17. **Una sola página «Stock»** que absorbe Recepciones, Stock y Stock de
    seguridad, con pestañas y las rutas viejas redirigiendo a su pestaña. Amplía
    el ítem 9. Solo front. Lotes de insumo queda aparte (es el circuito de
    calidad); Stock en fábrica y Conteo, como pestañas si entran sin apretar.
18. **Comprobante del proveedor en «Nueva recepción»**: Factura A, B, C o
    **sin factura (solo remito)**. Por RN-65 la recepción física (`gmp`) y la
    fiscal (`comercial`) son registros separados y vinculados: el comprobante
    vive en `comercial` y apunta a `gmp.recepciones`, no es una columna de la
    recepción (invariante 7). Con factura: número, fecha, neto e IVA, que es la
    semilla de la cuenta corriente del proveedor y de IVA Compras (ítem 24).
    **Límite:** «sin factura» se registra como tal, visible para Administración
    y auditoría, y no computa crédito fiscal. No se arma un circuito paralelo
    ni se oculta: mismo criterio que el ítem 16.
19. **Pedido de Nail Show contra Calle 5.** Al enviarlo se compara con el
    disponible de Calle 5 (saldo − reservado). Lo que falta se manda a producir
    a Nazarena. La falta se calcula **sumando todos los pedidos en curso antes
    de comparar**, como con los insumos; qué pedido recibe lo que hay lo decide
    una persona (ítem 21).
20. **Destino al terminar la producción**: Calle 5 o queda en fábrica como
    stock de seguridad (PTF). Hoy va siempre a PTF. Absorbe los ítems 14 y 15:
    es la misma pregunta en el mismo momento. Ir a Calle 5 es una transferencia
    PTF → C5 en `movimientos_pt`.
21. **Despacho de Calle 5 por pedido entero**, no producto por producto.
    Silveira (ENCARGADA_STOCK) ve el pedido con lo pedido y lo disponible por
    renglón, marca **completo** o **con faltantes** (cuánto sale de cada uno),
    y todo sale en una transacción con el pedido como documento. Lo que no
    salió queda pendiente en el pedido.
    **Asignación manual:** con 100 monómeros y 1000 pedidos entre 6 clientes, el
    sistema no reparte ni prioriza. Silveira y Mati eligen a quién va cada
    unidad.
22. **Reservar stock de Calle 5 para un cliente.** Aparta cantidad de un
    producto para un cliente (con pedido opcional). Para los demás, el
    disponible es saldo − reservado. Se libera o se consume, no se borra. Es el
    mecanismo de la asignación del ítem 21.

### Módulo de Administración (documento de requerimientos)

El documento pide que la app sea el centro de control administrativo:
capturar, centralizar, relacionar, controlar y reportar, con **un dato
cargado una sola vez**. Una parte ya está en el alcance (§2.4 y §4.12:
stock valorizado, comprobantes, cuentas corrientes, contabilidad, RN-51 a
RN-66); otra es nueva (RRHH, tesorería, COMEX, monotributos, estudio
contable). Lo nuevo no está en el documento de alcance: ver D-34.

23. **Inicio de Administración orientado a pendientes** (§6 del documento):
    pagos próximos y vencidos, comprobantes sin asociar, diferencias de cuenta
    corriente, saldos de caja y banco, IVA del mes, cobranzas sin relacionar,
    stock valorizado. Absorbe el inicio de Diego (ítem 13).
24. **Etapa 1**: proveedores con cuenta corriente (facturas, NC, pagos,
    vencimientos, saldo, conciliación contra el saldo del proveedor); compras
    productivas enlazadas a factura, pago e ingreso (sobre `avisos_compra` y el
    ítem 18); solicitudes de pago de todas las áreas con estado; cajas y bancos
    con movimientos, conciliación y cuentas de terceros identificadas; tablero
    IVA Compras vs. IVA Ventas; importación Excel/CSV desde el ERP y Holistor.
25. **Etapa 2**: cuenta corriente de clientes (facturación, cobranzas, NC,
    antigüedad de saldos) y cobros relacionados con facturas; stock valorizado
    (§4.12.2); cash flow real y proyectado; reportes de ventas, estadísticas,
    estado de resultado mensual e información para balance, con filtros.
26. **Etapa 3**: RRHH y liquidación (legajo, novedades, ausencias, horas,
    historial, costo laboral); comisiones sobre ventas; COMEX y courier;
    control de monotributos con alertas; envíos al estudio contable con estado
    (pendiente / preparado / enviado / observado).
27. **Perfiles del documento**: Administración, Producción, Ventas (ítem 8),
    Depósito y Dirección. La auditoría que pide ya la cubre RN-50.

**Orden propuesto:** 17 → 18 → 22 → 21 → 19 → 20 → 23/24 → 25 → 26.
Decisiones abiertas nuevas: D-34 (alcance del módulo de Administración) y
D-35 (qué stock mira el pedido y qué pasa con lo que no sale).

---

## Segunda tanda hecha (2026-09-29, commiteada en `prueba`, APLICADA en la base el 2026-09-30; front sin publicar)

**Nada de esto está en la base alojada.** `supabase db push` quedó denegado
por los permisos de la sesión. Para ponerlo en servicio, en este orden:

1. `npx supabase db push` — aplica, en orden: `20260929100000`
   (comprobantes de proveedor), `110000` y `110100` (Calle 5; la segunda
   corrige la primera antes de aplicarse), `120000` (tesorería y cuentas
   corrientes de proveedores), `130000` (cobros y reportes).
2. `npm run db:types` (si la CLI falla deja el archivo vacío: restaurar con
   `git checkout -- src/lib/database.types.ts`).
3. Borrar los tipos puente de `consultasCompras.ts`, `consultasCalle5.ts` y
   `consultasAdministracion.ts` y tipar desde `Database` (patrón de
   `consultasStockSeguridad.ts`).
4. Recorrer con una cuenta de Administración, una de GP y la de Silveira.
5. Merge de `prueba` a `main` para que Vercel lo publique.

| Ítem  | Hecho                                                                                                                                                                                                                | Dónde                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 17    | `/stock` con pestañas (insumos, recepciones, stock de seguridad, en fábrica, conteo); las rutas viejas redirigen                                                                                                     | `PaginaStockUnificada.tsx`                          |
| 18    | Comprobante del proveedor en la recepción (A, B, C, sin factura); columna en el listado                                                                                                                              | `20260929100000`, `FormularioRecepcion.tsx`         |
| 19–22 | Reservas de PT por cliente o pedido; despacho por pedido, completo o con faltantes, de Calle 5 o fábrica; falta producir sumando todos los pedidos; «Terminado» con cantidad, destino y sobrante; «Enviar a Calle 5» | `20260929110000/110100`, `Calle5.tsx`               |
| 23–25 | Inicio de Administración, tesorería, cuentas corrientes de proveedores y clientes, pagos y cobros con imputación, solicitudes de pago, IVA, cash flow, ventas, resultado, traza de compras                           | `20260929120000/130000`, `features/administracion/` |

**Pruebas.** PGlite: 25 (comprobantes) + 27 (Calle 5) + 30 (tesorería) +
10 (cobros), y las suites anteriores sin regresión (salvo `probar_facturas`,
que necesita el token de Afip SDK y red). Vitest: 89. Sin verificación visual:
las vistas nuevas no existen en la base, así que la app no se pudo recorrer.

**Cambios de comportamiento que hay que saber.**

- La entrada de producción a PT ya no se limita a lo pedido: «Terminado» dice
  cuánto se produjo y adónde va, y solo «Terminado» puede registrarla.
- «Entregar» es ahora «Despachar» (parcial o completo). `entregar_pedido()`
  sigue existiendo: despacha todo lo pendiente desde fábrica.
- Lo producido para un cliente que va a Calle 5 queda reservado para su pedido.
- `v_stock_seguridad.comprometido` es ahora lo producido para un cliente que
  sigue en fábrica (antes: todo pedido terminado sin entregar).
- En Calle 5, «Salió» pasa a «Salida sin pedido» (mostrador, ajuste) y no
  puede tocar lo reservado.
- La encargada de stock tiene una política de UPDATE sobre `pedidos` limitada
  por trigger a marcar la entrega de un pedido sin pendientes.

**Sigue pendiente de la cola.**

- **Facturación ARCA en producción**: CUIT real, punto de venta habilitado,
  `AFIP_CERT`/`AFIP_KEY` como secretos, fila nueva en
  `comercial.configuracion_fiscal`, y resolver D-32 antes (quién registra el
  resultado de ARCA).
- 26 (RRHH, comisiones, COMEX, monotributos, estudio contable): espera D-34.
- Stock valorizado: espera D-36.
- De la cola del 2026-09-24: 1 (hablarlo antes), 5 (batch record PDF), 6
  (especificaciones), 7 (precios y descuentos), 8 (rol Ventas), 10 (inicio de
  Nazarena), 11 (planificación y Gantt), 12 (espera D-04).
  **Hechos todos salvo el 1: ver la tercera tanda.**

---

## Tercera tanda (2026-09-29/30, commiteada en `prueba`, APLICADA en la base el 2026-09-30; front sin publicar)

La cola del 2026-09-24 quedó hecha salvo el ítem 1 (dar de baja un lote o el
stock de una materia prima), que pide conversarlo antes (ver esa sección).
Pedido del usuario: **no poner nada en `main` hasta revisarlo en local.**

| Ítem   | Hecho                                                                                                                                               | Dónde                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 8      | Rol VENTAS (Mati): pedidos, clientes, facturas, Calle 5, ve cobranzas; no produce ni toca tesorería                                                 | `20260929140000/140100`               |
| 7      | Precios de lista versionados (444 de la hoja UTILIDAD; 95 en `scripts/precios/pendientes.md`), descuentos por cliente, precio sugerido en el pedido | `20260929150000/150100`, `/precios`   |
| 10, 11 | Inicio de Nazarena (saludo, pendientes, 2 semanas) y `/planificacion` con Gantt y calendario                                                        | `20260929160000`, `Planificacion.tsx` |
| —      | «Quién ve qué»: visibilidad de pantallas y pestañas por rol, editable por el Administrador del sistema, que además ve todo y lee tesorería          | `20260929170000`, `/visibilidad`      |
| 6      | Especificaciones versionadas (§4.6), aprobación DT, motor de evaluación (§7.3)                                                                      | `20260930100000`, `/especificaciones` |
| 5      | Órdenes de producción con las nueve etapas del R.40.x.1, Realizó/Controló, equipos, lote según I.40.25 (R-08), liberación DT; batch record en PDF   | `20260930110000`, `/ordenes`          |
| 12     | Trazabilidad del lote hacia atrás (insumos, lote, proveedor) y hacia adelante (despachos)                                                           | `20260930120000`                      |

**Pruebas.** Todas las suites PGlite en verde (312 pruebas); las nuevas están
en `supabase/tests/pglite/` (ver su README). Vitest 94, lint y build OK.

### Migraciones pendientes, en orden (desde la segunda tanda)

`20260929100000`, `110000`, `110100`, `120000`, `130000`, `140000`, `140100`,
`150000`, `150100`, `160000`, `170000`, `20260930100000`, `110000`, `120000`.

**Son compatibles con lo que hoy está en `main`**: agregan tablas, vistas y
funciones; lo que cambia de comportamiento sigue aceptando las llamadas del
front viejo (`terminar_pedido(p_pedido_id, p_consumos)`, `entregar_pedido`). Lo
que sí se nota desde `main`: el renglón sin precio toma el precio de lista, y
«comprometido» del stock de seguridad se calcula distinto.

### Para revisarlo en local sin tocar `main`

1. `npx supabase db push` (aplica las migraciones de arriba a la base alojada;
   es la misma base que usa la app publicada: ver la nota de compatibilidad).
   Si se prefiere no tocarla, crear un proyecto Supabase de prueba y apuntar
   `.env.local` a él.
2. `npm run db:types`.
3. `npm run dev` y entrar en `http://localhost:5173`.
4. Recién después: borrar los tipos puente y merge de `prueba` a `main`.

### Usuario «Administrador dev»

No se puede crear desde acá (hace falta el alta en Supabase Auth, y la clave
de servicio no se usa: CLAUDE.md §5). Pasos: registrarse en la app con **un
email distinto** al de la cuenta de DT (§3.5: dos credenciales), y desde la
cuenta de verificación (ADMINISTRADOR_SISTEMA) asignarle ese rol en Usuarios.
Ve todas las pantallas, lee todo, y en «Quién ve qué» marca y cambia qué ve
cada rol. No escribe como otros roles: para operar un circuito se usa la
cuenta con ese rol (si hace falta, sumarle roles adicionales en Usuarios).

### Sigue pendiente

- Ítem 1 de la cola del 24/09: hecho el 2026-09-30 (ver «Quitar» sin DELETE).
- Facturación ARCA en producción: CUIT, punto de venta, certificado y clave,
  y D-32 antes.
- 26 (RRHH, comisiones, COMEX, monotributos, estudio contable): D-34.
- Stock valorizado: D-36.
- Que la venta de producto terminado exija lote liberado (RN-51 para PT):
  hecho el 2026-09-30 (R-09), ver «Lote en el producto terminado».
- La cuenta de Mati sigue en GERENCIA_PRODUCCION: cambiarla a VENTAS desde
  Usuarios cuando se quiera.

### Aplicación (2026-09-30)

`supabase db push` de las 14 migraciones (`20260929100000` a
`20260930120000`) contra `yxpzsxkefqfuhyvslkfw`, sin errores; tipos
regenerados (`dc9cf3f`). Verificado en la base: 444 precios vigentes, rol
VENTAS, las 16 tablas nuevas con RLS forzada, y `core.verificar_invariantes()`
en verde salvo «1, 8 y 9», que **viene de antes**: `comercial.pedido_renglones`
y `gmp.formula_componentes` tienen DELETE otorgado a `authenticated` desde
migraciones anteriores (pendiente: revocarlo en una migración nueva).

**Acceso.** El token con acceso al proyecto está en `~/.bashrc` y, desde
el 2026-09-30, también como variable de usuario de Windows
(`SUPABASE_ACCESS_TOKEN`): PowerShell no lee `.bashrc` y la CLI caía en
el login del llavero, que es de la cuenta que solo ve el proyecto pausado
(`ungcuiiuqkmdjcaeyzae`) y respondía 403. La regla `deny` de `db push`
en `.claude/settings.local.json` se quitó a pedido del usuario; la de
`vercel --prod` sigue.

**Falta:** revisar en local (`npm run dev`) y el merge a `main` cuando el
usuario lo apruebe. Los tipos puente de esos seis módulos se reemplazaron por
los generados el 2026-09-30: las vistas salen todas `| null` en los tipos de
PostgREST, así que el front ahora cubre esos nulos (`?? ''`, `?? 0`), y los
RPC con parámetros opcionales los omiten en vez de mandar `null` (todos tienen
`DEFAULT NULL` en la base, verificado).

---

## «Quitar» sin DELETE (2026-09-30, commiteada en `prueba`, APLICADA el 2026-09-30)

`20260930130000_quitar_sin_delete.sql`. Cierra el rojo de «1, 8 y 9» de
`core.verificar_invariantes()`:

- **Revoca el DELETE** de `authenticated` sobre `gmp.formula_componentes` y
  `comercial.pedido_renglones`, y borra sus políticas `componentes_borra_dt` y
  `renglones_borra`. No borraban nada (el trigger de auditoría lo frena), pero
  dejaban la verificación en rojo.
- **«Quitar componente» de una fórmula en borrador** y **«Quitar material»**
  de la lista de materiales **fallaban siempre** por lo mismo. Ahora el
  componente queda `anulado` (con autor y fecha, patrón del renglón de pedido)
  y el material queda `activo = false`; ninguno se reactiva, y el mismo insumo
  u orden se puede volver a cargar (índices únicos parciales).
  `fn_formula_coherente`, `densidad_mezcla_formula` y `calcular_lote` ignoran
  los anulados. El front filtra lo quitado.
- `lib.mjs` de PGlite ya **no tolera** el rojo de «1, 8 y 9»: las 11 suites lo
  exigen y están en verde (`probar_quitar.mjs`, 12 pruebas nuevas). Vitest 94.

**Para aplicarla:** `npx supabase db push` y `npm run db:types`. Es
compatible con `main`: sus dos botones ya fallaban.

### Ítem 1 de la cola del 24/09: conversado y hecho (2026-09-30, APLICADA el 2026-09-30)

Respuesta del usuario: «dar de baja» una materia prima que no se usa es
**sacar el stock que quedó**. No se pidió que deje de contar en faltantes ni
que se desactive (eso sigue siendo la casilla «Activo» de `/insumos`).

`20260930140000_comercial_descartar_articulo.sql`:
`comercial.descartar_articulo(articulo, motivo)` registra un
`SALIDA_DESCARTE` «Discontinuado» por cada lote y depósito de Nail Show con
saldo, en una transacción, con la política de INSERT del que la llama (DT,
Administración, GP). En `/stock`, el desglose del artículo tiene «Dar de baja
todo el stock» con motivo obligatorio. No toca reservas ni el stock de
tercerizados. `probar_descarte.mjs`: 5 en verde.

**Para aplicar las dos:** `npx supabase db push` (130000 y 140000), después
`npm run db:types` y quitar el cast de `rpcComercial('descartar_articulo')`.

### Notas de crédito y varios emisores (2026-09-30, commiteada en `prueba`, APLICADA el 2026-09-30)

`20260930150000_comercial_notas_credito_y_emisores.sql` más la Edge Function
`emitir-factura` y el front de la ficha del pedido:

- **Nota de crédito total** (RN-56): «Anular con nota de crédito» en cada
  factura autorizada, con motivo. Va en `comercial.facturas` con
  `comprobante = NOTA_CREDITO` y la factura asociada (CbtesAsoc), así que
  reusa numeración, inmutabilidad y registro del resultado. Anulada, el pedido
  se puede volver a facturar. Resta en cuenta corriente, saldos, pendiente de
  cobro, ventas, IVA y resultado; no se le imputan cobros.
- **Varios emisores vigentes** (D-37): cada uno con su condición frente al
  IVA; con uno solo no se pregunta, con varios se elige «A nombre de». El
  monotributista o exento emite **C** (sin IVA discriminado, mismo total).
  Certificado por CUIT o uno solo delegado.
- `preparar_factura` cambia de firma (`p_emisor_id` opcional): la llamada
  vieja sigue andando. Hay que **redesplegar la Edge Function** después del
  push: `npx supabase functions deploy emitir-factura`.
- Pruebas: `probar_notas_credito.mjs` 18 en verde, 13 suites PGlite en verde
  (188), armado ARCA 12, Vitest 96, `deno check` de la función limpio.
  **No probado contra ARCA**: la NC B se puede probar en homologación con el
  CUIT de demostración; la C no (ese CUIT es Responsable Inscripto).
- **Puente de tipos** en `consultasFacturacion.ts` (`Factura`, `Emisor`)
  hasta `npm run db:types`.

**Para aplicar lo de hoy:** `npx supabase db push` (130000, 140000, 150000),
`npm run db:types`, `npx supabase functions deploy emitir-factura`, y probar
en homologación una factura B y su nota de crédito.

### Lote en el producto terminado (2026-09-30, commiteada en `prueba`, APLICADA el 2026-09-30)

`20260930160000` y su corrección `160100` (R-09). El stock de PT pasa a
llevarse por lote (la orden de producción; vacío = «sin lote»):

- «Terminado» toma el lote de la orden del pedido para ese producto; sin orden,
  entra sin lote. Con dos órdenes del mismo producto en un pedido, rechaza
  (ponytail: falta decir de cuál es lo producido cuando aparezca el caso).
- Las salidas se reparten solas: primero lo sin lote, después por vencimiento.
  **Una venta toma solo lo liberado o sin lote** (RN-51); ajuste y descarte,
  cualquiera. A Calle 5 solo va lo liberado o sin lote, y «Terminado» con
  destino Calle 5 de un lote sin liberar se rechaza: queda en PTF.
- La traza hacia adelante sigue al lote real.
- En «Stock en fábrica» se ve lo retenido, y «Enviar a Calle 5» no deja pasar
  más que lo liberado.
- `probar_lote_pt.mjs` 11 en verde; 14 suites PGlite en verde (202).

**Para aplicar todo lo de hoy:** `npx supabase db push` (130000, 140000,
150000, 160000, 160100), `npm run db:types`, `npx supabase functions deploy
emitir-factura`.

### Manual de fórmulas v10 (2026-09-30, commiteada en `prueba`, APLICADA el 2026-09-30)

`20260930170000_carga_manual_formulas.sql`, generada por
`scripts/manual_formulas/generar_migracion.mjs` desde
`App/manual_formulas_produccion_v10.pdf` (transcripto leyendo cada página).
**44 fórmulas en BORRADOR**, cada una con su procedimiento (el texto del
manual, con página de origen): 24 SKU de Nail Show y 20 productos tercerizados
nuevos (Navi 5, Glam 3, Jennifer Beauty 12; Glam y Jennifer Beauty se dan de
alta como clientes). % p/p solo donde el manual pesa en kg; cucharadas y ml sin
densidad quedan en el procedimiento. Autora: la DT activa, como las otras
cargas. **Lo que tiene que mirar la DT antes de aprobar está en
`scripts/manual_formulas/pendientes.md`**, empezando por la 377 PREP (la
vigente dice 70/30 p/p; el manual es 70/30 en volumen = 67,55/32,45 en masa).
`probar_manual_formulas.mjs` 10 en verde; 15 suites PGlite en verde.

### Gráficos del inicio de Administración (2026-09-30, commiteado en `prueba`, APLICADA el 2026-09-30, SIN VER EN PANTALLA)

`20260930180000` y su corrección `180100` (la primera fallaba en cada
llamada a `flujo_caja_diario`): tres funciones de solo lectura.
`GraficoFlujo.tsx`, `GraficoTorta.tsx` y `graficos.css` en SVG propio, sin
dependencias:

- **Flujo de caja día a día**: barra verde para arriba o roja para abajo según
  el resultado del día, en proporción; líneas de saldo de bancos y de efectivo
  en su propia escala (eje derecho). Todas las cuentas como una sola (Nail
  Show, Athene, Virginia). Al pasar el mouse: tooltip en formato corto
  (`dineroCompacto`: «$23k», «$2,34M»). Al tocar una barra se abre el día
  desde la barra (clip-path animado y el marco crece): cobros con cliente, a
  nombre de quién, quién vendió y qué; pagos con proveedor, comprobante e
  insumos. Al tocar una línea: cada cuenta con su saldo, su parte del total y
  lo que entró y salió.
- **Tortas** de ventas por cliente y compras por proveedor (30 días, 90 días,
  12 meses); en homologación, marcadas «no fiscal».
- Animaciones: 150 a 900 ms, apagadas con reducción de movimiento. Es una
  excepción pedida a «nada de animaciones decorativas» (§6), solo para esta
  pantalla.
- Pruebas: `probar_flujo.mjs` 7 en verde, 16 suites PGlite en verde; Vitest
  102 (incluye `GraficoFlujo.test.tsx` y `formato.test.ts`), build OK.
  **Falta verlo en pantalla** con datos reales: hace falta el `db push`.
- **Revisado en el navegador con datos inventados** (2026-09-30, vista previa
  temporal, sin commitear): a 1280, 800 y 390 px, pasar el mouse y tocar
  barra y línea. Corregido: fecha «25 De Septiembre» (era `capitalize`),
  medio de pago crudo en minúscula, «Distribuidora X Cobro a Distribuidora X»
  en el detalle de cuentas, y leyenda de las tortas cortada en el teléfono
  (ahora baja debajo de la dona). Con datos reales queda por mirar cómo se
  ven días con muchos movimientos y conceptos cargados a mano.
- Puente de tipos en `consultasFlujo.ts` hasta `npm run db:types`.

**Para aplicar todo lo de hoy:** `npx supabase db push` (130000 a 180100),
`npm run db:types`, `npx supabase functions deploy emitir-factura`.

### Aplicación de la tanda del 2026-09-30

`supabase db push` de las 8 migraciones (`20260930130000` a `180100`) contra
`yxpzsxkefqfuhyvslkfw`, sin errores. `npm run db:types` regenerado y
`emitir-factura` redesplegada. Verificado en la base:

- `core.verificar_invariantes()` **todo en verde**, incluido «1, 8 y 9», que
  estaba en rojo desde antes (sesión como la cuenta de verificación: los
  claims llevan `usuario_id`, `rol` y el arreglo `roles`, que es lo que lee
  `core.es_rol`).
- 46 fórmulas en BORRADOR (las 44 del manual más las que había) y 1 vigente.
- `flujo_caja_diario` y `volumenes_por_contraparte` responden; hoy dan cero y
  vacío porque no hay movimientos de fondos ni facturas cargadas. **Los
  gráficos con datos reales se ven recién cuando Administración cargue
  cobros y pagos.**

Tipos puente borrados: `consultasFlujo.ts` y `consultasFacturacion.ts` tipan
desde `Database` (quedan angostados `comprobante`, `lado` y `ambiente`, que
salen `text` pero tienen valores fijos, y `DetalleDia`, que la función
devuelve como `Json`); `descartar_articulo` usa el cliente tipado.

**Falta:** probar en homologación una factura B y su nota de crédito, y el
merge de `prueba` a `main` cuando el usuario lo apruebe.

---

## Handoff 2026-10-01 (roles, Ventas, Silveira, Fase B, logo) — LEER PRIMERO

Todo en la rama `prueba`. Commiteado solo la etapa 1 (`c3fe82c`, menú y tablero
por rol) y el alta de Diego (`1551248`). **Lo demás está en el árbol de trabajo,
sin commitear y sin aplicar a la base.**

### Bloqueo n.º 1: una línea que corrige el usuario

El hook `.claude/hooks/guardas.mjs` no deja editar migraciones existentes (ni
Bash ni Edit). En `supabase/migrations/20261001130000_comercial_central_ventas.sql`,
línea 567, `coalesce(g.nombre, c.nombre) as gestionado` tiene que ser
`coalesce(g.nombre_completo, c.nombre_completo) as gestionado` (`core.v_nomina`
expone `nombre_completo`). Sin eso la migración falla entera. El usuario dijo
haberla cambiado, pero **en disco seguía la vieja** (¿sin guardar?). Verificar:
`grep -n "as gestionado" supabase/migrations/20261001130000_comercial_central_ventas.sql`.

Mientras tanto las suites se corrieron con una copia temporal en
`supabase/tests/pglite/_tmp/` (se borra sola) que lee esa línea corregida; script
en el scratchpad de la sesión (`tmp_suites.mjs`): copia `reconstruir.mjs` y
`lib.mjs`, sube un nivel las rutas y sustituye ese archivo.
**Última corrida: 20 suites en verde.**

### Migraciones nuevas, en orden (ninguna aplicada)

| Archivo                                             | Qué                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261001130000_comercial_central_ventas`           | lista mayorista, escalas de descuento, columnas de venta en pedidos y renglones, recálculo de precios, `v_disponible_calle5`, `enviar_venta(uuid,bool)`, `reservar_venta`, reserva para la venta de lo que Producción termina en Calle 5 (`para_pedido_id`), `verificar_stock_pedido`, `v_ventas`. **Línea 567 rota.**                   |
| `…130100_comercial_pago_en_pedido_cerrado`          | en pedido cerrado se cambian solo `estado_pago`, `forma_pago`, `observaciones`.                                                                                                                                                                                                                                                          |
| `…140000_carga_lista_mayorista`                     | 178 productos de la lista 46.14 (`scripts/precios/generar_lista_mayorista.mjs`).                                                                                                                                                                                                                                                         |
| `…150000_matias_ventas`                             | Matías pasa a VENTAS.                                                                                                                                                                                                                                                                                                                    |
| `…160000_gmp_bloqueo_lote_producto_terminado`       | `gmp.bloqueos_lote.orden_id` (lote de PT); `impedimento_despacho_orden` con vencimiento y bloqueos; `gmp.lote_despachable()` responde por insumo y por PT.                                                                                                                                                                               |
| `…160100_comercial_venta_reserva_lote_y_factura`    | `enviar_venta(uuid)` **reserva siempre** (se borra la de bool); `asignar_lotes_pt` con `gmp.lote_despachable`; `despacho_diferencias` + `enviar_armado(pedido, renglones, motivo)` (lo pedido y lo que salió, motivo obligatorio si difiere); `preparar_factura` de una venta toma lo **despachado**; `escalas_descuento.vigente_desde`. |
| `…160200_comercial_asignar_lotes_mensaje`           | mensaje de `asignar_lotes_pt` («Dirección Técnica todavía no liberó», sin decimales).                                                                                                                                                                                                                                                    |
| `…170000_comercial_fase_b_tesoreria`                | B1 `anular_transferencia` y la pata suelta se rechaza; B2 resultado sin anulados; B3 cash flow sin anulaciones en el bruto; B5 no se anula comprobante con pagos o NC vigentes; B6 solicitud con mismo proveedor e importe; R11 `for update` al imputar.                                                                                 |
| `…170100_comercial_anular_transferencia_correccion` | `anular_transferencia` con advisory lock (el `for update` pedía UPDATE sobre el libro).                                                                                                                                                                                                                                                  |

Pruebas nuevas: PGlite `probar_ventas_central.mjs` (23), `probar_bloqueo_lote_pt.mjs`
(6), `probar_fase_b.mjs` (11); `probar_comprobantes.mjs` adaptada a B5. pgTAP
`supabase/tests/database/bloqueo_lote_pt.test.sql` (7 aserciones; corre en CI con
`supabase test db`; **no se pudo correr local**, pide Docker).

### Pasos para ponerlo en servicio (con la línea corregida)

1. Las 20 suites PGlite contra los archivos reales.
2. `npx supabase db push` y `npm run db:types`.
3. Sacar los tipos puente: todo `src/lib/consultasVentas.ts`
   (`tablaComercial`/`rpcComercial`), `useAnularTransferencia` en
   `consultasAdministracion.ts`, `es_venta`/`para_pedido_id` opcionales en
   `PedidoRow` (`consultasComercial.ts`).
4. Commits en el orden pedido: (a) migraciones + tipos + sin puentes; (b)
   `docs/AUDITORIA_ADMIN.md` + `PENDIENTES.md`; (c) Ventas (`features/ventas/PaginaVentas.tsx`,
   `PaginaVenta.tsx`, `lib/consultasVentas.ts` + test); (d) Silveira
   (`features/ventas/PaginaArmado.tsx`, «Sacar fallado» en `PaginaPuntoVenta.tsx`).
   Aparte: logo e intro (`components/Marca.tsx`, `components/IntroMarca.tsx`,
   `public/marca-nailshow.png`, `index.html`, `global.css`) y Fase B front.
5. `npm run lint`, `npx vitest run`, `npm run dev` y recorrer con cada rol.

### Segunda vuelta del 2026-10-01 (hecho, sin commitear)

- `…160300_comercial_enviar_venta_decide_ventas`: **el sistema no reparte entre
  clientes**. `enviar_venta(uuid, p_de_calle5 jsonb)`: Ventas dice por producto
  cuánto sale de Calle 5 (sugerido lo disponible, se puede bajar a 0; nunca más
  que lo disponible ni que lo pedido); eso se reserva, el resto va a Producción.
  Reasignar = liberar la reserva con motivo y reservar para otro (Calle 5 →
  Reservas). Suite de Ventas: 25 en verde.
- Planilla de venta: en «Enviar», columna editable «De Calle 5» por renglón.
- Silveira, «Enviado»: primero «Va completo» / «Va con faltantes»; con faltantes
  edita cantidades y el motivo es obligatorio.
- Recepción: «Sin factura» se llama «Factura X / en negro» (mismo valor).
- Procedimiento de la fórmula como **«Más información»** desplegable en la
  calculadora y en la orden de producción del lote. Editan DT y GP (falta saber
  el rol de **Anabella**: si es DT o GP ya puede; si es CONTROL_CALIDAD hay que
  sumarla en `PanelProcedimiento.tsx` y en la política de la base).
- Animaciones: transición en cada cambio de pantalla (clave por ruta en
  `layout.tsx`), menús y desplegables con «pop», botones que se levantan, filas
  de tabla escalonadas, logo que gira al pasar, ítem activo de la barra.
- **Fase B front hecha**: «Anular transferencia» (una por transferencia) en
  Tesorería; «Anular» con motivo en Cuentas de proveedores (comprobante, NC,
  pago) y de clientes (cobro), solo Administración y Gerencia
  (`ModalAnular` en `compartidos.tsx`). Lint 0 errores, Vitest 111.
- Verificado contra el pedido del usuario: recepción con factura A/B/C/X ✓;
  venta compara con Calle 5 y lo que falta va a Naza ✓ (falta aplicar); al
  terminar, Naza elige Calle 5 o fábrica ✓ (`TerminarPedido.tsx`); salida por
  pedido entero, completo o con faltantes ✓; deciden Mati y Silveira ✓; reservar
  stock de Calle 5 para un cliente ✓ (Calle 5 → Por producto → Reservar → «Para
  un cliente»).

### Tercera vuelta (2026-10-02, hecho, sin commitear)

- Anabella es Dirección Técnica: ya edita el procedimiento (DT y GP).
- **Fase B terminada** en código (falta aplicar la base):
  - #40 cuenta corriente con «Desde/Hasta», saldo de arrastre y saldo a fecha
    (`periodoCuenta` en `consultasAdministracion.ts` + test
    `src/lib/periodoCuenta.test.ts`; `FiltroPeriodo` en `compartidos.tsx`) en
    proveedores y clientes.
  - #44 «Historial» de cada comprobante, pago o cobro (`useAuditoriaDe`,
    `ModalHistorial`); visible para DT, Gerencia y Administrador del sistema
    (RLS). Que Administración lo lea: `PENDIENTES.md` #13.
  - #37 «Editar cuenta» en Tesorería (nombre, banco, número, titular, activa; el
    tipo no cambia).
  - B7 resuelto por el menú nuevo (GP no ve cuentas de clientes ni facturas).
  - B8 se deja como está, a propósito: `PENDIENTES.md` #14.
  - Lo demás de la matriz espera decisión o es Fase C (ver abajo). **Frenar acá
    hasta el OK de Fase C**, como pidió el usuario.

### A medias (seguir acá)

- **Primero de todo**: la línea 567 de `20261001130000` (ver «Bloqueo n.º 1»).
  Después, los pasos de «Pasos para ponerlo en servicio».
- ~~**Fase B, front**~~ hecho (ver arriba). Lo que sigue es lo de abajo:
- **Fase B, front** (la base está hecha y probada):
  - `PaginaTesoreria.tsx` (~l.249-285): en filas con `transferencia_grupo`,
    reemplazar «Anular» por pata por «Anular transferencia» →
    `useAnularTransferencia({ grupo, motivo })` (hook escrito). Hoy la base
    rechaza el botón por pata.
  - B4: columna «Anular» con modal de motivo en `PaginaCuentasProveedores.tsx`
    (COMPROBANTE/NOTA_CREDITO → `useAnularComprobante` con `m.comprobante_id`;
    PAGO → `useAnularPagoProveedor` con `m.pago_id`) y en
    `PaginaCuentasClientes.tsx` (COBRO → `useAnularCobroCliente`, `m.cobro_id`).
    Solo Administración y Gerencia. Hooks escritos en `consultasAdministracion.ts`.
  - Revisar el comentario de `useAnularTransferencia`: un backtick en la shell
    pudo comerse el texto «npm run db:types».
- **Resto de Fase B sin empezar**: B7 (verificar: con el menú nuevo GP ya no ve
  Cuentas de clientes), B8 (recepción + comprobante en una transacción), matriz
  #40 (cuenta corriente con saldo a fecha y arrastre), #44 (del comprobante a su
  auditoría), #37 (editar cajas). Bloqueados por decisión: #13 y #38 (alícuotas,
  PENDIENTES #4), #25 (vencimiento de facturas), #30 (D-36), #15/#16/#18
  (reportes). **El usuario pidió frenar al terminar la Fase B**; la Fase C
  (cierre de período, Libro IVA, conciliación bancaria, búsqueda en grillas)
  espera su OK.
- **Logo**: hecho, sin ver en pantalla. `public/marca-nailshow.png` (512 px,
  desde `App/logo-248360920-….png`); intro una vez por sesión del navegador.
- **Sin ver en pantalla**: Ventas, la planilla de carga y la bandeja de Silveira.
- **Cuentas pendientes**: Agustina Sierra (VENTAS, igual que Mati) y Silveira
  (ENCARGADA_STOCK) no se registraron todavía; con el mail, migración de alta
  como `20261001150000_matias_ventas.sql` (por email, sin RAISE).

### Decisiones de esta sesión (no volver a discutirlas)

- Precio base = precio con promoción; pack = unidades × precio unitario; el
  renglón se carga en packs.
- Escala por monto: la de la planilla (0/20/25/30/35 % desde 0, 625 mil, 1 M,
  1,45 M y 4,616 M), provisoria y con vigencia. Discrepancia con Mati y si se
  acumula con la promo: `PENDIENTES.md` #8 y #9.
- Reserva en Calle 5 automática al enviar (justificada en el encabezado de
  `…160100`).
- Los 114 productos que faltan no se dan de alta: clasificados en
  `scripts/precios/pendientes_mayorista.md` (a 31, b 80, c 3) para revisar con DT.
- DT conserva Auditoría. Fase B aprobada; frenar al terminarla.
- Animaciones: excepción pedida a «nada de animaciones decorativas» (§6), sin
  rebote, apagadas con reducción de movimiento.

---

## Módulo de costos, rentabilidad y gerencia (2026-10-09) — LEER PRIMERO

Pedido: `PROMPT_MODULO_COSTOS` (seis fases). Plan aprobado el 2026-10-09 con
respuestas y agregados (ver docs/DECISIONES_ABIERTAS.md: R-10, D-38 a D-46).
Rama **`costos-fase-1`** (sale de `origin/main`; el `main` local está viejo).
**Nada aplicado a ninguna base.** La aplicación la hace el usuario, primero en
el proyecto de práctica (`node scripts/practica/armar_practica.mjs <ref>`), y
recién después `db push` a la real. El usuario pidió seguir con las fases
siguientes sin esperar revisión entre fases; un commit por fase en la rama, sin
push.

Reglas de reparto del pedido: migraciones, RLS, cálculos y lo fiscal en la
sesión principal; búsquedas (`explorador`), tests (`corredor-de-pruebas`) y
pantallas repetitivas (`armador-de-pantallas`) en subagentes Haiku;
`revisor-sql` antes de mostrar cada migración. El hook `.claude/hooks/guardas.mjs`
no deja mover archivos a `supabase/migrations` por shell: las migraciones nuevas
se escriben con Write (o con el generador, en el caso de la apertura).

### Fase 1 — hecha, sin aplicar

| Migración                             | Qué                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261009120000_core_rol_finanzas`    | `FINANZAS` en `core.rol_enum` (solo, por el ADD VALUE)                                                                                                                                                                                                                                                                                                                                   |
| `…120100_core_nombre_nazarena`        | «Nazarena Bakás» (por email)                                                                                                                                                                                                                                                                                                                                                             |
| `…120200_gmp_contenido_neto_producto` | `gmp.productos.contenido_neto` + `unidad_contenido` (dato de rótulo, no precio)                                                                                                                                                                                                                                                                                                          |
| `…120300_comercial_costos`            | `costos_lote`, `costos_accesorios`, `costos_referencia`, `parametros_costo`, `minutos_producto`, `series_macro`, `avisos_costo`; vistas `v_costos_lote(_unitario)`, `v_costo_referencia`, `v_parametros_costo`, `v_conciliacion_recepcion`, `v_costo_producto`; `costos_productos(uuid[])`, `costo_producto(uuid)`, `formula_para_costo(uuid)`, `importe_neto_ars`, `convertir_cantidad` |
| `…120400_carga_costos_apertura`       | generada por `scripts/apertura/generar_costos_apertura.mjs` (587 códigos; supuestos en D-42)                                                                                                                                                                                                                                                                                             |

Front: `src/features/costos/` (Insumos, Lotes, Recepciones, Productos, Avisos,
Parámetros), costo opcional por lote en `FormularioRecepcion`, `/costos` en el
menú, Finanzas entra a Costos. `src/lib/moneda.ts` (conversión única pesos /
dólares / pesos constantes) y `src/lib/consultasCostos.ts`.
**Tipos puente:** las tablas nuevas se leen sin tipos (`sinTipos()` en
`consultasCostos.ts`) y `FINANZAS` es una constante con cast en `sesion.tsx`.
Después de aplicar: `npm run db:types` y reemplazarlos.

Pruebas: PGlite `probar_costos.mjs` (37) y `probar_datos_practica.mjs` (5,
incluye la siembra de costos); Vitest `moneda.test.ts`, `consultasCostos.test.ts`.
Datos de ejemplo: `scripts/practica/datos_practica_costos.sql` (un bloque por
fase; lo carga `armar_practica.mjs`).

Datos reales que condicionan (consultados el 2026-10-09): 1 fórmula VIGENTE y
46 BORRADOR (D-39); unidades del catálogo `g`, `kg`, `ml`, `UNIDAD`; 0
recepciones y 0 egresos de tesorería sin pago en la base real.

Abiertas del módulo: D-39, D-45 (importes de compra visibles para todos).
D-42 resuelta el 2026-10-10 (ver «Planilla de apertura según D-42» más abajo).
Pendientes del pedido que esperan datos: emails de Gabriel, Virginia, Jorge y
Agustina (invitaciones); logo para el PDF (`public/marca-nailshow.png`, falta
confirmar fondo transparente).

PGlite en esta máquina: correr las suites **de a una**; con dos en paralelo V8
se queda sin memoria («Fatal process out of memory: Zone»).

### Fases 2, 3 y 4 — hechas, sin aplicar (2026-10-09)

| Migración                                 | Qué                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261009130000_comercial_panel_producto` | foto mensual del costo (`fotos_costo_producto`, sin cron: D-47), `historia_precios`, stock valorizado de insumos y PT, sello de `cargado_en` en precios                   |
| `…140000_comercial_gastos_y_resultado`    | `factura_renglones` (D-49, con backfill), `categorias_gasto`, `gastos`, amortizaciones, `v_resultado_gestion` (equilibrio D-48), `v_resultado_mensual` toma gastos (D-46) |
| `…150000_comercial_pareto_y_eficiencia`   | parámetros «último no nulo» + cortes del Pareto, `pareto()`, rotación, precios por proveedor, alertas de precio (D-50)                                                    |

Front: panel por producto (`/costos/producto/:id`), pestañas Stock y Gastos,
`/resultado` (inicio de Finanzas) y `/eficiencia`; selector global de moneda en
la barra (`vistaMoneda.tsx`); gráficos SVG propios (líneas, barras pareadas,
resultado, Pareto, matriz) con paleta validada (`--serie-1..4`).
Pruebas: `probar_panel_producto` (11), `probar_resultado` (15),
`probar_pareto` (8), `probar_datos_practica` (8).

### Fases 5 y 6 — hechas, sin aplicar (2026-10-09)

| Migración                            | Qué                                                                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `20261009160000_comercial_cotizador` | cotizaciones y líneas, contador correlativo (RN-55), clientes potenciales, emitir/anular/duplicar, PDF desde la foto (D-52, D-53) |
| `…170000_comercial_importaciones`    | registro de importaciones con hash y `importar_costos_referencia` (una transacción, D-54)                                         |

Front: `/cotizaciones` (historial), `/cotizaciones/:id` (editor con cálculo en
vivo, `src/lib/cotizador.ts`), `/cotizaciones/:id/pdf` (A4, sin costos: lo
prueba `CotizacionPdf.test.tsx`), `/gerencia` (resumen). Importar y exportar:
`src/lib/xlsx.ts` (sin dependencia), `src/lib/importacion.ts`, componentes
`ImportarExcel` y `Exportar`; plantilla de costos de materias primas en
Costos › Insumos; exportación en Insumos, Resultado y Eficiencia.
Pruebas: `probar_cotizador` (25), `probar_importaciones` (12),
`probar_datos_practica` (9, incluye 2 cotizaciones de ejemplo).

**Para aplicar (el usuario):** primero en práctica
(`node scripts/practica/armar_practica.mjs <ref>`), después `db push` a la real,
`npm run db:types` y sacar los puentes (`sinTipos()` en `consultasCostos.ts` y
`consultasCotizador.ts`, la constante `FINANZAS` con cast en `sesion.tsx`).
Verificar en el proyecto alojado que `postgres` tenga
BYPASSRLS (lo necesitan `siguiente_numero`, `fn_aviso_variacion`,
`fn_factura_renglones`, `core.giorgio_estado` y `core.giorgio_registrar`;
PGlite corre como superusuario y no lo prueba).
Faltan las invitaciones (emails de Gabriel, Virginia, Jorge y Agustina).

### Planilla de apertura según D-42 — hecha, sin aplicar (2026-10-10)

Respuestas de Finanzas sobre la planilla (D-42, en «Resueltas»). Las cargas
`…120400` y `…120410` siguen en la historia (commiteadas: no se tocan) y las
corrige la migración nueva por rectificación.

| Migración                               | Qué                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261010120000_comercial_costos_d42`   | IVA en `costos_referencia` (`incluye_iva`, `alicuota_iva`, `importe_neto`), `corte_apertura` en parámetros (2025-01-01 por defecto), apertura en dólares sin tipo de cambio propio y anulación por rectificación en `costos_lote`, `v_tipo_cambio_activo`, `costos_apertura_pendientes`, `v_costo_referencia` con `desactualizado` y `pendiente`, `v_costos_pendientes`, importación con IVA |
| `…120100_rectifica_costos_apertura_d42` | generada por `scripts/apertura/generar_costos_apertura.mjs` (lee `inventario_apertura_unidades.csv`, que sale de `unidades_peso.mjs`: la unidad de PESO está en el formato de la celda)                                                                                                                                                                                                      |

Front: Costos › Insumos con filtros «Pendientes» y «Desactualizados», etiqueta
DESACTUALIZADO, tipo de cambio aplicado y botón «Excel de pendientes» (formato
de la plantilla, para completar y reimportar); precio manual con o sin IVA;
plantilla de importación con `incluye_iva` y `alicuota`; corte de la apertura
en Parámetros; el panel de producto dice qué porcentaje del costo se apoya en
precios desactualizados.
Pruebas: `probar_apertura_d42` (26).
Para que costeen los renglones en dólares hace falta cargar el tipo de cambio
A3500 en Parámetros › Series macro.

## Tanda del 2026-10-14 — APLICADA en la base real

Migraciones aplicadas a `yxpzsxkefqfuhyvslkfw` (el usuario pidió aplicar
todo): las 14 de costos de la rama, más:

| Migración                                              | Qué                                                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `20261014120000_alta_direccion_tecnica_titular`        | Anabella Gregorini, DIRECCION_TECNICA titular                                       |
| `20261014130000_remito_opcional_y_facturas_por_cargar` | `numero_remito` opcional; `comercial.v_recepciones_sin_comprobante`                 |
| `20261014140000_carga_especificaciones_borrador`       | 18 especificaciones en BORRADOR (D-55)                                              |
| `20261014150000` / `…150100`                           | motivo de bloqueo EJEMPLO; lote ACEITE AMOR de prueba bloqueado como «SOLO EJEMPLO» |
| `20261014160000_comercial_costo_producto_planilla`     | costo de producto de la hoja C.T., 301 productos (D-56)                             |

Front:

- Recepción: remito opcional; «Comprobante del proveedor» oculto para DT y
  opcional para el resto. Lo que queda sin comprobante aparece a
  Administración en «Facturas por cargar», con «Cargar factura» por recepción.
- «¿Cómo funciona?» en el encabezado de cada pantalla (`src/app/ayuda`), por
  rol.
- Rótulo: se imprime solo el elegido (antes se superponían rótulo y etiqueta
  de muestra y salía recortado). Los lotes bloqueados como EJEMPLO llevan
  marca de agua.
- Liberación: «Ver un lote de ejemplo» (`/liberacion/ejemplo`), batch record
  ficticio con marca de agua, sin datos en la base.
- Costos › Productos: costo vigente (calculado o de planilla) y formulario de
  Finanzas para reemplazar el de planilla.

Pendiente a mano: la Factura A de $557 de la recepción de prueba (ACEITE
AMOR) la anula Administración desde Cuentas de proveedores.

Relevamiento de DT contra los POE (2026-10-14): producción y liberación
están; faltan NC/CAPA (PG.60.18), reclamos (PG.60.3), retiro de mercado
completo (PG.60.4), devoluciones, cosmetovigilancia, calibraciones,
registros de análisis R.50.5.1/6.1/10.1, CC de PT importado, muestras de
archivo, estabilidad, capacitación, auditoría interna y evaluación de
proveedores con puntaje.

### Registros de análisis (2026-10-14, APLICADO)

`20261014170000_gmp_registros_analisis` y `…170100_gmp_granel_envasa_y_libera_dt`
(la segunda corrige a la primera: el envasado no espera al granel).

- `gmp.registros_analisis`: R.50.5.1 (insumo), R.50.6.1 (semielaborado = lote
  de insumo tipo SEMIELABORADO) y R.50.10.1 (granel de una orden). Numeración
  NNN/AAAA por registro, sin huecos. No se editan: se rectifican.
- Aprobar o rechazar un lote exige su registro con ese dictamen
  (`gmp.dictaminar_lote_insumo`: registro + rótulo en una transacción).
- Granel: `gmp.dictaminar_granel` registra el R.50.10.1 y la etapa CC_GRANEL.
  Producción fracciona sin esperarlo; `liberar_orden` exige granel aprobado.
- `gmp.v_analisis_pendientes`: tablero de DT.
- Batch record: R.50.10.1 completo en su etapa y tabla de análisis de cada
  insumo consumido.
  Probado en la base real dentro de una transacción revertida (granel y
  rectificación). El camino de aprobar un lote de insumo no se pudo probar: no
  hay lotes en análisis.

### Rol de operario: tareas de planta (2026-10-14, solo front)

- El Tablero del OPERARIO es «Tareas de producción»
  (`src/features/produccion/TareasProduccion.tsx`): por cada orden ABIERTA, el
  próximo paso de planta (PESADA → ELABORACION → FRACCIONAMIENTO), con el
  editor de etapa de la orden (verificaciones de área y vestimenta, pesadas,
  pasos, recuento). «Registrar (realizó)» es su ok y va al batch record.
- Muestreos, controles y contramuestra no aparecen: son de Calidad
  (I.50.4, I.60.12). La base no cambió: un operario todavía podría
  registrarlos desde la orden si se le abre esa pantalla.
- Gerencia de Producción ve las mismas tareas al pie de su inicio (hace la
  pesada).
- El menú del operario queda solo con el Tablero (sin pedidos, órdenes,
  fórmulas, stock ni lotes). Se reabre por rol en «Quién ve qué». Eso incluye
  la recepción de mercadería: si la hacen operarios, hay que habilitarla ahí.

### Tareas de planta, asignación opcional y horarios automáticos (2026-10-14, APLICADO)

Migraciones `20261014180000_gmp_tareas_planta`, `…180100_gmp_tareas_aviso_terminada`
y `…180200_gmp_tareas_calidad_cierra`.

- `gmp.tareas_planta`: tarea de etapa (orden + etapa) o libre (texto de
  Producción). Asignar es opcional; sin asignación la ven todos. Inicio, fin
  y «visto» los pone la base. Registrar una etapa de planta termina su tarea.
- `fn_op_etapa`: si dos registran la misma etapa vale la primera; el segundo
  recibe «Esta etapa ya la registró X a las HH:MM».
- Front: horarios (inicio/fin encadenados), fechas, nombre de quien registra y
  número de pesada son automáticos y de solo lectura
  (`completarAutomaticos` / `agregarRenglon` en `etapasOrden.ts`, con tests).
  El inicio sale de cuando se tocó «Hacer».
- Producción: «Nueva tarea», selector «Para todos / persona» en cada tarjeta,
  aviso «Terminaron» con «Asignarle otra tarea» / «Visto», y puntito rojo en
  «Tablero» del menú.
- Tareas de a varios: las carga uno solo (pedido del codirector).
  Probado en la base real en transacciones revertidas.

### «Tareas»: matriz de Eisenhower del equipo (2026-10-14, APLICADO)

`20261014190000_comercial_tareas_equipo`. Botón «Tareas» al pie del menú
lateral (y en la barra del teléfono), para todos menos operarios; abre la
matriz en grande. Pines de color por persona (`src/features/tareas/colores.ts`,
por nombre de pila: Eliseo azul marino, Diego negro, Mati amarillo, Agustina
magenta, Naza turquesa, Virginia violeta, Anabella verde, el resto por
paleta). Común (la ven y la mueven todos) o propia. Mover: cualquiera que la
vea; texto y «Sacar»: quien la cargó. «Hecha» la cierra. No se borra.
Refresca cada 20 s.

---

## Revisión de seguridad del 2026-10-16 — rama `seguridad/guardas-transiciones`

Revisión del código del 16/9 al 14/10. Las invariantes de catálogo están bien:
RLS forzada, auditoría en todas las tablas, dirección de dependencias, sin
DELETE y sin `service_role`. El defecto era de patrón: **las condiciones de una
transición vivían solo en la RPC, pero la tabla admitía UPDATE (o INSERT)
directo del rol**. Con la sesión propia, desde la consola, se probó en PGlite:

- DT liberaba una orden por PATCH sin etapas ni CC del producto terminado;
- Ventas dejaba una factura AUTORIZADA con un CAE inventado, sin ARCA, o la
  insertaba ya autorizada;
- toda columna `*_por` aceptaba el id de otra persona (firmar por otro);
- `gmp.siguiente_numero` (SECURITY DEFINER, nuestra del 4/9) quemaba números
  de cualquier ámbito.

`20261016120000_seguridad_guardas_transiciones.sql` lo cierra:
el trigger es la autoridad (la RPC queda para el mensaje), el sellado
genérico `core.fn_sellar_autores` en 61 tablas, facturas solo por funciones
SECURITY DEFINER, y el número y el CAE exigen una clave que solo tiene la
Edge Function. Prueba: `supabase/tests/pglite/probar_atajos.mjs`.

Dos detalles que salieron al correr la suite:

- `SELECT … FOR UPDATE` sobre facturas (cobros, `eliminar_pedido`) exige
  UPDATE en alguna columna y la política de UPDATE. Quedan concedidos solo
  sobre `motivo`, que `fn_factura_inmutable` rechaza siempre: bloquea, no
  escribe. `probar_atajos` lo verifica.
- Tres pruebas daban por liberada una orden con un UPDATE de superusuario. El
  trigger ahora lo impide también ahí, así que usan `liberarAtajo` de
  `lib.mjs`, que apaga los triggers solo para ese paso de preparación.

**Criterio para lo que venga:** toda condición de una transición va en el
trigger de la tabla, no solo en la RPC. Toda columna `*_por` nueva se suma al
trigger `trg_sellar_autores` de su tabla.

### Segunda tanda: `20261016130000_seguridad_contadores_y_anulaciones_pt.sql`

- **RN-51 por la puerta de la anulación.** Un movimiento de PT con
  `anula_a_movimiento_id` salía del trigger sin control: Ventas registraba
  como venta un lote retenido «anulando» su entrada. Ahora la anulación de PT
  sigue las reglas de la de insumos (original existente, misma posición,
  opuesto exacto, no se anula una anulación) y no puede ser venta ni
  producción. Prueba: `probar_anulaciones_pt.mjs`.
- **Contadores de OP y de análisis** (`contadores_orden`,
  `contadores_analisis`): tenían políticas FOR ALL. Ahora solo lectura; el
  incremento lo hacen `gmp.siguiente_numero_orden` y
  `gmp.siguiente_numero_analisis`. Prueba: `probar_contadores.mjs`.
- **Revisado y bien:** RN-51 en `movimientos_stock` y en el reparto por lote
  de `movimientos_pt`; cobros, pagos, comprobantes, bloqueos, fórmulas y
  reservas tienen sus guardas en trigger.
- **Decisión abierta (§3.4 del alcance):** nada impide que quien realizó una
  etapa del batch record la controle. El alcance recomienda separación
  configurable con modo «advertencia registrada»; no está implementada.

### Despliegue (en este orden, todo junto)

1. Generar la clave: `openssl rand -hex 32`.
2. Cargarla en Vault con el nombre `arca_registro_clave` (Dashboard →
   Project Settings → Vault, o `select vault.create_secret('<clave>',
'arca_registro_clave')`). No va en ninguna migración (invariante 5).
3. `supabase secrets set ARCA_REGISTRO_CLAVE=<clave>`.
4. `supabase db push`.
5. `supabase functions deploy emitir-factura`.
6. `npm run db:types`.

Entre 4 y 5 la emisión falla (la función vieja no manda la clave): hacerlo
sin facturas en curso.

### Pendiente de decisión

- **Cuenta de verificación** (`verificacion@nailshow.com.ar`): única
  ADMINISTRADOR_SISTEMA, con todos los roles adicionales incluido DT, y la
  contraseña pasó por chat. Dar el rol de administrador a una persona real,
  quitarle los roles y desactivarla (RN-49).
- La §5 de CLAUDE.md prevé un rol de base dedicado con JWT propio para la
  Edge Function. Acá se usó una clave en Vault porque mantiene la llamada a
  nombre del usuario (auditoría) y no depende del secreto de firma de JWT.
  Si se prefiere el rol dedicado, es un cambio acotado a las dos funciones.

---

## Giorgio, el asistente de ayuda (D-57 a D-61) — rama `giorgio`

**Aplicado en la base real (2026-10-19)**, por pedido explícito de la conducción
(no hay proyecto de práctica en la cuenta): `20261019110000_core_giorgio` y
`20261019120000_core_giorgio_tope_mensual`, con asiento en
`schema_migrations`. Verificado ahí: `core.tablas_sin_auditoria()` vacío, RLS
forzada en las dos tablas, `postgres` con BYPASSRLS (lo necesitan
`giorgio_estado` y `giorgio_registrar`), topes USD 1/día y USD 20/mes, hash de
la clave de registro cargado. Edge Function `giorgio` desplegada; sin sesión
responde 401.

**Secretos de la función:** `GIORGIO_CLAVE_REGISTRO` cargado (generado al azar,
no está en ningún archivo). **Falta `ANTHROPIC_API_KEY`**: la carga la
conducción desde el panel de Supabase. Hasta entonces Giorgio responde
«todavía no está configurado».

**Publicado en `main` (2026-10-19)** junto con la revisión de seguridad del 16.
Cuando entren ramas que cambien el menú o la ayuda,
`src/app/giorgio/catalogo.test.ts` regenera
`supabase/functions/giorgio/catalogo.json`: commitearlo y volver a desplegar
la función (`supabase functions deploy giorgio --use-api`).

**Fases:** 1 (base) y 2 (interfaz) hechas; 3 (guía, glosario,
`explicar_numero`) y 4 (evaluación Haiku contra Sonnet) pendientes.

## Athene por concepto y fecha de la factura (2026-12-29) — `20261229110000`

La A/B de Athene se imprime con un solo concepto; los productos quedan en la base.
La fecha se elige hasta 5 días atrás. Al publicar: base, después la función
`emitir-factura` (con la vieja, la fecha elegida se ignora) y al final el front.
D-factura-concepto-1. Prueba: `probar_factura_concepto.mjs`.

## Avisos de poco stock en Berna (2026-12-29) — `20261229100000`

Campanita «Avisos» para Ventas, Gerencia de Producción y Despacho: qué queda poco
en Berna de lo más vendido y si hay en fábrica o hay que producir. Los revisa la
sesión del usuario al abrir y cada 15 minutos. D-avisos-stock-1. Prueba:
`probar_avisos_stock.mjs`.

## Factura X como la de Holistor (2026-12-28) — `20261228150000`

Depósito y datos fiscales en la hoja; la bonificación general al pie y la de cada
producto en su renglón. D-factura-x-impresa-1. Prueba: `probar_emitir_factura_x.mjs`.

## Conciliar cuentas de clientes (2026-12-28) — `20261228120000`

Conciliación por empresa con clientes (solo Administración) y con proveedores.
D-notas-y-saldos-1. Prueba: `probar_notas_y_saldos.mjs`.

## Saldos por empresa (2026-12-24) — `20261224170000`

Las cuentas de clientes y proveedores se ven por empresa (Nail Show, Athene,
Virginia X), con gráfico en la ventana; comprobante, pago y cobro piden la
empresa. Gerencia de Producción ve las cuentas de clientes. D-notas-y-saldos-1.
Prueba: `probar_notas_y_saldos.mjs`.

## Notas y saldos (2026-12-24) — `20261224150000`

Notas de crédito por una parte y de débito, A/B/C por ARCA y X por la app;
«Corregir» factura; remito desde el pedido; cuentas de clientes (A/B y X) y de
proveedores con saldo inicial por empresa y su desglose. Criterios en
D-notas-y-saldos-1. Prueba: `probar_notas_y_saldos.mjs`.

## Cargar factura de proveedores (2026-12-29)

«Cargar factura» en Cuentas de proveedores y en el inicio de Administración: se
elige el proveedor (o se da de alta) y se sugieren tipo, punto de venta,
empresa, concepto, plazo de vencimiento y alícuota de su última factura. Número
e importes nunca. Sin migración.

## Ajustes de proveedores y resumen bancario (2026-12-29) — `20261229140000` y `20261229150000`

En Cuentas de proveedores: «Ajuste acreedor» (sube la deuda, corrige un pago),
«Ajuste deudor» (la baja, corrige una factura) y «Resumen bancario» (lo que cobra
el banco por la tarjeta corporativa, renglón por renglón). Faltan aplicar las dos
migraciones, juntas y antes que el front. `database.types.ts` se completó a mano según la
migración: regenerarlo con `npm run db:types` después de aplicarla.
D-ajustes-proveedores-1. Prueba: `probar_ajustes_proveedor.mjs`.

## Deuda por la X y recibos (2026-12-29) — `20261229130000`

La X suma la deuda y baja el stock; la A y la B de una venta bajan la deuda; el
recibo, al lado de Nail Show y Athene, solo baja la deuda. D-deuda-por-x-1.
Pruebas: `probar_emitir_factura_x.mjs` y `probar_notas_y_saldos.mjs`.

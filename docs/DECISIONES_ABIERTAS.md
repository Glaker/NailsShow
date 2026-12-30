# Decisiones abiertas

Referenciado por `CLAUDE.md` §7: cuando el documento de alcance no cubra algo, se
anota acá y se pregunta. **No se inventa la regla.**

Cada entrada lleva quién decide, qué bloquea, y el valor provisorio si lo hay.
Cuando una se resuelve, se mueve a «Resueltas» con fecha y quién decidió — el
historial importa: el control de cambios de GAMP 5 exige poder reconstruir por
qué el sistema hace lo que hace.

Última actualización: 2026-10-15.

---

## Abiertas — requieren Dirección Técnica

### D-01 · Estándar de firma electrónica

**Pregunta.** ¿Se busca equivalencia con firma digital según la Ley 25.506, o
alcanza con firma electrónica avanzada con trazabilidad?

**Fuente.** §9.2 pregunta 8 del alcance.
**Bloquea.** `core.firmas` y todo el módulo de firma. Cambia los requisitos de
infraestructura de forma sustancial (la firma digital exige certificados de una
autoridad certificante licenciada).
**Estado.** Sin resolver. La fase 1 recortada del demo no la toca.

### D-02 · Quién escribe el veredicto de calidad

**Pregunta.** ¿El veredicto de aprobación o rechazo lo escribe Control de Calidad
o Dirección Técnica?

**Fuente.** Inconsistencia 12 de §10. PG.60.1 asigna la facultad a Control de
Calidad; I.50.6 e I.50.7 la asignan a Dirección Técnica con CC limitado a
informar. Como hoy la misma persona ocupa ambos puestos, en papel la
contradicción es invisible.
**Bloquea.** El sujeto de la política RLS de escritura sobre
`controles_calidad.veredicto`. Hay que elegir uno: la política necesita un rol.
**Estado.** Sin resolver.

### D-03 · Modo de separación de funciones

**Pregunta.** ¿Qué modo aplica a cada tipo de registro: obligatoria, advertencia
registrada, o no aplica?

**Fuente.** §3.4 del alcance.
**Valor provisorio.** `ADVERTENCIA_REGISTRADA` por defecto para toda entidad
nueva, que es lo que el documento recomienda. Bloquear duro un flujo que la
planta no puede cumplir con 11 personas lleva a que el operario busque la vuelta,
que es peor que registrar el desvío.
**Requiere.** Decisión explícita de DT documentada en el control de cambios.
**Estado.** Provisorio en uso, sin confirmar.

### D-25 · Con qué alcance firma la Dirección Técnica suplente

**Pregunta.** ¿La DT suplente (Eliseo Agustín Coggiola) firma las mismas cosas
que la titular (Anabella Gregorini), o hay actos reservados a la titular?

**Conflicto.** Las dos fuentes dicen cosas distintas.

- El **alcance** es explícito: «Dos personas en el rol se modelan como titular y
  suplente… **Ambos pueden firmar liberaciones**, y cada firma queda atribuida a
  la persona concreta que la ejecutó. El sistema no permite firmar en
  representación de otro bajo ninguna circunstancia.»
- La **conducción del proyecto** informó lo contrario el 2026-09-22: el suplente
  ejerce las funciones de Dirección Técnica —aprueba lotes, carga fórmulas— pero
  **no firma el batch record**, que firma únicamente la titular.

No son necesariamente incompatibles: «liberación de lote» y «batch record» son
dos documentos distintos, y es posible que el suplente libere lotes y no cierre
el registro de fabricación. Pero el alcance no distingue, y la diferencia
determina qué puede hacer una credencial.

**Fuente.** § nómina del alcance («Sobre la Dirección Técnica») contra lo
informado por la conducción del proyecto.
**Bloquea.** El batch record —que todavía no existe como tabla— y, antes que
eso, si `gmp.fn_formula_aprobacion` (20260921090000) debe exigir
`es_dt_titular` además de rol `DIRECCION_TECNICA` para pasar una fórmula a
VIGENTE. Hoy no lo exige: cualquiera de las dos personas puede hacer vigente una
fórmula, y queda atribuida a quien lo hizo.
**Valor provisorio.** El del alcance: ambas personas con los mismos permisos,
cada acto atribuido a quien lo ejecutó. Es lo que implementa
`20260922190000_alta_direccion_tecnica_suplente`. No se restringió nada de más
porque restringir sin regla escrita es inventar la regla (CLAUDE.md §7).
**Requiere.** Confirmación de Anabella Gregorini como DT titular, documentada en
el control de cambios. Si hay actos reservados, hay que enumerarlos: en un
sistema BPF «lo firma la titular» tiene que ser una restricción de la base, no
una costumbre.
**Estado.** Sin resolver. Abierta el 2026-09-22.

---

## Abiertas — bloqueadas por documentación faltante

### D-04 · Regla de formación del número de lote (provisoriamente resuelta: R-08)

**Falta.** POE I.40.25 «Asignación de lote», listado como vigente pero ausente
del proyecto.
**Bloquea.** Órdenes de producción y batch record.
**Lo que sí tiene respaldo.** La partida (`P1`, `P2`…) identifica la jornada de
fraccionamiento dentro de un mismo lote de granel (R.40.27.1). El lote y
vencimiento del producto terminado coinciden con los del granel.

### D-05 · Criterio de rotación de stock

**Falta.** POE I.20.3 «Expedición de producto terminado».
**Pregunta.** ¿Se despacha por orden de ingreso (PEPS) o por vencimiento más
próximo (FEFO)? El sistema anterior implementó FEFO.
**Bloquea.** Expedición, pedidos y reservas.
**Nota.** Rotación física y criterio de costeo son decisiones independientes. Se
puede despachar por FEFO y costear por promedio ponderado sin contradicción.

### D-06 · Organigrama vigente

**Falta.** PG.60.1 v03. El vigente (v01) declara 7 personas y la nómina real es
de 11, con 3 operarios sin identificar.
**Bloquea.** La matriz de permisos deriva del organigrama, y el organigrama
documentado es exigencia explícita de BPF. **Bloqueante para producción**, no
para el demo.

---

## Abiertas — menores

### D-07 · Ventana de «inmediatamente» en muestreo de granel

**Fuente.** RN-12, I.50.4. El POE dice que el muestreo se toma «inmediatamente
finalizada la elaboración», sin definición numérica.
**Valor provisorio.** Advertencia registrada si pasan más de **60 minutos**,
configurable.
**Requiere.** Confirmación de DT.

### D-08 · Reinicio del correlativo anual

**Fuente.** §9.3. Los registros usan formato `correlativo/año` (`R.60.18.1.1/24`).
**Supuesto adoptado.** El correlativo se reinicia el 1 de enero.
**Estado.** Supuesto, sin confirmar.

### D-09 · Uso real del rótulo gris «en análisis»

**Fuente.** §9.2 pregunta 6. I.20.2 define cuatro estados con cuatro colores, pero
el sistema anterior parece haber usado solo tres.
**Estado.** Los cuatro colores ya están en `src/app/theme.ts`. Confirmar si el
estado se usa en la práctica.

### D-10 · Formato del número de registro interno del lote

**Fuente.** RN — I.20.1 paso 7 manda asignar un número de registro interno al
lote recibido, pero no define cómo se compone.
**Valor provisorio.** Correlativo por año con prefijo: `RI-00001/2026`, generado
por `trg_numerar_lote_insumo` contra `gmp.contadores`.
**Requiere.** Confirmación de DT, o el POE que fije la regla. Si el formato
cambia, cambia solo la función de numeración: los números ya emitidos no se
tocan, porque están en registros firmados.

### D-11 · Codificación de los depósitos sin número en los POE

**Fuente.** §4.1. Los POE numeran cinco depósitos (01 envase/empaque cuarentena,
04 materia prima cuarentena, 05 materia prima aprobada, 19 PT importado
aprobado, 20 PT importado cuarentena) y nombran otros cinco sin numerarlos.
**Valor provisorio.** Código mnemotécnico: `INF` inflamables, `GRA-CUA` graneles
cuarentena, `ENV-APR` envases aprobados, `CTM` contramuestras, `RET` retiro de
mercado.
**Requiere.** Que la planta confirme si esos depósitos tienen número asignado en
la práctica. Es un dato que se contesta caminando el depósito.

### D-12 · Alta de cuentas durante el demo

**Fuente.** Decisión de implementación, no de negocio.
**Situación.** El registro está abierto (`enable_signup = true`) y sin
verificación de correo (`enable_confirmations = false`), a pedido de la
conducción del proyecto para el demo. El primer usuario que se registra queda
como `ADMINISTRADOR_SISTEMA`; los siguientes entran **desactivados** y sin rol,
y un administrador los habilita. El rol nunca se lee de los metadatos del alta:
con registro abierto, eso sería dejar que cada uno elija su propio permiso.
**Antes de producción.** Cerrar el registro y pasar a alta por invitación. En un
sistema BPF, quién puede tener credencial es parte de lo que se audita, y una
cuenta que se crea sola no tiene a nadie que responda por ella.

### D-13 · Movimiento en la interfaz

**Fuente.** Decisión de la conducción del proyecto, 2026-09-04.
**Situación.** La fase 0 prohibía toda animación. Se revisó: ahora hay
transiciones suaves de estado (hover, foco, apertura de panel, entrada de
tarjeta), de 160 a 220 ms, y sigue prohibido todo lo que se mueva solo o
sugiera que algo se guardó o cambió de estado. `prefers-reduced-motion` anula
todo. Documentado en el encabezado de `src/app/theme.ts`.
**Estado.** Resuelto, se deja anotado porque revierte un criterio anterior.

### D-14 · Quién mueve stock, más allá del ajuste de inventario

**Fuente.** §3.3, tabla del bloque comercial. La matriz tiene una sola fila
sobre stock, «Ajustar stock por diferencia de inventario», con DT, ADM y GP. No
tiene fila para la entrada por compra, la transferencia entre depósitos, el
descarte ni la salida de muestra, que son las otras cuatro operaciones que el
libro de movimientos admite hoy.
**Valor provisorio.** El mismo conjunto de la fila que sí existe: DT, ADM y GP.
Es el más restrictivo de los defendibles. Ampliarlo después es cambiar una
política; recortarlo cuando la gente ya trabaja con el permiso, no.
**Tensión conocida.** La transferencia entre depósitos es trabajo de depósito y
hoy el `OPERARIO` no puede hacerla, aunque sí puede recepcionar y avanzar el
circuito de calidad del lote. Es probable que en la práctica corresponda
dárselo.
**Requiere.** Que la planta diga quién mueve físicamente la mercadería entre
depósitos y quién registra un descarte. Se contesta caminando el depósito, como
D-11.

### D-15 · El catálogo cargado no tiene materias primas

**Fuente.** Carga del 2026-09-10 (`insumos_seguros.csv`, 299 ítems).
**Situación.** Los 299 insumos se reparten en 243 etiquetas, 50 materiales de
envase y 6 de empaque. **Ninguno es materia prima.** Para un laboratorio
cosmético eso es llamativo: la materia prima es el material sobre el que pesan
RN-01 (protocolo de análisis del fabricante), RN-03 (pesada de pigmentos en
recepción) y RN-48 (inflamables al depósito exterior), que son tres de las
reglas que la fase 1 implementó y que hoy no se ejercen sobre ningún ítem real.
También quedan sin uso los depósitos 04 y 05, que los POE dedican a materia
prima en cuarentena y aprobada.
**Requiere.** Confirmar con la Gerencia si el archivo era solo el catálogo de
envase y empaque y falta una segunda carga, o si las materias primas se
registran por otra vía. Hasta que se aclare, los tres booleanos de circuito
están en `false` para todo el catálogo y ninguna de esas tres reglas se activa.

**Contestada el 2026-09-11, salvo los inflamables.** Era lo primero: faltaba una
segunda carga. Llegaron 40 materias primas (migración `20260911140000`), con
`requiere_protocolo` en las 40 por RN-01 y `requiere_pesada_recepcion` en los 29
pigmentos por I.20.1 paso 5. D-16 y D-17 quedaron resueltas el mismo día.

**Lo que sigue abierto: `es_inflamable`.** La Gerencia indicó dejar las 40 en
`false` por ahora. Con fragancias, esencias y monómero en la lista es poco
probable que ninguna lo sea, así que conviene volver a preguntarlo y no tratar
el `false` como respuesta. Mientras siga así, **RN-48 y el depósito exterior
(`INF`) no se ejercen sobre ningún ítem del catálogo**: la regla está
implementada y sin material al cual aplicarse.

**Ojo con cómo se corrige.** `gmp.insumos_catalogo` tiene política de UPDATE
para DT, GP y SYS, así que la base lo permite; pero **no hay pantalla de edición
de insumo** —`/insumos` sólo da de alta—, de modo que hoy el cambio va por
migración. Si se espera que lo toquen ellos desde la aplicación, hay que
construir esa edición primero.

---

### D-18 · Un tercio del catálogo de productos no es producto cosmético

**Fuente.** Carga del 2026-09-11 (`productos.csv`, 483 ítems).
**Situación.** Alrededor de **108 de los 483** no son producto cosmético:
pinceles, fresas, limas, tijeras, empujadores de cutícula, dappen dishes, nail
tips y exhibidores. Son herramientas, descartables y material de venta.
`gmp.productos` es el catálogo de producto terminado alcanzado por Buenas
Prácticas: lo que entra ahí queda sujeto a orden de producción, liberación de
lote, contramuestra y retiro de mercado. Una tijera no tiene nada de eso, y
arrastrarla al circuito ensucia justamente los registros que el inspector mira.
**Se cargaron igual**, porque así vino la lista y porque el maestro tiene que
reflejar lo que la planta vende.
**Requiere.** Que la Gerencia confirme la separación. El lugar natural es la
columna `tipo`, que sigue en `text` esperando vocabulario: alcanzaría con
COSMETICO / ACCESORIO para que el circuito de producción filtre por ahí. Es la
decisión más importante que dejó esta carga.

---

### D-19 · Vida útil de 36 meses pareja para los 483 productos

**Fuente.** Indicación de la Gerencia del 2026-09-11, al cargar la lista.
**Situación.** Se escribió `vida_util_meses = 36` en los 483. Es un valor
declarado, no un dato del archivo. Dos reservas que conviene dejar dichas:

1. La vida útil de un cosmético sale de su **estudio de estabilidad** y es por
   producto. Un inspector la va a pedir por producto, con el estudio detrás. 36
   meses parejos sirve para arrancar, no para sostener.
2. Los ~108 ítems de D-18 **no tienen vencimiento**: un pincel con vida útil de
   tres años es una afirmación sin sentido que hoy está escrita en la base.

**No se puso como `DEFAULT` de la columna**, a propósito: así todo producto
futuro no nace afirmando tres años sin que nadie lo haya dicho de él, y el
asiento de auditoría conserva quién puso el 36 y cuándo.
**Requiere.** Vida útil por producto, o al menos por familia, con el estudio de
estabilidad que la respalda. Y decidir qué se hace con los que no vencen.

---

### D-20 · Nombres truncados en la lista de productos

**Fuente.** Carga del 2026-09-11.
**Situación.** 36 de los 483 nombres vienen cortados en exactamente 40
caracteres, varios a mitad de palabra: «… PINCEL REDONDO KOLINSKY N4 PARA DISE»,
«Fresa Gramaje Medio Diamante Cono trunca», «Empuj de cutíc profesional
redondo-punta». Uno además tiene el carácter final dañado: `176` dice «PARA
DISEí» donde iba «PARA DISEÑO». Parece un campo de 40 en el sistema de origen.
**Se cargaron tal cual**, mismo criterio que R-04: el nombre es la denominación
del papel y la identidad la lleva `codigo_interno`, que está sano.
**Requiere.** El nombre completo de esos 36. Se corrigen por migración
rectificativa. No es urgente pero sí visible: son los nombres que el operario
lee en pantalla.

---

### D-21 · Dos productos marcados como discontinuados en el propio nombre

**Fuente.** Carga del 2026-09-11.
**Situación.** `136` «(No se usa mas) NAIL PREP 12ML» y `138` «no se
usaCLARIFICADOR ( CLEANSER ) 250ML» traen la baja escrita en el nombre. Se
cargaron con `activo = true` como todos los demás: bajarlos habría sido
interpretar una cadena de texto, y `activo` es una decisión de la Gerencia.
Nótese que `385` es «CLARIFICADOR ( CLEANSER ) 250ml. (NUEVO)», lo que sugiere
que `138` es su versión vieja.
**Requiere.** Confirmar y desactivarlos. Es un `update` de dos filas.

### D-22 · Significado del color de fila del inventario de apertura

**Pregunta.** `inventario_apertura.csv` (carga de saldo inicial de apertura,
2026-09-16) trae una columna `color_origen` con VERDE, AMARILLO, ROJO, VIOLETA
y CELESTE en casi todas las filas (644 de 650). No correlaciona con tener
cantidad cargada (103 de 289 «verde» están vacíos), así que no significa «hay
stock». Se desconoce qué codifica: ¿depósito físico? ¿categoría de reposición?
¿urgencia de reconteo?
**Fuente.** §4.1 de `docs/ESPEC_SALDO_INICIAL.md`.
**Bloquea.** Nada todavía: se importó como metadato crudo en
`gmp.lotes_insumo.color_origen`, sin interpretar (migración
`20260916160000_carga_saldo_apertura.sql`). Bloquea sí cualquier regla o vista
que quiera usar el color para algo (filtro, alerta, agrupación).
**Estado.** Sin resolver.

### D-23 · Clasificación de los ítems del inventario fuera del catálogo de insumos

**Pregunta.** `inventario_apertura.csv` trae 294 códigos (de 647) que no están
en `gmp.insumos_catalogo`: herramientas (pinceles, limas, fresas, tijeras,
empujadores), mobiliario y POP (código `550`, exhibidores), merchandising
(remeras, gorras, delantales), libros, lámparas y algunas materias
primas/semielaborados todavía no catalogados (geles, cremas, monómeros,
aceites, alcoholes, pigmentos adicionales a los ya cargados, etc. — ver el
detalle completo en `scripts/apertura/pendientes.md`, generado junto con la
migración). Decidir esto implica: (a) si entran al catálogo GMP en absoluto —
las herramientas y el merchandising probablemente no, por el mismo motivo que
`docs/DECISIONES_ABIERTAS.md` ya señala para `gmp.productos` (herramientas
mezcladas con producto cosmético); (b) para lo que sí es insumo real, qué
`tipo_insumo_enum`, `requiere_protocolo`, `requiere_pesada_recepcion` y
`es_inflamable` les corresponde.
**Fuente.** Análisis de la carga de saldo de apertura, 2026-09-16.
**Bloquea.** Que esos 294 códigos tengan saldo inicial cargado. Hasta que se
resuelva, quedan fuera del sistema por completo (ni catálogo ni stock).
**Estado.** Sin resolver. No se inventó una clasificación para no fabricar
`requiere_protocolo`/`es_inflamable` sin que la planta lo confirme (CLAUDE.md
§7).

### D-24 · Códigos duplicados del inventario de apertura, para cuando se catalogen

**Pregunta.** 9 códigos de la planilla de origen aparecen más de una vez bajo
el mismo `codigo_interno` (`101ET`, `105ET`, `131ENV`, `135GAT` ×3, `136PRE`,
`340AC`, `391BOM`, `511`, y `550` con 9 renglones de mobiliario). Ninguno está
hoy en `gmp.insumos_catalogo` (quedan dentro de D-23), así que la migración
`20260916160000` no tuvo que resolverlos todavía, pero el script
(`scripts/apertura/generar_migracion.mjs`) ya los consolidaría sumando
cantidades el día que el código exista en el catálogo. Falta confirmar que sumar
sea lo correcto en cada caso: por ejemplo `136PRE` junta dos materias primas
con nombre distinto (`NAIL PREP` y `ACETATO DE BUTILO`) bajo el mismo código,
que podría ser un error de captura en vez de dos compras del mismo insumo.
**Fuente.** §4.2 de `docs/ESPEC_SALDO_INICIAL.md`.
**Bloquea.** La exactitud del saldo de estos 9 códigos el día que entren al
catálogo (D-23).
**Estado.** Sin resolver.

---

### D-26 · El saldo de apertura no es un conteo de existencias

**Hallazgo (2026-09-23).** La carga `20260922200000` tomó como existencia la
columna CANTIDAD de la hoja INVENTARIO. Para las materias primas vale 1 en todos
los renglones: es «1 envase», la unidad a la que se refiere el costo. Quedaron 1 g
de monómero, 1 g de agua, 1 g de glicerina.
**Resuelto en forma provisoria** (`20260923150000`, indicación del codirector
técnico): 1 envase × CONTENIDO de la planilla, con la unidad confirmada
(líquidos en litros, polvo/pigmentos/acrílicos en kg), pasado a la unidad del
catálogo. Asentado como conteo **provisorio**, con ajuste de inventario: el 1
original sigue en el kardex.
**Queda abierto.** El conteo físico. Se carga en «Conteo de inventario»
(`/conteo`), que arranca mostrando los provisorios. Las fragancias (1000 ml, sin
densidad, llevadas en g) y las materias primas fuera de la lectura confirmada
(top coat, nail prep, adhesivo, aloe, propilenglicol, microperlas, resina) no
tienen provisorio: hay que contarlas.
**Decide.** Gerencia de Producción (el conteo).

### D-27 · Recetas de la hoja C.V.D. que no entraron

**Contexto.** De 204 renglones celestes entran 142 (26 productos). Los insumos
que faltaban se dieron de alta en `20260923135000`. Los 62 restantes están en
`scripts/lista_materiales/pendientes.md`: variantes descartadas o
discontinuadas, bloques sin producto en el catálogo (esmalte 201, removedor 1 L,
sanitizante 1 L), los componentes de los DUO (son productos terminados: un DUO
es un kit de dos productos y una bolsita) y la etiqueta de lote del primer, que
no tiene código en la planilla.
**Pregunta.** ¿Se dan de alta como producto el removedor 1 L y el sanitizante
1 L, y qué código lleva la etiqueta de lote del primer?
**Decide.** Gerencia de Producción.

### D-28 · Unidades leídas de la hoja C.V.D.

**Contexto.** La planilla no dice la unidad de cada cantidad. Se leyó de la
fórmula de costo de la celda de al lado y está escrita, con su razón, en
`scripts/lista_materiales/decisiones.mjs`. Por indicación: esencia siempre en
ml, aceite de cutícula con la densidad de la vaselina líquida liviana
(_Paraffinum liquidum perliquidum_, 0,845 g/ml a 20 °C), crema a granel
(en kg en la planilla, en g en el sistema). Por lectura: monómero en litros;
en el sanitizante el alcohol, el agua y la glicerina en ml y la fragancia, el
pigmento y el aloe en g; alcoholes del cleanser en litros.
**Pregunta.** Confirmar esas lecturas y que 101MONO sea metacrilato de etilo
(EMA), o cargar la densidad del certificado del proveedor.
**Decide.** Dirección Técnica.

### D-29 · Criterios propios en el alta de insumos del 2026-09-23

**Contexto.** Al dar de alta los insumos que faltaban (`20260923135000`) hubo
que elegir cosas que la planilla no dice. Están marcadas para revisar:

- **Primer, bonder y removedor a granel en ml**, como la esencia: se compran
  líquidos y no hay densidad medida.
- **Primer, bonder y removedor marcados inflamables** (RN-48, al depósito
  exterior): son a base de solvente. Es la opción conservadora; confirmar con
  la hoja de seguridad.
- **Alcohol para sanitizante (135SAN) con la densidad del etanol 96 GL** en el
  saldo provisorio.
- **Toalla**: la tela como materia prima sin protocolo y la estampa como
  etiqueta, hasta que se resuelva D-18.
  **Decide.** Dirección Técnica.

### D-30 · Factura a monotributistas: A, no B · RESUELTA

**Confirmada por Administración el 2026-12-16**: a monotributistas, Factura A.

**Contexto.** La indicación fue «A a Responsable Inscripto, B a Consumidor
Final o Monotributista». Probado en homologación de ARCA el 2026-09-24: una
**Factura B a un monotributista se rechaza** (código 10243, «Condición IVA
receptor no es válido para la clase de comprobante»), y una Factura A al mismo
receptor se autoriza. La tabla oficial (FEParamGetCondicionIvaReceptor) lista
para Monotributo las clases «A/ALEY/C».
**Implementado.** `comercial.clase_factura()`: A a Responsable Inscripto y a
Monotributo; B a Consumidor Final, Exento y No Alcanzado.
**Pregunta.** Que el contador confirme el criterio antes de producción.
**Decide.** Gerencia, con el estudio contable.

### D-31 · Quién emite facturas

**Contexto.** La matriz §3.3 reserva «Emitir factura y solicitar CAE» a
Administración y Gerencia. Por indicación del codirector técnico (2026-09-24)
las emiten Matias Alonso, Nazarena y Diego (sin cuenta todavía). Matias y
Nazarena tienen rol GERENCIA_PRODUCCION.
**Implementado.** Pueden emitir ADMINISTRACION, GERENCIA y GERENCIA_PRODUCCION.
Dirección Técnica, no.
**Pregunta.** Cuando se emita PG.60.1 v03 (D-06), definir si facturar queda en
Gerencia de Producción o si Matias y Diego pasan a un rol comercial.
**Decide.** Gerencia.

### D-32 · El resultado de ARCA lo registra la sesión del usuario

**Al 2026-12-17.** Desde `20261016120000`, `fijar_numero_factura` y
`registrar_resultado_factura` exigen la clave `ARCA_REGISTRO_CLAVE`, que solo
tienen la Edge Function y Vault: una llamada suelta con la sesión de un usuario
ya no puede registrar un CAE. Queda decidir si con eso alcanza para producción o
si además se pide el rol dedicado o la verificación diaria. Hasta que se decida,
no se activa ningún emisor de producción.

**Contexto.** La Edge Function corre con el token de quien aprieta «Emitir»
(CLAUDE.md §5), y registra la respuesta de ARCA con esa misma sesión. Un
usuario con permiso de emitir podría, llamando a la API directamente, registrar
una respuesta inventada con un CAE falso. La base valida la forma (CAE de 14
dígitos, vencimiento, número único) y guarda la respuesta completa, pero no
puede saber si ARCA la emitió.
**Mitigación hoy.** Homologación: no hay comprobantes fiscales reales.
**Antes de producción.** Que el registro del resultado lo haga un rol de base
dedicado, sin BYPASSRLS, que solo la Edge Function puede asumir (CLAUDE.md §5),
o una verificación diaria que contraste cada factura AUTORIZADA con
FECompConsultar.
**Decide.** Dirección Técnica y conducción del proyecto.

**Resuelta (2026-12-23).** Para arrancar alcanza con `ARCA_REGISTRO_CLAVE`.
Después se suma el control diario contra ARCA (FECompConsultar): pendiente.

### D-34 · El módulo de Administración no está en el documento de alcance

**Contexto.** `Requerimientos_App_Administracion_Nail_Show.docx` (2026-09-29)
pide RRHH y sueldos, comisiones, tesorería (cajas, bancos, cuentas de
terceros), COMEX y courier, monotributos y envíos al estudio contable. Nada de
eso está en el alcance v02, que sí cubre stock valorizado, comprobantes,
cuentas corrientes y contabilidad (§4.12).
**Tensión.** El alcance planea contabilidad propia en partida doble (RN-60 a
RN-62); el documento nuevo dice que no hace falta reemplazar al ERP ni al
sistema contable, sino integrarlos (Holistor).
**Pregunta.** ¿Se incorpora el documento como §4.14 del alcance, con reglas
numeradas? ¿Contabilidad propia o importación desde Holistor? ¿Qué conceptos
de liquidación y qué reglas de comisión?
**Implementado mientras tanto.** Solo lo que ya está en el alcance (ítems 24 y
25 de la cola, en lo que cubre §4.12). RRHH, comisiones y COMEX esperan.
**Decide.** Gerencia, con el estudio contable.

### D-35 · Qué stock mira el pedido de Nail Show y qué pasa con lo que no sale

**Contexto.** Pedido del 2026-09-29: el pedido se compara con Calle 5 y lo que
falta se produce; Silveira despacha completo o con faltantes.
**Preguntas.**

- ¿Solo Calle 5, o también lo que está en fábrica (PTF)?
- Lo que no salió en un despacho con faltantes, ¿sigue en el mismo pedido o
  genera uno nuevo por la diferencia?
- El «Sale» suelto de Calle 5, ¿queda para venta de mostrador o se quita?
  **Supuesto adoptado.** Solo Calle 5; el faltante queda pendiente en el mismo
  pedido; el «Sale» suelto queda para mostrador.
  **Decide.** Gerencia.

### D-36 · De dónde sale el costo para el stock valorizado

**Contexto.** El documento de Administración pide stock valorizado y el
alcance (§4.12.2) lo modela con costo por lote y promedio ponderado móvil. El
sistema no tiene costos: `movimientos_stock` no se valoriza (cabecera de 20260910170000) y el comprobante del proveedor (20260929100000) trae el total,
no el precio por renglón.
**Pregunta.** ¿El costo del insumo sale del comprobante del proveedor
(cargando precio por renglón en la recepción) o de una lista de costos? ¿Y el
del producto terminado: materiales según receta, o se suma mano de obra e
indirectos?
**Mientras tanto.** Sin stock valorizado; el resultado mensual es de gestión
y no tiene costo de lo vendido.
**Decide.** Gerencia, con el estudio contable.
**Respondida por R-10 (2026-10-09):** costo del lote cargado en la recepción
(identificación específica); producto terminado = materiales según fórmula +
mano de obra.

### D-37 · Tres emisores de factura sobre un mismo stock

**Decidido por Administración (2026-12-16 y 2026-12-17).** Corrige lo de abajo
donde difiera.

- Emiten **Nail Show SRL** y **Athene del Plata SRL** (Responsables Inscriptos, A
  y B) y **Nazarena Mariel Bakas** (monotributo, C). **Virginia Arleo no
  factura.**
- Factura quien recibió el dinero, y se elige caso por caso: Santander y
  Provincia → Nail Show; ICBC y Mercado Pago → Athene; Pago Nube → Nazarena.
- Un solo punto de venta por emisor para todos los canales, a prueba: Nail Show
  4, Athene 3. El de Nazarena lo da de alta el estudio contable.
- Ninguno es agente de percepción de IIBB: `ImpTrib` queda en 0.
- Tope anual de Nazarena (categoría C): $ 24.670.494,31. Al 2026-12-17 llevaba
  $ 24.530.813,14 en 12 meses (99,4 %), emitidos fuera de la app.

**Implementado (`20261217130000`).** `comercial.puntos_venta` (emisor y canal),
canal en cada factura, emisor asociado a cada cuenta de fondos, aviso del tope
sin bloqueo y pestaña «Emisores» en Facturas. La configuran Gerencia y el
Administrador del sistema (§3.3), no el rol Administración.
**Límite.** Un cobro no se ata a un pedido: si no está imputado a una factura
suya, la sugerencia sale de los cobros del cliente sin imputar.
**Sigue abierto.** Punto de venta y certificado de Nazarena, certificados de los
tres CUIT, fecha de corte con Holistor, que Holistor no emita por el punto 3 de
Athene, y la pregunta 4 de abajo.

**Actualización (2026-12-23).** Certificados y relaciones de Nail Show y Athene
cargados, y login a ARCA verificado. Holistor no usa más el punto de venta 4 de
Nail Show ni el 3 de Athene. Nazarena sigue sin certificado ni punto de venta.

**Planteo original (2026-09-30).**

**Contexto.** Indicación del usuario (2026-09-30): las facturas se pueden
emitir a nombre de **Virginia Arleo** (la dueña, persona física), **Athene
del Plata** y **Nail Show SRL**, que son «titulares solidarios del stock». El
sistema tiene hoy un solo emisor vigente (`comercial.configuracion_fiscal`,
índice «una vigente»), y la clase de factura depende solo del receptor
(`clase_factura`: A o B), lo que supone un emisor Responsable Inscripto.
`comercial.facturas` ya guarda CUIT y punto de venta por factura, así que el
cambio de fondo es de configuración, elección y reportes, no de la factura.
**Preguntas.**

1. CUIT y condición frente al IVA de cada uno. Un emisor monotributista emite
   Factura C, no A ni B: la clase pasa a depender de emisor y receptor.
2. Quién elige el emisor de cada factura, y si hay una regla (por cliente,
   por canal, por tope de facturación del monotributo) o es libre.
3. Un certificado por CUIT, o uno solo con el servicio de facturación
   delegado por los otros dos en ARCA.
4. Para el estudio contable: si el stock es de los tres sin distinción, ¿cómo
   se reparte el crédito fiscal de compras (va a quien fue facturado) y cómo
   se registra que un emisor venda mercadería que compró otro? Esto decide si
   el stock, IVA Compras/Ventas y las cuentas corrientes se separan por
   titular o se siguen llevando como uno solo.
   **Implementado sin los datos** (20260930150000, en homologación): varios
   emisores vigentes con su condición frente al IVA, elección al facturar y
   Factura C para el emisor monotributista o exento. **Suposición a confirmar:**
   la C cobra el mismo total que una A o B del mismo pedido (neto + IVA de los
   renglones, sin discriminar IVA), porque el precio de lista es el precio final.
   Certificados: `AFIP_CERT_<CUIT>`/`AFIP_KEY_<CUIT>` por emisor, o
   `AFIP_CERT`/`AFIP_KEY` si los otros delegaron el servicio.
   **Falta:** los CUIT y condiciones reales (una fila por emisor en
   `comercial.configuracion_fiscal`) y la respuesta 4, que puede pedir separar
   IVA y cuentas corrientes por emisor.
   **Decide.** Gerencia, con el estudio contable.

## Rama sesion-15-oct (número definitivo al integrar en main)

### D-sesion-15-oct-1 · Comentarios en solicitudes de pago — adoptada 2026-10-15

Pedido del usuario: Gerencia de Producción ve todas las solicitudes de pago,
sin aprobarlas ni pagarlas, y quien ve una solicitud puede comentarla. Los
comentarios son append-only, a nombre propio y con la hora de la base
(20261015120000, §2.2 del documento de Administración).

### D-sesion-15-oct-2 · El Administrador del sistema no comenta — provisoria

Ve todas las solicitudes (lectura completa, §3.5), y con la regla «comenta
quien ve» habría pasado a escribir. Se lo excluye de comentar
(20261015120100) por ser su acceso de lectura; sí comenta una solicitud que
cargó él mismo, como cualquier solicitante. **A confirmar** por el
usuario: si debe poder comentar, se revierte con una migración nueva.

## Rama ventas-pedidos (número definitivo al integrar en main)

Ventas, pedidos, roles y respaldos (2026-10-15). Número provisorio por rama
(CLAUDE.md §6, Git).

### D-ventas-pedidos-1 · Agustina: producción y ventas

**Contexto.** El modelo ya admite varios roles por usuario
(`core.usuarios.roles_adicionales`, claim `roles`, `core.es_rol`). Agustina
sería VENTAS con ENCARGADA_STOCK adicional («Pedidos a armar», lo que hoy hace
Silveira).
**Resuelto (2026-10-15):** Tercerizados se abre **solo a Agustina**, no a todo
VENTAS. Como el menú y RLS son por rol, hace falta un permiso por usuario o un
rol propio: se define al implementar el bloque 2.
**Resuelto (2026-10-22):** Agustina es VENTAS con ENCARGADA_STOCK adicional y
Silveira conserva ENCARGADA_STOCK (`20261022150000`, `20261022150300`).
**Decide.** Gerencia.

### D-ventas-pedidos-2 · Especificaciones y Gerencia de Producción — resuelta 2026-10-15

Sale del menú de GP y **pierde también la escritura** en
`gmp.especificaciones` (políticas de DT y GP). Va en la migración del bloque 2.

### D-ventas-pedidos-3 · Vendedores nuevos: Johana, María del Rosario, Silvina Alegre

Pendientes, sin reglas inventadas: lista y escala de educadores (Johana);
comisión de mayorista Santa Fe (María del Rosario); integración o carga manual
de Tienda Nube (Silvina). Faltan los correos y los valores del atributo que las
distingue (canal, zona). No bloquea el bloque 3.
**Decide.** Gerencia, en reunión.

### D-ventas-pedidos-4 · Pedido que vuelve a Nazarena — resuelta 2026-10-15

Si Ventas cambia productos o cantidades después de la fecha propuesta, la fecha
queda «a reconfirmar» y vuelve a la bandeja de GP. Si cambia solo precio,
descuento o forma de pago, no vuelve. Mientras esté «a reconfirmar», el pedido
no cuenta en estadísticas.

### D-ventas-pedidos-5 · Tope de descuento efectivo por rol — adoptada 2026-10-15

Los descuentos se encadenan (`1 − Π(1 − dᵢ)`). Superar el tope del rol **no
bloquea**: pide autorización de GERENCIA. Los valores por rol los fija
Finanzas y son configurables.

### D-ventas-pedidos-6 · Pago antes de facturar: anticipo

**Adoptado (modelo):** anticipo imputado al pedido y aplicado a la factura
cuando se emite.
**Abierto (fiscal):** por la Ley de IVA (art. 5), un anticipo que congela
precio puede generar el hecho imponible al cobrarse. No se implementa la
lógica fiscal hasta que confirme el contador.
**Decide.** Contador.

### D-ventas-pedidos-7 · Reproceso de mercadería devuelta desde Calle 5

No existe en el sistema y el POE (RN-25) no está redactado. El bloque 5 queda
diferido hasta que exista el POE; no se diseña el circuito antes.
**Decide.** Dirección Técnica.

### D-ventas-pedidos-8 · Respaldos: destino, PITR y conservación

- **Destino de la copia externa:** almacenamiento a nombre de la empresa, nunca
  una cuenta personal. Cuál, a confirmar. El workflow toma el destino por
  secreto, cifra la copia y la clave queda fuera del repo.
- **PITR:** lo decide la Dirección con `docs/SEGURIDAD_Y_RESPALDOS.md`. La copia
  nocturna externa va igual.
- **Conservación propuesta:** copias diarias por 30 días, mensuales por 10
  años, y nunca borrar datos de la base viva. Fundamento: I.60.12 retiene
  muestras de archivo un año después del vencimiento (vida útil de 36 meses: al
  menos cuatro años desde la fabricación); el Código Civil y Comercial (art. 328) exige conservar la documentación comercial diez años.
  **Decide.** Dirección Técnica y contador.

### D-ventas-pedidos-9 · Exportación completa — adoptada 2026-10-15

Todas las tablas, incluidos costos y auditoría, solo para ADMINISTRADOR_SISTEMA
y GERENCIA. Cada exportación queda registrada con autor y fecha.

### D-ventas-pedidos-10 · Foto del importe pedido y condición de estadísticas — adoptada 2026-10-15

Un pedido cuenta en las estadísticas de ventas solo cuando Nazarena propuso
fecha para el pedido **entero** (no solo para renglones demorados) y Ventas lo
confirmó. En ese momento se congela una foto del importe pedido (cantidades,
precios y descuentos tal como quedaron). Las ediciones posteriores cambian el
importe enviado o facturado, nunca la foto. La foto se implementa antes de
habilitar la edición en APROBADO.

### D-ventas-pedidos-11 · Rama base del trabajo

`main` está 82 commits atrás de `costos-fase-1`, que es lo aplicado en la base
real. `herramientas`, `sesion-15-oct` y `ventas-pedidos` salen de
`costos-fase-1` (desde `main` no compilan: les faltan archivos como
`src/features/costos/`). `ventas-pedidos` va encima de las otras dos. Falta
decidir cuándo se lleva todo a `main` (Vercel publica desde `main`).

### D-ventas-pedidos-12 · Árbol de trabajo ordenado — resuelta 2026-10-15

Los cambios sin commitear eran del usuario, de otras sesiones: quedaron en
`herramientas` (sesión A) y `sesion-15-oct` (sesión B), un commit por tema.
Siguen sin commitear, a decisión del usuario: `react-doctor`, `shadcn`, el
script `doctor` y la clave `intent` de `package.json`; `AGENTS.md`;
`.claude/skills/`; `.impeccable/review/`; `react-doctor.yml`.

### D-ventas-pedidos-13 · «Aprobado» se guarda como CONFIRMADO — a confirmar

El plan aprobado hablaba de un estado nuevo APROBADO. En la base, el pedido de
venta aprobado queda en el **CONFIRMADO** de siempre, porque es el estado que
leen Calle 5, el armado, el despacho, la facturación y los S-xxxx (14
migraciones y unas 15 partes del front). Lo nuevo es cómo se llega: solo desde
FECHA_PROPUESTA y con foto, y eso lo controla la base (20261019130100). La
pantalla lo muestra como «Aprobado» en los pedidos de venta. Renombrarlo
obligaría a reescribir todo el circuito posterior sin cambiar ninguna regla.

### D-ventas-pedidos-14 · Ventas confirmadas antes del circuito nuevo — resuelta 2026-10-19

Los pedidos de venta que ya estaban CONFIRMADOS o CUMPLIDOS antes de
20261019130100 no tienen foto y no aparecen en `comercial.v_ventas_pedidas`.
**Resuelta por el usuario (2026-10-19):** sin foto retroactiva. La
estadística de importe pedido arranca desde la puesta en servicio de 20261019130100.

Nota de numeración: el circuito se escribió como 20261015130000/130100 y se
aplicó como 20261019130000/130100. Los números intermedios los usa la rama
giorgio, cuyas 20261019110000 y 120000 ya están registradas en la base real.

### D-ventas-pedidos-16 · Giorgio en espera de la dirección — abierta

Suspendido hasta que la dirección decida si se paga la API. Mientras tanto: no
se trabaja en la rama `giorgio` ni en su worktree (queda commiteada y sin
integrar); no se crea ninguna clave de API, ningún secreto
`ANTHROPIC_API_KEY`, ninguna Edge Function de Giorgio ni ninguna tabla de su
registro, en ninguna base; nada de Giorgio entra en las ramas en curso.
**Diseño acordado para cuando se retome:**

1. Primero una capa **sin IA**: ayuda por pantalla, tarjetas de «de dónde sale
   este número» armadas por el sistema, buscador con «Llevame a…» y preguntas
   frecuentes por rol.
2. Una capa **con IA, apagada**, que se activa solo si el registro de uso
   muestra que hace falta, con tope mensual configurable.
   Las decisiones D-57 a D-60 de la rama `giorgio` se renumeran con la
   convención por rama (CLAUDE.md §6, Git) cuando se retome.
   **Decide.** Dirección.

### D-ventas-pedidos-15 · Quién propone la fecha — adoptada

Solo Gerencia de Producción (Nazarena). Gerencia no, porque la política de
UPDATE de `comercial.pedidos` no la incluye y el pedido no pasaría a
FECHA_PROPUESTA.
**Abierta:** quién propone fechas cuando Nazarena está ausente.

### D-ventas-pedidos-17 · Gantt por producción de producto, no por pedido — resuelta 2026-10-19

**Resuelta (diseño aprobado por el usuario el 2026-10-19, 20261019140000):** la
unidad sigue siendo el pedido de producción, pero cada S-xxxx nuevo lleva un
solo producto (al aprobar una venta, uno por producto que falta). GP elige el
destino de cada uno (`para_pedido_id`: una venta aprobada que lleve el producto,
o stock) y carga producción nueva con `comercial.crear_produccion`. Consumos,
«Terminado», lote y reserva no cambian. Límites aceptados: una producción va a
un solo destino; reasignarla no avisa a la venta que la pierde.

Planteo original:
Pedido del usuario (2026-10-16), para después del bloque 3: en el Gantt,
Nazarena no carga un pedido entero sino **producción de un producto**, y decide
para qué pedido va o si es para tener en el depósito. Hoy el Gantt planifica
pedidos (`comercial.pedidos.plan_inicio`, `plan_dias`) y lo que falta de una
venta va a Producción como un S-xxxx entero (`para_pedido_id`). **A diseñar**:
la unidad de planificación (producción de un producto con cantidad), cómo se
asigna a uno o varios pedidos o a stock, y cómo convive con la fecha
comprometida del bloque 3.

## Rama stock-pt-orden (número definitivo al integrar en main)

### D-stock-pt-orden-1 · La orden terminada carga el stock — adoptada 2026-10-22

**Decisión del codirector técnico.** Al terminar la orden, Gerencia de
Producción carga lo obtenido en la fábrica (PTF) con el lote, retenido; cuando
la DT libera, queda disponible. Si la orden tiene pedido, la entrada va a
nombre del pedido y su «Terminado» no la repite. El control de calidad y la
liberación siguen siendo de la DT (RN-51). La carga inicial de producto
terminado se hace con «Entró» o «Contar»; la trazabilidad la da el lote.
**Dónde está.** `20261022150100_comercial_orden_terminada_entra_a_stock.sql`.

### D-stock-pt-orden-2 · Depósito Berna y movimiento libre — adoptada 2026-10-22

**Decisión del codirector técnico.** Tercer depósito de producto terminado,
Berna (BER), con Fábrica y Calle 5 en una pestaña «Depósitos». Se transfiere
en cualquier sentido entre los tres; lo que sale de la fábrica toma solo lo
liberado (RN-51). Los pedidos se siguen despachando desde C5 o PTF.
**Pendiente.** Si Berna despacha pedidos de clientes.
**Dónde está.** `20261022150200_comercial_deposito_berna.sql`.

### D-liberacion-1 · La DT revisa la orden después de que Producción la termina — adoptada 2026-10-22

**Decisión del codirector técnico.** Terminada la orden, todas las etapas se
siguen registrando y controlando hasta que se libera, se rechaza o se anula.
Antes solo se registraba la revisión del batch record: lo que había quedado
sin controlar, y el análisis del granel, trababa para siempre la liberación
(`gmp.faltantes_liberacion` exige todo registrado y controlado). Lo que se
registra después de terminar queda con su fecha real y a nombre de quien lo
hace.
**Dónde está.** `20261022170000_gmp_revision_tras_terminar.sql`.

### D-recepcion-2 ter · Envases controlados al registrar la recepción — adoptada 2026-10-22

**Decisión del codirector técnico.** Lo que se constata en la recepción es el
control de los envases, empaques y etiquetas: se dan por controlados al
guardar la recepción, sin preguntas. Los que habían quedado en cuarentena se
dan por controlados con un clic desde Recepciones. Si su recepción ya se
había cargado a stock, siguen en el depósito donde se cargaron: pasarlos a
aprobados es una transferencia.

### D-loteo-1 · Hoja de loteo impresa desde el sistema — adoptada 2026-10-22

**Decisión del codirector técnico.** «Lotear» es una función propia, que no
depende de las órdenes de producción. Va como tarjeta chica en el tablero de
Gerencia de Producción y abre la hoja directamente. Imprime la hoja de la
plantilla de la planta («lote 20102026.pptx»): 72 etiquetas de 15 × 8 mm en
las mismas posiciones, Calibri 8 pt. No se cambia ninguna medida. Los dos
renglones se editan una vez y valen para las 72.

- Primer renglón por defecto: la fecha de hoy en DDMMAAAA.
- Segundo renglón por defecto: `v:MM/AA` a tres años, como la plantilla.

Desde la ficha de una orden, «Lotear» propone en cambio la fecha y el
vencimiento de esa orden.

Se imprime en A4 al 100 %: la diapositiva de PowerPoint va centrada en la
hoja, como la imprime PowerPoint sin «ajustar al papel».
**Pendiente.** Confirmar con la primera hoja impresa que las etiquetas coinciden
con las que salían de PowerPoint. Si PowerPoint las escalaba al papel, salían
un poco más grandes.
**Dónde está.** `src/features/produccion/Loteo.tsx`, `posicionesLoteo.ts`, `global.css`.

### D-estado-orden-envasado-1 · Corregir la unidad de un lote — adoptada 2026-11-04

**Decisión del codirector técnico.** «Corregir cantidad» en la ficha del lote
también cambia la unidad (g, kg, ml, L, UNIDAD), con motivo, mientras el lote
no entró a stock. Después no: su saldo está asentado en la unidad vieja y se
corrige con un ajuste de inventario. La fila de `comercial.correcciones_lote`
guarda la unidad anterior y la nueva. Origen: tapas y bombas dadas de alta
desde la recepción en kg porque el alta de insumo proponía «Materia prima» en
kg; el alta ya no propone ni tipo ni unidad.

### D-familias-sku-1 · Familias de SKU y una fórmula por fragancia — adoptada 2026-11-05

**Decisión del codirector técnico.** Cada producto lleva una familia
(Exfoliante, Sanitizante, Polvo acrílico…) y una variante (la fragancia o el
color). Los productos de la misma familia y variante son presentaciones de la
misma fórmula: solo cambian las cantidades del lote. Cuando la DT deja vigente
la fórmula de una presentación, la base emite la misma versión en las demás,
aprobada por esa DT en la misma transacción, y da de baja la que regía en cada
una. No se replica a una presentación que ya la tiene ni a una que envasa un
granel (versión «Envasado»). En Fórmulas se navega por familia, variante y
presentación. La agrupación inicial la hizo Claude por nombre y se corrige en
la ficha del producto.

### D-densidad-supuesta-1 · Densidad supuesta de fragancias y pigmentos — adoptada 2026-11-05

**Decisión del codirector técnico.** Una fragancia o esencia sin densidad
cargada se toma como 0,98 g/mL (cercana al agua) y un pigmento como 2,0 g/mL,
para que la fórmula estime la densidad del producto (D-33). Son dos filas de
`gmp.densidades_referencia` de literatura, marcadas como supuestas, que se
asignan a las materias primas sin densidad por nombre o código, también al
dar de alta una nueva. Si hay certificado o medición, se carga la propia y se
cambia en la ficha del insumo.

### D-eliminar-lote-1 · La DT elimina un lote de insumo no usado — adoptada 2026-11-05

**Decisión del codirector técnico.** La Dirección Técnica, y solo ella,
elimina un lote de insumo en cualquier momento, con motivo, desde su ficha.
No se borra: queda en `comercial.lotes_eliminados` a su nombre, el saldo que
tenía sale con un ajuste ERROR_DE_REGISTRO que apunta a esa fila y
`gmp.lotes_quitados` lo oculta de toda consulta (como D-recepcion-5). Un lote
del que ya salió material (consumo de producción, venta, muestra, descarte o
retiro) no se elimina, porque perdería su trazabilidad, y tampoco un lote de
saldo de apertura: esos se corrigen con un ajuste o un conteo.

### D-estabilidad-1 · Estudios de estabilidad acelerada — adoptada 2026-11-05

**Decisión del codirector técnico.** Sección «Estabilidad acelerada» de la
DT: abre un estudio (producto, lote, condición, por defecto 40 °C ± 2 °C, y
fecha de inicio), elige los parámetros (se precargan aspecto, color, olor, pH
y función) con su especificación, y anota el resultado inicial y a los 30, 60
y 90 días. Al cerrarlo escribe la conclusión, firma a su nombre con la hora de
la base y desde ahí nada cambia (invariante 1). La hoja se imprime o guarda
como PDF. Lo consultan DT, Control de Calidad y Gerencia; escribe solo la DT.
El alcance no tiene RN de estabilidad. Producto y lote son texto libre: un
estudio puede ser de una fórmula en desarrollo, sin producto en el catálogo.
Cada cambio queda en `core.auditoria` con el valor anterior (RN-50).

### D-estado-orden-envasado-2 · DT elimina recepciones con lotes dictaminados — adoptada 2026-11-04

**Decisión del codirector técnico.** Extiende D-recepcion-3: Dirección Técnica
elimina una recepción no cargada a stock aunque sus lotes ya estén muestreados
o dictaminados. Es la misma baja lógica (`gmp.recepciones_eliminadas`): no se
borra nada y los registros de análisis quedan. Sin carga a stock no hubo
consumo. Los demás roles siguen limitados a lotes RECIBIDO o CUARENTENA.

### D-recepcion-5 · Editar una recepción antes de cargarla a stock — adoptada 2026-11-03

**Decisión del codirector técnico.** Mientras una recepción no se cargó a
stock, quien registra recepciones (RECEPCION, GP, DT) la edita entera con
«Editar» en Recepciones, en el mismo formulario del alta: proveedor, remito,
«coincide con lo pedido», observaciones y todo lo constatado en cada lote;
puede agregar un lote que faltó y quitar uno que sobró. Así no hace falta
eliminarla y cargarla de nuevo.
**Qué queda fijo.** El número y la fecha de la recepción, quién la registró y
el n° interno de cada lote. Un lote que ya pasó por calidad (un envase dado
por controlado al recibir, una materia prima con control rápido) no cambia de
insumo ni de casillas (contenedores, protocolo) y no se quita.
**Rastro.** No hay motivo obligatorio. Cada cambio queda en `core.auditoria`
con el valor anterior, quién y cuándo (RN-50). Si cambia lo que dice un
rótulo, se emite uno nuevo con el mismo estado y el anterior queda
reemplazado (RN-05): hay que reimprimirlo. Un lote quitado no se borra: queda
en `gmp.lotes_quitados` y RLS lo oculta, como una recepción eliminada.
**Después de cargada a stock** sigue como antes: «Corregir cantidad» y
«Corregir datos» con motivo (D-ajustes-1, D-corregir-datos-lote-1).
**Dónde está.** `20261103130000_gmp_editar_recepcion.sql`,
`FormularioRecepcion.tsx` (modo edición), `PaginaRecepciones.tsx`.

### D-recepcion-3 · Eliminar una recepción sin motivo — adoptada 2026-10-22

**Decisión del codirector técnico.** Quien registra recepciones (RECEPCION,
GP, DT) elimina con un botón una recepción mal cargada, sin dar razones.
No se borra ni se modifica nada: queda una fila en
`gmp.recepciones_eliminadas` con quién y cuándo, y RLS oculta la recepción y
sus lotes en toda consulta. El administrador del sistema los sigue viendo.
Solo se puede antes de cargarla a stock y con todos los lotes en recepción o
cuarentena. Lo eliminado no vuelve.
**Pendiente.** Una recepción ya cargada se corrige anulando sus movimientos
de stock; eliminarla en ese caso no está implementado.
**Dónde está.** `20261022160200_gmp_eliminar_recepcion.sql`.

### D-recepcion-4 · Completar una casilla de la recepción — adoptada 2026-10-22

**Decisión del codirector técnico.** «Contenedores limpiados» (I.20.1) y
«protocolo recibido» (RN-01) se pueden completar después de la recepción,
solo de no a sí y con el lote todavía RECIBIDO. Lo demás de lo constatado
sigue sin editarse. Queda en `core.auditoria` con valor anterior, quién y
cuándo. Caso: un envase de la recepción 00002 sin la casilla, que no podía
pasar a cuarentena.
**Dónde está.** `20261022180000_gmp_completar_recepcion_lote.sql`; en la
pantalla, el botón «Dar envases por controlados» pide tildarla antes.

### D-recepcion-2 bis · Envases aprobados con una sola confirmación — adoptada 2026-10-22

**Decisión del codirector técnico.** Al cargar a stock ya no se repite el
control de cada envase. Lo que se constató en la recepción (bultos, unidades
contadas, si coincide con lo pedido) alcanza, y un único interruptor,
encendido por defecto, los aprueba a nombre de quien carga. Apagado, entran a
cuarentena. Cada lote conserva su muestreo y su R.50.5.1.

### D-tiempo-envasado-1 · Tiempo de envasado y días recomendados — adoptada 2026-10-22

**Decisión del codirector técnico (pedido del 2026-10-21).** Cada producto
lleva cuántos minutos tarda una persona por unidad, un margen (10 % por
defecto) y cuántas personas lo envasan. Gerencia de Producción lo carga en la
tarjeta de «Tareas pendientes de carga» y ahí ve el cálculo para N unidades.
El Gantt y los modales de planificación muestran «Recomendado: N días» con la
jornada de 8 a 15 y 30 min de descanso (390 min). Es una recomendación, no
bloquea nada.
**Pendiente.** La jornada está fija en la aplicación (`src/lib/envasado.ts`).
Si cambia o hay turnos, pasa a configuración. Los productos que ya salieron
de las tareas de carga no tienen dónde cargar el tiempo todavía.
**Dónde está.** `20261022160000_gmp_tiempo_envasado.sql`.

### D-ajustes-1 · Corregir la cantidad de un lote mal cargado — adoptada 2026-10-22

**Decisión del codirector técnico** («a veces lo cargamos mal»). DT y GP
corrigen bultos y cantidad de un lote de insumo con «Corregir cantidad» en su
ficha, con motivo obligatorio, también si ya entró a stock. La corrección es
una fila nueva (`comercial.correcciones_lote`, append-only) con el valor
anterior, que pone la base. El lote toma el valor corregido, y el cambio queda
en la auditoría. Si ya había entrado a stock, la diferencia entra o sale como
ajuste ERROR_DE_REGISTRO con documento CORRECCION_LOTE. La entrada original no
se toca (RN-54).
**Límite.** Lo ya consumido no se descuenta. Si la corrección baja más de lo
que queda, se rechaza y corresponde un ajuste de inventario. El material de
tercerizados ya ingresado no se corrige por acá.
**Dónde está.** `20261022200000_comercial_corregir_cantidad_lote.sql`.

### D-corregir-datos-lote-1 · Corregir remito, proveedor, lote del proveedor y validez — adoptada 2026-10-26

**Decisión del codirector técnico.** Además de la cantidad, DT y GP corrigen
desde la ficha del lote («Corregir datos») el n° de remito y el proveedor (de la
recepción entera), el lote del proveedor y el plazo de validez, en cualquier
estado del lote. Cada corrección es un registro nuevo en
`comercial.correcciones_dato_lote` con valor anterior (lo pone la base), valor
nuevo, quién, cuándo y motivo: «Error de tipeo», «Error del proveedor» u «Otro
(especificar)», este último con detalle obligatorio. Es el registro
rectificativo de PG.60.18; la guarda de la recepción y la del lote dejan pasar
el cambio solo dentro de la corrección. «Corregir cantidad» ofrece los mismos
tres motivos.
**Límite.** El proveedor no cambia si la recepción tiene un comprobante de
proveedor vigente del otro: primero se anula el comprobante. No abre una no
conformidad por sí sola.
**Dónde está.** `20261026140000_comercial_corregir_datos_lote.sql`,
`CorregirDatos` en `src/features/trazabilidad/PaginaLote.tsx`.

### D-ajustes-2 · Tiempo de envasado y de etiquetado, en MM:SS — adoptada 2026-10-22

**Decisión del codirector técnico.** Amplía D-tiempo-envasado-1. Son dos
tiempos por unidad, envasado y etiquetado, y el que se usa es la suma. Se
cargan en MM:SS (0:45, 1:30), así que el mínimo es un segundo. La columna sigue
en minutos, con 5 decimales para no redondear los segundos.
**Dónde está.** `20261022200100_gmp_tiempo_etiquetado.sql`.
El campo de la ficha de Catálogos pasó a ser el mismo bloque que el de las tareas de carga.

### D-ajustes-3 · Un envase puede ser más de un insumo — adoptada 2026-10-22

**Decisión del codirector técnico.** Amplía D-etiquetado-1. Un producto lleva
uno o más envases (por ejemplo frasco y tapa pincel), además de los extras. Se
levanta el índice «un envase vigente por producto». El etiquetado pide al menos
uno y descuenta todos.
**Dónde está.** `20261022200200_gmp_varios_envases.sql`.

### D-ajustes-4 · Todo cambio manual de stock lleva motivo — adoptada 2026-10-22

**Decisión del codirector técnico** («al editar stock se pida un motivo y
quede asentado»). Los ajustes, descartes, muestras y transferencias de insumos
exigen motivo escrito en la base, no solo en la pantalla. La restricción es
NOT VALID: rige desde ahora. Los conteos de insumos y de producto terminado
piden el motivo cuando lo contado no coincide con lo registrado, y queda en el
movimiento.
**Pendiente.** En el conteo, el motivo de la diferencia lo exige la pantalla y
no la base: `registrar_conteo` y `registrar_conteo_pt` aceptan la observación
vacía. Cerrarlo exige reescribir las dos funciones.
**Dónde está.** `20261022200300_comercial_motivo_en_movimientos_manuales.sql`.

### D-nuevo-producto-1 · Nuevo producto: carga GP, aprueba DT — adoptada 2026-10-23

**Decisión del codirector técnico.** «Nuevo producto» pasa a ser una pestaña de
Catálogos, para Gerencia de Producción (Naza) y Dirección Técnica. Ahí se carga
todo: producto, fórmula, insumos, procedimiento, especificación, costos y
tiempos. En la fórmula, el procedimiento y la especificación se puede empezar
de cero, copiar lo de otro producto como borrador editable, o decir «No la sé»
para que lo cargue DT.

**Aprobación.** Lo que carga GP rige cuando DT (el codirector o Anabella) lo
aprueba. La fórmula y la especificación ya nacían en borrador. El
procedimiento no tenía aprobación: ahora la versión que redacta alguien que
no es DT queda marcada (`requiere_aprobacion`) y rige recién con una fila en
`gmp.procedimiento_aprobaciones`. Lo que escribe DT rige directo. Las
versiones cargadas antes quedan vigentes como estaban. La orden de producción
toma la versión que rige, no la última. DT ve lo pendiente en
`gmp.v_pendientes_dt`, arriba de la pestaña.
**Pendiente.** Los pendientes no avisan por correo: DT los ve al entrar.
**Dónde está.** `20261023120000_gmp_nuevo_producto_gp.sql`.

### D-nuevo-producto-2 · Copiar fórmula y procedimiento de otra vigente — adoptada 2026-10-23

**Decisión del codirector técnico.** Pasa que dos productos llevan la misma
fórmula. Al dar de alta una fórmula se puede elegir «Copiar de una fórmula
vigente»: el borrador nace con sus componentes y, si se marca, con su
procedimiento. En una fórmula en borrador, «Pegar de otra fórmula vigente» agrega
sus componentes al final. Lo copiado sigue en borrador y se ajusta: la deja
vigente DT, y el procedimiento que trae GP espera su aprobación.
**Dónde está.** `20261023160000_gmp_copiar_componentes_y_procedimiento.sql`.

### D-nuevo-producto-3 · Editar una fórmula vigente es emitir la versión siguiente — adoptada 2026-10-23

**Decisión del codirector técnico.** En una fórmula vigente, «Editar (versión
nueva)» crea la versión siguiente en borrador con lo mismo (componentes,
densidad, procedimiento) y lleva a ella para corregirla. Si ya hay un borrador
de ese producto y variedad, lleva a ese. Cuando DT la deja vigente, la que
regía pasa sola a DADO_DE_BAJA con su fecha de fin. No se borra ni se pisa: las
órdenes hechas con la versión anterior siguen apuntando a ella.
**Dónde está.** `20261023170000_gmp_nueva_version_formula.sql`.

### D-rotulos-2 · Cantidad en el rótulo — adoptada 2026-10-23

**Decisión del codirector técnico.** El rótulo muestra la cantidad. En la
planilla de impresión es texto libre, precargado con la del lote (sirve, por
ejemplo, para la de un bulto). Vacío, el rótulo no la muestra. El rótulo de la
ficha muestra la del lote.
**Dónde está.** `src/features/rotulos/RotuloLote.tsx`, `PlanillaRotulos.tsx`.

### D-tareas-1 · Tareas de producción, tiempos y productividad — adoptada 2026-10-23

**Decisión del codirector técnico.**

- **Rol.** Nace el rol PRODUCCION (las operarias) y reemplaza a OPERARIO, que
  queda sin uso; el único usuario que lo tenía pasó a PRODUCCION. Producción
  solo ve sus tareas: no registra etapas GMP de la orden, que pasan a Naza.
- **Tablero de Naza.** Naza arma el día en Planificación › Tareas: quién
  trabaja (8 a 15 por defecto, editable; sacarla del día no la da de baja) y
  las tareas («Envasar 500 unidades de Sanitizante»), ligadas o no a una orden
  (de ahí el lote). Las ordena por prioridad arrastrando y les asigna el grupo.
- **Grupos.** Las operarias inician, paran, cancelan y terminan («listo por
  hoy» deja la tarea pendiente; «completamos» la cierra). Trabajan de a
  varias: una carga por todas, y cualquiera suma o saca a alguien del grupo en
  cualquier momento.
- **Tiempos y reparto.** Los tiempos los pone la base y a ellas no se les
  muestran. Lo hecho se reparte entre las del grupo en proporción a sus
  minutos en el tramo; con todas el tramo completo, es la división en partes
  iguales.
- **Estadísticas.** Salen productividad por operaria (barras en el tablero de
  Naza y de Gabriel, y en «Informes y estadísticas»), el informe mensual (Excel,
  24 meses atrás), el anual por SKU y viernes (de órdenes terminadas, Excel, 4
  años atrás) y el tiempo medido por unidad que «Calcular producción» propone
  con «Usar» (lo cargado sigue mandando).

**Cierre de los informes.** Un mes o un año pasado queda «cerrado» porque lo
que lo forma no se edita: los tramos y las órdenes terminadas son inmutables.
No se guarda una foto aparte del informe.
**Pendiente.**

- Las 11 cuentas de las operarias se crean más adelante.
- `@dnd-kit` (arrastre táctil) es dependencia nueva.
  **Dónde está.** `20261023130000_core_rol_produccion.sql`, `20261023130100_gmp_tareas_produccion.sql`.

### D-tareas-agustina-1 · La encargada de stock también asigna tareas — adoptada 2026-10-26

**Decisión del codirector técnico.** Además de Naza (Gerencia de Producción) y
DT, el rol Encargada de stock (Agustina como rol adicional, y Silveira) asigna
tareas, arma el día y modifica cualquier tarea pendiente o en curso, la haya
cargado quien sea. Lo hace desde «Mis tareas › Asignar tareas», porque no ve
Planificación. Naza y Agustina aparecen en la lista de personal para asignarse
tareas y Naza tiene «Mis tareas» en el menú.
**Dónde está.** `20261026150000_gmp_tareas_encargada_stock.sql`
(`gmp.es_gestor_tareas`), `src/features/tareas/PaginaTareas.tsx`.

### D-operarios-ejemplo-1 · Operarios de ejemplo para practicar las tareas — adoptada 2026-10-26

**Pedido.** Cuentas «Operario de ejemplo 1…N» para que Naza vea cómo funcionan
las tareas, con tareas de prueba, y poder borrarlas.
**Decisión del codirector técnico.** En la base real, no en una de práctica (que
no existe todavía). Cinco cuentas, `operario1@ejemplo.nailshow.com.ar` a
`operario5@`, con rol Producción y marcadas `es_ejemplo`. El correo es de un
subdominio de Nail Show para que ningún aviso le llegue a un tercero. No se
borran (invariante 9): Naza o DT las dan de baja desde la columna del tablero y
quedan inactivas. El informe de trabajo de operarias y el tiempo medido no las
cuentan.
**Límite.** Las tareas de prueba sí quedan en la auditoría y en la lista de
tareas. Si una tarea de prueba mezcla a un operario de ejemplo con una operaria
real, a la real le toca la parte de sus minutos sobre el total del grupo.
**Dónde está.** `20261026170000_core_operarios_ejemplo.sql`.

### D-orden-producto-1 · Abrir una orden por el producto — adoptada 2026-10-27

**Decisión del codirector técnico.** Al abrir una orden, Gerencia de Producción
elige el producto y el sistema trae su fórmula. Si no tiene, avisa «Falta la
fórmula» y ofrece cargarla o «No trae fórmula»: un granel comprado que solo se
envasa. En ese caso se arma una fórmula en borrador del producto con ese granel al
100 %, para que la pesada registre qué lote de granel se usó. Las etapas que no
correspondan (elaboración) se marcan «No aplica en este lote». El vencimiento se
escribe MM/AA, por defecto elaboración + 2 años, y vence el último día de ese mes.
GP ya no elige la especificación: la orden toma la de la fórmula y, si falta,
Dirección Técnica la asigna desde su tablero (`gmp.asignar_especificacion_orden`,
solo de vacía a una, en órdenes abiertas o terminadas).
**Dónde está.** `20261027150000_gmp_especificacion_orden_dt.sql`,
`ModalAbrirOrden` en `PaginaOrdenes.tsx`, `OrdenesSinEspecificacion.tsx`.

### D-pedidos-por-deposito-1 · El pedido de venta sale de un depósito elegido — adoptada 2026-10-27

**Decisión del codirector técnico.** Ventas elige de qué depósito sale cada pedido
de venta: Fábrica, Berna o Calle 5. Por defecto, Fábrica para BELLA CENTRAL, BELLA
CENTRAL (DEPÓSITO), BELLA CENTRAL (LOCAL MITRE), CESAR CUEVA (TAURO) y YESSICA
FRANCHESCA CONTRERAS DUQUE (en cualquier variante de escritura:
`comercial.sale_de_fabrica`), y Berna para el resto. Gerencia de Producción, al
proponer fecha, compara cada producto con ese depósito: lo que hay dice «En stock»
y lo reserva ahí mismo; pone fecha solo para lo que hay que producir. Si reserva
todo, el pedido queda aprobado con fecha de hoy, sin pasar por Ventas. Al aprobar,
lo reservado cuenta y lo que falta va a Producción (S-xxxx con destino Fábrica, o
Calle 5 si el pedido sale de ahí). Se despacha también desde Berna. Lo de lotes
retenidos (sin liberar, vencidos o bloqueados: RN-51/RN-52) no cuenta como
disponible. «Descartar pedido» (Ventas, GP, DT) y «Descartar» de producciones y
órdenes los cancelan con motivo y liberan lo reservado.
**Límites.** La lista de clientes está en la base (`comercial.sale_de_fabrica`):
si se suma un cliente, es una migración. Los pedidos anteriores sin depósito se leen
como Calle 5. Lo producido para un pedido de Berna entra a Fábrica y se reserva ahí;
llevarlo a Berna es una transferencia.
**Dónde está.** `20261027140000_comercial_venta_por_deposito.sql`,
`VentasEsperandoFecha.tsx`, `PaginaVenta.tsx`, `Calle5.tsx`.

### D-consumo-orden-1 · La orden descuenta la materia prima al terminarse — adoptada 2026-10-28

**Decisión del codirector técnico.** Cada fórmula dice si sus porcentajes son
% P/P o % V/V (los líquidos como el removedor van en V/V; se cambia solo en
borrador). Al terminar una orden se descuenta del stock la materia prima que lleva
**la cantidad teórica de esa orden** (la fórmula no tiene un total propio): 100 ml
de removedor 50/50 → 50 ml de acetona y 50 ml de etanol. Sale de los lotes
consumibles que vencen primero, como el envase y la etiqueta (R-06). Si la ficha
del insumo está en otra magnitud (kg contra ml) se convierte con su densidad; si
falta la densidad o no alcanza el stock, la orden no se termina y dice qué falta.
Al abrir la orden, la cantidad teórica puede salir de cantidad por frasco
(por defecto la del producto) × unidades.
**Límites.** Se descuenta lo teórico, no lo pesado (la pesada guarda el lote como
texto). Los componentes de nombre libre no se descuentan. Los productos de un
tercerizado no descuentan por acá. Las órdenes terminadas antes no se descuentan
hacia atrás.
**Dónde está.** `20261028120000_consumo_mp_orden.sql` (`comercial.terminar_orden`,
`comercial.orden_consumos`, `gmp.calcular_lote`), `PaginaFormula.tsx`,
`PaginaOrdenes.tsx`.

### D-hermanos-1 · Productos hermanos: un granel, varias presentaciones — adoptada 2026-10-28

**Decisión del codirector técnico.** Gerencia de Producción marca como hermanos
los productos que se envasan del mismo granel (sanitizante de 1 L y de 250 ml),
en «Qué lleva cada producto» o en la ficha del catálogo. Al terminar la orden de uno, carga cuántas unidades
salieron de cada hermano; todas entran a la fábrica con el lote de esa orden y se
liberan con ella (RN-51). Lo que ya entró se puede repartir de nuevo entre los
hermanos («salieron 300 de 100 ml y el resto de 200 ml»), con motivo: queda como
un ajuste de salida y uno de entrada del mismo lote (RN-54). Desde 2026-10-28
(pedido del codirector técnico) se corrige también desde «Depósitos», en la
fábrica, Calle 5 o Berna, por lote o en lo que no tiene lote
(`comercial.repartir_stock_hermanos`, que reemplaza a `repartir_lote_hermanos`).
**Límites.** Desde 2026-10-29 el total puede cambiar (pedido del codirector
técnico: «pueden salir productos de más»): la diferencia entra o sale del mismo
lote, con el motivo y el «había N, quedan M» anotados, no aparte como sin lote
(`20261029120000_reparto_hermanos_con_diferencia.sql`). Lo vendido no se toca. En Calle 5 no
mira las reservas de pedidos: si se baja un hermano reservado, la reserva queda
corta. Lo corrige Gerencia de
Producción (es la que tiene el permiso de ajustar stock de producto terminado).
«En fábrica para el pedido» (`v_pendientes_despacho`) sigue contando las entradas
de producción y no los ajustes: después de un reparto puede mostrar de más.
**Dónde está.** `20261028130000_productos_hermanos.sql`,
`20261028170000_repartir_stock_hermanos.sql`, `Hermanos.tsx`, `PaginaOrden.tsx`,
`TareasCarga.tsx`, `PaginaProductos.tsx`, `PaginaPuntoVenta.tsx`.

### D-tandas-1 · Envasado por días de un mismo granel — adoptada 2026-10-28

**Decisión** (pedido del 2026-10-28, opciones elegidas): con el granel aprobado por
Calidad (R.50.10.1, o «no aplica»), lo que salió lo carga **solo Gerencia de
Producción**, no la DT. Puede cargar por días (tandas: «hoy salieron 200, quedan
700») o todo de una vez; marca «Con esto termina la orden» para cerrarla. Es el
**mismo lote** de la orden: las tandas quedan en el batch record con fecha,
unidades por producto (hermanos incluidos) y quién cargó, y la DT libera una vez.
Cada tanda entra a la fábrica (retenida) y descuenta **ese día** envase, etiqueta y
lo demás de la lista de materiales; primero usa los envases ya etiquetados. La
materia prima del granel se descuenta una sola vez, con la primera tanda.
**Para no descontar dos veces.** El «Terminado» del pedido resta lo que envasaron
las tandas de su orden, y no se puede hacer mientras la orden se sigue envasando.
Una orden cuyo pedido ya se terminó no recibe tandas.
**Límites.** «Pendientes» se ve solo si al abrir la orden se cargaron las unidades a
producir. El cierre por la vía de `gmp.terminar_orden` directa sigue abierto a DT
desde la base (la pantalla no lo ofrece). Si un pedido va a Calle 5, lo envasado
entra a la fábrica y hay que mandarlo con «Enviar a otro depósito».
**Dónde está.** `20261028140000_tandas_envasado.sql`, `Tandas.tsx`, `PaginaOrden.tsx`,
`BatchRecord.tsx`.

### D-costo-naza-1 · El costo del insumo es el que carga Gerencia de Producción — adoptada 2026-10-29

**Decisión del codirector técnico.** El costo de un insumo es siempre el último
precio que cargó Gerencia de Producción (desde el catálogo de insumos, Tareas de
carga o la fórmula), aunque tenga costo de Finanzas, de una compra o de la
apertura. Cada carga nueva lo reemplaza y ya no se marca como estimado ni
provisorio. Sin precio de Gerencia de Producción sigue el orden de antes
(Finanzas, último lote, apertura). Cambia la prioridad de D-38 y de
D-costo-estimado-1.
**Alcance.** Es el costo de referencia: lo usan el costo de los productos, el
cotizador y los avisos. El costo real de cada lote comprado (costos_lote) no
cambia. Cada precio queda registrado con quién y cuándo (RN-50).
**Dónde está.** `20261029140000_costo_naza_manda.sql`, `CostoAprox.tsx`.

### D-insumos-etiquetados-1 · Insumos que ya llegan etiquetados — adoptada 2026-10-30

**Pedido del codirector técnico**, con la planilla «stock insumos romero». Se
lleva aparte cuántos envases, tapas, cajas o bolsas de un insumo ya tienen la
etiqueta de un producto (Stock › Etiquetados). Es un desglose del stock del
insumo: la cantidad contada los incluye y cargar o corregir lo etiquetado no
mueve el saldo. Se corrige siempre con un conteo nuevo (cambiar la cantidad,
pasarlo a otro producto o sacarlo), y lo anterior queda como historial.
**Pendiente.** Nada lo descuenta solo: una tanda o un pedido siguen bajando
envase y etiqueta como siempre. Si se quiere que usen primero lo ya etiquetado
(y no gasten etiqueta), hay que decidir cómo se cruza con
`comercial.etiquetados`, que es por producto y no por insumo.
**Supuestos de la carga**, todos editables: candy y smoothie de 111ENV van a la
colección y no por color; «nst526» repetido se sumó; «pinky» es 88, «show» y
«soft» de 45 g son 98 y 99, «chocolat» es 114 COLECCION CHOCOLAR.
**Dónde está.** `20261030120000_comercial_insumos_etiquetados.sql`,
`20261030120100_carga_stock_insumos_romero.sql`, `PaginaInsumosEtiquetados.tsx`.

### D-importado-1 · Importado: solo lleva etiqueta — adoptada 2026-10-30

**Pedido del 2026-10-30.** En Tareas pendientes de carga, Gerencia de
Producción puede marcar un producto como importado: llega hecho y en su envase,
y acá solo se le pone la etiqueta. No se le pide envase ni fórmula, y la tarea
queda completa con la etiqueta elegida. Es el `origen = 'IMPORTADO'` de §4.7, no
una columna nueva; «Deshacer» lo deja sin clasificar.
**Etiquetado.** Etiquetar un importado descuenta solo la etiqueta, aunque
haya quedado un envase cargado de antes (confirmado el 2026-10-30). En
«Envases etiquetados» queda definido con la etiqueta sola.
**Dónde está.** `20261030140000_tareas_carga_importado.sql`,
`20261030150000_etiquetado_importado.sql`, `TareasCarga.tsx`, `PanelEtiquetado.tsx`.

### D-giorgio-datos-1 · Giorgio lee datos del sistema — adoptada 2026-11-02

**Pedido del codirector técnico** (Giorgio contestaba que no podía leer el
estado de una orden). Amplía el uso previsto de D-57 más allá de `ir_a`, dentro
de los mismos límites: cuatro consultas de solo lectura, fijas y sin SQL libre
(`consultar_orden`, `consultar_stock`, `consultar_lote_insumo`,
`consultar_pedido`), a lo sumo 10 filas y columnas elegidas. Corren con el
token del usuario (RLS decide qué ve) y cada una se ofrece solo si el usuario
tiene alguna de sus pantallas. El texto de búsqueda se limpia de comodines y de
la sintaxis de filtros; lo que devuelven llega al modelo marcado como datos.
Sigue sin escribir, aprobar ni liberar nada. Las respuestas siguen siendo de una
IA y no son registro oficial. D-57 sigue pendiente de aprobación formal de la
Dirección Técnica.
**Dónde está.** `supabase/functions/giorgio/index.ts` (`consultarDatos`),
`supabase/functions/_shared/giorgio.ts` (`HERRAMIENTAS_DATOS`, `textoBusqueda`).

### D-giorgio-cotizacion-1 · Giorgio propone cotizaciones — adoptada 2026-12-21

**Pedido del codirector técnico** («armar una cotización con Sonnet 5.5»; eligió
que Giorgio solo la proponga). A quien ve Cotizaciones, Giorgio le arma una
propuesta: título, producto cuyos costos se copian, cliente, cantidad, margen y
observaciones. Para el margen, primero busca cotizaciones anteriores del mismo
producto o cliente (`consultar_cotizaciones`, solo lectura, mismos límites que
D-giorgio-datos-1). Si nadie pidió un margen y no hay ninguna cotización de
referencia, lo deja vacío. La arma el modelo experto (Sonnet 5.5): el base
escala con `consultar_experto`.
**No escribe.** `proponer_cotizacion` identifica el producto (por código
interno) y el cliente (solo si hay una sola coincidencia) con el token del
usuario. Después ofrece un botón a «Nueva cotización» precargada; la propuesta
viaja en la dirección. La persona crea la cotización y, en el borrador, aprieta
«Aplicar» para cargar cliente, cantidad, margen y observaciones. Las dos
escrituras son suyas, con RLS y los CHECK de siempre. El precio lo calcula la
app con los costos, no la IA. La pantalla valida la propuesta con zod porque
cualquiera puede escribir una dirección. Así sigue valiendo D-57: Giorgio no
carga, modifica ni borra datos.
**Dónde está.** `supabase/functions/_shared/giorgio.ts`
(`HERRAMIENTA_PROPONER_COTIZACION`, `leerPedidoCotizacion`, `rutaPropuesta`),
`supabase/functions/giorgio/index.ts` (`armarPropuesta`, `consultar_cotizaciones`),
`src/features/costos/propuestaGiorgio.ts`, `PaginaCotizaciones.tsx`,
`PaginaCotizacion.tsx`.

### D-codigo-editable-1 · El código de un insumo con lotes se puede cambiar — adoptada 2026-10-30

**Decisión del codirector técnico.** Gerencia de Producción (y cualquier rol que
edite el catálogo) puede cambiar código y nombre de un insumo aunque tenga lotes
o stock. Lotes, rótulos, recepciones y movimientos apuntan al insumo y muestran
lo vigente; el artículo de stock (SKU y descripción) lo copia solo. Deja sin
efecto el congelamiento de 20260911200000. Remitos y cotizaciones emitidos
guardan el código del día; el rótulo impreso dice el viejo hasta reimprimirlo.
El valor anterior queda en la auditoría (RN-50).
**Dónde está.** `20261030130000_comercial_codigo_insumo_editable.sql`.

### D-armar-caja-1 · Armar cajas de aromas en el pedido — adoptada 2026-11-03

**Pedido del codirector técnico para Ventas (Mati).** Abajo de la planilla,
«Armar caja»: Ventas elige un producto que viene en aromas (misma presentación y
misma caja), reparte las unidades de la caja entre los aromas y la agrega. La caja
va preferentemente completa (ver «Caja incompleta»). Cada aroma suma esas unidades a su cantidad y a
lo que va en caja (`cantidad_caja`, D-caja-mixta-1), con el % de la caja; se
pueden agregar varias. Las unidades de aroma que no entran en una caja armada
van sueltas, sin descuento.
**Caja incompleta (2026-11-03).** Lo normal es la caja completa, pero no es
obligatorio: a clientes grandes se les da el descuento de caja con menos
unidades (trato preferencial). La planilla avisa y deja agregarla igual.
**Qué es «la misma caja».** Los productos de `comercial.descuentos_caja` con la
misma descripción, unidades y porcentaje (así se cargaron los aromas en
20261102130000). Si Ventas carga un aroma nuevo con otra descripción, queda fuera
del grupo. La base no verifica que lo armado complete cajas: lo controla la
planilla, que avisa si quedan unidades que no completan una.
**Dónde está.** `PaginaVenta.tsx` (solo pantalla; sin migración).

### D-caja-mixta-1 · Cajas cerradas y unidades sueltas en el mismo renglón — adoptada 2026-11-03

**Pedido del codirector técnico para Ventas (Mati).** El descuento por caja ya
no es todo o nada: en el renglón Ventas marca la caja, dice cuántas cajas
cerradas van (por defecto, las que entran enteras en la cantidad) y el resto de
la cantidad sale en unidades sueltas, **sin** descuento de caja.
**Cómo se guarda.** El pedido sigue con un renglón por producto (de eso dependen
reservas, faltantes y despacho); el renglón guarda cuántas unidades van en caja
(`cantidad_caja`). El precio final del renglón es el promedio entre caja y
sueltas, a centavos: puede apartarse del importe exacto en menos de medio
centavo por unidad. La factura sale con ese promedio por renglón.
**Renglones de antes.** `cantidad_caja` vacío con el descuento marcado = todo en
caja, como se cargaron.
**Dónde está.** `20261103120000_comercial_caja_mixta.sql`, `PaginaVenta.tsx`.

### D-descuento-caja-1 · Descuento por caja cerrada en las ventas — adoptada 2026-11-02

**Pedido de Ventas (Mati), confirmado por el codirector técnico.** Cada producto
que se vende en caja cerrada tiene su descuento por defecto (5, 8 o 10 %) y las
unidades de la caja. En el pedido de venta, Ventas marca «Desc. por caja» en el
renglón y puede cambiar el porcentaje. Se aplica sobre el precio promocional y
**se suma** al descuento del pedido (escala o fijo), en cascada: primero el del
pedido y después el de caja, cada uno redondeado a pesos. El escalón del pedido
se calcula sin el descuento de caja.
**Por qué no 16 %.** La lista mostraba la caja de monómero con 16 % sobre el
precio de lista: es el 11 % del precio promocional más el 5 % de la caja. El
sistema guarda solo el de la caja; el otro ya está en el precio promocional.
**Pendiente.** El removedor de litro (195) y los sanitizantes de 1 L (NS-397 a
NS-399) tienen descuento de caja cargado pero no están en la lista mayorista:
hasta que se carguen con precio no se venden por la planilla.
**Dónde está.** `20261102130000_comercial_descuento_por_caja.sql`, `PaginaVenta.tsx`.

### D-liberar-antes-1 · Se libera el lote antes de terminar el envasado — adoptada 2026-11-02

**Decisión del codirector técnico.** Dirección Técnica libera una orden ABIERTA
en cuanto tiene todas sus etapas registradas y controladas, con el granel
(R.50.10.1) y el producto terminado aprobados: los mismos requisitos que antes
pedía a una orden TERMINADA. Gerencia de Producción sigue cargando por día lo
que sale («Cargar lo que salió»), y eso entra al stock de fábrica ya liberado,
con el lote de la orden. Al cerrar el envasado se deja lo obtenido y el estado
sigue LIBERADA. Dirección Técnica no termina órdenes ni carga lo que salió.
**Dónde está.** `20261102120000_gmp_liberar_antes_de_envasar.sql`,
`PaginaLiberacion.tsx`, `PaginaOrden.tsx`, `Tandas.tsx`.

### D-materiales-o-1 · Materiales alternativos («o») en la lista de un producto — adoptada 2026-11-02

**Pedido del codirector técnico.** Un producto puede llevar una cosa u otra: en
la lista de materiales, los insumos de un mismo grupo son alternativas y cada
uno tiene su opción (los de la misma opción van juntos). Al cargar lo que salió
se usa la primera opción con stock y se completa con la siguiente; lo que
ninguna cubre se le pide a la primera, y el aviso nombra la alternativa. Lo que
planifica sin mirar stock (necesidad de pedidos, costos, etiquetado) usa la
primera opción. Gerencia de Producción lo arma en «Tareas de carga» con el
botón «o…» de cada material. Se cargó el removedor de 120 ml: «envase con pico»
(opción 1) o «envase con tetón + pico» (opción 2).
**Dónde está.** `20261102150000_gmp_materiales_alternativos.sql`, `TareasCarga.tsx`.

### D-ventas-ve-costos-1 · Ventas ve el costo de cada producto al vender — adoptada 2026-12-22

**Decisión del codirector técnico.** En la planilla del pedido mayorista, cada
fila muestra abajo, en gris, el costo por unidad sin IVA (los precios de la
planilla llevan IVA). Amplía D-38.
**Alcance.** Solo el total por producto. Ventas sigue sin ver el desglose, los
costos de insumos y lotes ni el menú de Costos. El que no tiene costo dice «Sin
costo cargado».
**Dónde está.** `20261222120000_comercial_costos_para_venta.sql`,
`PaginaVenta.tsx`.

### D-cotiza-dt-1 · Dirección Técnica también cotiza — adoptada 2026-10-29

**Decisión del codirector técnico.** Dirección Técnica cotiza como Gerencia de
Producción (D-52): crea, edita y emite sus cotizaciones y ve solo las suyas. Los
componentes pueden ser insumos del catálogo con su costo, o un nombre y un precio
escritos a mano; esos componentes son de uso interno. El PDF del cliente dice solo
producto, cantidad, precio unitario y total.
**Alcance.** Para costear, la DT lee los costos que usa el cotizador (costo de
referencia, lotes, estimados, accesorios, parámetros de costo, tipo de cambio):
amplía D-38. No ve el menú de Costos, Resultado ni Eficiencia.
**Dónde está.** `20261029130000_dt_cotiza.sql`, `consultasCotizador.ts`,
`navegacion.ts`.

### D-remito-1 · Remito de lo que sale de un depósito — provisoria 2026-10-28

**Decisión** (pedido del 2026-10-28): al enviar a otro depósito (p. ej. Berna) y en
«Salió» por venta, una vez registrado el movimiento se abre solo el remito con
todos sus productos y cantidades; se completa quién recibe, CUIT, domicilio, IVA,
lugar de entrega, transporte, bultos y observaciones. Los dos movimientos admiten
varios productos a la vez (`comercial.transferir_pt_varios`, todo o nada). Lleva logo, Nailshow, CUIT
30-54667116-6, fecha, número PPPP-NNNNNNNN, «Documento no válido como factura»,
tabla código / nombre y descripción / bultos / cantidad / observaciones, «Recibí
conforme · firma y sello» y quién lo confeccionó. Se descarga el original y la copia
(marca de agua «COPIA»), cada uno con su nombre, y se imprime uno, el otro o los dos.
**Abierta.** Por ahora es **remito interno «X»** (sin CAI), numeración propia
0001-00000001 sin huecos (RN-55). Queda por definir con ARCA y el contador si
pasa a «R»: la tabla ya guarda CAI y vencimiento, y no emite un «R» sin ellos.
**Límites.** Un remito emitido no se modifica (RN-54): si salió mal, se emite otro.
El remito no queda atado al movimiento en la base: si se cierra sin emitirlo, el
movimiento queda igual y no se vuelve a abrir solo. «Descargar» usa «Guardar como
PDF» del navegador, igual que el batch record.
**Dónde está.** `20261028150000_comercial_remitos.sql`,
`20261028160000_transferir_pt_varios.sql`, `Remito.tsx`, `PaginaPuntoVenta.tsx`.

### D-tareas-3 · Tareas con tipo, ubicación y notas — adoptada 2026-10-27

**Decisión del codirector técnico.** Al mandar una tarea, Naza elige el tipo
(Envasar, Etiquetar, Reprocesar, Limpiar, Lotear u Otra) y el producto, y el
texto sale solo («Envasar Sanitizante de 100 ML AMOR»), editable; la cantidad va
en su campo. Así las estadísticas agrupan por tipo y producto. El sistema propone
«Dónde están las cosas» (depósito y estiba del lote que vence antes de cada
insumo de la fórmula vigente y del acondicionamiento) y «Dónde dejarlo»
(Producto terminado — fábrica); Naza los cambia. Hay un campo de notas. Las
chicas ven todo en su tarjeta y, con «Dónde están los insumos», el detalle por
lote (D-ubicacion-insumos-1, `comercial.ubicacion_insumos_producto`).
**Dónde está.** `20261026180000`, `20261027120000`,
`src/features/tareas/TableroTareasProduccion.tsx`, `MisTareas.tsx`.

### D-tareas-2 · La pausa — adoptada 2026-10-23

**Aclaración del codirector técnico.** La pausa es para cortar un rato,
típicamente para comer. Es un botón estándar: ⏸ para pausar y ▶ para seguir
con el mismo grupo. No pide cantidad y la tarea queda «En pausa», no
pendiente. Lo que cargan en el «Listo» cubre también lo hecho antes de la
pausa, y se reparte por minutos entre todo el bloque. Si una sigue trabajando
mientras las otras paran, las que paran eligen «Pauso solo yo» (salen del
grupo) y al volver tocan ▶.
**Dónde está.** `20261023140000_gmp_pausa_tareas.sql`.

### D-formula-insumo-1 · Un solo «Insumo» al cargar un componente — adoptada 2026-10-23

**Decisión del codirector técnico.** Al cargar un componente de fórmula hay un
solo campo, «Insumo». Primero muestra las materias primas y los semielaborados
del catálogo. Debajo, «Sin catalogar», van materias primas cosméticas
habituales (vaselina, vitamina E, aceite de jojoba y similares). Si se elige
una de esas, entra como nombre libre. Si no aparece, se da de alta como insumo
o se usa lo escrito.
**Límite.** La lista de ayuda no tiene códigos ni densidades: para pesar a
volumen o costear, hay que darla de alta en el catálogo.
**Dónde está.** `src/features/produccion/materiasPrimas.ts`.

### D-stock-pp-1 · Punto de pedido como pestaña de Stock — adoptada 2026-10-23

**Decisión del codirector técnico.** «Punto de pedido» es una pestaña de Stock,
al lado de Stock de seguridad. Muestra los SKU activos debajo del punto de
pedido, lo más urgente primero, con el mismo cálculo de Stock de seguridad.
La ven Gerencia de Producción y Gerencia.
**Dónde está.** `src/features/stock/PuntoPedido.tsx`.

### D-clientes-iva-1 · «No categorizado» en lugar de «Responsable no inscripto» — adoptada 2026-10-26

**Pedido.** Agregar la condición «IVA responsable no inscripto» a los clientes.
**Decisión del codirector técnico.** Esa condición no existe desde la Ley 24.977
(1998) y ARCA no la acepta como condición del receptor (RG 5616): la factura
saldría rechazada. Se agrega «No categorizado» (código ARCA 7), que es la vigente
para ese caso y lleva Factura B.
**Dónde está.** `20261026160000` y `20261026160100`.

### D-clientes-duplicados-1 · Aviso de cliente repetido — adoptada 2026-10-26

**Decisión del codirector técnico.** Al cargar o editar un cliente, si el número
de documento ya existe no deja guardarlo y dice cuál es (además lo rechaza
`clientes_documento_idx`). Si el nombre se parece a otro (sin tildes, signos ni
«SRL», «SA»), o el DNI está dentro de un CUIT cargado, avisa con los parecidos y
deja cargarlo tildando «Lo revisé: es otro cliente».
**Dónde está.** `clientesRepetidos` en `src/lib/consultasFacturacion.ts`.

### D-clientes-cc-1 · Ventas ve y cobra la cuenta corriente de clientes — adoptada 2026-10-26

**Decisión del codirector técnico.** «Cuentas de clientes» la ve y la modifica el
rol Ventas (Mati, y Agustina por tener el rol), además de Administración (Diego)
y Gerencia: registra y anula cobros y los imputa. Ve la lista de cajas y bancos
para elegir dónde entró la plata, no sus saldos ni movimientos. El movimiento de
fondos del cobro lo asienta el trigger como dueño (SECURITY DEFINER).
**Dónde está.** `20261026160200_comercial_ventas_cobra.sql`.

### D-rotulos-3 · Rótulo de producto terminado del día — adoptada 2026-10-23

**Decisión del codirector técnico.** En Planificación › Órdenes, «Rótulos» arma una planilla A4 de rótulos (mismo tamaño que los de insumos) con
las órdenes del día elegido, y se suman otras. Cada rótulo lleva código,
producto, lote (DDMMAAAA, como el loteo), cantidad y cliente, tomados de la orden y editables. El estado
es uno de tres fijos (Etiquetado, Aprobado, Por reprocesar) y hay casillas
«Contado: Sí / No» para marcar a mano. Color por defecto: magenta para Nail
Show, uno por tercero; se puede cambiar. El QR es texto plano («Producido en
Nail Show», lote, vencimiento y código): se lee con cualquier celular, sin
cuenta ni enlace. No hizo falta ninguna API.
También lo imprimen Agustina y Silveira (Encargada de stock y Recepción) desde Stock, con el botón «Rótulos».
«Agregar otro» suma una orden, un producto del catálogo sin orden o lo que se escriba (lote hoy y vencimiento por la vida útil, editables).
Producto e insumos se imprimen en la misma hoja (primero los de producto).
En el mismo «Rótulos», la pestaña «Insumos» arma los rótulos de lotes de insumo
(cuarentena, en análisis, aprobado, rechazado) como la ficha del lote: todos los
rótulos en un lugar (pedido del 2026-10-23).
**Cambio del 2026-10-26.** La hoja pasa a A4 apaisada con 6 rótulos (3 × 2) más
grandes, de producto y de insumos. El estado del de producto ya no es fijo: se
sugieren los tres y se escribe el que haga falta. Lote y vencimiento van como
campos grandes del rótulo, no en el pie.
**Límite.** Es solo papel: no queda registro en el sistema de qué se imprimió
ni de lo que se marque a mano.
**Dónde está.** `src/features/rotulos/RotulosProduccion.tsx`.

### D-rotulos-y-estiba-1 · Estiba del lote de insumo — adoptada 2026-10-26

**Decisión del codirector técnico.** Al cargar una recepción a stock (no al
recibirla) se pregunta, optativa, la estiba de cada lote: una letra y un número,
«A-N» (por ejemplo B-12). Es ubicación dentro del depósito, como el depósito
mismo: se puede cambiar y no va en el rótulo R.20.2.1. La base valida el formato
(`lotes_insumo_estiba_formato`) y la asigna `gmp.asignar_estiba_lote`, con los
mismos roles que «Cargar a stock».
**Dónde está.** `20261026120000_gmp_estiba_lote.sql`, `CargarAStock` en
`src/features/recepcion/PaginaRecepciones.tsx`.

### D-envases-1-y-2-1 · Depósitos de envases 1 y 2 — adoptada 2026-10-26

**Decisión del codirector técnico.** Hay dos depósitos de envases aprobados:
«Envases aprobados» (ENV-APR) pasa a llamarse «Depósito de envases 1» y se crea
«Depósito de envases 2» (ENV-2). Al cargar a stock un envase (solo material de
envase; empaques y etiquetas siguen como antes) que entra aprobado se pregunta a
cuál va, el 1 por defecto, y la estiba se pregunta solo si va al 1: es el único
con estibas. Un envase que entra a cuarentena sigue yendo al 01, sin estiba.
`gmp.elegir_deposito_envase` lo cambia mientras la recepción no se cargó; después
es una transferencia.
**Dónde está.** `20261026130000_gmp_depositos_envases_1_y_2.sql`, `CargarAStock`.

### D-catalogo-1 · Catálogo de insumos y proveedores editable por todos — adoptada 2026-10-22

**Decisión del codirector técnico.** Todos los roles menos operario dan de
alta y editan fichas de insumo y de proveedor: nombre, tipo, unidad,
depósitos, protocolo, contacto. DT carga una materia prima nueva sin salir de
la fórmula. Siguen en pie:

- aprobar o rechazar un proveedor es solo de DT;
- el código de un insumo con lotes no cambia;
- nada se borra;
- todo queda auditado a nombre de quien lo hizo.

**Riesgo conocido.** Cualquiera puede cambiar el tipo de un insumo o sacarle
«exige protocolo», y eso cambia su circuito de recepción y control. Queda en
la auditoría. Si se quiere cerrar, esos dos campos vuelven a DT/GP con un
trigger.
**Dónde está.** `20261022160100_gmp_catalogo_editable_por_todos.sql`.

### D-rotulos-1 · Planilla de rótulos impresos por adelantado — adoptada 2026-10-22

**Decisión del codirector técnico.** «Imprimir rótulos» arma una hoja A4 con
8 rótulos (dos de ancho), de uno o varios lotes. Cada uno lleva el estado que
se elija aunque el lote todavía no lo tenga, la cantidad de copias y un
renglón «Reservado:» (Nail Show, un tercero, texto libre o vacío para
completar a mano). Se imprimen por adelantado para no volver a imprimir
cuando el lote cambia de estado.
**Riesgo conocido.** Un rótulo de APROBADO impreso antes de tiempo puede
terminar pegado antes de tiempo. Quien lo pega es responsable de hacerlo
solo cuando el sistema muestra ese estado. El QR lleva a la ficha con el
estado real, y el pie dice «Impreso» en lugar de «Emitido». La emisión del
rótulo en el sistema (`gmp.rotulos`) sigue atada al estado: esto es solo
papel.
**Pendiente.** «Reservado» no sale de una reserva del sistema: se elige al
imprimir.
**Dónde está.** `src/features/rotulos/PlanillaRotulos.tsx`.

## Abiertas — 2026-10-21

### D-etiquetado-2 · Varias etiquetas, «No la sé» y reventa

**Pedido** del usuario (2026-10-21), `20261021150000`:

- Un producto lleva **un envase y una o más etiquetas** (frente, trasera); al
  etiquetar se descuentan todas. Cada material lleva una **categoría** libre
  que elige Naza («Guarnición», «Tapa», «Etiqueta trasera»).
- **«No la sé»**: Gerencia de Producción deriva la fórmula a Dirección
  Técnica, que la ve en Fórmulas › Pendientes. Quién y cuándo lo registra la
  base (`gmp.consultar_formula`); un cambio a mano se rechaza.
- **Reventa** (`gmp.productos.solo_reventa`): producto que se compra hecho;
  no lleva envase, etiqueta ni fórmula y sale de las tareas y del etiquetado.

**Pendiente.**

- Un producto de reventa que entra en un pedido igual se registra como
  «producido» al terminar el pedido (`ENTRADA_PRODUCCION`). ¿Cómo entra la
  reventa al stock de producto terminado: por compra, con su remito?
- Una fórmula en BORRADOR ya saca el producto de las tareas y de Pendientes;
  dejarla VIGENTE sigue siendo de DT.

### D-costo-estimado-1 · Costo aproximado de Gerencia de Producción

**Pedido** del usuario (2026-10-21): que Naza, al completar qué lleva cada
producto, pueda cargar opcionalmente un costo aproximado de cada insumo
(envase, etiqueta, extras) y el precio a granel de cada materia prima de la
fórmula («el tacho de 20 L de alcohol sale tanto»). `20261021140000`:
`comercial.costos_estimados`, append-only, el último vale. Entra **último** en
`v_costo_referencia` (Finanzas > último lote > apertura > estimado) y siempre
como provisorio: no compite con D-38 (el precio de referencia lo fija
Finanzas) ni pisa lo pagado.

**Pendiente.**

- Si se compra en kg y el insumo se mide en ml (o al revés), sin densidad
  cargada el estimado no se puede pasar a la unidad del catálogo y queda sin
  costo. La pantalla lo avisa.
- ¿Finanzas quiere ver una lista de insumos que solo tienen costo estimado,
  para confirmarlos? Hoy se ven en Costos con el origen «Estimado (planta)».

### D-etiquetado-1 · Envase etiquetado como paso intermedio de todos los productos

**Decidido** por el codirector técnico (2026-10-20), implementado en
`20261021120000`. Envase + etiqueta = envase etiquetado, para todos los
productos de Nail Show:

- Gerencia de Producción carga cada día cuántos etiquetó por producto; en ese
  momento se descuentan envase y etiqueta de lotes **aprobados**, del que vence
  primero (como al terminar un pedido).
- «Faltan etiquetar» = unidades de pedidos CONFIRMADO o EN_PRODUCCION − envases
  etiquetados sin usar. Va arriba de todo en el Tablero de GP.
- Al terminar un pedido se toman primero los envases etiquetados (del más viejo
  al más nuevo); el envase y la etiqueta sueltos solo se descuentan por lo que
  no cubran. Los faltantes de compra cuentan lo etiquetado como envase y
  etiqueta disponibles.
- Gerencia de Producción carga fórmulas en BORRADOR; dejarlas VIGENTE sigue
  siendo de Dirección Técnica. «No corresponde» marca los productos que no
  llevan fórmula (`gmp.productos.sin_formula`).

- Un etiquetado mal cargado no se borra (RN-54): se anula con su registro
  rectificativo, que devuelve envase y etiqueta, mientras ningún pedido lo
  haya usado. Después, la diferencia va por ajuste de inventario.
- La trazabilidad del lote de producto terminado (`v_trazabilidad_orden`)
  llega a los lotes de envase y etiqueta que vinieron etiquetados, prorrateado.
- Los productos de clientes tercerizados no se etiquetan en este circuito.

**Pendiente.**

- La lista de materiales cargada antes (142 renglones de 26 productos) quedó
  sin rol: hay que marcar en «Tareas pendientes de carga» cuál es el envase y
  cuál la etiqueta de cada uno.

## Abiertas — 2026-10-20

### D-unidad-solo-materia-prima-1 · Capacidad del envase: para qué se usa

**Pedido** del usuario (2026-10-20): que el alta de un material de envase pida
su capacidad «para cálculos posteriores». `20261020120000` agrega
`gmp.insumos_catalogo.capacidad` + `unidad_capacidad` (g o mL), solo en
MATERIAL_ENVASE, optativa (tapas y pinceles no contienen producto). El alcance
no la menciona: es un dato de ficha sin regla de negocio todavía.
**Preguntas.**

- ¿Qué cálculos la usan? (¿controlar que el envase de la orden coincida con el
  contenido neto del producto? ¿estimar envases por lote?)
- La capacidad se puede editar con lotes ya recibidos (queda auditada). Si un
  cálculo firmado llega a depender de ella, ¿se congela como `codigo_interno`?
  **Decide.** Gerencia de Producción con Dirección Técnica.

### D-unidad-solo-materia-prima-2 · Lote del proveedor optativo con remito

**Pedido** del usuario (2026-10-20): que el lote del proveedor sea optativo,
porque el remito ya da la trazabilidad hasta el lote final.
`20261020130000` lo implementa: `gmp.lotes_insumo.lote_proveedor` admite NULL
solo si la recepción tiene número de remito (si no, nada rastrea el material
hacia atrás). **Contradice el alcance:** el esquema lo pedía NOT NULL y el
rótulo R.20.2.1 y la etiqueta de muestreo R.50.4.1 listan «n° lote
proveedor». Hoy el rótulo muestra «—» en ese campo.
**Preguntas para DT.**

- ¿Se acepta el remito como sustituto del lote del proveedor? ¿Para todos
  los tipos, o solo envases y empaques (la materia prima con protocolo trae
  lote en el certificado)?
- ¿El rótulo debería mostrar el remito cuando falta el lote?
  **Decide.** Dirección Técnica.

### D-recepcion-1 · Rol Recepción y control rápido de materia prima

**Decidido** por el codirector técnico (2026-10-20), como excepción a §3.4.
Rol nuevo `RECEPCION` (`20261020140000`, `20261020140100`) para Silveira
(Stefania): registra recepciones, las carga a stock, da de alta insumos (no
edita fichas) y hace el control de materia prima. La misma persona recibe,
muestrea y dictamina: para materia prima alcanza el control organoléptico
(contenedor, rótulo, protocolo, aspecto transparente, olor característico).
El control rápido usa las mismas funciones del circuito completo, así que
quedan el muestreo con su etiqueta R.50.4.1, el R.50.5.1 numerado y el rótulo,
todo a su nombre. Granel y producto terminado siguen con DT/CC, con el
análisis fisicoquímico.

**Pendiente.**

- Incorporar el rol al organigrama PG.60.1 v03 (D-06): a diferencia de
  ENCARGADA_STOCK, este sí toca registros regulados.
- Riesgo conocido: como da de alta insumos y dictamina materia prima, puede
  crear un insumo como «materia prima» y aprobarlo ella. El tipo queda
  auditado. Si se quiere cerrar: que el alta de materia prima la confirme DT/GP
  antes del primer control.
- Preexistente, no lo abre este rol pero lo amplía: la política
  `rotulos_insert_emision` no ata el rótulo al estado del lote, y
  `lotes_insumo_update_circuito` deja cambiar `deposito_actual_id` por UPDATE
  directo. Conviene cerrarlos para todos los roles.
- `comercial.vincular_recepcion_compras` no admite RECEPCION: si recibe algo
  de una compra pendiente, la vinculación la hace GP o Administración.

### D-recepcion-2 · Envases aprobados en la recepción, sin cuarentena física

**Decidido** por el codirector técnico (2026-10-21), como excepción a §3.4.
Quien recibe envases, empaques o etiquetas (RECEPCION o GERENCIA_PRODUCCION;
también CC y DT) los controla al cargar a stock con
`gmp.control_recepcion_envase` (`20261021160000`): embalaje, identificación,
cantidad contra el remito y aspecto. Muestra del 5 % (RN-08) a reutilización
(RN-11). La cuarentena se comprime: el lote pasa por CUARENTENA, MUESTREADO y
EN_ANALISIS en la misma transacción. Si se aprueba antes de cargar, el stock
nace en el depósito de aprobados de la ficha o en «Envases aprobados»
(ENV-APR). Lo que no se controla entra a cuarentena como antes. La materia
prima no cambia (D-recepcion-1).

Con el cambio, RN-10 pasó a la tabla: `muestreos_rn10_verificaciones_previas`
(NOT VALID, solo filas nuevas) impide un muestreo con contenedor, rótulo o
certificado mal también por escritura directa.

**Pendiente.**

- Un envase con `requiere_protocolo` no va por este control, lo dictamina
  Calidad.
- RECEPCION y GP también pueden aprobar envases por el circuito largo. RN-10
  ya está en la tabla, pero el resto de los chequeos de aspecto y cantidad
  solo existen en la función.

### D-sustitucion-alcohol-op8-1 · Sustituir un insumo en una orden ya liberada

**Decidido** por el codirector técnico (2026-11-13). La OP-2026-0008
(sanitizante 394) se liberó con la fórmula v1, que lleva 135SAN. Ese insumo
se dio de baja y la carga de la primera tanda lo seguía pidiendo. La orden y
la fórmula no se editan (invariante 1). La sustitución queda como fila en
`gmp.orden_sustituciones`: la firma la DT, es append-only y apunta a la
orden. `comercial.consumir_mp_orden` y `comercial.faltantes_tanda`
descuentan el reemplazo con la misma cantidad que pide la fórmula
(`20261113130000`).

**Pendiente.**

- No hay pantalla para cargar sustituciones: hoy se cargan por migración.
- Cargar una sustitución después de descontada la materia prima no tiene
  efecto. Ese consumo se corrige con un movimiento inverso (RN-54).

### D-armado-duo-1 · Packs armados con otros productos terminados

**Decidido** por el codirector técnico (2026-11-13). Un pack, por ejemplo
DUO01 = 1 PREP 377 + 1 PRIMER 105, lo arma Gerencia de Producción en el
depósito que elige. Salen los componentes y entra el pack en el mismo
depósito. Los componentes salen solo de lotes vendibles (RN-51), primero el
que vence antes. Todos los movimientos quedan atados al armado
(`comercial.armados_pack`, documento `ARMADO`). Así se sabe de qué lote salió
cada componente. La composición está en `comercial.pack_componentes`
(`20261113140000`). Por ahora no se descuenta la bolsita 105BOL, porque no
tiene stock cargado.

**Abierto.**

- Si después se bloquea un lote de un componente (RN-52), un pack ya armado
  no se bloquea solo. El pack entra sin lote. Para un retiro se rastrea
  con los movimientos del armado.
- No hay pantalla para cargar la composición de un pack nuevo: hoy se carga
  por migración.
- Falta el desarmado. Mientras tanto se corrige con ajustes.

## Abiertas — 2026-10-14

### D-55 · Especificaciones cargadas en borrador: qué revisar antes de aprobar

**Contexto.** `20261014140000` cargó en BORRADOR las 18 especificaciones que
existen como documento con requisitos (I-E.50.11 a .17 polvos, .25 líquido
acrílico, .26/.27/.28 cremas y aceite por variedad, .31 gel paint). Ninguna
quedó aprobada: aprobar es un acto de DT.
**Preguntas para DT.**

- Ningún documento fuente está firmado (Emitió/Revisó/Aprobó vacíos).
- Polvos: los archivos dicen I-E.40.x; se cargaron con la numeración I-E.50.11
  a .17 que citan los ME.40.x. ¿Correcto? Solo traen requisitos
  organolépticos y la fórmula como cantidades de una tanda, sin rangos.
- Vida útil: Dark cover pink y Blanco shimmer no la declaran; se cargó 36
  meses (provisorio D-19).
- Densidad de cremas y aceites sin unidad en el documento: se cargó g/ml.
- Gel paint (I-E.50.31): los códigos del fabricante no se vinculan a los
  colores del catálogo.
- Natural, EzFlow, Ferrite, Blanco saturado y French Nail Show no se cargaron:
  sus documentos no tienen requisitos. Faltan los documentos de I-E.50.18 a
  .23, .29, .33 y .34, que citan los ME.
- Ninguna fórmula apunta todavía a su especificación, y la liberación no lo
  exige. ¿Se exige?
  **Decide.** Dirección Técnica.

### D-56 · Costo de producto de la planilla C.T. como punto de partida

**Pedido** del codirector técnico (2026-10-14): usar la hoja C.T. de
`05 INVENTARIO NAIL SHOW FABRICA(4).xlsx` como costo inicial, modificable por
Finanzas.
**Resolución.** `comercial.costos_producto_planilla` (C.V.D. + M.O.D. + C.V.I.
por unidad, append-only: Finanzas lo reemplaza con motivo desde Costos ›
Productos). `v_costo_producto.costo_vigente` = el calculado si está completo;
si no, el de planilla (`fuente_costo`). Se cargaron 301; no entraron 82
renglones sin C.V.D. (solo mano de obra o indirectos), 104 en cero y 10
fuera del catálogo.
**Límite conocido.** El panel de producto, la foto mensual, el resultado y el
cotizador siguen usando el costo calculado; solo la lista de Costos ›
Productos y su desglose muestran el de planilla.
**Revisar** con Finanzas si esos también deben tomar el de planilla mientras
el calculado esté incompleto.

## Abiertas — Giorgio, el asistente de ayuda (2026-10-15)

### D-57 · Declaración de uso previsto de Giorgio — pendiente de aprobación de la Dirección Técnica

**Qué es.** Un asistente de IA (modelo de Anthropic, por defecto Claude Haiku
5.5) que responde preguntas sobre cómo se usa la app, dónde está cada cosa y
de dónde sale cada número. Aparece en toda pantalla con sesión, salvo el
ingreso, y no se imprime.
**Uso previsto.** Herramienta auxiliar de ayuda. **No** crea, modifica ni
borra registros GMP ni de ningún otro tipo; no aprueba, libera, rechaza ni
firma; no reemplaza los POE ni los registros del sistema. Sus respuestas son
generadas por IA, pueden contener errores y se presentan así al usuario («Giorgio
es una IA y puede equivocarse. No es un registro oficial.»).
**Límites, impuestos en código y no solo en el texto:**

- Solo lectura: su única herramienta en la fase 1, `ir_a`, ofrece un botón de
  navegación; no hay herramienta que escriba ni SQL libre.
- Lo que lee lo lee con el token del usuario (RLS) y el contexto que recibe
  se arma solo con las pantallas que ese rol ve.
- Los datos que lee se le entregan marcados como datos, nunca como
  instrucciones.
- Límite diario por usuario y tope global diario de gasto (D-60).
  **Arquitectura.** Edge Function `giorgio`. CLAUDE.md §2 reserva las Edge
  Functions para integración fiscal y tareas programadas; esta es una tercera
  categoría, autorizada por pedido de la conducción del proyecto (2026-10-15), y
  sigue la regla de privilegios de §5: token del usuario, sin `service_role`, la
  clave de Anthropic solo como secreto (`ANTHROPIC_API_KEY`).
  **Estado.** No se afirma que el sistema esté validado. Falta la aprobación de
  esta declaración por la Dirección Técnica y la evaluación de la fase 4.

### D-58 · Registro de consultas: en core, con auditoría y sin retención — 2026-10-15, adoptada

**Pedido.** Registrar cada consulta (usuario, rol, ruta, pregunta, respuesta,
modelo, tokens, herramientas, latencia, error) con retención configurable de
12 meses.
**Conflicto.** Toda tabla de `core` lleva el trigger genérico de auditoría
(invariante 6), que prohíbe el DELETE: la purga es imposible, y además cada
fila se copia en `core.auditoria`, que es append-only.
**Resolución** (conducción del proyecto, 2026-10-15): `core.giorgio_mensajes`
en `core`, con auditoría, **sin retención**: se guarda para siempre. Cada
usuario ve lo suyo; el Administrador del sistema, todo.

### D-59 · Quién escribe el registro de Giorgio — 2026-10-15, adoptada; límite cerrado 2026-10-19

**Resolución.** Solo `core.giorgio_registrar()` (SECURITY DEFINER), que toma
usuario y rol del JWT y estima el costo con los precios de
`core.giorgio_config`. Ningún rol de la aplicación tiene INSERT.
**Límite conocido.** La Edge Function corre con el token del usuario, así que
un usuario podría llamar a la función directo y cargar consultas inventadas a
su nombre. No le da acceso al modelo, pero suma gasto al tope global y podría
apagar Giorgio para todos hasta la medianoche. Está acotado: los tokens se
recortan a lo que puede gastar una consulta real, cada fila cuenta en su
límite diario y queda a su nombre. **Para cerrarlo del todo:** un rol de base
dedicado con JWT firmado por la función (CLAUDE.md §5), como el previsto para
el CAE.
**Actualización 2026-10-19.** Con los topes de D-60 actualizados, una fila
inventada valía cerca de USD 1 y unas 20 apagaban Giorgio hasta fin de mes:
el límite dejó de ser aceptable. Se cerró con una clave compartida:
`core.giorgio_registrar` exige `p_clave`, cuyo SHA-256 debe coincidir con
`core.giorgio_config.clave_registro_sha256`. La clave es el secreto
`GIORGIO_CLAVE_REGISTRO` de la Edge Function; la base guarda solo el hash y
ningún rol de la aplicación puede cambiarlo (se carga desde el editor SQL).
Sin clave cargada, Giorgio responde «todavía no está configurado». Los
recortes de tokens quedan como segunda barrera. El rol dedicado de §5 sigue
siendo la alternativa si se arma para el CAE. Migración `20261019120000`.

### D-60 · Límites de uso de Giorgio — 2026-10-15, adoptada; actualizada 2026-10-19

**Resolución** (conducción del proyecto, 2026-10-15):

- Límite diario por usuario: 50 preguntas para OPERARIO, 150 para el resto
  (con varios roles rige el mayor). Sin límite por minuto.
- Tope global **diario** de gasto, en dólares, configurable (valor inicial
  provisorio: USD 5). Al llegar al 80 % Giorgio se apaga solo hasta la
  medianoche (hora de Argentina), en vez de avisar. Reemplaza al tope mensual
  del pedido original. **Confirmar** el valor del tope.
- Interruptor general que apaga a Giorgio sin afectar la app.
  Los valores viven en `core.giorgio_config` y los cambia el Administrador del
  sistema.
  **Actualización 2026-10-19** (conducción del proyecto): el presupuesto de
  Giorgio es de USD 20 por mes, de los USD 40 mensuales de créditos de API.
- Tope **mensual** de USD 20 (mes calendario, hora de Argentina): al llegar,
  Giorgio se apaga hasta el mes siguiente.
- El tope **diario** baja a USD 1, con el mismo corte al 80 % (USD 0,80 por
  día): un día de mucho uso no se come el mes.
- El costo de cada consulta es una estimación con los precios cargados; la
  factura real es la de la consola de Anthropic.

### D-61 · Haiku primero, Sonnet para las preguntas difíciles — 2026-10-19, adoptada

**Pedido** (conducción del proyecto, 2026-10-19): que Giorgio use Claude
Haiku 5.5 y pase a Claude Sonnet 5.5 en las preguntas más difíciles.
**Resolución.** Haiku responde primero y tiene una herramienta
`consultar_experto` que no se ejecuta: si la llama (sin escribir nada antes),
la Edge Function repite la pregunta desde el principio con Sonnet y el panel
descarta lo escrito. Se escala si la pregunta pide razonar en varios pasos (de
dónde sale un número, datos de varias pantallas, comparar o interpretar) o si
Haiku no está seguro; lo simple lo responde Haiku. Sonnet no puede volver a
escalar. Se eligió así y no un clasificador previo para no sumar una llamada a
cada pregunta.
**Parámetros.** Haiku sin razonamiento y esfuerzo `low`; Sonnet con
`between_tools` y esfuerzo `medium`. Modelos configurables sin desplegar:
`GIORGIO_MODELO` y `GIORGIO_MODELO_EXPERTO` (vacío o «no» apaga el escalado).
**Registro.** Una consulta escalada se registra una vez, con el modelo
experto, y todo su uso al precio del experto (sobreestima un poco).
**Revisar** con la evaluación de la fase 4: cuántas preguntas escala Haiku,
si escala de más o de menos, y el costo por pregunta de cada camino.

## Abiertas — módulo de costos (2026-10-09)

### D-39 · Con qué fórmula se costea el granel

**Contexto.** Al 2026-10-09 la base tiene 1 fórmula `VIGENTE` y 46 en
`BORRADOR`. Exigir la vigente dejaría casi todos los productos sin costo.
**Supuesto adoptado.** `comercial.formula_para_costo`: la vigente; si no hay,
la última no dada de baja (entre variedades, la de vigencia más reciente). La
pantalla dice con qué estado de fórmula se calculó cada producto. Es costeo
de gestión: no libera ni aprueba nada.
**Pregunta.** ¿Alcanza, o el costo de un producto con fórmula en borrador
tiene que figurar como «sin costo»?
**Decide.** Finanzas con Dirección Técnica.

### D-45 · Los importes de compra ya son visibles para todos los roles

**Contexto.** Lo encontró la revisión de la migración de costos (2026-10-09).
`comercial.comprobantes_proveedor` (neto, IVA y total de cada factura de
proveedor) se lee con `core.rol() is not null` desde 20260929100000, a
propósito («consulta para todos los roles»): la lista de recepciones les
muestra a operarios y Calidad si el comprobante está cargado. Con eso
cualquier rol puede deducir el precio de compra, aunque las tablas de costos
nuevas sí estén cerradas. `gmp.recepciones.monto` también es legible por
todos, pero está vacío (0 filas con monto al 2026-10-09) y nada lo usa.
**Por qué no se cambió en la Fase 1.** Cortar las filas haría que la
recepción muestre «sin cargar» a un operario y que se cargue un comprobante
duplicado. Lo correcto es separar: el operario ve tipo y número; los importes,
sólo los roles de costos.
**Propuesta.** Migración aparte: política de SELECT de
`comprobantes_proveedor` restringida a ADMINISTRACION, GERENCIA,
GERENCIA_PRODUCCION, FINANZAS (y el Administrador del sistema), más una vista
`v_comprobantes_recepcion` con sólo tipo y número para los demás.
**Mismo hallazgo que** `PENDIENTES.md` #5 y `docs/AUDITORIA_ADMIN.md` R7: es
uno solo, registrado tres veces; se cierra junto.
**Cuándo.** Propuesto como primer trabajo después de la Fase 6 del módulo de
costos, porque toca pantallas de recepción y de Administración ya en uso.
Mientras no se haga, contradice D-38 en el dato más directo: el precio de
compra.
**Decide.** Gerencia.

### D-51 · Compras y gastos en el «resultado mensual» de Administración

**Contexto.** Desde la Fase 3, `comercial.v_resultado_mensual` (Reportes de
Administración) resta las compras (comprobantes de proveedor) y los gastos de
`comercial.gastos` (D-46). `comprobantes_proveedor` admite comprobantes de
servicios sin recepción: si la luz, el estudio contable o una máquina se
cargan en Cuentas de proveedores **y** además como gasto, en ese reporte
cuentan dos veces (la máquina, entera en compras y además amortizada).
`v_resultado_gestion` (el resultado del módulo de costos) no usa compras y no
tiene este problema.
**Propuesta.** Un `gastos.comprobante_proveedor_id` opcional, y excluir de
«compras» los comprobantes que ya están imputados a un gasto. O decidir que el
reporte de Administración muestre sólo compras de mercadería.
**Mientras tanto.** El comentario de la vista lo advierte; no se inventa la
regla.
**Decide.** Finanzas con Administración.

## Resueltas

### D-42 · Cómo se lee el costo de la planilla de apertura — 2026-10-10, resuelta

**Contexto.** `05 INVENTARIO NAIL SHOW FABRICA.xlsx` (sha256 `6957d867…89ec`)
trae «PESO», «CANTIDAD», «FECHA ACT», «COSTO U$D», «COSTO $» y «Unitario» sin
decir sobre qué unidad ni si llevan IVA. Los supuestos del 2026-10-09 (unitario
por kg o litro, tipo de cambio implícito) quedan **reemplazados** por las
respuestas de Finanzas (Gabriel Lundin):

1. **IVA.** Los importes de la planilla son **netos**. Toda carga de costo
   (recepción, costo de referencia manual, cotizador, plantilla de
   importación) acepta el importe con o sin IVA (`incluye_iva` SI/NO más
   alícuota) y lo normaliza a neto.
2. **«Unitario» de líquidos y polvos = precio de la presentación de compra**,
   no por kg ni por litro. Precio base = unitario / cantidad de la
   presentación. La cantidad y la unidad salen de «PESO» (la unidad está en el
   formato de la celda: «1 kg.», «45 gr.», «0,06 lts.»).
   - Si PESO no trae cantidad y unidad claras, el insumo queda **pendiente:
     falta cantidad de la presentación**. No entra al costeo y sus productos
     muestran «costo incompleto».
   - Los pendientes salen en un Excel con el formato de la plantilla de
     importación, para completarlos y reimportarlos (vista previa, una
     transacción).
   - La cantidad de la presentación es **obligatoria** para líquidos y polvos
     en la recepción y en el cotizador.
   - Insumos en UNIDAD: el «Unitario» ya es por unidad (COSTO $ / CANTIDAD).
3. **Vigencia.** Fecha de corte de la apertura: **2025-01-01**, guardada en
   `comercial.parametros_costo` con vigencia y editable por Finanzas. Un costo
   APERTURA anterior al corte, **o sin fecha**, lleva la etiqueta
   DESACTUALIZADO y sigue sirviendo como valor provisorio. El panel de
   producto muestra qué porcentaje de su costo se apoya en costos
   desactualizados, y la lista de insumos permite filtrarlos. Si Finanzas
   confirma que un costo viejo sigue vigente, lo carga como costo de
   referencia manual.
4. **Renglones en dólares.** Se guarda el monto en USD y su fecha. No se usa
   «COSTO $», porque los tipos de cambio implícitos de la planilla no son
   coherentes. Se convierte con el tipo de cambio activo de la serie y la
   pantalla muestra cuál se aplicó.

Lo demás de la versión anterior sigue igual. Si un código está repetido, rige
el renglón con la fecha de costo más reciente. Los lotes de apertura sin costo
los completa Finanzas desde Costos › Lotes.

**Recuento de la planilla (2026-10-10, antes de cargar).** Hay 650 renglones:

- **Fuera del catálogo** (herramientas, mobiliario, etc.): 237. No se cargan.
- **En el catálogo sin costo:** 13.
- **A cargar:** 400.
  - **Leídos solos:** 386. Son 317 en UNIDAD y 69 líquidos o polvos con PESO
    claro.
    - De esos 69, 37 están en litros o ml pero el catálogo los mide en
      gramos, y el insumo no tiene densidad. Son 27 acrílicos de 60 ml, 7
      fragancias de 1000 ml, MP top coat, adhesivo foil y extracto de aloe.
      Quedan pendientes hasta que se cargue la densidad o se cambie la
      presentación a gramos.
  - **Pendientes por falta de cantidad:** 14. PESO está vacío, o solo dice
    «Plancha» o no tiene unidad: cremas 364 a 372, 378ACE, 387MO, 450RES,
    192ALOE, 192ENM, 192REM, 198ACNS y 198ACE.
  - **Por fecha:** 58 vigentes (2025-01-01 o después), 176 anteriores al
    corte y 166 sin fecha (uno con fecha imposible, 4835). En total, 342 van
    a llevar la etiqueta DESACTUALIZADO.
  - **En dólares:** 184.

**Migraciones.** `20261009120400_carga_costos_apertura` y
`20261009120410_rectifica_costos_apertura` se generaron con los supuestos
viejos. Están commiteadas y una migración escrita no se edita (CLAUDE.md §6),
así que no se borran: las corrige `20261010120100_rectifica_costos_apertura_d42`
con filas que rectifican (`rectifica_a`) y dicen por qué. El esquema nuevo está
en `20261010120000_comercial_costos_d42`.

**Criterios fijados al implementar** (no los cubría la respuesta de Finanzas;
revisar con Gaby):

- **Tipo de cambio activo:** el último mes cargado de la serie A3500; en el
  mismo mes, el de cierre antes que el promedio (`v_tipo_cambio_activo`). Sin
  serie cargada, los costos en dólares quedan pendientes por falta de tipo de
  cambio.
- **Dólares sin CANTIDAD:** el monto en dólares es el de una presentación,
  igual que hace la planilla con el «Unitario» cuando falta CANTIDAD (pasa en
  todos los renglones sin CANTIDAD que traen «Unitario» y COSTO $: son iguales).
- **Dólares a revisar:** si el tipo de cambio implícito contra el «Unitario»
  en pesos cae fuera de 300..3000 $/U$D, el monto en dólares no se carga y el
  insumo queda pendiente con ese motivo. Son 106LIQ (22.125 $/U$D), 137ET
  (5.789), 240, 241, 242 (1 $/U$D: son pesos) y 354 (5.535). De los seis, sólo
  106LIQ y 137ET están en el catálogo. Cargarlos convertidos daría costos de
  millones de pesos por unidad.
- **Sin densidad:** los 37 de litros sobre catálogo en gramos se cargan con su
  presentación tal cual y quedan pendientes solos («sin densidad»). En cuanto
  Dirección Técnica cargue la densidad, costean sin tocar nada más.
- **DESACTUALIZADO** marca sólo costos APERTURA. Un precio manual de Finanzas
  confirma el costo y no lleva la marca, aunque su vigencia sea vieja.
- **Excel de pendientes:** Costos › Insumos, con las columnas de la plantilla
  de importación. Los renglones en dólares salen con el tipo de cambio activo
  ya escrito; al reimportarlos, el precio manual queda con ese tipo de cambio
  fijo.
- **No se rectifica lo que cargó Finanzas a mano:** la corrección sólo toca
  costos cuyo autor y motivo son los de la carga de la planilla, y sólo de
  códigos que la planilla trae.
- Lotes de apertura en el proyecto de práctica, después de la migración:
  206 rectificados, 16 anulados (14 por falta de cantidad y 2 por dólares a
  revisar), 16 pendientes, 37 sin densidad.

### D-54 · Importación y exportación — 2026-10-09, adoptada

- **Sin dependencia nueva.** El `.xlsx` se lee y se escribe con un módulo
  propio (`src/lib/xlsx.ts`): un `.xlsx` es un zip de XML y el navegador ya trae
  la descompresión (`DecompressionStream`). Alcance: la primera hoja y sus
  valores. Si algún día hay que leer planillas arbitrarias (varias hojas,
  fórmulas, zip64), ahí se justifica una biblioteca.
- **Importación estricta.** Plantilla fija por sección, descargable desde «Más
  información» con su estructura. La planilla tiene que traer exactamente esos
  encabezados (el orden da igual); si no, se rechaza con el motivo. Vista
  previa renglón por renglón (crear, actualizar, error). Con un solo error no
  se importa nada: se corrige la planilla y se vuelve a subir.
- **Una transacción y registro.** Al confirmar, la función de la plantilla
  vuelve a validar en la base y escribe todo junto; `comercial.importaciones`
  guarda plantilla, nombre y SHA-256 del archivo, los renglones y quién y
  cuándo. El archivo no se sube: el hash es el que calculó el navegador.
- **Primera plantilla:** costos de materias primas (precio de referencia de
  Finanzas). La importa Finanzas, porque es quien puede fijar ese precio;
  Administración (Diego) exporta. Las demás plantillas se definen cuando
  lleguen los ejemplos.
- **Exportar:** Excel de la tabla de la sección, y PDF con la impresión del
  navegador (los gráficos salen tal cual), en Costos › Insumos, Resultado y
  Eficiencia.

### D-52 · Criterios del cotizador — 2026-10-09, adoptada

- **Quién cotiza:** Finanzas, Gerencia y Gerencia de Producción (el pedido
  nombra a Gaby, Virginia, Jorge y Nazarena). Cada uno ve las suyas; Finanzas
  y Gerencia ven todas, con el desglose. Administración y Ventas no cotizan.
- **Merma:** `cantidad / (1 − merma)`, la definición que la base ya usaba
  (20260917120000) y que usa el panel de producto. El pedido escribía
  `× (1 + merma)`; con 10 % la diferencia es 1,111 contra 1,10. Se eligió la
  de la base para que copiar un producto al cotizador cueste lo mismo que en
  su panel.
- **Neto y mostrado:** la cotización trabaja en neto (costo, margen, precio).
  El PDF muestra el precio «más IVA» (el neto) o «con IVA incluido» (neto ×
  1,21). El redondeo va sobre el número que lee el cliente; con precio fijado
  se escribe el precio mostrado y se le saca el IVA para el margen.
- **IVA de los precios cargados a mano:** se descuenta sólo si es recuperable
  (factura A); un precio de monotributista o sin factura va entero como costo,
  igual que en el resto del módulo (D-43).
- **Costo libre:** importe × cantidad (por defecto 1).
- **Volumen:** se guardan las dos cosas, contenido por unidad (60 g) y
  cantidad cotizada (unidades del pedido); el PDF muestra las que haya.
- **Vigencia:** 7 días por defecto, configurable por Finanzas.
- **Margen mínimo:** advierte y pide justificación, no bloquea.
- **Numeración:** contador propio por año (`comercial.contadores`, RN-55).
- **Insumo nuevo:** vive en la cotización; «Proponer para el catálogo» deja
  una solicitud a Dirección Técnica y no toca `gmp`.

### D-53 · Clientes potenciales — 2026-10-09, adoptada

Tabla propia `comercial.clientes_potenciales` (razón social, CUIT y contacto
opcionales), separada del padrón de facturación (`comercial.clientes`, que
exige documento y condición frente al IVA). Cuando el potencial compra, se lo
da de alta como cliente y se enlaza (`cliente_id`), sin volver a escribirlo.

### D-50 · Pareto y eficiencia: criterios de la Fase 4 — 2026-10-09, adoptada

- **Pareto ABC** sobre la facturación neta por producto (`factura_renglones`,
  D-49) del período elegido. Cortes configurables por Finanzas (80 % y 95 %
  por defecto). Un producto que cruza un corte queda en la clase de abajo del
  corte (el que completa el 80 % es A).
- **Un solo eje** en la curva de Pareto: barras de participación y acumulado,
  ambos en porcentaje. Nunca dos escalas.
- **Margen** del producto = (facturación − costo de lo vendido con la foto del
  mes) / facturación. Sin costo completo no se muestra margen: no se inventa.
- **Rotación y días de stock**: consumo de producción de los últimos 90 días
  (`SALIDA_CONSUMO_PRODUCCION`); días = saldo / consumo diario; rotación anual
  = consumo anualizado / saldo. Capital inmovilizado = saldo × costo del lote.
- **Precios por proveedor**: precio unitario neto de cada compra, sin
  accesorios; promedio y mínimo llevados a pesos de hoy con el IPC.
- **Agregadas** (el pedido invitaba a proponer): alerta de banda de precio por
  debajo del costo y alerta de margen por debajo del mínimo de Finanzas.

### D-48 · Mano de obra sin contarla dos veces — 2026-10-09, adoptada

**Pedido.** Costos fijos sólo con sueldos no productivos, más una línea «mano
de obra no absorbida» = nómina de producción − mano de obra asignada a
productos.
**Resolución.** La nómina de producción se carga como gasto en su categoría
(«Nómina de producción», `es_nomina_produccion`), que no suma como costo fijo.
La mano de obra asignada es la que va en el costo de lo **vendido** del mes
(unidades facturadas × mano de obra unitaria de la foto del mes). No absorbida
= nómina − asignada. Así la nómina entra una sola vez y completa: una parte en
el costo de lo vendido y el resto como estructura. Si un mes se vende más mano
de obra de la que se pagó (se vendió stock de meses anteriores), la no
absorbida sale negativa y se muestra así, sin taparla. Sin nómina cargada, la
línea queda en cero (no se supone).
**Revisar** con Finanzas si prefiere asignar sobre lo **producido** (órdenes
terminadas) en vez de lo vendido.

### D-49 · Renglones de factura — 2026-10-09, adoptada

`comercial.factura_renglones` es la foto por producto de lo facturado, tomada
al emitir con la misma cuenta que `comercial.preparar_factura` (en una venta,
lo despachado; si no, lo pedido; en factura C el total con IVA, porque no hay
débito fiscal). La nota de crédito copia los renglones de su factura (la NC es
siempre por el total). El Pareto y el costo de lo vendido salen de acá, no de
`pedido_renglones`. Lo emitido antes de la migración se completó con la misma
cuenta. El redondeo por renglón puede diferir en centavos del neto de la
factura, que se redondea por alícuota.

### D-47 · Foto mensual del costo sin tarea programada — 2026-10-09, adoptada

**Contexto.** El pedido exige una foto mensual del costo de cada producto
para que la historia no se reescriba cuando cambia un precio. Una tarea
programada (`pg_cron`) correría como `postgres`, y
`core.es_escritura_privilegiada` marca como anomalía toda escritura que no
venga de `authenticated` (CLAUDE.md §5): sería una anomalía por mes, a
propósito, que entrenaría a ignorar la vista de escrituras privilegiadas.
**Resolución.** `comercial.tomar_foto_costos()` (SECURITY INVOKER) toma o
actualiza la foto del mes en curso con la sesión de quien abre el panel de un
producto. Un mes cerrado no se modifica (trigger). Sólo se reescribe lo que
cambió, para no llenar la auditoría. Si en un mes nadie abrió costos, ese mes
queda sin foto y el gráfico lo muestra como hueco: no se inventa.
**Revisar** si Finanzas prefiere una foto garantizada aunque sea con rol
dedicado (§5), aceptando la anomalía mensual documentada.

### R-10 · Costeo por identificación específica — 2026-10-09

**Reemplaza R-02** (promedio ponderado móvil, provisorio) **y responde D-36.**
**Resolución** del usuario (módulo de costos, 2026-10-09): cada lote de
insumo ya está identificado, así que el stock se valoriza por
**identificación específica**: saldo del lote × costo unitario del lote
(`comercial.costos_lote`, lo que efectivamente se pagó, inmutable). El
**costo de referencia** para costear productos es otra cosa y se resuelve por
prioridad: precio manual de Finanzas vigente → último lote recibido →
planilla de apertura (`comercial.v_costo_referencia`). La prioridad de
Finanzas nunca reescribe lo pagado.
**Alcance.** Es un **costeo de gestión**: sirve para conocer el costo real y
fijar precios. La **valuación contable** del inventario (y si coincide o no con
este criterio) la valida el contador; mientras no lo haga, las pantallas de
resultado dicen «resultado de gestión, no fiscal».
**Fuente única del costo de un lote:** `comercial.costos_lote`. No lo son
`gmp.recepciones.monto` ni el comprobante del proveedor, que sólo se concilia
contra los lotes (D-44).

### D-38 · Quién ve y quién carga costos — 2026-10-09, aprobada

**Amplía §3.3 del alcance** («Ver costos, márgenes y rentabilidad»: ADM y GG).

- Rol nuevo **FINANZAS** (Gabriel Lundin): lee todo lo económico; único que
  fija costo de referencia, costo hora, umbral, margen mínimo y series macro.
- **GERENCIA** (Virginia Arleo, Jorge Bakás): lee todo; carga otros gastos y
  usa el cotizador (fases 3 y 5).
- **GERENCIA_PRODUCCION** (Nazarena Bakás): ve costos, carga el costo del
  lote al recibir, minutos por unidad y cotizaciones.
- **ADMINISTRACION** (Diego): ve costos y carga costos de lote (ya lo
  habilitaba §3.3); importación y exportación en la Fase 6.
- **VENTAS** (Matías, Agustina), **OPERARIO**, **CONTROL_CALIDAD** y
  **ENCARGADA_STOCK**: no ven costos. Ventas ve el total por producto desde el
  2026-12-22 (D-ventas-ve-costos-1).
  **Dónde está.** Políticas de `20261009120300`. Excepción conocida: D-45.

### D-40 · Costos accesorios por recepción — 2026-10-09, aprobada

Flete, seguro, aranceles y despachante se cargan por recepción
(`comercial.costos_accesorios`) y se prorratean **por valor** entre los lotes
con costo de esa recepción: `costo_i = precio_i + accesorios × precio_i /
Σ precio_j`. Cada lote guarda además moneda, importe original y tipo de
cambio a la fecha de la compra.

### D-41 · Aviso de variación del precio de compra — 2026-10-09, aprobada

Cuando un lote recibido difiere del costo de referencia **manual** de
Finanzas más que el umbral (5 % por defecto, editable), se genera un aviso.
La variación es **real**: `(1 + nominal) / (1 + IPC acumulado) − 1`, con el
IPC entre el mes del precio de referencia y el del lote. Sin IPC cargado se
compara la nominal y el aviso lo dice. Ninguno de los dos valores gana en
silencio. Se compara el precio del lote sin accesorios.

### D-43 · Compras y gastos sin comprobante — 2026-10-09, aprobada

Se cargan igual, con comprobante `SIN_COMPROBANTE`: sin crédito fiscal, el
importe entero es costo. Nunca se bloquean ni se desalientan; se muestran con
etiqueta visible y filtro propio, y Finanzas ve el porcentaje del costo del
período que está sin comprobante. Factura B, C o IVA no discriminado: tampoco
hay crédito fiscal, el total es costo. Sólo la factura A discrimina IVA
recuperable (`comercial.importe_neto_ars`). La recepción en `gmp` sigue
exigiendo proveedor identificado y registro de recepción.

### D-44 · Conciliación de lotes contra el comprobante — 2026-10-09, aprobada

`comercial.v_conciliacion_recepcion`: suma de netos de los lotes de una
recepción contra el neto de sus facturas (en B y C, el total), menos las
notas de crédito no anuladas. Aviso si difiere más de $1 o hay lotes sin
costo. No se aplica a compras sin factura.

### D-46 · Fuente única del resultado: comercial.gastos — 2026-10-09, aprobada

El resultado económico sale de `comercial.gastos` (Fase 3); tesorería queda
como caja. **Histórico:** al 2026-10-09 no hay ningún egreso de tesorería sin
pago asociado en la base (consulta del 2026-10-09: 0 filas), así que **no hay
nada que migrar**: la fecha de corte es la puesta en servicio de la Fase 3, y
desde ahí `v_resultado_mensual` deja de contar egresos de tesorería como gasto.

### R-09 · Lote en el producto terminado y RN-51 — 2026-09-30

**Resolución** del usuario, en tres respuestas:

1. Lo que ya existe sin lote (conteo inicial, Calle 5) **sigue saliendo**,
   marcado «sin lote», como el saldo de apertura de insumos (R-05).
2. «Terminado» **no exige orden**: si el pedido tiene la orden de ese
   producto, lo producido entra con su lote y solo se vende liberado por DT;
   si no la tiene, entra sin lote y sale igual. **Es un camino para vender
   sin liberar**, elegido a sabiendas para no frenar la planta.
3. A Calle 5 va **solo lo liberado** o lo sin lote.
   **Dónde está.** `20260930160000`/`160100`: `gmp.impedimento_despacho_orden()`
   (la autoridad, CLAUDE.md §4), `movimientos_pt.orden_id` y el reparto por lote
   en `comercial.fn_movimiento_pt_lote`.
   **No cubre** el bloqueo de un lote de PT por retiro (RN-52): espera el módulo
   de retiro (PG.60.4).

### R-08 · Número de lote según I.40.25 (borrador) — 2026-09-30, provisorio

**Era D-04.** El POE I.40.25 «Asignación de lote» apareció en la carpeta de
POE como VERSION 00 BORRADOR (vigencia 31/07/2025). **Se adopta su regla, en
forma provisoria, para las órdenes de producción (20260930110000):** lote =
`#<presentación> dd/mm/aa` (fecha de elaboración; # distingue las
presentaciones de un mismo granel) y vencimiento = `P<partida> mm/aa` (P
distingue los graneles del mismo día).
**Se revisa** cuando el POE se emita: si cambia la regla, las órdenes nuevas la
siguen y las ya abiertas conservan su número (no se renumera un lote).

### R-01 · Color del rótulo de cuarentena — 2026-09-04

**Conflicto.** I.20.1 paso 8 instruye rojo para cuarentena; I.20.2 fija amarillo
para cuarentena y rojo para rechazado (inconsistencia 1 de §10).

**Resolución.** **Prevalece I.20.2.** Es el POE específico de rotulado, coincide
con los registros R.20.2.1 v01 y con I.20.5 v03. Corresponde corregir I.20.1.

**Dónde está implementado.** `src/app/theme.ts`, colores nombrados
`estadoCuarentena` (amarillo), `estadoEnAnalisis` (gris), `estadoAprobado`
(verde), `estadoRechazado` (rojo), con la cita de la resolución en el archivo.
La regla RN-04 se implementa además en la base como función determinista y
columna generada.

### R-02 · Método de costeo — 2026-09-04, provisorio — REEMPLAZADA por R-10 (2026-10-09)

**Resolución.** Promedio ponderado móvil (`PPP`) como valor por defecto, con
`metodo_costeo` por artículo para permitir excepciones.
**Pendiente.** Confirmación del estudio contable: es una política contable
declarada, no una decisión técnica.

### R-03 · Unidad de medida de las 40 materias primas — 2026-09-11

**Era D-16.** El archivo de la Gerencia llegó con `unidad_medida` vacía. En vez
de inventar un valor por analogía, la migración `20260911130000` hizo la columna
nullable con el significado «todavía no se sabe», y puso la contrapartida:
`gmp.fn_validar_lote_insumo` rechaza recepcionar un insumo sin unidad.

**Resolución.** La Gerencia confirmó **gramos** para las 40. Migración
`20260911150000_materias_primas_unidad_gramos.sql`, acotada a los 40 códigos
por lista explícita y no a «las que estén en null», para que el efecto no
dependa del estado de la tabla al aplicarla. Los 40 pasan a ser recepcionables.
Verificado contra la base: 40 en `g`, cero ítems sin unidad en todo el catálogo.

**El `NOT NULL` no se restaura**, aunque `20260911130000` lo había anunciado. El
catálogo se carga por tandas desde planillas y ya llegó una sin unidad: poder
decir «pendiente» sirve de forma permanente. Y el `NOT NULL` nunca fue la
protección real —garantizaba que hubiera algo escrito, no que fuera cierto, y
en la práctica empujaba a poner un `kg` de relleno—; la protección es la
precondición de recepción, que queda vigente. El razonamiento está en el
encabezado de la migración.

### R-04 · La numeración romana de los pigmentos — 2026-09-11

**Era D-17.** Los nombres traen dos anomalías: `165PIG` y `247PIG` son ambos
«PIGMENTO XXIV» (verde manzana y blanco mate), y la serie salta de XXVII
(`330PIG`) a XXXI (`252PIG`).

**Resolución.** **Se dejan como están**, por indicación de la Gerencia. El
ordinal romano es parte de la denominación que usa la planta en el papel, no un
identificador del sistema: la identidad la lleva `codigo_interno`, que es único
y no tiene anomalías. Alinear los nombres con una serie «prolija» rompería la
correspondencia con los registros en papel, que es justamente lo que un
inspector cruza. Queda anotado para que nadie lo «arregle» más adelante
creyendo que es un error de carga.

### R-05 · El saldo de apertura se usa en producción — 2026-09-23

**Conflicto.** `docs/ESPEC_SALDO_INICIAL.md` §5.2 dice que un lote en
`SALDO_APERTURA` no se usa en una producción sin que Dirección Técnica lo
reclasifique, dejando registro. Todo el stock real está en ese estado.
**Resolución.** Por indicación de la conducción del proyecto, **el saldo de
apertura cuenta como disponible y se consume al terminar un pedido, sin
reclasificación previa.** Es un desvío deliberado de la especificación.
**Lo que no se afloja.** Vencido o bloqueado (RN-52) no se consume; cuarentena,
análisis y rechazado tampoco. Para despachar (RN-51) sigue valiendo solo lo
aprobado.
**Dónde está.** `gmp.impedimento_consumo()`, en
`20260923120000_gmp_lote_consumible_en_produccion.sql`.

### R-07 · Densidad del producto: la del modelo, salvo que se mida — 2026-09-24

**Decisión del codirector técnico** (era D-33): la densidad del producto
estimada por el modelo de mezcla es la estándar; si se mide con densitómetro,
se carga en la fórmula y pasa a usarse la medida. Una fórmula vigente admite
cargar o corregir esa medida (y nada más: 20260924170100). La fórmula 377 v1
tenía 1,00000 mal cargado: quedó sin medida y rige la estimada (0,8099 g/mL a
20 °C).

### R-06 · De qué lote sale el consumo de un pedido — 2026-09-23, provisorio

**Era parte de D-05** (falta I.20.3). **Resolución** de la conducción del
proyecto: automático, sin que Gerencia de Producción elija. Sale primero del
lote que vence antes; entre los que no vencen, del más antiguo en el sistema.
Cada baja queda con su lote en el kardex. Se revisa cuando llegue I.20.3.

## Rama pedidos-p3-opciones-caja (número definitivo al integrar en main)

Diseño en `docs/disenos/P3-opciones-caja.md`; plan en `docs/PROMPT_PEDIDOS_HADA.md`, P3.

### D-opciones-caja-1 · Surtido que no alcanza con los tres aromas — provisoria 2026-11-13

**Pregunta.** El cliente pide N cajas «Surtido» y lo libre de Amor, Paz y Aire
en el depósito del pedido no alcanza para repartirlas.
**Conservador (aplicado).** `asignar_surtido` no deja asignar de más ni hay
forma de forzarlo. El pedido no pasa a ESPERANDO_FECHA hasta que el surtido
esté asignado. Las salidas son esperar producción, cambiar el depósito del
pedido, o acordar con el cliente y pasar la línea a aromas fijos, que sí se
mandan a producir. El cliente no recibe aviso (regla 8: no ve stock).
**A confirmar.** Si Ventas debe poder asignar contra producción futura.

### D-opciones-caja-2 · Descuento de caja en las cajas que elige el cliente — provisoria 2026-11-13

**Pregunta.** Hasta ahora el descuento por caja lo marca Ventas en cada renglón.
Con las opciones por caja, el cliente pide cajas directamente.
**Conservador (aplicado).** El renglón que sale de una caja lleva el porcentaje
por defecto de la caja (D-descuento-caja-1), y Ventas lo puede cambiar antes de
aprobar. Si Ventas lo quita, el siguiente cambio de cajas lo vuelve a aplicar.
**A confirmar.** Que el porcentaje por defecto sea el correcto para el portal.

### D-opciones-caja-3 · Asignar el surtido reserva con el pedido en BORRADOR — provisoria 2026-11-13

**Pregunta.** La asignación se hace con el pedido en BORRADOR, que el cliente
todavía puede editar, y reserva stock (`reservas_pt.pedido_caja_id`).
**Conservador (aplicado).** Se reserva al asignar, para que dos surtidos no
cuenten el mismo stock. Si el cliente cambia la cantidad de cajas, la
asignación vuelve a pendiente y la reserva se libera (se marca, no se borra).
**Riesgo.** Las reservas de un BORRADOR abandonado no vencen: hace falta un
listado de reservas de surtido por antigüedad.

### D-opciones-caja-4 · Mixtas con unidades por caja impares — adoptada 2026-11-16

**Pregunta.** Amor y Paz, Amor y Aire y Paz y Aire estaban deshabilitadas en
las cajas de unidades impares (aceite de cutícula 8 ml = 91, sanitizante 1 L =
15), porque la mitad no es entera.
**Decisión (del codirector técnico).** Se habilitan para todas las cajas. Con
unidades impares, cada caja mixta lleva la mitad redondeada hacia arriba del
PRIMER aroma nombrado y la mitad hacia abajo del segundo: Amor y Paz con 91 →
46 Amor + 45 Paz por caja; N cajas → N×46 y N×45 (`caja_aporte`, por caja, no
sobre el total). En pares no cambia nada. `cliente_cajas.mixta` queda siempre
en true, por contrato con el portal y con Hada (`20261116120000`).

## Rama pedidos-p6-hada (número definitivo al integrar en main)

Diseño en `docs/disenos/P6-hada.md`; plan en `docs/PROMPT_PEDIDOS_HADA.md`, P6.

### D-hada-1 · Límites, topes y máximos de Hada — provisoria 2026-11-13

**Aplicado.** 5 mensajes por minuto y 40 por día por cliente; topes de 1 USD
por día y 10 USD por mes para todos; borrador de hasta 25 líneas, 500 unidades
o 50 cajas por línea. Viven en `comercial.hada_config` y los cambia el
Administrador del sistema. El presupuesto es propio, separado del de Giorgio,
aunque comparten `ANTHROPIC_API_KEY`.
**A confirmar.** Los valores, y el tope de gasto en la consola de Anthropic,
que es el respaldo real: los precios de la tabla son estimados.

### D-hada-2 · Hada en la cuenta de demostración — provisoria 2026-11-13

**Aplicado.** Apagada (`limite_dia_demo` = 0), y el portal no la muestra en la
cuenta demo, para que una cuenta compartida no consuma el tope de los clientes.
**Cambio 2026-11-16.** Habilitada en demo con 10 por día desde 2026-11-16, por
pedido del codirector técnico; el tope por usuario evita que la cuenta
compartida agote el global (`20261116120000`). El portal la muestra también en
la demo y el borrador se suma al carrito como en una cuenta real; para eso la
demo usa las cajas reales de `cliente_cajas` (antes, unas de ejemplo en
`demo.ts`, cuyos identificadores no coincidían con los de Hada).

### D-hada-3 · Retención del registro de Hada — provisoria 2026-11-13

**Aplicado.** Sin purga: el trigger de auditoría prohíbe DELETE. Las filas de
`comercial.hada_interacciones` no guardan texto del cliente ni de Hada, nombres
ni IP: solo usuario, hora, tokens, costo y códigos.
**A confirmar.** Si hace falta un plazo, requiere una excepción explícita al
trigger genérico.

### D-hada-4 · Cómo entra el borrador de Hada — provisoria 2026-11-13

**Aplicado.** El borrador se suma al carrito (no lo reemplaza) y se confirma con
el «Deslizá para enviar» de siempre. «2 cajas» de un producto sin grupo de
cajas genera una pregunta, nunca una conversión a unidades. Un destino de la
app se ofrece como botón: nada que diga el modelo dispara una acción.

### D-hada-5 · Reintento con la misma clave y otro contenido — abierta 2026-11-14

**Pregunta.** Si se pierde la respuesta del envío y el cliente cambia el
carrito (o cancela ese pedido) y reenvía con la misma clave, vuelve el pedido
anterior y la pantalla dice «¡Pedido enviado!». El cliente ve el pedido real en
«Mis pedidos».
**A confirmar con Ventas.** Si alcanza así, o si el portal debe renovar la
clave cuando cambia el carrito después de un envío fallido.

### D-factura-x-1 · La factura X es lo que salió de verdad — decidida 2026-11-18

**Decidido por el codirector técnico.** La factura X de un pedido de venta es
la fuente verdadera de lo que salió del depósito. Un rol nuevo, DESPACHO
(primera cuenta: Johana Ponce), la carga asociada al pedido: el stock baja por
lo facturado, lo reservado que no salió vuelve a quedar libre y el pedido queda
entregado. Si Ventas ya había marcado «Despachado», la factura corrige contra
lo que salió (lo de más baja, lo de menos vuelve). El stock que ve Ventas al
reservar es orientativo: el real baja solo con la factura X o con
«Despachado», que DESPACHO también puede marcar.
**Stock negativo.** Si la factura dice que salió más de lo que el sistema tiene,
descuenta igual y el SKU queda en negativo; DESPACHO carga el conteo real de
esos SKU y queda registrado como conteo (`CONTEO_PT`).
**PDF.** Se lee en el navegador y no se guarda: el respaldo está en otro lado.
Se guardan los renglones de la factura (`comercial.facturas_x_renglones`).
**Implementado en** `20261118180000` y `20261118180100`.
**A confirmar con la DT titular (RN-51/RN-52).** Lo facturado sale primero de
lotes despachables; si no alcanza, el excedente sale sin lote y el motivo lo
marca («sin stock en el sistema, queda para contar»). Eso registra una venta
sin trazabilidad de lote. Lo decidió el codirector técnico; como toca una regla
regulada, conviene que la Dirección Técnica titular lo valide. Ventas y
Administración también pueden cargar facturas X: siguen haciendo todo lo que
hacían.

### D-factura-sin-pedido-1 · Factura Mayorista sin pedido — adoptada 2026-12-23

**Pedido del codirector técnico.** En «Cargar factura», con el canal Mayorista,
el selector de pedido ofrece «Sin pedido (solo descuenta stock)». La factura
baja lo facturado del depósito que dice la factura o, si no lo dice, de Berna,
igual que las de Educadores y Minorista. No libera reservas ni marca ningún
pedido como despachado. Un pedido sigue implicando Mayorista
(`facturas_x_mayorista_con_pedido`). Se anula y se actualiza como las demás.
**Dónde está.** `20261223120000_comercial_factura_mayorista_sin_pedido.sql`,
`CargarFacturaX.tsx`.

### D-factura-x-app-1 · La app emite las facturas X — adoptada 2026-12-23

**Pedido del codirector técnico.** En Despacho se emite la factura X sin salir
de la app, con pedido (propone lo que falta facturar; no más de lo pedido; el
pedido queda despachado) o sin pedido (canal, cliente, productos con precio y
bonificación; baja de Berna). Se numera 00101-0000000N, no va a ARCA y dice
«Documento no válido como factura». La electrónica de un pedido de venta toma
las cantidades que se eligen al emitir y, autorizada en producción, baja el
stock una sola vez; la nota de crédito lo devuelve. Pueden Despacho, Ventas,
Administración, Gerencia de Producción y Gerencia (que además carga y anula).
**Límite.** Una X cargada por PDF después de una factura electrónica del mismo
pedido sí baja stock de nuevo.
Con una X vigente, la electrónica lleva esas mismas cantidades; con una
electrónica en curso o sin descontar, no se emite una X (`20261223190000`).
**Dónde está.** `20261223180000_comercial_emitir_factura_x.sql`,
`EmitirFactura.tsx` (un solo botón para A, B y X), `FacturaArca.tsx`,
`probar_emitir_factura_x.mjs`.

### D-factura-x-impresa-1 · La X impresa como la de Holistor — adoptada 2026-12-28

**Pedido del codirector técnico.** La X que emite la app sale como la de
Holistor: datos fiscales debajo del logo, datos del cliente, depósito del que
salió y la bonificación general al pie, separada de la de cada producto (caja
cerrada o precio especial).
**Cómo.** `facturas_x_renglones` sigue guardando el precio final exacto, del que
salen las notas de crédito. Lo que se imprime se guarda aparte al emitir
(`renglones_impresos`, `bonificacion_general_pct`, `emisor_datos` en
`facturas_x_emitidas`). La general es la diferencia entre el subtotal y el total,
que absorbe el redondeo a pesos del pedido. Una caja mixta facturada entera va
en dos renglones; en parte, en uno con el promedio. Sin pedido se escribe la
«Bonificación general %».
**Descuentos (2026-12-29, pedido de Johanna).** Con pedido, al emitir se propone
el descuento del pedido y se pueden cambiar el general y el de cada producto
(`20261229090000`). El pedido no se modifica; la diferencia queda en la factura,
con quién la emitió. La A o B sigue con los precios del pedido.
**Emisor.** El mismo CUIT que en Holistor, cargado en `configuracion_fiscal` sin
activar. Sigue diciendo «Documento no válido como factura».
**Límite.** El padrón no tiene número de cliente ni teléfono: no se imprimen. Las
A y B no cambian.
**Dónde está.** `20261228150000`, `20261228160000`, `PaginaFacturaXImprimir.tsx`,
`facturaXImpresa.ts`, `probar_emitir_factura_x.mjs`.

### D-factura-concepto-1 · Athene factura por concepto, y la fecha se elige — adoptada 2026-12-29

**Pedido de Administración.** En las A y B de Athene la hoja lleva un solo
concepto, «PRODUCTOS DE BELLEZA PARA UÑAS», y se elige la fecha.
**Cómo.** El concepto es solo de impresión (`facturas.concepto_impreso`, lo pone
la base según el CUIT del emisor; las notas toman el de su factura).
`factura_renglones` sigue guardando los productos y cantidades reales: de ahí
salen la baja de stock, las notas y los reportes. A ARCA no viajan renglones, ni
antes ni ahora. El importe no se escribe: es el total de las cantidades elegidas
a los precios del pedido.
**Fecha.** Con cualquier emisor: de hoy a 5 días atrás, y nunca anterior a la
última autorizada o en curso del mismo emisor, punto de venta y comprobante.
**Nota por importe.** Un ajuste de precio o una nota de débito conserva su propio
concepto («Flete», «Intereses»…).
**A confirmar con el estudio contable.** La RG 1415 pide describir los bienes
vendidos: un concepto genérico podría observarse.
**Dónde está.** `20261229110000_comercial_factura_concepto_athene.sql`,
`FacturaArca.tsx`, `FacturaImpresa.tsx`, `probar_factura_concepto.mjs`.

### D-factura-x-2 · Tres salidas de Berna y «Despachado» sin stock — decidida 2026-11-18

**Decidido por el codirector técnico.** De Berna (Casiopea) hay una entrada (lo
que manda la fábrica) y tres salidas: Mayorista (factura X con su pedido),
Educadores (factura J) y Minorista (factura C, B electrónica o X de mostrador).
Las facturas son la única fuente que da de baja el stock real. Las cargan
indistintamente Despacho (Johana), Ventas (Mati), Administración (Diego) y, desde el 2026-11-24, Gerencia de Producción (Naza).
Educadores y Minorista no tienen pedido y bajan del stock de Berna.
«Despachado» deja de mover stock: cierra el pedido y libera lo reservado; la
factura X que llegue después baja todo lo facturado.
**Comprobante único** por emisor, letra y número (Virginia Arleo y Athene del
Plata pueden repetir número).
**Fuera de alcance.** Calle 5 sigue con su armado y despacho propios
(`despachar_pedido`), que mueven stock como antes.
**Implementado en** `20261124103700`.

### D-rectificar-etapa-1 · Rectificar una etapa controlada — decidida 2026-11-20

**Decidido por el codirector técnico.** Una etapa ya controlada de una orden no
se edita (invariante 1). Si se registró mal, se rectifica: un registro nuevo en
`gmp.op_etapas_rectificaciones` que apunta al original, con los datos
anteriores, los nuevos, el motivo, quién y cuándo. Vale la última. La
liberación lee los datos vigentes. El control de producto terminado lo
rectifica Calidad o Dirección Técnica; el resto, Dirección Técnica. El granel
no: se corrige con un nuevo registro de análisis R.50.10.1. Liberada,
rechazada o anulada la orden, ya no se rectifica. El batch record muestra la
rectificación junto a las firmas.
**Caso que lo originó.** OP-2026-0028: el control de producto terminado quedó
«no aplica» por error y la DT no podía liberar el lote.
**Implementado en** `20261120121700`.

### D-factura-x-3 · «Despachado» puede bajar stock como ajuste — decidida 2026-11-24

**Decidido por el codirector técnico.** Por las dudas, al marcar «Despachado»
se puede tildar «Bajar también el stock (ajuste de stock)»: baja lo reservado
como antes de D-factura-x-2. Sin tildar, solo cierra el pedido. Si después se
carga la factura X, corrige contra lo que ya salió y no descuenta dos veces.
**Implementado en** `20261124141900`.

## Rama factura-decide-deposito (número definitivo al integrar en main)

### D-factura-decide-deposito-1 · La factura decide de qué depósito se descuenta — adoptada 2026-12-17

Pedido del usuario: el «Depósito: N» que trae el PDF de Holistor manda sobre
el depósito del pedido y sobre Berna (Educadores y Minorista). Equivalencias
dadas por el usuario: **6 Berna, 7 Calle 5, 3 fábrica (PTF)**, en
`comercial.depositos_holistor`. Un número que no está en la tabla rechaza la
carga; un PDF sin «Depósito:» sigue como antes. Lo ya cargado no se toca.
**Implementado en** `20261217120000`.

## Rama factura-repetida-diferencias (número definitivo al integrar en main)

### D-factura-repetida-diferencias-1 · Factura modificada: mostrar qué cambia — adoptada 2026-12-17

Pedido del usuario (Diego): con el mismo comprobante y otro PDF, el cartel
«ya está cargada» se leía como repetida y se ignoraba, y el stock quedaba con
las cantidades viejas (X 00100-00005862 y 00100-00005886 sin monómero). Ahora
muestra qué cambia por código (cargado / este PDF), «Actualizar» es la acción
principal e «Ignorar» pide un segundo toque. **Implementado en**
`20261217150000` (`comercial.renglones_factura_cargada`) y `CargarFacturaX.tsx`.

### D-facturacion-emisores-1 · Facturar ventas sin pedido (minorista y educadores) · PROPUESTA

**Contexto.** `comercial.facturas` exige un pedido. Minoristas y educadores no lo
tienen: hoy se cargan a mano con `cargar_factura_venta`, que crea la
`facturas_x` y baja el stock. Pedido del 2026-12-16: proponer antes de
implementar.

**Propuesta: la venta cargada en `facturas_x` es el origen.**

1. La venta se sigue cargando como hoy. Esa carga **es la única que mueve
   stock**. La factura electrónica no genera ningún movimiento, así que no hay
   forma de descontar dos veces.
2. `comercial.facturas` suma `factura_x_id`, y cada factura sale de un pedido o de
   una venta, nunca de los dos. Un índice impide dos facturas vigentes de la misma
   venta.
3. Botón «Emitir factura electrónica» en la venta cargada: se elige «A nombre de»,
   los renglones y precios salen de la venta y el canal es el suyo.
4. La X o J cargada queda como respaldo interno de la salida. Una **B o C cargada
   que ya fue emitida en ARCA por otro sistema no se puede volver a emitir**: el
   botón no aparece.
5. Anular la factura electrónica (nota de crédito) no devuelve stock. Si la
   mercadería vuelve, se anula la venta cargada, como hoy.
6. Tienda Nube: una venta por orden y una Factura C por venta a nombre de
   Nazarena, a consumidor final. Al principio se cargan a mano; importarlas de
   Tienda Nube sería otro pedido.

**Preguntas.**

1. Una venta X ya emitida en mostrador, ¿se puede facturar electrónicamente
   después, o la factura tiene que salir en el momento?
2. Para una venta que arranca en la app sin PDF, ¿alcanza con una carga manual de
   renglones?
3. ¿Desde qué importe hay que identificar al consumidor final? Lo confirma el
   estudio contable.

**Decide.** Administración, con el estudio contable.

### D-facturacion-iva-total-1 · Qué cantidades factura un pedido de venta y qué mueve el stock

**Contexto.** `preparar_factura` factura lo despachado de un pedido de venta:
las salidas de stock registradas contra el pedido. Desde el 2026-11-24
«Despachado» ya no mueve stock (lo baja la factura X cargada, D-factura-x-2), así
que esas salidas casi no existen: al 2026-12-17, 1 de 65 pedidos de venta la
tiene. Los otros 64 responden «todavía no salió nada» al emitir.
**Opciones.**

1. **La factura electrónica reemplaza a la de Holistor**: factura lo pedido (con
   las cantidades a la vista para corregir lo que no salió) y, al autorizarse,
   baja el stock del depósito del pedido, como hoy la X. Es la recomendada: queda
   una sola carga. Si el pedido ya tiene una factura X cargada, no vuelve a bajar.
2. **La X se sigue cargando** y la electrónica copia sus cantidades, sin tocar
   stock. Es menos cambio, pero obliga a cargar dos comprobantes por venta.

**Mientras tanto.** Los pedidos de venta no se facturan desde la app.
**Decide.** Administración.

**Resuelta (2026-12-23), por el codirector técnico: opción 1.** Implementada en
`20261223180000`. Ver D-factura-x-app-1.

### D-nc-factura-holistor-1 · Dónde resta la nota de crédito sobre una factura de Holistor

**Contexto.** La factura original no está en la app, así que su nota de crédito
corrige algo que los reportes nunca sumaron.
**Criterio aplicado (2026-12-17), a confirmar.**

- **Resta** en IVA ventas, ventas del mes y resultado mensual: es un comprobante
  emitido en el mes.
- **No resta** en ventas por producto ni en el resultado de gestión (no tiene
  renglones), en el tope del monotributo.
- **En la cuenta corriente del cliente** no restaba. Desde D-notas-y-saldos-1
  resta si la factura es anterior al saldo inicial o está cargada en la app.

**Límites.** La app no ve las notas de crédito que ya se hayan hecho en Holistor
sobre la misma factura: la pantalla pide revisarlo. Una nota parcial sobre una
factura con más de una alícuota de IVA, o con importes exentos o percepciones, se
hace en Holistor.
**Decide.** Administración, con el estudio contable.

### D-notas-y-saldos-1 · Notas de crédito y débito, y cuentas con saldo inicial — adoptada 2026-12-24

**Contexto.** La app solo anulaba facturas enteras; la cuenta corriente no veía
las facturas X ni lo que se debía de antes. Decidido por el usuario el 2026-12-24.

**Decidido.**

- Lo que se debe por facturas X va separado de las A/B, con un total, sin contar
  dos veces la misma venta.
- Nota de crédito por una parte: mercadería útil (vuelve al stock), fallada (no
  vuelve) o ajuste de precio.
- Nota de débito: intereses, diferencia de precio, cheque rechazado o gastos, flete.
- Las cuentas de clientes y proveedores arrancan de un saldo inicial por empresa
  (la empresa «Prueba» de Holistor es la X). El saldo se desagrega al tocarlo.
- Cada comprobante de compra, pago y cobro dice de qué empresa es: Nail Show,
  Athene o Virginia (X). La cuenta se ve con una columna por empresa; lo que se
  debe y lo que hay a favor van aparte, sin negativos ni compensar empresas.
  Un pago o cobro no cancela comprobantes de otra empresa (`20261224170000`).
- Ven las cuentas de clientes Administración, Gerencia, Ventas y Gerencia de
  Producción (esta última, solo lectura).
- Se concilia por empresa, con clientes y con proveedores. Con clientes lo hace solo
  Administración (pedido del 2026-12-28, `20261228120000`); con proveedores,
  Administración y Gerencia, como antes.

**Criterios aplicados, a confirmar por Administración.**

- El saldo inicial es «al empezar el día»: lo de esa fecha en adelante suma y lo
  anterior no, aunque se cargue después.
- Sin saldo inicial, cuentan los comprobantes desde el 2026-12-24.
- El accesorio de una nota de débito lleva el IVA de la factura. Una nota por
  importe exige que la factura tenga una sola alícuota.
- Las X de «Cliente ocasional» no van a ninguna cuenta.
- La mercadería de un lote hoy bloqueado no vuelve a la venta (RN-51, RN-52): se
  hace como fallada. La que vuelve entra sin lote, como en las notas cargadas.
- Una devolución fallada resta unidades y costo en ventas por producto, aunque la
  mercadería se perdió: el resultado de gestión no muestra esa pérdida.
- No hay nota de débito sobre facturas de Holistor.

**Datos.** Los saldos de clientes y proveedores no van en migraciones: el
repositorio es público. Se cargan con `comercial.cargar_saldo_inicial`.
Migración `20261224150000`.

### D-avisos-stock-1 · Avisos de poco stock en Berna — adoptada 2026-12-29

**Contexto.** Pedido del 2026-12-29: una campanita que guarde los avisos de «quedan
pocas unidades en el depósito de Casiopea», para mandar de fábrica o producir, por
lo menos de los productos con más movimiento.

**Decidido.**

- Los ven Ventas, Gerencia de Producción y Despacho; cada uno marca lo que leyó.
- Un aviso abierto por producto y depósito. Se cierra solo y no se edita ni se borra.
- Sin tarea programada (D-47): lo revisa la sesión de quien entra, al abrir la app y
  cada 15 minutos.

**Criterios aplicados, a confirmar por Ventas.** Están juntos en
`comercial.actualizar_avisos_stock`:

- Se miran los 30 productos propios que más salieron por venta de Berna en 60 días.
- Avisa si lo libre (sin lo reservado ni lo retenido) alcanza para menos de 15 días;
  se cierra al llegar a 20, o si el producto deja de estar entre los 30.
- La venta se cuenta neta de las devoluciones con documento. Las devoluciones sin
  documento no se restan: son cargas de stock a mano y taparían la venta.
- Si no hay en fábrica, el aviso dice «producir»; en lo de reventa, «comprar».

Migración `20261229100000`.

### D-ajustes-proveedores-1 · Ajustes y resumen bancario de proveedores — a confirmar por Administración

**Contexto.** Pedido del 2026-12-29: tres opciones que Administración usaba en
Holistor. «Ajuste acreedor, ajusta las órdenes de pago; ajuste deudor, ajusta las
facturas de compras; resumen bancario es donde cargamos el gasto de mantenimiento de
la tarjeta corporativa y sus impuestos».

**Interpretación aplicada, a confirmar.**

- Ajuste acreedor: sube lo que le debemos (haber del pasivo). Se pagó de menos, o no
  se pagó. Como mucho, el importe del pago que corrige.
- Ajuste deudor: baja lo que le debemos (debe del pasivo). La factura estaba de más.
  Como mucho, lo que queda de la factura sin sus notas de crédito. Baja también lo
  pendiente y lo vencido de esa factura.
- No mueven caja, stock ni IVA. Decir qué corrigen es opcional. Los cargan
  Administración y Gerencia; se anulan con motivo.
- El pago o el comprobante con un ajuste vigente no se anula: primero el ajuste. El
  ajuste no puede ser anterior a lo que corrige.
- Una nota de crédito sobre una factura con ajuste solo entra por lo que queda.
- El resumen es un comprobante de compra del banco. Su IVA suma al crédito fiscal
  como el de una factura A, y el resto entra en compras del mes. El IVA de cada
  renglón puede diferir hasta $ 1 de su alícuota.
- El resumen y su PDF los leen solo Administración, Gerencia y Administrador del
  sistema. Gerencia de Producción no lo anula.

**Queda abierto.**

- Si el proveedor manda después la nota de crédito de lo mismo que se ajustó y entra
  en lo que queda de la factura, la base no puede saber que es la misma corrección:
  hay que anular el ajuste.
- El ajuste acreedor no reabre la factura que ese pago había cancelado: la deuda sube,
  pero sin vencimiento, y el pago que la salde queda a cuenta.
- Las percepciones de IVA e Ingresos Brutos se guardan en su renglón y suman a
  «otros», como en las facturas. No se descuentan de la posición de IVA.
- Los intereses arrancan sin IVA: si el resumen se lo cobra, se elige la alícuota.
- El IVA de un resumen de Virginia (X) suma al crédito fiscal igual que hoy una
  factura A cargada en X: el informe de IVA no separa empresas.
- Si el resumen alcanza para tomar el crédito fiscal lo define el contador.
- Los consumos se cargan con la factura de cada proveedor. Falta definir cómo se
  registra el pago al banco de esos consumos, para que no queden dos veces.

Migraciones `20261229140000` y `20261229150000`.

### D-deuda-por-x-1 · Qué hace cada comprobante de venta — adoptada 2026-12-29

**Pedido.** La factura X aumenta la deuda y baja el stock; la A y la B bajan la deuda
y no mueven stock; un «Recibo» nuevo solo baja la deuda, sin PDF.

**Decidido.**

- Vale para la A o B de un pedido de venta y para la A o B cargada desde un PDF. La
  pone la base en `es_pago`; las notas siguen a su factura.
- Lo ya cargado queda como estaba, y corregir una factura vieja no la cambia de regla.
- El pedido nombra solo la A y la B: una C o una J cargada sigue bajando stock.
- La deuda la hace la X, así que A, B y recibo bajan la cuenta X del cliente.
- Una nota de crédito sobre una A o B devuelve la deuda. Si vuelve mercadería, la nota
  se hace sobre la X.
- El recibo es un cobro sin cuenta de Tesorería, atado al pedido. Se anula, no se borra.
- La A o B lleva productos del pedido, hasta lo pedido.

**No se hace.** Armar la A o B con productos que el cliente no compró, ajustando
cantidades y bonificaciones para llegar a lo que pagó: el comprobante informado a ARCA
no describiría la operación.

**A confirmar.** Una B de mostrador ya no baja el stock: esa venta necesita su X. Con el
estudio contable, si un pago sin entrega puede facturarse como «Anticipo a cuenta».

Migración `20261229130000`.

## Rama reemplazos-factura (número definitivo al integrar en main)

### D-cambio-cliente-1 · Cambiar productos con el OK del cliente antes de la A o B — adoptada 2026-12-29

**Pedido del codirector técnico.** ARCA no permite a Nail Show SRL facturar todos los
productos (todos tienen registro ante ANMAT). Cuando el pedido lleva otros, se le ofrece
al cliente mercadería habilitada por el mismo importe, y la A o B sale recién cuando acepta.

**Decidido.**

- Nail Show factura 95, 99, 102, 103, 370, 391 y 393; la lista se cambia en Facturas,
  «Emisores». Una empresa sin lista (Athene) factura todo.
- La app sugiere: lo habilitado del pedido queda igual y el resto se cubre con stock, a
  precio de lista con el descuento del pedido y hasta un 10 % más por producto. Se puede
  corregir a mano; el total es siempre el del pedido.
- «Rechazado por el cliente» trae otra combinación. «Confirmado por el cliente» queda con
  quién y cuándo, y habilita la factura.
- **Lo confirmado es lo que se entrega**: de ahí salen la X, la baja de stock, las reservas
  y los pendientes de despacho. `pedido_renglones` no cambia y sirve para la demanda.
- Si la X ya salió con otros productos, la A o B de cualquier empresa lleva lo que dice la X. Si la X entregó algo no habilitado, no
  se puede cambiar en la factura.
- La X de un pedido acepta agregar, quitar y regalar productos (100 % de bonificación). El
  stock baja por lo que dice la X.
- Si la A o B dice más de lo que salió, el pedido avisa y ofrece la nota de crédito «Se
  facturó y no se entregó» (sin stock). Si salió algo que no está facturado: «Corregir».

**Límite.** Sigue en pie D-deuda-por-x-1: la A o B no lleva productos que el cliente no
recibe. La vista de Calle 5 (`v_calle5`) sigue midiendo la demanda por lo pedido.
**A confirmar con el estudio contable.** Por qué ARCA limita los productos de Nail Show
(¿actividad declarada en el padrón?) y si se puede ampliar.

Migración `20261229170000`, `sugerirCambio.ts`, `CambioProductos.tsx`,
`probar_cambio_cliente.mjs`.

## Rama concepto-importe (número definitivo al integrar en main)

### D-factura-por-importe-1 · La A o B de Athene va por lo que pagó el cliente — adoptada 2026-12-29

**Pedido del codirector técnico.** La factura de Athene lleva un solo concepto, así que no
tiene sentido elegir productos: se escribe el importe del pago.

- Sin renglones de producto (`facturas.por_importe`). IVA 21 % incluido en el importe.
- Puede haber una por cada pago del pedido, además de la de productos de otra empresa. Si
  la suma pasa el total del pedido, la pantalla avisa y no frena.
- Dos por el mismo importe en un pedido, solo confirmando que son dos pagos.
- No entra en la comparación con lo entregado, porque no dice productos.
- **Pendiente.** `v_ventas_producto_mes` (y con ella `v_resultado_gestion`) suma los
  renglones de las A y B y no lee la X: desde D-deuda-por-x-1 la venta es la X, así que hay
  que pasarla a la X. Las que van por importe no figuran ahí.
- Se corrige anulando o con nota de crédito por importe.

Reemplaza, para Athene, la parte de D-factura-concepto-1 que guardaba los productos.
**A confirmar con el estudio contable.** El mismo punto de D-deuda-por-x-1: si un pago sin
entrega se factura con ese concepto o como «Anticipo a cuenta».

### D-recibo-fuera-del-saldo-1 · Recibo anterior al saldo inicial — adoptada 2026-12-29

Los saldos iniciales son al 24/12/2026 y hay pagos anteriores que no los tenían
descontados. El recibo se carga con su fecha real solo si quien lo carga confirma que el
saldo no lo tenía (`cobros_cliente.fuera_del_saldo`): el saldo inicial no se toca y queda
quién lo confirmó. El riesgo es bajar dos veces el mismo pago. Si después se carga otro
saldo inicial, el recibo deja de restar: ese saldo ya lo incluye.

Migración `20261229180000`.

## Rama cargar-comprobante (número definitivo al integrar en main)

### D-comprobante-pago-1 · El comprobante de pago se lee solo y lo verifica una persona — adoptada 2026-12-29

**Pedido del codirector técnico.** En Despacho se adjunta la captura, el PDF o la foto con que
pagó el cliente y el sistema prepara el documento que corresponde a la cuenta donde entró:

| Entró en                           | Se hace                                  |
| ---------------------------------- | ---------------------------------------- |
| Athene del Plata                   | Factura A o B por concepto y por importe |
| Nail Show                          | Factura A o B con productos habilitados  |
| Rusvel (la vieja) o Abundemio Cash | Pago Fácil: recibo                       |

- La letra la decide la base según el cliente (RN-57): a un consumidor final le toca B.
- Nada se emite solo. Primero se verifican los datos y después se confirma la factura o el recibo.
- El cliente lo elige la persona: quien pagó puede ser otro. Se sugiere por un pago anterior
  desde esa cuenta, por documento o por nombre.
- El pago va contra un pedido del cliente, como la factura y el recibo.
- En Nail Show los productos no se eligen para llegar al importe: si no da justo, se avisa.
- El archivo no se guarda dos veces. Otro archivo con el mismo número de operación, o un pago
  igual del cliente, pide confirmar que no está cargado.
- Una foto de más de 3 MB se achica antes de guardarla: lo que se archiva es esa copia.
- Anulada la factura o el recibo, el mismo comprobante se puede volver a usar. El vínculo
  anterior queda en `core.auditoria`.
- La imagen la lee Claude (Anthropic) desde la Edge Function `leer-comprobante`. Si falla, los
  datos se cargan a mano. Modelo: `claude-opus-5-6`; se cambia con `COMPROBANTES_MODELO`.

Migración `20261229190000`. Pruebas: `probar_comprobante_pago.mjs` y `comprobante_pago.test.ts`.

## Rama pago-libre-30-12 (número definitivo al integrar en main)

### D-pago-sin-pedido-1 · Facturar o recibir un pago que no es de un pedido — adoptada 2026-12-30

**Pedido del codirector técnico.** Los mayoristas pagan de más o antes de pedir. Quedan las dos
formas: el pago de un pedido (como hasta ahora) y el pago a la cuenta del cliente.

- **Athene**: factura A o B por el importe, con el concepto de siempre.
- **Nail Show**: concepto «ANTICIPO A CUENTA DE MERCADERÍA», y solo si el cliente no debe nada.
  Con deuda, el pago es de mercadería ya entregada: decir «anticipo» sería falso. Va la factura
  del pedido, o un recibo.
- **Recibo**: a la cuenta del cliente. Todos los recibos se numeran (`00102-…`) y salen en PDF,
  como comprobante del cliente; guardan los datos del cliente y de quien emite ese día.
- **Consumidor final (descuenta stock)**, en Athene: salen la X, que baja el stock, y la factura
  por el mismo total. La X va primero: si ARCA rechaza, se reintenta solo la factura.
- La X, con o sin pedido, elige Fábrica, Berna o Calle 5.

**A confirmar con el estudio contable.** El texto del anticipo de Nail Show, y que al facturar
después ese pedido se descuente lo ya facturado como anticipo.

Migración `20261230100000`. Prueba: `probar_pago_sin_pedido.mjs`.

## Rama consumidor-final (número definitivo al integrar en main)

### D-consumidor-final-1 · Consumidor final paga en el momento — adoptada 2026-12-30

**Pedido del codirector técnico.** El consumidor final paga en el momento y no siempre es un
cliente mayorista: no debe subir ni bajar ninguna deuda.

- La X (con o sin pedido) tiene la casilla «Consumidor final: paga en el momento»: baja el stock y
  no suma deuda. Sin pedido, el cliente puede quedar vacío.
- En Athene, con «Consumidor final (descuenta stock)», ni la X ni la factura tocan la cuenta.
- Si la X ya estaba hecha, sin pedido se marca «La X ya está hecha: falta solo la factura».
- Si el pedido salió entero como consumidor final, su factura A o B no baja deuda y no lleva
  recibo. Las notas de crédito o débito siguen a su factura.
- Un pedido va entero a la cuenta o entero a consumidor final: con ventas o pagos ya cargados de
  un lado no se pasa al otro, y al corregir la X se conserva.
- Toda factura elige el depósito (Fábrica, Berna o Calle 5) y lo lleva impreso; en un pedido viene
  el suyo. La X baja el stock de ahí, y lo reservado en otro queda libre. En la A o B es informativo
  (`facturas.deposito_id`): el stock lo baja la X.

Migración `20261230150000`. Pruebas: `probar_pago_sin_pedido.mjs` y `probar_factura_concepto.mjs`.

### D-nailshow-importe-1 · Nail Show factura lo que pagó el cliente — adoptada 2026-12-30

**Pedido del codirector técnico.** Desde «Cargar comprobante», la factura de Nail Show sale por el
pago y no por el total del pedido.

- Concepto «PAGO A CUENTA DE MERCADERÍA, PEDIDO V-…». Si pagó justo el total, sale con los
  productos. Puede haber una por cada pago.
- Los productos del pedido tienen que estar habilitados para Nail Show, como antes.
- Después de facturar así, lo que falta del pedido también va por importe.

**A confirmar con el estudio contable.** El texto del concepto, y que Nail Show facture por importe
sin detallar productos.

Migración `20261230150000`. Pruebas: `probar_pago_sin_pedido.mjs` y `probar_factura_concepto.mjs`.

### D-tipo-de-cobro-1 · El recibo dice cómo se cobró — adoptada 2026-12-30

**Pedido del codirector técnico.** Al hacer un recibo hay que elegir el tipo de cobro, que sale
impreso y se ve en la cuenta.

- **Transferencia**: la más común, también a Pago Fácil.
- **Depósito**: efectivo depositado en el banco en nuestra cuenta. Conviene hacerlo desde
  «Cargar comprobante», con la foto del papel.
- **Efectivo pesos**: solo pagos en efectivo.

Migración `20261230150000`. Pruebas: `probar_pago_sin_pedido.mjs` y `probar_factura_concepto.mjs`.

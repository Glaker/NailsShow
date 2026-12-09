/**
 * «Cómo solucionarlo»: dado el texto de un error (ya legible, ver mensajeError)
 * y el código de Postgres/PostgREST si lo hay, devuelve pasos cortos
 * (máx. 2 frases cada uno). Las reglas van de lo específico a lo general;
 * la primera que coincide gana. Si nada coincide, hay un fallback genérico.
 */
export type AyudaError = { pasos: string[] };

const ADMIN =
  'Mandale una captura de este mensaje al administrador de la app para que lo corrija.';
const SESION = [
  'Tu sesión venció. Recargá la página (F5) e ingresá de nuevo.',
  'Si vuelve a pasar, cerrá sesión y entrá otra vez.',
];

/** Roles que aparecen en los mensajes de permisos, para decir a quién escribirle. */
const ROLES: [RegExp, string][] = [
  [/Direcci[oó]n T[eé]cnica|\bDT\b|Control de Calidad/i, 'Dirección Técnica'],
  [/Gerencia de Producci[oó]n/i, 'Gerencia de Producción (Naza)'],
  [/Administraci[oó]n|Finanzas/i, 'Administración (Diego)'],
  [/Despacho/i, 'Despacho (Johanna)'],
  [/Ventas/i, 'Ventas (Mati)'],
  [/encargada de Calle 5|encargada de stock/i, 'la Encargada de stock'],
  [/Recepci[oó]n/i, 'Recepción'],
  [/Gerencia/i, 'Gerencia'],
];

/** A quién se nombra primero en el mensaje: «X es de Gerencia de Producción o Dirección Técnica». */
function aQuien(mensaje: string): string | null {
  let mejor: { i: number; r: string } | null = null;
  for (const [re, r] of ROLES) {
    const m = re.exec(mensaje);
    if (m && (!mejor || m.index < mejor.i)) mejor = { i: m.index, r };
  }
  return mejor?.r ?? null;
}

type Regla = { re: RegExp; pasos: string[] | ((m: string) => string[]) };

const escribirA = (m: string): string[] => [
  `Esto lo hace ${aQuien(m) ?? 'otra área'}: escribile y contale qué querías hacer.`,
  'Cuando lo haya resuelto, volvé a intentarlo. Si creés que tu rol debería poder, pedile al administrador de la app que lo revise.',
];

const REGLAS: Regla[] = [
  // Sesión y red
  {
    re: /jwt|token.*(expir|inv[aá]lid)|sin sesi[oó]n|not authenticated|refresh token/i,
    pasos: SESION,
  },
  {
    re: /failed to fetch|networkerror|load failed|network request|timed? ?out|ERR_INTERNET/i,
    pasos: [
      'Revisá que tengas internet (probá abrir otra página).',
      'Volvé a intentar en un minuto. Si sigue igual, avisale al administrador de la app.',
    ],
  },
  // Permisos por rol («Tu rol no…», «X es de Gerencia de Producción»)
  {
    re: /\btu (rol|usuario)\b|no ten[eé]s permiso|es de (Gerencia|Direcci|Administraci|Ventas|Despacho|Recepci|Control|DT|Finanzas)|lo da la encargada|solo la Direcci|^(Aprueba|Libera|Termina) |(la|lo|los) (hace|registra|carga|libera|emite|aprueba|elimina|corrige|edita|asigna|corrigen?) (quien|Gerencia|Direcci|Control|Calidad|Administraci)|(Gerencia de Producci[oó]n|Direcci[oó]n T[eé]cnica|Control de Calidad|Administraci[oó]n)\.$/i,
    pasos: escribirA,
  },
  // Faltan datos del catálogo: lo carga la persona
  {
    re: /unidad de medida|sin unidad/i,
    pasos: [
      'Entrá al catálogo de insumos y buscá el que nombra el error.',
      'Elegí su unidad de medida (kg, g, L, ml o u) y guardá. Después repetí la operación.',
      'Si no sabés cuál corresponde, preguntale a Dirección Técnica.',
    ],
  },
  {
    re: /densidad/i,
    pasos: [
      'Falta la densidad del material a esa temperatura. Pedile a Dirección Técnica que la cargue o la confirme.',
      'Cuando esté cargada, repetí la operación. Si el material ya debería tenerla, avisale al administrador de la app.',
    ],
  },
  {
    re: /envase y etiqueta|etiqueta definida|tareas pendientes de carga/i,
    pasos: [
      'Entrá a «Tareas pendientes de carga» y buscá ese producto.',
      'Elegí su envase y su etiqueta y guardá. Después volvé a intentar.',
    ],
  },
  {
    re: /vida [uú]til/i,
    pasos: [
      'Cargá la vida útil del producto en su ficha, o escribí el vencimiento a mano.',
      'Si no sabés cuánto es, preguntale a Dirección Técnica.',
    ],
  },
  {
    re: /protocolo (de an[aá]lisis|del (fabricante|proveedor))|pide protocolo/i,
    pasos: [
      'Adjuntá el protocolo de análisis del fabricante a la recepción.',
      'Si el proveedor no lo mandó, pedíselo antes de seguir.',
    ],
  },
  {
    re: /sin precio|precio tiene que ser mayor|suma \$0|sin costo/i,
    pasos: [
      'Revisá que cada producto tenga precio mayor a cero.',
      'Si falta el precio de lista, pedile a Administración que lo cargue.',
    ],
  },
  {
    re: /margen .*(debajo|m[ií]nimo)/i,
    pasos: [
      'Subí el precio hasta pasar el margen mínimo.',
      'Si querés cotizar igual, escribí en el motivo por qué se cotiza así.',
    ],
  },
  // Stock
  {
    re: /no alcanza|stock libre|no hay stock|sin stock|disponibles para este pedido|se quieren reservar/i,
    pasos: [
      'No hay stock suficiente en ese depósito. Revisá el stock por depósito para ver dónde hay.',
      'Bajá la cantidad, elegí otro depósito, o pedile a Gerencia de Producción que lo produzca o lo transfiera.',
    ],
  },
  {
    re: /no se puede (vender|disponer|consumir)|aprobado por calidad|no est[aá] aprobado en|bloquead|cuarentena|no se libera/i,
    pasos: [
      'Ese lote todavía no está liberado por Calidad, o está bloqueado.',
      'Escribile a Dirección Técnica para que lo libere o te diga qué falta. Mientras tanto, elegí otro lote.',
    ],
  },
  // Documentos y estados
  {
    re: /ya (est[aá]|fue|se) (empezad|cargad|anulad|liberad|terminad|controlad|cerrad|borrad|enviad|entreg|cargó|envió|terminó)|ya tiene (una )?factura|ya existe|ya hay |ya est[aá] cargada/i,
    pasos: [
      'Eso ya estaba hecho: actualizá la pantalla (F5) y mirá el estado actual.',
      'Si hay que cambiarlo, anulá el registro con motivo y cargá el correcto.',
    ],
  },
  {
    re: /no se (modifica|edita|borra|elimina|quita|anula|cambian?|vuelve a activar)|no cambia|ya estaba|ya se elimin|solo se (completa|corrige|carga)|se anula con|se rectifica|est[aá] cerrad|no se pisa/i,
    pasos: [
      'Un registro cerrado o firmado no se edita: queda para la auditoría.',
      'Para corregirlo usá «Anular» o «Rectificar» con el motivo, y cargá el dato correcto.',
    ],
  },
  {
    re: /no tiene (productos|renglones|componentes|cliente|nada reservado)|sin productos|le quedan productos|sin despachar|por despachar|con faltantes|no tiene nada (en stock|reservado)/i,
    pasos: [
      'Al pedido o al documento le falta contenido: agregá los productos o reservá el stock que falta.',
      'Si falta stock, pedile a Gerencia de Producción que lo produzca. Después repetí la operación.',
    ],
  },
  {
    re: /no pasa de|solo se (termina|despacha|entrega|registra|propone|anula|reserva)|se (despacha|entrega|finaliza|aprueba|reserva) (un|el) pedido|todav[ií]a no se puede|se registra primero|est[aá] (borrado|terminado|en )|no est[aá] en curso|no se factura un pedido|no es un pedido|no es un surtido|no se imputa|se imputa|nota de cr[eé]dito|cobro|pago|imputad|solo lo liberado/i,
    pasos: [
      'El documento está en otro estado y no admite esta acción ahora. Actualizá la pantalla (F5) y mirá en qué estado quedó.',
      'Si te corresponde el paso anterior, hacelo y volvé a intentar. Si no, avisale a quien lo maneja.',
    ],
  },
  {
    re: /^Ventas ya est[aá] preparando/i,
    pasos: [
      'El pedido ya se está armando, así que no se cambia desde acá.',
      'Pedile el cambio a Ventas (por WhatsApp o en persona).',
    ],
  },
  {
    re: /todav[ií]a no est[aá] aprobado|sin aprobar|espera fecha|propone fecha|fecha propuesta|no tiene fecha propuesta/i,
    pasos: [
      'El paso anterior todavía no se hizo. Fijate en qué estado está el pedido.',
      'Pedile a quien corresponda que lo apruebe o proponga la fecha, y volvé a intentar.',
    ],
  },
  {
    re: /no existe|est[aá] desactivad|est[aá] inactiv|no est[aá] activa|desconocid/i,
    pasos: [
      'Lo que elegiste ya no está disponible o fue desactivado. Actualizá la pantalla (F5) y elegí de nuevo.',
      'Si debería estar activo, escribile a Dirección Técnica o al administrador de la app.',
    ],
  },
  {
    re: /de otro (cliente|proveedor)|otro cliente|no es hermano|no es tuyo|no lleva (ese|lo que)|no es del stock|es propio|es de un cliente tercerizado|de un tercero/i,
    pasos: [
      'Mezclaste datos de distinto cliente, proveedor o producto. Revisá que todo lo elegido corresponda al mismo.',
      'Sacá lo que sobra y volvé a guardar.',
    ],
  },
  {
    re: /configuraci[oó]n fiscal|emisor|cuenta .*(activa|vinculada)|cuit|punto de venta/i,
    pasos: [
      'Falta una configuración de la facturación o de una cuenta.',
      'Escribile a Administración (Diego). Si sigue el problema, mandale una captura al administrador de la app.',
    ],
  },
  {
    re: /escrib[ií] (el |por )?(qu[eé]|motivo|por qu)|decí cu[aá]nt|cargá cu[aá]nt|^Indic[aá] |^Elegí |^Falta(n)? (el|la|los|las) |falta registrar|falta contestar|si no hay, escrib/i,
    pasos: [
      'Falta completar un dato obligatorio del formulario. Fijate en el campo que nombra el mensaje.',
      'Completalo y guardá de nuevo.',
    ],
  },
  {
    re: /suman|no suma|\bcsp\b|repetid|esper(a|aba)n? /i,
    pasos: [
      'Los números no cierran. Revisá que las cantidades o los porcentajes sumen lo que pide el mensaje.',
      'Si los datos están bien y igual falla, mandale una captura al administrador de la app.',
    ],
  },
  {
    re: /negativ|no puede ser|no es v[aá]lid|tiene que ser|entre \d+ y|mayor que cero|cero o m[aá]s|per[ií]odo va|va desde/i,
    pasos: [
      'Hay un valor fuera de rango. Revisá que las cantidades sean positivas y las fechas tengan sentido.',
      'Usá coma para los decimales. Corregí y guardá otra vez.',
    ],
  },
  // Fallos del sistema
  {
    re: /invariante|no coincide|null value|violates|syntax|does not exist|malformed|internal|no se pudo llamar|no devolvi[oó]|nace (abierta|vigente|en borrador)|la asigna la base|se emite con comercial|comercial\.\w+|no corresponde a un|no se pudo (calcular|actualizar|controlar)|mal formada/i,
    pasos: [ADMIN],
  },
];

const POR_CODIGO: Record<string, string[]> = {
  '42501': [
    'Tu rol no puede hacer esto. Pedile al administrador de la app que revise tu rol si te corresponde.',
    'Si lo hace otra área, escribile a esa persona para que lo cargue.',
  ],
  PGRST301: SESION,
  PGRST303: SESION,
  '23505': [
    'Ya existe un registro igual. Buscalo en la lista y usalo en vez de crear otro.',
    'Si necesitás uno nuevo, cambiá el número o el identificador.',
  ],
  '23503': [
    'Falta un dato relacionado, o lo que querés borrar lo usa otro registro.',
    'Actualizá la pantalla (F5), elegí el dato de nuevo y guardá.',
  ],
  '23514': [
    'Algún valor no cumple una regla de la base (rango, estado o formato).',
    'Revisá los números y las fechas. Si está todo bien, mandale una captura al administrador de la app.',
  ],
  '23502': [
    'Falta completar un dato obligatorio. Revisá los campos vacíos y guardá otra vez.',
  ],
  '22P02': [
    'Hay un valor con formato inválido (por ejemplo, texto donde va un número). Corregilo y guardá.',
  ],
  '22003': ['Un número es demasiado grande. Revisá las cantidades y las unidades.'],
  '22012': [ADMIN],
  '40001': [
    'Otra persona guardó al mismo tiempo. Actualizá la pantalla (F5) y volvé a intentar.',
  ],
  '40P01': [
    'Otra persona guardó al mismo tiempo. Esperá unos segundos y volvé a intentar.',
  ],
  '57014': [
    'La consulta tardó demasiado. Probá con menos filtros o un rango de fechas más corto.',
  ],
};

const GENERICO = [
  'Leé el mensaje: dice qué falta o qué no se puede hacer. Corregilo y volvé a intentar.',
  'Si no entendés qué falta o ya lo probaste, mandale una captura al administrador de la app.',
];

/** Siempre devuelve pasos (fallback genérico). El código manda sobre el texto salvo P0001 / sin código. */
export function comoSolucionar(mensaje: string, code?: string): AyudaError {
  const porCodigo = code ? POR_CODIGO[code] : undefined;
  if (porCodigo) return { pasos: porCodigo };
  const texto = mensaje ?? '';
  for (const r of REGLAS) {
    if (r.re.test(texto))
      return { pasos: typeof r.pasos === 'function' ? r.pasos(texto) : r.pasos };
  }
  return { pasos: GENERICO };
}

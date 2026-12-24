import {
  IconBooks,
  IconLayoutDashboard,
  IconPackages,
  IconPackage,
  IconScale,
  IconUsers,
  IconHistory,
  IconClipboardList,
  IconShoppingCart,
  IconShoppingBag,
  IconListCheck,
  IconFileInvoice,
  IconUsersGroup,
  IconBuildingFactory2,
  IconBriefcase,
  IconBuildingBank,
  IconCash,
  IconReceipt,
  IconReportAnalytics,
  IconUsers as IconClientes,
  IconTag,
  IconCalendarTime,
  IconEye,
  IconFileCertificate,
  IconRosetteDiscountCheck,
  IconCoin,
  IconChartLine,
  IconChartHistogram,
  IconCalculator,
  IconReceipt2,
  IconPresentation,
  IconChartBar,
  IconChecklist,
  IconTemperature,
  IconDownload,
  IconTruckDelivery,
  type Icon,
} from '@tabler/icons-react';
import { FINANZAS, useSesion, type Rol } from '@/features/auth/sesion';
import { useVisibilidad, type VisibilidadRow } from '@/lib/consultasVisibilidad';

export interface ItemNavegacion {
  ruta: string;
  etiqueta: string;
  /** Etiqueta corta para la barra inferior del teléfono. */
  etiquetaCorta: string;
  icono: Icon;
  /**
   * Roles que ven el ítem. `undefined` = todos los usuarios con sesión activa.
   * Espeja lo que las políticas RLS permiten: la interfaz esconde lo que la
   * base va a negar igual, para no ofrecer un camino que termina en error.
   */
  roles?: Rol[];
  /** Aparece en la barra inferior del teléfono. */
  principal?: boolean;
}

/*
 * Reparto por rol (pedido del 2026-10-01): cada uno ve lo suyo y nada más.
 * Los catálogos (productos, insumos, proveedores, depósitos) son una sola
 * sección (`/catalogos`), también en el menú del usuario. La calculadora y «qué
 * lleva cada producto» viven dentro de Fórmulas.
 */
/*
 * Los operarios no están: ven solo sus tareas de planta en el Tablero
 * (pedido del 2026-10-14). Se les puede abrir una pantalla en «Quién ve qué».
 */
const PRODUCCION: Rol[] = ['GERENCIA_PRODUCCION', 'GERENCIA'];

export const NAVEGACION: ItemNavegacion[] = [
  {
    // El contenido cambia según el rol principal (PaginaTablero). Recepción no
    // lo tiene: ve solo recepciones, stock de insumos y su catálogo
    // (pedido del 2026-10-20); PaginaTablero la manda a Recepciones.
    ruta: '/',
    etiqueta: 'Tablero',
    etiquetaCorta: 'Tablero',
    icono: IconLayoutDashboard,
    roles: [
      // Producción (las operarias) ve ahí sus tareas (D-tareas-1).
      'PRODUCCION',
      'CONTROL_CALIDAD',
      'DIRECCION_TECNICA',
      'ADMINISTRACION',
      'GERENCIA_PRODUCCION',
      'GERENCIA',
      'ENCARGADA_STOCK',
      'VENTAS',
      FINANZAS,
    ],
    principal: true,
  },
  {
    ruta: '/ventas',
    etiqueta: 'Ventas',
    etiquetaCorta: 'Ventas',
    icono: IconShoppingBag,
    roles: ['VENTAS', 'ADMINISTRACION', 'GERENCIA'],
    principal: true,
  },
  {
    ruta: '/armado',
    etiqueta: 'Pedidos a armar',
    etiquetaCorta: 'Armado',
    icono: IconPackage,
    roles: ['ENCARGADA_STOCK', 'GERENCIA'],
    principal: true,
  },
  {
    // Facturas X y despacho (D-factura-x-1, pedido del 2026-11-18).
    ruta: '/despacho',
    etiqueta: 'Despacho',
    etiquetaCorta: 'Despacho',
    icono: IconTruckDelivery,
    // Naza (Gerencia de Producción) también carga facturas (D-factura-x-2).
    roles: ['DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION'],
    principal: true,
  },
  {
    ruta: '/pedidos',
    etiqueta: 'Pedidos',
    etiquetaCorta: 'Pedidos',
    icono: IconShoppingCart,
    roles: [...PRODUCCION, 'ADMINISTRACION'],
    principal: true,
  },
  {
    // Planificación y órdenes en una sección (pedido del 2026-10-22);
    // `/ordenes` lleva a su pestaña.
    ruta: '/planificacion',
    etiqueta: 'Planificación y producción',
    etiquetaCorta: 'Producción',
    icono: IconCalendarTime,
    roles: [...PRODUCCION, 'CONTROL_CALIDAD'],
  },
  {
    ruta: '/formulas',
    etiqueta: 'Fórmulas y calculadora',
    etiquetaCorta: 'Fórmulas',
    icono: IconClipboardList,
    roles: [...PRODUCCION, 'DIRECCION_TECNICA', 'CONTROL_CALIDAD'],
  },
  {
    // Recepciones, stock de seguridad, en fábrica, Calle 5 y conteo son
    // pestañas. Ventas entra sólo a la de Calle 5.
    ruta: '/stock',
    etiqueta: 'Stock y recepciones',
    etiquetaCorta: 'Stock',
    icono: IconScale,
    roles: [
      ...PRODUCCION,
      'ADMINISTRACION',
      'DIRECCION_TECNICA',
      'CONTROL_CALIDAD',
      'VENTAS',
      'RECEPCION',
    ],
    principal: true,
  },
  {
    ruta: '/lotes',
    etiqueta: 'Lotes de insumo',
    etiquetaCorta: 'Lotes',
    icono: IconPackages,
    roles: [...PRODUCCION, 'DIRECCION_TECNICA', 'CONTROL_CALIDAD'],
    principal: true,
  },
  {
    // Para todos menos operarios (pedido del 2026-10-21: en el menú del
    // usuario no lo encontraban). Quién edita lo decide RLS.
    ruta: '/catalogos',
    etiqueta: 'Catálogos',
    etiquetaCorta: 'Catálogos',
    icono: IconBooks,
    roles: [
      'CONTROL_CALIDAD',
      'DIRECCION_TECNICA',
      'ADMINISTRACION',
      'GERENCIA_PRODUCCION',
      'GERENCIA',
      'ENCARGADA_STOCK',
      'VENTAS',
      FINANZAS,
      'RECEPCION',
    ],
  },
  {
    // Lo que la DT libera: lotes de producto terminado y su batch record.
    ruta: '/liberacion',
    etiqueta: 'Liberación de lotes',
    etiquetaCorta: 'Liberación',
    icono: IconRosetteDiscountCheck,
    roles: ['DIRECCION_TECNICA', 'CONTROL_CALIDAD', 'GERENCIA'],
  },
  {
    ruta: '/especificaciones',
    etiqueta: 'Especificaciones',
    etiquetaCorta: 'Especif.',
    icono: IconFileCertificate,
    // Gerencia de Producción ya no la ve (D-ventas-pedidos-2). La escritura en
    // la base se le quita con la migración del bloque 2.
    roles: ['DIRECCION_TECNICA', 'CONTROL_CALIDAD', 'GERENCIA'],
  },
  {
    // D-estabilidad-1: escribe la DT; Calidad y Gerencia consultan.
    ruta: '/estabilidad',
    etiqueta: 'Estabilidad acelerada',
    etiquetaCorta: 'Estabilidad',
    icono: IconTemperature,
    roles: ['DIRECCION_TECNICA', 'CONTROL_CALIDAD', 'GERENCIA'],
  },
  {
    ruta: '/tercerizados',
    etiqueta: 'Tercerizados',
    etiquetaCorta: 'Tercer.',
    icono: IconBuildingFactory2,
    roles: ['GERENCIA_PRODUCCION', 'GERENCIA'],
  },
  {
    ruta: '/compras',
    etiqueta: 'Compras pendientes',
    etiquetaCorta: 'Compras',
    icono: IconListCheck,
    roles: ['GERENCIA_PRODUCCION', 'ADMINISTRACION', 'GERENCIA'],
  },
  {
    ruta: '/facturas',
    etiqueta: 'Facturas',
    etiquetaCorta: 'Facturas',
    icono: IconFileInvoice,
    // Los mismos que emiten (ROLES_FACTURAN): Nazarena, por pedido del 2026-12-17.
    roles: ['ADMINISTRACION', 'VENTAS', 'GERENCIA', 'GERENCIA_PRODUCCION'],
  },
  {
    ruta: '/clientes',
    etiqueta: 'Clientes',
    etiquetaCorta: 'Clientes',
    icono: IconUsersGroup,
    roles: ['ADMINISTRACION', 'VENTAS', 'GERENCIA'],
  },
  {
    ruta: '/precios',
    etiqueta: 'Precios y descuentos',
    etiquetaCorta: 'Precios',
    icono: IconTag,
    roles: ['ADMINISTRACION', 'VENTAS', 'GERENCIA'],
  },
  {
    // Para Administración es su Tablero; acá queda para Gerencia.
    ruta: '/administracion',
    etiqueta: 'Administración',
    etiquetaCorta: 'Admin.',
    icono: IconBriefcase,
    roles: ['GERENCIA'],
  },
  {
    ruta: '/cuentas-proveedores',
    etiqueta: 'Cuentas de proveedores',
    etiquetaCorta: 'Ctas. prov.',
    icono: IconCash,
    roles: ['ADMINISTRACION', 'GERENCIA'],
  },
  {
    ruta: '/cuentas-clientes',
    etiqueta: 'Cuentas de clientes',
    etiquetaCorta: 'Ctas. cli.',
    icono: IconClientes,
    // Mati (Ventas) la ve y cobra, como Diego (D-clientes-cc-1). Naza (Gerencia
    // de Producción) la ve (2026-12-24).
    roles: ['ADMINISTRACION', 'GERENCIA', 'VENTAS', 'GERENCIA_PRODUCCION'],
  },
  {
    ruta: '/tesoreria',
    etiqueta: 'Tesorería',
    etiquetaCorta: 'Tesorería',
    icono: IconBuildingBank,
    roles: ['ADMINISTRACION', 'GERENCIA'],
  },
  {
    // Cada área pide sus pagos.
    ruta: '/solicitudes-pago',
    etiqueta: 'Solicitudes de pago',
    etiquetaCorta: 'Pagos',
    icono: IconReceipt,
    roles: ['ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS'],
  },
  {
    // Módulo de costos (D-38): Finanzas, Gerencia, Administración y
    // Gerencia de Producción. Los operarios no ven costos.
    ruta: '/costos',
    etiqueta: 'Costos',
    etiquetaCorta: 'Costos',
    icono: IconCoin,
    roles: [FINANZAS, 'GERENCIA', 'ADMINISTRACION', 'GERENCIA_PRODUCCION'],
  },
  {
    // Resultado de gestión y punto de equilibrio (Fase 3 de costos).
    ruta: '/resultado',
    etiqueta: 'Resultado',
    etiquetaCorta: 'Resultado',
    icono: IconChartLine,
    roles: [FINANZAS, 'GERENCIA', 'ADMINISTRACION'],
  },
  {
    // Pareto ABC y herramientas de eficiencia (Fase 4 de costos).
    ruta: '/eficiencia',
    etiqueta: 'Eficiencia',
    etiquetaCorta: 'Eficiencia',
    icono: IconChartHistogram,
    roles: [FINANZAS, 'GERENCIA', 'ADMINISTRACION'],
  },
  {
    // Cotizador (Fase 5 de costos, D-52).
    ruta: '/cotizaciones',
    etiqueta: 'Cotizaciones',
    etiquetaCorta: 'Cotizar',
    icono: IconCalculator,
    roles: [FINANZAS, 'GERENCIA', 'GERENCIA_PRODUCCION', 'DIRECCION_TECNICA'],
  },
  {
    // Liquidación de sueldos por horas (Administración).
    ruta: '/recibos-sueldo',
    etiqueta: 'Recibos de sueldo',
    etiquetaCorta: 'Recibos',
    icono: IconReceipt2,
    roles: ['ADMINISTRACION'],
  },
  {
    // Vista de gerencia: pocos números, grandes (Fase 5 de costos).
    ruta: '/gerencia',
    etiqueta: 'Resumen de gerencia',
    etiquetaCorta: 'Resumen',
    icono: IconPresentation,
    roles: [FINANZAS, 'GERENCIA'],
  },
  {
    ruta: '/reportes',
    etiqueta: 'Reportes',
    etiquetaCorta: 'Reportes',
    icono: IconReportAnalytics,
    roles: ['ADMINISTRACION', 'GERENCIA'],
  },
  {
    // Productividad e informes de producción (D-tareas-1).
    ruta: '/informes',
    etiqueta: 'Informes y estadísticas',
    etiquetaCorta: 'Informes',
    icono: IconChartBar,
    roles: ['GERENCIA_PRODUCCION', 'DIRECCION_TECNICA', 'GERENCIA', FINANZAS],
  },
  {
    // Todo lo descargable, en carpetas (2026-11-06). Cada rol ve sus carpetas.
    ruta: '/descargas',
    etiqueta: 'Descargas',
    etiquetaCorta: 'Descargas',
    icono: IconDownload,
  },
  {
    // Las tareas que manda Naza, para quien no las tiene en el tablero
    // (Producción las ve al entrar) (D-tareas-1). Naza también tiene las
    // suyas, y la encargada de stock asigna desde acá (D-tareas-agustina-1).
    ruta: '/mis-tareas',
    etiqueta: 'Mis tareas',
    etiquetaCorta: 'Tareas',
    icono: IconChecklist,
    roles: ['ENCARGADA_STOCK', 'RECEPCION', 'GERENCIA_PRODUCCION'],
  },
  {
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    etiquetaCorta: 'Usuarios',
    icono: IconUsers,
    roles: ['ADMINISTRADOR_SISTEMA'],
  },
  {
    ruta: '/visibilidad',
    etiqueta: 'Quién ve qué',
    etiquetaCorta: 'Visibilidad',
    icono: IconEye,
    roles: ['ADMINISTRADOR_SISTEMA'],
  },
  {
    ruta: '/auditoria',
    etiqueta: 'Auditoría',
    etiquetaCorta: 'Auditoría',
    icono: IconHistory,
    roles: ['DIRECCION_TECNICA', 'GERENCIA', 'ADMINISTRADOR_SISTEMA'],
  },
];

/** Pestañas que también se pueden mostrar u ocultar por rol. */
export const PESTANIAS: { ruta: string; etiqueta: string; de: string; roles?: Rol[] }[] =
  [
    {
      ruta: '/stock?vista=insumos',
      etiqueta: 'Stock › Insumos (materia prima)',
      de: '/stock',
      // ENCARGADA_STOCK: Agustina mira el stock como Naza (pedido del 2026-10-29).
      roles: [...PRODUCCION, 'CONTROL_CALIDAD', 'RECEPCION', 'ENCARGADA_STOCK'],
    },
    {
      // La DT mira la recepción para aprobar calidad y cantidad.
      ruta: '/stock?vista=recepciones',
      etiqueta: 'Stock › Recepciones',
      de: '/stock',
      roles: [
        ...PRODUCCION,
        'DIRECCION_TECNICA',
        'CONTROL_CALIDAD',
        'RECEPCION',
        'ENCARGADA_STOCK',
      ],
    },
    {
      ruta: '/stock?vista=seguridad',
      etiqueta: 'Stock › Stock de seguridad',
      de: '/stock',
      roles: [...PRODUCCION, 'ENCARGADA_STOCK'],
    },
    {
      // Lo que está por debajo del punto de pedido (pedido del 2026-10-23).
      ruta: '/stock?vista=pedido',
      etiqueta: 'Stock › Punto de pedido',
      de: '/stock',
      roles: [...PRODUCCION, 'ENCARGADA_STOCK'],
    },
    {
      // Fábrica, Calle 5 y Berna (2026-10-22; antes «En fábrica» y «Calle 5»).
      ruta: '/stock?vista=depositos',
      etiqueta: 'Stock › Depósitos',
      de: '/stock',
      roles: [...PRODUCCION, 'ADMINISTRACION', 'VENTAS'],
    },
    {
      ruta: '/stock?vista=conteo',
      etiqueta: 'Stock › Conteo',
      de: '/stock',
      // Los que actualizan stock de insumos (20261110130100).
      roles: ['GERENCIA_PRODUCCION', 'GERENCIA', 'DIRECCION_TECNICA', 'ADMINISTRACION'],
    },
    {
      // Envases, tapas, cajas y bolsas ya etiquetados (D-insumos-etiquetados-1).
      ruta: '/stock?vista=etiquetados',
      etiqueta: 'Stock › Etiquetados',
      de: '/stock',
      roles: [...PRODUCCION, 'DIRECCION_TECNICA', 'ADMINISTRACION', 'ENCARGADA_STOCK'],
    },
  ];

/** Roles que se configuran (el Administrador del sistema ve todo). */
export const ROLES_CONFIGURABLES: Rol[] = [
  'PRODUCCION',
  'CONTROL_CALIDAD',
  'DIRECCION_TECNICA',
  'ADMINISTRACION',
  'GERENCIA_PRODUCCION',
  'GERENCIA',
  'ENCARGADA_STOCK',
  'VENTAS',
  FINANZAS,
  'RECEPCION',
];

/** Lo que el código dice por defecto: sin `roles`, la ven todos. */
export const visiblePorDefecto = (roles: Rol[] | undefined, rol: Rol) =>
  !roles || roles.includes(rol);

/**
 * Si un rol ve una pantalla: la excepción cargada por el administrador, o el
 * valor por defecto. Solo menú: la autoridad sobre los datos es RLS.
 */
export function veRol(
  ruta: string,
  rolesDefecto: Rol[] | undefined,
  rol: Rol,
  excepciones: VisibilidadRow[],
): boolean {
  const e = excepciones.find((x) => x.pantalla === ruta && x.rol === rol);
  return e ? e.visible : visiblePorDefecto(rolesDefecto, rol);
}

/** Si un usuario (con todos sus roles) ve una pantalla. El administrador ve todo. */
export function ve(
  ruta: string,
  rolesDefecto: Rol[] | undefined,
  roles: Rol[],
  excepciones: VisibilidadRow[],
): boolean {
  if (roles.includes('ADMINISTRADOR_SISTEMA')) return true;
  return roles.some((r) => veRol(ruta, rolesDefecto, r, excepciones));
}

export function itemsVisibles(
  roles: Rol[],
  excepciones: VisibilidadRow[] = [],
): ItemNavegacion[] {
  return NAVEGACION.filter((item) => ve(item.ruta, item.roles, roles, excepciones));
}

/** Menú del usuario con sesión, con las excepciones configuradas. */
export function useItemsVisibles(): ItemNavegacion[] {
  const { claims } = useSesion();
  const excepciones = useVisibilidad();
  return itemsVisibles(claims?.roles ?? [], excepciones.data ?? []);
}

/** Si el usuario ve una pestaña (`/stock?vista=insumos`). */
export function usePuedeVerPestania(ruta: string): boolean {
  const { claims } = useSesion();
  const excepciones = useVisibilidad();
  const p = PESTANIAS.find((x) => x.ruta === ruta);
  return ve(ruta, p?.roles, claims?.roles ?? [], excepciones.data ?? []);
}

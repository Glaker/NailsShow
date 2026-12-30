import { Navigate, Route, Routes } from 'react-router-dom';
import { PaginaTablero } from '@/features/tablero/PaginaTablero';
import { PaginaLotes } from '@/features/trazabilidad/PaginaLotes';
import { PaginaLote } from '@/features/trazabilidad/PaginaLote';
import {
  PaginaStockUnificada,
  RedirigirAStock,
} from '@/features/stock/PaginaStockUnificada';
import {
  PaginaFormulasUnificada,
  RedirigirACalculadora,
} from '@/features/produccion/PaginaFormulasUnificada';
import { PaginaLiberacion } from '@/features/produccion/PaginaLiberacion';
import { PaginaFormula } from '@/features/produccion/PaginaFormula';
import { PaginaPedidos } from '@/features/comercial/PaginaPedidos';
import { PaginaPedido } from '@/features/comercial/PaginaPedido';
import { PaginaComprasPendientes } from '@/features/comercial/PaginaComprasPendientes';
import { PaginaClientes } from '@/features/comercial/PaginaClientes';
import { PaginaFacturaImprimir } from '@/features/comercial/PaginaFacturaImprimir';
import { PaginaFacturas } from '@/features/comercial/PaginaFacturas';
import { PaginaCatalogos, RedirigirACatalogo } from '@/features/maestros/PaginaCatalogos';
import { PaginaVentas } from '@/features/ventas/PaginaVentas';
import { PaginaVenta } from '@/features/ventas/PaginaVenta';
import { PaginaArmado } from '@/features/ventas/PaginaArmado';
import { PaginaDespacho } from '@/features/despacho/PaginaDespacho';
import { PaginaReciboImprimir } from '@/features/comercial/ReciboImpreso';
import { PaginaFacturaXImprimir } from '@/features/despacho/PaginaFacturaXImprimir';
import { PaginaUsuarios } from '@/features/usuarios/PaginaUsuarios';
import { PaginaInformes } from '@/features/informes/PaginaInformes';
import { PaginaDescargas } from '@/features/descargas/PaginaDescargas';
import { PaginaTareas } from '@/features/tareas/PaginaTareas';
import { PaginaAuditoria } from '@/features/auditoria/PaginaAuditoria';
import { PaginaTercerizados } from '@/features/tercerizados/PaginaTercerizados';
import { PaginaTercero } from '@/features/tercerizados/PaginaTercero';
import { PaginaAdministracion } from '@/features/administracion/PaginaAdministracion';
import { PaginaTesoreria } from '@/features/administracion/PaginaTesoreria';
import { PaginaCuentasProveedores } from '@/features/administracion/PaginaCuentasProveedores';
import { PaginaCuentasClientes } from '@/features/administracion/PaginaCuentasClientes';
import { PaginaSolicitudesPago } from '@/features/administracion/PaginaSolicitudesPago';
import { PaginaReportes } from '@/features/administracion/PaginaReportes';
import { PaginaPrecios } from '@/features/comercial/PaginaPrecios';
import { PaginaCostos } from '@/features/costos/PaginaCostos';
import { PanelProducto } from '@/features/costos/PanelProducto';
import { PaginaResultado } from '@/features/costos/PaginaResultado';
import { PaginaEficiencia } from '@/features/costos/PaginaEficiencia';
import { PaginaRecibosSueldo } from '@/features/sueldos/PaginaRecibosSueldo';
import { ReciboSueldo } from '@/features/sueldos/ReciboSueldo';
import { PaginaCotizaciones } from '@/features/costos/PaginaCotizaciones';
import { PaginaCotizacion } from '@/features/costos/PaginaCotizacion';
import { PaginaCotizacionPdf } from '@/features/costos/PaginaCotizacionPdf';
import { PaginaGerencia } from '@/features/costos/PaginaGerencia';
import { PaginaPlanificacion } from '@/features/produccion/Planificacion';
import { PaginaVisibilidad } from '@/features/usuarios/PaginaVisibilidad';
import { PaginaOrdenes } from '@/features/produccion/PaginaOrdenes';
import { PaginaOrden } from '@/features/produccion/PaginaOrden';
import { BatchRecord } from '@/features/produccion/BatchRecord';
import { BatchRecordEjemplo } from '@/features/produccion/BatchRecordEjemplo';
import { PaginaEspecificaciones } from '@/features/produccion/PaginaEspecificaciones';
import {
  PaginaEstabilidad,
  PaginaEstudioEstabilidad,
} from '@/features/calidad/PaginaEstabilidad';

/**
 * Rutas de la aplicación.
 *
 * Sin guardas por rol: la navegación ya esconde lo que el rol no puede usar, y
 * si alguien llega por URL a una pantalla que no le corresponde, la consulta
 * vuelve vacía porque RLS la niega. Poner acá una guarda daría la impresión de
 * que la autoridad está en el cliente, y no lo está (CLAUDE.md §6).
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PaginaTablero />} />
      <Route path="/lotes" element={<PaginaLotes />} />
      <Route path="/lotes/:id" element={<PaginaLote />} />
      <Route path="/stock" element={<PaginaStockUnificada />} />
      {/* Rutas viejas: llevan a su pestaña de Stock. */}
      <Route path="/recepciones" element={<RedirigirAStock vista="recepciones" />} />
      <Route path="/conteo" element={<RedirigirAStock vista="conteo" />} />
      <Route path="/stock-seguridad" element={<RedirigirAStock vista="seguridad" />} />
      <Route path="/producto-terminado" element={<RedirigirAStock vista="fabrica" />} />
      <Route path="/calculadora-lote" element={<RedirigirACalculadora />} />
      <Route path="/liberacion" element={<PaginaLiberacion />} />
      <Route path="/liberacion/ejemplo" element={<BatchRecordEjemplo />} />
      <Route path="/ordenes" element={<PaginaOrdenes />} />
      <Route path="/ordenes/:id" element={<PaginaOrden />} />
      <Route path="/ordenes/:id/batch-record" element={<BatchRecord />} />
      <Route path="/especificaciones" element={<PaginaEspecificaciones />} />
      <Route path="/estabilidad" element={<PaginaEstabilidad />} />
      <Route path="/estabilidad/:id" element={<PaginaEstudioEstabilidad />} />
      <Route path="/nuevo-producto" element={<RedirigirACatalogo vista="nuevo" />} />
      <Route path="/formulas" element={<PaginaFormulasUnificada />} />
      <Route path="/formulas/:id" element={<PaginaFormula />} />
      <Route path="/pedidos" element={<PaginaPedidos />} />
      <Route path="/planificacion" element={<PaginaPlanificacion />} />
      <Route path="/pedidos/:id" element={<PaginaPedido />} />
      <Route path="/compras" element={<PaginaComprasPendientes />} />
      <Route path="/clientes" element={<PaginaClientes />} />
      <Route path="/precios" element={<PaginaPrecios />} />
      <Route path="/costos" element={<PaginaCostos />} />
      <Route path="/costos/producto/:id" element={<PanelProducto />} />
      <Route path="/resultado" element={<PaginaResultado />} />
      <Route path="/eficiencia" element={<PaginaEficiencia />} />
      <Route path="/cotizaciones" element={<PaginaCotizaciones />} />
      <Route path="/cotizaciones/:id" element={<PaginaCotizacion />} />
      <Route path="/cotizaciones/:id/pdf" element={<PaginaCotizacionPdf />} />
      <Route path="/recibos-sueldo" element={<PaginaRecibosSueldo />} />
      <Route path="/recibos-sueldo/:empleadoId/:mes" element={<ReciboSueldo />} />
      <Route path="/gerencia" element={<PaginaGerencia />} />
      <Route path="/facturas" element={<PaginaFacturas />} />
      <Route path="/facturas/:id/imprimir" element={<PaginaFacturaImprimir />} />
      <Route path="/recibos/:id/imprimir" element={<PaginaReciboImprimir />} />
      <Route path="/facturas-x/:id/imprimir" element={<PaginaFacturaXImprimir />} />
      <Route path="/administracion" element={<PaginaAdministracion />} />
      <Route path="/tesoreria" element={<PaginaTesoreria />} />
      <Route path="/cuentas-proveedores" element={<PaginaCuentasProveedores />} />
      <Route path="/cuentas-clientes" element={<PaginaCuentasClientes />} />
      <Route path="/solicitudes-pago" element={<PaginaSolicitudesPago />} />
      <Route path="/reportes" element={<PaginaReportes />} />
      <Route path="/tercerizados" element={<PaginaTercerizados />} />
      <Route path="/tercerizados/:id" element={<PaginaTercero />} />
      <Route path="/lista-materiales" element={<RedirigirACalculadora />} />
      <Route path="/ventas" element={<PaginaVentas />} />
      <Route path="/ventas/:id" element={<PaginaVenta />} />
      <Route path="/armado" element={<PaginaArmado />} />
      <Route path="/despacho" element={<PaginaDespacho />} />
      <Route path="/punto-venta" element={<RedirigirAStock vista="calle5" />} />
      <Route path="/catalogos" element={<PaginaCatalogos />} />
      {/* Rutas viejas de los catálogos: llevan a su pestaña. */}
      <Route path="/insumos" element={<RedirigirACatalogo vista="insumos" />} />
      <Route path="/productos" element={<RedirigirACatalogo vista="productos" />} />
      <Route path="/proveedores" element={<RedirigirACatalogo vista="proveedores" />} />
      <Route path="/depositos" element={<RedirigirACatalogo vista="depositos" />} />
      <Route path="/informes" element={<PaginaInformes />} />
      <Route path="/descargas" element={<PaginaDescargas />} />
      <Route path="/mis-tareas" element={<PaginaTareas />} />
      <Route path="/usuarios" element={<PaginaUsuarios />} />
      <Route path="/visibilidad" element={<PaginaVisibilidad />} />
      <Route path="/auditoria" element={<PaginaAuditoria />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

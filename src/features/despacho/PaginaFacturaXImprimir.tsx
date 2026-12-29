import { Link, useParams } from 'react-router-dom';
import { Alert, Anchor, Button, Group, Skeleton } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { useFacturaXParaImprimir } from '@/lib/consultasDespacho';
import { hojaFacturaX } from '@/lib/facturaXImpresa';
import {
  NOMBRE_COMPROBANTE,
  TEXTO_CONDICION,
  TEXTO_DOCUMENTO,
  formatearCuit,
  type Factura,
  type ReceptorImpreso,
} from '@/lib/consultasFacturacion';
import { textoConcepto } from '@/lib/consultasNotas';
import { importeEnLetras, repartirEnHojas } from '@/lib/facturaImpresa';
import { fecha, numero } from '@/lib/formato';

const pesos = (n: number | null) => `$ ${numero(n ?? 0, 2)}`;

const nombre = (c: string) =>
  NOMBRE_COMPROBANTE[c as Factura['comprobante']] ?? 'Factura';

/**
 * La X, o su nota de crédito o débito, que emitió la app (D-factura-x-app-1), con lo guardado al emitirla. Como la de
 * Holistor (D-factura-x-impresa-1): datos fiscales, depósito, y la bonificación general al pie, aparte de la de cada
 * producto. Es interna: sin CAE ni QR, y dice que no es válida como factura.
 */
export function PaginaFacturaXImprimir() {
  const { id } = useParams();
  const factura = useFacturaXParaImprimir(id);
  if (factura.isLoading) return <Skeleton h={600} />;
  if (factura.isError)
    return (
      <Alert color="red" variant="light" radius="md">
        No se pudo leer la factura: {mensajeError(factura.error)}
      </Alert>
    );
  const volver = (
    <Anchor component={Link} to="/despacho" size="sm">
      Volver a Despacho
    </Anchor>
  );
  const f = factura.data;
  if (!f || f.emitida.factura_id)
    return (
      <>
        {volver}
        <Alert color="estadoEnAnalisis" variant="light" radius="md" mt="md">
          No es una factura X emitida por la app.
        </Alert>
      </>
    );
  const r = f.emitida.receptor_datos as unknown as Partial<ReceptorImpreso>;
  const e = f.emisor;
  const { renglones: impresos, subtotal, general, generalPct } = hojaFacturaX(f);
  const hojas = repartirEnHojas(impresos);
  return (
    <>
      <Group justify="space-between" mb="md" className="no-imprimir">
        {volver}
        <Button
          size="md"
          leftSection={<IconPrinter size={18} />}
          onClick={() => window.print()}
        >
          Imprimir o guardar como PDF
        </Button>
      </Group>
      <div className="facturas-impresas">
        {hojas.map((renglones, i) => (
          <section key={i} className="hoja-factura">
            {f.anulada_en ? (
              <div className="factura-marca" aria-hidden="true">
                ANULADA
              </div>
            ) : null}
            <header className="factura-encabezado">
              <div className="factura-letra">
                <b>X</b>
                <span>No fiscal</span>
              </div>
              <div className="factura-emisor factura-emisor-x">
                <img src="/marca-nailshow.png" alt="Nail Show" />
                {e ? (
                  <div>
                    <h1>{e.razon_social}</h1>
                    <p>
                      {[e.domicilio, e.localidad, e.provincia].filter(Boolean).join(', ')}
                      {e.codigo_postal ? ` (CP ${e.codigo_postal})` : ''}
                    </p>
                    <p>
                      Condición IVA: <b>{TEXTO_CONDICION[e.condicion_iva]}</b>
                    </p>
                  </div>
                ) : null}
              </div>
              <div className="factura-numero">
                <h2>
                  {nombre(f.comprobante).toUpperCase()} X
                  {f.anulada_en ? ' · ANULADA' : ''}
                </h2>
                <p className="factura-nro">N° {f.numero}</p>
                <p>
                  Fecha: <b>{fecha(f.fecha)}</b>
                </p>
                {e ? (
                  <>
                    <p>CUIT: {formatearCuit(e.cuit)}</p>
                    {e.iibb ? <p>Ingresos Brutos: {formatearCuit(e.iibb)}</p> : null}
                    {e.inicio_actividades ? (
                      <p>Inicio de actividades: {fecha(e.inicio_actividades)}</p>
                    ) : null}
                  </>
                ) : null}
                <p>
                  <b>DOCUMENTO NO VÁLIDO COMO FACTURA</b>
                </p>
              </div>
            </header>
            <div className="factura-receptor">
              <p>
                <span>Cliente:</span> <b>{r.razon_social}</b>
              </p>
              {r.numero_documento && r.tipo_documento !== 'SIN_IDENTIFICAR' ? (
                <p>
                  <span>{TEXTO_DOCUMENTO[r.tipo_documento ?? 'CUIT']}:</span>{' '}
                  {r.tipo_documento === 'DNI'
                    ? numero(r.numero_documento)
                    : formatearCuit(r.numero_documento)}
                </p>
              ) : null}
              <p>
                <span>Domicilio:</span>{' '}
                {[r.domicilio, r.localidad, r.provincia].filter(Boolean).join(', ') ||
                  '—'}
              </p>
              {r.condicion_iva ? (
                <p>
                  <span>Condición IVA:</span> {TEXTO_CONDICION[r.condicion_iva]}
                </p>
              ) : null}
              <p>
                <span>Depósito:</span> <b>{f.deposito ?? '—'}</b>
              </p>
              {f.pedido ? (
                <p>
                  <span>Pedido:</span> {f.pedido.numero}
                </p>
              ) : null}
              {f.asociada ? (
                <p className="factura-asociado">
                  <span>Comprobante asociado:</span> {nombre(f.asociada.comprobante)}{' '}
                  {f.asociada.tipo} {f.asociada.numero} del {fecha(f.asociada.fecha)}.{' '}
                  <span>Motivo:</span> {f.motivo}
                </p>
              ) : (
                <p>
                  <span>Condición de venta:</span>{' '}
                  {f.emitida.condicion_venta ?? 'No indicada'}
                </p>
              )}
            </div>
            <table className="factura-renglones">
              <thead>
                <tr>
                  <th className="izq" style={{ width: '11%' }}>
                    Código
                  </th>
                  <th className="izq">Descripción</th>
                  <th style={{ width: '9%' }}>Cant.</th>
                  <th style={{ width: '9%' }}>U. medida</th>
                  <th style={{ width: '14%' }}>Precio unit.</th>
                  <th style={{ width: '9%' }}>% Bonif.</th>
                  <th style={{ width: '15%' }}>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {impresos.length === 0 ? (
                  <tr>
                    <td />
                    <td className="izq">
                      <div>{textoConcepto(f.concepto)}</div>
                    </td>
                    <td>1</td>
                    <td>unidad</td>
                    <td>{pesos(f.total)}</td>
                    <td>0 %</td>
                    <td>{pesos(f.total)}</td>
                  </tr>
                ) : null}
                {renglones.map((x, n) => (
                  <tr key={`${x.codigo}-${n}`}>
                    <td className="izq">{x.codigo}</td>
                    <td className="izq">
                      <div>{x.descripcion}</div>
                    </td>
                    <td>{numero(x.cantidad)}</td>
                    <td>unidad</td>
                    <td>{pesos(x.precio_unitario)}</td>
                    <td>{numero(x.bonificacion_pct, 2)} %</td>
                    <td>{pesos(x.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <footer className="factura-pie">
              {i === hojas.length - 1 ? (
                <div className="factura-totales">
                  <p className="factura-letras">
                    Son: {importeEnLetras(Number(f.total ?? 0))}.
                  </p>
                  <dl>
                    {f.comprobante === 'FACTURA' ? (
                      <>
                        <dt>Subtotal</dt>
                        <dd>{pesos(subtotal)}</dd>
                        <dt>Bonificación general {numero(generalPct, 2)} %</dt>
                        <dd>{general ? `- ${pesos(general)}` : pesos(0)}</dd>
                      </>
                    ) : null}
                    <dt className="grande">Total</dt>
                    <dd className="grande">{pesos(f.total)}</dd>
                  </dl>
                </div>
              ) : (
                <p>Continúa en la hoja siguiente.</p>
              )}
              <p className="factura-hoja">
                Hoja {i + 1} de {hojas.length}
              </p>
            </footer>
          </section>
        ))}
      </div>
    </>
  );
}

import { Link, useParams } from 'react-router-dom';
import { Alert, Anchor, Button, Group, Skeleton } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { nombreTipoCobro, useReciboParaImprimir } from '@/lib/consultasAdministracion';
import type { EmisorX } from '@/lib/consultasDespacho';
import {
  TEXTO_CONDICION,
  TEXTO_DOCUMENTO,
  formatearCuit,
  type ReceptorImpreso,
} from '@/lib/consultasFacturacion';
import { importeEnLetras } from '@/lib/facturaImpresa';
import { fecha, numero } from '@/lib/formato';

type Recibo = NonNullable<ReturnType<typeof useReciboParaImprimir>['data']>;

/**
 * El comprobante de pago del cliente (D-pago-sin-pedido-1). Sale con lo guardado
 * al cargarlo; los anteriores al 2026-12-30 no lo tienen y van con el cliente de hoy.
 */
export function HojaRecibo({ recibo: k }: { recibo: Recibo }) {
  const e = k.emisor_datos as unknown as EmisorX | null;
  const r = (k.receptor_datos ?? k.cliente) as unknown as Partial<ReceptorImpreso>;
  const pesos = `$ ${numero(Number(k.importe), 2)}`;
  return (
    <div className="facturas-impresas">
      <section className="hoja-factura">
        {k.anulado_en ? (
          <div className="factura-marca" aria-hidden="true">
            ANULADO
          </div>
        ) : null}
        <header className="factura-encabezado">
          <div className="factura-letra">
            <b>X</b>
            <span>No fiscal</span>
          </div>
          <div className="factura-emisor factura-emisor-x">
            <img src="/marca-nailshow.png" alt="Nail Show" />
            {e?.razon_social ? (
              <div>
                <h1>{e.razon_social}</h1>
                <p>
                  {[e.domicilio, e.localidad, e.provincia].filter(Boolean).join(', ')}
                </p>
                <p>
                  Condición IVA: <b>{TEXTO_CONDICION[e.condicion_iva]}</b>
                </p>
              </div>
            ) : null}
          </div>
          <div className="factura-numero">
            <h2>RECIBO{k.anulado_en ? ' · ANULADO' : ''}</h2>
            {k.numero_recibo ? <p className="factura-nro">N° {k.numero_recibo}</p> : null}
            <p>
              Fecha: <b>{fecha(k.fecha)}</b>
            </p>
            {e ? <p>CUIT: {formatearCuit(e.cuit)}</p> : null}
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
            {[r.domicilio, r.localidad, r.provincia].filter(Boolean).join(', ') || '—'}
          </p>
          {r.condicion_iva ? (
            <p>
              <span>Condición IVA:</span> {TEXTO_CONDICION[r.condicion_iva]}
            </p>
          ) : null}
          {nombreTipoCobro(k.medio) ? (
            <p>
              <span>Tipo de cobro:</span> <b>{nombreTipoCobro(k.medio)}</b>
            </p>
          ) : null}
        </div>
        <table className="factura-renglones">
          <thead>
            <tr>
              <th className="izq">Concepto</th>
              <th style={{ width: '25%' }}>Importe</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="izq">
                <div>
                  Recibimos su pago{' '}
                  {k.pedido ? `por el pedido ${k.pedido.numero}` : 'a cuenta'}
                  {k.observacion ? `. ${k.observacion}` : ''}
                </div>
              </td>
              <td>{pesos}</td>
            </tr>
          </tbody>
        </table>
        <footer className="factura-pie">
          <div className="factura-totales">
            <p className="factura-letras">Son: {importeEnLetras(Number(k.importe))}.</p>
            <dl>
              <dt className="grande">Total recibido</dt>
              <dd className="grande">{pesos}</dd>
            </dl>
          </div>
        </footer>
      </section>
    </div>
  );
}

/** El recibo recién cargado, a la vista sin salir de la ventana. */
export function VerRecibo({ id }: { id: string }) {
  const k = useReciboParaImprimir(id);
  return (
    <>
      {k.isLoading ? <Skeleton h={300} /> : null}
      {k.isError ? (
        <Alert color="yellow" variant="light">
          El recibo quedó cargado, pero no se pudo mostrar: {mensajeError(k.error)}
        </Alert>
      ) : null}
      {k.data ? (
        <div className="vista-comprobante">
          <HojaRecibo recibo={k.data} />
        </div>
      ) : null}
    </>
  );
}

export function PaginaReciboImprimir() {
  const { id } = useParams();
  const k = useReciboParaImprimir(id);
  if (k.isLoading) return <Skeleton h={600} />;
  if (k.isError)
    return (
      <Alert color="red" variant="light" radius="md">
        No se pudo leer el recibo: {mensajeError(k.error)}
      </Alert>
    );
  return (
    <>
      <Group justify="space-between" mb="md" className="no-imprimir">
        <Anchor component={Link} to="/despacho" size="sm">
          Volver a Despacho
        </Anchor>
        {k.data ? (
          <Button
            size="md"
            leftSection={<IconPrinter size={18} />}
            onClick={() => window.print()}
          >
            Imprimir o guardar como PDF
          </Button>
        ) : null}
      </Group>
      {k.data ? (
        <HojaRecibo recibo={k.data} />
      ) : (
        <Alert color="estadoEnAnalisis" variant="light" radius="md">
          No existe ese recibo.
        </Alert>
      )}
    </>
  );
}

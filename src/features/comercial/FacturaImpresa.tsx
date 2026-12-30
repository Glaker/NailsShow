import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  NOMBRE_COMPROBANTE,
  TEXTO_CONDICION,
  TEXTO_DOCUMENTO,
  formatearCuit,
  type FacturaParaImprimir,
} from '@/lib/consultasFacturacion';
import { importeEnLetras, repartirEnHojas, urlQrArca } from '@/lib/facturaImpresa';
import { textoConcepto } from '@/lib/consultasNotas';
import { fecha, numero } from '@/lib/formato';

const pesos = (n: number | null) => `$ ${numero(n ?? 0, 2)}`;
const cant = (n: number) => numero(n, n % 1 ? 2 : 0);
const pct = (n: number | null) => `${numero(n ?? 0, (n ?? 0) % 1 ? 2 : 0)} %`;
const nro = (punto: number, n: number | null) =>
  `${String(punto).padStart(5, '0')}-${String(n ?? 0).padStart(8, '0')}`;
const junto = (...partes: (string | null | undefined)[]) =>
  partes.filter(Boolean).join(', ');

/**
 * Hojas A4 de una factura o nota AUTORIZADA. Todo sale de lo que se
 * guardó al emitirla (emisor, receptor y renglones), nunca del cliente o el
 * precio de hoy. Estilos en global.css (.hoja-factura), en milímetros: lo que
 * se ve en pantalla es lo que sale impreso.
 */
export function FacturaImpresa({
  factura: f,
  alListo,
}: {
  factura: FacturaParaImprimir;
  /** El QR ya está dibujado: recién ahí se puede imprimir. */
  alListo?: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const url = urlQrArca(f);
  useEffect(() => {
    let vigente = true;
    QRCode.toDataURL(url, { margin: 0, width: 480, errorCorrectionLevel: 'M' })
      .then((u) => {
        if (!vigente) return;
        setQr(u);
        alListo?.();
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [url, alListo]);

  const e = f.emisor_datos;
  const r = f.receptor_datos;
  const nota = f.comprobante !== 'FACTURA';
  const asociada = f.asociada ?? f.externa;
  // Lo que se informó a ARCA manda: 99 es sin identificar, como en el QR.
  const tipoDoc = f.receptor_doc_tipo === 99 ? 'SIN_IDENTIFICAR' : r.tipo_documento;
  // Athene factura por concepto: los productos quedan en la base, no en la hoja.
  // Una nota por importe conserva el suyo («Ajuste de precio», «Flete»…).
  const concepto =
    f.por_importe || f.renglones.length > 0 || f.concepto === 'ANULACION'
      ? f.concepto_impreso
      : null;
  const hojas = repartirEnHojas(concepto ? [] : f.renglones);

  return (
    <div className="facturas-impresas">
      {hojas.map((renglones, i) => {
        const ultima = i === hojas.length - 1;
        return (
          <section key={i} className="hoja-factura">
            {f.ambiente === 'HOMOLOGACION' ? (
              <div className="factura-marca" aria-hidden="true">
                SIN VALIDEZ FISCAL · HOMOLOGACIÓN
              </div>
            ) : null}

            <header className="factura-encabezado">
              <div className="factura-letra">
                <b>{f.tipo}</b>
                <span>Código N° {String(f.codigo_arca).padStart(2, '0')}</span>
              </div>
              <div className="factura-emisor">
                {e.logo ? <img src={e.logo} alt="" /> : null}
                <div>
                  <h1>{e.razon_social ?? formatearCuit(f.cuit_emisor)}</h1>
                  {e.domicilio ? <p>{e.domicilio}</p> : null}
                  <p>
                    {junto(
                      [e.codigo_postal, e.localidad].filter(Boolean).join(' '),
                      e.provincia,
                    )}
                  </p>
                  {e.email ? <p>{e.email}</p> : null}
                  <p>
                    <b>{TEXTO_CONDICION[e.condicion_iva]}</b>
                  </p>
                </div>
              </div>
              <div className="factura-numero">
                <h2>{NOMBRE_COMPROBANTE[f.comprobante].toUpperCase()}</h2>
                <p className="factura-nro">N° {nro(f.punto_venta, f.numero)}</p>
                <p>
                  Fecha: <b>{fecha(f.fecha)}</b>
                </p>
                <p>CUIT: {formatearCuit(f.cuit_emisor)}</p>
                <p>Ingresos Brutos: {e.iibb ?? '—'}</p>
                <p>Inicio de actividades: {fecha(e.inicio_actividades)}</p>
              </div>
            </header>

            <div className="factura-receptor">
              <p>
                <span>Cliente:</span> <b>{r.razon_social}</b>
              </p>
              <p>
                <span>
                  {tipoDoc === 'SIN_IDENTIFICAR' ? 'Documento' : TEXTO_DOCUMENTO[tipoDoc]}
                  :
                </span>{' '}
                {tipoDoc === 'SIN_IDENTIFICAR'
                  ? 'Sin identificar'
                  : tipoDoc === 'DNI'
                    ? numero(r.numero_documento)
                    : formatearCuit(r.numero_documento)}
              </p>
              <p>
                <span>Domicilio:</span>{' '}
                {junto(r.domicilio, r.localidad, r.provincia) || '—'}
              </p>
              <p>
                <span>Condición IVA:</span> {TEXTO_CONDICION[r.condicion_iva]}
              </p>
              {f.deposito_impreso ? (
                <p>
                  <span>Depósito:</span> <b>{f.deposito_impreso}</b>
                </p>
              ) : null}
              {nota ? (
                <p className="factura-asociado">
                  <span>Comprobante asociado:</span>{' '}
                  {asociada
                    ? `${NOMBRE_COMPROBANTE[asociada.comprobante ?? 'FACTURA']} ${asociada.tipo} ${nro(asociada.punto_venta, asociada.numero)} del ${fecha(asociada.fecha)}`
                    : '—'}
                  . <span>Motivo:</span> {f.motivo}
                </p>
              ) : (
                <p>
                  <span>Condición de venta:</span> {r.condicion_venta || 'No indicada'}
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
                  <th style={{ width: '8%' }}>Cant.</th>
                  <th style={{ width: '8%' }}>Unidad</th>
                  <th style={{ width: '14%' }}>Precio unit.</th>
                  <th style={{ width: '8%' }}>% Bonif.</th>
                  {f.tipo === 'C' ? null : <th style={{ width: '7%' }}>% IVA</th>}
                  <th style={{ width: '15%' }}>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {concepto || (nota && f.renglones.length === 0) ? (
                  // Athene, por importe o sobre una factura de Holistor: va el concepto.
                  <tr>
                    <td />
                    <td className="izq">
                      <div>
                        {concepto
                          ? concepto
                          : f.externa
                            ? `Crédito sobre factura ${f.externa.tipo} ${nro(f.externa.punto_venta, f.externa.numero)}`
                            : textoConcepto(f.concepto)}
                      </div>
                    </td>
                    <td>1</td>
                    <td>unidad</td>
                    <td>{pesos(Number(f.importe_total))}</td>
                    <td>0 %</td>
                    {f.tipo === 'C' ? null : (
                      <td>
                        {f.alicuotas.length === 1 ? pct(f.alicuotas[0]!.alicuota) : '—'}
                      </td>
                    )}
                    <td>{pesos(Number(f.importe_total))}</td>
                  </tr>
                ) : null}
                {renglones.map((x) => (
                  <tr key={x.id}>
                    <td className="izq">{x.codigo}</td>
                    <td className="izq">
                      <div>{x.descripcion}</div>
                    </td>
                    <td>{cant(Number(x.cantidad))}</td>
                    <td>unidad</td>
                    <td>{pesos(x.precio_lista_iva)}</td>
                    <td>{pct(x.bonificacion_pct)}</td>
                    {f.tipo === 'C' ? null : <td>{pct(x.alicuota_iva)}</td>}
                    <td>{pesos(x.subtotal_iva)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <footer className="factura-pie">
              {ultima ? (
                <Totales factura={f} qr={qr} />
              ) : (
                <p>Continúa en la hoja siguiente.</p>
              )}
              <p className="factura-hoja">
                Hoja {i + 1} de {hojas.length}
              </p>
            </footer>
          </section>
        );
      })}
    </div>
  );
}

function Totales({
  factura: f,
  qr,
}: {
  factura: FacturaParaImprimir;
  qr: string | null;
}) {
  const total = Number(f.importe_total);
  return (
    <>
      <div className="factura-totales">
        <p className="factura-letras">Son: {importeEnLetras(total)}.</p>
        <dl>
          {f.tipo === 'A' ? (
            <>
              <dt>Neto gravado</dt>
              <dd>{pesos(Number(f.importe_neto))}</dd>
              {f.alicuotas.map((a) => (
                <div key={a.Id} style={{ display: 'contents' }}>
                  <dt>IVA {pct(a.alicuota)}</dt>
                  <dd>{pesos(a.Importe)}</dd>
                </div>
              ))}
            </>
          ) : null}
          <dt className="grande">Total</dt>
          <dd className="grande">{pesos(total)}</dd>
        </dl>
      </div>
      <p className="factura-iva-incluido">
        {f.tipo === 'C'
          ? 'Precios finales.'
          : 'Precios unitarios y subtotales con IVA incluido.'}
      </p>
      {f.tipo === 'B' ? (
        <div className="factura-transparencia">
          <b>Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)</b>
          <p>IVA Contenido: {pesos(Number(f.importe_iva))}</p>
          <p>Otros Impuestos Nacionales Indirectos: $ 0,00</p>
        </div>
      ) : null}
      <div className="factura-cae">
        {qr ? (
          <img src={qr} alt="Código QR de ARCA" data-testid="qr-arca" />
        ) : (
          <div className="factura-sin-qr" />
        )}
        <div>
          <p>
            <b>Comprobante autorizado</b>
          </p>
          <p>
            CAE N°: <b>{f.cae}</b>
          </p>
          <p>Vencimiento del CAE: {fecha(f.cae_vencimiento)}</p>
        </div>
      </div>
    </>
  );
}

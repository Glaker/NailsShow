import { useState } from 'react';
import { Alert, Button, Modal, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useIsMutating } from '@tanstack/react-query';
import { FacturaArca } from '@/features/comercial/FacturaArca';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError } from '@/lib/consultas';
import { usePedido } from '@/lib/consultasComercial';
import { ROLES_FACTURAN } from '@/lib/consultasFacturacion';
import {
  useDescuentosDePedido,
  useEmitirFacturaX,
  usePedidoConsumidorFinal,
  useRenglonesPorFacturar,
  type EmisionFacturaX,
  type RenglonPorFacturar,
} from '@/lib/consultasDespacho';
import { numero } from '@/lib/formato';
import {
  CantidadesPedido,
  elegidas,
  type Cantidades,
  type DescuentosX,
} from './CantidadesPedido';
import { ConteoNegativos } from './ConteoNegativos';
import { BotonEmitir, Lineas, type InicialX } from './LineasFactura';
import { ElegirDeposito, EsConsumidorFinal, useDepositoSalida } from './OpcionesSalida';
import { PagoSinPedido } from './PagoSinPedido';
import { SalidasAMano } from './SalidasAMano';
import { VerFacturaX } from './VerFacturaX';

type Tipo = 'ARCA' | 'X';
export interface DestinoFactura {
  /** null: sin pedido. */
  pedidoId: string | null;
  titulo: string;
  /** Con uno solo no se pregunta. */
  tipos?: Tipo[];
  /** Sin pedido, al corregir una X: lo que tenía la anterior. */
  inicial?: InicialX;
}

/**
 * Emitir una factura (D-factura-x-app-1): la X interna, que suma la deuda y baja
 * el stock; o la A o B por ARCA y el recibo, que bajan la deuda (D-deuda-por-x-1). No viene ninguna elegida: que una real no salga por costumbre.
 */
export function EmitirFactura({
  destino,
  cerrar,
}: {
  destino: DestinoFactura | null;
  cerrar: () => void;
}) {
  // Despacho emite la X; las de ARCA, los de ROLES_FACTURAN (D-31).
  const factura = useTieneRol(...ROLES_FACTURAN);
  const enCurso = useIsMutating() > 0;
  const [elegido, setElegido] = useState<Tipo | null>(null);
  const tipos = (destino?.tipos ?? ['ARCA', 'X']).filter((t) => t === 'X' || factura);
  const tipo = tipos.length === 1 ? tipos[0] : elegido;
  const salir = () => {
    setElegido(null);
    cerrar();
  };
  return (
    <Modal
      opened={destino !== null}
      onClose={() => {
        if (!enCurso) salir();
      }}
      title={destino?.titulo ?? 'Emitir factura'}
      size="xl"
      centered
    >
      {destino ? (
        <Stack gap="md" key={destino.pedidoId}>
          {tipos.length > 1 ? (
            <SimpleGrid cols={2}>
              {OPCIONES.filter((o) => tipos.includes(o.tipo)).map((o) => (
                <Button
                  key={o.tipo}
                  h="auto"
                  py="sm"
                  variant={tipo === o.tipo ? 'filled' : 'default'}
                  aria-pressed={tipo === o.tipo}
                  disabled={enCurso}
                  onClick={() => setElegido(o.tipo)}
                >
                  <Stack gap={0} align="center">
                    <Text fw={700} style={{ whiteSpace: 'normal' }}>
                      {o.nombre}
                    </Text>
                    <Text size="xs" style={{ whiteSpace: 'normal' }}>
                      {o.detalle}
                    </Text>
                  </Stack>
                </Button>
              ))}
            </SimpleGrid>
          ) : null}
          {tipo === 'X' ? (
            <FacturaX
              pedidoId={destino.pedidoId}
              inicial={destino.inicial}
              alTerminar={salir}
            />
          ) : tipo === 'ARCA' && destino.pedidoId ? (
            <FacturaArca pedidoId={destino.pedidoId} alTerminar={salir} />
          ) : tipo === 'ARCA' ? (
            <PagoSinPedido alTerminar={salir} />
          ) : null}
        </Stack>
      ) : null}
    </Modal>
  );
}

const OPCIONES: { tipo: Tipo; nombre: string; detalle: string }[] = [
  {
    tipo: 'ARCA',
    nombre: 'Factura A, B o recibo',
    detalle: 'El cliente pagó: baja su deuda. No mueve stock',
  },
  {
    tipo: 'X',
    nombre: 'Factura X',
    detalle: 'Sale mercadería: baja el stock y suma la deuda',
  },
];

function FacturaX({
  pedidoId,
  inicial,
  alTerminar,
}: {
  pedidoId: string | null;
  inicial: DestinoFactura['inicial'];
  alTerminar: () => void;
}) {
  const emitir = useEmitirFacturaX();
  const r = emitir.data;
  const finalEmitida = emitir.variables?.consumidorFinal;
  const enviar = (e: EmisionFacturaX) => emitir.mutate(e);
  if (r)
    return (
      <>
        <Alert color="estadoAprobado" variant="light" title={`Factura X ${r.numero}`}>
          Total $ {numero(r.total, 2)}. El stock bajó por lo facturado.
          {finalEmitida ? ' Consumidor final: no suma deuda.' : ''}
        </Alert>
        <VerFacturaX id={r.factura_id} />
        <ConteoNegativos resultado={r} alTerminar={alTerminar} />
      </>
    );
  return pedidoId ? (
    <DesdePedido pedidoId={pedidoId} enviando={emitir.isPending} enviar={enviar} />
  ) : (
    <Lineas enviando={emitir.isPending} enviar={enviar} inicial={inicial} />
  );
}

const pendiente = (r: RenglonPorFacturar) => Math.max(r.pedido - r.facturado, 0);

function DesdePedido({
  pedidoId,
  enviando,
  enviar,
}: {
  pedidoId: string;
  enviando: boolean;
  enviar: (e: EmisionFacturaX) => void;
}) {
  const renglones = useRenglonesPorFacturar(pedidoId);
  const propuestos = useDescuentosDePedido(pedidoId);
  const [cambios, setCambios] = useState<Cantidades | null>(null);
  const [otros, setOtros] = useState<DescuentosX | null>(null);
  const [libre, setLibre] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [final, setFinal] = useState(false);
  const fijo = usePedidoConsumidorFinal(pedidoId).data;
  const pedido = usePedido(pedidoId);
  // Como la base: sin depósito en el pedido, sale de Calle 5.
  const salida = useDepositoSalida(elegido, pedido.data?.deposito_origen_id ?? 'C5');
  // Sin tocarlo no se manda: lo decide el pedido.
  const extra = { depositoId: elegido, consumidorFinal: fijo ?? final };
  const opciones = (
    <>
      <ElegirDeposito
        salida={salida}
        alElegir={setElegido}
        deshabilitado={pedido.isLoading}
      />
      <EsConsumidorFinal fijo={fijo} valor={final} alCambiar={setFinal} />
    </>
  );
  if (renglones.isLoading || propuestos.isLoading) return <Skeleton h={200} />;
  if (renglones.isError || propuestos.isError)
    return (
      <Alert color="red" variant="light">
        No se pudo leer el pedido: {mensajeError(renglones.error ?? propuestos.error)}
      </Alert>
    );
  const lista = renglones.data ?? [];
  const cantidades =
    cambios ?? Object.fromEntries(lista.map((r) => [r.producto_id, pendiente(r)]));
  const van = elegidas(cantidades);
  const descuentos = otros ?? propuestos.data!;
  if (libre)
    return (
      <Stack gap="md">
        {opciones}
        <Lineas
          pedidoId={pedidoId}
          enviando={enviando}
          enviar={(e) => enviar({ ...e, ...extra })}
          inicial={{
            canal: 'MAYORISTA',
            cliente: '',
            condicion: null,
            general: Number(descuentos.general) || 0,
            lineas: Object.entries(van).map(([id, cantidad]) => {
              const d = descuentos.porProducto[id];
              const final = lista.find((r) => r.producto_id === id)?.precio_iva ?? 0;
              const conLista =
                (d?.lista ?? 0) * (1 - (Number(d?.bonificacion) || 0) / 100) * cantidad;
              // Lo acordado con el cliente tiene un importe justo: el porcentaje, que va
              // con dos decimales, no lo da. Ahí va el precio final.
              const justo =
                !otros &&
                !Number(descuentos.general) &&
                Math.abs(conLista - final * cantidad) >= 0.01;
              return {
                producto_id: id,
                cantidad,
                precio: justo ? final : (d?.lista ?? 0),
                bonificacion: justo ? 0 : (d?.bonificacion ?? 0),
              };
            }),
          }}
        />
      </Stack>
    );
  return (
    <Stack gap="md">
      <Button
        size="md"
        variant="light"
        leftSection={<IconPlus size={18} />}
        style={{ alignSelf: 'flex-start' }}
        onClick={() => setLibre(true)}
      >
        Agregar, cambiar o regalar productos
      </Button>
      {opciones}
      <CantidadesPedido
        renglones={lista}
        cantidades={cantidades}
        tope={pendiente}
        alCambiar={setCambios}
        descuentos={descuentos}
        cambiados={otros !== null}
        alCambiarDescuentos={setOtros}
      />
      <SalidasAMano
        productos={Object.keys(van)}
        codigoDe={(id) => lista.find((r) => r.producto_id === id)?.codigo ?? ''}
      />
      <Text size="sm" c="dimmed">
        {otros
          ? 'Va con los descuentos que pusiste. El pedido queda como está.'
          : 'Los descuentos vienen del pedido. Si cambiaron, corregilos acá.'}
      </Text>
      <BotonEmitir
        enviando={enviando}
        falta={
          lista.length === 0
            ? 'El pedido no tiene productos con precio.'
            : lista.every((r) => pendiente(r) === 0)
              ? 'Ya está todo facturado.'
              : Object.keys(van).length === 0
                ? 'Poné la cantidad de al menos un producto.'
                : null
        }
        alTocar={() =>
          enviar({
            pedidoId,
            cantidades: van,
            ...extra,
            ...(otros
              ? {
                  descuentos: {
                    general: Number(otros.general) || 0,
                    porProducto: Object.fromEntries(
                      Object.keys(van).map((id) => [
                        id,
                        Number(otros.porProducto[id]?.bonificacion) || 0,
                      ]),
                    ),
                  },
                }
              : {}),
          })
        }
      />
    </Stack>
  );
}

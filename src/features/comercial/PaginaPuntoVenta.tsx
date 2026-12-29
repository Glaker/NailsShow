import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Chip,
  Group,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Timeline,
  UnstyledButton,
} from '@mantine/core';
import {
  IconArrowDown,
  IconArrowNarrowRight,
  IconArrowUp,
  IconBuildingStore,
  IconClipboardCheck,
  IconFileSpreadsheet,
  IconFileText,
  IconHistory,
  IconInfoCircle,
  IconSearch,
  IconPackage,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { TarjetaIndicador } from '@/components/TarjetaIndicador';
import { Vacio } from '@/components/Vacio';
import { avisarError, mensajeError, useDepositos, useProductos } from '@/lib/consultas';
import { fecha, fechaHora, fechaISO, numero } from '@/lib/formato';
import {
  ETIQUETA_MOVIMIENTO_PT,
  TIPOS_MOVIMIENTO_PT,
  TIPOS_PT_CON_MOTIVO,
  esMovimientoAMano,
  movimientoRepetido,
  puntaExterna,
  useAnularMovimientoPt,
  useMovimientosProductoPt,
  useNomina,
  useReferenciasMovimientosPt,
  useRegistrarMovimientoPt,
  useStockPtLotes,
  useStockPuntoVenta,
} from '@/lib/consultasComercial';
import { useRegistrarConteoPt } from '@/lib/consultasStockSeguridad';
import { useListaMayorista } from '@/lib/consultasVentas';
import { type DepositoPt, useReservasPt, useTransferirPt } from '@/lib/consultasCalle5';
import { ModalRemito, ModalRemitosEmitidos } from './Remito';
import { useTieneRol } from '@/features/auth/sesion';
import { CorregirReparto } from '@/features/produccion/Hermanos';
import type { DepositoHermanos } from '@/lib/consultasHermanos';
import { PanelCalle5 } from './Calle5';
import { ArmarPack } from './ArmarPack';
import { inferirRubro } from './rubros';
import { filasExcelStock } from './excelStock';
import { descargarXlsx } from '@/lib/xlsx';

/**
 * Qué depósito de producto terminado muestra la pantalla. La de Calle 5 es la
 * original (20260922230000); el stock en fábrica (PTF, 20260925100000) usa la
 * misma pantalla y el mismo libro.
 */
interface ConfigDeposito {
  numero: string;
  titulo: string;
  descripcion: string;
  unidadesEn: string;
  vacioTitulo: string;
  vacioDescripcion: string;
}

const CALLE5: ConfigDeposito = {
  numero: 'C5',
  titulo: 'Calle 5 — punto de venta',
  descripcion: 'Producto terminado del local.',
  unidadesEn: 'Unidades en el local',
  vacioTitulo: 'El local todavía no tiene stock',
  vacioDescripcion: 'Registrá la primera entrada cuando llegue mercadería.',
};

const FABRICA: ConfigDeposito = {
  numero: 'PTF',
  titulo: 'Stock en fábrica',
  descripcion: 'Producto terminado. De este depósito parte el stock de seguridad.',
  unidadesEn: 'Unidades en fábrica',
  vacioTitulo: 'Todavía no hay stock contado en fábrica',
  vacioDescripcion: 'Empezá por el conteo inicial, con «Contar».',
};

const BERNA: ConfigDeposito = {
  numero: 'BER',
  titulo: 'Berna',
  descripcion: 'Producto terminado. A Berna va solo lo liberado.',
  unidadesEn: 'Unidades en Berna',
  vacioTitulo: 'Berna todavía no tiene stock',
  vacioDescripcion: 'Empezá por el conteo inicial o enviá desde la fábrica.',
};

/** Los depósitos de producto terminado, en el orden de los cuadraditos. */
const DEPOSITOS_PT = [
  { config: FABRICA, nombre: 'Fábrica', color: 'blue' },
  { config: CALLE5, nombre: 'Calle 5', color: 'teal' },
  { config: BERNA, nombre: 'Berna', color: 'grape' },
];

/**
 * Producto terminado por depósito (pedido del 2026-10-22): un cuadradito por
 * depósito, como los de tercerizados, y debajo la pantalla del elegido. El
 * elegido va en la URL (`dep`) para que un enlace lleve a él.
 */
export function PaginaDepositos() {
  const [params, setParams] = useSearchParams();
  const depositos = useDepositos();
  const stock = useStockPuntoVenta();
  const productos = useProductos();
  const elegido =
    DEPOSITOS_PT.find((d) => d.config.numero === params.get('dep')) ?? DEPOSITOS_PT[0]!;
  const excel = () => {
    const deps = DEPOSITOS_PT.flatMap((d) => {
      const id = (depositos.data ?? []).find((x) => x.numero === d.config.numero)?.id;
      return id ? [{ id, nombre: d.nombre }] : [];
    });
    // Fecha local: toISOString() es UTC y después de las 21 h pone el día siguiente.
    const hoy = fechaISO(new Date()) ?? '';
    descargarXlsx(
      filasExcelStock(productos.data ?? [], stock.data ?? [], deps),
      `stock-${hoy}`,
      'Stock',
    );
  };

  return (
    <Stack gap="lg">
      <Group justify="flex-end">
        <Button
          size="md"
          variant="default"
          leftSection={<IconFileSpreadsheet size={18} />}
          disabled={!stock.data || !productos.data || !depositos.data}
          onClick={excel}
        >
          Descargar Excel
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="md">
        {DEPOSITOS_PT.map((d) => {
          const id = (depositos.data ?? []).find((x) => x.numero === d.config.numero)?.id;
          const filas = (stock.data ?? []).filter((f) => f.deposito_id === id);
          const unidades = filas.reduce((a, f) => a + Number(f.saldo), 0);
          const productos = filas.filter((f) => Number(f.saldo) > 0).length;
          const retenidas = filas.reduce((a, f) => a + Number(f.retenido), 0);
          const activo = d === elegido;
          return (
            <UnstyledButton
              key={d.config.numero}
              onClick={() => {
                params.set('dep', d.config.numero);
                setParams(params, { replace: true });
              }}
              aria-label={`Ver ${d.nombre}`}
              aria-pressed={activo}
            >
              <Paper
                withBorder
                radius="lg"
                className="cuadrito-tercero"
                style={{
                  borderColor: activo
                    ? `var(--mantine-color-${d.color}-6)`
                    : 'var(--superficie-borde)',
                  borderWidth: activo ? 2 : 1,
                  overflow: 'hidden',
                }}
              >
                <Box h={10} bg={`${d.color}.6`} />
                <Stack gap="sm" p="md">
                  <Text fz={22} fw={800} truncate>
                    {d.nombre}
                  </Text>
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    {' '}
                    <Cifra valor={unidades} etiqueta="unidades" color={d.color} />
                    <Cifra valor={productos} etiqueta="productos" color={d.color} />
                    <Cifra
                      valor={retenidas}
                      etiqueta="retenidas"
                      color="estadoEnAnalisis"
                    />
                  </Group>
                </Stack>
              </Paper>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      <PaginaPuntoVenta key={elegido.config.numero} config={elegido.config} />
    </Stack>
  );
}

function Cifra({
  valor,
  etiqueta,
  color,
}: {
  valor: number;
  etiqueta: string;
  color: string;
}) {
  return (
    <Stack gap={0} align="flex-start">
      <Text
        fz={{ base: 20, lg: 28 }}
        lh={1}
        c={valor > 0 ? color : 'dimmed'}
        className="cifra"
      >
        {numero(valor, 0)}
      </Text>
      <Text size="xs" c="dimmed" lh={1.2}>
        {etiqueta}
      </Text>
    </Stack>
  );
}

/**
 * Punto de venta de Calle 5.
 *
 * Pensada para usarse en el mostrador: dos acciones grandes —entró algo, salió
 * algo— y el saldo siempre a la vista. El signo del movimiento lo resuelve el
 * hook según el tipo; acá nadie escribe números negativos.
 */
export function PaginaPuntoVenta({ config = CALLE5 }: { config?: ConfigDeposito }) {
  const depositos = useDepositos();
  const stockTodos = useStockPuntoVenta();
  const productos = useProductos();
  const registrar = useRegistrarMovimientoPt();
  const contar = useRegistrarConteoPt();
  const reservas = useReservasPt();
  const [contando, setContando] = useState(false);
  const [conteoProducto, setConteoProducto] = useState<string | null>(null);
  const [conteoCantidad, setConteoCantidad] = useState<number | string>('');
  const [conteoObs, setConteoObs] = useState('');
  const esCalle5 = config.numero === 'C5';
  const esGP = useTieneRol('GERENCIA_PRODUCCION');
  // D-armado-duo-1: arman packs GP y Ventas (Mati y Agus).
  const armaPacks = useTieneRol('GERENCIA_PRODUCCION', 'VENTAS');
  const transferir = useTransferirPt();
  const [enviando, setEnviando] = useState(false);
  const [envio, setEnvio] = useState<RenglonPt[]>(() => [renglonVacio()]);
  const destinos = DEPOSITOS_PT.filter((d) => d.config.numero !== config.numero);
  const [envioDestino, setEnvioDestino] = useState<string>(destinos[0]!.config.numero);
  /* D-remito-1: al registrar lo que sale, el remito se abre solo con todos los
     productos y cantidades; la clave lo arma de nuevo en cada apertura. */
  const [remito, setRemito] = useState<{
    clave: number;
    motivo: 'TRANSFERENCIA' | 'SALIDA';
    receptor: string;
    renglones: { productoId: string; cantidad: number }[];
  } | null>(null);
  const [verRemitos, setVerRemitos] = useState(false);

  const deposito = (depositos.data ?? []).find((d) => d.numero === config.numero) ?? null;
  /* v_stock_pt no trae el código: sale del catálogo, que la pantalla ya carga. */
  const codigoDe = new Map((productos.data ?? []).map((x) => [x.id, x.codigo_interno]));
  const [busqueda, setBusqueda] = useState('');
  const lista = useListaMayorista();
  const [rubro, setRubro] = useState<string | null>(null);
  // La vista trae todos los depósitos comerciales: acá solo el de la pantalla.
  const stock = {
    isLoading: stockTodos.isLoading,
    data: (stockTodos.data ?? []).filter((f) => f.deposito_id === deposito?.id),
  };
  const nombreDeposito = (id: string) => {
    const n = (depositos.data ?? []).find((d) => d.id === id)?.numero;
    return DEPOSITOS_PT.find((d) => d.config.numero === n)?.nombre ?? 'otro depósito';
  };
  const lotes = useStockPtLotes(deposito?.id);
  /* Por producto, sus lotes con saldo en este depósito (pedido del 2026-10-26). */
  const lotesDe = (productoId: string | null) =>
    (lotes.data ?? []).filter((l) => l.producto_id === productoId && Number(l.saldo) > 0);

  const [historialDe, setHistorialDe] = useState<{
    id: string;
    nombre: string;
    /** Solo lo del último mes (pedido del 2026-11-30, buscador sin stock). */
    ultimoMes?: boolean;
  } | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [sentido, setSentido] = useState<'entra' | 'sale'>('sale');
  const [tipo, setTipo] = useState<string>('SALIDA_VENTA');
  const [renglones, setRenglones] = useState<RenglonPt[]>(() => [renglonVacio()]);
  const [motivo, setMotivo] = useState('');
  /** Lo mismo cargado hace minutos: se pregunta antes de volver a registrarlo. */
  const [repetido, setRepetido] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);

  const delSentido = TIPOS_MOVIMIENTO_PT.filter((t) =>
    sentido === 'entra' ? t.value.startsWith('ENTRADA') : t.value.startsWith('SALIDA'),
  );
  const exigeMotivo = TIPOS_PT_CON_MOTIVO.includes(tipo);

  // `stock.data ?? []` crea un arreglo nuevo en cada render, así que el memo
  // se calcula sobre `stock.data` y el fallback queda adentro.
  const totalUnidades = stock.data.reduce((a, f) => a + Number(f.saldo), 0);
  /* Por familia (cremas, monómeros, polímeros…) en el orden de la lista
     mayorista, como en el portal de clientes (pedido del 2026-11-16). Lo que no
     está en la lista va al final, en «Otros». */
  const enLista = new Map((lista.data ?? []).map((f) => [f.producto_id, f]));
  /* Lo que no está en la lista va al rubro que se deduce del nombre
     (pedido del 2026-12-02), al final de ese rubro. */
  const ubicacion = (id: string | null, nombre: string | null) => {
    const f = id ? enLista.get(id) : undefined;
    if (f) return { rubro: f.rubro, orden: f.orden_lista ?? Infinity };
    const r = inferirRubro(nombre ?? '', lista.data ?? []);
    const finDelRubro = Math.max(
      ...(lista.data ?? []).filter((x) => x.rubro === r).map((x) => x.orden_lista ?? 0),
    );
    return { rubro: r, orden: r ? finDelRubro + 0.5 : Infinity };
  };
  const ubicados = new Map(
    stock.data.map((f) => [f.producto_id ?? '', ubicacion(f.producto_id, f.producto)]),
  );
  const rubroDe = (id: string | null) => rubroSinPromo(ubicados.get(id ?? '')?.rubro);
  /* También lo que está en negativo: si se ocultara, una entrada que no alcanza
     a cubrirlo parece no haberse guardado (caso del 2026-12-29). */
  const conStock = stock.data
    .filter((f) => Number(f.saldo) !== 0)
    .sort(
      (a, b) =>
        (ubicados.get(a.producto_id ?? '')?.orden ?? Infinity) -
          (ubicados.get(b.producto_id ?? '')?.orden ?? Infinity) ||
        (a.producto ?? '').localeCompare(b.producto ?? ''),
    );
  const rubros = [...new Set(conStock.map((f) => rubroDe(f.producto_id)))];
  const visibles = conStock.filter(
    (f) =>
      (!rubro || rubroDe(f.producto_id) === rubro) &&
      coincide(busqueda, codigoDe.get(f.producto_id ?? ''), f.producto),
  );
  const saldoDe = (id: string | null) =>
    Number(stock.data.find((f) => f.producto_id === id)?.saldo ?? 0);
  const conteoDifiere =
    Boolean(conteoProducto) &&
    conteoCantidad !== '' &&
    conteoCantidad !== saldoDe(conteoProducto);
  const retenidoDe = (id: string | null) =>
    Number(stock.data.find((f) => f.producto_id === id)?.retenido ?? 0);

  /* Lo apartado para pedidos se dice al elegir el producto, no recién cuando la
     base rechaza (pedido del 2026-12-29). La base decide igual. */
  const reservasDe = (id: string | null) =>
    (reservas.data ?? []).filter(
      (r) => r.producto_id === id && r.deposito_id === deposito?.id,
    );
  const reservadoDe = (id: string | null) =>
    reservasDe(id).reduce((a, r) => a + Number(r.cantidad) - Number(r.consumido), 0);
  /** Una venta o un envío no toca lo reservado; un ajuste o un descarte, sí. */
  const noAlcanza = (f: RenglonPt, respeta: boolean) =>
    Boolean(f.productoId) &&
    typeof f.cantidad === 'number' &&
    f.cantidad > saldoDe(f.productoId) - (respeta ? reservadoDe(f.productoId) : 0);
  function notaDe(f: RenglonPt, sale: boolean, respeta: boolean): NotaRenglon | null {
    if (!f.productoId) return null;
    const saldo = saldoDe(f.productoId);
    const reservado = reservadoDe(f.productoId);
    const mal = sale && noAlcanza(f, respeta);
    if (!reservado && !mal) return null;
    const para = reservasDe(f.productoId)
      .map(
        (r) =>
          `${r.pedido?.numero ?? 'sin pedido'}: ${numero(Number(r.cantidad) - Number(r.consumido), 0)}`,
      )
      .join(', ');
    return {
      mal,
      texto: [
        `${codigoDe.get(f.productoId) ?? ''}: hay ${numero(saldo, 0)}`,
        reservado
          ? `${numero(reservado, 0)} reservadas (${para}), quedan libres ${numero(Math.max(saldo - reservado, 0), 0)}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }

  function abrir(s: 'entra' | 'sale', t?: string) {
    setSentido(s);
    setTipo(t ?? (s === 'entra' ? 'ENTRADA_DEVOLUCION' : 'SALIDA_VENTA'));
    setRepetido(null);
    setAbierto(true);
  }

  async function guardar() {
    const listos = completos(renglones);
    if (!deposito || !listos) return;
    if (!repetido) {
      setRevisando(true);
      try {
        const previo = await movimientoRepetido({
          depositoId: deposito.id,
          tipo,
          renglones: listos,
        });
        if (previo) {
          setRepetido(
            `${codigoDe.get(previo.producto_id) ?? ''} por ${numero(Math.abs(Number(previo.cantidad)), 0)} unidades ya se registró el ${fechaHora(previo.ocurrido_en)}.`,
          );
          return;
        }
      } catch (e) {
        avisarError(e);
        return;
      } finally {
        setRevisando(false);
      }
    }
    const signo = tipo.startsWith('SALIDA') ? -1 : 1;
    const quedan = new Map<string, number>();
    for (const r of listos)
      quedan.set(
        r.productoId,
        (quedan.get(r.productoId) ?? saldoDe(r.productoId)) + signo * r.cantidad,
      );
    registrar.mutate(
      {
        depositoId: deposito.id,
        tipo,
        motivo: motivo.trim() || null,
        renglones: listos.map((r) => ({
          productoId: r.productoId,
          cantidad: r.cantidad,
          loteTexto: r.lote.trim() || null,
        })),
        aviso: `Movimiento registrado. Quedan: ${[...quedan]
          .map(
            ([id, n]) =>
              `${codigoDe.get(id) ?? 'producto'}, ${numero(n, 0)}${reservadoDe(id) ? ` (${numero(reservadoDe(id), 0)} reservadas)` : ''}`,
          )
          .join(' · ')}.`,
      },
      {
        onSuccess: () => {
          // Una venta lleva remito: se abre solo, con todo lo que salió.
          if (tipo === 'SALIDA_VENTA')
            setRemito({
              clave: Date.now(),
              motivo: 'SALIDA',
              receptor: '',
              renglones: listos,
            });
          setAbierto(false);
          setRenglones([renglonVacio()]);
          setMotivo('');
          setRepetido(null);
        },
      },
    );
  }

  const envioListo = completos(envio);
  const envioExcede = envio.some(
    (f) =>
      noAlcanza(f, true) ||
      (typeof f.cantidad === 'number' &&
        f.cantidad > saldoDe(f.productoId) - retenidoDe(f.productoId)),
  );
  function enviar() {
    if (!envioListo) return;
    transferir.mutate(
      {
        renglones: envioListo,
        origen: config.numero as DepositoPt,
        destino: envioDestino as DepositoPt,
      },
      {
        onSuccess: () => {
          setRemito({
            clave: Date.now(),
            motivo: 'TRANSFERENCIA',
            receptor: `Nailshow — ${destinos.find((d) => d.config.numero === envioDestino)?.nombre ?? ''}`,
            renglones: envioListo,
          });
          setEnviando(false);
          setEnvio([renglonVacio()]);
        },
      },
    );
  }

  if (depositos.isLoading) return <Skeleton h={300} />;

  if (!deposito) {
    return (
      <>
        <EncabezadoPagina titulo={config.titulo} />
        <Alert
          color="estadoEnAnalisis"
          variant="light"
          radius="md"
          title="Falta el depósito"
        >
          No existe el depósito <b>{config.numero}</b>. Avisá a Dirección Técnica para que
          lo den de alta.
        </Alert>
      </>
    );
  }

  return (
    <>
      <EncabezadoPagina
        titulo={config.titulo}
        descripcion={config.descripcion}
        acciones={
          <Group gap="sm">
            <Button
              size="md"
              variant="default"
              leftSection={<IconClipboardCheck size={18} />}
              onClick={() => setContando(true)}
            >
              Contar
            </Button>
            <Button
              size="md"
              variant="default"
              leftSection={<IconFileText size={18} />}
              onClick={() => setVerRemitos(true)}
            >
              Remitos
            </Button>
            <Button
              size="md"
              variant="light"
              color="estadoAprobado"
              leftSection={<IconArrowDown size={18} />}
              onClick={() => abrir('entra')}
            >
              Entró
            </Button>
            <Button
              size="md"
              variant="light"
              leftSection={<IconBuildingStore size={18} />}
              onClick={() => setEnviando(true)}
            >
              Enviar a otro depósito
            </Button>
            {armaPacks ? (
              <ArmarPack
                depositoId={deposito.id}
                nombreDeposito={
                  DEPOSITOS_PT.find((d) => d.config.numero === config.numero)?.nombre ??
                  config.titulo
                }
                saldoDe={saldoDe}
              />
            ) : null}
            <Button
              size="md"
              color="azul"
              variant={esCalle5 ? 'default' : 'filled'}
              leftSection={<IconArrowUp size={18} />}
              onClick={() => abrir('sale')}
            >
              {/* En Calle 5 los pedidos se despachan enteros (ítem 21); esto queda para
                  lo que sale sin pedido: mostrador, ajuste, descarte (D-35). */}
              {esCalle5 ? 'Salida sin pedido' : 'Salió'}
            </Button>
            {esCalle5 ? (
              // Lo fallado sale como descarte, con motivo obligatorio (lo exige la
              // base): nunca se borra un movimiento, se corrige con otro (RN-54).
              <Button
                size="md"
                variant="light"
                color="red"
                leftSection={<IconArrowUp size={18} />}
                onClick={() => abrir('sale', 'SALIDA_DESCARTE')}
              >
                Sacar fallado
              </Button>
            ) : null}
          </Group>
        }
      />

      <Stack gap="lg">
        <Group grow wrap="wrap">
          <TarjetaIndicador
            etiqueta={config.unidadesEn}
            valor={numero(totalUnidades, 0)}
            icono={IconBuildingStore}
          />
          <TarjetaIndicador
            etiqueta="Productos con stock"
            valor={String(conStock.filter((f) => Number(f.saldo) > 0).length)}
            icono={IconPackage}
          />
        </Group>

        <Alert
          color="gray"
          variant="light"
          radius="md"
          icon={<IconInfoCircle size={18} />}
        >
          Los movimientos no se borran: lo que cargaste mal se anula desde «Movimientos»
          del producto.
        </Alert>

        <BuscadorStock
          busqueda={busqueda}
          onBusqueda={setBusqueda}
          productos={productos.data ?? []}
          stock={stockTodos.data ?? []}
          depositoId={deposito.id}
          nombreDeposito={nombreDeposito}
          onMovimientos={(p) =>
            setHistorialDe({
              id: p.id,
              nombre: `${p.codigo_interno} ${p.nombre}`,
              ultimoMes: true,
            })
          }
        />

        {rubros.length > 1 ? (
          <Group gap="xs">
            <Chip
              size="md"
              variant="light"
              checked={rubro === null}
              onChange={() => setRubro(null)}
            >
              Todo
            </Chip>
            {rubros.map((r) => (
              <Chip
                key={r}
                size="md"
                variant="light"
                checked={rubro === r}
                onChange={() => setRubro(rubro === r ? null : r)}
              >
                {r}
              </Chip>
            ))}
          </Group>
        ) : null}

        {stock.isLoading ? (
          <Skeleton h={200} />
        ) : stockTodos.isError ? (
          <Alert color="red" variant="light" radius="md" title="No se pudo leer el stock">
            {mensajeError(stockTodos.error)}
          </Alert>
        ) : conStock.length === 0 ? (
          <Paper withBorder style={{ borderColor: 'var(--superficie-borde)' }}>
            <Vacio
              icono={IconBuildingStore}
              titulo={config.vacioTitulo}
              descripcion={config.vacioDescripcion}
              accion={<Button onClick={() => setContando(true)}>Contar</Button>}
            />
          </Paper>
        ) : (
          <Paper
            withBorder
            style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
          >
            <Table.ScrollContainer minWidth={520}>
              <Table verticalSpacing="md" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Código</Table.Th>
                    <Table.Th>Producto</Table.Th>
                    <Table.Th ta="right">Unidades</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {visibles.map((f, i) => (
                    <Fragment key={f.producto_id}>
                      {i === 0 ||
                      rubroDe(visibles[i - 1]!.producto_id) !== rubroDe(f.producto_id) ? (
                        <Table.Tr bg="var(--mantine-color-default-hover)">
                          <Table.Td colSpan={4}>
                            <Text size="sm" fw={800} tt="uppercase">
                              {rubroDe(f.producto_id)}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      ) : null}
                      <Table.Tr>
                        <Table.Td>
                          <Text size="sm" ff="monospace">
                            {codigoDe.get(f.producto_id) ?? '—'}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" fw={600}>
                            {f.producto}
                          </Text>
                          {lotesDe(f.producto_id).map((l) => (
                            <Group key={l.orden_id ?? 'sin-lote'} gap="xs" wrap="nowrap">
                              <Text size="xs" c="dimmed">
                                {l.numero_lote ? `Lote ${l.numero_lote}` : 'Sin lote'}
                                {l.vencimiento_texto
                                  ? ` · vence ${l.vencimiento_texto}`
                                  : l.vencimiento
                                    ? ` · vence ${fecha(l.vencimiento)}`
                                    : ''}
                                {' · '}
                                {numero(Number(l.saldo), 0)} u
                              </Text>
                              {/* D-hermanos-1: «se cargaron como N ml y eran algunas
                                de M» (pedido del 2026-10-28). Solo si tiene hermanos. */}
                              {esGP ? (
                                <CorregirReparto
                                  ordenId={l.orden_id}
                                  productoId={f.producto_id}
                                  deposito={config.numero as DepositoHermanos}
                                  etiqueta="Corregir presentación"
                                />
                              ) : null}
                            </Group>
                          ))}
                        </Table.Td>
                        <Table.Td ta="right">
                          <Text
                            size="lg"
                            ff="monospace"
                            fw={700}
                            {...(Number(f.saldo) < 0 ? { c: 'red' } : {})}
                          >
                            {numero(Number(f.saldo), 0)}
                          </Text>
                          {Number(f.saldo) < 0 ? (
                            <Button
                              size="xs"
                              variant="light"
                              color="red"
                              onClick={() => {
                                setConteoProducto(f.producto_id);
                                setConteoCantidad('');
                                setContando(true);
                              }}
                            >
                              Salió más de lo cargado: contar
                            </Button>
                          ) : null}
                          {Number(f.retenido) > 0 ? (
                            <Text size="xs" c="estadoEnAnalisis">
                              {numero(Number(f.retenido), 0)} retenidas: lote sin liberar
                            </Text>
                          ) : null}
                        </Table.Td>
                        <Table.Td ta="right">
                          <Button
                            size="sm"
                            variant="light"
                            leftSection={<IconHistory size={16} />}
                            onClick={() =>
                              setHistorialDe({
                                id: f.producto_id,
                                nombre:
                                  `${codigoDe.get(f.producto_id) ?? ''} ${f.producto}`.trim(),
                              })
                            }
                          >
                            Movimientos
                          </Button>
                        </Table.Td>
                      </Table.Tr>
                    </Fragment>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}

        {esCalle5 ? <PanelCalle5 /> : null}
      </Stack>

      <Modal
        opened={historialDe !== null}
        onClose={() => setHistorialDe(null)}
        title={`Movimientos${historialDe?.ultimoMes ? ' del último mes' : ''} · ${historialDe?.nombre ?? ''} · ${config.titulo}`}
        size="xl"
        radius="md"
      >
        {historialDe ? (
          <HistorialMovimientos
            productoId={historialDe.id}
            depositoId={deposito.id}
            nombreDeposito={nombreDeposito}
            ultimoMes={historialDe.ultimoMes ?? false}
          />
        ) : null}
      </Modal>

      <Modal
        opened={contando}
        onClose={() => setContando(false)}
        title={`Conteo · ${config.titulo}`}
        centered
        radius="md"
      >
        <Stack gap="md">
          <Text size="sm">
            Poné las unidades que contaste: el stock del producto queda en esa cantidad.
          </Text>
          <Select
            label="Producto"
            searchable
            limit={60}
            nothingFoundMessage="Sin coincidencias"
            data={(productos.data ?? [])
              .filter((x) => x.activo && x.tercero_id === null)
              .map((x) => ({ value: x.id, label: `${x.codigo_interno} · ${x.nombre}` }))}
            value={conteoProducto}
            onChange={setConteoProducto}
          />
          {conteoProducto ? (
            <Text size="sm" c="dimmed">
              El sistema tiene: <b>{numero(saldoDe(conteoProducto), 0)}</b> unidades.
            </Text>
          ) : null}
          <NumberInput
            label="Unidades contadas"
            min={0}
            allowDecimal={false}
            hideControls
            value={conteoCantidad}
            onChange={(v) => setConteoCantidad(v)}
          />
          {/* Con diferencia, el ajuste lleva su porqué (pedido del 2026-10-22). */}
          <TextInput
            label="Motivo"
            withAsterisk={conteoDifiere}
            placeholder={
              conteoDifiere ? 'Por qué no coincide' : 'Por ejemplo: conteo inicial'
            }
            value={conteoObs}
            onChange={(e) => setConteoObs(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setContando(false)}>
              Cerrar
            </Button>
            <Button
              loading={contar.isPending}
              disabled={
                !conteoProducto ||
                conteoCantidad === '' ||
                (conteoDifiere && conteoObs.trim().length < 3)
              }
              onClick={() =>
                contar.mutate(
                  {
                    productoId: conteoProducto!,
                    cantidad: Number(conteoCantidad),
                    observacion: conteoObs.trim() || null,
                    deposito: config.numero,
                  },
                  {
                    // Queda abierto para seguir contando el siguiente producto.
                    onSuccess: () => {
                      setConteoProducto(null);
                      setConteoCantidad('');
                    },
                  },
                )
              }
            >
              Registrar conteo
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={enviando}
        onClose={() => setEnviando(false)}
        title={`Enviar desde ${config.titulo}`}
        centered
        radius="md"
      >
        <Stack gap="md">
          <Text size="sm">
            Fuera de la fábrica va solo lo liberado por Dirección Técnica.
          </Text>
          <SegmentedControl
            fullWidth
            value={envioDestino}
            onChange={setEnvioDestino}
            data={destinos.map((d) => ({ value: d.config.numero, label: d.nombre }))}
          />
          <RenglonesPt
            filas={envio}
            onChange={setEnvio}
            sinOpciones="Sin stock en este depósito"
            opciones={conStock
              .filter((f) => Number(f.saldo) > 0)
              .map((f) => ({
                value: f.producto_id,
                // Va solo lo liberado o sin lote (R-09), y lo reservado se queda.
                label: `${codigoDe.get(f.producto_id) ?? ''} · ${f.producto} · ${numero(Math.max(Number(f.saldo) - Math.max(Number(f.retenido), reservadoDe(f.producto_id)), 0), 0)} para enviar`,
              }))}
            maximo={(id) => saldoDe(id) - retenidoDe(id)}
            nota={(f) => notaDe(f, true, true)}
          />
          <Text size="sm" c="dimmed">
            Al enviar se abre el remito.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEnviando(false)}>
              Cancelar
            </Button>
            <Button
              loading={transferir.isPending}
              disabled={!envioListo || envioExcede}
              onClick={enviar}
            >
              Enviar
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={abierto}
        onClose={() => setAbierto(false)}
        title={sentido === 'entra' ? 'Registrar entrada' : 'Registrar salida'}
        centered
        radius="md"
      >
        <Stack gap="md">
          <SegmentedControl
            fullWidth
            value={sentido}
            onChange={(v) => {
              const s = v as 'entra' | 'sale';
              setSentido(s);
              setTipo(s === 'entra' ? 'ENTRADA_DEVOLUCION' : 'SALIDA_VENTA');
            }}
            data={[
              { label: 'Entra', value: 'entra' },
              { label: 'Sale', value: 'sale' },
            ]}
          />

          <Select
            label="Motivo del movimiento"
            withAsterisk
            data={delSentido.map((t) => ({ value: t.value, label: t.label }))}
            value={tipo}
            onChange={(v) => v && setTipo(v)}
          />

          <RenglonesPt
            filas={renglones}
            onChange={(f) => {
              setRenglones(f);
              setRepetido(null);
            }}
            sinOpciones="Sin coincidencias"
            // Código y nombre: se busca por cualquiera de los dos (pedido del 2026-10-26).
            opciones={(productos.data ?? []).map((x) => ({
              value: x.id,
              label: `${x.codigo_interno} · ${x.nombre}`,
            }))}
            conLote
            nota={(f) => notaDe(f, sentido === 'sale', tipo === 'SALIDA_VENTA')}
          />
          <Text size="sm" c="dimmed">
            El lote es el del envase: permite ubicar la mercadería en un retiro.
            {tipo === 'SALIDA_VENTA' ? ' Al registrar se abre el remito.' : ''}
          </Text>

          <Textarea
            label={exigeMotivo ? 'Motivo' : 'Observaciones'}
            withAsterisk={exigeMotivo}
            description={exigeMotivo ? 'Qué pasó.' : undefined}
            autosize
            minRows={2}
            value={motivo}
            onChange={(e) => setMotivo(e.currentTarget.value)}
          />

          {repetido ? (
            <Alert color="estadoEnAnalisis" variant="light" title="¿Lo cargás otra vez?">
              {repetido} Si es la misma mercadería, tocá «Cancelar»: ya está guardada.
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void guardar()}
              loading={registrar.isPending || revisando}
              disabled={
                !completos(renglones) ||
                (exigeMotivo && !motivo.trim()) ||
                (sentido === 'sale' &&
                  renglones.some((f) => noAlcanza(f, tipo === 'SALIDA_VENTA')))
              }
            >
              {repetido ? 'Es otra: registrar igual' : 'Registrar'}
            </Button>
          </Group>
        </Stack>
      </Modal>

      {remito ? (
        <ModalRemito
          key={remito.clave}
          abierto
          onCerrar={() => setRemito(null)}
          motivo={remito.motivo}
          depositoOrigenId={deposito.id}
          receptorInicial={remito.receptor}
          renglonesIniciales={remito.renglones.map((r) => {
            const p = (productos.data ?? []).find((x) => x.id === r.productoId);
            return {
              producto_id: r.productoId,
              codigo: p?.codigo_interno ?? '',
              descripcion: p?.nombre ?? '',
              cantidad: r.cantidad,
            };
          })}
        />
      ) : null}
      <ModalRemitosEmitidos
        abierto={verRemitos}
        onCerrar={() => setVerRemitos(false)}
        depositoId={deposito.id}
      />
    </>
  );
}

interface RenglonPt {
  clave: string;
  productoId: string | null;
  cantidad: number | string;
  lote: string;
}

interface NotaRenglon {
  texto: string;
  /** Lo pedido no alcanza: ese renglón es el que frena. */
  mal: boolean;
}

function renglonVacio(): RenglonPt {
  return { clave: crypto.randomUUID(), productoId: null, cantidad: '', lote: '' };
}

/** Los renglones listos para mandar, o null si a alguno le falta algo. */
function completos(filas: RenglonPt[]) {
  const listos = filas.flatMap((f) =>
    f.productoId && typeof f.cantidad === 'number' && f.cantidad > 0
      ? [{ productoId: f.productoId, cantidad: f.cantidad, lote: f.lote }]
      : [],
  );
  return listos.length > 0 && listos.length === filas.length ? listos : null;
}

/** Varios productos en un mismo movimiento (pedido del 2026-10-28). */
function RenglonesPt({
  filas,
  onChange,
  opciones,
  sinOpciones,
  maximo,
  conLote = false,
  nota,
}: {
  filas: RenglonPt[];
  onChange: (f: RenglonPt[]) => void;
  opciones: { value: string; label: string }[];
  sinOpciones: string;
  maximo?: (productoId: string | null) => number;
  conLote?: boolean;
  nota: (f: RenglonPt) => NotaRenglon | null;
}) {
  const cambiar = (clave: string, c: Partial<RenglonPt>) =>
    onChange(filas.map((f) => (f.clave === clave ? { ...f, ...c } : f)));
  return (
    <Stack gap="xs">
      {filas.map((f, i) => {
        const n = nota(f);
        return (
          <Stack key={f.clave} gap={4}>
            <Group align="flex-end" gap="xs" wrap="nowrap">
              <Select
                style={{ flex: 1 }}
                label={i === 0 ? 'Producto' : null}
                aria-label="Producto"
                searchable
                limit={60}
                nothingFoundMessage={sinOpciones}
                // Un producto va una sola vez: los ya elegidos no se ofrecen en otro renglón.
                data={opciones.filter(
                  (o) =>
                    o.value === f.productoId ||
                    !filas.some((x) => x.productoId === o.value),
                )}
                value={f.productoId}
                onChange={(v) => cambiar(f.clave, { productoId: v })}
              />
              <NumberInput
                w={110}
                label={i === 0 ? 'Unidades' : null}
                aria-label="Unidades"
                min={1}
                {...(maximo ? { max: maximo(f.productoId) } : {})}
                allowDecimal={false}
                hideControls
                value={f.cantidad}
                onChange={(v) => cambiar(f.clave, { cantidad: v })}
              />
              {conLote ? (
                <TextInput
                  w={110}
                  label={i === 0 ? 'Lote' : null}
                  aria-label="Lote"
                  value={f.lote}
                  onChange={(e) => cambiar(f.clave, { lote: e.currentTarget.value })}
                />
              ) : null}
              <ActionIcon
                size="input-sm"
                variant="subtle"
                color="gray"
                aria-label="Quitar producto"
                disabled={filas.length === 1}
                onClick={() => onChange(filas.filter((x) => x.clave !== f.clave))}
              >
                <IconTrash size={18} />
              </ActionIcon>
            </Group>
            {n ? (
              <Text size="sm" c={n.mal ? 'red' : 'dimmed'} fw={n.mal ? 600 : 400}>
                {n.mal ? 'No alcanza. ' : ''}
                {n.texto}
              </Text>
            ) : null}
          </Stack>
        );
      })}
      <Button
        variant="subtle"
        leftSection={<IconPlus size={18} />}
        style={{ alignSelf: 'flex-start' }}
        onClick={() => onChange([...filas, renglonVacio()])}
      >
        Agregar producto
      </Button>
    </Stack>
  );
}

/**
 * Historial de un producto en un depósito, como línea de tiempo: de dónde vino
 * cada ingreso y adónde fue cada egreso, con su lote y quién lo registró.
 * Solo lee el libro `movimientos_pt`; nada se edita desde acá (RN-54).
 */
function HistorialMovimientos({
  productoId,
  depositoId,
  nombreDeposito,
  ultimoMes = false,
}: {
  productoId: string;
  depositoId: string;
  nombreDeposito: (id: string) => string;
  ultimoMes?: boolean;
}) {
  const nomina = useNomina();
  const mueve = useTieneRol(
    'ENCARGADA_STOCK',
    'GERENCIA_PRODUCCION',
    'GERENCIA',
    'ADMINISTRACION',
    'VENTAS',
  );
  const anular = useAnularMovimientoPt();
  const [anulando, setAnulando] = useState<string | null>(null);
  const [porQue, setPorQue] = useState('');
  // Trae el producto en todos los depósitos: la otra punta de una
  // transferencia está en otro depósito.
  const todas = useMovimientosProductoPt(productoId);
  const refs = useReferenciasMovimientosPt(todas.data);
  const [cuantos, setCuantos] = useState(50);
  const [abiertoEn] = useState(() => Date.now());

  if (todas.isLoading) return <Skeleton h={240} />;
  // Un error no es «sin movimientos»: decirlo así escondía la falla.
  if (todas.isError) {
    return (
      <Alert color="red" variant="light" radius="md" title="No se pudo leer el historial">
        {mensajeError(todas.error)}
      </Alert>
    );
  }
  const desde = ultimoMes ? abiertoEn - 31 * 24 * 3600 * 1000 : 0;
  const visibles = (todas.data ?? []).filter(
    (m) => m.deposito_id === depositoId && new Date(m.ocurrido_en).getTime() >= desde,
  );
  if (visibles.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        {ultimoMes
          ? 'Sin movimientos en este depósito en el último mes.'
          : 'Sin movimientos en este depósito.'}
      </Text>
    );
  }
  const aca = nombreDeposito(depositoId);
  const anulados = new Set((todas.data ?? []).map((m) => m.anula_a_movimiento_id));

  return (
    <Stack gap="md">
      {/* La animación vive en global.css (.linea-tiempo): la línea se dibuja
          hacia abajo y cada movimiento entra cuando le llega, una sola vez. */}
      <Timeline className="linea-tiempo" bulletSize={28} lineWidth={2}>
        {visibles.slice(0, cuantos).map((m, i) => {
          // Escalonado sobre la tanda recién cargada, con tope: lo de más
          // abajo no hace esperar a nadie.
          const turno = Math.min(Math.max(i - (cuantos - 50), 0), 10);
          const entra = Number(m.cantidad) > 0;
          const etiqueta =
            m.tipo === 'TRANSFERENCIA_ENTRE_DEPOSITOS'
              ? entra
                ? 'Transferencia recibida'
                : 'Transferencia enviada'
              : (ETIQUETA_MOVIMIENTO_PT[m.tipo] ??
                m.tipo.replace(/_/g, ' ').toLowerCase());
          const orden = m.orden_id ? refs.data?.ordenes.get(m.orden_id) : undefined;
          const otraPunta = puntaExterna(m, todas.data ?? [], refs.data, nombreDeposito);
          return (
            <Timeline.Item
              key={m.id}
              data-entra={entra || undefined}
              style={{ '--lt-demora': `${turno * 55}ms` }}
              bullet={entra ? <IconArrowDown size={16} /> : <IconArrowUp size={16} />}
              title={
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <Text size="sm" fw={600}>
                    {etiqueta}
                  </Text>
                  <Text size="md" ff="monospace" fw={700}>
                    {entra ? '+' : ''}
                    {numero(Number(m.cantidad), 0)}
                  </Text>
                </Group>
              }
            >
              {/* De dónde vino → adónde fue; en negrita, la punta que no es
                  este depósito. */}
              <Group gap={6} wrap="wrap" align="center">
                <Text size="sm" fw={entra ? 600 : 400} c={entra ? 'inherit' : 'dimmed'}>
                  {entra ? otraPunta : aca}
                </Text>
                <IconArrowNarrowRight size={16} aria-label="a" />
                <Text size="sm" fw={entra ? 400 : 600} c={entra ? 'dimmed' : 'inherit'}>
                  {entra ? aca : otraPunta}
                </Text>
              </Group>
              <Text size="xs" c="dimmed">
                {fechaHora(m.ocurrido_en)}
                {' · '}
                {nomina.data?.get(m.registrado_por) ?? 'usuario sin nombre'}
              </Text>
              {orden ? (
                <Text size="xs">Lote {orden.numero_lote}</Text>
              ) : m.lote_texto ? (
                <Text size="xs">Lote {m.lote_texto}</Text>
              ) : null}
              {m.motivo ? (
                <Text size="xs" c="dimmed">
                  {m.motivo}
                </Text>
              ) : null}
              {anulados.has(m.id) ? (
                <Text size="xs" fw={600}>
                  Anulado
                </Text>
              ) : mueve && esMovimientoAMano(m) ? (
                anulando === m.id ? (
                  <Group gap="xs" mt={4} align="flex-end">
                    <TextInput
                      size="md"
                      label="Por qué se anula"
                      placeholder="Por ejemplo: lo cargué dos veces"
                      style={{ flex: 1 }}
                      value={porQue}
                      onChange={(e) => setPorQue(e.currentTarget.value)}
                    />
                    <Button
                      size="md"
                      color="red"
                      loading={anular.isPending}
                      disabled={porQue.trim().length < 3}
                      onClick={() =>
                        anular.mutate(
                          { m, motivo: porQue.trim() },
                          { onSuccess: () => setAnulando(null) },
                        )
                      }
                    >
                      Anular
                    </Button>
                    <Button size="md" variant="default" onClick={() => setAnulando(null)}>
                      No
                    </Button>
                  </Group>
                ) : (
                  <Button
                    size="sm"
                    variant="subtle"
                    color="red"
                    onClick={() => {
                      setAnulando(m.id);
                      setPorQue('');
                    }}
                  >
                    Anular
                  </Button>
                )
              ) : null}
            </Timeline.Item>
          );
        })}
      </Timeline>

      {visibles.length > cuantos ? (
        <Button variant="default" onClick={() => setCuantos((c) => c + 50)}>
          Ver más ({visibles.length - cuantos} restantes)
        </Button>
      ) : null}
    </Stack>
  );
}

/**
 * El rubro de la lista mayorista sin el texto de promoción: «SANITIZANTES PROMO
 * DESCUENTO» → «SANITIZANTES», «PINCELES (PROMO DECUENTO)» → «PINCELES».
 */
function rubroSinPromo(rubro: string | null | undefined) {
  const r = (rubro ?? '')
    .split(',')[0]!
    .replace(/\(.*?\)/g, '')
    .replace(/PROMO DESCUENTO/i, '')
    .replace(/[\s.]+$/, '')
    .trim();
  return r || 'Otros';
}

/** Código o nombre, sin distinguir mayúsculas. Vacío coincide con todo. */
function coincide(busqueda: string, codigo: string | undefined, nombre: string | null) {
  const q = busqueda.trim().toLowerCase();
  return (
    !q ||
    (codigo ?? '').toLowerCase().includes(q) ||
    (nombre ?? '').toLowerCase().includes(q)
  );
}

/**
 * Buscador de stock (pedido del 2026-11-02): filtra la tabla del depósito y,
 * para lo que acá no hay, dice cuánto hay en los otros depósitos.
 */
function BuscadorStock({
  busqueda,
  onBusqueda,
  productos,
  stock,
  depositoId,
  nombreDeposito,
  onMovimientos,
}: {
  busqueda: string;
  onBusqueda: (v: string) => void;
  productos: { id: string; codigo_interno: string; nombre: string; activo: boolean }[];
  stock: { producto_id: string; deposito_id: string; saldo: number }[];
  depositoId: string;
  nombreDeposito: (id: string) => string;
  onMovimientos: (p: { id: string; codigo_interno: string; nombre: string }) => void;
}) {
  const hay = busqueda.trim().length >= 2;
  const encontrados = hay
    ? productos.filter((p) => p.activo && coincide(busqueda, p.codigo_interno, p.nombre))
    : [];
  const saldo = (productoId: string, deposito: string) =>
    stock
      .filter((f) => f.producto_id === productoId && f.deposito_id === deposito)
      .reduce((a, f) => a + Number(f.saldo), 0);
  const sinStockAca = encontrados.filter((p) => saldo(p.id, depositoId) <= 0);

  return (
    <Stack gap="xs">
      <TextInput
        size="md"
        leftSection={<IconSearch size={18} />}
        placeholder="Buscar producto por código o nombre"
        value={busqueda}
        onChange={(e) => onBusqueda(e.currentTarget.value)}
      />
      {hay && encontrados.length === 0 ? (
        <Text size="sm" c="dimmed">
          Ningún producto con ese código o nombre.
        </Text>
      ) : null}
      {sinStockAca.slice(0, 15).map((p) => {
        const otros = [...new Set(stock.map((f) => f.deposito_id))]
          .filter((d) => d !== depositoId)
          .map((d) => ({ d, n: saldo(p.id, d) }))
          .filter((x) => x.n > 0);
        return (
          <Alert
            key={p.id}
            radius="md"
            variant="light"
            color={otros.length > 0 ? 'estadoEnAnalisis' : 'gray'}
            icon={<IconInfoCircle size={18} />}
          >
            <b>
              {p.codigo_interno} · {p.nombre}
            </b>
            : no hay en este depósito.{' '}
            {otros.length > 0
              ? `Hay ${otros.map((x) => `${numero(x.n, 0)} en ${nombreDeposito(x.d)}`).join(', ')}.`
              : 'Tampoco hay en otro depósito.'}{' '}
            {/* Pedido del 2026-11-30 (Naza): ver por qué se quedó sin stock. */}
            <Button
              size="compact-sm"
              variant="subtle"
              leftSection={<IconHistory size={14} />}
              onClick={() => onMovimientos(p)}
            >
              Movimientos del último mes
            </Button>
          </Alert>
        );
      })}
      {sinStockAca.length > 15 ? (
        <Text size="sm" c="dimmed">
          Y {sinStockAca.length - 15} más sin stock acá: afiná la búsqueda.
        </Text>
      ) : null}
    </Stack>
  );
}

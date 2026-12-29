import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import {
  IconArrowDown,
  IconArrowUp,
  IconInfoCircle,
  IconPlus,
} from '@tabler/icons-react';
import { FormularioProveedor } from '@/features/maestros/PaginaProveedores';
import { useProveedores } from '@/lib/consultas';
import {
  CONCEPTOS_RESUMEN,
  useRegistrarComprobanteProveedor,
  type RenglonResumen,
} from '@/lib/consultasCompras';
import {
  pesos,
  saldosPorEmpresa,
  useCuentaCorrienteProveedor,
  useRegistrarAjusteProveedor,
  type TipoAjuste,
} from '@/lib/consultasAdministracion';
import { leerDocumento, type DocumentoLeido } from '@/lib/comprobanteCompra';
import { desdeCalendario, fecha, fechaISO } from '@/lib/formato';
import {
  ErrorDeCarga,
  MONEDA,
  SelectorEmpresa,
  aNumero,
  r2,
  useEmpresas,
} from './compartidos';
import { LADOS_PROVEEDOR } from './SaldosEmpresa';
import { AdjuntarComprobante } from './DocumentoComprobante';

/** Elegir un proveedor activo, o darlo de alta ahí mismo. */
export function SelectorProveedor({
  etiqueta = 'Proveedor',
  value,
  onChange,
}: {
  etiqueta?: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const proveedores = useProveedores();
  const [alta, setAlta] = useState(false);
  if (alta)
    return (
      <FormularioProveedor
        onListo={(creado) => {
          if (creado) onChange(creado.id);
          setAlta(false);
        }}
      />
    );
  return (
    <Group gap="sm" align="flex-end">
      <Select
        label={etiqueta}
        withAsterisk
        searchable
        size="md"
        style={{ flex: 1, minWidth: 220 }}
        data={(proveedores.data ?? [])
          .filter((p) => p.activo)
          .map((p) => ({ value: p.id, label: p.razon_social }))}
        value={value}
        onChange={onChange}
      />
      <Button
        size="md"
        variant="default"
        leftSection={<IconPlus size={18} />}
        onClick={() => setAlta(true)}
      >
        Nuevo proveedor
      </Button>
    </Group>
  );
}

const AJUSTES: Record<
  TipoAjuste,
  { titulo: string; que: string; corrige: string; ejemplo: string }
> = {
  ACREEDOR: {
    titulo: 'Ajuste acreedor',
    que: 'Sube lo que le debemos. Corrige una orden de pago: se pagó de menos, o no se pagó.',
    corrige: 'Pago que corrige (opcional)',
    ejemplo: 'Ej.: se transfirió menos de lo cargado',
  },
  DEUDOR: {
    titulo: 'Ajuste deudor',
    que: 'Baja lo que le debemos. Corrige una factura de compra que estaba de más.',
    corrige: 'Factura que corrige (opcional)',
    ejemplo: 'Ej.: facturó una caja que no llegó',
  },
};

/** «Le debemos $ 100», «A nuestro favor $ 100». El importe no se corta en dos renglones. */
const enPalabras = (saldo: number) =>
  `${saldo < 0 ? LADOS_PROVEEDOR.favor : LADOS_PROVEEDOR.debe} ${pesos(Math.abs(saldo)).replace(' ', '\u00a0')}`;

/** Ajuste de la cuenta corriente (D-ajustes-proveedores-1). Montarlo al abrir. */
export function ModalAjuste({
  tipo,
  proveedorId,
  nombre,
  onCerrar,
}: {
  tipo: TipoAjuste;
  /** Sin proveedor se elige acá. */
  proveedorId?: string;
  nombre?: string;
  onCerrar: () => void;
}) {
  const t = AJUSTES[tipo];
  const sube = tipo === 'ACREEDOR';
  const registrar = useRegistrarAjusteProveedor();
  const empresas = useEmpresas();
  const [elegido, setElegido] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<string | null>(null);
  const [dia, setDia] = useState<Date | null>(new Date());
  const [importe, setImporte] = useState<number | string>('');
  const [corrige, setCorrige] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const prov = proveedorId ?? elegido;
  const cc = useCuentaCorrienteProveedor(prov);

  const monto = r2(aNumero(importe));
  const saldo = saldosPorEmpresa(cc.data ?? []).get(empresa ?? '') ?? 0;
  const queda = r2(saldo + (sube ? monto : -monto));
  const opciones = (cc.data ?? []).flatMap((m) => {
    const id = sube
      ? m.pago_id
      : m.movimiento === 'COMPROBANTE'
        ? m.comprobante_id
        : null;
    if (!id || m.empresa !== empresa) return [];
    const label = [m.referencia, fecha(m.fecha), pesos(sube ? m.haber : m.debe)];
    return [{ value: id, label: label.filter(Boolean).join(' · ') }];
  });
  const iso = fechaISO(dia);

  return (
    <Modal
      opened
      onClose={onCerrar}
      title={nombre ? `${t.titulo} de ${nombre}` : t.titulo}
      size="lg"
      centered
    >
      <Stack gap="md">
        <Alert
          variant="light"
          color="azul"
          icon={sube ? <IconArrowUp size={20} /> : <IconArrowDown size={20} />}
          title={t.que}
        >
          No mueve plata de la caja ni del banco, ni el stock, ni el IVA.
          {sube
            ? ''
            : ' Si el proveedor mandó una nota de crédito, cargá la nota y no el ajuste.'}
        </Alert>
        {proveedorId ? null : (
          <SelectorProveedor
            value={elegido}
            onChange={(id) => {
              setElegido(id);
              setCorrige(null);
            }}
          />
        )}
        <SelectorEmpresa
          titulo="¿En la cuenta de qué empresa?"
          value={empresa}
          onChange={(e) => {
            setEmpresa(e);
            setCorrige(null);
          }}
        />
        <Group grow>
          <DateInput
            size="md"
            label="Fecha"
            valueFormat="DD/MM/YYYY"
            maxDate={new Date()}
            value={dia}
            onChange={(v) => setDia(desdeCalendario(v))}
          />
          <NumberInput
            size="md"
            label="Importe"
            withAsterisk
            {...MONEDA}
            value={importe}
            onChange={setImporte}
          />
        </Group>
        <Select
          size="md"
          label={t.corrige}
          clearable
          searchable
          disabled={!prov || !empresa}
          nothingFoundMessage="No hay ninguno en esta empresa"
          data={opciones}
          value={corrige}
          onChange={setCorrige}
        />
        <TextInput
          size="md"
          label="Motivo"
          withAsterisk
          placeholder={t.ejemplo}
          value={motivo}
          onChange={(e) => setMotivo(e.currentTarget.value)}
        />
        {cc.isError ? <ErrorDeCarga error={cc.error} /> : null}
        {cc.isSuccess && empresa ? (
          <Paper withBorder p="md" role="status" aria-label="Cómo queda el saldo">
            <Text size="sm" c="dimmed">
              Con {empresas.nombre(empresa)}, ahora: {enPalabras(saldo)}
            </Text>
            <Text fw={700}>Después del ajuste: {enPalabras(queda)}</Text>
          </Paper>
        ) : null}
        <Group justify="flex-end">
          <Button size="md" variant="default" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="md"
            loading={registrar.isPending}
            disabled={
              !cc.isSuccess || !empresa || !iso || monto <= 0 || motivo.trim().length < 3
            }
            onClick={() =>
              prov &&
              empresa &&
              iso &&
              registrar.mutate(
                {
                  tipo,
                  proveedor_id: prov,
                  empresa,
                  fecha: iso,
                  importe: monto,
                  motivo: motivo.trim(),
                  corrige,
                },
                { onSuccess: onCerrar },
              )
            }
          >
            Guardar ajuste
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

type Concepto = RenglonResumen['concepto'];
/** Lo escrito en un renglón. Sin tocar la alícuota, el mantenimiento va al 21 %. */
interface Escrito {
  importe?: number | string;
  alicuota?: string;
  /** Solo si se corrigió a mano. */
  iva?: number | string | undefined;
}

/**
 * Resumen de la tarjeta corporativa: lo que cobra el banco, renglón por renglón.
 * Es un comprobante de compra del banco. Montarlo al abrir.
 */
export function ModalResumenBancario({ onCerrar }: { onCerrar: () => void }) {
  const registrar = useRegistrarComprobanteProveedor();
  const [banco, setBanco] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<string | null>(null);
  const [dia, setDia] = useState<Date | null>(null);
  const [vence, setVence] = useState<Date | null>(null);
  const [referencia, setReferencia] = useState('');
  const [escritos, setEscritos] = useState<Partial<Record<Concepto, Escrito>>>({});
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leido, setLeido] = useState<DocumentoLeido | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorDoc, setErrorDoc] = useState<string | null>(null);
  const lectura = useRef(0);

  const adjuntar = async (nuevo: File | null) => {
    const turno = ++lectura.current;
    setArchivo(null);
    setLeido(null);
    setErrorDoc(null);
    setLeyendo(nuevo !== null);
    if (!nuevo) return;
    try {
      const doc = await leerDocumento(nuevo, false);
      if (turno !== lectura.current) return;
      setArchivo(nuevo);
      setLeido(doc);
    } catch (e) {
      if (turno !== lectura.current) return;
      setErrorDoc(
        e instanceof Error && e.message ? e.message : 'No se pudo abrir el archivo.',
      );
    } finally {
      if (turno === lectura.current) setLeyendo(false);
    }
  };

  const cambiar = (c: Concepto, v: Escrito) =>
    setEscritos((antes) => ({ ...antes, [c]: { ...antes[c], ...v } }));
  const alicuotaDe = (c: Concepto) =>
    escritos[c]?.alicuota ?? (c === 'MANTENIMIENTO' ? '21' : '0');
  const ivaDe = (c: Concepto) => {
    const e = escritos[c];
    if (e?.iva !== undefined) return e.iva;
    const n = aNumero(e?.importe ?? '');
    return n ? r2((n * Number(alicuotaDe(c))) / 100) : '';
  };
  const detalle = CONCEPTOS_RESUMEN.flatMap(({ id, conIva }): RenglonResumen[] => {
    const importe = r2(aNumero(escritos[id]?.importe ?? ''));
    if (importe <= 0) return [];
    const alicuota = conIva ? Number(alicuotaDe(id)) : 0;
    return alicuota
      ? [{ concepto: id, importe, alicuota, iva: r2(aNumero(ivaDe(id))) }]
      : [{ concepto: id, importe }];
  });
  const total = r2(detalle.reduce((a, r) => a + r.importe + (r.iva ?? 0), 0));
  const sinIva = detalle.some((r) => r.alicuota && !r.iva);
  const iso = fechaISO(dia);

  return (
    <Modal opened onClose={onCerrar} title="Resumen bancario" size="lg" centered>
      <Stack gap="md">
        <Alert
          variant="light"
          color="azul"
          icon={<IconInfoCircle size={20} />}
          title="Solo lo que cobra el banco por la tarjeta"
        >
          Mantenimiento, intereses e impuestos, como figuran en el PDF del resumen. Las
          compras hechas con la tarjeta no van acá: cargá la factura de cada proveedor con
          «Cargar factura».
        </Alert>
        <SelectorProveedor etiqueta="Banco" value={banco} onChange={setBanco} />
        <AdjuntarComprobante
          resumen
          archivo={archivo}
          leyendo={leyendo}
          leido={leido}
          error={errorDoc}
          proveedorCuit={null}
          onArchivo={(a) => void adjuntar(a)}
        />
        <SelectorEmpresa
          titulo="¿A nombre de quién está la tarjeta?"
          value={empresa}
          onChange={setEmpresa}
        />
        <SimpleGrid cols={{ base: 1, xs: 3 }}>
          <DateInput
            size="md"
            label="Fecha del resumen"
            withAsterisk
            valueFormat="DD/MM/YYYY"
            value={dia}
            onChange={(v) => setDia(desdeCalendario(v))}
          />
          <DateInput
            size="md"
            label="Vence el pago"
            valueFormat="DD/MM/YYYY"
            clearable
            value={vence}
            onChange={(v) => setVence(desdeCalendario(v))}
          />
          <TextInput
            size="md"
            label="N.° de resumen"
            withAsterisk
            placeholder="O últimos 4 de la tarjeta"
            value={referencia}
            onChange={(e) => setReferencia(e.currentTarget.value)}
          />
        </SimpleGrid>
        {CONCEPTOS_RESUMEN.filter((c) => c.conIva).map(({ id, nombre }) => (
          <SimpleGrid
            key={id}
            cols={{ base: 1, xs: 3 }}
            style={{ alignItems: 'end' }}
            role="group"
            aria-label={nombre}
          >
            <NumberInput
              size="md"
              label={`${nombre}, sin IVA`}
              {...MONEDA}
              value={escritos[id]?.importe ?? ''}
              onChange={(importe) => cambiar(id, { importe })}
            />
            <Select
              size="md"
              label="Alícuota"
              allowDeselect={false}
              data={[
                { value: '0', label: 'Sin IVA' },
                { value: '21', label: '21 %' },
                { value: '10.5', label: '10,5 %' },
                { value: '27', label: '27 %' },
              ]}
              value={alicuotaDe(id)}
              onChange={(v) => cambiar(id, { alicuota: v ?? '0', iva: undefined })}
            />
            {alicuotaDe(id) === '0' ? null : (
              <NumberInput
                size="md"
                label="IVA"
                {...MONEDA}
                value={ivaDe(id)}
                onChange={(iva) => cambiar(id, { iva })}
              />
            )}
          </SimpleGrid>
        ))}
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          {CONCEPTOS_RESUMEN.filter((c) => !c.conIva).map(({ id, nombre }) => (
            <NumberInput
              key={id}
              size="md"
              label={nombre}
              {...MONEDA}
              value={escritos[id]?.importe ?? ''}
              onChange={(importe) => cambiar(id, { importe })}
            />
          ))}
        </SimpleGrid>
        <Group justify="space-between">
          <Text fw={700}>Total {pesos(total)}</Text>
          <Button
            size="md"
            loading={registrar.isPending}
            disabled={
              !banco ||
              !empresa ||
              !iso ||
              referencia.trim() === '' ||
              total <= 0 ||
              sinIva ||
              leyendo
            }
            onClick={() =>
              banco &&
              iso &&
              registrar.mutate(
                {
                  tipo: 'RESUMEN_BANCARIO',
                  proveedor_id: banco,
                  empresa,
                  fecha: iso,
                  vencimiento_pago: fechaISO(vence),
                  referencia: referencia.trim(),
                  detalle,
                  importe_total: total,
                  adjunto: archivo,
                },
                { onSuccess: onCerrar },
              )
            }
          >
            Cargar resumen
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

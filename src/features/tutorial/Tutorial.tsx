import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, List, Modal, Stack, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconArrowRight } from '@tabler/icons-react';
import { useSesion } from '@/features/auth/sesion';
import Stepper, { Step } from '@/vendor/reactbits/Stepper';
import { claveVisto, TUTORIALES, tutorialesDe } from './catalogo';
import type { TutorialDef } from './tipos';

const EVENTO = 'nailshow:abrir-tutorial';

/** Abre un tutorial desde cualquier parte (menú, encabezado). */
export function abrirTutorial(id: string) {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: id }));
}

/**
 * Si ya lo vio en este navegador. Es comodidad de pantalla, no un dato de
 * negocio: si no se puede guardar, se vuelve a mostrar.
 */
function visto(id: string, usuario: string | null | undefined): boolean {
  try {
    return localStorage.getItem(claveVisto(id, usuario)) === '1';
  } catch {
    return false;
  }
}

function marcarVisto(id: string, usuario: string | null | undefined) {
  try {
    localStorage.setItem(claveVisto(id, usuario), '1');
  } catch {
    /* sin almacenamiento: se vuelve a mostrar, no pasa nada */
  }
}

/** Los tutoriales del usuario actual, para el menú y los botones. */
export function useTutoriales(): TutorialDef[] {
  const { claims } = useSesion();
  return tutorialesDe(claims?.roles ?? []);
}

/** Botón «Tutorial» del encabezado de la pantalla actual, si hay uno. */
export function useTutorialDeLaPantalla(): TutorialDef | undefined {
  const { pathname } = useLocation();
  return useTutoriales().find((t) => t.botonEn.includes(pathname));
}

function TutorialModal({ def, onCerrar }: { def: TutorialDef; onCerrar: () => void }) {
  const navegar = useNavigate();
  const chico = useMediaQuery('(max-width: 48em)');
  return (
    <Modal
      opened
      onClose={onCerrar}
      size="xl"
      fullScreen={!!chico}
      title={<Text fw={800}>{def.titulo}</Text>}
    >
      <Stepper
        onFinalStepCompleted={onCerrar}
        backButtonText="Atrás"
        nextButtonText="Siguiente"
        completeButtonText="Terminar"
        accentColor="#be4bdb"
        indicator="dots"
        width="100%"
        radius={18}
        theme="light"
      >
        {def.pasos.map((p, i) => (
          <Step key={p.titulo}>
            <Stack gap="sm" py="xs">
              <Text size="sm" c="dimmed">
                {i + 1} de {def.pasos.length}
              </Text>
              <Title order={3}>{p.titulo}</Title>
              <Text size="lg">{p.resumen}</Text>
              {p.pasos?.length ? (
                <List type="ordered" spacing="sm" size="md">
                  {p.pasos.map((t) => (
                    <List.Item key={t}>{t}</List.Item>
                  ))}
                </List>
              ) : null}
              {p.ruta ? (
                <Button
                  variant="light"
                  size="md"
                  rightSection={<IconArrowRight size={18} />}
                  onClick={() => {
                    onCerrar();
                    void navegar(p.ruta!);
                  }}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Ir a esta pantalla
                </Button>
              ) : null}
            </Stack>
          </Step>
        ))}
      </Stepper>
    </Modal>
  );
}

/**
 * Monta los tutoriales: se abre solo la primera vez que el usuario entra a la
 * pantalla del tutorial, y a pedido con `abrirTutorial(id)`. Va una sola vez,
 * dentro del Layout.
 */
export function TutorialesHost() {
  const { claims } = useSesion();
  const { pathname } = useLocation();
  const [pedido, setPedido] = useState<string | null>(null);
  const [vistosAhora, setVistosAhora] = useState<string[]>([]);
  const usuario = claims?.usuario_id;

  useEffect(() => {
    const alPedir = (e: Event) => setPedido((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO, alPedir);
    return () => window.removeEventListener(EVENTO, alPedir);
  }, []);

  const propios = tutorialesDe(claims?.roles ?? []);
  const automatico = propios.find(
    (t) => t.abrirEn === pathname && !vistosAhora.includes(t.id) && !visto(t.id, usuario),
  );
  const id = pedido ?? automatico?.id ?? null;
  const def = id ? TUTORIALES.find((t) => t.id === id) : undefined;
  if (!def || !propios.includes(def)) return null;

  return (
    <TutorialModal
      key={def.id}
      def={def}
      onCerrar={() => {
        marcarVisto(def.id, usuario);
        setVistosAhora((v) => [...v, def.id]);
        setPedido(null);
      }}
    />
  );
}

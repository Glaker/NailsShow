import { type ReactNode, useEffect, useRef, useState } from 'react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { ModalsProvider } from '@mantine/modals';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { resolverVariables, theme } from './theme';
import { ProveedorSesion, useSesion } from '@/features/auth/sesion';
import { ProveedorVistaMoneda } from '@/features/costos/vistaMoneda';

/**
 * Al salir se vacía la caché de consultas: en una tablet compartida, lo que
 * trajo la persona anterior no tiene que verse (ni siquiera un instante) con
 * la sesión de la siguiente. La sesión vencida conserva los claims, así que
 * reingresar con la misma cuenta no la vacía.
 */
function VaciarCacheAlSalir() {
  const { claims } = useSesion();
  const queryClient = useQueryClient();
  const id = claims?.usuario_id ?? null;
  const previo = useRef(id);
  useEffect(() => {
    if (previo.current && !id) queryClient.clear();
    previo.current = id;
  }, [id, queryClient]);
  return null;
}

/**
 * Proveedores de la aplicación.
 *
 * Orden: Mantine por fuera (los modales y notificaciones necesitan su contexto
 * de tema), después la sesión, después React Query, y el Router por dentro.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            /*
             * Sin refetch automático al volver a la ventana. En planta la
             * tablet pierde y recupera foco todo el tiempo, y un refresco a
             * mitad de carga de un registro haría perder lo tipeado.
             */
            refetchOnWindowFocus: false,
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <MantineProvider
      theme={theme}
      cssVariablesResolver={resolverVariables}
      defaultColorScheme="light"
    >
      <Notifications position="top-right" limit={3} />
      <ModalsProvider>
        <ProveedorSesion>
          <QueryClientProvider client={queryClient}>
            <VaciarCacheAlSalir />
            <ProveedorVistaMoneda>
              <BrowserRouter>{children}</BrowserRouter>
            </ProveedorVistaMoneda>
          </QueryClientProvider>
        </ProveedorSesion>
      </ModalsProvider>
    </MantineProvider>
  );
}

import type { Rol } from '@/features/auth/sesion';

/** Una pantalla del tutorial: qué es, para qué sirve y cómo se carga cada cosa. */
export interface PasoTutorial {
  titulo: string;
  /** Una o dos oraciones: qué es y para qué la usa quien lo lee. */
  resumen: string;
  /** Qué se toca y qué se escribe, en orden. Dos frases por paso, como mucho. */
  pasos?: string[];
  /** Pantalla de la app a la que lleva el botón «Ir a esta pantalla». */
  ruta?: string;
}

/**
 * Un tutorial guiado para un rol. Sumar uno para otro rol es agregar un
 * archivo de datos y listarlo en `catalogo.ts`: el componente es el mismo.
 */
export interface TutorialDef {
  /** Identificador estable: es parte de la marca de «ya lo vio». */
  id: string;
  titulo: string;
  /** Roles que lo ven (alcanza con tener uno). */
  roles: Rol[];
  /** Se abre solo la primera vez que el usuario entra a esta ruta (pathname exacto). */
  abrirEn: string;
  /** Muestra el botón «Tutorial» en el encabezado de estas rutas (pathname exacto). */
  botonEn: string[];
  pasos: PasoTutorial[];
}

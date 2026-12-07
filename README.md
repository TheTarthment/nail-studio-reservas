<p align="center">
  <img src="public/logo.svg" alt="Nail Studio" width="320">
</p>

# Nail Studio · Sistema de reservas

Aplicación web para un estudio de manicure: las clientas **agendan su hora online** y la dueña **administra su agenda y sus finanzas** desde un solo lugar. *Nail Studio* es un nombre genérico: no corresponde a ningún negocio real.

> 🔗 **Demo:** https://nail-studio-reservas.vercel.app
> 👀 Para ver el panel de administración sin cuenta, usa el botón **"Ver el panel de administración"** del aviso superior: carga datos de ejemplo que no se guardan.

<!-- Capturas: página de reservas, panel admin y reporte de caja -->

## El problema

Muchos estudios pequeños agendan por WhatsApp y llevan las cuentas a mano en un Excel: horas que se cruzan, clientas que no reciben confirmación y ninguna visibilidad real de cuánto se gana al mes después de gastos.

## La solución

### Para las clientas
- Reserva en 3 pasos: servicio (tarjetas con precio) → fecha y hora (solo horas libres) → datos.
- **Disponibilidad inteligente:** cada servicio dura 2 horas y solo se ofrecen horarios que no chocan con otras citas o bloqueos.
- Correo automático de **confirmación** y de **cancelación**.
- "Mis citas": ve y cancela sus próximas reservas desde el mismo dispositivo, sin crear cuenta.

### Para la dueña (`/admin`)
- Agenda de citas pendientes y botón **Terminar** que la marca como pagada y abre WhatsApp con un mensaje de agradecimiento.
- Gestión de servicios con **precio de venta y costo de insumos**.
- Bloqueo de horas sueltas o días completos.
- **Caja mensual:** ventas, gastos fijos + variables y ganancia líquida.
- Resumen con citas de hoy, pendientes, ventas y ganancia del mes, más un gráfico de **ventas por servicio**.
- Exportación a **Excel** con una hoja de resumen y una hoja por servicio.

### Modo portafolio
- Con `NEXT_PUBLIC_MODO_DEMO=true` el sitio muestra un aviso de demostración y permite recorrer el panel de administración con datos de ejemplo generados a partir de la fecha actual, sin iniciar sesión y sin tocar la base de datos.

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Rutas API de Next.js, Nodemailer (Gmail) |
| Base de datos y auth | Supabase (PostgreSQL, Row Level Security, Supabase Auth) |
| Reportes | SheetJS (xlsx) |
| Deploy | Vercel |

## Decisiones técnicas destacadas

- **Seguridad con RLS:** la clave pública de Supabase no da acceso a datos personales. Las clientas solo pueden ejecutar funciones acotadas (`horas_ocupadas`, `reservar_cita`, `mis_citas`, `cancelar_cita`); el panel admin requiere iniciar sesión con Supabase Auth **y** estar en la tabla `admins`.
- **Sin reservas duplicadas:** la validación de choques ocurre dentro de PostgreSQL con un candado por día (`pg_advisory_xact_lock`), así dos personas no pueden tomar la misma hora aunque reserven en el mismo segundo.
- **Cancelación con token secreto:** cada reserva tiene un UUID que solo conoce el navegador de quien reservó; nadie puede cancelar citas ajenas.
- **Zona horaria explícita** (`America/Santiago`) en servidor y cliente para no permitir reservas en el pasado.
- **Correos seguros:** credenciales en variables de entorno, HTML escapado y el correo solo se envía a quien acaba de reservar (no hay un endpoint de envío abierto).

## Estructura

```
app/
  page.tsx              # Página pública de reservas
  admin/page.tsx        # Panel de administración
  api/reservar/route.ts # Crea la reserva y envía confirmación
  api/cancelar/route.ts # Cancela con token y envía aviso
lib/
  config.ts             # Horarios, duración, nombre del negocio
  fechas.ts             # Zona horaria y cálculo de disponibilidad
  email.ts              # Plantillas y envío de correos
  supabase.ts           # Clientes de Supabase
supabase/schema.sql     # Tablas, políticas RLS, funciones y datos iniciales
```

## Publicarlo en Vercel

1. Prepara Supabase (pasos 1 y 2 de la sección siguiente).
2. En [vercel.com/new](https://vercel.com/new) importa este repositorio.
3. En **Environment Variables** agrega las variables de `.env.example` (como mínimo `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_KEY` y `NEXT_PUBLIC_NOMBRE_NEGOCIO`).
4. Pulsa **Deploy**.

## Cómo correrlo localmente

1. Crea un proyecto gratis en [supabase.com](https://supabase.com) y ejecuta `supabase/schema.sql` en el **SQL Editor** (cambia antes el correo de admin).
2. En Supabase → **Authentication → Users → Add user**, crea el usuario admin con ese mismo correo.
3. Copia `.env.example` como `.env.local` y completa los valores.
4. Instala y ejecuta:
   ```bash
   npm install
   npm run dev
   ```
5. Abre http://localhost:3000 (y http://localhost:3000/admin para el panel).

## Autor

**Martín Castro** — Diseñador web · [GitHub](https://github.com/TheTarthment)

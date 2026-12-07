// Datos de ejemplo para el modo demo del panel de administración.
// Se generan a partir de la fecha de hoy, así la demo siempre se ve "al día".
import { HORARIOS_BASE } from './config';
import { ahoraEnChile, sumarDias } from './fechas';
import type { Cita, Servicio } from './types';

export const SERVICIOS_DEMO: Servicio[] = [
  { id: 'demo-s1', nombre: 'Esmaltado Permanente', precio: 14000, costo: 850, activo: true },
  { id: 'demo-s2', nombre: 'Permanente + Baño de Gel', precio: 20000, costo: 1200, activo: true },
  { id: 'demo-s3', nombre: 'Polygel', precio: 25000, costo: 2500, activo: true },
  { id: 'demo-s4', nombre: 'Pedicure Completo', precio: 17000, costo: 1500, activo: true },
  { id: 'demo-s5', nombre: 'Parafinoterapia', precio: 5000, costo: 800, activo: true },
  { id: 'demo-s6', nombre: 'Retiro Polygel', precio: 8000, costo: 400, activo: true },
];

const CLIENTAS = [
  'Valentina Rojas', 'Camila Soto', 'Fernanda Muñoz', 'Javiera Díaz', 'Antonia Pérez',
  'Catalina González', 'Isidora Silva', 'Martina Fuentes', 'Constanza Morales', 'Josefa Castillo',
  'Francisca Reyes', 'Daniela Herrera', 'Sofía Araya', 'Trinidad Vargas', 'Florencia Núñez',
];

// Pequeño generador pseudoaleatorio con semilla, para que la demo sea estable
function generador(semilla: number) {
  let x = semilla;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

function crearCita(id: number, azar: () => number, fecha: string, hora: string, estado: Cita['estado']): Cita {
  const cliente = CLIENTAS[Math.floor(azar() * CLIENTAS.length)];
  const servicio = SERVICIOS_DEMO[Math.floor(azar() * SERVICIOS_DEMO.length)].nombre;
  const usuario = cliente.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(' ', '.');
  const telefono = `+56 9 ${Math.floor(1000 + azar() * 8999)} ${Math.floor(1000 + azar() * 8999)}`;
  return {
    id: `demo-c${id}`,
    cliente,
    email: `${usuario}@correo.cl`,
    telefono,
    fecha,
    hora: `${hora}:00`,
    duracion_horas: 2,
    servicio,
    estado,
  };
}

export function citasDemo(): Cita[] {
  const hoy = ahoraEnChile().fecha;
  const azar = generador(Number(hoy.replace(/-/g, '')));
  const turnos = ['10:00', '12:00', '15:00', '17:00'];
  const citas: Cita[] = [];
  let id = 1;

  // Días pasados de este mes (y del anterior si el mes recién empieza): citas terminadas
  const diaDelMes = Number(hoy.slice(8, 10));
  const diasAtras = Math.max(diaDelMes - 1, 12);
  for (let i = diasAtras; i >= 1; i--) {
    const fecha = sumarDias(hoy, -i);
    const cantidad = 2 + Math.floor(azar() * 2);
    turnos.slice(0, cantidad).forEach(hora => citas.push(crearCita(id++, azar, fecha, hora, 'completada')));
  }

  // Próximos 7 días: citas pendientes
  for (let i = 0; i <= 7; i++) {
    const fecha = sumarDias(hoy, i);
    const cantidad = i === 0 ? 2 : 1 + Math.floor(azar() * 3);
    turnos.slice(4 - cantidad).forEach(hora => citas.push(crearCita(id++, azar, fecha, hora, 'pendiente')));
  }

  // Un bloqueo de ejemplo
  citas.push({
    id: `demo-c${id}`, cliente: '⛔ BLOQUEO', email: null, telefono: null,
    fecha: sumarDias(hoy, 9), hora: `${HORARIOS_BASE[0]}:00`, duracion_horas: HORARIOS_BASE.length,
    servicio: 'BLOQUEADO', estado: 'bloqueado',
  });

  return citas;
}

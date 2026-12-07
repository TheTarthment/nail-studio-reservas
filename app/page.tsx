"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { NEGOCIO, DIAS_MAXIMOS_RESERVA, DURACION_SERVICIO_HORAS, MODO_DEMO } from '@/lib/config';
import { ahoraEnChile, calcularHorasLibres, fechaLarga, sumarDias } from '@/lib/fechas';
import type { MiCita, Ocupacion, Servicio } from '@/lib/types';
import { Calendar, User, Sparkles, Trash2, Phone, CheckCircle, Clock, Mail, Shield, MailCheck, CalendarX } from 'lucide-react';

// Los códigos de las reservas se guardan en este navegador
const CLAVE_LOCAL = 'mis_reservas_tokens';

function leerTokens(): string[] {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_LOCAL) || '[]');
    return Array.isArray(valor) ? valor.filter(t => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

function guardarTokens(tokens: string[]) {
  try {
    localStorage.setItem(CLAVE_LOCAL, JSON.stringify(tokens.slice(-50)));
  } catch {
    // Navegador sin almacenamiento (modo privado, etc.): no pasa nada
  }
}

type Aviso = { tipo: 'ok' | 'error'; texto: string } | null;

const FORM_VACIO = { cliente: '', email: '', telefono: '', fecha: '', hora: '', servicio: '' };

const pesos = (n: number) => '$' + n.toLocaleString('es-CL');

function Paso({ numero, titulo }: { numero: number; titulo: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-3">
      <span className="w-6 h-6 rounded-full bg-rose-400/15 text-rose-300 text-xs font-semibold flex items-center justify-center">{numero}</span>
      <h3 className="text-sm font-semibold text-neutral-200">{titulo}</h3>
    </div>
  );
}

export default function Home() {
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [misCitas, setMisCitas] = useState<MiCita[]>([]);
  const [loading, setLoading] = useState(true);
  const [horasDisponibles, setHorasDisponibles] = useState<string[]>([]);
  const [cargandoHoras, setCargandoHoras] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [recargarHoras, setRecargarHoras] = useState(0);
  const [form, setForm] = useState(FORM_VACIO);

  // Se calcula recién en el navegador (después de cargar) para que la fecha
  // mínima sea siempre "hoy" y no la fecha en que se publicó la página.
  const hoy = loading ? undefined : ahoraEnChile().fecha;
  const fechaMaxima = hoy ? sumarDias(hoy, DIAS_MAXIMOS_RESERVA) : undefined;
  const precio = servicios.find(s => s.nombre === form.servicio)?.precio ?? 0;

  // 1. Cargar servicios y mis próximas citas
  useEffect(() => {
    const cargar = async () => {
      const { data: servs } = await supabase
        .from('servicios').select('*').eq('activo', true).order('nombre');
      if (servs && servs.length > 0) {
        setServicios(servs);
        setForm(f => ({ ...f, servicio: f.servicio || servs[0].nombre }));
      }

      const tokens = leerTokens();
      if (tokens.length > 0) {
        const { data: citas } = await supabase.rpc('mis_citas', { p_tokens: tokens });
        if (citas) {
          setMisCitas(citas);
          // Limpia códigos de citas que ya pasaron o fueron canceladas
          guardarTokens((citas as MiCita[]).map(c => c.token));
        }
      }
      setLoading(false);
    };
    cargar();
  }, []);

  // 2. Calcular horas disponibles cuando cambia la fecha
  useEffect(() => {
    if (!form.fecha) return;
    let cancelado = false;
    const calcular = async () => {
      const { data, error } = await supabase.rpc('horas_ocupadas', { p_fecha: form.fecha });
      if (cancelado) return;
      if (error) {
        setAviso({ tipo: 'error', texto: 'No se pudo cargar la disponibilidad. Intenta de nuevo.' });
        setHorasDisponibles([]);
      } else {
        setHorasDisponibles(calcularHorasLibres(form.fecha, (data ?? []) as Ocupacion[]));
      }
      setCargandoHoras(false);
    };
    calcular();
    return () => { cancelado = true; };
  }, [form.fecha, recargarHoras]);

  const cambiarFecha = (fecha: string) => {
    setForm(f => ({ ...f, fecha, hora: '' }));
    setCargandoHoras(Boolean(fecha));
    if (!fecha) setHorasDisponibles([]);
  };

  // 3. Guardar reserva (toda la validación real ocurre en el servidor)
  const guardarReserva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fecha || !form.hora) {
      setAviso({ tipo: 'error', texto: 'Elige una fecha y una hora.' });
      return;
    }
    setEnviando(true);
    setAviso(null);
    try {
      const res = await fetch('/api/reservar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const datos = await res.json();
      if (!res.ok) {
        setAviso({ tipo: 'error', texto: datos.error || 'No se pudo reservar.' });
        setRecargarHoras(n => n + 1);
        setCargandoHoras(true);
        return;
      }

      guardarTokens([...leerTokens(), datos.token]);
      setMisCitas(prev =>
        [...prev, { token: datos.token, cliente: datos.cliente, fecha: datos.fecha, hora: datos.hora, servicio: datos.servicio }]
          .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
      );
      setAviso({
        tipo: 'ok',
        texto: datos.correoEnviado
          ? '¡Reserva lista! Te enviamos la confirmación por correo.'
          : '¡Reserva lista! Tu hora quedó guardada.',
      });
      setForm(f => ({ ...f, cliente: '', email: '', telefono: '', hora: '' }));
      setRecargarHoras(n => n + 1);
      setCargandoHoras(true);
    } catch {
      setAviso({ tipo: 'error', texto: 'Error de conexión. Revisa tu internet e intenta de nuevo.' });
    } finally {
      setEnviando(false);
    }
  };

  const cancelarCita = async (cita: MiCita) => {
    if (!confirm('¿Cancelar esta reserva? El horario quedará libre.')) return;
    try {
      const res = await fetch('/api/cancelar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cita.token }),
      });
      const datos = await res.json();
      if (!res.ok && res.status !== 404) {
        setAviso({ tipo: 'error', texto: datos.error || 'No se pudo cancelar.' });
        return;
      }
      setMisCitas(prev => prev.filter(c => c.token !== cita.token));
      guardarTokens(leerTokens().filter(t => t !== cita.token));
      setAviso({ tipo: 'ok', texto: res.ok ? 'Cita cancelada. El horario quedó libre.' : 'Esa cita ya no estaba activa.' });
      if (form.fecha === cita.fecha) {
        setRecargarHoras(n => n + 1);
        setCargandoHoras(true);
      }
    } catch {
      setAviso({ tipo: 'error', texto: 'Error de conexión. Intenta de nuevo.' });
    }
  };

  const inputClase = 'w-full bg-neutral-950 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 outline-none focus:border-rose-400/60 focus:ring-2 focus:ring-rose-400/20 transition';

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(244,114,182,0.16),transparent)]">
      {MODO_DEMO && (
        <div className="bg-gradient-to-r from-rose-500/90 to-fuchsia-600/90 text-center text-xs sm:text-sm py-2 px-4 font-medium">
          ✨ Sitio de demostración: las reservas no son reales.{' '}
          <Link href="/admin?demo=1" className="underline underline-offset-2 font-semibold">Ver el panel de administración →</Link>
        </div>
      )}

      {/* HEADER */}
      <header className="border-b border-white/5 bg-neutral-950/60 sticky top-0 z-50 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-400 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-rose-500/30">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-base font-semibold text-white leading-tight">{NEGOCIO}</p>
              <p className="text-xs text-neutral-400">Reserva online</p>
            </div>
          </div>
          <Link href="/admin" className="text-xs flex items-center gap-1.5 text-neutral-500 hover:text-rose-300 transition-colors">
            <Shield size={14} /> Administración
          </Link>
        </div>
      </header>

      {/* HERO */}
      <section className="max-w-6xl mx-auto px-4 pt-10 pb-6 sm:pt-14">
        <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-white max-w-2xl leading-[1.1]">
          Agenda tu hora en <span className="bg-gradient-to-r from-rose-300 to-fuchsia-400 bg-clip-text text-transparent">{NEGOCIO}</span>
        </h1>
        <p className="mt-3 text-neutral-400 max-w-xl">Elige tu servicio, la fecha y la hora que te acomoden. Recibes la confirmación al instante y puedes cancelar desde aquí mismo.</p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          {[
            { icono: <Clock size={13} />, texto: `Cada servicio dura ${DURACION_SERVICIO_HORAS} horas` },
            { icono: <MailCheck size={13} />, texto: 'Confirmación por correo' },
            { icono: <CalendarX size={13} />, texto: 'Cancela cuando quieras' },
          ].map(b => (
            <span key={b.texto} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-neutral-300">
              <span className="text-rose-300">{b.icono}</span>{b.texto}
            </span>
          ))}
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 pb-16 grid lg:grid-cols-5 gap-6">
        {/* FORMULARIO */}
        <div className="lg:col-span-3">
          <form onSubmit={guardarReserva} className="bg-neutral-900/70 border border-white/5 rounded-3xl p-5 sm:p-7 shadow-2xl shadow-black/30 space-y-7">
            {aviso && (
              <p role="status" className={`text-sm p-3 rounded-xl border flex items-center gap-2 ${aviso.tipo === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>
                {aviso.tipo === 'ok' && <CheckCircle size={16} />}{aviso.texto}
              </p>
            )}

            {/* PASO 1 */}
            <div>
              <Paso numero={1} titulo="Elige tu servicio" />
              {servicios.length === 0 && !loading && (
                <p className="text-sm text-neutral-500">No hay servicios disponibles por ahora.</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Servicio">
                {servicios.map(s => {
                  const activo = form.servicio === s.nombre;
                  return (
                    <button key={s.id} type="button" role="radio" aria-checked={activo}
                      onClick={() => setForm({ ...form, servicio: s.nombre })}
                      className={`text-left rounded-2xl border px-4 py-3 transition-all ${activo ? 'border-rose-400/70 bg-rose-400/10 ring-2 ring-rose-400/20' : 'border-white/10 bg-white/[0.02] hover:border-white/20'}`}>
                      <span className="block text-sm font-medium text-white">{s.nombre}</span>
                      <span className={`text-sm font-semibold ${activo ? 'text-rose-300' : 'text-neutral-400'}`}>{pesos(s.precio)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PASO 2 */}
            <div>
              <Paso numero={2} titulo="Fecha y hora" />
              <input id="fecha" type="date" required min={hoy} max={fechaMaxima} aria-label="Fecha"
                className="w-full sm:w-64 bg-neutral-950 border border-white/10 rounded-xl py-3 px-4 text-sm text-white outline-none focus:border-rose-400/60 focus:ring-2 focus:ring-rose-400/20 [color-scheme:dark]"
                value={form.fecha} onChange={e => cambiarFecha(e.target.value)} />

              <div className="mt-3 min-h-[52px]">
                {!form.fecha && <p className="text-sm text-neutral-500">Elige una fecha para ver las horas disponibles.</p>}
                {form.fecha && cargandoHoras && (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-10 rounded-xl bg-white/5 animate-pulse" />)}
                  </div>
                )}
                {form.fecha && !cargandoHoras && horasDisponibles.length === 0 && (
                  <p className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl">No quedan horas este día. Prueba otra fecha.</p>
                )}
                {form.fecha && !cargandoHoras && horasDisponibles.length > 0 && (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Hora">
                    {horasDisponibles.map(hora => {
                      const activa = form.hora === hora;
                      return (
                        <button key={hora} type="button" role="radio" aria-checked={activa}
                          onClick={() => setForm({ ...form, hora })}
                          className={`h-10 rounded-xl text-sm font-medium border transition-all ${activa ? 'bg-rose-400 border-rose-400 text-neutral-950' : 'border-white/10 text-neutral-200 hover:border-rose-400/50'}`}>
                          {hora}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* PASO 3 */}
            <div>
              <Paso numero={3} titulo="Tus datos" />
              <div className="space-y-2.5">
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 w-4 h-4 text-neutral-500" />
                  <input type="text" placeholder="Tu nombre" aria-label="Tu nombre" required maxLength={100} className={inputClase}
                    value={form.cliente} onChange={e => setForm({ ...form, cliente: e.target.value })} />
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-neutral-500" />
                    <input type="email" placeholder="tu@correo.com" aria-label="Tu correo" required maxLength={200} className={inputClase}
                      value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                  </div>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-3.5 w-4 h-4 text-neutral-500" />
                    <input type="tel" placeholder="+56 9 1234 5678" aria-label="Tu teléfono" required maxLength={30} className={inputClase}
                      value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} />
                  </div>
                </div>
              </div>
            </div>

            {/* RESUMEN */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-5 border-t border-white/5">
              <div className="text-sm">
                <p className="text-neutral-400">{form.servicio || 'Sin servicio'}{form.fecha && form.hora ? ` · ${fechaLarga(form.fecha)} · ${form.hora}` : ''}</p>
                <p className="text-2xl font-semibold text-white">{pesos(precio)}</p>
              </div>
              <button type="submit" disabled={enviando || cargandoHoras || !form.hora}
                className="sm:w-56 bg-gradient-to-r from-rose-400 to-fuchsia-500 text-white font-semibold py-3.5 rounded-xl shadow-lg shadow-rose-500/25 transition-transform active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed">
                {enviando ? 'Reservando...' : 'Confirmar reserva'}
              </button>
            </div>
          </form>
        </div>

        {/* MIS CITAS */}
        <div className="lg:col-span-2">
          <div className="bg-neutral-900/40 border border-white/5 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24">
            <h2 className="font-semibold mb-4 flex items-center gap-2 text-white">
              <Calendar className="w-5 h-5 text-rose-300" /> Mis citas
            </h2>
            {loading ? <p className="text-center text-neutral-500 animate-pulse py-10">Cargando...</p> :
             misCitas.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center h-48 text-neutral-500 border-2 border-dashed border-white/5 rounded-2xl px-6">
                <Clock className="w-9 h-9 mb-2 opacity-30" />
                <p className="text-sm">Aquí aparecerán las horas que reserves desde este dispositivo.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {misCitas.map(cita => (
                  <div key={cita.token} className="bg-white/[0.03] border border-white/5 p-4 rounded-2xl hover:border-rose-400/30 transition-colors">
                    <div className="flex justify-between items-start gap-3">
                      <div>
                        <p className="text-xs text-rose-300 capitalize">{fechaLarga(cita.fecha)}</p>
                        <h3 className="font-semibold text-white mt-0.5">{cita.servicio}</h3>
                        <p className="text-xs text-neutral-500">{cita.cliente}</p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-rose-400/10 text-rose-200 text-sm font-semibold px-2.5 py-1">{cita.hora.slice(0, 5)}</span>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button onClick={() => cancelarCita(cita)} className="text-neutral-400 hover:text-red-300 text-xs transition-colors flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5" /> Cancelar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

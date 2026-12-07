"use client";
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';
import { COSTO_FIJO_MENSUAL, HORARIOS_BASE, MODO_DEMO, NEGOCIO } from '@/lib/config';
import { ahoraEnChile, fechaLarga, yaPaso } from '@/lib/fechas';
import { SERVICIOS_DEMO, citasDemo } from '@/lib/demo';
import type { Cita, Servicio } from '@/lib/types';
import {
  Trash2, Plus, Lock, DollarSign, LogOut, Calendar, MessageCircle, Download,
  TrendingUp, TrendingDown, AlertTriangle, Eye, EyeOff, LockOpen, Sparkles, Wallet, Users,
} from 'lucide-react';

// 'demo' = panel con datos de ejemplo que solo viven en memoria
type EstadoSesion = 'cargando' | 'fuera' | 'dentro' | 'demo';

// Nombre válido para una hoja de Excel (máx. 31 caracteres, sin : \ / ? * [ ])
function nombreHoja(nombre: string, usados: Set<string>): string {
  const base = nombre.replace(/[:\\/?*[\]]/g, '').slice(0, 28).trim() || 'Servicio';
  let candidato = base;
  let i = 2;
  while (usados.has(candidato.toLowerCase())) candidato = `${base} ${i++}`;
  usados.add(candidato.toLowerCase());
  return candidato;
}

const tarjeta = 'bg-neutral-900/70 border border-white/5 rounded-2xl shadow-xl shadow-black/20';
const campo = 'w-full bg-neutral-950 border border-white/10 rounded-lg p-2.5 text-sm text-white outline-none focus:border-rose-400/60 focus:ring-2 focus:ring-rose-400/20';

export default function AdminPage() {
  const [sesion, setSesion] = useState<EstadoSesion>('cargando');
  const [login, setLogin] = useState({ email: '', password: '' });
  const [errorLogin, setErrorLogin] = useState('');
  const [entrando, setEntrando] = useState(false);

  const [citas, setCitas] = useState<Cita[]>([]);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [nuevoServicio, setNuevoServicio] = useState({ nombre: '', precio: '', costo: '' });
  const [bloqueo, setBloqueo] = useState({ fecha: '', hora: '' });
  const [mesFiltro, setMesFiltro] = useState(() => ahoraEnChile().fecha.slice(0, 7));
  const [vista, setVista] = useState<'activas' | 'historial'>('activas');

  const esDemo = sesion === 'demo';

  const cargarDatos = useCallback(async () => {
    const [{ data: citasData, error: e1 }, { data: servData, error: e2 }] = await Promise.all([
      supabase.from('citas').select('*').order('fecha').order('hora'),
      supabase.from('servicios').select('*').order('nombre'),
    ]);
    if (e1 || e2) alert('Error cargando datos: ' + (e1 ?? e2)?.message);
    setCitas((citasData ?? []) as Cita[]);
    setServicios((servData ?? []) as Servicio[]);
  }, []);

  // Recarga desde la base de datos (en demo los cambios ya están en memoria)
  const refrescar = async () => {
    if (!esDemo) await cargarDatos();
  };

  // Verifica que la sesión exista Y que el correo esté en la tabla "admins"
  const verificarAdmin = useCallback(async (): Promise<boolean> => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { data: esAdmin } = await supabase.rpc('es_admin');
    return esAdmin === true;
  }, []);

  const entrarDemo = useCallback(() => {
    setServicios(SERVICIOS_DEMO);
    setCitas(citasDemo());
    setSesion('demo');
  }, []);

  useEffect(() => {
    const revisar = async () => {
      if (MODO_DEMO && new URLSearchParams(window.location.search).has('demo')) {
        entrarDemo();
        return;
      }
      if (await verificarAdmin()) {
        setSesion('dentro');
        cargarDatos();
      } else {
        setSesion('fuera');
      }
    };
    revisar();
  }, [verificarAdmin, cargarDatos, entrarDemo]);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntrando(true);
    setErrorLogin('');
    const { error } = await supabase.auth.signInWithPassword({ email: login.email.trim(), password: login.password });
    if (error) {
      setErrorLogin('Correo o contraseña incorrectos.');
    } else if (!(await verificarAdmin())) {
      await supabase.auth.signOut();
      setErrorLogin('Esta cuenta no tiene permisos de administración.');
    } else {
      setLogin({ email: '', password: '' });
      setSesion('dentro');
      cargarDatos();
    }
    setEntrando(false);
  };

  const salir = async () => {
    if (!esDemo) await supabase.auth.signOut();
    setCitas([]);
    setServicios([]);
    if (esDemo) {
      window.location.href = '/';
      return;
    }
    setSesion('fuera');
  };

  // --- LÓGICA FINANCIERA ---
  const getInfoServicio = (nombreServicio: string) => {
    const s = servicios.find(ser => ser.nombre === nombreServicio);
    return { precio: s?.precio ?? 0, costo: s?.costo ?? 0 };
  };

  const hoy = ahoraEnChile().fecha;
  const citasReales = citas.filter(c => c.estado !== 'bloqueado');
  const citasActivas = citasReales.filter(c => c.estado !== 'completada' && !yaPaso(c.fecha, c.hora));
  const citasHoy = citasActivas.filter(c => c.fecha === hoy);
  const bloqueosFuturos = citas.filter(c => c.estado === 'bloqueado' && c.fecha >= hoy);
  const citasHistorial = citasReales.filter(c =>
    (c.estado === 'completada' || yaPaso(c.fecha, c.hora)) && c.fecha.startsWith(mesFiltro)
  );
  const completadas = citasHistorial.filter(c => c.estado === 'completada');

  const totalIngresos = completadas.reduce((sum, c) => sum + getInfoServicio(c.servicio).precio, 0);
  const totalCostosVariables = completadas.reduce((sum, c) => sum + getInfoServicio(c.servicio).costo, 0);
  const gananciaNeta = totalIngresos - COSTO_FIJO_MENSUAL - totalCostosVariables;
  const pesos = (n: number) => '$' + n.toLocaleString('es-CL');

  // Ranking de servicios del mes (para el gráfico de barras)
  const porServicio = Object.entries(
    completadas.reduce<Record<string, number>>((acc, c) => {
      acc[c.servicio] = (acc[c.servicio] ?? 0) + getInfoServicio(c.servicio).precio;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);
  const maxServicio = porServicio[0]?.[1] ?? 0;

  // --- EXPORTAR EXCEL ---
  const descargarReporte = () => {
    const wb = XLSX.utils.book_new();
    const resumen = [
      ['REPORTE FINANCIERO MENSUAL', mesFiltro], [NEGOCIO, ''], ['', ''],
      ['INGRESOS (citas completadas)', totalIngresos], ['', ''],
      ['GASTOS FIJOS', COSTO_FIJO_MENSUAL],
      ['GASTOS VARIABLES (insumos)', totalCostosVariables],
      ['TOTAL GASTOS', COSTO_FIJO_MENSUAL + totalCostosVariables],
      ['', ''], ['GANANCIA LÍQUIDA', gananciaNeta],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumen), 'Resumen General');

    const usados = new Set<string>(['resumen general']);
    Array.from(new Set(citasHistorial.map(c => c.servicio))).forEach(servicio => {
      const info = getInfoServicio(servicio);
      const filas = [
        ['Fecha', 'Cliente', 'Teléfono', 'Venta', 'Costo', 'Ganancia', 'Estado'],
        ...citasHistorial.filter(c => c.servicio === servicio).map(c => [
          c.fecha, c.cliente, c.telefono ?? '', info.precio, info.costo, info.precio - info.costo,
          c.estado === 'completada' ? 'Pagado' : 'Sin marcar como terminada',
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), nombreHoja(servicio, usados));
    });
    XLSX.writeFile(wb, `Reporte_${NEGOCIO.replace(/\s+/g, '')}_${mesFiltro}.xlsx`);
  };

  // --- SERVICIOS ---
  const agregarServicio = async () => {
    const precio = parseInt(nuevoServicio.precio, 10);
    const costo = parseInt(nuevoServicio.costo, 10);
    const nombre = nuevoServicio.nombre.trim();
    if (!nombre || isNaN(precio) || isNaN(costo) || precio < 0 || costo < 0) {
      return alert('Completa nombre, precio y costo (números positivos).');
    }
    if (servicios.some(s => s.nombre.toLowerCase() === nombre.toLowerCase())) {
      return alert('Ya existe un servicio con ese nombre.');
    }
    if (esDemo) {
      setServicios(prev => [...prev, { id: `demo-s${Date.now()}`, nombre, precio, costo, activo: true }]);
    } else {
      const { error } = await supabase.from('servicios').insert([{ nombre, precio, costo, activo: true }]);
      if (error) return alert('Error: ' + error.message);
    }
    setNuevoServicio({ nombre: '', precio: '', costo: '' });
    refrescar();
  };

  // Se desactiva en vez de borrar, para no perder el historial de ganancias
  const alternarServicio = async (s: Servicio) => {
    if (esDemo) {
      setServicios(prev => prev.map(x => (x.id === s.id ? { ...x, activo: !x.activo } : x)));
      return;
    }
    const { error } = await supabase.from('servicios').update({ activo: !s.activo }).eq('id', s.id);
    if (error) alert('Error: ' + error.message);
    cargarDatos();
  };

  // --- RESET ---
  const vaciarAgendaCompleta = async () => {
    if (!confirm('⚠️ ¿SEGURO? Esto borrará TODAS las citas, bloqueos e historial de dinero.')) return;
    if (!confirm('Confirmación final: se borrará todo y no se puede deshacer.')) return;
    if (esDemo) {
      setCitas([]);
      return;
    }
    const { error } = await supabase.from('citas').delete().not('id', 'is', null);
    if (error) alert('Error: ' + error.message);
    else alert('✨ Agenda vacía. Caja en $0.');
    cargarDatos();
  };

  // --- BLOQUEOS ---
  const bloquearHorario = async () => {
    if (!bloqueo.fecha || !bloqueo.hora) return alert('Elige fecha y hora.');
    const diaCompleto = bloqueo.hora === 'dia';
    const nuevo = {
      cliente: '⛔ BLOQUEO', servicio: 'BLOQUEADO', estado: 'bloqueado' as const, telefono: null, email: null,
      fecha: bloqueo.fecha,
      hora: diaCompleto ? HORARIOS_BASE[0] : bloqueo.hora,
      duracion_horas: diaCompleto ? HORARIOS_BASE.length : 1,
    };
    if (esDemo) {
      setCitas(prev => [...prev, { ...nuevo, id: `demo-b${Date.now()}`, hora: `${nuevo.hora}:00` }]);
    } else {
      const { error } = await supabase.from('citas').insert([nuevo]);
      if (error) return alert('Error: ' + error.message);
    }
    setBloqueo({ fecha: '', hora: '' });
    refrescar();
  };

  const borrarRegistro = async (id: string, pregunta: string) => {
    if (!confirm(pregunta)) return;
    if (esDemo) {
      setCitas(prev => prev.filter(c => c.id !== id));
      return;
    }
    const { error } = await supabase.from('citas').delete().eq('id', id);
    if (error) alert('Error: ' + error.message);
    cargarDatos();
  };

  // --- TERMINAR CITA + WHATSAPP ---
  const terminarCitaYAgradecer = async (cita: Cita) => {
    if (esDemo) {
      setCitas(prev => prev.map(c => (c.id === cita.id ? { ...c, estado: 'completada' as const } : c)));
      return alert('Cita marcada como pagada. En la versión real aquí se abre WhatsApp con un mensaje de agradecimiento para la clienta.');
    }
    const { error } = await supabase.from('citas').update({ estado: 'completada' }).eq('id', cita.id);
    if (error) return alert('Error: ' + error.message);
    await cargarDatos();
    if (!cita.telefono) return alert('Cita marcada como terminada (la clienta no dejó teléfono).');

    let fono = cita.telefono.replace(/\D/g, '');
    if (fono.length === 8) fono = '569' + fono;
    if (fono.length === 9 && fono.startsWith('9')) fono = '56' + fono;

    const mensaje = `¡Hola ${cita.cliente}! 💖✨\n\nMuchas gracias por visitarnos hoy en ${NEGOCIO} 💅.\nFue un gusto atenderte. ¡Espero que ames tus uñas tanto como yo!\n\nNos vemos en la próxima 🥰`;
    window.open(`https://wa.me/${fono}?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener');
  };

  // --- PANTALLAS ---
  if (sesion === 'cargando') {
    return <div className="min-h-screen bg-neutral-950 flex items-center justify-center text-neutral-500 animate-pulse">Cargando...</div>;
  }

  if (sesion === 'fuera') {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,rgba(244,114,182,0.12),transparent_60%)]">
        <form onSubmit={entrar} className={`${tarjeta} p-8 w-full max-w-md space-y-4`}>
          <div className="text-center mb-4">
            <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-400 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-rose-500/30">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-semibold text-white">Panel de {NEGOCIO}</h1>
            <p className="text-sm text-neutral-400 mt-1">Ingresa con tu cuenta de administración</p>
          </div>
          <input type="email" required autoComplete="username" placeholder="Correo" className={campo}
            value={login.email} onChange={e => setLogin({ ...login, email: e.target.value })} />
          <input type="password" required autoComplete="current-password" placeholder="Contraseña" className={campo}
            value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })} />
          {errorLogin && <p className="text-sm text-red-400">{errorLogin}</p>}
          <button type="submit" disabled={entrando} className="w-full bg-gradient-to-r from-rose-400 to-fuchsia-500 hover:opacity-90 disabled:opacity-50 text-white p-3 rounded-lg font-semibold">
            {entrando ? 'Entrando...' : 'Entrar'}
          </button>
          {MODO_DEMO && (
            <button type="button" onClick={entrarDemo} className="w-full border border-rose-400/40 text-rose-300 hover:bg-rose-400/10 p-3 rounded-lg font-semibold flex items-center justify-center gap-2">
              <Sparkles size={16} /> Ver panel de demostración
            </button>
          )}
          <Link href="/" className="block text-center text-neutral-500 text-sm hover:text-white">Volver al inicio</Link>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      {esDemo && (
        <div className="bg-gradient-to-r from-rose-500/90 to-fuchsia-600/90 text-center text-xs sm:text-sm py-2 px-4 font-medium">
          ✨ Modo demostración: los datos son de ejemplo y los cambios no se guardan.
        </div>
      )}
      <div className="max-w-7xl mx-auto p-4 sm:p-6">
        <header className="flex justify-between items-center mb-6 bg-neutral-900/60 p-4 rounded-2xl border border-white/5 sticky top-2 z-50 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-400 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-rose-500/30">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-tight">Panel de administración</h1>
              <p className="text-xs text-neutral-400">{NEGOCIO}</p>
            </div>
          </div>
          <button onClick={salir} className="text-neutral-400 hover:text-rose-300 px-3 py-2 rounded-lg flex items-center gap-2 text-sm"><LogOut size={16} /> Salir</button>
        </header>

        {/* RESUMEN */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[
            { icono: <Calendar size={18} />, valor: citasHoy.length, etiqueta: 'Citas hoy' },
            { icono: <Users size={18} />, valor: citasActivas.length, etiqueta: 'Pendientes en agenda' },
            { icono: <TrendingUp size={18} />, valor: pesos(totalIngresos), etiqueta: 'Ventas del mes' },
            { icono: <Wallet size={18} />, valor: pesos(gananciaNeta), etiqueta: 'Ganancia líquida' },
          ].map(k => (
            <div key={k.etiqueta} className={`${tarjeta} p-4 flex items-center gap-3`}>
              <div className="w-10 h-10 rounded-xl bg-rose-400/10 text-rose-300 flex items-center justify-center shrink-0">{k.icono}</div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-semibold truncate">{k.valor}</p>
                <p className="text-xs text-neutral-400 truncate">{k.etiqueta}</p>
              </div>
            </div>
          ))}
        </section>

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-6">
            {/* SERVICIOS */}
            <div className={`${tarjeta} p-5`}>
              <h2 className="font-semibold flex items-center gap-2 mb-4"><DollarSign size={18} className="text-emerald-400" /> Servicios</h2>
              <div className="space-y-2 bg-neutral-950/60 p-3 rounded-xl border border-white/5">
                <input placeholder="Nombre del servicio" className={campo} value={nuevoServicio.nombre} onChange={e => setNuevoServicio({ ...nuevoServicio, nombre: e.target.value })} />
                <div className="flex gap-2">
                  <input type="number" min={0} placeholder="$ Precio" className={campo} value={nuevoServicio.precio} onChange={e => setNuevoServicio({ ...nuevoServicio, precio: e.target.value })} />
                  <input type="number" min={0} placeholder="$ Costo insumos" className={campo} value={nuevoServicio.costo} onChange={e => setNuevoServicio({ ...nuevoServicio, costo: e.target.value })} />
                </div>
                <button onClick={agregarServicio} className="w-full bg-emerald-500/90 hover:bg-emerald-500 text-white p-2.5 rounded-lg font-semibold text-sm flex justify-center items-center gap-2"><Plus size={16} /> Agregar servicio</button>
              </div>
              <ul className="mt-4 space-y-2 max-h-64 overflow-y-auto pr-1">
                {servicios.map(s => (
                  <li key={s.id} className={`flex justify-between items-center p-3 rounded-xl bg-white/[0.03] border border-white/5 text-xs ${s.activo ? '' : 'opacity-40'}`}>
                    <div>
                      <span className="block font-semibold text-sm text-white mb-0.5">{s.nombre}{!s.activo && ' (oculto)'}</span>
                      <span className="text-neutral-400">Precio <span className="text-emerald-400 font-mono">{pesos(s.precio)}</span> · Costo <span className="text-rose-300 font-mono">{pesos(s.costo ?? 0)}</span></span>
                    </div>
                    <button onClick={() => alternarServicio(s)} title={s.activo ? 'Ocultar a las clientas' : 'Volver a mostrar'} className="text-neutral-500 hover:text-rose-300 p-1">
                      {s.activo ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* BLOQUEOS */}
            <div className={`${tarjeta} p-5`}>
              <h2 className="font-semibold mb-4 flex items-center gap-2"><Lock size={18} className="text-rose-300" /> Bloquear horario</h2>
              <div className="space-y-2">
                <input type="date" min={hoy} className={campo} value={bloqueo.fecha} onChange={e => setBloqueo({ ...bloqueo, fecha: e.target.value })} />
                <select className={campo} value={bloqueo.hora} onChange={e => setBloqueo({ ...bloqueo, hora: e.target.value })}>
                  <option value="">Hora...</option>
                  <option value="dia">Todo el día</option>
                  {HORARIOS_BASE.map(h => <option key={h} value={h}>{h} (1 hora)</option>)}
                </select>
                <button onClick={bloquearHorario} className="w-full bg-rose-500/90 hover:bg-rose-500 text-white py-2.5 rounded-lg font-semibold text-sm">Bloquear</button>
              </div>
              {bloqueosFuturos.length > 0 && (
                <ul className="mt-4 space-y-2 text-xs">
                  {bloqueosFuturos.map(b => (
                    <li key={b.id} className="flex justify-between items-center p-2.5 rounded-lg bg-white/[0.03] border border-white/5">
                      <span className="capitalize">{fechaLarga(b.fecha)} · {b.duracion_horas >= HORARIOS_BASE.length ? 'Todo el día' : b.hora.slice(0, 5)}</span>
                      <button onClick={() => borrarRegistro(b.id, '¿Quitar este bloqueo?')} title="Quitar bloqueo" className="text-neutral-500 hover:text-emerald-400"><LockOpen size={14} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* ZONA PELIGROSA */}
            <button onClick={vaciarAgendaCompleta} className="w-full text-xs bg-red-950/30 hover:bg-red-950/60 text-red-300 px-3 py-2.5 rounded-xl flex items-center justify-center gap-2 border border-red-900/50">
              <AlertTriangle size={14} /> Vaciar agenda completa (reset)
            </button>
          </div>

          <div className="lg:col-span-8">
            <div className={`${tarjeta} p-5 h-full flex flex-col`}>
              <div className="inline-flex self-start gap-1 p-1 rounded-xl bg-neutral-950 border border-white/5 mb-5">
                <button onClick={() => setVista('activas')} className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${vista === 'activas' ? 'bg-rose-400 text-neutral-950' : 'text-neutral-400 hover:text-white'}`}>Agenda activa</button>
                <button onClick={() => setVista('historial')} className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${vista === 'historial' ? 'bg-rose-400 text-neutral-950' : 'text-neutral-400 hover:text-white'}`}>Reportes y caja</button>
              </div>

              {vista === 'activas' && (
                <div className="space-y-3 flex-1 overflow-y-auto pr-1 max-h-[800px]">
                  <h3 className="text-neutral-400 text-sm flex items-center gap-2"><Calendar size={16} /> {citasActivas.length} citas pendientes</h3>
                  {citasActivas.map(c => (
                    <div key={c.id} className="bg-white/[0.03] border border-white/5 p-4 rounded-xl flex flex-col sm:flex-row gap-4 sm:items-center hover:border-rose-400/30 transition-colors">
                      <div className="sm:text-center sm:min-w-[92px] flex sm:block items-baseline gap-2">
                        <span className="block text-xl font-semibold">{c.hora.slice(0, 5)}</span>
                        <span className={`text-[11px] capitalize ${c.fecha === hoy ? 'text-rose-300 font-semibold' : 'text-neutral-400'}`}>
                          {c.fecha === hoy ? 'Hoy' : fechaLarga(c.fecha).split(' de ').slice(0, 2).join(' de ')}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-semibold">{c.cliente}</h4>
                        <span className="text-rose-300 text-sm">{c.servicio}</span>
                        <span className="block text-xs text-neutral-500 truncate">{c.telefono} · {c.email}</span>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => terminarCitaYAgradecer(c)} className="bg-emerald-500/90 hover:bg-emerald-500 px-3 py-2 rounded-lg text-xs font-semibold text-white flex gap-1.5 items-center"><MessageCircle size={14} /> Terminar</button>
                        <button onClick={() => borrarRegistro(c.id, '¿Eliminar esta cita?')} title="Eliminar cita" className="bg-red-950/40 hover:bg-red-950/70 text-red-300 px-3 py-2 rounded-lg"><Trash2 size={15} /></button>
                      </div>
                    </div>
                  ))}
                  {citasActivas.length === 0 && <p className="text-center text-neutral-600 py-10 border-2 border-dashed border-white/5 rounded-xl">Sin citas pendientes.</p>}
                </div>
              )}

              {vista === 'historial' && (
                <div className="flex-1 flex flex-col space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="bg-emerald-500/5 border border-emerald-500/20 p-4 rounded-xl">
                      <p className="text-[11px] uppercase tracking-wider text-emerald-400 flex items-center gap-1 mb-1"><TrendingUp size={12} /> Ventas</p>
                      <h3 className="text-2xl font-semibold">{pesos(totalIngresos)}</h3>
                    </div>
                    <div className="bg-rose-500/5 border border-rose-500/20 p-4 rounded-xl">
                      <p className="text-[11px] uppercase tracking-wider text-rose-300 flex items-center gap-1 mb-1"><TrendingDown size={12} /> Gastos (fijos + insumos)</p>
                      <h3 className="text-2xl font-semibold">{pesos(COSTO_FIJO_MENSUAL + totalCostosVariables)}</h3>
                    </div>
                    <div className={`p-4 rounded-xl border ${gananciaNeta >= 0 ? 'bg-fuchsia-500/10 border-fuchsia-400/30' : 'bg-red-500/10 border-red-500/30'}`}>
                      <p className={`text-[11px] uppercase tracking-wider font-semibold mb-1 ${gananciaNeta >= 0 ? 'text-fuchsia-300' : 'text-red-300'}`}>Ganancia líquida</p>
                      <h3 className="text-3xl font-semibold">{pesos(gananciaNeta)}</h3>
                    </div>
                  </div>

                  {porServicio.length > 0 && (
                    <div className="bg-white/[0.03] border border-white/5 rounded-xl p-4">
                      <p className="text-xs uppercase tracking-wider text-neutral-400 mb-3">Ventas por servicio</p>
                      <div className="space-y-2.5">
                        {porServicio.map(([nombre, total]) => (
                          <div key={nombre} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                            <span className="truncate text-neutral-300">{nombre}</span>
                            <div className="h-2.5 rounded-full bg-white/5 overflow-hidden">
                              <div className="h-full rounded-full bg-gradient-to-r from-rose-400 to-fuchsia-500" style={{ width: `${maxServicio ? (total / maxServicio) * 100 : 0}%` }} />
                            </div>
                            <span className="font-mono text-xs text-neutral-300">{pesos(total)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row justify-between items-center bg-white/[0.03] p-4 rounded-xl border border-white/5 gap-4">
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-neutral-400">Periodo:</span>
                      <input type="month" value={mesFiltro} onChange={e => setMesFiltro(e.target.value)} className="bg-neutral-950 text-white border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-rose-400/60" />
                    </div>
                    <button onClick={descargarReporte} className="w-full sm:w-auto bg-emerald-500/90 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-2">
                      <Download size={16} /> Exportar Excel
                    </button>
                  </div>
                  <div className="flex-1 overflow-auto rounded-xl border border-white/5 max-h-[420px]">
                    <table className="w-full text-sm text-left text-neutral-400">
                      <thead className="text-xs text-neutral-300 uppercase bg-neutral-900 sticky top-0">
                        <tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Servicio</th><th className="px-4 py-3 text-right">Ganancia</th></tr>
                      </thead>
                      <tbody>
                        {citasHistorial.map(c => {
                          const info = getInfoServicio(c.servicio);
                          return (
                            <tr key={c.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                              <td className="px-4 py-3 whitespace-nowrap">{c.fecha}</td>
                              <td className="px-4 py-3 text-white">{c.cliente}</td>
                              <td className="px-4 py-3">{c.servicio}</td>
                              <td className="px-4 py-3 text-right font-mono">
                                {c.estado === 'completada'
                                  ? <span className="text-emerald-400">+{pesos(info.precio - info.costo)}</span>
                                  : <span className="text-amber-400 text-xs" title="Esta cita pasó pero no se marcó como terminada">sin marcar</span>}
                              </td>
                            </tr>
                          );
                        })}
                        {citasHistorial.length === 0 && (
                          <tr><td colSpan={4} className="px-4 py-8 text-center text-neutral-600">No hay citas en este periodo.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

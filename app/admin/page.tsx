"use client";
import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Trash2, Plus, Lock, DollarSign, LogOut, Calendar, Phone, MessageCircle, Download, TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';

export default function AdminPage() {
  const [auth, setAuth] = useState(false);
  const [pass, setPass] = useState('');
  
  // Datos
  const [citas, setCitas] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  
  // CONFIGURACIÓN EXACTA DE TU EXCEL ("Hoja 1")
  // Gastos Fijos: Luz ($30.000)
  const COSTO_FIJO_MENSUAL = 30000; 

  // TUS SERVICIOS REALES (Precio Venta y Costo Insumo Aproximado según tus notas)
  // Nota: En tu Excel, el costo base por cliente es ~$850 (suma de insumos).
  // He ajustado los costos para reflejar el gasto de material extra (ej: Polygel gasta más).
  const SERVICIOS_REALES = [
    { nombre: 'Esmaltado Permanente', precio: 14000, costo: 850 },
    { nombre: 'Permanente + Baño de Gel', precio: 20000, costo: 1200 },
    { nombre: 'Polygel', precio: 25000, costo: 2500 }, 
    { nombre: 'Pedicure Completo', precio: 17000, costo: 1500 },
    { nombre: 'Parafinoterapia', precio: 5000, costo: 800 },
    { nombre: 'Retiro Permanente', precio: 5000, costo: 300 },
    { nombre: 'Retiro Polygel', precio: 8000, costo: 400 },
    { nombre: 'Retiro Acrílico', precio: 10000, costo: 500 }
  ];

  // Formularios y Estado
  const [nuevoServicio, setNuevoServicio] = useState({ nombre: '', precio: '', costo: '' });
  const [bloqueo, setBloqueo] = useState({ fecha: '', hora: '' });
  const [mesFiltro, setMesFiltro] = useState(new Date().toISOString().slice(0, 7)); // Ej: 2024-01
  const [vista, setVista] = useState<'activas' | 'historial'>('activas');
  const router = useRouter();

  const PASSWORD_SECRETA = "admin123";

  const login = () => {
    if (pass === PASSWORD_SECRETA) setAuth(true);
    else alert("Contraseña incorrecta");
  };

  const cargarDatos = async () => {
    const { data: citasData } = await supabase.from('citas').select('*').order('fecha', { ascending: true }).order('hora');
    setCitas(citasData || []);
    const { data: servData } = await supabase.from('servicios').select('*').order('nombre');
    setServicios(servData || []);
  };

  useEffect(() => { if (auth) cargarDatos(); }, [auth]);

  // --- FUNCIÓN DE "REINICIO TOTAL DE SERVICIOS" ---
  // Esto arregla el problema de "pérdidas" asegurando que todos los servicios tengan costo.
  const sincronizarServiciosReales = async () => {
    if(!confirm("¿ESTÁS SEGURA? Esto borrará los servicios mal configurados y cargará la lista oficial de tu Excel con precios y costos correctos.")) return;
    
    // 1. Borrar todo lo antiguo (para limpiar basura)
    const { data: actuales } = await supabase.from('servicios').select('id');
    if (actuales) {
        for (const s of actuales) {
            await supabase.from('servicios').delete().eq('id', s.id);
        }
    }

    // 2. Insertar la lista REAL con Costos
    for (const s of SERVICIOS_REALES) {
      await supabase.from('servicios').insert([{ 
        nombre: s.nombre, 
        precio: s.precio, 
        costo: s.costo, 
        activo: true 
      }]);
    }
    
    alert("✅ Servicios Sincronizados. Ahora tus finanzas cuadrarán.");
    cargarDatos();
  };

  // --- HELPERS FINANCIEROS ---
  const getInfoServicio = (nombreServicio: string) => {
    const s = servicios.find(ser => ser.nombre === nombreServicio);
    // Si por alguna razón el servicio de la cita no está en la lista actual,
    // buscamos en la lista maestra de respaldo para no dar error.
    const respaldo = SERVICIOS_REALES.find(sr => sr.nombre === nombreServicio);
    
    if (s) return { precio: s.precio, costo: s.costo || 0 };
    if (respaldo) return { precio: respaldo.precio, costo: respaldo.costo };
    
    return { precio: 0, costo: 0 };
  };

  // --- LÓGICA DE CÁLCULO (Igual a tu Excel) ---
  const citasHistorial = citas.filter(c => {
    if (c.servicio === 'BLOQUEADO') return false;
    const fechaCita = new Date(`${c.fecha}T${c.hora}`);
    const ahora = new Date();
    // Filtro: Completada O Pasada + Mes Correcto
    return (c.estado === 'completada' || fechaCita < ahora) && c.fecha.startsWith(mesFiltro);
  });

  // 1. Total Ingresos (Ventas)
  const totalIngresos = citasHistorial.reduce((sum, c) => {
    return c.estado === 'completada' ? sum + getInfoServicio(c.servicio).precio : sum;
  }, 0);

  // 2. Total Costos Variables (Insumos)
  const totalCostosVariables = citasHistorial.reduce((sum, c) => {
    return c.estado === 'completada' ? sum + getInfoServicio(c.servicio).costo : sum;
  }, 0);

  // 3. Resultado Final
  const gananciaNeta = totalIngresos - COSTO_FIJO_MENSUAL - totalCostosVariables;

  // --- EXCEL FUSIONADO ---
  const descargarReporteFusionado = () => {
    const wb = XLSX.utils.book_new();

    // HOJA 1: RESUMEN (Igual a tu Hoja 1)
    const datosResumen = [
      ["REPORTE FINANCIERO MENSUAL", mesFiltro],
      ["Empresa", "Nail Studio"],
      ["", ""],
      ["INGRESOS (Ventas)", totalIngresos],
      ["", ""],
      ["GASTOS FIJOS (Luz, Local)", COSTO_FIJO_MENSUAL],
      ["GASTOS VARIABLES (Insumos)", totalCostosVariables],
      ["TOTAL GASTOS", COSTO_FIJO_MENSUAL + totalCostosVariables],
      ["", ""],
      ["GANANCIA LÍQUIDA", gananciaNeta],
      ["", ""],
      ["Nota:", "El costo variable incluye insumos (lima, alcohol, etc) calculados por servicio."]
    ];
    
    const wsResumen = XLSX.utils.aoa_to_sheet(datosResumen);
    XLSX.utils.book_append_sheet(wb, wsResumen, "Resumen General");

    // HOJAS POR SERVICIO
    const serviciosUnicos = Array.from(new Set(citasHistorial.map(c => c.servicio)));
    
    serviciosUnicos.forEach(servicio => {
      const citasServ = citasHistorial.filter(c => c.servicio === servicio);
      const info = getInfoServicio(servicio);
      const gananciaUnit = info.precio - info.costo;

      const datosServicio = [
        ["Fecha", "Cliente", "Teléfono", "Venta", "Costo", "Ganancia", "Estado"],
        ...citasServ.map(c => [
          c.fecha, c.cliente, c.telefono,
          info.precio, info.costo, gananciaUnit,
          c.estado === 'completada' ? "Pagado" : "Pendiente"
        ]),
        ["", "TOTALES:", "", 
         citasServ.reduce((s, c) => c.estado === 'completada' ? s + info.precio : s, 0),
         citasServ.reduce((s, c) => c.estado === 'completada' ? s + info.costo : s, 0),
         citasServ.reduce((s, c) => c.estado === 'completada' ? s + gananciaUnit : s, 0),
         ""
        ]
      ];
      const wsServicio = XLSX.utils.aoa_to_sheet(datosServicio);
      const nombreHoja = servicio.replace(/[^a-zA-Z0-9 ]/g, "").substring(0, 30) || "Srv";
      XLSX.utils.book_append_sheet(wb, wsServicio, nombreHoja);
    });

    XLSX.writeFile(wb, `Reporte_NailStudio_${mesFiltro}.xlsx`);
  };

  // --- FUNCIONES GESTIÓN ---
  const agregarServicio = async () => {
    if (!nuevoServicio.nombre || !nuevoServicio.precio || !nuevoServicio.costo) return alert("Faltan datos");
    await supabase.from('servicios').insert([{ nombre: nuevoServicio.nombre, precio: parseInt(nuevoServicio.precio), costo: parseInt(nuevoServicio.costo), activo: true }]);
    setNuevoServicio({ nombre: '', precio: '', costo: '' });
    cargarDatos();
  };
  const borrarServicio = async (id: string) => { if(confirm("¿Borrar?")) await supabase.from('servicios').delete().eq('id', id); cargarDatos(); };
  const bloquearHorario = async () => {
    if (!bloqueo.fecha || !bloqueo.hora) return alert("Faltan datos");
    await supabase.from('citas').insert([{ cliente: '⛔ BLOQUEO', fecha: bloqueo.fecha, hora: bloqueo.hora, servicio: 'BLOQUEADO', telefono: '-', email: '-', estado: 'bloqueado' }]);
    alert("Bloqueado"); setBloqueo({ fecha: '', hora: '' }); cargarDatos(); 
  };
  const terminarCitaYAgradecer = async (cita: any) => {
    if(!cita.telefono) return alert("Sin fono");
    await supabase.from('citas').update({ estado: 'completada' }).eq('id', cita.id);
    await cargarDatos();
    let fono = cita.telefono.replace(/\D/g, ''); if(fono.length === 8) fono = '569' + fono; if(fono.length === 9 && fono.startsWith('9')) fono = '56' + fono;
    const emojis = { corazon: '\uD83D\uDC96', brillos: '\u2728', unias: '\uD83D\uDC85', feliz: '\uD83E\uDD70' };
    const mensaje = `¡Hola ${cita.cliente}! ${emojis.corazon}${emojis.brillos}\n\nMuchas gracias por visitarnos hoy en Nail Studio ${emojis.unias}.\nFue un gusto atenderte. ¡Espero que ames tus uñas tanto como yo!\n\nNos vemos en la próxima. ${emojis.feliz}`;
    window.open(`https://wa.me/${fono}?text=${encodeURIComponent(mensaje)}`, '_blank');
  };
  const cancelarCita = async (id: number) => { if(confirm("¿Eliminar?")) { await supabase.from('citas').delete().eq('id', id); cargarDatos(); } };

  // --- VISTA LOGIN (DISEÑO ORIGINAL) ---
  if (!auth) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="bg-gray-900 p-8 rounded-xl border border-purple-500/30 w-full max-w-md text-center">
          <h1 className="text-2xl font-bold text-white mb-6">Acceso Nail Studio</h1>
          <input type="password" className="w-full bg-gray-800 text-white p-3 rounded-lg mb-4 border border-gray-700 outline-none focus:border-purple-500 transition-colors" 
            placeholder="Contraseña" value={pass} onChange={e => setPass(e.target.value)} />
          <button onClick={login} className="w-full bg-purple-600 hover:bg-purple-500 text-white p-3 rounded-lg font-bold transition-all transform active:scale-95">Entrar</button>
          <button onClick={() => router.push('/')} className="w-full mt-4 text-gray-500 text-sm hover:text-white">Volver al Inicio</button>
        </div>
      </div>
    );
  }

  // --- INTERFAZ ADMIN ---
  const citasActivas = citas.filter(c => {
    if (c.servicio === 'BLOQUEADO') return false;
    const fechaCita = new Date(`${c.fecha}T${c.hora}`);
    const ahora = new Date();
    return c.estado !== 'completada' && fechaCita >= ahora;
  });

  return (
    <div className="min-h-screen bg-gray-950 text-white p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8 bg-gray-900/50 p-4 rounded-xl border border-gray-800 sticky top-0 z-50 backdrop-blur-md">
          <h1 className="text-2xl font-bold text-purple-400 flex items-center gap-2"><Lock className="w-6 h-6"/> Panel Financiero</h1>
          <button onClick={()=>setAuth(false)} className="text-red-400 px-3 py-2 rounded-lg flex items-center gap-2"><LogOut size={18}/> Salir</button>
        </div>

        <div className="grid lg:grid-cols-12 gap-8">
          
          {/* BARRA LATERAL */}
          <div className="lg:col-span-4 space-y-8">
            <div className="bg-gray-900 p-6 rounded-xl border border-gray-800 shadow-xl">
              <div className="flex justify-between items-center mb-4">
                 <h2 className="text-xl font-bold flex items-center gap-2 text-green-400"><DollarSign/> Servicios</h2>
                 {/* BOTÓN CLAVE PARA ARREGLAR LOS DATOS */}
                 <button onClick={sincronizarServiciosReales} className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded flex items-center gap-1 animate-pulse" title="Arreglar precios y costos">
                    <RefreshCw size={12}/> REINICIAR DATOS
                 </button>
              </div>
              
              <div className="space-y-3 bg-gray-800/50 p-3 rounded-lg border border-gray-700">
                <input placeholder="Nombre Nuevo" className="w-full bg-gray-800 border border-gray-700 p-2 rounded text-sm" value={nuevoServicio.nombre} onChange={e=>setNuevoServicio({...nuevoServicio, nombre: e.target.value})}/>
                <div className="flex gap-2">
                   <input type="number" placeholder="$ Venta" className="w-1/2 bg-gray-800 border border-gray-700 p-2 rounded text-sm text-green-400 font-bold" value={nuevoServicio.precio} onChange={e=>setNuevoServicio({...nuevoServicio, precio: e.target.value})}/>
                   <input type="number" placeholder="$ Costo" className="w-1/2 bg-gray-800 border border-gray-700 p-2 rounded text-sm text-red-400 font-bold" value={nuevoServicio.costo} onChange={e=>setNuevoServicio({...nuevoServicio, costo: e.target.value})}/>
                </div>
                <button onClick={agregarServicio} className="w-full bg-green-600 hover:bg-green-500 text-white p-2 rounded font-bold flex justify-center gap-2"><Plus size={18}/> Agregar</button>
              </div>

              <ul className="mt-4 space-y-2 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
                {servicios.map(s => (
                  <li key={s.id} className="flex justify-between items-center bg-gray-800/30 p-2 rounded border border-gray-700/30 text-xs hover:bg-gray-800 transition-colors">
                    <div>
                      <span className="block font-bold text-white mb-0.5">{s.nombre}</span>
                      <div className="flex gap-2">
                        <span className="text-gray-400">Venta: <span className="text-green-400 font-mono">${s.precio}</span></span>
                        <span className="text-gray-400">Costo: <span className="text-red-400 font-mono">${s.costo || 0}</span></span>
                      </div>
                    </div>
                    <button onClick={() => borrarServicio(s.id)} className="text-gray-600 hover:text-red-400"><Trash2 size={14}/></button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-gray-900 p-6 rounded-xl border border-gray-800 shadow-xl">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-red-400"><Lock/> Bloqueo</h2>
              <div className="space-y-3">
                <input type="date" className="w-full bg-gray-800 border border-gray-700 p-2 rounded text-sm" onChange={e=>setBloqueo({...bloqueo, fecha: e.target.value})}/>
                <select className="w-full bg-gray-800 border border-gray-700 p-2 rounded text-sm" onChange={e=>setBloqueo({...bloqueo, hora: e.target.value})}>
                  <option value="">Hora...</option>
                  {["09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00"].map(h=><option key={h} value={h}>{h}</option>)}
                </select>
                <button onClick={bloquearHorario} className="w-full bg-red-600 hover:bg-red-500 text-white py-2 rounded font-bold text-sm">Bloquear Hora</button>
              </div>
            </div>
          </div>

          {/* PANEL CENTRAL */}
          <div className="lg:col-span-8">
            <div className="bg-gray-900 p-6 rounded-xl border border-gray-800 shadow-xl h-full flex flex-col">
              <div className="flex gap-4 border-b border-gray-800 pb-4 mb-4">
                <button onClick={() => setVista('activas')} className={`px-4 py-2 rounded-lg text-sm font-bold ${vista === 'activas' ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400'}`}>Agenda Activa</button>
                <button onClick={() => setVista('historial')} className={`px-4 py-2 rounded-lg text-sm font-bold ${vista === 'historial' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400'}`}>Reportes y Caja</button>
              </div>

              {vista === 'activas' && (
                <div className="space-y-4 flex-1 overflow-y-auto pr-2 max-h-[800px]">
                   <h3 className="text-gray-400 text-sm flex items-center gap-2"><Calendar size={16}/> {citasActivas.length} Citas Pendientes</h3>
                   {citasActivas.map(c => (
                     <div key={c.id} className="bg-gray-800/40 border border-gray-700 p-4 rounded-xl flex flex-col sm:flex-row gap-4 items-center hover:border-purple-500/30 transition-all">
                       <div className="text-center min-w-[60px]"><span className="block text-xl font-bold text-white">{c.hora.slice(0,5)}</span><span className="text-[10px] text-gray-400">{c.fecha}</span></div>
                       <div className="flex-1">
                         <h4 className="font-bold text-white">{c.cliente}</h4>
                         <span className="text-purple-300 text-sm">{c.servicio}</span>
                       </div>
                       <div className="flex gap-2">
                         <button onClick={() => terminarCitaYAgradecer(c)} className="bg-green-600 hover:bg-green-500 px-3 py-2 rounded-lg text-xs font-bold text-white flex gap-1 items-center transition-transform active:scale-95"><MessageCircle size={14}/> Terminar</button>
                         <button onClick={() => cancelarCita(c.id)} className="bg-red-900/20 hover:bg-red-900/40 text-red-400 px-3 py-2 rounded-lg"><Trash2 size={16}/></button>
                       </div>
                     </div>
                   ))}
                   {citasActivas.length === 0 && <p className="text-center text-gray-600 py-10 border-2 border-dashed border-gray-800 rounded-xl">Sin citas pendientes hoy.</p>}
                </div>
              )}

              {vista === 'historial' && (
                <div className="flex-1 flex flex-col space-y-6">
                  {/* TABLERO */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-green-900/10 border border-green-800/50 p-4 rounded-xl">
                      <p className="text-[10px] uppercase tracking-wider text-green-400 flex items-center gap-1 mb-1"><TrendingUp size={12}/> Ventas Totales</p>
                      <h3 className="text-2xl font-bold text-white">${totalIngresos.toLocaleString()}</h3>
                    </div>
                    <div className="bg-red-900/10 border border-red-800/50 p-4 rounded-xl">
                      <p className="text-[10px] uppercase tracking-wider text-red-400 flex items-center gap-1 mb-1"><TrendingDown size={12}/> Gastos (Luz+Mat)</p>
                      <h3 className="text-2xl font-bold text-white">${(COSTO_FIJO_MENSUAL + totalCostosVariables).toLocaleString()}</h3>
                    </div>
                    <div className={`p-4 rounded-xl border shadow-[0_0_15px_rgba(0,0,0,0.2)] ${gananciaNeta >= 0 ? 'bg-blue-900/20 border-blue-600/50' : 'bg-red-900/20 border-red-600/50'}`}>
                      <p className={`text-[10px] uppercase tracking-wider font-bold mb-1 ${gananciaNeta >= 0 ? 'text-blue-300' : 'text-red-300'}`}>GANANCIA LÍQUIDA</p>
                      <h3 className="text-3xl font-bold text-white">${gananciaNeta.toLocaleString()}</h3>
                    </div>
                  </div>

                  {/* EXPORTAR */}
                  <div className="flex flex-col sm:flex-row justify-between items-center bg-gray-800/40 p-4 rounded-xl border border-gray-700 gap-4">
                    <div className="flex items-center gap-3">
                       <span className="text-sm text-gray-400">Periodo:</span>
                       <input type="month" value={mesFiltro} onChange={(e) => setMesFiltro(e.target.value)} className="bg-gray-900 text-white border border-gray-600 rounded px-3 py-1.5 text-sm outline-none focus:border-blue-500"/>
                    </div>
                    <button onClick={descargarReporteFusionado} className="w-full sm:w-auto bg-green-600 hover:bg-green-500 text-white px-6 py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all hover:scale-105">
                      <Download size={16}/> EXPORTAR REPORTE
                    </button>
                  </div>

                  {/* TABLA PRELIMINAR */}
                  <div className="flex-1 overflow-y-auto pr-2 bg-gray-900 rounded-xl border border-gray-800">
                     <table className="w-full text-sm text-left text-gray-400">
                       <thead className="text-xs text-gray-200 uppercase bg-gray-800 sticky top-0">
                         <tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Servicio</th><th className="px-4 py-3 text-right">Ganancia</th></tr>
                       </thead>
                       <tbody>
                         {citasHistorial.map(c => {
                           const info = getInfoServicio(c.servicio);
                           const ganancia = info.precio - info.costo;
                           return (
                             <tr key={c.id} className="border-b border-gray-800 hover:bg-gray-800/50">
                               <td className="px-4 py-3">{c.fecha}</td>
                               <td className="px-4 py-3 text-white">{c.cliente}</td>
                               <td className="px-4 py-3">{c.servicio}</td>
                               <td className="px-4 py-3 text-right font-mono text-green-400">+${ganancia.toLocaleString()}</td>
                             </tr>
                           )
                         })}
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
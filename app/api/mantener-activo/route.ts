import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase';

// Supabase (plan gratuito) pausa los proyectos que pasan 7 días sin actividad.
// Vercel llama a esta ruta una vez al día (ver vercel.json) para mantener la
// base de datos despierta. Solo hace una lectura mínima de datos públicos.
export const dynamic = 'force-dynamic';

export async function GET() {
  const { error } = await supabaseServidor().from('servicios').select('id').limit(1);
  if (error) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

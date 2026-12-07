import { NEGOCIO } from '@/lib/config';

// Logo de la marca: ícono + nombre. El nombre sale de NEXT_PUBLIC_NOMBRE_NEGOCIO.
export default function Logo({ subtitulo, tamano = 40 }: { subtitulo?: string; tamano?: number }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/marca.svg" alt="" width={tamano} height={tamano} className="shrink-0 drop-shadow-[0_6px_16px_rgba(232,121,249,0.35)]" />
      <div>
        <p className="font-marca text-lg font-semibold leading-tight bg-gradient-to-r from-rose-300 to-purple-200 bg-clip-text text-transparent">{NEGOCIO}</p>
        {subtitulo && <p className="text-xs text-neutral-400">{subtitulo}</p>}
      </div>
    </div>
  );
}

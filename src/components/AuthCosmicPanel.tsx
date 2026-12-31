import { BrandMark } from './BrandMark.tsx';

interface AuthCosmicPanelProps {
  compact?: boolean;
}

function AsclepiusIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 116"
      fill="none"
      className={className}
      aria-label="Vara de Esculapio"
      role="img"
    >
      {/* 1. Segmentos TRASEROS de la serpiente (pasan de izquierda → derecha detrás de la vara) */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Cola → detrás inferior */}
        <path
          d="M25 103 C26 98, 30 95.5, 35 94 C42 92, 48.5 91.2, 52 88"
          stroke="#050914"
          strokeWidth="6.4"
        />
        <path
          d="M25 103 C26 98, 30 95.5, 35 94 C42 92, 48.5 91.2, 52 88"
          stroke="currentColor"
          strokeWidth="3.4"
          opacity="0.62"
        />

        {/* Trasero medio-bajo (25,76 → 55,63) */}
        <path
          d="M25 76 C22 73, 25 69.5, 31 67.5 C39 65, 49 64.8, 55 63"
          stroke="#050914"
          strokeWidth="7.4"
        />
        <path
          d="M25 76 C22 73, 25 69.5, 31 67.5 C39 65, 49 64.8, 55 63"
          stroke="currentColor"
          strokeWidth="4.2"
          opacity="0.62"
        />

        {/* Trasero medio-alto (24,49 → 55,36) */}
        <path
          d="M24 49 C20.5 46, 24 42.5, 30.5 40.5 C39 38, 49 38, 55 36"
          stroke="#050914"
          strokeWidth="7.4"
        />
        <path
          d="M24 49 C20.5 46, 24 42.5, 30.5 40.5 C39 38, 49 38, 55 36"
          stroke="currentColor"
          strokeWidth="4.2"
          opacity="0.62"
        />

        {/* Trasero superior / arranque del cuello (26,25 → 51,18) */}
        <path
          d="M26 25 C22.5 22.8, 25 19.6, 31.5 18.2 C38.5 16.8, 46 17, 51 18.2"
          stroke="#050914"
          strokeWidth="7"
        />
        <path
          d="M26 25 C22.5 22.8, 25 19.6, 31.5 18.2 C38.5 16.8, 46 17, 51 18.2"
          stroke="currentColor"
          strokeWidth="3.9"
          opacity="0.68"
        />
      </g>

      {/* 2. Vara central ÚNICA de madera con remate y nudos podados */}
      <g>
        <path
          d="M34.6 11.5 C34.6 8, 37 5.8, 40 5.8 C43 5.8, 45.4 8, 45.4 11.5 C45.4 13.7, 44.3 15.3, 43 16.4 L43 26.8 L45.6 25.3 L46.2 26.9 L42.9 29.3 L42.4 51.8 L45 50.3 L45.5 51.8 L42.3 54 L42 74.2 L44.6 72.7 L45.1 74.2 L41.9 76.5 L41.6 106.6 C41.6 108.3, 40.9 109.6, 40 109.6 C39.1 109.6, 38.4 108.3, 38.4 106.6 L38.1 87.2 L35.2 85.8 L35.7 84.3 L38.1 85.3 L37.8 62.6 L35 61.2 L35.5 59.7 L37.8 60.6 L37.5 39.2 L34.8 37.8 L35.3 36.3 L37.5 37.2 L37 16.4 C35.7 15.3, 34.6 13.7, 34.6 11.5 Z"
          fill="#060b18"
          stroke="#060b18"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path
          d="M34.6 11.5 C34.6 8, 37 5.8, 40 5.8 C43 5.8, 45.4 8, 45.4 11.5 C45.4 13.7, 44.3 15.3, 43 16.4 L43 26.8 L45.6 25.3 L46.2 26.9 L42.9 29.3 L42.4 51.8 L45 50.3 L45.5 51.8 L42.3 54 L42 74.2 L44.6 72.7 L45.1 74.2 L41.9 76.5 L41.6 106.6 C41.6 108.3, 40.9 109.6, 40 109.6 C39.1 109.6, 38.4 108.3, 38.4 106.6 L38.1 87.2 L35.2 85.8 L35.7 84.3 L38.1 85.3 L37.8 62.6 L35 61.2 L35.5 59.7 L37.8 60.6 L37.5 39.2 L34.8 37.8 L35.3 36.3 L37.5 37.2 L37 16.4 C35.7 15.3, 34.6 13.7, 34.6 11.5 Z"
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        {/* Anillos tallados bajo el remate y vetas de madera */}
        <path d="M36 15.5h8M36.6 17.7h6.8" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" />
        <path d="M38.2 9.2c.9-1.1 2.5-1.1 3.5-.1" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" opacity="0.9" />
        <path
          d="M40 19.6v86.5M38.9 23v12M41.1 32v14M39 56v15M41 79v20"
          stroke="currentColor"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.65"
        />
      </g>

      {/* 3. Segmentos FRONTALES de UNA sola serpiente (pasan de derecha → izquierda delante de la vara) */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Punta de la cola inferior izquierda */}
        <path
          d="M23.5 107.2 C23.2 105.4, 24 104, 25 103"
          stroke="currentColor"
          strokeWidth="1.9"
          fill="none"
        />

        {/* Frontal 1 (52,88 → 25,76) */}
        <path
          d="M52 88 C55.6 85.4, 54.4 81.2, 48.2 79.4 C40.5 77.2, 31 78.2, 25 76"
          stroke="#050914"
          strokeWidth="8.2"
          fill="none"
        />
        <path
          d="M52 88 C55.6 85.4, 54.4 81.2, 48.2 79.4 C40.5 77.2, 31 78.2, 25 76"
          stroke="currentColor"
          strokeWidth="4.9"
          fill="none"
        />
        <path
          d="M52 88 C55.6 85.4, 54.4 81.2, 48.2 79.4 C40.5 77.2, 31 78.2, 25 76"
          stroke="#060b18"
          strokeWidth="2.3"
          fill="none"
        />
        <path
          d="M49.5 80.5 L48.1 82.5 M44.8 78.9 L43.6 81 M39.8 78.1 L38.8 80.2 M34.6 77.7 L33.8 79.7 M29.5 77 L28.9 78.9"
          stroke="currentColor"
          strokeWidth="0.9"
          opacity="0.95"
        />

        {/* Frontal 2 (55,63 → 24,49) */}
        <path
          d="M55 63 C59 60.4, 57.6 55.8, 50.6 53.6 C42.2 51, 30.8 52.2, 24 49"
          stroke="#050914"
          strokeWidth="8.8"
          fill="none"
        />
        <path
          d="M55 63 C59 60.4, 57.6 55.8, 50.6 53.6 C42.2 51, 30.8 52.2, 24 49"
          stroke="currentColor"
          strokeWidth="5.4"
          fill="none"
        />
        <path
          d="M55 63 C59 60.4, 57.6 55.8, 50.6 53.6 C42.2 51, 30.8 52.2, 24 49"
          stroke="#060b18"
          strokeWidth="2.6"
          fill="none"
        />
        <path
          d="M52.8 55 L51.3 57.2 M47.8 53.1 L46.5 55.4 M42.4 52.1 L41.3 54.4 M36.8 51.6 L35.9 53.8 M31.2 50.9 L30.4 53 M26.5 49.9 L25.9 51.9"
          stroke="currentColor"
          strokeWidth="0.95"
          opacity="0.95"
        />

        {/* Frontal 3 (55,36 → 26,25) */}
        <path
          d="M55 36 C58.6 33.4, 57.4 29.2, 50.8 27.4 C42.6 25.1, 31.8 26.8, 26 25"
          stroke="#050914"
          strokeWidth="8.4"
          fill="none"
        />
        <path
          d="M55 36 C58.6 33.4, 57.4 29.2, 50.8 27.4 C42.6 25.1, 31.8 26.8, 26 25"
          stroke="currentColor"
          strokeWidth="5.1"
          fill="none"
        />
        <path
          d="M55 36 C58.6 33.4, 57.4 29.2, 50.8 27.4 C42.6 25.1, 31.8 26.8, 26 25"
          stroke="#060b18"
          strokeWidth="2.4"
          fill="none"
        />
        <path
          d="M52.6 28.5 L51.2 30.6 M47.6 26.9 L46.4 29.1 M42.2 26.2 L41.2 28.4 M36.6 26.1 L35.8 28.2 M31.2 26 L30.6 28"
          stroke="currentColor"
          strokeWidth="0.9"
          opacity="0.95"
        />

        {/* Cuello arqueado saliendo desde (51,18.2) hacia la cabeza */}
        <path
          d="M51 18.2 C53.4 18.8, 55 19.6, 56.5 19.8"
          stroke="#050914"
          strokeWidth="6.6"
          fill="none"
        />
        <path
          d="M51 18.2 C53.4 18.8, 55 19.6, 56.5 19.8"
          stroke="currentColor"
          strokeWidth="4"
          fill="none"
        />
        <path
          d="M51 18.2 C53.4 18.8, 55 19.6, 56.5 19.8"
          stroke="#060b18"
          strokeWidth="1.8"
          fill="none"
        />

        {/* Cabeza esculpida en perfil mirando hacia la derecha */}
        <path
          d="M55 18.4 C57.8 16.4, 62.8 16, 66.2 17.8 C67.8 18.7, 68.4 20.1, 67.6 21.3 C66.4 23, 62.6 23.6, 58.6 22.8 C56.8 22.4, 55.4 21.5, 54.6 20.4 Z"
          fill="#060b18"
          stroke="currentColor"
          strokeWidth="1.45"
        />
        <path d="M58 17.7 C60.2 17, 63 17.1, 64.8 18.2" stroke="currentColor" strokeWidth="0.85" opacity="0.95" />
        <path d="M57.2 21.1 C60.6 21.9, 64.2 21.8, 66.7 20.7" stroke="currentColor" strokeWidth="0.8" opacity="0.9" />
        <circle cx="62" cy="19.1" r="1" fill="currentColor" stroke="none" />
        <circle cx="65.7" cy="19.3" r="0.45" fill="currentColor" stroke="none" opacity="0.9" />
        {/* Lengua bífida fina */}
        <path
          d="M67.8 20.4 L71.8 20.4 M71.8 20.4 L74.2 19.1 M71.8 20.4 L74.1 21.8"
          stroke="currentColor"
          strokeWidth="0.9"
          opacity="0.92"
        />
      </g>
    </svg>
  );
}

const TECH_STACK = [
  {
    name: 'Node.js',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M12 2.5 20.5 7.2v9.6L12 21.5 3.5 16.8V7.2L12 2.5Z" />
        <path d="M9.5 14.5v-5l5 5v-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    name: 'PostgreSQL',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <ellipse cx="12" cy="6.5" rx="7" ry="3" />
        <path d="M5 6.5v11c0 1.66 3.13 3 7 3s7-1.34 7-3v-11" />
        <path d="M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3" />
      </svg>
    ),
  },
  {
    name: 'Google',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
        <path d="M21.35 12.23c0-.7-.06-1.38-.18-2.03H12v3.84h5.24a4.48 4.48 0 0 1-1.94 2.94v2.44h3.14c1.84-1.7 2.91-4.2 2.91-7.19ZM12 21.75c2.63 0 4.84-.87 6.45-2.36l-3.14-2.44c-.87.58-1.98.93-3.31.93-2.54 0-4.7-1.72-5.47-4.03H3.29v2.52A9.75 9.75 0 0 0 12 21.75ZM6.53 13.85a5.86 5.86 0 0 1 0-3.7V7.63H3.29a9.75 9.75 0 0 0 0 8.74l3.24-2.52ZM12 6.12c1.43 0 2.71.49 3.72 1.46l2.79-2.79A9.38 9.38 0 0 0 12 2.25a9.75 9.75 0 0 0-8.71 5.38l3.24 2.52C7.3 7.84 9.46 6.12 12 6.12Z" />
      </svg>
    ),
  },
  {
    name: 'Python',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M12 3.5c-3 0-3.5 1.3-3.5 3v2h7v1.5H7.2c-2 0-3.2 1.2-3.2 3.5s1.2 3.5 3.2 3.5H9v-2c0-1.9 1.3-3 3-3h3.5c1.5 0 2.5-1 2.5-2.5V6.5c0-1.7-1-3-3.5-3H12Z" strokeLinejoin="round" />
        <path d="M12 20.5c3 0 3.5-1.3 3.5-3v-2h-7V14h8.3c2 0 3.2-1.2 3.2-3.5S18.8 7 16.8 7H15v2c0 1.9-1.3 3-3 3H8.5C7 12 6 13 6 14.5v3c0 1.7 1 3 3.5 3H12Z" strokeLinejoin="round" opacity="0.65" />
      </svg>
    ),
  },
  {
    name: 'TypeScript',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
        <path d="M7.5 10.5h4.5M9.75 10.5v6M16.5 11.2c-.5-.5-1.2-.7-1.9-.7-.9 0-1.6.45-1.6 1.2 0 .75.6 1.05 1.65 1.35 1.05.3 1.85.65 1.85 1.55 0 1-.85 1.65-2.1 1.65-.85 0-1.6-.3-2.1-.85" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    name: 'React',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)" />
      </svg>
    ),
  },
  {
    name: 'Firebase',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M6.5 16.5 9.2 4.8l3.3 6.2 4.3-4.2 1.7 9.7-6 3.5-6-3.5Z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    name: 'Apps Script',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M8 7 3.5 12 8 17M16 7l4.5 5-4.5 5M13.5 5l-3 14" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

const HEALTH_STANDARDS = [
  {
    code: 'HL7',
    detail: 'v2 · v3',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9h12l-3-3M20 15H8l3 3" />
      </svg>
    ),
  },
  {
    code: 'FHIR',
    detail: 'R4',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3.5c2.2 2.9 5.5 5.2 5.5 9.2A5.5 5.5 0 0 1 6.5 12.7c0-1.9 1-3.3 2.1-4.3.2 1.4 1 2.2 1.8 2.4-.5-2.6.4-5.2 1.6-7.3Z" />
      </svg>
    ),
  },
  {
    code: 'CIE-10',
    detail: 'ICD-11',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <ellipse cx="12" cy="12" rx="3.8" ry="8.5" />
        <line x1="3.8" y1="12" x2="20.2" y2="12" />
      </svg>
    ),
  },
  {
    code: 'SNOMED CT',
    detail: '',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <circle cx="12" cy="5.5" r="2" />
        <circle cx="6.2" cy="17.5" r="2" />
        <circle cx="17.8" cy="17.5" r="2" />
        <path d="M10.9 7.2 7.3 15.7M13.1 7.2l3.6 8.5M8.2 17.5h7.6" />
      </svg>
    ),
  },
  {
    code: 'DICOM',
    detail: '',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="2.5" />
        <circle cx="12" cy="12" r="4.2" />
        <path d="M8.5 8.5 15.5 15.5" opacity="0.65" />
      </svg>
    ),
  },
  {
    code: 'LOINC',
    detail: '',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9.5 4h5M10.5 4v5.5L5.8 18a1.5 1.5 0 0 0 1.3 2.2h9.8a1.5 1.5 0 0 0 1.3-2.2l-4.7-8.5V4" />
        <path d="M8.2 15.5h7.6" />
      </svg>
    ),
  },
  {
    code: 'openEHR',
    detail: '',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M17.5 17.5A7.5 7.5 0 1 1 19 10" />
        <circle cx="12" cy="12" r="2.8" />
      </svg>
    ),
  },
  {
    code: 'IHE',
    detail: '',
    icon: (
      <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4.2 20 8.5 12 12.8 4 8.5 12 4.2Z" />
        <path d="M4 12.8 12 17.1l8-4.3M4 16.8l8 4.3 8-4.3" />
      </svg>
    ),
  },
];

export function AuthCosmicPanel({ compact = false }: AuthCosmicPanelProps) {
  return (
    <div
      className={`relative w-full overflow-hidden bg-[#040711] text-slate-100 ${
        compact ? 'h-48 lg:hidden' : 'hidden lg:flex lg:col-span-6 min-h-screen'
      }`}
    >
      <img
        src="/src/assets/images/cheiron_centaurus_auth_1798725355866.jpg"
        alt="Constelación Centaurus y grabado antiguo del centauro Quirón en el espacio profundo con flujo de código binario"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover object-center"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />

      {/* Subtle directional scrims so the constellation and faint engraving stay crisp */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#040711]/75 via-transparent to-[#040711]/95" />

      <div className={`relative z-10 flex h-full w-full flex-col justify-between ${compact ? 'p-5' : 'p-10 xl:p-12'}`}>
        {/* Top bar: Cheiron Logo (left) & Vara de Esculapio (right) */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-slate-950/60 p-1.5 ring-1 ring-amber-200/25 backdrop-blur-sm">
              <BrandMark className={compact ? 'w-6 h-6' : 'w-7 h-7'} />
            </div>
            <div>
              <span className={`block font-display font-semibold tracking-tight text-white ${compact ? 'text-base' : 'text-xl'}`}>
                Cheiron
              </span>
              <span className="block text-[11px] tracking-wide text-amber-200/80">
                Software Clínico por SmartCODE MED®
              </span>
            </div>
          </div>

          <div
            className="rounded-xl bg-slate-950/55 px-2.5 py-2 ring-1 ring-amber-200/25 backdrop-blur-sm text-amber-200/95 drop-shadow-[0_0_10px_rgba(253,230,138,0.28)]"
            title="Vara de Esculapio"
          >
            <AsclepiusIcon className={compact ? 'w-9 h-14' : 'w-14 h-20'} />
          </div>
        </div>

        {/* Lower centered headline, description, tech logos & digital health standards */}
        {!compact && (
          <div className="space-y-4 text-center">
            <div className="mx-auto max-w-xl space-y-1.5">
              <h1 className="font-display text-3xl xl:text-4xl font-semibold leading-tight text-white [text-wrap:balance]">
                Aplicaciones Clínicas Avanzadas
              </h1>
              <p className="text-xs xl:text-sm leading-relaxed text-slate-300/85">
                Repositorio de distribución con estándares de interoperabilidad para historia clínica digital, portales de actividad asistencial, manejo de equipos y tecnología, servidores de estandarización.
              </p>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-4">
              {/* Row 1: Centered Programming & Infrastructure Logos */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] text-slate-200/90">
                {TECH_STACK.map((item) => (
                  <span
                    key={item.name}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap opacity-90 hover:opacity-100 transition-opacity"
                  >
                    <span className="text-amber-200/85">{item.icon}</span>
                    <span className="font-medium tracking-tight">{item.name}</span>
                  </span>
                ))}
              </div>

              {/* Row 2: Centered Digital Health & EHR Standards with Emblems */}
              <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-[10px] font-mono tracking-wider text-slate-300/80">
                {HEALTH_STANDARDS.map((std) => (
                  <span
                    key={std.code}
                    className="inline-flex items-center gap-1 whitespace-nowrap opacity-85 hover:opacity-100 transition-opacity"
                  >
                    <span className="text-amber-200/75">{std.icon}</span>
                    <span className="text-amber-100/85 font-medium">{std.code}</span>
                    {std.detail && <span className="text-slate-400/75">{std.detail}</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {compact && (
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10px] font-mono text-amber-100/85">
            {HEALTH_STANDARDS.slice(0, 6).map((std) => (
              <span key={std.code} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="text-amber-200/75">{std.icon}</span>
                <span>{std.code}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

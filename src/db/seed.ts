import { db } from './index.ts';
import { authorizedUsers, hardeningPrompts, paymentProviders } from './schema.ts';

let seededOnce = false;

const INITIAL_ADMINS = [
  {
    email: 'greymolinaro@gmail.com',
    fullName: 'Propietario Principal (Greymolinaro)',
    role: 'owner',
    isActive: true,
    phoneHint: 'Verificación de seguridad móvil principal',
    addedByEmail: 'system',
  },
  {
    email: 'medicinacriticahce@gmail.com',
    fullName: 'Administrador de Entorno',
    role: 'admin',
    isActive: true,
    phoneHint: 'Cuenta de administración de despliegue',
    addedByEmail: 'system',
  },
];

const INITIAL_PAYMENT_PROVIDERS = [
  {
    code: 'google_pay',
    displayName: 'Google Pay',
    providerType: 'wallet',
    isEnabled: true,
    environment: 'TEST',
    merchantId: '',
    publicKeyHint: 'Configurar Merchant ID de Google Pay Console',
    webhookUrl: '',
    instructions: 'Pago rápido con billetera Google Pay. En modo TEST puedes confirmar órdenes de demostración; cambia a PRODUCTION al agregar tu Merchant ID verificado.',
    sortOrder: 1,
  },
  {
    code: 'bank_transfer',
    displayName: 'Transferencia bancaria',
    providerType: 'transfer',
    isEnabled: true,
    environment: 'PRODUCTION',
    merchantId: '',
    publicKeyHint: '',
    webhookUrl: '',
    instructions: 'Realiza la transferencia e ingresa el número de comprobante. El administrador validará el pago para liberar la sonda o aprobar la campaña.',
    sortOrder: 2,
  },
  {
    code: 'stripe',
    displayName: 'Tarjeta / Stripe',
    providerType: 'card',
    isEnabled: false,
    environment: 'TEST',
    merchantId: '',
    publicKeyHint: 'Clave pública pk_… (los secretos se guardan en Secrets)',
    webhookUrl: '',
    instructions: 'Habilita este método cuando configures tu pasarela de tarjetas.',
    sortOrder: 3,
  },
  {
    code: 'paypal',
    displayName: 'PayPal',
    providerType: 'wallet',
    isEnabled: false,
    environment: 'TEST',
    merchantId: '',
    publicKeyHint: 'Client ID público',
    webhookUrl: '',
    instructions: 'Habilita este método cuando vincules tu cuenta comercial PayPal.',
    sortOrder: 4,
  },
];

const MASTER_PROMPTS = [
  {
    code: 'CH-PROMPT-PY-01',
    name: 'Hardening Python — CPU ID + Licencia Remota',
    language: 'python',
    version: '2.2',
    isDefault: true,
    notes:
      'Prompt maestro para modificar código Python antes de compilar con PyInstaller. Inserta verificación obligatoria en arranque y en puntos críticos sin afectar el rendimiento.',
    systemPrompt: `Eres un ingeniero de seguridad de software especializado en protección de código fuente y licenciamiento vinculado a hardware para el repositorio Cheiron.
Reglas estrictas:
1. Devuelve únicamente el código Python modificado y funcional, sin explicaciones fuera del código.
2. No elimines ni alteres la lógica de negocio original.
3. No incluyas IDs de procesador, direcciones URL (internas o externas) ni claves de licencia: Cheiron las inyecta encriptadas durante la compilación por máquina.
4. No definas la función _ch_g_verify; solo invócala en arranque y puntos críticos, porque el compilador de Cheiron la inyecta y ofusca automáticamente.
5. Usa el parámetro _force=True únicamente en el arranque principal; en puntos críticos omite _force para aprovechar la caché temporal.`,
    userPromptTemplate: `Modifica el siguiente código fuente en {{LANGUAGE}} para dejarlo listo para compilación en Cheiron (nivel de ofuscación: {{OBFUSCATION_LEVEL}}):

Requisitos obligatorios:
1. Inserta llamadas a _ch_g_verify(checkpoint, _force=False) en:
   - El arranque principal: _ch_g_verify("arranque", _force=True)
   - Cada uno de estos puntos críticos: {{CHECKPOINTS}}
2. No escribas datos del equipo, licencia ni URLs del servidor Cheiron; se inyectarán cifrados durante la compilación para cada máquina.
3. Renombra o estructura las validaciones internas de forma clara sin afectar la eficiencia ni el flujo cuando la autorización es válida.

Código fuente original:
\`\`\`python
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-WEB-01',
    name: 'Hardening HTML / JavaScript — Guardia Pre-Carga',
    language: 'html',
    version: '1.5',
    isDefault: true,
    notes:
      'Envuelve aplicaciones HTML/JS con pantalla de bloqueo pre-carga, verificación contra Cheiron y ofuscación de cadenas sensibles.',
    systemPrompt: `Eres un arquitecto de seguridad frontend para el repositorio Cheiron.
Devuelve únicamente el código HTML o JavaScript transformado, limpio y funcional, sin texto adicional.
No incluyas URLs internas/externas, IDs de procesador ni claves de licencia: Cheiron los inyecta cifrados al compilar.`,
    userPromptTemplate: `Prepara el siguiente código {{LANGUAGE}} para compilación en Cheiron (nivel: {{OBFUSCATION_LEVEL}}):

1. Inserta llamadas a window._ch_g_verify(checkpoint) (o await _ch_g_verify(checkpoint)) en los puntos críticos ({{CHECKPOINTS}}).
2. No definas la función de verificación ni incluyas direcciones del servidor Cheiron, licencias o IDs de equipo; el compilador los inserta y ofusca al generar el paquete por máquina.
3. Mantén el comportamiento original intacto cuando la verificación responde autorizada.

Código fuente original:
\`\`\`html
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-GAS-01',
    name: 'Hardening Google Apps Script — Guard + CacheService',
    language: 'appscript',
    version: '1.3',
    isDefault: true,
    notes:
      'Inserta validación remota en funciones públicas y triggers de Google Apps Script usando CacheService y PropertiesService.',
    systemPrompt: `Eres un experto en seguridad para Google Apps Script en el repositorio Cheiron.
Devuelve únicamente el archivo .gs modificado, listo para compilar en Cheiron, sin comentarios de relleno.`,
    userPromptTemplate: `Prepara el siguiente código Google Apps Script para compilación en Cheiron (nivel: {{OBFUSCATION_LEVEL}}):

1. Inserta chGuard_(checkpoint, force) al inicio de todas las funciones principales, menús, triggers y puntos críticos ({{CHECKPOINTS}}).
2. No definas chGuard_ ni incluyas URLs internas/externas, IDs de equipo ni claves de licencia; el compilador de Cheiron los inyecta cifrados al empaquetar cada licencia.
3. Mantén la lógica original intacta cuando la autorización sea válida.

Código fuente original:
\`\`\`javascript
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-PROBE-01',
    name: 'Sonda Clínica — Hardware + Perfil Médico (Consentimiento)',
    language: 'other',
    version: '1.1',
    isDefault: false,
    notes:
      'Prompt oficial para generar o extender sondas de registro en software médico. Recopila perfil profesional y especialidad clínica con consentimiento explícito para segmentación de tips publicitarios únicamente en licencias gratuitas. Prohibido recopilar datos de pacientes.',
    systemPrompt: `Eres un ingeniero de privacidad y seguridad de software médico para el repositorio Cheiron.
Reglas obligatorias:
1. Recopila el identificador único del procesador (CPU ID), propiedades técnicas básicas del equipo y ubicación aproximada.
2. Solicita al usuario con CONSENTIMIENTO EXPRESO (opt-in) datos profesionales no identificativos de pacientes para analítica comercial y tips publicitarios dirigidos exclusivamente a licencias gratuitas: profesión, especialidad médica/clínica, tipo de institución, unidad/departamento, área y cantidad estimada de usuarios del equipo.
3. PROHIBIDO leer o transmitir historias clínicas, datos de pacientes (PHI), nombres de terceros, contraseñas o archivos personales.
4. Cifra el paquete antes de enviarlo al servidor Cheiron o guardarlo como archivo .chp.`,
    userPromptTemplate: `Extiende el siguiente script de sonda en {{LANGUAGE}} para el ecosistema médico Cheiron:

1. Muestra un aviso transparente indicando que los datos profesionales opcionales solo se usarán para estadísticas agregadas y tips publicitarios en licencias gratuitas (las licencias de pago no reciben publicidad).
2. Captura mediante entrada interactiva opcional:
   - profession (Médico Especialista, Médico General, Enfermería, Farmacia, Laboratorio, Gestión Hospitalaria, Otro)
   - medicalSpecialty (Medicina Crítica / UCI, Cardiología, Urgencias, Pediatría, Cirugía, Medicina Interna, Anestesiología, Otra)
   - facilityType (Hospital público, Clínica privada, Consultorio, Laboratorio, Centro diagnóstico)
   - department, area, description, activeUsersEstimate
   - marketingConsent (boolean: True únicamente si el usuario acepta expresamente)
3. Envuelve todo el JSON en el sobre cifrado junto al token de orden y envíalo al endpoint /api/probe/register.

Código base:
\`\`\`
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-GEN-01',
    name: 'Hardening Genérico — PowerShell / Bash / Otros',
    language: 'other',
    version: '1.0',
    isDefault: true,
    notes:
      'Plantilla adaptable para cualquier otro lenguaje o script de servidor que se incorpore al repositorio Cheiron.',
    systemPrompt: `Eres un especialista en protección de ejecutables multi-lenguaje para Cheiron.
Devuelve exclusivamente el código fuente protegido, conservando su comportamiento original cuando la licencia está activa.`,
    userPromptTemplate: `Modifica este código en {{LANGUAGE}} (nivel de ofuscación: {{OBFUSCATION_LEVEL}}):

1. Añade comprobación del identificador único del procesador y consulta al servidor Cheiron al arranque y en los puntos críticos: {{CHECKPOINTS}}.
2. Ofusca la URL del servidor Cheiron y la clave de licencia para evitar inspección directa.
3. Detén todos los módulos de inmediato con un mensaje claro si hay violación de hardware o licencia inactiva.

Código fuente original:
\`\`\`
{{SOURCE_CODE}}
\`\`\``,
  },
];

export async function ensureSeeded(): Promise<void> {
  if (seededOnce) return;
  try {
    for (const admin of INITIAL_ADMINS) {
      await db
        .insert(authorizedUsers)
        .values(admin)
        .onConflictDoNothing({ target: authorizedUsers.email });
    }
    for (const prompt of MASTER_PROMPTS) {
      await db
        .insert(hardeningPrompts)
        .values(prompt)
        .onConflictDoNothing({ target: hardeningPrompts.code });
    }
    for (const provider of INITIAL_PAYMENT_PROVIDERS) {
      await db
        .insert(paymentProviders)
        .values(provider)
        .onConflictDoNothing({ target: paymentProviders.code });
    }
    seededOnce = true;
  } catch (error) {
    console.error('Seed failed (will retry on next request):', error);
  }
}

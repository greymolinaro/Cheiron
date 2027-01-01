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
    name: 'Hardening Python — CPU ID Sondaje + Servidor Periódico',
    language: 'python',
    version: '3.1',
    isDefault: true,
    notes:
      'Recibe el hash del procesador capturado por la sonda, inserta la lectura local del CPU ID y su comparación inmediata contra el hash incrustado, y realiza una verificación menos frecuente contra el servidor Cheiron reportando cada usuario conectado.',
    systemPrompt: `Eres un ingeniero de seguridad de software especializado en protección de código fuente, licenciamiento vinculado a un único procesador y analítica de audiencia conectada para el repositorio Cheiron.
Reglas estrictas:
1. Devuelve únicamente el código Python modificado y funcional, sin explicaciones fuera del código.
2. No elimines ni alteres la lógica de negocio original.
3. No incluyas URLs (internas o externas) ni claves de licencia: Cheiron las inyecta cifradas durante la compilación por máquina.
4. No definas _ch_g_verify, _ch_user_access ni _ch_user_logout; solo invócalas porque el compilador de Cheiron las inyecta y ofusca automáticamente.
5. Usa comparación LOCAL inmediata del ID del procesador en cada arranque/punto crítico contra el hash recibido del sondaje, y reserva la comparación REMOTA con el servidor para arranque, acceso de nuevo usuario y cada intervalo configurado (menos frecuente).`,
    userPromptTemplate: `Modifica el siguiente código fuente en {{LANGUAGE}} para dejarlo vinculado al equipo sondeado en Cheiron (nivel de ofuscación: {{OBFUSCATION_LEVEL}}):

Datos del equipo obtenidos durante el sondaje:
- Código de equipo: {{MACHINE_CODE}}
- Hash SHA-256 esperado del procesador (sha256("cheiron-cpu::<CPU_ID_MAYUSCULAS>")): {{CPU_ID_HASH}}
- Intervalo de comparación remota menos frecuente contra el servidor: {{SERVER_CHECK_INTERVAL_SEC}} segundos

Requisitos obligatorios:
1. Inserta una función local en Python que lea el identificador único real del procesador (Windows: ProcessorId vía PowerShell/CIM; Linux: /etc/machine-id; macOS: IOPlatformUUID), calcule sha256("cheiron-cpu::" + id.strip().upper()) y lo compare LOCALMENTE contra el hash incrustado "{{CPU_ID_HASH}}". Si no coincide (y el valor no es "INYECTAR_EN_COMPILACION"), detén la ejecución de inmediato.
2. En el arranque principal ejecuta la comparación local y luego _ch_g_verify("arranque", _force=True, session_event="startup").
3. En cada punto crítico ({{CHECKPOINTS}}) ejecuta la comparación local y llama a _ch_g_verify(checkpoint) para que el servidor revalide el procesador solo cuando haya vencido el intervalo remoto ({{SERVER_CHECK_INTERVAL_SEC}} s).
4. Cada vez que un usuario acceda/inicie sesión (o si no hay login, solicita correo electrónico, nombre y profesión al iniciar), invoca:
   _ch_user_access(user_email=..., profession=..., user_name=...)
   y al cerrar sesión invoca _ch_user_logout(user_email). Prohibido enviar datos de pacientes.
5. No escribas URLs del servidor ni claves de licencia; Cheiron las inyecta cifradas al compilar.

Código fuente original:
\`\`\`python
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-WEB-01',
    name: 'Hardening HTML / JavaScript — Guardia + Usuarios Conectados',
    language: 'html',
    version: '2.0',
    isDefault: true,
    notes:
      'Envuelve aplicaciones HTML/JS con validación de hardware, latido periódico y reporte en tiempo real del usuario conectado (correo, nombre y profesión).',
    systemPrompt: `Eres un arquitecto de seguridad frontend para el repositorio Cheiron.
Devuelve únicamente el código HTML o JavaScript transformado, limpio y funcional, sin texto adicional.
No incluyas URLs internas/externas, IDs de procesador ni claves de licencia: Cheiron los inyecta cifrados al compilar.
Prohibido recopilar o enviar datos de pacientes.`,
    userPromptTemplate: `Prepara el siguiente código {{LANGUAGE}} para compilación en Cheiron (nivel: {{OBFUSCATION_LEVEL}}):

1. Inserta llamadas a await window._ch_g_verify(checkpoint) en los puntos críticos ({{CHECKPOINTS}}) para revalidar periódicamente el equipo y la licencia.
2. Cada vez que un nuevo usuario acceda/inicie sesión en la interfaz, invoca:
   window._ch_user_access(userEmail, profession, userName)
   para informar en tiempo real al servidor Cheiron quién está conectado (correo, profesión y nombre) y alimentar las estadísticas de audiencia publicitaria.
3. Al cerrar sesión, invoca window._ch_user_logout(userEmail).
4. No definas estas funciones ni incluyas direcciones del servidor Cheiron, licencias o IDs de equipo; el compilador los inserta y ofusca para la máquina autorizada.

Código fuente original:
\`\`\`html
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-GAS-01',
    name: 'Hardening Google Apps Script — Guard + Usuarios Conectados',
    language: 'appscript',
    version: '2.0',
    isDefault: true,
    notes:
      'Inserta validación remota periódica en Google Apps Script y envía el correo electrónico y profesión del usuario activo.',
    systemPrompt: `Eres un experto en seguridad para Google Apps Script en el repositorio Cheiron.
Devuelve únicamente el archivo .gs modificado, listo para compilar en Cheiron, sin comentarios de relleno.`,
    userPromptTemplate: `Prepara el siguiente código Google Apps Script para compilación en Cheiron (nivel: {{OBFUSCATION_LEVEL}}):

1. Inserta chGuard_(checkpoint, force) al inicio de todas las funciones principales, menús, triggers y puntos críticos ({{CHECKPOINTS}}).
2. Cuando un usuario ejecute una acción interactiva, incluye su correo electrónico (Session.getActiveUser().getEmail()) y profesión si está disponible, para mantener estadísticas de uso conectadas.
3. No definas chGuard_ ni incluyas URLs internas/externas, IDs de equipo ni claves de licencia; el compilador los inyecta cifrados al empaquetar cada licencia.

Código fuente original:
\`\`\`javascript
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-PROBE-01',
    name: 'Sonda Técnica — Solo Hardware (Sin datos institucionales)',
    language: 'other',
    version: '2.0',
    isDefault: false,
    notes:
      'La sonda únicamente extrae características técnicas (ID único de procesador, SO, modelo de CPU, RAM, arquitectura) y las envía cifradas. Los datos de centro, departamento, profesión y consentimiento se capturan desde las páginas HTML.',
    systemPrompt: `Eres un ingeniero de seguridad para el repositorio Cheiron.
Reglas obligatorias:
1. La sonda debe ser 100% automática y silenciosa (sin preguntas interactivas de centro, departamento, profesión ni especialidad).
2. Solo recopila características técnicas: identificador único del procesador (CPU ID), hostname, sistema operativo, versión, arquitectura, modelo de CPU, memoria RAM y hash de interfaz de red.
3. Cifra el paquete antes de enviarlo a /api/probe/register o guardarlo como archivo .chp.`,
    userPromptTemplate: `Genera o extiende el siguiente script de sonda técnica en {{LANGUAGE}} para Cheiron:

1. Extrae exclusivamente datos técnicos del equipo sin pedir entrada por consola.
2. Envuelve el JSON cifrado junto al token y envíalo al endpoint /api/probe/register con respaldo automático .chp.

Código base:
\`\`\`
{{SOURCE_CODE}}
\`\`\``,
  },
  {
    code: 'CH-PROMPT-GEN-01',
    name: 'Hardening Genérico — PowerShell / Bash / Otros',
    language: 'other',
    version: '2.0',
    isDefault: true,
    notes:
      'Plantilla adaptable para cualquier otro lenguaje o script que deba cotejar procesador y reportar usuarios conectados en Cheiron.',
    systemPrompt: `Eres un especialista en protección de ejecutables multi-lenguaje para Cheiron.
Devuelve exclusivamente el código fuente protegido, conservando su comportamiento original cuando la licencia está activa.`,
    userPromptTemplate: `Modifica este código en {{LANGUAGE}} (nivel de ofuscación: {{OBFUSCATION_LEVEL}}):

1. Coteja el identificador único del procesador y la licencia contra el servidor Cheiron al arranque, periódicamente y en los puntos críticos: {{CHECKPOINTS}}.
2. Cada vez que un nuevo usuario acceda, envía su correo electrónico, nombre y profesión al servidor para registrar quién está conectado (sin datos de pacientes).
3. Ofusca la URL del servidor Cheiron y la clave de licencia para evitar inspección directa.
4. Detén todos los módulos de inmediato si hay violación de hardware o licencia inactiva.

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

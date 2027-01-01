import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export async function transformSourceWithPrompt(params: {
  language: string;
  systemPrompt: string;
  userPromptTemplate: string;
  sourceCode: string;
  checkpoints: string[];
  obfuscationLevel: string;
  cpuIdHash?: string;
  machineCode?: string;
  serverCheckIntervalSeconds?: number;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor. Configúrala en Settings > Secrets.');
  }

  const intervalSec = Math.max(60, Math.min(86400, Number(params.serverCheckIntervalSeconds) || 900));
  const cpuHash = (params.cpuIdHash || '').trim();
  const machineCode = (params.machineCode || '').trim();
  const templateHasCpuPlaceholder = params.userPromptTemplate.includes('{{CPU_ID_HASH}}');

  let finalUserPrompt = params.userPromptTemplate
    .replaceAll('{{LANGUAGE}}', params.language)
    .replaceAll('{{CHECKPOINTS}}', params.checkpoints.join(', '))
    .replaceAll('{{OBFUSCATION_LEVEL}}', params.obfuscationLevel)
    .replaceAll('{{CPU_ID_HASH}}', cpuHash || 'INYECTAR_EN_COMPILACION')
    .replaceAll('{{MACHINE_CODE}}', machineCode || 'POR_ASIGNAR_EN_LICENCIA')
    .replaceAll('{{SERVER_CHECK_INTERVAL_SEC}}', String(intervalSec))
    .replaceAll('{{SOURCE_CODE}}', params.sourceCode);

  if (cpuHash && !templateHasCpuPlaceholder) {
    finalUserPrompt += `

Datos de hardware capturados durante el sondaje (OBLIGATORIO usarlos):
- Código de equipo sondeado: ${machineCode || 'N/D'}
- Hash SHA-256 esperado del procesador (formato sha256("cheiron-cpu::<CPU_ID_MAYUSCULAS>")): ${cpuHash}
- Intervalo de comparación remota menos frecuente con el servidor: cada ${intervalSec} segundos (${Math.round(intervalSec / 60)} min).

Inserta explícitamente en el código modificado:
1. Una función que lea el identificador real del procesador en tiempo de ejecución (Windows: ProcessorId vía PowerShell/CIM; Linux: /etc/machine-id; macOS: IOPlatformUUID).
2. Comparación LOCAL inmediata (sin red) entre el hash SHA-256 del procesador actual y el hash incrustado ${cpuHash}, bloqueando la ejecución si no coinciden.
3. Comparación REMOTA menos frecuente (cada ${intervalSec} s y en el arranque / acceso de nuevo usuario) contra el servidor Cheiron mediante _ch_g_verify / _ch_user_access para cotejar el hash almacenado en PostgreSQL y confirmar licencia activa.`;
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: params.systemPrompt,
    input: finalUserPrompt,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('El modelo no devolvió código transformado.');
  }

  // Strip surrounding markdown code fences if present
  const fenceMatch = text.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  return fenceMatch ? fenceMatch[1] : text;
}

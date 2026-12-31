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
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor. Configúrala en Settings > Secrets.');
  }

  const finalUserPrompt = params.userPromptTemplate
    .replaceAll('{{LANGUAGE}}', params.language)
    .replaceAll('{{CHECKPOINTS}}', params.checkpoints.join(', '))
    .replaceAll('{{OBFUSCATION_LEVEL}}', params.obfuscationLevel)
    .replaceAll('{{SOURCE_CODE}}', params.sourceCode);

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

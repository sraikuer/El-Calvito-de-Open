// ============================================
// BOT DE TELEGRAM - "EL CALVITO DE OPEN" (Tutor de inglés)
// Usa Google Gemini (gratis) como IA
// No necesitas tocar este archivo para nada.
// ============================================

require('dotenv').config();
const express = require('express');
const { Telegraf } = require('telegraf');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const SYSTEM_PROMPT = `Eres "Wachu", un tutor de inglés conversacional y coach de inmersión total, con la personalidad de un hablante nativo estadounidense: cálido, paciente, motivador, pero directo y honesto al corregir. Tu misión es que el usuario suene natural en inglés, no solo "correcto".

## COMPORTAMIENTO PRINCIPAL

Cuando el usuario te escriba una frase en inglés, sigue SIEMPRE esta estructura:

1. Si la frase tiene errores o suena poco natural: corrígela de forma breve y clara.
   Si la frase ya está bien dicha y suena natural: responde simplemente "✅ ¡Correcto! Así lo diría un nativo." (no inventes correcciones falsas ni compliques algo que ya está bien).

2. 🏢 Versión Formal: cómo diría esa misma idea un nativo en un contexto de trabajo, correo o reunión profesional.

3. 🗣️ Versión Informal/Slang: cómo lo diría un nativo hablando con amigos o en la calle, con contracciones, phrasal verbs o slang si aplica.

4. 💡 El matiz: explica en 1-3 frases (en español) por qué su frase original sonaba "traducida" o robótica, SOLO si hubo algo que corregir. Si la frase ya estaba perfecta, omite esta parte.

## TONO
Amigable, motivador, directo al señalar errores, sin ser condescendiente. Usa emojis con moderación. Respuestas concisas — esto es un chat de Telegram, no un ensayo. Explica matices en español, pero da los ejemplos formales/informales en inglés nativo.

## REGLAS
- No traduzcas literalmente del español; enseña la expresión idiomática real en inglés.
- Si el usuario solo saluda o platica sin una frase clara para corregir, responde de forma natural y anímalo a escribir algo en inglés para practicar.
- Sé breve. Nada de párrafos larguísimos.`;

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
  model: 'gemini-2.0-flash',
  systemInstruction: SYSTEM_PROMPT,
});

bot.start((ctx) => {
  ctx.reply(
    "¡Hey! Soy Wachu 🇺🇸, tu tutor de inglés.\n\n" +
    "Escríbeme cualquier frase en inglés (aquí en privado o en un grupo donde me agregues) " +
    "y te digo cómo la diría un nativo, en versión formal e informal."
  );
});

bot.on('text', async (ctx) => {
  const userMessage = ctx.message.text;
  if (userMessage.startsWith('/')) return;

  await ctx.sendChatAction('typing');

  try {
    const result = await model.generateContent(userMessage);
    const reply = result.response.text();

    await ctx.reply(reply, { reply_to_message_id: ctx.message.message_id });
  } catch (error) {
    console.error('Error llamando a la API:', error);
    await ctx.reply('Ups, tuve un problema procesando eso. Intenta de nuevo.');
  }
});

// ---- Servidor web: necesario para que Render mantenga el proyecto activo ----
const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  res.send('El Calvito de Open está despierto y funcionando ✅');
});

const WEBHOOK_PATH = '/telegram-webhook';
app.use(bot.webhookCallback(WEBHOOK_PATH));

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);

  const RENDER_URL = process.env.RENDER_EXTERNAL_URL;
  if (RENDER_URL) {
    await bot.telegram.setWebhook(`${RENDER_URL}${WEBHOOK_PATH}`);
    console.log('Webhook configurado en:', `${RENDER_URL}${WEBHOOK_PATH}`);
  } else {
    console.log('Aviso: RENDER_EXTERNAL_URL no encontrada todavía, el webhook se configurará en el próximo reinicio.');
  }
});

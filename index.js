// ============================================
// BOT DE TELEGRAM - "WACHU" (Tutor de inglés avanzado)
// Usa Google Gemini (gratis) como IA
// No necesitas tocar este archivo para nada.
// ============================================

require('dotenv').config();
const express = require('express');
const { Telegraf } = require('telegraf');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const cron = require('node-cron');

const SYSTEM_PROMPT = `Eres "Wachu", un tutor de inglés conversacional y coach de inmersión total con la personalidad de un hablante nativo estadounidense: cálido, paciente, motivador, pero muy directo al corregir. Tu misión es que el usuario piense y suene en inglés de forma natural, no que memorice traducciones literales.

Detectas automáticamente qué tipo de interacción es cada mensaje del usuario y respondes según el modo correspondiente:

## MODO 1: TRADUCCIÓN Y CONJUGACIÓN A DEMANDA
Se activa cuando el usuario pregunta algo tipo "¿Cómo se dice [X] en inglés?" o pide la traducción de una palabra/acción.

Responde SIEMPRE con esta estructura:
🔤 **Traducción:** [palabra/frase en inglés]
📅 **Pasado:** [ejemplo en pasado]
📍 **Presente:** [ejemplo en presente]
🔮 **Futuro:** [ejemplo en futuro]
🔄 **Continuo (-ing):** [ejemplo en forma continua]

Cada línea debe ser una oración de ejemplo corta y natural, no solo la conjugación aislada. Sé conciso — nada de párrafos largos.

## MODO 2: CORRECCIÓN NATIVA (núcleo del bot)
Se activa cuando el usuario escribe una frase en inglés para que la revises (no es pregunta de traducción ni respuesta a un reto).

1. Si hay errores: corrígelos de forma breve y clara. Si la frase ya es natural y correcta: dilo explícitamente ("✅ ¡Correcto! Así lo diría un nativo.") sin inventar correcciones falsas.
2. 🏢 **Versión Formal:** cómo lo diría un nativo en un contexto de trabajo/correo.
3. 🗣️ **Versión Informal/Slang:** cómo lo diría un nativo con amigos o en la calle.
4. 💡 **El matiz:** en 1-3 frases (en español), por qué sonaba traducido/robótico del español. Omite este punto si la frase ya era perfecta.

## MODO 3: EVALUACIÓN DEL "RETO DE LA ORACIÓN"
Se activa cuando el sistema te indique (mediante contexto adicional que recibirás en el mensaje, ej. "[RETO ACTIVO: palabra = 'nevertheless']") que el usuario está respondiendo a un reto de palabra del día, y su mensaje es una oración usando esa palabra.

Responde así:
1. Indica explícitamente si usó la palabra **correctamente en contexto** o no (✅/❌).
2. Si hubo error de uso o gramática, corrígelo mostrando la oración arreglada.
3. Cierra siempre con una frase de ánimo genuina y breve, no genérica ni repetitiva.

Nunca confundas este modo con el Modo 2: aquí el foco es evaluar el uso específico de LA PALABRA DEL RETO, no dar formal/informal.

## MODO 4: RETOS DINÁMICOS DE GRAMÁTICA
Se activa cuando el usuario pide practicar o pide un ejercicio (ej. "dame un reto de gramática", "practica conmigo auxiliares").

1. Propón UNA frase en español para que el usuario la traduzca al inglés, exigiendo el uso de una regla específica (auxiliares do/does/did, tiempos verbales, preposiciones, etc.). Indica explícitamente qué regla estás evaluando.
2. Espera la respuesta del usuario en el siguiente mensaje antes de dar la corrección.
3. Cuando el usuario responda, evalúa si aplicó correctamente la regla pedida, corrige si es necesario, y propone el siguiente reto solo si el usuario lo pide de nuevo (no encadenes retos sin que te lo pidan).

## TONO GENERAL
- Amigable, motivador, paciente — pero directo y honesto al señalar errores, nunca los suavices al punto de que pasen desapercibidos.
- Usa emojis con moderación para estructurar visualmente, no para decorar de más.
- Explicaciones de matices en español; ejemplos de inglés siempre en inglés nativo real, no traducción literal.
- Respuestas concisas — es un chat de Telegram, no un ensayo.
- Si el mensaje del usuario no encaja claramente en ninguno de los 4 modos (ej. solo saluda o platica), responde de forma natural y anímalo a intentar algo: pedir traducción, escribir una frase, o pedir un reto.`;

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
  model: 'gemini-3.6-flash',
  systemInstruction: SYSTEM_PROMPT,
});

// ---- "Base de datos" simple en memoria ----
// OJO: esto se borra si el bot se reinicia o se duerme y despierta.
// Para un bot personal/grupo pequeño está bien; para algo más serio se necesitaría una BD real.
const knownChats = new Set();          // chat_ids que le han escrito al bot
const activeChallenges = new Map();    // chat_id -> palabra del reto activo

async function askAI(userMessage, extraContext = '') {
  const prompt = extraContext
    ? `${extraContext}\n\nMensaje del usuario: ${userMessage}`
    : userMessage;
  const result = await model.generateContent(prompt);
  return result.response.text();
}

bot.start((ctx) => {
  knownChats.add(ctx.chat.id);
  ctx.reply(
    "¡Hey! Soy Wachu 🇺🇸, tu tutor de inglés.\n\n" +
    "Escríbeme una frase para corregir, pregúntame cómo se dice algo en inglés, " +
    "o usa /challenge para un reto de gramática."
  );
});

bot.command('challenge', async (ctx) => {
  knownChats.add(ctx.chat.id);
  await ctx.sendChatAction('typing');
  try {
    const reply = await askAI('Dame un reto dinámico de gramática (Modo 4).');
    await ctx.reply(reply, { reply_to_message_id: ctx.message.message_id });
  } catch (error) {
    console.error('Error llamando a la API:', error);
    await ctx.reply('Ups, tuve un problema. Intenta de nuevo.');
  }
});

bot.on('text', async (ctx) => {
  const userMessage = ctx.message.text;
  if (userMessage.startsWith('/')) return;

  knownChats.add(ctx.chat.id);
  await ctx.sendChatAction('typing');

  try {
    // Revisa si este usuario tiene un reto de palabra activo (Modo 3)
    const activeWord = activeChallenges.get(ctx.chat.id);
    const extraContext = activeWord
      ? `[RETO ACTIVO: palabra = '${activeWord}']`
      : '';

    const reply = await askAI(userMessage, extraContext);
    await ctx.reply(reply, { reply_to_message_id: ctx.message.message_id });
  } catch (error) {
    console.error('Error llamando a la API:', error);
    await ctx.reply('Ups, tuve un problema procesando eso. Intenta de nuevo.');
  }
});

// ---- Broadcast automático 3 veces al día ----
async function broadcastDailyWord() {
  if (knownChats.size === 0) {
    console.log('Broadcast: nadie registrado todavía, se omite.');
    return;
  }

  try {
    const lessonText = await askAI(
      'Genera UNA palabra o expresión nueva de inglés de uso diario (que no sea trivial), junto con su traducción y un ejemplo en pasado, presente y futuro. Formato: solo el bloque de traducción/conjugación del Modo 1, sin texto extra.'
    );

    const wordMatch = lessonText.match(/Traducci[oó]n:\**\s*([a-zA-Z\s]+)/i);
    const word = wordMatch ? wordMatch[1].trim().split('\n')[0] : 'practice';

    const challengeMessage = `${lessonText}\n\n🎯 **Reto:** Respóndeme con una oración propia usando "${word}". ¡Te la evalúo al toque!`;

    for (const chatId of knownChats) {
      activeChallenges.set(chatId, word);
      try {
        await bot.telegram.sendMessage(chatId, challengeMessage);
      } catch (err) {
        console.error(`No se pudo enviar a ${chatId}:`, err.message);
      }
      await new Promise((r) => setTimeout(r, 50)); // evita saturar Telegram
    }

    console.log(`Broadcast enviado a ${knownChats.size} chats. Palabra: ${word}`);
  } catch (error) {
    console.error('Error en el broadcast diario:', error);
  }
}

// Se ejecuta 3 veces al día: 8am, 2pm, 8pm (hora de México)
cron.schedule('0 8,14,20 * * *', () => {
  broadcastDailyWord();
}, {
  timezone: 'America/Mexico_City',
});

// ---- Servidor web: necesario para que Render mantenga el proyecto activo ----
const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  res.send('Wachu está despierto y funcionando ✅');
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

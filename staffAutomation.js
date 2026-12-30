const { EmbedBuilder } = require('discord.js');

const CHANNELS = {
  chat: '1475769788117553214',
  games: '1477192383446909092',
  sadaka: '1587436784411738205',
  memes: '1587418254949883986',
  designs: '1587418256850034842',
  flokyNotifs: '1587416221559558256',
};

const DAILY_QUESTIONS = [
  '🎮 **Question of the Day:** What game are you grinding the most right now?',
  '🔥 **Community Poll:** Valorant, CS2, or Rocket League — which one is your #1?',
  '🎧 **Chill Check:** Drop the song or artist you are listening to right now!',
  '🎬 **Movie Night Idea:** What movie or series should we watch next in Watch Party?',
  '⚡ **Setup Check:** Drop your PC/Console setup in <#1475770073892261951> and rate others!',
  '🏆 **Hot Take:** What is the most underrated game of all time?',
  '👾 **Squad Up:** Looking for teammates? Check out `#🎯・valorant-request` or `#🔫・cs2-request`!',
];

const SADAKA_REMINDERS = [
  '﴿ مَّثَلُ الَّذِينَ يُنفِقُونَ أَمْوَالَهُمْ فِي سَبِيلِ اللَّهِ كَمَثَلِ حَبَّةٍ أَنبَتَتْ سَبْعَ سَنَابِلَ ﴾\n\n🤍 *Reminder: Even a small charity or kind word today can bring huge barakah!*',
  'قال رسول الله ﷺ: «ما نقصت صدقة من مال»\n\n🤲 *Don\'t forget to share a good deed or help someone in need today!*',
];

async function sendAsPersona(channel, guild, personaName, payload) {
  const iconUrl = guild.iconURL({ extension: 'png', size: 256 }) || undefined;
  try {
    const webhooks = await channel.fetchWebhooks();
    let wh = webhooks.find((w) => w.name === 'FLOKY Staff' && w.token);
    if (!wh) {
      wh = await channel.createWebhook({ name: 'FLOKY Staff' });
    }
    await wh.send({
      ...payload,
      username: personaName,
      avatarURL: iconUrl,
    });
  } catch {
    await channel.send(payload);
  }
}

async function shouldPost(channel, minHoursSinceLastBotPost) {
  const msgs = await channel.messages.fetch({ limit: 5 }).catch(() => null);
  if (!msgs || msgs.size === 0) return true;
  const newest = msgs.first();
  const ageHours = (Date.now() - newest.createdTimestamp) / (1000 * 60 * 60);
  return ageHours >= minHoursSinceLastBotPost;
}

/**
 * Démarre l'automatisation des posts Staff (Admin / Mod / Events) pour garder le serveur actif 24/7.
 * @param {import('discord.js').Client} client
 * @param {string} guildId
 */
function startStaffAutomation(client, guildId) {
  async function runCycle() {
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return;

    // 1. Question / Animation quotidienne dans #💬・chat (toutes les 24h si calme)
    const chatChan = await client.channels.fetch(CHANNELS.chat).catch(() => null);
    if (chatChan && chatChan.isTextBased() && (await shouldPost(chatChan, 24))) {
      const q = DAILY_QUESTIONS[Math.floor(Math.random() * DAILY_QUESTIONS.length)];
      const embed = new EmbedBuilder()
        .setColor(0xff3b5c)
        .setDescription(q)
        .setFooter({ text: 'FLOKY Staff • Daily Community' });
      await sendAsPersona(chatChan, guild, 'FLOKY Events • Staff', { embeds: [embed] });
    }

    // 2. Rappel Gaming / LFP dans #🎮・games (toutes les 48h si calme)
    const gamesChan = await client.channels.fetch(CHANNELS.games).catch(() => null);
    if (gamesChan && gamesChan.isTextBased() && (await shouldPost(gamesChan, 48))) {
      const embed = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle('🎮 Looking for a Squad?')
        .setDescription(
          'Hop into **FLOKY Rooms** or post an anonymous LFP in your game\'s `-request` channel (`Valorant`, `CS2`, `Rocket League`, `Among Us`, `GTA`, `ARK`)!'
        )
        .setFooter({ text: 'FLOKY Mod • Gaming' });
      await sendAsPersona(gamesChan, guild, 'FLOKY Mod • Staff', { embeds: [embed] });
    }

    // 3. Rappel Sadaqa dans #🤲・sadaka (toutes les 72h si calme)
    const sadakaChan = await client.channels.fetch(CHANNELS.sadaka).catch(() => null);
    if (sadakaChan && sadakaChan.isTextBased() && (await shouldPost(sadakaChan, 72))) {
      const text = SADAKA_REMINDERS[Math.floor(Math.random() * SADAKA_REMINDERS.length)];
      const embed = new EmbedBuilder()
        .setColor(0x10b981)
        .setTitle('🤲 Sadaqa Reminder')
        .setDescription(text)
        .setFooter({ text: 'FLOKY Admin • Sadaqa' });
      await sendAsPersona(sadakaChan, guild, 'FLOKY Admin • Staff', { embeds: [embed] });
    }

    // 4. Animation #😂・memes (toutes les 48h si calme)
    const memesChan = await client.channels.fetch(CHANNELS.memes).catch(() => null);
    if (memesChan && memesChan.isTextBased() && (await shouldPost(memesChan, 48))) {
      const embed = new EmbedBuilder()
        .setColor(0xf59e0b)
        .setTitle('😂 Meme Drop!')
        .setDescription('Got a funny gaming clip or meme? Drop it here and make the community laugh!')
        .setFooter({ text: 'FLOKY Mod • Memes' });
      await sendAsPersona(memesChan, guild, 'FLOKY Mod • Staff', { embeds: [embed] });
    }

    // 5. Animation #🎨・designs (toutes les 72h si calme)
    const designsChan = await client.channels.fetch(CHANNELS.designs).catch(() => null);
    if (designsChan && designsChan.isTextBased() && (await shouldPost(designsChan, 72))) {
      const embed = new EmbedBuilder()
        .setColor(0xa855f7)
        .setTitle('🎨 Design & Art Showcase')
        .setDescription('Share your latest banners, thumbnails, edits, or artwork here for feedback from the community!')
        .setFooter({ text: 'FLOKY Admin • Creative' });
      await sendAsPersona(designsChan, guild, 'FLOKY Admin • Staff', { embeds: [embed] });
    }
  }

  // Premier check 15s après le démarrage, puis toutes les 2 heures
  setTimeout(() => runCycle().catch((e) => console.warn('⚠️ Staff cycle:', e.message)), 15_000);
  setInterval(() => runCycle().catch((e) => console.warn('⚠️ Staff cycle:', e.message)), 2 * 60 * 60 * 1000);
}

module.exports = { startStaffAutomation };

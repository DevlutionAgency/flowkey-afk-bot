const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

/**
 * Envoie un message via Webhook "FLOKY Community" dans un salon donné.
 */
async function sendViaWebhook(channel, guild, payload) {
  try {
    const webhooks = await channel.fetchWebhooks();
    let wh = webhooks.find((x) => x.name === 'FLOKY Community' && x.token);
    if (!wh) {
      wh = await channel.createWebhook({ name: 'FLOKY Community' });
    }
    await wh.send({
      ...payload,
      username: 'FLOKY Community',
      avatarURL: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    });
  } catch {
    await channel.send(payload);
  }
}

/**
 * Démarre la surveillance périodique YouTube (RSS) et Kick (API v2).
 * @param {import('discord.js').Client} client
 * @param {object} config
 */
function startNotifiers(client, config) {
  const n = config.notifications;
  if (!n?.enabled) return;

  let lastVideoId = null;
  let wasKickLive = false;
  let lastKickClipId = null;
  let lastFridaySent = null;
  const intervalMs = Number(n.checkIntervalMs) || 120_000;

  async function checkYouTube() {
    if (!n.youtubeChannelId || !n.youtubeDiscordChannelId) return;
    const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(n.youtubeChannelId)}`;
    const res = await fetch(rssUrl);
    if (!res.ok) return;
    const xml = await res.text();

    const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
    if (!entryMatch) return;
    const entry = entryMatch[1];

    const videoId = entry.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = entry.match(/<title>(.*?)<\/title>/)?.[1] || 'New YouTube Video!';
    const link = entry.match(/<link rel="alternate" href="(.*?)"/)?.[1] || `https://youtu.be/${videoId}`;
    if (!videoId) return;

    // Au premier démarrage, on mémorise la dernière vidéo sans spammer
    if (lastVideoId === null) {
      lastVideoId = videoId;
      return;
    }
    if (videoId === lastVideoId) return;
    lastVideoId = videoId;

    const channel = await client.channels.fetch(n.youtubeDiscordChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(0xff0000)
      .setAuthor({ name: n.creatorName || 'FLOKY' })
      .setTitle(title)
      .setURL(link)
      .setImage(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`)
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Watch Video').setStyle(ButtonStyle.Link).setURL(link)
    );

    const mention = n.youtubeMentionRoleId ? `<@&${n.youtubeMentionRoleId}>\n` : '';
    await sendViaWebhook(channel, channel.guild, {
      content: `${mention}❤️ **FLOKY just uploaded a new video!**\n🎬 Enjoy watching and don't forget to like & subscribe!`,
      embeds: [embed],
      components: [row],
    });
  }

  async function checkKick() {
    if (!n.kickUsername || !n.kickDiscordChannelId) return;
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(n.kickUsername)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'FLOKY-Bot/1.0' },
    });
    if (!res.ok) return;
    const data = await res.json();

    const livestream = data?.livestream;
    const isLive = Boolean(livestream?.is_live);

    if (!isLive) {
      wasKickLive = false;
      return;
    }
    if (wasKickLive) return;
    wasKickLive = true;

    const channel = await client.channels.fetch(n.kickDiscordChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    const sessionTitle = livestream?.session_title || 'Live Stream Now!';
    // Éviter les doublons si le bot redémarre pendant un live
    const recentMsgs = await channel.messages.fetch({ limit: 3 }).catch(() => null);
    const alreadyPosted = recentMsgs?.some((m) => {
      const ageMs = Date.now() - m.createdTimestamp;
      return ageMs < 3 * 60 * 60 * 1000 && m.embeds?.[0]?.title === sessionTitle;
    });
    if (alreadyPosted) return;

    // Si Kick n'a pas encore généré la miniature live, attendre 30s et réessayer
    let streamThumb = livestream?.thumbnail?.url || livestream?.thumbnail?.src || null;
    if (!streamThumb) {
      await new Promise((r) => setTimeout(r, 30_000));
      const retryRes = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(n.kickUsername)}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'FLOKY-Bot/1.0' },
      }).catch(() => null);
      if (retryRes?.ok) {
        const retryData = await retryRes.json();
        streamThumb = retryData?.livestream?.thumbnail?.url || retryData?.livestream?.thumbnail?.src || null;
      }
    }

    const streamUrl = `https://kick.com/${n.kickUsername}`;
    const avatarPic = data?.user?.profile_pic || null;
    const category = livestream?.categories?.[0]?.name;

    const embed = new EmbedBuilder()
      .setColor(0x53fc18)
      .setAuthor({ name: `${n.creatorName || 'FLOKY'} is LIVE on Kick!`, iconURL: avatarPic || undefined })
      .setTitle(sessionTitle)
      .setURL(streamUrl)
      .setDescription(category ? `🎮 Category: **${category}**` : null)
      .setTimestamp();

    if (streamThumb) {
      const sep = streamThumb.includes('?') ? '&' : '?';
      embed.setImage(`${streamThumb}${sep}t=${Date.now()}`);
    } else if (data?.banner_image?.url) {
      embed.setImage(data.banner_image.url);
    }
    if (avatarPic) {
      embed.setThumbnail(avatarPic);
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Watch Stream').setStyle(ButtonStyle.Link).setURL(streamUrl)
    );

    const mention = n.kickMentionRoleId ? `<@&${n.kickMentionRoleId}>\n` : '';
    await sendViaWebhook(channel, channel.guild, {
      content: `${mention}🟢 **FLOKY is LIVE on Kick!**\n🔥 Come hang out and enjoy the stream!`,
      embeds: [embed],
      components: [row],
    });
  }

  async function checkKickClips() {
    if (!n.kickUsername || !n.kickClipsDiscordChannelId) return;
    const res = await fetch(
      `https://kick.com/api/v2/channels/${encodeURIComponent(n.kickUsername)}/clips?sort=date&time=all`,
      { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!res.ok) return;
    const data = await res.json();
    const latest = data?.clips?.[0];
    if (!latest?.id) return;

    if (lastKickClipId === null) {
      lastKickClipId = latest.id;
      return;
    }
    if (latest.id === lastKickClipId) return;
    lastKickClipId = latest.id;

    const channel = await client.channels.fetch(n.kickClipsDiscordChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    const clipPageUrl = `https://kick.com/${n.kickUsername}/clips/${latest.id}`;
    const creatorName = latest.creator?.username || n.creatorName || 'FLOKY';

    const embed = new EmbedBuilder()
      .setColor(0x53fc18)
      .setAuthor({ name: `New Kick Clip • Clipped by ${creatorName}` })
      .setTitle((latest.title || 'New Kick Clip!').trim())
      .setURL(clipPageUrl)
      .setTimestamp(latest.created_at ? new Date(latest.created_at) : new Date());

    if (latest.thumbnail_url) embed.setImage(latest.thumbnail_url);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Watch Clip').setStyle(ButtonStyle.Link).setURL(clipPageUrl)
    );

    await sendViaWebhook(channel, channel.guild, {
      content: `🎬 **New Kick clip from ${n.creatorName || 'FLOKY'}!**`,
      embeds: [embed],
      components: [row],
    });
  }

  async function checkFridayAjr() {
    if (!n.ajrDiscordChannelId) return;
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const getPart = (type) => parts.find((p) => p.type === type)?.value;
    if (getPart('weekday') !== 'Fri') return;
    const hour = Number(getPart('hour'));
    if (hour < 9) return;

    const dateKey = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
    if (lastFridaySent === dateKey) return;

    const channel = await client.channels.fetch(n.ajrDiscordChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    // Éviter le double envoi en cas de redémarrage le vendredi
    const recent = await channel.messages.fetch({ limit: 5 }).catch(() => null);
    const alreadyToday = recent?.some((m) => {
      const msgDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(m.createdAt);
      return msgDate === dateKey && m.content?.includes('surahquran.com/18.html');
    });
    if (alreadyToday) {
      lastFridaySent = dateKey;
      return;
    }

    lastFridaySent = dateKey;
    const mention = n.ajrMentionRoleId ? `<@&${n.ajrMentionRoleId}> ` : '';

    await sendViaWebhook(channel, channel.guild, {
      content: [
        '﴿إِنَّ اللَّهَ وَمَلَائِكَتَهُ يُصَلُّونَ عَلَى النَّبِيِّ يَا أَيُّهَا الَّذِينَ آمَنُوا صَلُّوا عَلَيْهِ وَسَلِّمُوا تَسْلِيمًا﴾',
        '',
        'نسأل الله أن يجعل هذه الجمعة خيرًا وبركةً وراحةً لقلوبكم جميعًا.',
        '',
        '• رابط مباشر لسورة الكهف',
        'https://surahquran.com/18.html',
        '',
        `${mention}@here`,
      ].join('\n'),
    });
  }

  const tick = () => {
    checkYouTube().catch((err) => console.error('⚠️ YouTube notifier:', err.message));
    checkKick().catch((err) => console.error('⚠️ Kick notifier:', err.message));
    checkKickClips().catch((err) => console.error('⚠️ Kick clips notifier:', err.message));
    checkFridayAjr().catch((err) => console.error('⚠️ Friday Ajr notifier:', err.message));
  };

  tick();
  setInterval(tick, intervalMs);
}

module.exports = { startNotifiers };

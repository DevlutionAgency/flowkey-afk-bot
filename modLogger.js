const { EmbedBuilder, Events } = require('discord.js');

const MOD_LOGS_CHANNEL_ID = '1587819659300966410';

/**
 * Envoie un embed de log dans le salon privé #📋・mod-logs.
 * @param {import('discord.js').Client} client
 * @param {EmbedBuilder} embed
 */
async function sendModLog(client, embed) {
  const ch = await client.channels.fetch(MOD_LOGS_CHANNEL_ID).catch(() => null);
  if (ch && ch.isTextBased()) {
    await ch.send({ embeds: [embed] }).catch(() => {});
  }
}

/**
 * Active les logs automatiques d'entrées/sorties et de messages supprimés.
 * @param {import('discord.js').Client} client
 */
function setupModLogEvents(client) {
  client.on(Events.GuildMemberAdd, (member) => {
    const embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle('📥 Member Joined')
      .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
      .setDescription(`${member.user} (\`${member.user.tag}\`) joined the server.`)
      .addFields({ name: 'Total Members', value: String(member.guild.memberCount), inline: true })
      .setTimestamp();
    sendModLog(client, embed);
  });

  client.on(Events.GuildMemberRemove, (member) => {
    const embed = new EmbedBuilder()
      .setColor(0xef4444)
      .setTitle('📤 Member Left')
      .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
      .setDescription(`${member.user.tag} (\`${member.id}\`) left the server.`)
      .setTimestamp();
    sendModLog(client, embed);
  });

  client.on(Events.MessageDelete, (message) => {
    if (!message.guild || message.author?.bot) return;
    const content = message.content?.trim();
    if (!content) return;

    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('🗑️ Message Deleted')
      .setDescription(
        `**Author:** ${message.author || 'Unknown'}\n**Channel:** ${message.channel}\n**Content:**\n${content.slice(0, 1000)}`
      )
      .setTimestamp();
    sendModLog(client, embed);
  });
}

module.exports = { MOD_LOGS_CHANNEL_ID, sendModLog, setupModLogEvents };

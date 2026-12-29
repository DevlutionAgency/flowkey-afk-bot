const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  Events,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const COUNT_CHANNEL_ID = '1587434879702798587';
const JOIN_TO_CREATE_ID = '1475905467367686207';
const COMMUNITY_CAT_ID = '1587434894684852348';

// Whispers stockés en mémoire (ID -> { fromId, toId, text })
const whispers = new Map();
// Salons vocaux temporaires créés par Join To Create
const tempVoiceIds = new Set();

/**
 * Initialise #count, #hamsa et Join To Create sur le bot contrôleur.
 * @param {import('discord.js').Client} client
 * @param {string} hamsaChannelId
 */
function setupCommunityFeatures(client, hamsaChannelId) {
  let currentCount = 0;
  let lastCounterId = null;

  // 1. Counting Game (#🔢・count)
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || message.channelId !== COUNT_CHANNEL_ID) return;
    const raw = message.content?.trim();
    if (!raw) return;

    const num = Number(raw);
    if (!Number.isInteger(num) || num !== currentCount + 1 || message.author.id === lastCounterId) {
      await message.delete().catch(() => {});
      return;
    }

    currentCount = num;
    lastCounterId = message.author.id;
    await message.react('✅').catch(() => {});
  });

  // 2. Join To Create (🔊・Join To Create)
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      // Création quand un membre rejoint Join To Create
      if (newState.channelId === JOIN_TO_CREATE_ID && newState.member) {
        const cleanName = newState.member.displayName.replace(/[^\w\s-]/g, '').trim().slice(0, 18) || 'Member';
        const vc = await newState.guild.channels.create({
          name: `🔊・${cleanName}'s Room`,
          type: ChannelType.GuildVoice,
          parent: COMMUNITY_CAT_ID,
          permissionOverwrites: [
            {
              id: newState.member.id,
              allow: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.MuteMembers],
            },
          ],
        });
        tempVoiceIds.add(vc.id);
        await newState.member.voice.setChannel(vc).catch(() => {});
      }

      // Suppression auto quand un salon temporaire devient vide
      if (oldState.channelId && tempVoiceIds.has(oldState.channelId)) {
        const ch = oldState.channel;
        if (ch && ch.members.size === 0) {
          tempVoiceIds.delete(ch.id);
          await ch.delete().catch(() => {});
        }
      }
    } catch (err) {
      console.warn('⚠️ Join To Create error:', err.message);
    }
  });

  // 3. Whispers (#🕊️・hamsa) & Boutons / Modals
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'hamsa') {
        const targetUser = interaction.options.getUser('membre', true);
        const text = interaction.options.getString('message', true);

        if (targetUser.bot) {
          await interaction.reply({ content: '❌ You cannot send a whisper to a bot.', ephemeral: true });
          return;
        }

        const hamsaChan = await client.channels.fetch(hamsaChannelId).catch(() => null);
        if (!hamsaChan || !hamsaChan.isTextBased()) {
          await interaction.reply({ content: '❌ #hamsa channel not found.', ephemeral: true });
          return;
        }

        const wid = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        whispers.set(wid, { fromId: interaction.user.id, toId: targetUser.id, text });

        const embed = new EmbedBuilder()
          .setColor(0x2b2d31)
          .setTitle('New Whisper ✉️')
          .setDescription(
            `Hey ${targetUser}, you received a secret whisper!\n` +
            `*Only ${targetUser} can open and read this message.*`
          )
          .setFooter({ text: 'FLOKY Community • Secret Whisper' })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`hamsa_open_${wid}`)
            .setLabel('Open Whisper')
            .setEmoji('📩')
            .setStyle(ButtonStyle.Secondary)
        );

        await hamsaChan.send({ content: `${targetUser}`, embeds: [embed], components: [row] });
        await interaction.reply({ content: `✅ Secret whisper sent to ${targetUser} in ${hamsaChan}!`, ephemeral: true });
        return;
      }

      if (interaction.isButton() && interaction.customId.startsWith('hamsa_open_')) {
        const wid = interaction.customId.replace('hamsa_open_', '');
        const w = whispers.get(wid);
        if (!w) {
          await interaction.reply({ content: '⏳ This whisper has expired.', ephemeral: true });
          return;
        }
        if (interaction.user.id !== w.toId && interaction.user.id !== w.fromId) {
          await interaction.reply({ content: '🔒 Only the recipient can open this whisper!', ephemeral: true });
          return;
        }

        const replyRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`hamsa_reply_${w.fromId}`)
            .setLabel('Reply Privately')
            .setEmoji('↩️')
            .setStyle(ButtonStyle.Primary)
        );

        await interaction.reply({
          ephemeral: true,
          content: `🕊️ **Secret Whisper from <@${w.fromId}>:**\n\n${w.text}`,
          components: interaction.user.id === w.toId ? [replyRow] : [],
        });
        return;
      }

      if (interaction.isButton() && interaction.customId.startsWith('hamsa_reply_')) {
        const toId = interaction.customId.replace('hamsa_reply_', '');
        const modal = new ModalBuilder()
          .setCustomId(`hamsa_modal_${toId}`)
          .setTitle('Reply to Whisper');

        const input = new TextInputBuilder()
          .setCustomId('hamsa_reply_text')
          .setLabel('Your secret reply')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true);

        modal.addComponents(new ActionRowBuilder().addComponents(input));
        await interaction.showModal(modal);
        return;
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('hamsa_modal_')) {
        const toId = interaction.customId.replace('hamsa_modal_', '');
        const text = interaction.fields.getTextInputValue('hamsa_reply_text');
        const hamsaChan = await client.channels.fetch(hamsaChannelId).catch(() => null);
        if (!hamsaChan || !hamsaChan.isTextBased()) return;

        const wid = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        whispers.set(wid, { fromId: interaction.user.id, toId, text });

        const embed = new EmbedBuilder()
          .setColor(0x2b2d31)
          .setTitle('New Whisper Reply ✉️')
          .setDescription(`<@${toId}>, you received a secret reply!\n*Only <@${toId}> can open it.*`)
          .setFooter({ text: 'FLOKY Community • Secret Whisper' })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`hamsa_open_${wid}`)
            .setLabel('Open Whisper')
            .setEmoji('📩')
            .setStyle(ButtonStyle.Secondary)
        );

        await hamsaChan.send({ content: `<@${toId}>`, embeds: [embed], components: [row] });
        await interaction.reply({ content: `✅ Secret reply sent to <@${toId}>!`, ephemeral: true });
      }
    } catch (err) {
      console.warn('⚠️ Hamsa error:', err.message);
    }
  });
}

module.exports = { setupCommunityFeatures };

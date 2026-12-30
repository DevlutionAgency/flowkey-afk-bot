const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require('discord.js');
const { sendModLog } = require('./modLogger');

const activeGiveaways = new Map();

function buildStaffCommands() {
  const clearCmd = new SlashCommandBuilder()
    .setName('clear')
    .setDescription('Delete a number of recent messages in this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((opt) =>
      opt
        .setName('amount')
        .setDescription('Number of messages to delete (1-100)')
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)
    );

  const warnCmd = new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Issue an official warning to a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('user').setDescription('Member to warn').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('Reason for the warning').setRequired(true)
    );

  const timeoutCmd = new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Timeout a member for a set duration')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) =>
      opt.setName('user').setDescription('Member to timeout').setRequired(true)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('minutes')
        .setDescription('Duration in minutes (1-10080)')
        .setMinValue(1)
        .setMaxValue(10080)
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('Reason for the timeout').setRequired(false)
    );

  const announceCmd = new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Post an official staff announcement embed')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt.setName('title').setDescription('Announcement title').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('message').setDescription('Announcement content').setRequired(true)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target channel (defaults to current)').setRequired(false)
    );

  const giveawayCmd = new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Start an interactive giveaway with a Join button')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt.setName('prize').setDescription('Prize to win').setRequired(true)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('minutes')
        .setDescription('Duration in minutes (1-10080)')
        .setMinValue(1)
        .setMaxValue(10080)
        .setRequired(true)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('winners')
        .setDescription('Number of winners (1-10)')
        .setMinValue(1)
        .setMaxValue(10)
        .setRequired(false)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target channel (defaults to current)').setRequired(false)
    );

  return [
    clearCmd.toJSON(),
    warnCmd.toJSON(),
    timeoutCmd.toJSON(),
    announceCmd.toJSON(),
    giveawayCmd.toJSON(),
  ];
}

async function registerStaffCommands(client, token, guildId, botName) {
  const rest = new REST({ version: '10' }).setToken(token);
  await rest.put(Routes.applicationGuildCommands(client.user.id, guildId), {
    body: buildStaffCommands(),
  });
  console.log(`✅ [${botName}] Commandes Staff (/clear, /warn, /timeout, /announce, /giveaway) enregistrées.`);
}

async function finishGiveaway(msgId) {
  const g = activeGiveaways.get(msgId);
  if (!g) return;
  activeGiveaways.delete(msgId);

  const entries = Array.from(g.entries);
  const winners = [];
  const pool = [...entries];
  while (winners.length < g.winnerCount && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }

  const endEmbed = new EmbedBuilder()
    .setColor(0x64748b)
    .setTitle(`🎉 GIVEAWAY ENDED — ${g.prize}`)
    .setDescription(
      winners.length > 0
        ? `🏆 **Winner(s):** ${winners.map((id) => `<@${id}>`).join(', ')}\n👥 **Total Entries:** ${entries.length}`
        : 'No valid entries were submitted.'
    )
    .setTimestamp();

  const disabledRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`gw_join_${msgId}`)
      .setLabel(`Ended (${entries.length})`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true)
  );

  await g.message.edit({ embeds: [endEmbed], components: [disabledRow] }).catch(() => {});
  if (winners.length > 0) {
    await g.channel
      .send(`🎊 Congratulations ${winners.map((id) => `<@${id}>`).join(', ')}! You won **${g.prize}**!`)
      .catch(() => {});
  }
}

async function handleStaffInteraction(interaction) {
  if (interaction.isButton() && interaction.customId.startsWith('gw_join_')) {
    const msgId = interaction.customId.replace('gw_join_', '');
    const g = activeGiveaways.get(msgId);
    if (!g) {
      await interaction.reply({ content: '⏰ This giveaway has already ended.', ephemeral: true });
      return;
    }
    if (g.entries.has(interaction.user.id)) {
      await interaction.reply({ content: '✅ You have already joined this giveaway!', ephemeral: true });
      return;
    }
    g.entries.add(interaction.user.id);
    const updatedRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`gw_join_${msgId}`)
        .setLabel(`🎉 Join Giveaway (${g.entries.size})`)
        .setStyle(ButtonStyle.Success)
    );
    await g.message.edit({ components: [updatedRow] }).catch(() => {});
    await interaction.reply({ content: `🎉 You entered the giveaway for **${g.prize}**!`, ephemeral: true });
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;
  if (!['clear', 'warn', 'timeout', 'announce', 'giveaway'].includes(commandName)) return;

  if (commandName === 'clear') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
      await interaction.reply({ content: '❌ You need **Manage Messages** permission.', ephemeral: true });
      return;
    }
    const amount = interaction.options.getInteger('amount', true);
    const deleted = await interaction.channel.bulkDelete(amount, true).catch(() => null);
    const count = deleted ? deleted.size : 0;
    await interaction.reply({ content: `🧹 Deleted **${count}** message(s).`, ephemeral: true });
    await sendModLog(
      interaction.client,
      new EmbedBuilder()
        .setColor(0x64748b)
        .setTitle('🧹 Messages Cleared')
        .setDescription(`**Moderator:** ${interaction.user}\n**Channel:** ${interaction.channel}\n**Count:** ${count}`)
        .setTimestamp()
    );
    return;
  }

  if (commandName === 'warn') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
      await interaction.reply({ content: '❌ You need **Timeout Members** permission.', ephemeral: true });
      return;
    }
    const targetUser = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason', true);

    const warnEmbed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('⚠️ Official Warning')
      .setDescription(`**Member:** ${targetUser}\n**Reason:** ${reason}\n**Moderator:** ${interaction.user}`)
      .setTimestamp();

    await targetUser
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(`⚠️ Warning in ${interaction.guild.name}`)
            .setDescription(`You received a warning.\n**Reason:** ${reason}`),
        ],
      })
      .catch(() => {});

    await interaction.reply({ embeds: [warnEmbed] });
    await sendModLog(interaction.client, warnEmbed);
    return;
  }

  if (commandName === 'timeout') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
      await interaction.reply({ content: '❌ You need **Timeout Members** permission.', ephemeral: true });
      return;
    }
    const targetMember = interaction.options.getMember('user');
    const minutes = interaction.options.getInteger('minutes', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';

    if (!targetMember || !targetMember.moderatable) {
      await interaction.reply({
        content: '❌ Unable to timeout this member (missing hierarchy permissions or invalid member).',
        ephemeral: true,
      });
      return;
    }

    await targetMember.timeout(minutes * 60 * 1000, reason);
    const embed = new EmbedBuilder()
      .setColor(0xef4444)
      .setTitle('⏳ Member Timed Out')
      .setDescription(
        `**Member:** ${targetMember.user}\n**Duration:** ${minutes} minute(s)\n**Reason:** ${reason}\n**Moderator:** ${interaction.user}`
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
    await sendModLog(interaction.client, embed);
    return;
  }

  if (commandName === 'announce') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: '❌ You need **Manage Server** permission.', ephemeral: true });
      return;
    }
    const title = interaction.options.getString('title', true);
    const message = interaction.options.getString('message', true);
    const targetChannel = interaction.options.getChannel('channel') || interaction.channel;

    const embed = new EmbedBuilder()
      .setColor(0xdc2626)
      .setTitle(`📢 ${title}`)
      .setDescription(message)
      .setFooter({ text: `FLOKY Staff • Posted by ${interaction.user.username}` })
      .setTimestamp();

    await targetChannel.send({ embeds: [embed] });
    await interaction.reply({ content: `✅ Announcement posted in ${targetChannel}.`, ephemeral: true });
    await sendModLog(
      interaction.client,
      new EmbedBuilder()
        .setColor(0xdc2626)
        .setTitle('📢 Announcement Posted')
        .setDescription(`**By:** ${interaction.user}\n**Channel:** ${targetChannel}\n**Title:** ${title}`)
        .setTimestamp()
    );
    return;
  }

  if (commandName === 'giveaway') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: '❌ You need **Manage Server** permission.', ephemeral: true });
      return;
    }
    const prize = interaction.options.getString('prize', true);
    const minutes = interaction.options.getInteger('minutes', true);
    const winnerCount = interaction.options.getInteger('winners') || 1;
    const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
    const endUnix = Math.floor((Date.now() + minutes * 60 * 1000) / 1000);

    const embed = new EmbedBuilder()
      .setColor(0xec4899)
      .setTitle(`🎉 GIVEAWAY — ${prize}`)
      .setDescription(
        `Click **🎉 Join Giveaway** below to enter!\n\n⏰ **Ends:** <t:${endUnix}:R>\n🏆 **Winners:** ${winnerCount}\n👑 **Hosted by:** ${interaction.user}`
      )
      .setFooter({ text: 'FLOKY Community Giveaways' })
      .setTimestamp();

    const sent = await targetChannel.send({ embeds: [embed] });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`gw_join_${sent.id}`)
        .setLabel('🎉 Join Giveaway (0)')
        .setStyle(ButtonStyle.Success)
    );
    await sent.edit({ components: [row] });

    activeGiveaways.set(sent.id, {
      prize,
      winnerCount,
      channel: targetChannel,
      message: sent,
      entries: new Set(),
    });
    setTimeout(() => finishGiveaway(sent.id), minutes * 60 * 1000);

    await interaction.reply({ content: `🎉 Giveaway started in ${targetChannel}!`, ephemeral: true });
  }
}

module.exports = { registerStaffCommands, handleStaffInteraction };

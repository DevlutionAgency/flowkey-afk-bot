const {
  EmbedBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require('discord.js');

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

  return [clearCmd.toJSON(), warnCmd.toJSON(), timeoutCmd.toJSON(), announceCmd.toJSON()];
}

async function registerStaffCommands(client, token, guildId, botName) {
  const rest = new REST({ version: '10' }).setToken(token);
  await rest.put(Routes.applicationGuildCommands(client.user.id, guildId), {
    body: buildStaffCommands(),
  });
  console.log(`✅ [${botName}] Commandes Staff (/clear, /warn, /timeout, /announce) enregistrées.`);
}

async function handleStaffInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;
  if (!['clear', 'warn', 'timeout', 'announce'].includes(commandName)) return;

  if (commandName === 'clear') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
      await interaction.reply({ content: '❌ You need **Manage Messages** permission.', ephemeral: true });
      return;
    }
    const amount = interaction.options.getInteger('amount', true);
    const deleted = await interaction.channel.bulkDelete(amount, true).catch(() => null);
    const count = deleted ? deleted.size : 0;
    await interaction.reply({
      content: `🧹 Deleted **${count}** message(s).`,
      ephemeral: true,
    });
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
    await interaction.reply({
      content: `✅ Announcement posted in ${targetChannel}.`,
      ephemeral: true,
    });
  }
}

module.exports = { registerStaffCommands, handleStaffInteraction };

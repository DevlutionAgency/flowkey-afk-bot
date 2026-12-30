const { EmbedBuilder, SlashCommandBuilder } = require('discord.js');

const EIGHT_BALL_ANSWERS = [
  'It is certain.',
  'Without a doubt.',
  'Yes — definitely!',
  'Most likely.',
  'Ask again later.',
  'Cannot predict now.',
  'Don\'t count on it.',
  'My sources say no.',
  'Very doubtful.',
];

/**
 * Construit les commandes fun et utilitaires pour la communauté.
 */
function buildCommunityCommands() {
  const avatarCmd = new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Display a member\'s avatar in high resolution')
    .addUserOption((opt) => opt.setName('user').setDescription('Target member').setRequired(false));

  const userinfoCmd = new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Show profile details for a member')
    .addUserOption((opt) => opt.setName('user').setDescription('Target member').setRequired(false));

  const serverinfoCmd = new SlashCommandBuilder()
    .setName('serverinfo')
    .setDescription('Show FLOKY Community server overview');

  const eightBallCmd = new SlashCommandBuilder()
    .setName('8ball')
    .setDescription('Ask the magic 8-ball a question')
    .addStringOption((opt) => opt.setName('question').setDescription('Your question').setRequired(true));

  const coinflipCmd = new SlashCommandBuilder()
    .setName('coinflip')
    .setDescription('Flip a coin (Heads or Tails)');

  return [
    avatarCmd.toJSON(),
    userinfoCmd.toJSON(),
    serverinfoCmd.toJSON(),
    eightBallCmd.toJSON(),
    coinflipCmd.toJSON(),
  ];
}

/**
 * Gère les interactions des commandes communauté.
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @returns {Promise<boolean>} true si la commande a été traitée
 */
async function handleCommunityCommand(interaction) {
  if (!interaction.isChatInputCommand()) return false;
  const { commandName } = interaction;

  if (commandName === 'avatar') {
    const user = interaction.options.getUser('user') || interaction.user;
    const url = user.displayAvatarURL({ size: 1024, extension: 'png' });
    const embed = new EmbedBuilder()
      .setColor(0x6366f1)
      .setTitle(`🖼️ ${user.username}'s Avatar`)
      .setImage(url);
    await interaction.reply({ embeds: [embed] });
    return true;
  }

  if (commandName === 'userinfo') {
    const user = interaction.options.getUser('user') || interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const embed = new EmbedBuilder()
      .setColor(0x3b82f6)
      .setTitle(`👤 ${user.username}`)
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: 'ID', value: `\`${user.id}\``, inline: true },
        { name: 'Account Created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
        {
          name: 'Joined Server',
          value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Unknown',
          inline: true,
        }
      );
    await interaction.reply({ embeds: [embed] });
    return true;
  }

  if (commandName === 'serverinfo') {
    const g = interaction.guild;
    const embed = new EmbedBuilder()
      .setColor(0xff3b5c)
      .setTitle(`🔥 ${g.name}`)
      .setThumbnail(g.iconURL({ size: 256 }) || null)
      .addFields(
        { name: 'Members', value: String(g.memberCount), inline: true },
        { name: 'Channels', value: String(g.channels.cache.size), inline: true },
        { name: 'Boosts', value: String(g.premiumSubscriptionCount || 0), inline: true }
      )
      .setFooter({ text: 'FLOKY Community' });
    await interaction.reply({ embeds: [embed] });
    return true;
  }

  if (commandName === '8ball') {
    const q = interaction.options.getString('question', true);
    const ans = EIGHT_BALL_ANSWERS[Math.floor(Math.random() * EIGHT_BALL_ANSWERS.length)];
    const embed = new EmbedBuilder()
      .setColor(0x8b5cf6)
      .setTitle('🎱 Magic 8-Ball')
      .addFields({ name: 'Question', value: q }, { name: 'Answer', value: ans });
    await interaction.reply({ embeds: [embed] });
    return true;
  }

  if (commandName === 'coinflip') {
    const res = Math.random() < 0.5 ? '🪙 **Heads!**' : '🪙 **Tails!**';
    await interaction.reply({ content: res });
    return true;
  }

  return false;
}

module.exports = { buildCommunityCommands, handleCommunityCommand };

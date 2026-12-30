require('dotenv').config();

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {
  ActionRowBuilder,
  ActivityType,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { generateWelcomeCard } = require('./welcomeCard');
const { generateStatsCard } = require('./statsCard');
const { startNotifiers } = require('./notifier');
const { setupCommunityFeatures } = require('./communityFeatures');
const { startStaffAutomation } = require('./staffAutomation');
const { registerStaffCommands, handleStaffInteraction } = require('./staffCommands');
const { setupModLogEvents } = require('./modLogger');
const { buildCommunityCommands, handleCommunityCommand } = require('./communityCommands');
const {
  VoiceConnectionStatus,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
} = require('@discordjs/voice');

const CONFIG_PATH = path.join(__dirname, 'config.json');

const ACTIVITY_TYPE_MAP = {
  Playing: ActivityType.Playing,
  Streaming: ActivityType.Streaming,
  Listening: ActivityType.Listening,
  Watching: ActivityType.Watching,
  Competing: ActivityType.Competing,
};

/**
 * Charge la configuration depuis config.json.
 * @returns {object}
 */
function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  return JSON.parse(raw);
}

/**
 * Sauvegarde la configuration dans config.json.
 * @param {object} config
 */
function saveConfig(config) {
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

/**
 * Résout le token d'un bot depuis tokenEnv (.env) ou token direct.
 * @param {object} botCfg
 * @returns {string|null}
 */
function resolveToken(botCfg) {
  const raw = botCfg.tokenEnv ? process.env[botCfg.tokenEnv] : botCfg.token;
  const trimmed = raw?.trim();
  if (!trimmed || /^VOTRE_TOKEN/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

const config = loadConfig();
const runners = new Map();

/**
 * Gère un bot Discord individuel et sa connexion AFK en salon vocal.
 */
class AfkBotRunner {
  /**
   * @param {object} botCfg
   * @param {string} token
   * @param {boolean} isController
   */
  constructor(botCfg, token, isController) {
    this.cfg = botCfg;
    this.name = botCfg.name || 'Bot';
    this.token = token;
    this.isController = isController;
    this.manualLeave = false;
    this.reconnectTimer = null;
    this.isConnecting = false;

    const intents = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates];
    if (isController) {
      intents.push(GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent);
    }

    this.client = new Client({ intents });

    this.bindEvents();
  }

  get guildId() {
    return this.cfg.guildId || config.guildId;
  }

  bindEvents() {
    this.client.once(Events.ClientReady, async (readyClient) => {
      console.log(`✅ [${this.name}] Connecté en tant que ${readyClient.user.tag}`);
      this.applyPresence(readyClient);

      if (this.isController) {
        await this.registerCommands().catch((err) => {
          console.error(`⚠️ [${this.name}] Erreur commandes slash :`, err.message);
        });
        startNotifiers(readyClient, config);
        startStaffAutomation(readyClient, this.guildId);
        this.syncBotAutoRoles(readyClient).catch(() => {});
        this.updateStatsDashboard().catch(() => {});
        setInterval(() => this.updateStatsDashboard().catch(() => {}), 30 * 60 * 1000);
      } else if (this.name === 'admin' || this.name === 'mod') {
        await registerStaffCommands(readyClient, this.token, this.guildId, this.name).catch((err) => {
          console.error(`⚠️ [${this.name}] Erreur commandes staff :`, err.message);
        });
      }

      try {
        await this.connectConfiguredChannel();
      } catch (err) {
        console.error(`❌ [${this.name}] Erreur connexion vocale initiale :`, err.message);
        this.scheduleReconnect('erreur au démarrage');
      }
    });

    this.client.on(Events.VoiceStateUpdate, (oldState, newState) => {
      if (oldState.id !== this.client.user?.id) return;
      if (oldState.channelId && !newState.channelId && !this.manualLeave) {
        this.scheduleReconnect('déconnecté du vocal');
      }
    });

    if (this.isController) {
      setupCommunityFeatures(this.client, '1587606071793680414');
      setupModLogEvents(this.client);

      this.client.on(Events.GuildMemberAdd, (member) => {
        this.syncBotAutoRoles(this.client).catch(() => {});
        this.sendWelcomeMessage(member).catch((err) => {
          console.error(`⚠️ [${this.name}] Erreur message welcome :`, err.message);
        });
      });

      this.client.on(Events.InteractionCreate, (interaction) => {
        this.handleInteraction(interaction).catch((err) => {
          console.error(`⚠️ [${this.name}] Erreur interaction :`, err.message);
        });
      });
    } else if (this.name === 'admin' || this.name === 'mod') {
      this.client.on(Events.InteractionCreate, (interaction) => {
        handleStaffInteraction(interaction).catch((err) => {
          console.error(`⚠️ [${this.name}] Erreur commande staff :`, err.message);
        });
      });
    }
  }

  applyPresence(readyClient) {
    const p = this.cfg.presence || {};
    const activities = p.activityName
      ? [
          {
            name: p.activityName,
            type: ACTIVITY_TYPE_MAP[p.activityType] ?? ActivityType.Playing,
          },
        ]
      : [];

    readyClient.user.setPresence({
      status: p.status || 'online',
      activities,
    });
  }

  async syncBotAutoRoles(readyClient) {
    const guild = await readyClient.guilds.fetch(this.guildId).catch(() => null);
    if (!guild) return;

    for (const [name, runner] of runners.entries()) {
      const roleId = runner.cfg?.autoRoleId;
      const botId = runner.client.user?.id;
      if (!roleId || !botId) continue;

      const member = await guild.members.fetch(botId).catch(() => null);
      if (member && !member.roles.cache.has(roleId)) {
        await member.roles.add(roleId, `Auto-role pour bot ${name}`).catch((err) => {
          console.warn(`⚠️ [${name}] Impossible d'ajouter autoRoleId ${roleId}:`, err.message);
        });
      }
    }
  }

  scheduleReconnect(reason) {
    if (this.manualLeave || this.reconnectTimer) return;
    const delay = Number(config.reconnectDelayMs) || 5000;
    console.log(`🔄 [${this.name}] Reconnexion prévue dans ${delay} ms (${reason})...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectConfiguredChannel().catch((err) => {
        console.error(`❌ [${this.name}] Échec reconnexion :`, err.message);
        this.scheduleReconnect('nouvelle tentative');
      });
    }, delay);
  }

  async joinChannel(channel) {
    if (this.isConnecting) return;
    this.isConnecting = true;

    try {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      const existing = getVoiceConnection(channel.guild.id, this.name);
      if (existing) {
        existing.destroy();
      }

      this.manualLeave = false;

      const connection = joinVoiceChannel({
        channelId: channel.id,
        guildId: channel.guild.id,
        group: this.name,
        adapterCreator: channel.guild.voiceAdapterCreator,
        selfMute: Boolean(this.cfg.selfMute ?? true),
        selfDeaf: Boolean(this.cfg.selfDeaf ?? false),
      });

      connection.on(VoiceConnectionStatus.Disconnected, async () => {
        if (this.manualLeave) return;
        try {
          await Promise.race([
            entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
            entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
          ]);
        } catch {
          if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
            connection.destroy();
          }
          this.scheduleReconnect('déconnecté du salon');
        }
      });

      connection.on(VoiceConnectionStatus.Destroyed, () => {
        if (!this.manualLeave) {
          this.scheduleReconnect('connexion détruite');
        }
      });

      connection.on('error', (err) => {
        console.error(`⚠️ [${this.name}] Erreur vocale :`, err.message);
      });

      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
      console.log(`🔊 [${this.name}] AFK dans "${channel.name}" (${channel.guild.name})`);
    } finally {
      this.isConnecting = false;
    }
  }

  async connectConfiguredChannel() {
    const channelId = this.cfg.voiceChannelId;
    if (!channelId || /^ID_ROOM/i.test(channelId)) {
      return false;
    }

    const channel = await this.client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isVoiceBased()) {
      console.error(`❌ [${this.name}] Salon vocal introuvable : ${channelId}`);
      return false;
    }

    await this.joinChannel(channel);
    return true;
  }

  leaveChannel() {
    this.manualLeave = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const gid = this.guildId;
    if (gid && !/^ID_DU_SERVEUR/i.test(gid)) {
      const conn = getVoiceConnection(gid, this.name);
      if (conn) conn.destroy();
    }
  }

  getStatusLine(guildId) {
    const guild = this.client.guilds.cache.get(guildId);
    const botVoice = guild?.members.me?.voice;
    const chan = botVoice?.channel ? `<#${botVoice.channel.id}>` : 'Déconnecté';
    const conn = guildId ? getVoiceConnection(guildId, this.name) : null;
    const state = conn?.state?.status ?? 'idle';
    return `• **${this.name}** (${this.client.user?.tag ?? '…'}) → ${chan} \`[${state}]\``;
  }

  async sendWelcomeMessage(member) {
    const w = config.welcome;
    if (!w?.enabled || !w?.channelId) return;
    if (member.guild.id !== this.guildId) return;

    const channel = await this.client.channels.fetch(w.channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 256 });
    const buffer = await generateWelcomeCard({
      username: member.user.username,
      avatarUrl,
      memberCount: member.guild.memberCount,
    });

    const attachment = new AttachmentBuilder(buffer, { name: 'welcome.png' });
    const lines = [
      `❤️ **Welcome to FLOKY Community, ${member}!**`,
      `✨ We hope you have an awesome time with us!`,
      ``,
      `📌 Important — check out <#1587434858756579488> to learn everything about the server, grab roles, and read <#${w.rulesChannelId}>!`,
    ];

    const payload = {
      content: lines.join('\n'),
      files: [attachment],
    };

    try {
      const webhooks = await channel.fetchWebhooks();
      let wh = webhooks.find((x) => x.name === 'FLOKY Community' && x.token);
      if (!wh) {
        wh = await channel.createWebhook({ name: 'FLOKY Community' });
      }
      await wh.send({
        ...payload,
        username: 'FLOKY Community',
        avatarURL: member.guild.iconURL({ extension: 'png', size: 256 }) || undefined,
      });
    } catch {
      await channel.send(payload);
    }
  }

  async updateStatsDashboard() {
    const statsChannelId = '1587434860862246922';
    const guild = await this.client.guilds.fetch(this.guildId).catch(() => null);
    const ch = await this.client.channels.fetch(statsChannelId).catch(() => null);
    if (!guild || !ch || !ch.isTextBased()) return;

    let kickFollowers = '135';
    let kickStatus = 'Offline';
    try {
      const kr = await fetch('https://kick.com/api/v2/channels/its-floky', {
        headers: { Accept: 'application/json', 'User-Agent': 'FLOKY-Bot/1.0' },
      });
      if (kr.ok) {
        const kd = await kr.json();
        kickFollowers = String(kd.followers_count ?? 135);
        kickStatus = kd.livestream?.is_live ? 'LIVE NOW' : 'Offline';
      }
    } catch {}

    const buf = await generateStatsCard({
      youtubeSubs: '@Its.floky2',
      youtubeVideos: 'youtube.com/@Its.floky2',
      kickFollowers,
      kickStatus,
      discordMembers: String(guild.memberCount || 0),
      discordChannels: String(guild.channels.cache.size || 0),
      discordBoosts: String(guild.premiumSubscriptionCount || 0),
    });

    const attachment = new AttachmentBuilder(buf, { name: 'floky-stats.png' });
    const oldMsgs = await ch.messages.fetch({ limit: 5 }).catch(() => null);
    if (oldMsgs) {
      for (const m of oldMsgs.values()) {
        await m.delete().catch(() => {});
      }
    }

    const webhooks = await ch.fetchWebhooks().catch(() => null);
    let wh = webhooks?.find((x) => x.name === 'FLOKY Community' && x.token);
    if (!wh) {
      wh = await ch.createWebhook({ name: 'FLOKY Community' }).catch(() => null);
    }
    if (wh) {
      await wh.send({
        files: [attachment],
        username: 'FLOKY Community',
        avatarURL: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
      });
    } else {
      await ch.send({ files: [attachment] });
    }
  }

  async registerCommands() {
    const cmd = new SlashCommandBuilder()
      .setName('afk')
      .setDescription('Gérer les bots AFK de Flowkey Communauté')
      .addSubcommand((sub) =>
        sub.setName('status').setDescription('Voir l\'état de tous les bots AFK')
      )
      .addSubcommand((sub) =>
        sub
          .setName('move')
          .setDescription('Déplacer un bot vers un autre salon vocal')
          .addStringOption((opt) =>
            opt.setName('bot').setDescription('Nom du bot (ex: Bot-1)').setRequired(true)
          )
          .addChannelOption((opt) =>
            opt
              .setName('salon')
              .setDescription('Nouveau salon vocal')
              .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
              .setRequired(true)
          )
      )
      .addSubcommand((sub) =>
        sub
          .setName('leave')
          .setDescription('Déconnecter un bot (ou tous si vide)')
          .addStringOption((opt) =>
            opt.setName('bot').setDescription('Nom du bot (laisser vide pour tous)').setRequired(false)
          )
      )
      .addSubcommand((sub) =>
        sub
          .setName('reconnect')
          .setDescription('Reconnecter un bot (ou tous si vide)')
          .addStringOption((opt) =>
            opt.setName('bot').setDescription('Nom du bot (laisser vide pour tous)').setRequired(false)
          )
      )
      .addSubcommand((sub) =>
        sub
          .setName('test-welcome')
          .setDescription('Tester la carte de bienvenue dans #welcome')
      );

    const hamsaCmd = new SlashCommandBuilder()
      .setName('hamsa')
      .setDescription('Send a secret whisper to a member in #hamsa')
      .addUserOption((opt) =>
        opt.setName('membre').setDescription('Who should receive this whisper?').setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName('message').setDescription('Your secret message').setRequired(true)
      );

    const rest = new REST({ version: '10' }).setToken(this.token);
    const body = [cmd.toJSON(), hamsaCmd.toJSON(), ...buildCommunityCommands()];

    if (this.guildId && !/^ID_DU_SERVEUR/i.test(this.guildId)) {
      await rest.put(Routes.applicationGuildCommands(this.client.user.id, this.guildId), { body });
      console.log(`✅ [${this.name}] Commandes /afk enregistrées sur le serveur ${this.guildId}`);
    } else {
      await rest.put(Routes.applicationCommands(this.client.user.id), { body });
      console.log(`✅ [${this.name}] Commandes /afk enregistrées globalement`);
    }
  }

  hasPermission(interaction) {
    if (!interaction.inGuild()) return false;
    if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
    const allowedRoles = Array.isArray(config.allowedRoleIds) ? config.allowedRoleIds : [];
    return interaction.member.roles.cache.some((r) => allowedRoles.includes(r.id));
  }

  async handleInteraction(interaction) {
    if (await handleCommunityCommand(interaction)) return;
    if (interaction.isButton()) {
      const cid = interaction.customId;

      if (cid === 'btn_verify_member') {
        const roleId = config.verifiedRoleId || '1476867650775814227';
        const member = interaction.member;
        if (!member) return;
        if (member.roles.cache.has(roleId)) {
          await interaction.reply({ content: '✅ You are already verified!', ephemeral: true });
          return;
        }
        await member.roles.add(roleId);
        await interaction.reply({ content: '✅ You are now verified! Welcome to **FLOKY Community**!', ephemeral: true });
        return;
      }

      if (cid === 'startup_rules') {
        const embed = new EmbedBuilder()
          .setTitle('📕  FLOKY Community — Server Rules')
          .setColor(0xff3b5c)
          .setDescription(
            [
              '**1.** Treat everyone with respect — no harassment, hate speech, or toxicity.',
              '**2.** No spam, flooding, or excessive pings.',
              '**3.** No self-promotion or unauthorized advertising / scam links.',
              '**4.** Keep voice channels clean — no screaming or ear-rape.',
              '**5.** Keep all chats, avatars, and usernames SFW.',
              '**6.** Follow Discord\'s Terms of Service & Community Guidelines.',
              '',
              'Need help? Open a ticket in <#1476876630143008789>.'
            ].join('\n')
          );
        await interaction.reply({ embeds: [embed], ephemeral: true });
        return;
      }

      if (cid === 'startup_info') {
        const embed = new EmbedBuilder()
          .setTitle('📖  FLOKY Community — Server Guide')
          .setColor(0xff3b5c)
          .setDescription(
            [
              '• 📢 <#1475772404696481814> — Official server news & updates',
              '• 🔴 <#1587424829643034676> — Automatic alerts for new YouTube videos',
              '• 🟢 <#1587424831333470248> — Automatic alerts when FLOKY goes LIVE on Kick',
              '• 🎬 <#1587416227670790277> — Best clips from Kick streams',
              '• 💬 <#1475769788117553214> — Main community chat',
              '• 🎮 <#1587452246323494975> / <#1477192345924534333> — Find teammates (Valorant, CS2, RL & more)',
              '• 🎫 <#1476876630143008789> — Contact Staff & Support'
            ].join('\n')
          );
        await interaction.reply({ embeds: [embed], ephemeral: true });
        return;
      }

      if (cid === 'startup_roles') {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('toggle_role_1587428336936951898')
            .setLabel('FLOKY Notifications')
            .setEmoji('🔴')
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('toggle_role_1587428338656616458')
            .setLabel('Giveaway Notifications')
            .setEmoji('🎉')
            .setStyle(ButtonStyle.Secondary)
        );
        await interaction.reply({
          content: '🎭 **Click a button below to add or remove a notification role:**',
          components: [row],
          ephemeral: true,
        });
        return;
      }

      if (cid.startsWith('toggle_role_')) {
        const roleId = cid.replace('toggle_role_', '');
        const member = interaction.member;
        if (!member) return;
        if (member.roles.cache.has(roleId)) {
          await member.roles.remove(roleId);
          await interaction.reply({ content: `➖ Removed <@&${roleId}>.`, ephemeral: true });
        } else {
          await member.roles.add(roleId);
          await interaction.reply({ content: `✅ Added <@&${roleId}>!`, ephemeral: true });
        }
        return;
      }

      if (cid === 'startup_socials') {
        await interaction.reply({
          ephemeral: true,
          content: [
            '🌐 **Follow FLOKY everywhere:**',
            '• 🟢 **Kick:** https://kick.com/its-floky',
            '• 🔴 **YouTube:** https://www.youtube.com/@Its.floky2',
          ].join('\n'),
        });
        return;
      }

      if (cid === 'ticket_info') {
        const embed = new EmbedBuilder()
          .setTitle('⚠️  Ticket System — Important Information')
          .setColor(0xff3b5c)
          .setDescription(
            [
              '**Before opening a ticket, please note:**',
              '• Sharing, leaking, screenshotting, or streaming ticket contents is **strictly prohibited** and results in a permanent ban.',
              '• All tickets are logged and archived for staff review.',
              '• Please explain your issue clearly and be respectful to the staff team.',
              '• Do **not** open a ticket for Staff Applications — use **Apply** in <#1587434858756579488> instead.',
            ].join('\n')
          )
          .setFooter({ text: 'FLOKY Community • Support' });
        await interaction.reply({ embeds: [embed], ephemeral: true });
        return;
      }

      if (cid === 'ticket_open') {
        await interaction.deferReply({ ephemeral: true });
        const guild = interaction.guild;
        const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'user';
        const existing = guild.channels.cache.find(
          (c) => c.parentId === '1476875775008313405' && c.name === `ticket-${safeName}`
        );
        if (existing) {
          await interaction.editReply(`ℹ️ You already have an open ticket: ${existing}`);
          return;
        }

        const staffRoles = ['1475064294151295017', '1476866552304238654', '1476874608941469778'];
        const overwrites = [
          { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles],
          },
          ...staffRoles.map((rid) => ({
            id: rid,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages],
          })),
        ];

        const ticketChan = await guild.channels.create({
          name: `ticket-${safeName}`,
          type: ChannelType.GuildText,
          parent: '1476875775008313405',
          permissionOverwrites: overwrites,
        });

        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ticket_close').setLabel('Close Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger)
        );
        const ticketEmbed = new EmbedBuilder()
          .setTitle('🎫  Support Ticket')
          .setColor(0xff3b5c)
          .setDescription(`Hello ${interaction.user}! Please describe your issue clearly and our staff team will assist you shortly.`)
          .setTimestamp();

        await ticketChan.send({ content: `${interaction.user}`, embeds: [ticketEmbed], components: [closeRow] });
        await interaction.editReply(`✅ Your ticket has been created: ${ticketChan}`);
        return;
      }

      if (cid === 'ticket_close') {
        await interaction.reply('🔒 Closing this ticket in 3 seconds...');
        setTimeout(() => {
          interaction.channel?.delete().catch(() => {});
        }, 3000);
        return;
      }

      if (cid === 'startup_apply') {
        const modal = new ModalBuilder()
          .setCustomId('modal_staff_apply')
          .setTitle('FLOKY Staff Application');

        const roleInput = new TextInputBuilder()
          .setCustomId('apply_role')
          .setLabel('Which position? (Mod / Helper / Event / Clip)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true);

        const ageInput = new TextInputBuilder()
          .setCustomId('apply_age')
          .setLabel('Your age & timezone')
          .setStyle(TextInputStyle.Short)
          .setRequired(true);

        const expInput = new TextInputBuilder()
          .setCustomId('apply_exp')
          .setLabel('Experience & why you want to join FLOKY Staff')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true);

        modal.addComponents(
          new ActionRowBuilder().addComponents(roleInput),
          new ActionRowBuilder().addComponents(ageInput),
          new ActionRowBuilder().addComponents(expInput)
        );
        await interaction.showModal(modal);
        return;
      }
    }

    if (interaction.isModalSubmit() && interaction.customId === 'modal_staff_apply') {
      const role = interaction.fields.getTextInputValue('apply_role');
      const age = interaction.fields.getTextInputValue('apply_age');
      const exp = interaction.fields.getTextInputValue('apply_exp');

      const staffChat = await this.client.channels.fetch('1406351065531682920').catch(() => null);
      if (staffChat && staffChat.isTextBased()) {
        const embed = new EmbedBuilder()
          .setTitle('📝  New Staff Application')
          .setColor(0xff3b5c)
          .setThumbnail(interaction.user.displayAvatarURL({ size: 256 }))
          .addFields(
            { name: 'Applicant', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: true },
            { name: 'Position', value: role, inline: true },
            { name: 'Age & Timezone', value: age, inline: true },
            { name: 'Experience & Motivation', value: exp, inline: false }
          )
          .setTimestamp();
        await staffChat.send({ embeds: [embed] });
      }

      await interaction.reply({
        content: '✅ **Your Staff application has been submitted!** Our team will review it soon.',
        ephemeral: true,
      });
      return;
    }

    if (!interaction.isChatInputCommand() || interaction.commandName !== 'afk') return;

    if (!this.hasPermission(interaction)) {
      await interaction.reply({ content: '❌ Permission refusée.', ephemeral: true });
      return;
    }

    const sub = interaction.options.getSubcommand();

    if (sub === 'status') {
      const lines = Array.from(runners.values()).map((r) => r.getStatusLine(interaction.guildId));
      await interaction.reply({
        ephemeral: true,
        content: `**Statut des bots AFK (${lines.length})**\n${lines.join('\n')}`,
      });
      return;
    }

    if (sub === 'move') {
      await interaction.deferReply({ ephemeral: true });
      const botName = interaction.options.getString('bot', true);
      const targetChannel = interaction.options.getChannel('salon', true);
      const runner = runners.get(botName);

      if (!runner) {
        const available = Array.from(runners.keys()).join(', ');
        await interaction.editReply(`❌ Bot \`${botName}\` introuvable. Disponibles : ${available}`);
        return;
      }

      runner.cfg.voiceChannelId = targetChannel.id;
      saveConfig(config);
      await runner.joinChannel(targetChannel);
      await interaction.editReply(`✅ **${runner.name}** déplacé dans **${targetChannel.name}** (sauvegardé).`);
      return;
    }

    if (sub === 'leave') {
      const botName = interaction.options.getString('bot');
      const targets = botName ? [runners.get(botName)].filter(Boolean) : Array.from(runners.values());
      if (targets.length === 0) {
        await interaction.reply({ content: `❌ Bot \`${botName}\` introuvable.`, ephemeral: true });
        return;
      }
      targets.forEach((r) => r.leaveChannel());
      await interaction.reply({
        content: `👋 ${targets.length} bot(s) déconnecté(s) du vocal.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'reconnect') {
      await interaction.deferReply({ ephemeral: true });
      const botName = interaction.options.getString('bot');
      const targets = botName ? [runners.get(botName)].filter(Boolean) : Array.from(runners.values());
      if (targets.length === 0) {
        await interaction.editReply(`❌ Bot \`${botName}\` introuvable.`);
        return;
      }
      for (const r of targets) {
        r.manualLeave = false;
        await r.connectConfiguredChannel().catch(() => {});
      }
      await interaction.editReply(`✅ Reconnexion lancée pour ${targets.length} bot(s).`);
      return;
    }

    if (sub === 'test-welcome') {
      await interaction.deferReply({ ephemeral: true });
      await this.sendWelcomeMessage(interaction.member);
      await interaction.editReply(`✅ Carte de bienvenue envoyée dans <#${config.welcome?.channelId}> !`);
    }
  }

  async start() {
    try {
      await this.client.login(this.token);
    } catch (err) {
      if (this.isController && /disallowed intents/i.test(err.message)) {
        console.warn(`⚠️ [${this.name}] Server Members Intent désactivé sur le Portail Dev — redémarrage sans welcome auto.`);
        this.client.destroy();
        this.client = new Client({
          intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
        });
        this.bindEvents();
        await this.client.login(this.token);
        return;
      }
      throw err;
    }
  }

  destroy() {
    this.leaveChannel();
    this.client.destroy();
  }
}

async function main() {
  const botEntries = Array.isArray(config.bots) ? config.bots : [];
  const validEntries = [];

  for (const entry of botEntries) {
    const token = resolveToken(entry);
    if (!token) {
      console.warn(`⚠️ [${entry.name || 'Bot'}] Token manquant ou invalide (${entry.tokenEnv || 'token'}), ignoré.`);
      continue;
    }
    validEntries.push({ entry, token });
  }

  if (validEntries.length === 0) {
    console.error('❌ Aucun token valide trouvé. Configure .env et config.json puis relance.');
    process.exit(1);
  }

  console.log(`🚀 Démarrage de ${validEntries.length} bot(s) AFK pour Flowkey Communauté...`);

  const startupDelay = Number(config.startupDelayMs) || 1500;
  for (let i = 0; i < validEntries.length; i++) {
    const { entry, token } = validEntries[i];
    const runner = new AfkBotRunner(entry, token, i === 0);
    runners.set(runner.name, runner);

    await runner.start().catch((err) => {
      console.error(`❌ [${runner.name}] Échec de connexion Discord :`, err.message);
    });

    if (i < validEntries.length - 1) {
      await new Promise((res) => setTimeout(res, startupDelay));
    }
  }
}

function shutdown(signal) {
  console.log(`\n🛑 Arrêt reçu (${signal}), déconnexion de tous les bots...`);
  for (const runner of runners.values()) {
    runner.destroy();
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

if (process.env.PORT) {
  http
    .createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('Flowkey AFK Bot OK');
    })
    .listen(Number(process.env.PORT), () => {
      console.log(`🌐 Health-check HTTP actif sur le port ${process.env.PORT}`);
    });
}

main();

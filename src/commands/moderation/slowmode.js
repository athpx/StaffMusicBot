const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { parseDuration, formatDuration } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Set or disable slowmode in a channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption((opt) => opt.setName('duration').setDescription('Slowmode delay (e.g. 0, 5s, 30s, 5m; max 6h)').setRequired(true))
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target channel (defaults to current)').addChannelTypes(ChannelType.GuildText).setRequired(false)
    ),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to change slowmode.')], flags: MessageFlags.Ephemeral });
    }

    const input = interaction.options.getString('duration', true).trim().toLowerCase();
    const channel = interaction.options.getChannel('channel') || interaction.channel;

    let seconds = 0;
    if (input === '0' || input === '0s' || input === 'off') {
      seconds = 0;
    } else {
      const ms = parseDuration(input);
      if (ms === null || ms > 21_600_000) {
        return interaction.reply({
          embeds: [errorEmbed('Invalid Slowmode', 'Use `0` / `off` or a duration up to `6h` (e.g. `5s`, `1m`).')],
          flags: MessageFlags.Ephemeral,
        });
      }
      seconds = Math.floor(ms / 1000);
    }

    await channel.setRateLimitPerUser(seconds, `Slowmode set by ${interaction.user.tag}`);
    return interaction.reply({
      embeds: [
        successEmbed(
          'Slowmode Updated',
          seconds === 0
            ? `Slowmode disabled in <#${channel.id}>.`
            : `Slowmode in <#${channel.id}> set to **${formatDuration(seconds * 1000)}**.`
        ),
      ],
    });
  },
};

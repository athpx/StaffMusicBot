const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { sendAuditLog } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Unlock a previously locked text channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Channel to unlock (defaults to current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false)
    )
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for unlocking channel').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to unlock channels.')], flags: MessageFlags.Ephemeral });
    }

    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const reason = interaction.options.getString('reason') || 'Channel unlocked by staff';

    await channel.permissionOverwrites.edit(
      interaction.guild.roles.everyone,
      { SendMessages: null, SendMessagesInThreads: null },
      { reason: `${interaction.user.tag}: ${reason}` }
    );

    if (channel.id !== interaction.channel.id) {
      await channel.send({ embeds: [successEmbed('Channel Unlocked', `This channel has been unlocked by <@${interaction.user.id}>.`)] }).catch(() => {});
    }

    await sendAuditLog(interaction.guild, 'server', successEmbed('Channel Unlocked', `**Channel:** <#${channel.id}>\n**By:** <@${interaction.user.id}>\n**Reason:** ${reason}`));

    return interaction.reply({
      embeds: [successEmbed('Channel Unlocked', `<#${channel.id}> is now unlocked.\n**Reason:** ${reason}`)],
    });
  },
};

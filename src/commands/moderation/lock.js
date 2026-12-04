const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, warnEmbed } = require('../../utils/embeds');
const { sendAuditLog } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Lock a text channel so @everyone cannot send messages')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Channel to lock (defaults to current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false)
    )
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for locking channel').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to lock channels.')], flags: MessageFlags.Ephemeral });
    }

    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const reason = interaction.options.getString('reason') || 'Channel locked by staff';

    await channel.permissionOverwrites.edit(
      interaction.guild.roles.everyone,
      { SendMessages: false, SendMessagesInThreads: false },
      { reason: `${interaction.user.tag}: ${reason}` }
    );

    if (channel.id !== interaction.channel.id) {
      await channel.send({ embeds: [warnEmbed('Channel Locked', `This channel has been locked by <@${interaction.user.id}>.\n**Reason:** ${reason}`)] }).catch(() => {});
    }

    await sendAuditLog(interaction.guild, 'server', warnEmbed('Channel Locked', `**Channel:** <#${channel.id}>\n**By:** <@${interaction.user.id}>\n**Reason:** ${reason}`));

    return interaction.reply({
      embeds: [successEmbed('Channel Locked', `<#${channel.id}> is now locked.\n**Reason:** ${reason}`)],
    });
  },
};

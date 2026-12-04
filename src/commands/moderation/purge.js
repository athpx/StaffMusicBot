const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed } = require('../../utils/embeds');
const { sendAuditLog } = require('../../utils/modLogger');

const FOURTEEN_DAYS_MS = 14 * 86_400_000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Bulk delete messages by amount, user, bots, or keyword')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((opt) =>
      opt.setName('amount').setDescription('Number of messages to scan/delete (1-100)').setMinValue(1).setMaxValue(100).setRequired(true)
    )
    .addUserOption((opt) => opt.setName('user').setDescription('Only delete messages sent by this user').setRequired(false))
    .addBooleanOption((opt) => opt.setName('bots').setDescription('Only delete messages sent by bots').setRequired(false))
    .addStringOption((opt) => opt.setName('keyword').setDescription('Only delete messages containing this text').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to purge messages.')], flags: MessageFlags.Ephemeral });
    }

    const amount = interaction.options.getInteger('amount', true);
    const targetUser = interaction.options.getUser('user');
    const botsOnly = interaction.options.getBoolean('bots') ?? false;
    const keyword = interaction.options.getString('keyword')?.toLowerCase();

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const fetched = await interaction.channel.messages.fetch({ limit: amount });
    const now = Date.now();

    const filtered = fetched.filter((msg) => {
      if (now - msg.createdTimestamp >= FOURTEEN_DAYS_MS) return false;
      if (targetUser && msg.author.id !== targetUser.id) return false;
      if (botsOnly && !msg.author.bot) return false;
      if (keyword && !msg.content.toLowerCase().includes(keyword)) return false;
      return true;
    });

    if (filtered.size === 0) {
      return interaction.editReply({
        embeds: [errorEmbed('Nothing Deleted', 'No matching messages under 14 days old were found.')],
      });
    }

    const deleted = await interaction.channel.bulkDelete(filtered, true);
    await sendAuditLog(
      interaction.guild,
      'messages',
      infoEmbed(
        'Messages Purged',
        `**Moderator:** <@${interaction.user.id}>\n**Channel:** <#${interaction.channel.id}>\n**Deleted:** ${deleted.size} message(s)`
      )
    );

    return interaction.editReply({
      embeds: [successEmbed('Purge Complete', `Deleted **${deleted.size}** message(s) in <#${interaction.channel.id}>.`)],
    });
  },
};

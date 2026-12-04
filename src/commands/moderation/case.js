const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed } = require('../../utils/embeds');
const { formatDuration } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('case')
    .setDescription('View moderation case logs, user history, or edit a case reason')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((sub) =>
      sub
        .setName('view')
        .setDescription('View details for a specific moderation case number')
        .addIntegerOption((opt) => opt.setName('number').setDescription('Case number').setMinValue(1).setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('user')
        .setDescription('View moderation history for a user')
        .addUserOption((opt) => opt.setName('user').setDescription('User to look up').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('edit-reason')
        .setDescription('Update the reason for an existing moderation case')
        .addIntegerOption((opt) => opt.setName('number').setDescription('Case number').setMinValue(1).setRequired(true))
        .addStringOption((opt) => opt.setName('reason').setDescription('New reason').setRequired(true))
    ),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have staff access.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      const num = interaction.options.getInteger('number', true);
      const c = db.getModCase(guildId, num);
      if (!c) {
        return interaction.reply({ embeds: [errorEmbed('Case Not Found', `Case **#${num}** does not exist.`)], flags: MessageFlags.Ephemeral });
      }
      const ts = Math.floor(c.created_at / 1000);
      const embed = infoEmbed(`Case #${c.case_number} — ${c.action}`, null).addFields(
        { name: 'Target', value: `<@${c.target_id}> (\`${c.target_tag}\`)`, inline: true },
        { name: 'Moderator', value: `<@${c.moderator_id}> (\`${c.moderator_tag}\`)`, inline: true },
        { name: 'Date', value: `<t:${ts}:F> (<t:${ts}:R>)`, inline: true },
        { name: 'Reason', value: c.reason, inline: false }
      );
      if (c.duration_ms) {
        embed.addFields({ name: 'Duration', value: formatDuration(c.duration_ms), inline: true });
      }
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'user') {
      const user = interaction.options.getUser('user', true);
      const cases = db.getUserCases(guildId, user.id, 15);
      if (cases.length === 0) {
        return interaction.reply({ embeds: [infoEmbed('Moderation History', `<@${user.id}> has no moderation cases.`)], flags: MessageFlags.Ephemeral });
      }
      const lines = cases.map((c) => {
        const ts = Math.floor(c.created_at / 1000);
        return `• **Case #${c.case_number}** [${c.action}] <t:${ts}:d> by <@${c.moderator_id}> — ${c.reason}`;
      });
      return interaction.reply({ embeds: [infoEmbed(`Moderation History: ${user.tag}`, lines.join('\n'))] });
    }

    if (sub === 'edit-reason') {
      const num = interaction.options.getInteger('number', true);
      const reason = interaction.options.getString('reason', true);
      const updated = db.updateModCaseReason(guildId, num, reason);
      if (!updated) {
        return interaction.reply({ embeds: [errorEmbed('Case Not Found', `Case **#${num}** does not exist.`)], flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({ embeds: [successEmbed('Case Updated', `Updated reason for **Case #${num}** to:\n${reason}`)] });
    }
  },
};

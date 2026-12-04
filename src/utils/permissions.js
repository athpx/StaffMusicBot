const { PermissionFlagsBits } = require('discord.js');
const { getDb } = require('../database/db');

function hasStaffAccess(member) {
  if (!member || !member.guild) return false;
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions.has(PermissionFlagsBits.ModerateMembers)) return true;

  const settings = getDb().getGuildSettings(member.guild.id);
  if (settings?.staff_role_id && member.roles.cache.has(settings.staff_role_id)) {
    return true;
  }
  return false;
}

function hasDjAccess(member) {
  if (!member || !member.guild) return false;
  if (hasStaffAccess(member)) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageChannels)) return true;

  const settings = getDb().getGuildSettings(member.guild.id);
  if (settings?.dj_role_id) {
    return member.roles.cache.has(settings.dj_role_id);
  }
  // If no DJ role is configured, any listener in VC can control music
  return true;
}

/**
 * Validates role hierarchy before running a moderation punishment against targetMember.
 * Returns { ok: true } or { ok: false, reason: string }.
 */
function checkModHierarchy(moderator, targetMember, botMember) {
  if (!targetMember) {
    return { ok: false, reason: 'Target member is not in this server.' };
  }
  if (targetMember.id === moderator.id) {
    return { ok: false, reason: 'You cannot moderate yourself.' };
  }
  if (targetMember.id === botMember.id) {
    return { ok: false, reason: 'I cannot moderate myself.' };
  }
  if (targetMember.id === targetMember.guild.ownerId) {
    return { ok: false, reason: 'You cannot moderate the server owner.' };
  }
  if (
    moderator.id !== moderator.guild.ownerId &&
    targetMember.roles.highest.position >= moderator.roles.highest.position
  ) {
    return { ok: false, reason: 'That member has an equal or higher role than you.' };
  }
  if (targetMember.roles.highest.position >= botMember.roles.highest.position) {
    return { ok: false, reason: 'That member has an equal or higher role than my highest role.' };
  }
  return { ok: true };
}

module.exports = {
  hasStaffAccess,
  hasDjAccess,
  checkModHierarchy,
};

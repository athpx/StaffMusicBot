const { EmbedBuilder } = require('discord.js');

const COLORS = {
  PRIMARY: 0x5865f2, // Blurple
  SUCCESS: 0x57f287, // Green
  WARNING: 0xfee75c, // Yellow
  ERROR: 0xed4245,   // Red
  INFO: 0x00b0f4,    // Cyan
  MUSIC: 0x9b59b6,   // Purple
  MOD: 0xe67e22,     // Orange
  NEUTRAL: 0x2b2d31, // Dark slate
};

function makeEmbed(color, title, description) {
  const embed = new EmbedBuilder().setColor(color).setTimestamp();
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

function successEmbed(title, description) {
  return makeEmbed(COLORS.SUCCESS, title, description);
}

function errorEmbed(title, description) {
  return makeEmbed(COLORS.ERROR, title, description);
}

function warnEmbed(title, description) {
  return makeEmbed(COLORS.WARNING, title, description);
}

function infoEmbed(title, description) {
  return makeEmbed(COLORS.INFO, title, description);
}

function modEmbed(title, description) {
  return makeEmbed(COLORS.MOD, title, description);
}

function musicEmbed(title, description) {
  return makeEmbed(COLORS.MUSIC, title, description);
}

function buildProgressBar(currentSec, totalSec, length = 14) {
  if (!totalSec || totalSec <= 0) {
    return '🔴 LIVE';
  }
  const ratio = Math.max(0, Math.min(1, currentSec / totalSec));
  const index = Math.min(length - 1, Math.floor(ratio * length));
  let bar = '';
  for (let i = 0; i < length; i += 1) {
    bar += i === index ? '🔘' : '▬';
  }
  return bar;
}

function truncate(text, maxLen = 1000) {
  if (!text) return '';
  const str = String(text);
  return str.length > maxLen ? `${str.slice(0, maxLen - 3)}...` : str;
}

module.exports = {
  COLORS,
  makeEmbed,
  successEmbed,
  errorEmbed,
  warnEmbed,
  infoEmbed,
  modEmbed,
  musicEmbed,
  buildProgressBar,
  truncate,
};

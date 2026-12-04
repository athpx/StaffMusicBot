const { getDb } = require('../database/db');
const { recordModCase } = require('./modLogger');

async function processDueTempPunishments(client) {
  const db = getDb();
  const due = db.getDueTempPunishments(Date.now());
  if (!due || due.length === 0) return;

  for (const item of due) {
    try {
      if (item.type === 'tempban') {
        const guild = client.guilds.cache.get(item.guild_id) || (await client.guilds.fetch(item.guild_id).catch(() => null));
        if (guild) {
          const ban = await guild.bans.fetch(item.user_id).catch(() => null);
          if (ban) {
            await guild.members.unban(item.user_id, `Temp-ban expired: ${item.reason}`);
            await recordModCase({
              guild,
              action: 'UNBAN',
              target: ban.user,
              moderator: client.user,
              reason: `Automatic unban — temp-ban expired (${item.reason})`,
            });
          }
        }
      }
    } catch (err) {
      console.error(`[scheduler] Failed processing temp punishment #${item.id}:`, err.message);
    } finally {
      db.deactivateTempPunishment(item.id);
    }
  }
}

function startScheduler(client) {
  // Run once shortly after startup, then every 30 seconds
  const initialTimer = setTimeout(() => {
    processDueTempPunishments(client).catch(() => {});
  }, 5000);
  const interval = setInterval(() => {
    processDueTempPunishments(client).catch(() => {});
  }, 30_000);

  return () => {
    clearTimeout(initialTimer);
    clearInterval(interval);
  };
}

module.exports = {
  processDueTempPunishments,
  startScheduler,
};

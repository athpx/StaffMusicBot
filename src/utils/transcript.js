const fs = require('node:fs');
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const config = require('../config');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Fetches up to `limit` messages from a Discord channel in chronological order.
 */
async function fetchAllChannelMessages(channel, limit = 500) {
  const collected = [];
  let beforeId = undefined;

  while (collected.length < limit) {
    const batch = await channel.messages.fetch({
      limit: Math.min(100, limit - collected.length),
      before: beforeId,
    });
    if (!batch || batch.size === 0) break;
    for (const msg of batch.values()) {
      collected.push(msg);
    }
    beforeId = batch.last().id;
    if (batch.size < 100) break;
  }

  return collected.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

function renderHtmlTranscript({ guildName, channelName, ticketNumber, categoryLabel, openerTag, closedByTag, messages }) {
  const rows = messages
    .map((msg) => {
      const authorTag = msg.author?.tag || msg.author?.username || 'Unknown User';
      const avatar =
        typeof msg.author?.displayAvatarURL === 'function'
          ? msg.author.displayAvatarURL({ size: 64 })
          : 'https://cdn.discordapp.com/embed/avatars/0.png';
      const time = new Date(msg.createdTimestamp || Date.now()).toISOString().replace('T', ' ').slice(0, 19);
      const isBot = Boolean(msg.author?.bot);
      const content = escapeHtml(msg.content || '').replace(/\n/g, '<br>');

      const attachmentsHtml =
        msg.attachments && msg.attachments.size > 0
          ? `<div class="attachments">${Array.from(msg.attachments.values())
              .map((att) => `<a href="${escapeHtml(att.url)}" target="_blank">[Attachment: ${escapeHtml(att.name || 'file')}]</a>`)
              .join(' ')}</div>`
          : '';

      const embedsHtml =
        msg.embeds && msg.embeds.length > 0
          ? msg.embeds
              .map(
                (emb) =>
                  `<div class="embed">${emb.title ? `<div class="embed-title">${escapeHtml(emb.title)}</div>` : ''}${
                    emb.description ? `<div class="embed-desc">${escapeHtml(emb.description).replace(/\n/g, '<br>')}</div>` : ''
                  }</div>`
              )
              .join('')
          : '';

      return `
      <div class="msg">
        <img class="avatar" src="${escapeHtml(avatar)}" alt="avatar" />
        <div class="body">
          <div class="meta">
            <span class="author">${escapeHtml(authorTag)}</span>
            ${isBot ? '<span class="bot-badge">BOT</span>' : ''}
            <span class="time">${escapeHtml(time)} UTC</span>
          </div>
          ${content ? `<div class="content">${content}</div>` : ''}
          ${attachmentsHtml}
          ${embedsHtml}
        </div>
      </div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Ticket #${escapeHtml(ticketNumber)} — ${escapeHtml(channelName)}</title>
<style>
  body { background: #1e1f22; color: #dbdee1; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 24px; }
  .header { background: #2b2d31; border-left: 4px solid #5865f2; padding: 16px 20px; border-radius: 8px; margin-bottom: 20px; }
  .header h1 { margin: 0 0 8px 0; font-size: 20px; color: #fff; }
  .header p { margin: 4px 0; font-size: 13px; color: #b5bac1; }
  .messages { background: #313338; border-radius: 8px; padding: 12px 16px; }
  .msg { display: flex; gap: 12px; padding: 10px 4px; border-bottom: 1px solid #3f4147; }
  .msg:last-child { border-bottom: none; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
  .body { flex: 1; min-width: 0; }
  .meta { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
  .author { font-weight: 600; color: #fff; font-size: 14px; }
  .bot-badge { background: #5865f2; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; }
  .time { font-size: 11px; color: #949ba4; }
  .content { font-size: 14px; line-height: 1.45; word-wrap: break-word; }
  .attachments a { color: #00a8fc; font-size: 13px; text-decoration: none; display: inline-block; margin-top: 4px; }
  .embed { background: #2b2d31; border-left: 3px solid #5865f2; padding: 8px 12px; border-radius: 4px; margin-top: 6px; font-size: 13px; }
  .embed-title { font-weight: 600; color: #fff; margin-bottom: 4px; }
  .embed-desc { color: #dbdee1; }
</style>
</head>
<body>
  <div class="header">
    <h1>Ticket #${escapeHtml(ticketNumber)} — #${escapeHtml(channelName)}</h1>
    <p><strong>Server:</strong> ${escapeHtml(guildName)} | <strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
    <p><strong>Opened by:</strong> ${escapeHtml(openerTag)} | <strong>Closed/Saved by:</strong> ${escapeHtml(closedByTag)} | <strong>Messages:</strong> ${messages.length}</p>
  </div>
  <div class="messages">
    ${rows || '<p>No messages recorded.</p>'}
  </div>
</body>
</html>`;
}

function renderTextTranscript({ guildName, channelName, ticketNumber, categoryLabel, openerTag, closedByTag, messages }) {
  const header = [
    `=== TICKET #${ticketNumber} (#${channelName}) ===`,
    `Server: ${guildName}`,
    `Category: ${categoryLabel}`,
    `Opened by: ${openerTag}`,
    `Saved by: ${closedByTag}`,
    `Messages: ${messages.length}`,
    '==========================================',
    '',
  ];

  const lines = messages.map((msg) => {
    const time = new Date(msg.createdTimestamp || Date.now()).toISOString();
    const author = msg.author?.tag || msg.author?.username || 'Unknown';
    const text = msg.content || (msg.embeds?.length ? `[Embed: ${msg.embeds[0].title || 'embed'}]` : '[Attachment/Empty]');
    return `[${time}] ${author}: ${text}`;
  });

  return header.concat(lines).join('\n');
}

async function createTicketTranscriptFiles(channel, ticket, closedByUser) {
  const messages = await fetchAllChannelMessages(channel, 500);
  const openerMember = await channel.guild.members.fetch(ticket.opener_id).catch(() => null);
  const openerTag = openerMember?.user?.tag || `User ${ticket.opener_id}`;
  const closedByTag = closedByUser?.tag || closedByUser?.username || 'Staff';

  const meta = {
    guildName: channel.guild.name,
    channelName: channel.name,
    ticketNumber: ticket.ticket_number,
    categoryLabel: ticket.category_label,
    openerTag,
    closedByTag,
    messages,
  };

  const html = renderHtmlTranscript(meta);
  const txt = renderTextTranscript(meta);

  const transcriptsDir = path.join(config.dataDir, 'transcripts', channel.guild.id);
  fs.mkdirSync(transcriptsDir, { recursive: true });
  const baseName = `ticket-${String(ticket.ticket_number).padStart(4, '0')}`;
  const htmlPath = path.join(transcriptsDir, `${baseName}.html`);
  fs.writeFileSync(htmlPath, html, 'utf8');

  return {
    messageCount: messages.length,
    htmlPath,
    attachments: [
      new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `${baseName}.html` }),
      new AttachmentBuilder(Buffer.from(txt, 'utf8'), { name: `${baseName}.txt` }),
    ],
  };
}

module.exports = {
  renderHtmlTranscript,
  renderTextTranscript,
  createTicketTranscriptFiles,
};

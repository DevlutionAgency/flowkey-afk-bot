const { createCanvas } = require('@napi-rs/canvas');

/**
 * Dessine une carte de statistique individuelle arrondie.
 */
function drawStatBox(ctx, x, y, w, h, accentColor, label, value) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = '#141720';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.stroke();

  // Pastille couleur à gauche
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 18, 36, 36, 8);
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.18;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Valeur principale
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(String(value), x + 64, y + 36);

  // Sous-titre
  ctx.font = '600 13px sans-serif';
  ctx.fillStyle = '#8b92a5';
  ctx.fillText(label, x + 64, y + 55);
  ctx.restore();
}

/**
 * Génère l'image dashboard FLOKY STATS (style SXB STATS).
 */
async function generateStatsCard({
  youtubeSubs = 'YouTube',
  youtubeVideos = '@Its.floky2',
  kickFollowers = '0',
  kickStatus = 'Offline',
  discordMembers = '0',
  discordChannels = '0',
  discordBoosts = '0',
}) {
  const width = 880;
  const height = 470;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Fond principal sombre
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  // Bordure extérieure subtile
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Header
  ctx.font = 'bold 24px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText('FLOKY STATS', 32, 46);

  ctx.font = '600 12px sans-serif';
  ctx.fillStyle = '#6b7280';
  ctx.fillText('LIVE COMMUNITY DASHBOARD', 32, 66);

  // Badge LIVE en haut à droite
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(width - 108, 26, 76, 26, 13);
  ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#4ade80';
  ctx.textAlign = 'center';
  ctx.fillText('● LIVE', width - 70, 43);
  ctx.restore();

  // Section 1 : STREAMING & YOUTUBE
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('|  STREAMING & YOUTUBE', 32, 102);

  drawStatBox(ctx, 32, 114, 260, 74, '#ff0000', 'YouTube Channel', youtubeSubs);
  drawStatBox(ctx, 310, 114, 260, 74, '#53fc18', 'Kick Followers', kickFollowers);
  drawStatBox(ctx, 588, 114, 260, 74, '#38bdf8', 'Kick Stream', kickStatus);

  // Section 2 : DISCORD
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('|  DISCORD COMMUNITY', 32, 222);

  drawStatBox(ctx, 32, 234, 260, 74, '#5865f2', 'Total Members', discordMembers);
  drawStatBox(ctx, 310, 234, 260, 74, '#10b981', 'Total Channels', discordChannels);
  drawStatBox(ctx, 588, 234, 260, 74, '#f472b6', 'Server Boosts', discordBoosts);

  // Section 3 : LINKS
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('|  OFFICIAL LINKS', 32, 342);

  drawStatBox(ctx, 32, 354, 400, 74, '#53fc18', 'kick.com/its-floky', 'Kick');
  drawStatBox(ctx, 448, 354, 400, 74, '#ff0000', youtubeVideos, 'YouTube');

  return canvas.toBuffer('image/png');
}

module.exports = { generateStatsCard };

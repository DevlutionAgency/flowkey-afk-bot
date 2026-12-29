const { createCanvas, loadImage } = require('@napi-rs/canvas');

/**
 * Génère une carte de bienvenue PNG style Streamer (SHoNgxBoNg / FLOKY).
 * @param {object} options
 * @param {string} options.username
 * @param {string} options.avatarUrl
 * @param {number} [options.memberCount]
 * @returns {Promise<Buffer>}
 */
async function generateWelcomeCard({ username, avatarUrl, memberCount }) {
  const width = 760;
  const height = 260;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);

  // Carte sombre principale à droite de l'avatar (forme biseautée style SXB)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(150, 48);
  ctx.lineTo(720, 48);
  ctx.lineTo(740, 68);
  ctx.lineTo(740, 195);
  ctx.lineTo(705, 222);
  ctx.lineTo(150, 222);
  ctx.closePath();

  const cardGrad = ctx.createLinearGradient(150, 48, 740, 222);
  cardGrad.addColorStop(0, '#14151a');
  cardGrad.addColorStop(1, '#0d0e12');
  ctx.fillStyle = cardGrad;
  ctx.fill();

  ctx.lineWidth = 2;
  const borderGrad = ctx.createLinearGradient(150, 48, 740, 222);
  borderGrad.addColorStop(0, 'rgba(255, 65, 95, 0.75)');
  borderGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
  borderGrad.addColorStop(1, 'rgba(255, 65, 95, 0.65)');
  ctx.strokeStyle = borderGrad;
  ctx.stroke();
  ctx.restore();

  // Petits détails géométriques / étoiles subtiles (style SXB)
  const sparkles = [
    [685, 76, 3],
    [705, 92, 2],
    [665, 198, 2.5],
    [690, 185, 1.8],
    [280, 200, 2],
    [540, 66, 2],
  ];
  for (const [sx, sy, r] of sparkles) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 70, 100, 0.7)';
    ctx.fill();
  }

  // Ligne d'accent sous le titre
  ctx.beginPath();
  ctx.moveTo(255, 114);
  ctx.lineTo(520, 114);
  const lineGrad = ctx.createLinearGradient(255, 114, 520, 114);
  lineGrad.addColorStop(0, '#ff3b5c');
  lineGrad.addColorStop(1, 'rgba(255, 59, 92, 0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Texte "WELCOME TO"
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#ff4664';
  ctx.fillText('WELCOME TO', 255, 98);

  // Badge "FLOKY" à côté de WELCOME TO
  const badgeX = 398;
  const badgeY = 74;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, 94, 30, 6);
  ctx.fillStyle = 'rgba(255, 70, 100, 0.14)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#ff4664';
  ctx.stroke();
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText('FLOKY', badgeX + 47, badgeY + 21);
  ctx.restore();

  // Nom d'utilisateur du membre
  ctx.save();
  const cleanName = (username || 'Membre').slice(0, 22);
  ctx.font = 'bold 36px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(cleanName, 255, 162);

  if (memberCount) {
    ctx.font = '600 15px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(`Membre #${memberCount}  •  FLOKY Communauté`, 255, 194);
  } else {
    ctx.font = '600 15px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText('FLOKY Communauté', 255, 194);
  }
  ctx.restore();

  // Avatar circulaire avec anneau lumineux à gauche
  const cx = 135;
  const cy = 130;
  const radius = 92;

  // Halo externe
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
  const ringGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  ringGrad.addColorStop(0, '#ff3b5c');
  ringGrad.addColorStop(0.5, '#ff7a59');
  ringGrad.addColorStop(1, '#ff3b5c');
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Anneau sombre intérieur
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 1, 0, Math.PI * 2);
  ctx.fillStyle = '#0f1014';
  ctx.fill();
  ctx.restore();

  // Image de l'avatar découpée en cercle
  try {
    const avatar = await loadImage(avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(avatar, cx - radius + 3, cy - radius + 3, (radius - 3) * 2, (radius - 3) * 2);
    ctx.restore();
  } catch {
    // Fallback discret si l'avatar ne charge pas
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
    ctx.fillStyle = '#23252d';
    ctx.fill();
    ctx.restore();
  }

  return canvas.toBuffer('image/png');
}

module.exports = { generateWelcomeCard };

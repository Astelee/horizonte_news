// Emblemas animados do site — mesmas cores e molduras do app
// (lib/widgets/animated_emblem.dart). SVG com animação nativa.
// id: [sombra, meio, luz, aura, moldura 0=cristal 1=coroa 2=fênix]
const SPECS = {
  first_login: ['#0A2552', '#1E88E5', '#BBDEFB', '#29B6F6', 0],
  '1h_online': ['#04301E', '#12A15F', '#A9F5D2', '#2ECC71', 0],
  '10h_online': ['#5A3900', '#D9A21B', '#FFF1A6', '#FFCA28', 1],
  articles_100: ['#3B0F04', '#C4501F', '#FFC4A3', '#FF7043', 1],
  first_share: ['#033F4A', '#19B9CC', '#E3FCFF', '#26C6DA', 0],
  first_comment: ['#2B0948', '#8E44C9', '#E8CCFF', '#BA68C8', 1],
  level_5: ['#674000', '#E8B620', '#FFF7B0', '#FFD54F', 1],
  level_10: ['#7A4B00', '#FFC107', '#FFFDE7', '#FFD54F', 2],
  level_20: ['#190A52', '#7C4DFF', '#E3D8FF', '#B388FF', 2],
  level_30: ['#8A2500', '#FF7A00', '#FFF59D', '#FF9100', 2],
};

let uid = 0;
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i, (i * 360) / n)).join('');

export function emblemSvg(id, icon, size = 84, unlocked = true) {
  const [dark, mid, light, glow, tier] = unlocked
    ? SPECS[id] || SPECS.first_login
    : ['#222', '#4a4a4a', '#777', '#333', (SPECS[id] || SPECS.first_login)[4]];
  const move = unlocked && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const u = `em${++uid}`;
  const metal = `url(#${u}m)`;
  const spin = (dur, back) => (move
    ? `<animateTransform attributeName="transform" type="rotate" from="${back ? 360 : 0} 100 102" to="${back ? 0 : 360} 100 102" dur="${dur}s" repeatCount="indefinite"/>`
    : '');
  const anim = (attr, values, dur, begin = 0) => (move
    ? `<animate attributeName="${attr}" values="${values}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`
    : '');

  let frame;
  if (tier === 0) {
    frame = `<g>${spin(12)}${rep(8, (i, a) => `<path transform="rotate(${a} 100 102)" d="M100 ${i % 2 ? 18 : 4}l11 28-11 26-11-26z" fill="${metal}"/>`)}</g>`
      + [30, -30].map((a, i) => `<g transform="rotate(${a} 100 102)"><ellipse cx="100" cy="102" rx="86" ry="30" fill="none" stroke="${light}" stroke-opacity=".7" stroke-width="1.5"/><circle r="5" fill="${light}" cx="${move ? 0 : 186}" cy="${move ? 0 : 102}">${move ? `<animateMotion dur="${4 + i}s" repeatCount="indefinite" path="M186 102a86 30 0 1 1-172 0a86 30 0 1 1 172 0"/>` : ''}</circle></g>`).join('');
  } else if (tier === 1) {
    frame = `<g>${spin(12)}${rep(16, (i, a) => `<path transform="rotate(${a} 100 102)" d="M95 48L100 ${i % 2 ? 24 : 6}l5 ${i % 2 ? 24 : 42}z" fill="${metal}"/>`)}</g>`
      + [1, -1].map((s) => rep(6, (i) => {
        const t = ((25 + i * 22) * Math.PI) / 180;
        const x = 100 - s * 66 * Math.sin(t);
        const y = 102 + 66 * Math.cos(t);
        return `<ellipse cx="${x}" cy="${y}" rx="14" ry="6.5" transform="rotate(${s * (i * 22 - 35)} ${x} ${y})" fill="${metal}"/>`;
      })).join('');
  } else {
    const wing = (s) => `<g>${move ? `<animateTransform attributeName="transform" type="rotate" values="0 100 102;${s * 9} 100 102;0 100 102" dur="1.7s" repeatCount="indefinite"/>` : ''}${rep(5, (i) => {
      const x = (d) => 100 - s * d;
      return `<path d="M${x(30)} ${92 + i * 11}Q${x(78 - i * 5)} ${80 + i * 12} ${x(94 - i * 11)} ${36 + i * 20}Q${x(62 - i * 4)} ${76 + i * 13} ${x(26)} ${82 + i * 11}Z" fill="${metal}"/>`;
    })}</g>`;
    frame = `${wing(1)}${wing(-1)}<path d="M100 8Q120 36 107 52Q124 46 121 30Q140 58 117 72H83Q60 58 79 30Q76 46 93 52Q82 34 100 8Z" fill="${metal}">${anim('opacity', '1;.6;1', 1.1)}</path>`;
  }

  const crown = tier === 1
    ? `<path d="M72 60l-4-32 17 15 15-27 15 27 17-15-4 32z" fill="${metal}"/><circle cx="100" cy="45" r="5" fill="#E5173F"/><circle cx="84" cy="51" r="3.5" fill="#28C8FF"/><circle cx="116" cy="51" r="3.5" fill="#28C8FF"/>`
    : '';
  const extras = !move ? '' : `<g clip-path="url(#${u}c)"><path d="M0 50h20l-30 105h-20z" fill="#fff" opacity=".3"><animateTransform attributeName="transform" type="translate" values="0 0;230 0;230 0" dur="3s" repeatCount="indefinite"/></path></g>`
    + rep(9, (i) => `<circle cx="${40 + i * 15}" r="${1.5 + (i % 3)}" fill="${light}">${anim('cy', `${180 - (i % 3) * 12};${110 - (i % 3) * 12}`, 2, i * 0.27)}${anim('opacity', '1;0', 2, i * 0.27)}</circle>`)
    + [[30, 46], [170, 62], [158, 160]].map(([x, y], i) => `<path d="M${x} ${y - 8}v16M${x - 8} ${y}h16" stroke="#fff" stroke-width="2.5" opacity="0">${anim('opacity', '0;1;0', 1.7, i * 0.55)}</path>`).join('');

  const symbol = String(icon).replace('class="pf-ic"', 'x="83" y="85" width="34" height="34" style="width:34px;height:34px"');

  return `<svg width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true">
    <defs><linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <radialGradient id="${u}h"><stop offset=".35" stop-color="${glow}" stop-opacity=".8"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
    <clipPath id="${u}c"><circle cx="100" cy="102" r="46"/></clipPath></defs>
    <circle cx="100" cy="102" r="98" fill="url(#${u}h)">${anim('opacity', '.3;1;.3', 2)}</circle>${frame}
    <circle cx="100" cy="102" r="46" fill="${metal}" stroke="#000" stroke-width="2"/><circle cx="100" cy="102" r="37" fill="#12090A" stroke="${light}" stroke-width="2"/>
    <circle cx="100" cy="102" r="41.5" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="1 9.86" stroke-linecap="round">${spin(6, true)}</circle>
    <g color="${unlocked ? '#fff' : '#777'}">${symbol}</g>${crown}${extras}</svg>`;
}
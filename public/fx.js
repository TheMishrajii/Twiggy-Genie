// Original genie mascot, spin-the-plate picker, safety shield and one animation per action.
(() => {
  const calm = () => document.body.classList.contains('calm');
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) document.body.classList.add('calm');
  const GENIE = `<svg class="genie" viewBox="0 0 120 130" role="img" aria-label="Chef genie">
  <path d="M60 128C30 120 82 108 42 92Q35 70 60 66Q85 70 78 92C62 108 88 118 60 128Z" fill="#7c4dff"/>
  <path class="arm" d="M43 80Q22 82 18 62" stroke="#ff8a65" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path class="arm r" d="M77 80Q98 82 102 62" stroke="#ff8a65" stroke-width="9" fill="none" stroke-linecap="round"/>
  <circle cx="60" cy="48" r="25" fill="#ff8a65"/><path d="M40 28Q25 8 47 11Q60-6 73 11Q95 8 80 28Z" fill="#fff" stroke="#ddd"/>
  <ellipse class="eye" cx="51" cy="46" rx="3" ry="5" fill="#2b1a12"/><ellipse class="eye" cx="69" cy="46" rx="3" ry="5" fill="#2b1a12"/>
  <path d="M49 59Q60 70 71 59" stroke="#2b1a12" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="43" cy="56" r="4" fill="#ff5c8a"/><circle cx="77" cy="56" r="4" fill="#ff5c8a"/><circle cx="60" cy="92" r="5" fill="#ffd43b"/></svg>`;
  const anim = (e, frames, ms = 500) => !calm() && e?.animate(frames.map(t => ({ transform: t })), { duration: ms, easing: 'ease-out' });
  // icon flies along a path of [x, y, scale, rotation] points
  function fly(icon, from, path, ms = 900) {
    if (calm()) return;
    const r = from.getBoundingClientRect(), e = el('span', icon, document.body, 'fly');
    e.style.left = r.left + r.width / 2 - 17 + 'px'; e.style.top = r.top + 'px';
    e.animate(path.map(([x, y, s = 1, d = 0], i) => ({ transform: `translate(${x}px,${y}px) scale(${s}) rotate(${d}deg)`, opacity: i === path.length - 1 ? 0 : 1 })), { duration: ms, easing: 'ease-out' }).onfinish = () => e.remove();
  }
  const burst = (icons, from, n = 10, size = 90) => { for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; fly(icons[i % icons.length], from, [[0, 0, .3], [Math.cos(a) * size, Math.sin(a) * size, 1.2, 180]]); } };

  const auth = $('auth'); auth.insertAdjacentHTML('afterbegin', GENIE);
  const side = document.querySelector('aside');
  const hero = el('div', '', side, 'card'); hero.insertAdjacentHTML('afterbegin', GENIE);
  const speech = el('div', 'Spin the plate!', hero, 'say');
  el('div', '▼', hero, 'pointer');
  const plate = el('div', '', el('div', '', el('div', '', hero, 'table'), 'tilt'), 'plate');
  plate.tabIndex = 0; plate.setAttribute('role', 'button'); plate.setAttribute('aria-label', 'Spin the plate to pick a dish');
  const centre = el('b', '🍽️', plate);
  const order = btn('Order this', hero, () => { if (pick) send(`Add one ${pick.name} (dish id ${pick.id}) and show me the preview`); }, 'main');
  order.hidden = true;
  const genie = hero.querySelector('.genie');
  let dishes = [], pick, angle = 0, spinning = false, down = null;

  async function load() {
    const data = await (await api('/api/restaurants')).json();
    dishes = (data.restaurants || []).flatMap(r => r.dishes).slice(0, 8);
    plate.querySelectorAll('span').forEach(s => s.remove());
    dishes.forEach((d, i) => el('span', food(d.name), plate).style.setProperty('--a', i * 360 / dishes.length + 'deg'));
  }
  function spin(turns = 4) {
    if (spinning || !dishes.length) return;
    spinning = true; order.hidden = true; speech.textContent = 'Spinning…';
    const i = Math.floor(Math.random() * dishes.length), from = angle;
    angle = (Math.floor(angle / 360) + turns) * 360 - i * 360 / dishes.length;
    const done = () => {
      spinning = false; pick = dishes[i]; centre.textContent = food(pick.name);
      speech.textContent = `${pick.name} · ₹${pick.price}`; order.hidden = false;
      burst(['✨', '⭐'], plate, 12, 120); anim(centre, ['scale(0)', 'scale(1.5) rotate(15deg)', 'scale(1)']);
      anim(genie, ['translateY(0)', 'translateY(-25px) scale(1.15)', 'translateY(0)']);
    };
    plate.style.transform = `rotate(${angle}deg)`;
    if (calm()) return done();
    plate.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${angle}deg)` }], { duration: 2200, easing: 'cubic-bezier(.15,.8,.2,1)' }).onfinish = done;
  }
  const degrees = e => { const r = plate.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  plate.onpointerdown = e => { if (spinning) return; down = { at: degrees(e), base: angle }; plate.setPointerCapture(e.pointerId); burst(['💨'], plate, 6, 110); };
  plate.onpointermove = e => { if (down) plate.style.transform = `rotate(${down.base + degrees(e) - down.at}deg)`; };
  plate.onpointerup = e => { if (!down) return; angle = down.base + degrees(e) - down.at; down = null; spin(); };
  plate.onpointercancel = () => down = null;
  plate.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(); } };
  plate.onpointerenter = () => anim(plate.parentElement, ['rotateX(28deg)', 'rotateX(12deg) scale(1.05)', 'rotateX(28deg)'], 700);
  genie.onclick = () => { speech.textContent = 'At your service!'; anim(genie, ['rotate(0)', 'rotate(360deg) scale(1.2)', 'rotate(360deg)'], 800); burst(['✨'], genie); };

  const shield = el('div', '', side, 'card');
  async function drawShield() {
    const s = await (await api('/api/shield')).json();
    shield.textContent = ''; el('b', '🛡️ Safety Shield', shield);
    el('div', `${s.blocked} of ${s.total} dishes in your city are blocked for you`, shield);
    const fill = el('div', '', el('div', '', shield, 'meter'));
    setTimeout(() => fill.style.width = 100 * s.blocked / s.total + '%', 50);
    el('small', `${s.diet} diet` + s.allergens.map(a => ` · no ${a.name}`).join(''), shield);
  }
  new MutationObserver(() => { if (!$('app').hidden) { load(); drawShield(); } }).observe($('app'), { attributeFilter: ['hidden'] });

  const clicks = [
    ['#diet button', b => anim(b, ['scale(1)', 'scale(1.3,.7)', 'scale(.85,1.15)', 'scale(1)'])],
    ['#allergens button', b => fly('🛡️', b, [[0, 0, 2.5], [0, 0, 1], [0, -40, .5]])],
    ['#signup', b => burst(['🎈', '✨'], b)], ['#login', b => fly('👋', b, [[0, 0, 1, -30], [0, -40, 1.5, 30], [0, -80, 1, -30]])],
    ['#go', b => fly('✈️', b, [[0, 0], [-120, -90, 1.4, -20], [-420, -260, .4, -40]])],
    ['#mic', b => burst(['🎵', '🎶'], b, 6, 60)],
    ['#tools button', b => anim(b, ['rotateY(0)', 'rotateY(360deg)'], 600)],
    ['#ideas button', b => fly('💬', b, [[0, 0], [30, -100, 1.5], [0, -220, .5]])],
  ];
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    clicks.find(c => b.matches(c[0]))?.[1](b);
    const t = b.textContent;
    if (t === '+') fly('🛒', b, [[0, 0, .5], [40, -80, 1.6, 20], [120, -20, .4]]);
    if (t === '−') fly('💨', b, [[0, 0], [-60, 20, 1.5], [-90, 40, .2]]);
    if (t.startsWith('No,')) anim(b.closest('.box'), ['translateX(0)', 'translateX(-14px)', 'translateX(14px)', 'translateX(0)']);
    if (t === 'Cancel order') fly('📦', b, [[0, 0], [0, -30, 1.3, -15], [0, 200, .6, 90]]);
  }, true);
  $('lang').addEventListener('change', () => fly('🗣️', $('lang'), [[0, 0, .5], [0, -50, 1.8], [0, -90]]));

  const oldParty = party;
  party = () => { oldParty(); speech.textContent = 'Order placed!'; fly('🚀', plate, [[0, 80], [0, -100, 1.8], [40, -500, .6]], 1400); };
  const oldCart = drawCart;
  drawCart = c => { oldCart(c); anim($('cart').parentElement, ['scale(1)', 'scale(1.05) rotate(-1deg)', 'scale(1)'], 350); };
  let stage = '';
  new MutationObserver(() => {
    const now = [...$('track').querySelectorAll('.done')].at(-1)?.textContent;
    if (!now || now === stage) return;
    stage = now; $('track').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (now === 'accepted') fly('👍', $('track'), [[0, 60, .3], [0, 0, 2], [0, -40]]);
    if (now === 'preparing') fly('🍳', $('track'), [[0, 40, 2, -25], [0, -10, 2, 25], [0, 20, 2, -25], [0, -30, 2]], 1500);
    if (now === 'out for delivery') fly('🛵', $('track'), [[120, 0, 2], [-200, 0, 2], [-innerWidth, 0, 2]], 2000);
    if (now === 'delivered') { burst(['🎆', '🎉'], $('track'), 16, 160); oldParty(); }
  }).observe($('track'), { childList: true });

  new MutationObserver(() => {
    const thinking = $('log').querySelector('.dots'), preview = $('log').querySelector('.box button:enabled');
    const mood = thinking ? 'thinking' : preview ? 'preview' : !$('track').hidden ? 'ordered' : '';
    if (mood !== document.body.dataset.mood) {
      document.body.dataset.mood = mood;
      if (thinking) speech.textContent = 'Let me look…';
      if (preview) { speech.textContent = 'Check your order'; fly('🧾', genie, [[0, 0, .2], [-60, -10, 1.6, -15], [-160, 30, .6]]); }
    }
    setTimeout(scroll, 400);
  }).observe($('log'), { childList: true });

  const fx = btn(calm() ? '✨ Effects off' : '✨ Effects on', $('tools'), () => { fx.textContent = document.body.classList.toggle('calm') ? '✨ Effects off' : '✨ Effects on'; });
})();

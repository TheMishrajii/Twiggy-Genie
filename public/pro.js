// Three Wishes meal builder, menu explorer and stay-signed-in.
(() => {
  const json = async (path, body) => (await api(path, body)).json();
  const sweet = /rasmalai|custard|chikki|jamun|brownie/i;
  const side = /vada|idli|pani puri|bhel|dabeli|sprouts|salad|jeera rice|upma/i;

  const dlg = el('dialog', '', document.body, 'sheet');
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  function open(title) {
    dlg.textContent = '';
    const head = el('div', '', dlg, 'row'); el('h2', title, head); btn('Close', head, () => dlg.close());
    if (!dlg.open) dlg.showModal();
    return el('div', '', dlg);
  }
  // Asks for a second tap before a different restaurant's cart is replaced.
  function addButton(d, to) {
    let replace = false;
    const b = btn('Add', to, async () => {
      if (busy) return;
      const have = (await json('/api/cart')).items.find(i => i.dish_id === d.id)?.qty ?? 0;
      const r = await json('/api/cart', { dish_id: d.id, quantity: Math.min(20, have + 1), replace_cart: replace });
      if (r.items) { drawCart(r); replace = false; b.textContent = 'Added'; }
      else if (r.error.includes('another restaurant')) { replace = true; b.textContent = 'Replace cart?'; }
      else b.textContent = r.error;
    });
  }

  function wishes() {
    const box = open('Three wishes');
    el('p', 'Three different dishes from one kitchen, within your budget and safety rules.', box);
    const bar = el('form', '', box), money = el('input', '', bar);
    money.type = 'number'; money.min = 100; money.value = 600; money.setAttribute('aria-label', 'Budget in rupees');
    el('button', 'Grant my wishes', bar, 'main');
    const out = el('div', '', box);
    let meals, key, at = 0;
    bar.onsubmit = async e => {
      e.preventDefault();
      const max = +money.value;
      if (key !== max) {
        out.textContent = 'Searching kitchens…';
        const found = (await json('/api/restaurants?max_price=' + max)).restaurants;
        const menus = await Promise.all(found.map(r => json(`/api/restaurants/${r.id}/menu`)));
        meals = menus.flatMap((m, n) => {
          const ok = m.dishes.filter(d => !d.blocked && d.price <= max), base = d => d.name.split(' (')[0];
          let best;
          // Up to three different dishes, at least one a main: the most dishes first, then the fullest budget.
          const pickFrom = (start, items, total) => {
            if (items.some(d => !sweet.test(d.name) && !side.test(d.name)) &&
              (!best || items.length > best.items.length || (items.length === best.items.length && total > best.total))) best = { items, total, r: found[n] };
            if (items.length < 3) for (let i = start; i < ok.length; i++)
              if (total + ok[i].price <= max && !items.some(d => base(d) === base(ok[i]))) pickFrom(i + 1, [...items, ok[i]], total + ok[i].price);
          };
          pickFrom(0, [], 0);
          return best ? [best] : [];
        }).sort((a, b) => b.items.length - a.items.length || b.r.rating - a.r.rating);
        key = max; at = 0;
      } else at++;
      out.textContent = '';
      if (!meals.length) return el('p', 'No safe meal fits this budget. Try a higher amount.', out);
      const meal = meals[at % meals.length];
      el('h3', `${meal.r.name}, rated ${meal.r.rating}`, out);
      meal.items.forEach(d => { const row = el('div', '', out, 'row'); el('span', `${food(d.name)} ${d.name}`, row); el('span', '₹' + d.price, row); });
      el('p', `Total ₹${meal.total}, leaving ₹${max - meal.total}. Press the button above for another meal.`, out);
      let sure = false;
      const go = btn('Review this meal', out, async () => {
        if (busy) return;
        const cart = await json('/api/cart');
        if (cart.items.length && !sure) { sure = true; go.textContent = 'Replace my current cart?'; return; }
        go.disabled = true;
        for (const i of cart.items) await json('/api/cart', { dish_id: i.dish_id, quantity: 0 });
        for (const d of meal.items) {
          const r = await json('/api/cart', { dish_id: d.id, quantity: 1 });
          if (r.error) return void (go.textContent = r.error);
          drawCart(r);
        }
        const p = await json('/api/orders/preview', {});
        if (p.error) return void (go.textContent = p.error);
        dlg.close(); preview(p); scroll();
      }, 'main');
    };
  }

  function explore() {
    const box = open('Explore menus');
    const bar = el('form', '', box), query = el('input', '', bar);
    query.placeholder = 'Dish or restaurant';
    el('button', 'Search', bar, 'main');
    const out = el('div', '', box);
    const line = (d, to) => {
      const row = el('div', '', to, d.blocked ? 'row blocked' : 'row');
      el('span', `${food(d.name)} ${d.name}, ₹${d.price}`, row);
      d.blocked ? el('small', d.blocked, row) : addButton(d, row);
    };
    bar.onsubmit = async e => {
      e?.preventDefault();
      const { restaurants } = await json('/api/restaurants?query=' + encodeURIComponent(query.value.trim()));
      out.textContent = restaurants.length ? '' : 'No safe dishes match. Try another word.';
      restaurants.forEach(r => {
        const card = el('div', '', out, 'card');
        el('b', `${r.name} (${r.cuisine}, ${r.rating}★)`, card);
        const list = el('div', '', card);
        r.dishes.forEach(d => line(d, list));
        btn('See full menu', card, () => fullMenu(r.id));
      });
    };
    bar.onsubmit();
  }

  async function fullMenu(rid) {
    const m = await json(`/api/restaurants/${rid}/menu`), box = open(m.restaurant.name);
    el('p', 'Add as many dishes as you like, then check out.', box);
    m.dishes.forEach(d => {
      const row = el('div', '', box, d.blocked ? 'row blocked' : 'row');
      el('span', `${food(d.name)} ${d.name}, ₹${d.price}`, row);
      d.blocked ? el('small', d.blocked, row) : addButton(d, row);
    });
    btn('Review and place order', el('div', '', box, 'foot'), checkout, 'main');
  }
  async function checkout() {
    if (busy) return;
    const p = await json('/api/orders/preview', {});
    if (p.error) return alert(p.error);
    dlg.close(); preview(p); scroll();
  }
  const draw = drawCart;
  drawCart = c => {
    draw(c);
    const card = $('log').querySelector('.box');
    if (card && +card.dataset.total !== c.total) card.remove(); // it no longer matches the cart
    if (!c.items.length) return;
    const acts = el('div', '', $('cart'), 'acts');
    btn('Add more dishes', acts, () => fullMenu(c.restaurant_id));
    btn('Place order · ₹' + c.total, acts, checkout, 'main');
  };

  // Suggestion chips search directly, so they work even when the AI is slow or down.
  async function picks(label, params) {
    if (busy) return;
    el('div', label, $('log'), 'msg me');
    const { restaurants = [] } = await json('/api/restaurants?' + new URLSearchParams(params));
    const card = el('div', '', $('log'), 'card picks');
    el('b', restaurants.length ? 'Here is what fits' : 'Nothing safe fits that. Try Explore menus.', card);
    restaurants.slice(0, 3).forEach(r => {
      el('small', r.name, card);
      r.dishes.slice(0, 2).forEach(d => { const row = el('div', '', card, 'row'); el('span', `${food(d.name)} ${d.name}, ₹${d.price}`, row); addButton(d, row); });
    });
    scroll();
  }
  const chips = [{ query: 'spicy veg', max_price: 300 }, { query: 'sweet' }, { max_eta: 30 }, { query: 'spicy' }];
  [...$('ideas').children].slice(0, 4).forEach((b, i) => b.onclick = () => picks(b.textContent, chips[i]));

  const launch = el('div', '', null, 'launch');
  btn('✨ Three wishes', launch, wishes, 'main'); btn('📖 Explore menus', launch, explore);
  $('chat').prepend(launch);

  // Stay signed in for this browser tab.
  const show = () => { $('auth').hidden = true; $('app').hidden = false; };
  new MutationObserver(() => { if (token) sessionStorage.setItem('genie', token); }).observe($('app'), { attributeFilter: ['hidden'] });
  const saved = sessionStorage.getItem('genie');
  if (saved) fetch('/api/cart', { headers: { authorization: 'Bearer ' + saved } }).then(async r => {
    if (!r.ok) return sessionStorage.removeItem('genie');
    token = saved; show(); drawCart(await r.json()); el('div', 'Welcome back. What are you craving?', $('log'), 'msg');
  });
  const out = btn('Log out', document.querySelector('header'), () => { sessionStorage.removeItem('genie'); location.reload(); }, 'logout');
  const sync = () => out.hidden = $('app').hidden;
  new MutationObserver(sync).observe($('app'), { attributeFilter: ['hidden'] }); sync();
})();
// Friendlier allergy label; the server maps "tree nut" back to tree_nut.
[...document.querySelectorAll('#allergens button')].forEach(b => b.textContent = b.textContent.replace('_', ' '));

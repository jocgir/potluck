// @ts-nocheck -- typed module by module in #4, step 5.
'use strict';
// ---------- outils ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('pl:' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('pl:' + k, JSON.stringify(v)) };
let toastT;
function toast(msg, err) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, err ? 5000 : 2600);
}
async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
  if (init.method !== 'GET') { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(opts.body || {}); }
  const r = await fetch('/api/' + path, init);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && data.login) { showLogin(); const e = new Error(data.error); e.status = 401; throw e; }
  if (!r.ok) { const e = new Error(data.error || 'Erreur'); e.status = r.status; throw e; }
  return data;
}
const fail = e => { if (e.status !== 401) toast(e.message || 'Erreur', true); };
const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
const shortDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const ago = iso => {
  if (!iso) return 'jamais';
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (d < 1) return 'aujourd\'hui'; if (d < 2) return 'hier'; if (d < 30) return `il y a ${Math.floor(d)} jours`;
  return new Date(iso).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' });
};
// ---------- familles et invités ----------
const famName = id => S.st.families.find(f => f.id === id)?.name;
// ---------- listes de personnes : une seule façon de les trier, de les cocher et de les afficher ----------
const byName = (a, b) => a.name.localeCompare(b.name, 'fr');
const activeMembers = () => S.st.members.filter(p => p.active).sort(byName);
const formerMembers = () => S.st.members.filter(p => !p.active && !p.memory).sort(byName);
// Une case à cocher par personne ; « others » (anciens membres…) vient ensuite, sous son intertitre.
function personBoxes(name, people, on, others = [], othersTitle = '') {
  const box = p => `<label><input type="checkbox" name="${name}" value="${h(p.id)}"${on.has(p.id) ? ' checked' : ''}><span>${h(p.name)}</span></label>`;
  return people.map(box).join('')
    + (others.length ? `<p class="small muted" style="flex-basis:100%;margin:10px 0 2px">${othersTitle}</p>${others.map(box).join('')}` : '');
}
// Les noms en pastilles, triés ; « empty » quand il n'y a personne.
function namePills(people, empty) {
  const list = people.filter(Boolean).sort(byName);
  return list.length ? list.map(p => `<span class="pill" style="margin:3px 4px 3px 0">${h(p.name)}</span>`).join('') : `<span class="small muted">${empty}</span>`;
}
// Invités d'après une audience : null = tout le groupe.
function audienceSet(a) {
  const all = activeMembers();
  if (!a) return new Set(all.map(p => p.id));
  const extra = formerMembers().filter(p => (a.add || []).includes(p.id)).map(p => p.id);
  const fams = new Set(a.families || []);
  return new Set(all.filter(p => !(a.remove || []).includes(p.id) && (a.all || (a.add || []).includes(p.id) || S.st.families.some(f => fams.has(f.id) && f.members.includes(p.id)))).map(p => p.id).concat(extra));
}
function audienceLabel(a) {
  if (!a) return 'Tout le groupe';
  if (!a.all && !(a.families || []).length) { const n = (a.add || []).length; return `${n} personne${n > 1 ? 's' : ''}`; }
  const base = a.all ? 'Tout le groupe' : (a.families || []).map(famName).filter(Boolean).join(' et ') || 'Quelques personnes';
  const plus = (a.add || []).length, minus = (a.remove || []).length;
  return base + (plus ? ` + ${plus}` : '') + (minus ? ` − ${minus}` : '');
}
// Trois façons d'inviter : tout le groupe (et ses futurs membres), certaines familles, ou une liste de personnes.
// Une liste ajustée à la main (anciens ajouts et retraits compris) s'ouvre en « Certaines personnes ».
function audienceMode(a) {
  if (!a) return 'all';
  if ((a.add || []).length || (a.remove || []).length) return 'people';
  return a.all ? 'all' : 'fam';
}
function audienceEditor(id, a) {
  const fams = S.st.families, mode = audienceMode(a);
  const radio = (v, label, off) => `<label class="chk" style="margin:0"><input type="radio" name="${id}Mode" value="${v}"${mode === v ? ' checked' : ''}${off ? ' disabled' : ''}> ${label}</label>`;
  return `<div class="stack" style="gap:6px;margin-top:6px">
      ${radio('all', 'Tout le groupe')}
      ${radio('fam', 'Certaines familles' + (fams.length ? '' : ' <span class="small muted">(crée d\'abord des familles, plus bas)</span>'), !fams.length)}
      ${radio('people', 'Certaines personnes')}
    </div>
    <div class="catPick" id="${id}Fams" style="margin-top:6px"${mode === 'fam' ? '' : ' hidden'}>${fams.map(f => `<label><input type="checkbox" name="${id}Fam" value="${h(f.id)}"${(a?.families || []).includes(f.id) ? ' checked' : ''}><span>${h(f.name)}</span></label>`).join('')}</div>
    <div class="catPick" id="${id}People" style="margin-top:6px"${mode === 'people' ? '' : ' hidden'}></div>
    <p class="small muted" id="${id}Count" style="margin:6px 0 0"></p>`;
}
function bindAudience(id, a) {
  const mode = () => $(`input[name=${id}Mode]:checked`).value;
  const famIds = () => $$(`input[name=${id}Fam]:checked`).map(i => i.value);
  const setOf = m => m === 'all' ? audienceSet(null) : m === 'fam' ? audienceSet({ all: false, families: famIds(), add: [], remove: [] }) : new Set(picked);
  let picked = audienceSet(a), last = mode();
  const plural = n => `${n} invité${n > 1 ? 's' : ''}`;
  const count = () => {
    const m = mode(), set = setOf(m), names = [...set].map(x => M(x)?.name).filter(Boolean).sort((x, y) => x.localeCompare(y, 'fr'));
    $(`#${id}Count`).textContent = m === 'all' ? `${plural(set.size)}, et les futurs membres du groupe`
      : m === 'fam' ? (set.size ? `${plural(set.size)} : ${names.join(', ')}` : 'Coche au moins une famille')
      : (set.size ? plural(set.size) : 'Coche au moins une personne');
  };
  const drawPeople = () => {
    $(`#${id}People`).innerHTML = personBoxes(`${id}P`, activeMembers(), picked, formerMembers(), 'Anciens membres (ils ne se connectent pas : un organisateur note leur réponse et leurs plats)');
    $$(`input[name=${id}P]`).forEach(i => i.onchange = () => { i.checked ? picked.add(i.value) : picked.delete(i.value); count(); });
  };
  // Passer à « Certaines personnes » part de la liste qu'on avait : on n'a plus qu'à cocher ou décocher.
  $$(`input[name=${id}Mode]`).forEach(i => i.onchange = () => {
    const m = mode();
    if (m === 'people' && last !== 'people') { picked = setOf(last); drawPeople(); }
    $(`#${id}Fams`).hidden = m !== 'fam'; $(`#${id}People`).hidden = m !== 'people';
    last = m; count();
  });
  $$(`input[name=${id}Fam]`).forEach(i => i.onchange = count);
  drawPeople(); count();
  return () => {
    const m = mode();
    return m === 'all' ? { all: true, families: [], add: [], remove: [] }
      : m === 'fam' ? { all: false, families: famIds(), add: [], remove: [] }
      : { all: false, families: [], add: [...picked], remove: [] };
  };
}
// ---------- présences ----------
const STATUS = { oui: ['✅', 'Présent'], 'peut-etre': ['🤔', 'Peut-être'], non: ['❌', 'Absent'] };
function presenceCard() {
  const st = S.st, guests = new Set(st.guests);
  const mine = [st.me.id, ...actFor().map(c => c.id)].filter(id => guests.has(id));
  const by = { oui: [], 'peut-etre': [], non: [], none: [] };
  for (const id of st.guests) (by[st.attendance[id]] || by.none).push(M(id)?.name || '?');
  const btns = id => Object.entries(STATUS).map(([k, [e, l]]) => `<button class="btn sm ${st.attendance[id] === k ? '' : 'ghost'}" data-pres="${h(id)}" data-st="${k}" aria-pressed="${st.attendance[id] === k}">${e} ${l}</button>`).join('');
  const list = (k, label) => by[k].length ? `<p class="small" style="margin:4px 0 0"><b>${label} (${by[k].length}) :</b> ${by[k].sort((a, b) => a.localeCompare(b, 'fr')).map(h).join(', ')}</p>` : '';
  return `<section class="card presenceCard">
    <h2>${st.past ? 'Qui était là ?' : 'Qui sera là ?'}</h2>
    ${mine.length ? mine.map(id => `<div class="row" style="align-items:center;margin-top:10px;gap:6px"><b style="min-width:110px">${id === st.me.id ? 'Moi' : h(M(id).name.split(' ')[0])}</b>${btns(id)}</div>`).join('')
      : `<p class="small muted" style="margin:6px 0 0">Tu n'es pas parmi les invités de ce repas.</p>`}
    <p class="small" style="margin:12px 0 0">✅ ${by.oui.length} · 🤔 ${by['peut-etre'].length} · ❌ ${by.non.length} · ${by.none.length} sans réponse${st.events.find(e => e.id === st.event.id)?.restricted ? ` · <span class="muted">invités : ${h(boss() ? audienceLabel(st.event.audience) : st.guests.length + ' personnes')}</span>` : ''}</p>
    <details style="margin-top:6px"><summary class="small" style="cursor:pointer;font-weight:800">Voir les noms</summary>
      ${list('oui', '✅ Présents')}${list('peut-etre', '🤔 Peut-être')}${list('non', '❌ Absents')}${list('none', 'Sans réponse')}</details>
  </section>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pres]'); if (!b) return;
  const st = S.st, id = b.dataset.pres, status = !b.dataset.st || st.attendance[id] === b.dataset.st ? null : b.dataset.st;
  try { await api(`groups/${S.gid}/events/${st.event.id}/presence`, { method: 'PUT', body: { member_id: id, status } }); await load(st.event.id); render(); } catch (err) { fail(err); }
});

const DIET = [
  ['r', 'Régime', [['vegetarien', '🌱', 'Végétarien'], ['vegane', '🌿', 'Végane'], ['pescetarien', '🐟', 'Pescétarien'], ['sans-porc', '🚫', 'Sans porc']]],
  ['a', 'Allergie', [['arachides', '🥜', 'Arachides'], ['noix', '🌰', 'Noix'], ['fruits-de-mer', '🦐', 'Fruits de mer'], ['poisson', '🐠', 'Poisson'], ['oeufs', '🥚', 'Œufs'], ['lait', '🥛', 'Lait'], ['ble', '🌾', 'Blé'], ['soya', '🫘', 'Soya'], ['sesame', '🌼', 'Sésame'], ['moutarde', '🟡', 'Moutarde'], ['sulfites', '🍷', 'Sulfites']]],
  ['i', 'Intolérance', [['lactose', '🥛', 'Lactose'], ['gluten', '🌾', 'Gluten (cœliaque)']]]
];
const DIET_INFO = Object.fromEntries(DIET.flatMap(([c, cat, list]) => list.map(([k, e, l]) => [`${c}:${k}`, { e, l, cat, c }])));
// Étiquette de plat qui répond à chaque besoin.
const DIET_TAG = { 'r:vegetarien': 'vege', 'r:vegane': 'vege', 'a:arachides': 'sans-noix', 'a:noix': 'sans-noix', 'a:lait': 'sans-lactose', 'i:lactose': 'sans-lactose', 'a:ble': 'sans-gluten', 'i:gluten': 'sans-gluten' };
function dietEditor(id, diet) {
  const on = new Set(diet?.keys || []);
  return DIET.map(([c, cat, list]) => `<div class="small" style="font-weight:800;margin:12px 0 4px">${cat === 'Régime' ? 'Régime' : cat === 'Allergie' ? 'Allergies' : 'Intolérances'}</div>
    <div class="catPick">${list.map(([k, e, l]) => `<label><input type="checkbox" name="${id}" value="${c}:${k}"${on.has(`${c}:${k}`) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`).join('')}</div>
    <input type="text" id="${id}X${c}" maxlength="200" style="margin-top:6px" value="${h((diet?.extra?.[c] || []).join(', '))}" placeholder="${DIET_OTHER[c]}">`).join('');
}
const DIET_OTHER = { r: 'Autre régime ou préférence (ex. : sans sucre, halal)', a: 'Autre allergie (ex. : kiwi, latex)', i: 'Autre intolérance (ex. : poivron, concombre)' };
const DIET_EXTRA_ICON = { r: '🍽️', a: '⚠️', i: '🚫' };
// « Intolérance au poivron et concombre. » → ['Poivron', 'Concombre']
const splitFoods = s => s.replace(/^\s*(allergies?|intol[ée]rances?|r[ée]gime)\s*(aux?|à la|à l'|au|à|:)?\s*/i, '')
  .split(/\s*(?:,|;|\/|\bet\b|\n)\s*/i).map(x => x.replace(/[.!]+$/, '').replace(/^(?:(?:aux?|à la|les?|la|du|des)\s+|à l'|l')/i, '').trim()).filter(Boolean)
  .map(x => x[0].toUpperCase() + x.slice(1));
const readDiet = id => ({ keys: $$(`input[name=${id}]:checked`).map(i => i.value), extra: Object.fromEntries(['r', 'a', 'i'].map(c => [c, splitFoods($(`#${id}X${c}`).value)])) });
function needsCard(where) {
  const n = S.st.needs || { counts: {}, extra: [] };
  const keys = Object.keys(n.counts).filter(k => DIET_INFO[k]).sort((a, b) => 'ria'.indexOf(DIET_INFO[a].c) - 'ria'.indexOf(DIET_INFO[b].c) || n.counts[b] - n.counts[a]);
  const ask = `<a href="#" data-mydiet>${S.st.me.diet ? 'Modifier mes besoins' : 'Indiquer les miens'}</a>`;
  const extra = (n.extra || []).sort((a, b) => 'ria'.indexOf(a.c) - 'ria'.indexOf(b.c) || a.label.localeCompare(b.label, 'fr'));
  if (!keys.length && !extra.length)
    return where === 'apporter' ? `<section class="card"><h2>Allergies et régimes</h2><p class="small muted" style="margin:6px 0 0">Personne n'a encore indiqué d'allergie, d'intolérance ou de régime. ${ask}</p></section>` : '';
  const people = c => `<b>${c} personne${c > 1 ? 's' : ''}</b>`;
  const tagged = tag => S.st.dishes.filter(d => (d.tags || '').split(',').includes(tag)).length;
  const chip = k => {
    const i = DIET_INFO[k], c = n.counts[k], tag = DIET_TAG[k];
    const cover = tag ? ` <span class="muted">· ${tagged(tag)} plat${tagged(tag) > 1 ? 's' : ''} ${TAGS[tag][0]}</span>` : '';
    return `<span class="pill" style="margin:3px 4px 3px 0">${i.e} ${i.c === 'r' ? '' : i.cat + ' : '}${h(i.l)} · ${people(c)}${cover}</span>`;
  };
  return `<section class="card needsCard">
    <h2>À garder en tête</h2>
    <p class="small muted" style="margin:6px 0 8px">Allergies, intolérances et régimes des membres, sans dire qui a quoi. Pense à indiquer les particularités de ton plat (🌱, 🌾, 🥜, 🥛) quand tu l'ajoutes.</p>
    <div>${['r', 'a', 'i'].map(c => keys.filter(k => DIET_INFO[k].c === c).map(chip).join('')
      + extra.filter(x => x.c === c).map(x => `<span class="pill" style="margin:3px 4px 3px 0">${DIET_EXTRA_ICON[x.c]} ${x.c === 'r' ? '' : DIET.find(d => d[0] === x.c)[1] + ' : '}${h(x.label)} · ${people(x.n)}</span>`).join('')).join('')}</div>
    <p class="small" style="margin:10px 0 0">${ask}</p>
  </section>`;
}
document.addEventListener('click', e => { const a = e.target.closest('[data-mydiet]'); if (a) { e.preventDefault(); $('#meBtn').click(); } });
const TAGS = { vege: ['🌱', 'Végé'], 'sans-gluten': ['🌾', 'Sans gluten'], 'sans-noix': ['🥜', 'Sans noix'], 'sans-lactose': ['🥛', 'Sans lactose'], epice: ['🌶️', 'Épicé'], alcool: ['🍸', 'Contient de l\'alcool'] };
const REACTS = [['❤️', 'J\'adore'], ['🤤', 'J\'ai hâte'], ['😍', 'Coup de cœur'], ['🤔', 'Pas certain'], ['🙅', 'Pas pour moi']];
const COLORS = ['#a3132b', '#1f5f3f', '#b7791f', '#6b3fa0', '#1c6e8c', '#b5476b', '#4d6b1f', '#8c4a1c'];
const colorOf = s => COLORS[[...String(s)].reduce((a, c) => a + c.codePointAt(0), 0) % COLORS.length];
const initial = n => (n || '?').trim().charAt(0).toUpperCase();
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---------- habillage selon l'adresse ----------
// menu-noel.descaps.ca est la même app, avec le thème Noël figé partout.
// En local : ajouter ?habillage=noel à l'adresse pour l'essayer.
const SKIN = (() => {
  const q = new URLSearchParams(location.search).get('habillage');
  if (q !== null) store.set('habillage', q || null);
  const noel = location.hostname.startsWith('menu-noel.') || store.get('habillage', null) === 'noel';
  return noel ? { theme: 'noel', name: 'Menu de Noël', logo: '🎄', tagline: 'Le menu des Fêtes où chacun apporte sa part.' }
              : { theme: null, name: 'Potluck', logo: '🍲', tagline: null };
})();

// ---------- thèmes ----------
const de = x => /^[aeiouyhàâéèêëîïôöùûü]/i.test(x) ? `d'${x}` : `de ${x}`;
const THEMES = {
  neutre: { label: 'Élégant', icon: '🍽️', fx: [], sparkle: ['✨', '⭐', '👌', '🥂'], orn: 'Menu',
    fancy: [x => `${cap(x)}, signature de la maison`, x => `${cap(x)} en grande tenue de soirée`] },
  noel: { label: 'Noël', icon: '🎄', fx: ['❄', '❅', '❆', '❄', '·', '•', '❅', '🎁', '⭐'], sparkle: ['✨', '🎄', '⭐', '🎁', '❄️', '🔔', '🎅', '🤶', '🦌', '⛄'], orn: 'Menu',
    flyer: '🦌🦌🦌🛷🎅', parade: ['🎄', '🎅', '🎁', '🦌', '⛄', '🤶', '🎁', '🎄'],
    fancy: [x => `${cap(x)}, avec la bénédiction du père Noël`, x => `${cap(x)} qui a fait trois fois le tour du traîneau`, x => `Le trésor caché du réveillon : ${x}`, x => `Couronne impériale ${de(x)} des neiges`, x => `Valse ${de(x)} sous les aurores boréales`] },
  automne: { label: 'Automne et érable', icon: '🍁', fx: ['🍁', '🍂', '🍁', '·'], sparkle: ['🍁', '🍂', '🥞', '✨'], orn: 'Menu',
    fancy: [x => `${cap(x)} à la tire d'érable de la cabane`, x => `${cap(x)}, récolte des premières gelées`, x => `Festin forestier ${de(x)}`] },
  ete: { label: 'Été et BBQ', icon: '☀️', fx: ['✦', '·', '•', '✧'], sparkle: ['☀️', '🌴', '🍉', '🔥', '😎'], orn: 'Au menu',
    fancy: [x => `${cap(x)} grillé sous le soleil de juillet`, x => `${cap(x)}, édition terrasse`, x => `Vacances gourmandes ${de(x)}`] },
  printemps: { label: 'Printemps et Pâques', icon: '🌸', fx: ['🌸', '✿', '·', '🌼'], sparkle: ['🌸', '🌷', '🐣', '🌼'], orn: 'Menu',
    fancy: [x => `${cap(x)}, caché par le lapin de Pâques`, x => `${cap(x)} des premiers bourgeons`, x => `Floraison ${de(x)}`] },
  halloween: { label: 'Halloween', icon: '🎃', fx: ['🦇', '·', '✦', '🦇'], sparkle: ['🎃', '👻', '🦇', '🕸️'], orn: 'Menu ensorcelé',
    flyer: '🧙‍♀️', parade: ['🎃', '👻', '🕷️', '🧙', '🦇', '🍬', '🎃'],
    fancy: [x => `${cap(x)} tout droit sorti du chaudron`, x => `${cap(x)} hanté par trois fantômes`, x => `Potion maléfique ${de(x)}`] },
  fete: { label: 'Fête', icon: '🎉', fx: ['●', '▲', '■', '✦'], sparkle: ['🎉', '🎈', '🥳', '🎊', '✨'], orn: 'Menu',
    fancy: [x => `${cap(x)} pour souffler les bougies`, x => `${cap(x)}, en confettis et serpentins`, x => `Grand gala ${de(x)}`] }
};
const FX_COLORS = { fete: ['#fde68a', '#f9a8d4', '#a5f3fc', '#fff'] };
let fxTheme = null;
function applyTheme(t) {
  t = SKIN.theme || (THEMES[t] ? t : 'neutre');
  document.body.dataset.theme = t;
  $('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--top1').trim() || '#c2410c';
  if (fxTheme === t) return;
  fxTheme = t;
  const el = $('#fx'); el.textContent = '';
  const chars = THEMES[t].fx;
  for (let i = 0; chars.length && i < 20; i++) {
    const f = document.createElement('i');
    f.textContent = chars[i % chars.length];
    f.style.left = (Math.random() * 100) + '%';
    f.style.fontSize = (8 + Math.random() * 12) + 'px';
    f.style.animationDuration = (7 + Math.random() * 9) + 's';
    f.style.animationDelay = (-Math.random() * 14) + 's';
    if (FX_COLORS[t]) f.style.color = pick(FX_COLORS[t]);
    el.append(f);
  }
  if (THEMES[t].flyer) { const f = document.createElement('span'); f.className = 'flyer'; f.textContent = THEMES[t].flyer; el.append(f); }
}
function themePicker(el, name, sel) {
  const wrap = el.previousElementSibling?.matches('label.f') ? el.previousElementSibling : null;
  // Une simple liste déroulante : on ne voit que le thème choisi.
  el.classList.remove('themes');
  if (SKIN.theme) { el.hidden = true; if (wrap) wrap.hidden = true; el.innerHTML = `<select name="${name}" hidden><option value="${h(sel || SKIN.theme)}" selected></option></select>`; return; }
  const cur = THEMES[sel] ? sel : Object.keys(THEMES)[0];
  el.innerHTML = `<select name="${name}" style="max-width:260px">${Object.entries(THEMES).map(([k, t]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${t.icon} ${h(t.label)}</option>`).join('')}</select>`;
}

// ---------- état ----------
const S = { me: null, st: null, hist: null, gid: null, view: 'menu', edit: null, prefill: null };
const M = id => S.st.members.find(p => p.id === id);
const cookName = d => M(d.member_id)?.name || 'Quelqu\'un';
// Pastille d'une personne : sa photo, son emoji, sinon son initiale sur une couleur stable.
function av(p, s = 22) {
  if (!p) return '';
  const st = `width:${s}px;height:${s}px`;
  if (p.photo) return `<img class="av" style="${st}" src="/api/groups/${S.gid}/avatars/${encodeURIComponent(p.id)}?v=${encodeURIComponent(p.photo)}" alt="" loading="lazy">`;
  if (p.avatar) return `<span class="av" style="${st};font-size:${Math.round(s * .7)}px" aria-hidden="true">${h(p.avatar)}</span>`;
  return `<span class="av ini" style="${st};font-size:${Math.round(s * .46)}px;background:${colorOf(p.name)}" aria-hidden="true">${h((p.full || p.name || '?').trim()[0].toUpperCase())}</span>`;
}
// Choisir sa photo (réduite à 128 px dans le navigateur) ou un emoji. readAvatar() : undefined si rien n'a changé.
const AV_EMOJIS = ['🎅', '🤶', '🧝', '🦌', '⛄', '🎄', '🦊', '🐻', '🐱', '🐶', '🦄', '🐧', '🌟', '🧑‍🍳', '🍰', '🍷'];
function avatarEditor(id, p) {
  return `<div class="avEd" id="${id}"><span class="avPrev">${av(p, 52)}</span>
    <label class="btn ghost sm" style="cursor:pointer">📷 Photo<input type="file" accept="image/*" hidden></label>
    <input class="avEmoji" maxlength="16" placeholder="ou un emoji" value="${h(p?.avatar || '')}" aria-label="Emoji">
    <button type="button" class="btn ghost sm avClear">Enlever</button>
    <div class="avPick">${AV_EMOJIS.map(e => `<button type="button" data-av="${e}" title="Choisir ${e}">${e}</button>`).join('')}</div></div>`;
}
function bindAvatar(id, p) {
  const box = $('#' + id); if (!box) return;
  const show = v => { box.dataset.val = v; box.querySelector('.avPrev').innerHTML = v.startsWith('data:') ? `<img class="av" style="width:52px;height:52px;margin:0" src="${v}" alt="">` : av({ ...p, photo: null, avatar: v }, 52); };
  box.querySelector('input[type=file]').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await createImageBitmap(f), n = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = 128;
      c.getContext('2d').drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 128, 128);
      box.querySelector('.avEmoji').value = ''; show(c.toDataURL('image/jpeg', .82));
    } catch { toast('Impossible de lire cette image', true); }
  };
  box.querySelector('.avEmoji').oninput = e => show(e.target.value.trim());
  box.querySelector('.avClear').onclick = () => { box.querySelector('.avEmoji').value = ''; show(''); };
  box.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { box.querySelector('.avEmoji').value = b.dataset.av; show(b.dataset.av); });
}
const readAvatar = id => $('#' + id)?.dataset.val;
const catOf = id => S.st.categories.find(c => c.id === id);
const catLabel = c => c ? `${c.emoji ? c.emoji + ' ' : ''}${c.name}` : 'Sans catégorie';
const evOf = id => S.st.events.find(e => e.id === id);
// Enfant sans courriel ni accès à lui : ses parents s'occupent de tout (pour lui donner un accès plus tard, ajouter son courriel avec ✏️).
const viaParents = p => p.parents?.length && !p.email && !p.linked && !p.lastSeen && !p.linkPending && !p.invited;
// Login status of an active member, as shown in the "Connexion" column: in, out (not yet) or parents (children who don't log in).
const loginStatus = p => p.lastSeen && (p.linked || p.email) ? 'in' : viaParents(p) ? 'parents' : 'out';
let memberFilter = 'all';
const dishTitle = d => d.fancy || d.real_name || 'Plat mystère';
// Pour les plats d'avant : d'abord ce que c'était, puis son nom pompeux en petit.
const plainTitle = d => d.real_name || d.fancy || 'Plat mystère';
const fancyLine = d => d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase() ? `<div class="small muted" style="font-style:italic">« ${h(d.fancy)} »</div>` : '';
const isMine = d => d.member_id === S.st.me.id;
// Lien vers la recette originale : s'ouvre dans un nouvel onglet.
const recipeLink = (d, label = '📖 Recette') => d.url && /^https?:\/\//.test(d.url) ? `<a class="recipe" href="${h(d.url)}" target="_blank" rel="noopener noreferrer" title="${h(d.url)}">${label}</a>` : '';
// Ceux pour qui j'agis : mon conjoint et les enfants dont je suis responsable.
const actFor = () => [...(S.st.me.partner ? [S.st.me.partner] : []), ...(S.st.me.children || [])];
// « Les miens » : moi et ceux pour qui j'agis.
const myIds = () => new Set([S.st.me.id, ...actFor().map(c => c.id)]);
const isOurs = d => myIds().has(d.member_id);
const boss = () => S.st.me.manage; // organisateur du groupe ou de ce repas
const invitedHere = () => boss() || [...myIds()].some(id => S.st.guests.includes(id));
const locked = () => S.st.event.locked && !boss();
const canEdit = d => (isOurs(d) || boss()) && (!locked() || S.st.past);
const T = () => THEMES[S.st?.event.theme] || THEMES.neutre;

// ---------- connexion ----------
let loginEmail = store.get('email', '');
function showLogin() {
  stopPoll(); applyTheme('neutre');
  $('#appView').hidden = true; $('#loginView').hidden = false;
  $('#loginEmail').value = loginEmail; $('#emailForm').hidden = false; $('#codeForm').hidden = true; $('#loginErr').hidden = true;
  setTimeout(() => $('#loginEmail').focus(), 50);
}
function loginError(msg) { const e = $('#loginErr'); e.textContent = msg; e.hidden = !msg; }
async function askCode() {
  loginError('');
  const r = await fetch('/api/auth/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || 'Erreur'); return false; }
  $('#codeTo').textContent = loginEmail;
  $('#devCode').hidden = !d.devCode; $('#devCode').textContent = d.devCode ? `Mode local : le code est ${d.devCode}` : '';
  $('#emailForm').hidden = true; $('#codeForm').hidden = false; $('#loginCode').value = '';
  setTimeout(() => $('#loginCode').focus(), 50);
  return true;
}
$('#emailForm').onsubmit = async e => {
  e.preventDefault();
  loginEmail = $('#loginEmail').value.trim().toLowerCase(); store.set('email', loginEmail);
  const b = e.submitter; if (b) b.disabled = true;
  try { await askCode(); } finally { if (b) b.disabled = false; }
};
$('#resend').onclick = async () => { if (await askCode()) toast('Nouveau code envoyé'); };
$('#otherEmail').onclick = () => { $('#emailForm').hidden = false; $('#codeForm').hidden = true; loginError(''); $('#loginEmail').focus(); };
$('#loginCode').oninput = e => { if (e.target.value.replace(/\D/g, '').length === 6) $('#codeForm').requestSubmit(); };
$('#codeForm').onsubmit = async e => {
  e.preventDefault(); loginError('');
  const r = await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail, code: $('#loginCode').value }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || 'Erreur'); $('#loginCode').select(); return; }
  start(true);
};

// ---------- navigation ----------
// #/                    mes groupes
// #/nouveau             créer un groupe
// #/<groupe>/<vue>      vues d'un groupe : menu, apporter, qui, passes, organiser
if (SKIN.theme) {
  document.title = SKIN.name;
  $('#loginView h1').textContent = SKIN.name;
  $('#loginView p.muted').textContent = SKIN.tagline;
  $('#loginView svg').outerHTML = `<div style="font-size:64px;line-height:1">${SKIN.logo}</div>`;
}
const VIEWS = ['menu', 'apporter', 'qui', 'passes', 'organiser'];
async function start(fresh) {
  const [, kind, token] = location.hash.split('/');
  if ((kind === 'lien' || kind === 'appareil') && token) {
    try {
      const r = await post(kind === 'lien' ? 'auth/link' : 'auth/device', { token });
      history.replaceState(null, '', location.pathname + location.search + (r.group ? `#/${r.group}` : '#/'));
      toast(kind === 'lien' ? 'Bienvenue ! Cet appareil est maintenant connecté 🎉' : 'Cet appareil est maintenant connecté 🎉');
    } catch (e) {
      history.replaceState(null, '', location.pathname + location.search + '#/');
      showLogin(); loginError(e.message); return;
    }
    return start(false);
  }
  if (location.hash.startsWith('#/nouveau')) {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    S.me = r.ok ? await r.json() : null;
    $('#loginView').hidden = true; $('#appView').hidden = false;
    return viewCreate();
  }
  try { S.me = await api('me'); } catch (e) { if (e.status !== 401) toast(e.message, true); return; }
  $('#loginView').hidden = true; $('#appView').hidden = false;
  const [, g] = location.hash.split('/');
  if (fresh && !g && S.me.groups.length === 1 && (S.me.meals || []).length <= 1) { location.hash = `#/${S.me.groups[0].id}`; return; }
  route();
}
window.addEventListener('hashchange', route);
async function route() {
  if (/^#\/(lien|appareil)\//.test(location.hash)) return start(false);
  if (location.hash.startsWith('#/nouveau')) { $('#loginView').hidden = true; $('#appView').hidden = false; return viewCreate(); }
  if (!S.me) return showLogin();
  const [, g, v, evId] = (location.hash || '#/').split('/');
  if (g && evId) { store.set('ev:' + g, decodeURIComponent(evId)); if (S.gid === g) S.st = null; history.replaceState(null, '', `#/${g}/${v || 'menu'}`); }
  stopPoll();
  if (!g) { S.me = await api('me').catch(() => S.me); return viewHome(); }
  if (g === 'nouveau') return viewCreate();
  S.view = VIEWS.includes(v) ? v : 'menu';
  try {
    if (S.gid !== g) { S.gid = g; S.hist = null; S.edit = null; S.prefill = S.view === 'apporter' ? S.prefill : null; await load(store.get('ev:' + g, null)); }
    else if (!S.st) await load(store.get('ev:' + g, null));
  } catch (e) {
    S.gid = null; S.st = null;
    if (e.status === 401) return;
    applyTheme('neutre'); chromeHome();
    $('#main').innerHTML = `<div class="narrow" style="margin:0 auto"><p class="banner err">${h(e.message)}</p><p><a href="#/">← Mes groupes</a></p></div>`;
    return;
  }
  if (S.view === 'organiser' && !S.st.me.manage) S.view = 'menu';
  render(true);
  startPoll();
}
async function load(eventId) {
  S.st = await api(`groups/${S.gid}/state${eventId ? '?event=' + encodeURIComponent(eventId) : ''}`);
  shortNames(S.st.members);
}
// Partout, le prénom suffit ; si deux membres ont le même prénom : « Nadia B. », et le nom
// complet seulement si l'initiale ne suffit pas. Le nom complet reste dans p.full.
function shortNames(members) {
  const parts = p => { const [f, ...rest] = p.name.replace(/ 🕊️$/, '').split(' '); return [f, rest.join(' ')]; };
  const count = key => { const n = {}; for (const p of members) { const k = key(p).toLowerCase(); n[k] = (n[k] || 0) + 1; } return n; };
  const byFirst = count(p => parts(p)[0]);
  const withInitial = p => { const [f, l] = parts(p); return l ? `${f} ${l[0].toUpperCase()}.` : f; };
  const byInitial = count(withInitial);
  for (const p of members) {
    p.full = p.name;
    const short = byFirst[parts(p)[0].toLowerCase()] === 1 ? parts(p)[0]
      : byInitial[withInitial(p).toLowerCase()] === 1 ? withInitial(p) : null;
    if (short) p.name = short + (p.memory ? ' 🕊️' : '');
  }
}
const go = v => `#/${S.gid}/${v}`;

function chromeHome() {
  $('#brand').innerHTML = `<span class="logo">${SKIN.logo}</span><span><b>${SKIN.name}</b><small>${h(S.me?.email || '')}</small></span>`;
  $('#brand').href = '#/';
  $('#eventSel').hidden = true; $('#groupsBtn').hidden = true;
  $('#meBtn').textContent = '👤 Moi'; $('#meBtn').hidden = !S.me;
  $('#tabs').className = 'tabs home'; $('#tabs').innerHTML = '';
  document.title = SKIN.name;
}
function chrome() {
  const st = S.st;
  applyTheme(st.event.theme);
  $('#brand').innerHTML = `<span class="logo">${T().icon}</span><span><b>${h(st.group.name)}</b><small>${SKIN.name}</small></span>`;
  $('#brand').href = go('menu');
  const sel = $('#eventSel'); sel.hidden = false;
  sel.innerHTML = st.events.map(e => `<option value="${h(e.id)}"${e.id === st.event.id ? ' selected' : ''}>${h(e.title)}${e.locked ? ' 🔒' : ''}${!e.invited ? ' (non invité)' : ''}</option>`).join('')
    + (st.me.canCreate ? '<option value="__new">＋ Nouveau repas…</option>' : '');
  $('#groupsBtn').hidden = false;
  $('#meBtn').innerHTML = (M(st.me.id) ? av(M(st.me.id), 24) : '👤 ') + h(M(st.me.id)?.name || st.me.name); $('#meBtn').hidden = false;
  $('#tabs').className = 'tabs';
  $('#tabs').innerHTML = [['menu', '🍽️ Le menu'], ['apporter', '🎁 J\'apporte'], ['qui', '👪 Qui apporte quoi'], ['passes', '📜 Repas passés'], ...(st.me.admin ? [['organiser', '⚙️ Organiser']] : st.me.manage ? [['organiser', '⚙️ Ce repas']] : [])]
    .map(([v, l]) => `<a href="${go(v)}" class="${v === S.view ? 'on' : ''}">${l}</a>`).join('');
  document.title = `${st.event.title} · ${st.group.name}`;
}
// Barre compacte : copie du sélecteur de repas et des onglets, visible une fois le bandeau défilé.
(() => {
  const sel = $('#eventSel'), mSel = $('#miniSel'), tabs = $('#tabs'), mTabs = $('#miniTabs');
  const sync = () => {
    mSel.innerHTML = sel.innerHTML; mSel.value = sel.value; mSel.hidden = sel.hidden;
    mTabs.innerHTML = tabs.innerHTML;
  };
  new MutationObserver(sync).observe(sel, { childList: true, attributes: true, subtree: true });
  new MutationObserver(sync).observe(tabs, { childList: true, attributes: true, subtree: true });
  sel.addEventListener('change', sync);
  mSel.onchange = () => { sel.value = mSel.value; sel.dispatchEvent(new Event('change')); };
  new IntersectionObserver(([e]) => {
    const on = !e.isIntersecting;
    document.body.classList.toggle('stuck', on);
    $('#mini').setAttribute('aria-hidden', String(!on));
    mSel.tabIndex = on ? 0 : -1;
  }, { rootMargin: '-40px 0px 0px 0px' }).observe($('#tabs'));
  sync();
})();
$('#eventSel').onchange = async e => {
  if (e.target.value === '__new') { e.target.value = S.st.event.id; return openNewEvent(); }
  try { await load(e.target.value); store.set('ev:' + S.gid, S.st.event.id); S.edit = null; render(); } catch (err) { fail(err); }
};
function render(full) {
  if (S.view === 'organiser' && !S.st.me.manage) S.view = 'menu';
  chrome();
  ({ menu: viewMenu, apporter: viewBring, qui: viewWho, passes: viewPast, organiser: viewAdmin })[S.view]();
  if (full) window.scrollTo(0, 0);
}

// Rafraîchit ce que les autres ont ajouté, sans déranger quelqu'un qui écrit.
let pollT;
function startPoll() { stopPoll(); pollT = setInterval(poll, 20000); }
function stopPoll() { clearInterval(pollT); }
async function poll() {
  if (!S.st || document.hidden || $('dialog[open]') || S.view === 'organiser') return;
  try {
    const before = JSON.stringify([S.st.dishes, S.st.event, S.st.events]);
    await load(S.st.event.id);
    if (JSON.stringify([S.st.dishes, S.st.event, S.st.events]) === before) return;
    if (S.view === 'apporter') { chrome(); renderBringSide(); renderCatPick(); checkDupes(); }
    else if (!document.activeElement?.matches('input,textarea')) render();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

// ---------- accueil : mes groupes ----------
function viewHome() {
  S.gid = null; S.st = null;
  applyTheme('neutre'); chromeHome();
  const gs = S.me.groups, meals = S.me.meals || [];
  const st = { oui: '✅ Présent', 'peut-etre': '🤔 Peut-être', non: '❌ Absent' };
  $('#main').innerHTML = `
    ${meals.length ? `<h1>Mes repas</h1>
    <div class="groups">${meals.map(e => `<a class="gcard" href="#/${h(e.group)}/menu/${h(e.id)}" data-theme="${h(SKIN.theme || e.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || e.theme] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(e.title)}</h3>
          <div class="small" style="margin-top:4px">${e.date ? h(fmtDate(e.date)) : 'Date à venir'}${gs.length > 1 ? ` · ${h(e.groupName)}` : ''}</div>
          <div class="row small" style="margin-top:8px;gap:6px">${e.owner ? '<span class="pill gold">organisateur</span>' : ''}${st[e.status] ? `<span class="pill">${st[e.status]}</span>` : '<span class="pill sec">Réponds !</span>'}</div>
        </div></a>`).join('')}</div>` : ''}
    <div class="spread" style="margin-top:${meals.length ? 28 : 0}px"><h1>Mes groupes</h1><a class="btn" href="#/nouveau">＋ Créer un groupe</a></div>
    ${gs.length ? '' : `<div class="card" style="margin-top:16px"><h3>Tu ne fais encore partie d'aucun groupe</h3>
      <p class="muted" style="margin:8px 0 0">Si quelqu'un t'a invité, ouvre le lien personnel qu'il t'a envoyé${S.me.email ? `, ou vérifie qu'il a bien utilisé ce courriel : <b>${h(S.me.email)}</b>` : ''}. Sinon, crée ton propre groupe : une famille, une équipe, des amis…</p></div>`}
    <div class="groups">
      ${gs.map(g => `<a class="gcard" href="#/${h(g.id)}" data-theme="${h(SKIN.theme || g.latest?.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || g.latest?.theme] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(g.name)}</h3>
          <div class="small" style="margin-top:4px">${g.latest ? `<b>${h(g.latest.title)}</b>${g.latest.date ? ' · ' + h(shortDate(g.latest.date)) : ''}` : ''}</div>
          <div class="row small muted" style="margin-top:8px;gap:6px">${g.members} membre${g.members > 1 ? 's' : ''} ${g.admin ? '<span class="pill gold">organisateur</span>' : ''}</div>
        </div></a>`).join('')}
      <a class="gcard gnew" href="#/nouveau"><span>＋<br>Créer un groupe</span></a>
    </div>`;
}

// ---------- créer un groupe ----------
const RESEND_HELP = `
  <details class="small" style="margin-top:10px"><summary style="cursor:pointer;font-weight:800">Comment obtenir une clé Resend (gratuit, 5 minutes)</summary>
    <ol style="margin:8px 0 0;padding-left:20px">
      <li>Crée un compte sur <a href="https://resend.com" target="_blank" rel="noopener">resend.com</a> (gratuit jusqu'à 100 courriels par jour).</li>
      <li><b>Domains → Add domain</b> : ajoute ton domaine (ex. <i>tremblay.ca</i>) et les enregistrements DNS demandés.</li>
      <li><b>API Keys → Create API key</b>, permission <i>Sending access</i>, puis colle-la ici.</li>
      <li>L'adresse d'envoi doit utiliser ce domaine : <i>Famille Tremblay &lt;repas@tremblay.ca&gt;</i>.</li>
    </ol>
    <p class="muted" style="margin:6px 0 0">La clé est chiffrée et ne sert qu'à envoyer les codes de connexion et les invitations de ton groupe.</p>
  </details>`;
function viewCreate() {
  S.gid = null; S.st = null;
  chromeHome();
  const myName = S.me?.groups[0]?.member_name || '';
  const year = new Date().getFullYear();
  $('#main').innerHTML = `
    <div class="narrow" style="margin:0 auto">
      <p><a href="#/">← ${S.me ? 'Mes groupes' : 'Retour à la connexion'}</a></p>
      <h1>Créer un groupe</h1>
      <p class="muted">Un groupe, ce sont les gens qui mangent ensemble : une famille, une équipe, des voisins. Il garde l'historique de tous ses repas, invisible pour les autres groupes.</p>
      <form class="card" id="createForm" style="margin-top:16px">
        <label class="f" for="cName" style="margin-top:0">Nom du groupe</label>
        <input type="text" id="cName" maxlength="80" required placeholder="Ex. : Famille Tremblay, Équipe Marketing, Les voisins">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:180px"><label class="f" for="cMe">Ton nom</label><input type="text" id="cMe" maxlength="60" required value="${h(myName)}" placeholder="Comme les autres te connaissent"></div>
          <div style="flex:1;min-width:200px" id="cEmailBox" hidden><label class="f" for="cEmail">Ton courriel</label><input type="email" id="cEmail" maxlength="200" value="${h(S.me?.email || loginEmail)}"></div>
        </div>
        <h2 style="margin-top:26px">Le premier repas</h2>
        <label class="f" for="cTitle">Titre</label>
        <input type="text" id="cTitle" maxlength="80" required placeholder="Ex. : Réveillon ${year}, Dîner de Noël du bureau, BBQ de l'été">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:150px"><label class="f" for="cDate">Date</label><input type="date" id="cDate"></div>
          <div style="flex:2;min-width:180px"><label class="f" for="cPlace">Lieu</label><input type="text" id="cPlace" maxlength="120" placeholder="Chez…"></div>
        </div>
        <label class="f">Thème</label>
        <div class="themes" id="cThemes"></div>
        <h2 style="margin-top:26px">Comment les membres entrent</h2>
        <div class="stack" style="margin-top:10px">
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="liens" checked style="margin-top:3px"><span><b>Liens personnels</b> <span class="pill sec">le plus simple</span><br><span class="small muted" style="font-weight:600">Tu copies le lien de chaque membre et tu le lui envoies par texto, Messenger ou courriel. Aucune configuration.</span></span></label>
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="resend" style="margin-top:3px"><span><b>Courriels avec ma clé Resend</b><br><span class="small muted" style="font-weight:600">Les membres se connectent avec leur courriel (code à 6 chiffres) et reçoivent les invitations par courriel, envoyées par ton propre compte <a href="https://resend.com" target="_blank" rel="noopener">Resend</a>.</span></span></label>
        </div>
        <p class="hint">Tu pourras passer de l'un à l'autre plus tard, dans Organiser → Courriels. Les liens personnels fonctionnent toujours.</p>
        <div id="cResend" hidden>
        <label class="f" for="cKey">Clé Resend</label>
        <input type="text" id="cKey" autocomplete="off" spellcheck="false" placeholder="re_…" style="font-family:ui-monospace,monospace">
        <label class="f" for="cFrom">Adresse d'envoi</label>
        <input type="text" id="cFrom" maxlength="120" placeholder="Famille Tremblay <repas@tremblay.ca>">
        ${RESEND_HELP}
        <p class="hint">On t'enverra un code avec cette configuration : ça confirme ton courriel et que la clé fonctionne.</p>
        </div>
        <button class="btn big" style="margin-top:18px" id="cSubmit">Créer le groupe</button>
      </form>
      <form class="card" id="createCode" style="margin-top:16px" hidden>
        <p style="margin-top:0">Code envoyé à <b id="ccTo"></b> par ta configuration Resend. Regarde aussi dans tes indésirables.</p>
        <label class="f" for="ccCode">Code à 6 chiffres</label>
        <input type="text" id="ccCode" class="codeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="000000">
        <p id="ccDev" class="hint" hidden></p>
        <div class="row" style="margin-top:14px"><button class="btn big">Créer le groupe</button><button type="button" class="btn ghost big" id="ccBack">Modifier</button></div>
      </form>
    </div>`;
  themePicker($('#cThemes'), 'ctheme', SKIN.theme || 'neutre');
  applyTheme(SKIN.theme || 'neutre');
  $('#cThemes select').onchange = e => applyTheme(e.target.value);
  $('#ccBack').onclick = () => { $('#createCode').hidden = true; $('#createForm').hidden = false; };
  const mode = () => $('input[name=cmode]:checked').value;
  $$('input[name=cmode]').forEach(i => i.onchange = () => {
    const r = mode() === 'resend';
    $('#cResend').hidden = !r; $('#cEmailBox').hidden = !r;
    ['#cKey', '#cFrom', '#cEmail'].forEach(id => $(id).required = r);
    $('#cSubmit').textContent = r ? 'Recevoir mon code' : 'Créer le groupe';
  });
  const done = async id => {
    S.me = await api('me');
    toast('Groupe créé 🎉 Ajoute maintenant les autres membres.');
    location.hash = `#/${id}/organiser`;
  };
  $('#createForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter; if (b) b.disabled = true;
    if (mode() === 'liens') {
      try {
        const r = await post('auth/create-group', { name: $('#cName').value, memberName: $('#cMe').value, title: $('#cTitle').value, date: $('#cDate').value, place: $('#cPlace').value, theme: $('#cThemes select').value });
        await done(r.id);
      } catch (err) { toast(err.message, true); if (b) b.disabled = false; }
      return;
    }
    try {
      const r = await post('auth/create-request', { email: $('#cEmail').value, name: $('#cName').value, memberName: $('#cMe').value, title: $('#cTitle').value, date: $('#cDate').value, place: $('#cPlace').value, theme: $('#cThemes select').value, resendKey: $('#cKey').value, mailFrom: $('#cFrom').value });
      $('#ccTo').textContent = $('#cEmail').value.trim();
      $('#ccDev').hidden = !r.devCode; $('#ccDev').textContent = r.devCode ? `Mode local : le code est ${r.devCode}` : '';
      $('#createForm').hidden = true; $('#createCode').hidden = false; $('#ccCode').value = ''; $('#ccCode').focus();
    } catch (err) { toast(err.message, true); } finally { if (b) b.disabled = false; }
  };
  $('#ccCode').oninput = e => { if (e.target.value.replace(/\D/g, '').length === 6) $('#createCode').requestSubmit(); };
  $('#createCode').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await post('auth/create-verify', { email: $('#cEmail').value, code: $('#ccCode').value });
      loginEmail = $('#cEmail').value.trim().toLowerCase(); store.set('email', loginEmail);
      await done(r.id);
    } catch (err) { toast(err.message, true); $('#ccCode').select(); }
  };
}
// Appel sans session (création de groupe) : les erreurs restent sur la page.
async function post(path, body) {
  const r = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Erreur');
  return d;
}

// ---------- profil ----------
$('#meBtn').onclick = () => {
  const inGroup = !!S.st;
  $('#meGroup').hidden = !inGroup; $('#meLeave').hidden = !inGroup;
  if (inGroup) { $('#meName').value = S.st.me.name; $('#meGroupName').textContent = S.st.group.name; $('#meDiet').innerHTML = dietEditor('mDiet', S.st.me.diet);
    $('#meAv').innerHTML = avatarEditor('mAv', M(S.st.me.id)); bindAvatar('mAv', M(S.st.me.id));
    $('#meKids').innerHTML = actFor().map((c, i) => `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">${av(M(c.id))}${h(c.name)} : photo, allergies, intolérances et régime</summary>
      <label class="f">Photo ou emoji de ${h(M(c.id)?.name || c.name)}</label>${avatarEditor('kAv' + i, M(c.id))}${dietEditor('kDiet' + i, c.diet)}</details>`).join('');
    actFor().forEach((c, i) => bindAvatar('kAv' + i, M(c.id))); }
  $('#meEmail').textContent = S.me.email ? 'Connecté avec ' + S.me.email : 'Connecté par lien personnel (sans courriel).';
  meDlg.showModal();
};
$('#meSave').onclick = async () => {
  try { await api(`groups/${S.gid}/members/${S.st.me.id}`, { method: 'PUT', body: { name: $('#meName').value, diet: readDiet('mDiet'), avatar: readAvatar('mAv') } });
    for (const [i, c] of actFor().entries()) await api(`groups/${S.gid}/members/${c.id}`, { method: 'PUT', body: { diet: readDiet('kDiet' + i), avatar: readAvatar('kAv' + i) } });
    await load(S.st.event.id); render(); meDlg.close(); toast('Profil enregistré'); } catch (e) { fail(e); }
};
$('#logout').onclick = async () => { await api('auth/logout', { method: 'POST' }).catch(() => {}); meDlg.close(); S.me = null; S.st = null; S.gid = null; showLogin(); };
function showLink(title, text, url) {
  $('#linkTitle').textContent = title; $('#linkText').textContent = text; $('#linkUrl').value = url;
  $('#linkShare').hidden = !navigator.share;
  $('#linkShare').onclick = () => navigator.share({ title, url }).catch(() => {});
  $('#linkCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(url); } catch { $('#linkUrl').select(); document.execCommand('copy'); }
    toast('Lien copié 📋');
  };
  if (!linkDlg.open) linkDlg.showModal();
  $('#linkUrl').select();
}
const linkUrl = (kind, token) => `${location.origin}${location.pathname}#/${kind}/${token}`;
$('#deviceBtn').onclick = async () => {
  try {
    const r = await api('auth/device-link', { method: 'POST' });
    meDlg.close();
    showLink('Connecter un autre appareil', `Ouvre ce lien sur ton autre appareil (téléphone, tablette, ordinateur) dans les ${r.minutes} prochaines minutes. Il ne sert qu'une fois : ne le partage avec personne.`, linkUrl('appareil', r.token));
  } catch (e) { fail(e); }
};
$('#logoutAll').onclick = async () => {
  if (!confirm('Déconnecter tous tes autres appareils ? Tu resteras connecté ici.')) return;
  try { await api('auth/logout-all', { method: 'POST' }); toast('Tes autres appareils sont déconnectés'); } catch (e) { fail(e); }
};
$('#leave').onclick = async () => {
  if (!confirm(`Quitter le groupe « ${S.st.group.name} » ? Tu n'y auras plus accès, sauf si on t'invite de nouveau.`)) return;
  try { await api(`groups/${S.gid}/leave`, { method: 'POST' }); meDlg.close(); S.me = await api('me'); S.gid = null; S.st = null; location.hash = '#/'; toast('Tu as quitté le groupe'); } catch (e) { fail(e); }
};

// ---------- vue : le menu ----------
function groupByCat(dishes) {
  const groups = S.st.categories.map(c => ({ c, list: dishes.filter(d => d.category_id === c.id) }));
  const orphans = dishes.filter(d => !catOf(d.category_id));
  if (orphans.length) groups.push({ c: null, list: orphans });
  return groups;
}
const tagIcons = d => (d.tags || '').split(',').filter(t => TAGS[t]).map(t => `<span title="${h(TAGS[t][1])}">${TAGS[t][0]}</span>`).join('');
// « ajouté par Sophie » : quand quelqu'un d'autre que la personne (ou ses parents, ou son conjoint) a touché à son plat.
function byOther(d) {
  const other = x => x && x !== d.member_id && !(M(d.member_id)?.parents || []).includes(x) && M(d.member_id)?.partner !== x && M(x);
  if (other(d.created_by)) return `ajouté par ${M(d.created_by).name.split(' ')[0]}`;
  if (other(d.updated_by)) return `modifié par ${M(d.updated_by).name.split(' ')[0]}`;
  return '';
}
function dishHTML(d, reveal) {
  const r = d.reactions || {};
  const reacts = REACTS.map(([e, label]) => {
    const x = r[e] || { n: 0, mine: false };
    return `<button class="react${x.mine ? ' on' : ''}" data-react="${h(d.id)}" data-e="${e}" title="${label}" aria-pressed="${x.mine}">${e}${x.n ? `<b>${x.n}</b>` : ''}</button>`;
  }).join('');
  return `<div class="dish${isMine(d) ? ' mine' : ''}">
    <div class="fn">${h(dishTitle(d))}</div>
    ${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}
    <div class="byrow"><div class="by">par ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${byOther(d) ? ` <span class="muted noprint" style="font-style:italic">(${h(byOther(d))})</span>` : ''}${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}${recipeLink(d)}</div>
    <div class="reacts">${reacts}</div></div>
    ${d.note ? `<div class="note">${h(d.note)}</div>` : ''}
  </div>`;
}
function viewMenu() {
  const st = S.st, ev = st.event, reveal = store.get('reveal', false);
  const groups = groupByCat(st.dishes);
  const cooks = new Set(st.dishes.map(d => d.member_id)).size;
  $('#main').innerHTML = `
    ${ev.locked ? `<p class="banner" style="text-align:center">🔒 Ce menu est verrouillé${boss() ? ' (tu peux encore le modifier comme organisateur)' : ''}.</p>` : ''}
    <div class="menuHead">
      <div class="kicker">${st.dishes.length} plat${st.dishes.length > 1 ? 's' : ''} · ${cooks} cuisinier${cooks > 1 ? 's' : ''}</div>
      <h1>${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      ${ev.forWho ? `<div style="margin-top:8px"><span class="pill sec">👪 ${h(ev.forWho)} · ${st.guests.length} invité${st.guests.length > 1 ? 's' : ''}</span></div>` : ''}
      ${ev.note ? `<p class="muted" style="max-width:600px;margin:10px auto 0;white-space:pre-line">${h(ev.note)}</p>` : ''}
    </div>
    <div class="counts">${groups.filter(g => g.c).map(g => `<a href="#" data-jump="${h(g.c.id)}" class="pill ${g.list.length ? 'sec' : 'acc'}">${h(g.c.emoji || '')} ${h(g.c.name)} · ${g.list.length}</a>`).join('')}</div>
    <div class="noprint stack" style="max-width:760px;margin:14px auto 0">${presenceCard()}${needsCard('menu')}</div>
    <div class="tools">
      ${!locked() && invitedHere() ? `<a class="btn sm" href="${go('apporter')}">🎁 J'apporte quelque chose</a>` : ''}
      <button class="btn ghost sm" id="revealBtn" aria-pressed="${reveal}">${reveal ? '🙈 Cacher les vrais noms' : '🔍 Révéler les vrais noms'}</button>
      <button class="btn ghost sm" id="printBtn">🖨️ Imprimer</button>
      <button class="btn ghost sm" id="tvBtn">📺 Mode télé</button>
    </div>
    ${st.dishes.length ? `<p class="small muted noprint legend" style="text-align:center;margin:10px auto 0;max-width:680px">Donne ton avis sur les plats : ${REACTS.map(([e, l]) => `${e} ${l}`).join(' · ')}. Selon l'enthousiasme, chaque cuisinier peut ajuster ses quantités.</p>` : ''}
    <article class="menu">
      <div class="menuHead" style="padding-top:0"><h1 class="mOnly">${h(ev.title)}</h1>${ev.date || ev.place ? `<div class="when mOnly">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}${T().parade ? `<div class="parade" aria-hidden="true">${T().parade.map(e => `<span>${e}</span>`).join('')}</div>` : ''}<div class="orn">${T().icon} ${h(T().orn)} ${T().icon}</div></div>
      ${groups.map(g => `<section class="sect" id="cat-${h(g.c ? g.c.id : 'x')}">
        <h2>${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}${h(g.c ? g.c.name : 'Sans catégorie')}${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}</h2>
        ${g.list.length ? g.list.map(d => dishHTML(d, reveal)).join('') :
          `<div class="empty">Rien encore en ${h(g.c.name.toLowerCase())}.${!locked() ? ` <a class="btn sm ghost" style="margin-left:6px" href="${go('apporter')}" data-cat="${h(g.c.id)}">Je m'en occupe</a>` : ''}</div>`}
      </section>`).join('')}
    </article>`;
  $('#revealBtn').onclick = () => { store.set('reveal', !reveal); viewMenu(); };
  $('#tvBtn').onclick = () => sheetsDialog('tv');
  $('#printBtn').onclick = () => sheetsDialog('print');
  $$('[data-react]').forEach(b => b.onclick = async () => {
    try { await api(`groups/${S.gid}/dishes/${b.dataset.react}/react`, { method: 'POST', body: { emoji: b.dataset.e } }); await load(st.event.id); render(); } catch (e) { fail(e); }
  });
  $$('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById('cat-' + a.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }); });
  $$('[data-cat]').forEach(a => a.onclick = () => { S.edit = null; S.prefill = { category_id: a.dataset.cat }; });
}
// ---------- impression et mode télé : tout le menu ajusté à N pages ----------
// Le menu coule dans une seule grille de colonnes large de N pages ; chaque page en montre sa tranche.
// La taille du texte est cherchée par dichotomie : la plus grande qui fait tout entrer.
function sheetsDialog(kind) {
  const tv = kind === 'tv', o = { pages: 1, orient: 'portrait', what: 'menu', size: 'moyen', fold: false, ...store.get('sheets:' + kind, {}) };
  const d = document.createElement('dialog');
  const pick = (name, list, cur) => `<div class="pick">${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  d.innerHTML = `<form method="dialog" class="in">
    <h2 style="margin:0 0 6px">${tv ? '📺 Mode télé' : '🖨️ Imprimer'}</h2>
    ${tv ? '' : `<label class="f">Quoi imprimer ?</label>${pick('what', [['menu', '📜 Le menu'], ['etiquettes', '🏷️ Étiquettes des plats']], o.what)}`}
    <div data-for="menu">
      <p class="small muted" style="margin:${tv ? 0 : '10px'} 0 0">Tout le menu entre ${tv ? "dans le nombre d'écrans" : 'dans le nombre de pages'} choisi : la taille du texte s'ajuste toute seule.</p>
      <label class="f">${tv ? "Nombre d'écrans" : 'Nombre de pages'}</label>${pick('pages', [1, 2, 3, 4].map(n => [n, n]), o.pages)}
      ${tv ? `<p class="small muted" style="margin:10px 0 0">Avec plusieurs écrans, ils défilent toutes les 20 secondes. Flèches ← → ou un clic pour changer, Échap pour quitter.</p>`
        : `<label class="f">Orientation</label>${pick('orient', [['portrait', '▯ Portrait'], ['paysage', '▭ Paysage']], o.orient)}`}
    </div>
    ${tv ? '' : `<div data-for="etiquettes">
      <p class="small muted" style="margin:10px 0 0">Une étiquette par plat, à poser devant lui sur la table. Imprime sur du carton et découpe le long des pointillés.</p>
      <label class="f">Taille</label>${pick('size', [['grand', 'Grandes · 4 par page'], ['moyen', 'Moyennes · 6'], ['petit', 'Petites · 10'], ['mini', 'Mini · 18'], ['micro', 'Micro · 24']], o.size)}
      <label class="row" style="margin-top:12px;gap:8px;font-weight:700;cursor:pointer"><input type="checkbox" name="fold"${o.fold ? ' checked' : ''}> À plier en chevalet (le texte des deux côtés)</label>
      <p class="small muted" data-nofold style="margin:6px 0 0">Les « Micro » sont trop petites pour être pliées : elles s'impriment à plat.</p>
    </div>
    <p class="small muted" style="margin:10px 0 0">Format lettre. Dans la fenêtre d'impression, garde la mise à l'échelle à 100 % (« Par défaut »).</p>`}
    <div class="row" style="margin-top:18px"><button class="btn" value="ok">${tv ? 'Afficher' : 'Imprimer'}</button><button class="btn ghost" value="" formnovalidate>Annuler</button></div>
  </form>`;
  document.body.append(d);
  const f = d.querySelector('form');
  const sync = () => {
    const w = f.what ? f.what.value : 'menu'; $$('[data-for]', f).forEach(x => x.hidden = x.dataset.for !== w);
    if (f.fold) { const micro = f.size.value === 'micro'; f.fold.disabled = micro; f.querySelector('[data-nofold]').hidden = !micro; }
  };
  f.onchange = sync; sync();
  d.addEventListener('close', () => {
    const ok = d.returnValue === 'ok';
    const c = { pages: +f.pages.value || 1, orient: f.orient ? f.orient.value : 'portrait', what: f.what ? f.what.value : 'menu', size: f.size ? f.size.value : 'moyen', fold: !!f.fold?.checked && !f.fold.disabled };
    d.remove();
    if (!ok) return;
    store.set('sheets:' + kind, c);
    tv ? tvMode(c.pages) : c.what === 'etiquettes' ? printLabels(c.size, c.fold) : printSheets(c.pages, c.orient);
  });
  d.showModal();
}
// Étiquettes : une carte par plat (dans l'ordre du menu), pointillés pour découper,
// et en chevalet, la même face à l'envers au-dessus du pli. Le texte rapetisse au besoin pour entrer.
const EMOJI = /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]|\u200D\p{Extended_Pictographic}\uFE0F?)*)+/gu;
function printLabels(size, fold) {
  const [cols, rows, max] = { grand: [2, 2, 40], moyen: [2, 3, 30], petit: [2, 5, 20], mini: [3, 6, 15], micro: [3, 8, 12] }[size] || [2, 3, 30];
  const list = groupByCat(S.st.dishes).flatMap(g => g.list.map(d => [g.c, d]));
  if (!list.length) return toast('Aucun plat à étiqueter pour l\'instant.', true);
  const face = (c, d) => {
    const real = d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase() ? `<div class="lr">${h(d.real_name)}</div>` : '';
    const tags = (d.tags || '').split(',').filter(t => TAGS[t]).map(t => `${TAGS[t][0]} ${h(TAGS[t][1])}`).join(' · ');
    return `<div class="lf">${c ? `<div class="lc">${h(c.emoji || '')} ${h(c.name)}</div>` : ''}<div class="ln">${h(dishTitle(d))}</div>${real}<div class="lb">${T().icon} par ${h(cookName(d))} ${T().icon}</div>${tags ? `<div class="lt">${tags}</div>` : ''}</div>`.replace(EMOJI, '<i class="ej">$&</i>');
  };
  const per = cols * rows, pages = [];
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
  const host = document.createElement('div'); host.id = 'sheets'; document.body.append(host);
  const css = document.createElement('style'); css.textContent = '@page{size:letter portrait;margin:0}'; document.head.append(css);
  host.innerHTML = pages.map(pg => `<div class="sheet lsheet"><div class="lgrid" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)">
    ${pg.map(([c, d]) => `<div class="lab${fold ? ' fold' : ''}">${fold ? `<div class="half flip">${face(c, d)}</div>` : ''}<div class="half">${face(c, d)}</div></div>`).join('')}
  </div></div>`).join('');
  for (const half of $$('.half', host)) {
    const lf = half.firstChild, cs = getComputedStyle(half);
    const room = half.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let fs = fold ? max * .8 : max;
    lf.style.fontSize = fs + 'px';
    while (fs > 6 && (lf.offsetHeight > room || lf.scrollWidth > lf.clientWidth + 1)) { fs *= .93; lf.style.fontSize = fs + 'px'; }
  }
  // Chrome plante en générant l'impression quand les mêmes emojis y sont dessinés à trop de tailles
  // différentes (une par étiquette). On les ramène donc à trois paliers au plus (le plus petit texte,
  // le plus grand et le milieu) : chaque étiquette prend le palier juste sous sa taille, rien ne déborde.
  const lfs = $$('.lf', host), sizes = lfs.map(x => parseFloat(x.style.fontSize));
  const lo = Math.min(...sizes), hi = Math.max(...sizes), steps = [hi, Math.sqrt(lo * hi), lo];
  for (const lf of lfs) {
    const base = parseFloat(lf.style.fontSize), step = steps.find(v => v <= base + .01) || lo;
    for (const e of $$('.ej', lf)) {
      const ratio = parseFloat(getComputedStyle(e.parentElement).fontSize) / base;
      e.style.fontSize = (Math.round(step * ratio * 100) / 100) + 'px';
    }
  }
  printNow(host, css);
}
// Lance l'impression des feuilles dans un cadre isolé qui ne contient qu'elles : Chrome dessine
// alors un document simple au lieu de toute l'appli (dialogues, animations, en-tête fixe…), ce qui
// faisait parfois échouer son aperçu. Le cadre reste en place tant que la fenêtre d'impression
// est ouverte (Chrome envoie « afterprint » dès l'aperçu dessiné et le redessine au besoin).
function printNow(host, css) {
  const styles = $$('link[rel=stylesheet],style').map(x => x.outerHTML).join('');
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${h(document.title)}</title>${styles}</head>`
    + `<body data-theme="${h(document.body.dataset.theme || '')}" class="printing">${host.outerHTML}</body></html>`;
  host.remove(); css.remove();
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = 'position:fixed;left:-20000px;top:0;width:816px;height:1056px;border:0';
  let back = false, after = false, gone = false;
  const done = () => { if (gone) return; gone = true; fr.remove(); };
  fr.onload = () => {
    const w = fr.contentWindow, d = fr.contentDocument;
    w.addEventListener('afterprint', () => { after = true; if (back) setTimeout(done, 500); });
    const go = () => { w.focus(); w.print(); back = true; if (after) setTimeout(done, 500); };
    // polices chargées et mise en page posée avant d'ouvrir la fenêtre d'impression
    Promise.race([d.fonts?.ready || Promise.resolve(), new Promise(r => setTimeout(r, 3000))])
      .then(() => w.requestAnimationFrame(() => w.requestAnimationFrame(go)));
  };
  fr.srcdoc = html;
  document.body.append(fr);
}
function sheetFlow() {
  const reveal = store.get('reveal', false);
  return groupByCat(S.st.dishes).filter(g => g.list.length).map(g => {
    const e = g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : '';
    const dish = d => `<div class="pd"><div class="fn">${h(dishTitle(d))}</div>${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}<div class="by">par ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}</div>${d.note ? `<div class="note">${h(d.note)}</div>` : ''}</div>`;
    const [first, ...rest] = g.list;
    // le titre de catégorie reste collé à son premier plat
    return `<section class="ps"><div class="grp"><h2>${e}${h(g.c ? g.c.name : 'Sans catégorie')}${e}</h2>${dish(first)}</div>${rest.map(dish).join('')}</section>`;
  }).join('') || '<p style="text-align:center">Aucun plat pour l\'instant.</p>';
}
// Construit N feuilles W×H dans host ; renvoie false si même le plus petit texte déborde.
function buildSheets(host, W, H, pages, cols, o) {
  const ev = S.st.event, P = Math.round(Math.min(W, H) * .055), g = Math.round(W * .025);
  host.innerHTML = Array.from({ length: pages }, (_, k) => `<div class="sheet" style="width:${W}px;height:${H}px;padding:${P}px;--in:${Math.round(P * .4)}px">
    <div class="ph" style="font-size:${o.head}px"><h1 style="font-size:2.1em">${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      <div class="orn">${T().icon} ${h(T().orn)}<span class="pg"></span> ${T().icon}</div></div>
    <div class="clip"><div class="pf"></div></div></div>`).join('');
  const clips = $$('.clip', host), Wc = clips[0].clientWidth, Hc = clips[0].clientHeight;
  const flow = clips[0].firstChild;
  Object.assign(flow.style, { width: pages * Wc - g + 'px', height: Hc + 'px', columnCount: pages * cols, columnGap: g + 'px', marginLeft: g / 2 + 'px' });
  flow.innerHTML = sheetFlow() + '<div class="end"></div>';
  const end = flow.lastChild, fits = px => { flow.style.fontSize = px + 'px'; return end.getBoundingClientRect().left < flow.getBoundingClientRect().right - 2; };
  let lo = o.min, hi = o.max;
  if (fits(hi)) lo = hi;
  else for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; fits(m) ? lo = m : hi = m; }
  const okay = fits(lo);
  // texte déjà au maximum : on retire les pages restées vides
  const used = Math.max(1, Math.min(pages, Math.floor((end.getBoundingClientRect().left - flow.getBoundingClientRect().left) / Wc) + 1));
  $$('.sheet', host).slice(used).forEach(x => x.remove());
  if (used > 1) $$('.pg', host).forEach((x, k) => x.textContent = ` · ${k + 1}/${used}`);
  clips.length = used;
  clips.slice(1).forEach((c, k) => { const f = flow.cloneNode(true); f.style.marginLeft = g / 2 - (k + 1) * Wc + 'px'; c.append(f); });
  return okay;
}
function printSheets(pages, orient) {
  const [W, H] = orient === 'paysage' ? [1056, 816] : [816, 1056]; // lettre à 96 px/po
  const host = document.createElement('div'); host.id = 'sheets'; document.body.append(host);
  const css = document.createElement('style'); css.textContent = `@page{size:letter ${orient === 'paysage' ? 'landscape' : 'portrait'};margin:0}`; document.head.append(css);
  const ok = buildSheets(host, W, H - 4, pages, orient === 'paysage' ? 3 : 2, { head: 15, min: 6, max: 26 });
  if (!ok) toast(`Le menu est long : même en petit, il déborde de ${pages} page${pages > 1 ? 's' : ''}. Essaie une page de plus.`, true);
  printNow(host, css);
}
function tvMode(pages) {
  const host = document.createElement('div'); host.id = 'tvShow'; document.body.append(host);
  let k = 0, timer = 0;
  const show = i => { host.classList.add('ready'); const all = $$('.sheet', host); k = (i + all.length) % all.length; all.forEach((s, j) => s.classList.toggle('on', j === k)); };
  const layout = () => {
    host.classList.remove('ready'); const W = innerWidth, H = innerHeight;
    buildSheets(host, W, H, pages, W >= 1400 ? 3 : W >= 760 ? 2 : 1, { head: Math.round(H / 38), min: 8, max: Math.round(H / 22) });
    show(Math.min(k, $$('.sheet', host).length - 1));
  };
  const next = () => { show(k + 1); };
  let rz = 0; const onResize = () => { clearTimeout(rz); rz = setTimeout(layout, 150); };
  const x = document.createElement('button'); x.className = 'btn ghost sm tvExit'; x.textContent = '✕ Quitter le mode télé';
  const key = e => { if (e.key === 'Escape') exit(); else if (e.key === 'ArrowRight' || e.key === ' ') next(); else if (e.key === 'ArrowLeft') show(k - 1); };
  const fs = () => { if (!document.fullscreenElement) exit(); };
  const exit = () => {
    clearInterval(timer); host.remove(); x.remove(); document.body.classList.remove('tv');
    document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fs); removeEventListener('resize', onResize);
    if (document.fullscreenElement) document.exitFullscreen();
  };
  document.body.classList.add('tv'); layout();
  if (pages > 1) { timer = setInterval(next, 20000); host.onclick = next; }
  x.onclick = exit; document.body.append(x); x.style.zIndex = 61;
  document.addEventListener('keydown', key); addEventListener('resize', onResize);
  document.documentElement.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', fs)).catch(() => {});
}

// ---------- doublons ----------
const STOP = new Set('a au aux avec ce ces dans de des du en et la le les leur leurs l d un une sa son ses sur pour par ou ma mon mes pas petit petite petits petites mini gros grosse grande grand super bon bonne tres fait maison format style facon version'.split(' '));
const GENERIC = new Set('bouchee canape verrine salade plat trempette sauce assortiment'.split(' '));
function words(s) {
  return [...new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter(w => w.length > 2 && !STOP.has(w))
    .map(w => w.replace(/(es|s|x)$/, '').replace(/e$/, '')))]
    .filter(w => w.length > 2);
}
function similarity(a, b) {
  const A = words(a), B = new Set(words(b));
  if (!A.length || !B.size) return 0;
  const shared = A.filter(w => B.has(w));
  if (shared.length >= 2) return 2;
  if (shared.length === 1 && !GENERIC.has(shared[0]) && Math.min(A.length, B.size) <= 2) return 1;
  return 0;
}
function findDupes(real, fancy, exceptId) {
  const text = `${real || ''} ${fancy || ''}`.trim();
  if (text.length < 3) return [];
  return S.st.dishes.filter(d => d.id !== exceptId && (
    similarity(real, d.real_name) || similarity(real, d.fancy) || similarity(fancy, d.real_name) || similarity(fancy, d.fancy) || similarity(text, `${d.real_name || ''} ${d.fancy || ''}`) >= 2));
}

// ---------- nom pompeux ----------
const FANCY = [
  x => `${cap(x)} qui se prenait pour des tapas`,
  x => `Écrin ${de(x)} pour épicuriens raffinés`,
  x => `Symphonie ${de(x)} en trois mouvements`,
  x => `${cap(x)} façon grand-maman, version gala`,
  x => `Petites folies ${de(x)} à partager sans modération`,
  x => `${cap(x)}, édition limitée (sauf si vous en redemandez)`,
  x => `${cap(x)} en habit de fête et nœud papillon`,
  x => `Le grand retour tant attendu ${de(x)}`,
  x => `${cap(x)} à la mode du chef (qui a regardé une vidéo)`,
  x => `Ode gourmande : ${x} en majesté`,
  x => `${cap(x)}, recette secrète jalousement gardée`,
];
function inspire(real, catId) {
  const c = catOf(catId), t = T();
  const x = (real || '').trim().replace(/\s+/g, ' ').toLowerCase() || (c ? `délice du rayon ${c.name.toLowerCase()}` : 'délice mystère');
  const tpl = Math.random() < 0.4 && t.fancy.length ? pick(t.fancy) : pick(FANCY);
  return `${c?.emoji || pick(t.sparkle)} ${tpl(x)} ${pick(t.sparkle)}`;
}

// ---------- vue : j'apporte ----------
function viewBring() {
  const st = S.st;
  $('#main').innerHTML = `<div class="grid2"><section class="card" id="formCard"></section><aside class="stack" id="bringSide"></aside></div>`;
  if (locked()) lockedCard();
  else if (!invitedHere()) $('#formCard').innerHTML = `<h2>${h(st.event.title)}</h2><p class="banner" style="margin-top:12px">Tu n'es pas parmi les invités de ce repas : tu peux voir le menu, mais pas y apporter de plat.</p>`;
  else renderForm();
  renderBringSide();
}
function lockedCard() {
  $('#formCard').innerHTML = `<h2>${h(S.st.event.title)}</h2><p class="banner" style="margin-top:12px">🔒 Ce menu est verrouillé : on ne peut plus y ajouter de plats.${S.st.past ? ' Tu peux quand même préciser tes plats avec ✏️ (par exemple ce que cachait leur nom pompeux).' : ''}</p>`;
}
function renderForm() {
  if (locked() && !S.edit) return lockedCard();
  const st = S.st, d = S.edit ? st.dishes.find(x => x.id === S.edit) : null;
  const v = d || S.prefill || {};
  const tags = new Set((v.tags || '').split(',').filter(Boolean));
  const people = st.members.filter(p => st.guests.includes(p.id) || p.id === v.member_id || p.id === st.me.id);
  $('#formCard').innerHTML = `
    <h2>${d ? 'Modifier le plat' : 'Qu\'apportes-tu ?'}</h2>
    <p class="small muted" style="margin:4px 0 0">${h(st.event.title)}</p>
    <form id="dishForm" autocomplete="off">
      ${boss() || actFor().length ? `<label class="f" for="fMember">Pour qui ?</label>
        <select id="fMember">${(boss() ? people : people.filter(p => myIds().has(p.id) || p.id === v.member_id)).slice().sort((a, b) => (b.id === st.me.id) - (a.id === st.me.id)).map(p => `<option value="${h(p.id)}"${(v.member_id || st.me.id) === p.id ? ' selected' : ''}>${h(p.name)}${p.id === st.me.id ? ' (moi)' : ''}</option>`).join('')}</select>` : ''}
      <label class="f">Catégorie</label>
      <div class="catPick" id="catPick"></div>
      <label class="f" for="fReal">C'est quoi, au juste ?</label>
      <input type="text" id="fReal" maxlength="160" placeholder="Ex. : trempette étagée, punch, tarte au sucre…" value="${h(v.real_name || '')}">
      <label class="f" for="fFancy">Le nom pompeux 🎩</label>
      <textarea id="fFancy" maxlength="400" rows="2" placeholder="Pour impressionner la galerie, émojis bienvenus">${h(v.fancy || '')}</textarea>
      <button type="button" class="btn ghost sm" style="margin-top:8px" id="inspireBtn">🎲 Inspire-moi</button>
      <div id="dupes" hidden></div>
      <label class="f" for="fNote">Une note ? <span class="muted" style="font-weight:600">(facultatif)</span></label>
      <input type="text" id="fNote" maxlength="400" placeholder="Ex. : pour 20 personnes, apporte le réchaud…" value="${h(v.note || '')}">
      <label class="f" for="fUrl">Lien vers la recette <span class="muted" style="font-weight:600">(facultatif)</span></label>
      <input type="text" id="fUrl" autocapitalize="off" spellcheck="false" maxlength="600" inputmode="url" placeholder="https://www.ricardocuisine.com/recettes/…" value="${h(v.url || '')}">
      <label class="f">Particularités</label>
      <div class="catPick" id="tagPick">${Object.entries(TAGS).map(([k, [e, l]]) => `<label><input type="checkbox" value="${k}"${tags.has(k) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`).join('')}</div>
      <div class="row" style="margin-top:20px">
        <button class="btn big">${d ? 'Enregistrer' : 'Ajouter au menu'}</button>
        ${d || S.prefill ? `<button type="button" class="btn ghost big" id="cancelEdit">Annuler</button>` : ''}
      </div>
    </form>`;
  renderCatPick(v.category_id);
  $('#fReal').oninput = $('#fFancy').oninput = checkDupes;
  $('#inspireBtn').onclick = () => { $('#fFancy').value = inspire($('#fReal').value, selectedCat()); checkDupes(); };
  if ($('#cancelEdit')) $('#cancelEdit').onclick = () => { S.edit = null; S.prefill = null; renderForm(); };
  $('#dishForm').onsubmit = async e => {
    e.preventDefault();
    const body = {
      event_id: st.event.id, category_id: selectedCat(), real_name: $('#fReal').value, fancy: $('#fFancy').value, note: $('#fNote').value, url: $('#fUrl').value,
      tags: $$('#tagPick input:checked').map(i => i.value), member_id: $('#fMember')?.value
    };
    if (!body.real_name.trim() && !body.fancy.trim()) { toast('Donne au moins un nom à ton plat', true); $('#fReal').focus(); return; }
    if (!body.category_id) { toast('Choisis une catégorie', true); return; }
    const dup = findDupes(body.real_name, body.fancy, S.edit);
    if (dup.length && !S.edit && !confirm(`Ça ressemble à ce qu'apporte déjà ${[...new Set(dup.map(cookName))].join(', ')} :\n\n${dup.map(x => '• ' + dishTitle(x)).join('\n')}\n\nL'ajouter quand même ?`)) return;
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      if (S.edit) await api(`groups/${S.gid}/dishes/${S.edit}`, { method: 'PUT', body });
      else await api(`groups/${S.gid}/dishes`, { method: 'POST', body });
      toast(S.edit ? 'Plat modifié' : 'Ajouté au menu 🎉');
      S.edit = null; S.prefill = null;
      await load(st.event.id); renderForm(); renderBringSide();
    } catch (err) { fail(err); } finally { if (btn) btn.disabled = false; }
  };
  checkDupes();
}
const selectedCat = () => $('#catPick input:checked')?.value || null;
function renderCatPick(sel) {
  const el = $('#catPick'); if (!el) return;
  sel = sel !== undefined ? sel : selectedCat();
  el.innerHTML = S.st.categories.map(c => {
    const n = S.st.dishes.filter(d => d.category_id === c.id).length;
    return `<label><input type="radio" name="cat" value="${h(c.id)}"${sel === c.id ? ' checked' : ''}><span>${h(c.emoji || '')} ${h(c.name)} <small class="${n ? '' : 'zero'}">${n}</small></span></label>`;
  }).join('');
  $$('#catPick input').forEach(i => i.onchange = checkDupes);
}
function checkDupes() {
  const box = $('#dupes'); if (!box) return;
  const real = $('#fReal').value, fancy = $('#fFancy').value, cat = selectedCat();
  const dup = findDupes(real, fancy, S.edit);
  const same = cat ? S.st.dishes.filter(d => d.category_id === cat && d.id !== S.edit && !dup.includes(d)) : [];
  const c = catOf(cat);
  let html = '';
  if (dup.length) html += `<div class="dupes"><b>⚠️ Attention, ça ressemble à :</b><ul>${dup.map(d => `<li>${h(dishTitle(d))}${d.real_name && d.fancy ? ` <span class="muted">(${h(d.real_name)})</span>` : ''} — <b style="display:inline">${h(cookName(d))}</b></li>`).join('')}</ul></div>`;
  if (c) html += same.length
    ? `<div class="dupes" style="background:var(--tint)"><b>Déjà en ${h(c.name.toLowerCase())} (${same.length}) :</b><ul>${same.map(d => `<li>${h(d.real_name || dishTitle(d))} — ${h(cookName(d))}</li>`).join('')}</ul></div>`
    : `<div class="dupes" style="background:var(--sec-bg)"><b style="display:inline">🎯 Rien encore en ${h(c.name.toLowerCase())}.</b> Bon choix !</div>`;
  box.innerHTML = html; box.hidden = !html;
}
function myClassics() {
  const seen = new Map();
  for (const d of [...(S.hist || [])].reverse()) {
    if (!myIds().has(d.member_id) || d.event_id === S.st.event.id) continue;
    const k = d.member_id + ':' + (words(d.fancy || d.real_name).join(' ') || d.id);
    const first = seen.get(k);
    if (!first) seen.set(k, { ...d });
    else if (!first.real_name && d.real_name) first.real_name = d.real_name;
  }
  return [...seen.values()];
}
// Avis reçus sur un de mes plats, et ce qu'ils suggèrent pour la quantité.
function feedback(d) {
  const r = d.reactions || {}, n = e => r[e]?.n || 0;
  const shown = REACTS.filter(([e]) => n(e)).map(([e, l]) => `<span title="${l}">${e} ${n(e)}</span>`);
  if (!shown.length) return S.st.past ? '' : '<div class="small muted" style="margin-top:3px">Pas encore d\'avis.</div>';
  const pos = n('❤️') + n('🤤') + n('😍'), doubt = n('🤔') + n('🙅');
  const tip = S.st.past ? ''
    : pos >= 3 && pos >= 2 * doubt ? '🔥 Ça fait saliver : prévois-en un peu plus.'
    : doubt >= 2 && doubt > pos ? 'Quelques doutes : tu pourrais en faire un peu moins, ou ajuster la recette.' : '';
  return `<div class="small" style="margin-top:3px;display:flex;gap:10px;flex-wrap:wrap">${shown.join('')}</div>${tip ? `<div class="small" style="margin-top:2px;font-weight:700">${tip}</div>` : ''}`;
}
function renderBringSide() {
  const st = S.st, el = $('#bringSide'); if (!el) return;
  const mine = st.dishes.filter(isOurs);
  const classics = myClassics();
  const others = st.dishes.filter(d => !isOurs(d));
  const forWho = d => isMine(d) ? '' : ` · pour <b>${h(cookName(d))}</b>`;
  const kids = actFor().map(c => c.name.split(' ')[0]);
  el.innerHTML = `
    ${st.guests.includes(st.me.id) && !st.attendance[st.me.id] ? presenceCard() : ''}
    ${needsCard('apporter')}
    <section class="card">
      <h2>Mes plats</h2>
      ${kids.length ? `<p class="small muted" style="margin:4px 0 0">Avec ceux de ${h(kids.join(', ').replace(/, ([^,]*)$/, ' et $1'))} : choisis « Pour qui ? » en ajoutant un plat.</p>` : ''}
      ${mine.length ? `<ul class="list" style="margin-top:8px">${mine.map(d => `<li>
        <div class="grow"><div class="t">${h(dishTitle(d))}</div><div class="small muted">${h(catLabel(catOf(d.category_id)))}${d.real_name && d.fancy ? ' · ' + h(d.real_name) : ''}${forWho(d)}${byOther(d) ? ` · <i>${h(byOther(d))}</i>` : ''}${recipeLink(d)}</div>${feedback(d)}</div>
        ${canEdit(d) ? `<button class="btn ghost sm" data-edit="${h(d.id)}" title="Modifier">✏️</button>${!locked() ? `<button class="btn ghost sm" data-del="${h(d.id)}" title="Retirer">🗑️</button>` : ''}` : ''}
      </li>`).join('')}</ul>` : `<p class="muted">Rien pour l'instant. À toi de jouer !</p>`}
      ${boss() && others.length ? `<details style="margin-top:14px"><summary class="small" style="font-weight:800;cursor:pointer">Organisateur : modifier les plats des autres (${others.length})</summary>
        <ul class="list" style="margin-top:6px">${others.map(d => `<li><div class="grow"><div class="t" style="font-size:15px">${h(dishTitle(d))}</div><div class="small muted">${h(cookName(d))}</div></div>
        <button class="btn ghost sm" data-edit="${h(d.id)}">✏️</button><button class="btn ghost sm" data-del="${h(d.id)}">🗑️</button></li>`).join('')}</ul></details>` : ''}
    </section>
    <section class="card">
      <h2>Mes classiques</h2>
      <p class="small muted" style="margin:6px 0 4px">Ce que tu as apporté aux autres repas du groupe. Un clic pour le refaire.</p>
      ${S.hist === null ? '<p class="muted">Chargement…</p>' : classics.length ? `<ul class="list">${classics.slice(0, 12).map(d => `<li>
        <div class="grow"><div class="t">${h(plainTitle(d))}</div>${fancyLine(d)}<div class="small muted">${h(evOf(d.event_id)?.title || '')} · ${h(catLabel(catOf(d.category_id)))}${forWho(d)}${recipeLink(d)}</div></div>
        ${!locked() ? `<button class="btn ghost sm" data-redo="${h(d.id)}">↻ Refaire</button>` : ''}</li>`).join('')}</ul>` : `<p class="muted">Pas encore d'historique.</p>`}
    </section>`;
  $$('[data-edit]', el).forEach(b => b.onclick = () => { S.edit = b.dataset.edit; S.prefill = null; renderForm(); $('#formCard').scrollIntoView({ behavior: 'smooth' }); });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const d = st.dishes.find(x => x.id === b.dataset.del);
    if (!confirm(`Retirer « ${dishTitle(d)} » du menu ?`)) return;
    try { await api(`groups/${S.gid}/dishes/${d.id}`, { method: 'DELETE' }); if (S.edit === d.id) S.edit = null; await load(st.event.id); if (!locked()) renderForm(); renderBringSide(); toast('Plat retiré'); } catch (e) { fail(e); }
  });
  $$('[data-redo]', el).forEach(b => b.onclick = () => redo(classics.find(x => x.id === b.dataset.redo)));
  if (S.hist === null) loadHistory().then(() => { if (S.view === 'apporter') renderBringSide(); });
}
function redo(d, asMine) {
  if (!d) return;
  S.edit = null;
  S.prefill = { category_id: catOf(d.category_id) ? d.category_id : null, real_name: d.real_name, fancy: d.fancy, note: asMine === false ? null : d.note, tags: d.tags, url: d.url, member_id: asMine !== false && myIds().has(d.member_id) ? d.member_id : undefined };
  if (S.view !== 'apporter') { location.hash = go('apporter'); return; }
  renderForm(); $('#formCard').scrollIntoView({ behavior: 'smooth' });
}
async function loadHistory() { try { S.hist = (await api(`groups/${S.gid}/history`)).dishes; } catch { S.hist = []; } }

// ---------- vue : qui apporte quoi ----------
// Tous les invités du repas : une icône de réponse, et une icône par catégorie de plats (alignées dans l'ordre des catégories).
// Cliquer sur la réponse ouvre le choix (pour soi, ses enfants, ou tout le monde si on organise le repas).
function guestTable(guests, by) {
  const st = S.st, mine = myIds();
  const order = { oui: 0, 'peut-etre': 1, undefined: 2, non: 3 };
  const rows = [...guests].sort((a, b) => order[st.attendance[a.id]] - order[st.attendance[b.id]] || byName(a, b));
  const count = k => guests.filter(p => st.attendance[p.id] === k).length;
  const none = guests.filter(p => !st.attendance[p.id]).length;
  const auto = new Set(st.implied || []);
  // Une colonne par catégorie (même vide), dans l'ordre des catégories.
  const cols = [...st.categories];
  if (st.dishes.some(d => !catOf(d.category_id))) cols.push({ id: null, emoji: '🍽️', name: 'Sans catégorie' });
  const dishes = p => cols.map(c => {
    const list = (by.get(p.id) || []).filter(d => (catOf(d.category_id) ? d.category_id : null) === c.id);
    const tip = list.length ? `${catLabel(c.id ? c : null)} :\n${list.map(d => '• ' + (d.real_name || dishTitle(d))).join('\n')}` : '';
    return `<td class="dslot" ${tip ? `title="${h(tip)}"` : ''}>${list.length ? h(c.emoji || '🍽️') : ''}</td>`;
  }).join('');
  const answer = p => {
    const k = st.attendance[p.id], e = k ? STATUS[k][0] : '';
    const tip = k ? STATUS[k][1] + (auto.has(p.id) ? ' (déduit de son plat)' : '') : 'Sans réponse';
    return boss() || mine.has(p.id)
      ? `<button type="button" class="presBtn${k ? '' : ' empty'}" data-presmenu="${h(p.id)}" title="${h(tip)} : cliquer pour changer" aria-label="${h(p.name)} : ${h(tip)}">${e || '＋'}</button>`
      : `<span title="${h(tip)}">${e}</span>`;
  };
  const others = st.past && boss() ? st.members.filter(p => !guests.some(g => g.id === p.id)).sort(byName) : [];
  return `<section class="card" style="margin-bottom:16px">
    <div class="spread"><h3>${st.past ? 'Qui était là' : 'Invités et réponses'}</h3><span class="small">✅ ${count('oui')} · 🤔 ${count('peut-etre')} · ❌ ${count('non')} · ${none} sans réponse</span></div>
    <div style="overflow-x:auto;margin-top:8px"><table class="t guests">
      <tr><th>Invité</th><th style="text-align:center">Présence</th>${cols.map(c => `<th class="dslot${st.dishes.some(d => d.category_id === c.id) ? '' : ' none'}" title="${h(c.name)}${st.dishes.some(d => d.category_id === c.id) ? '' : ' : aucun plat pour l\'instant'}">${h(c.emoji || '🍽️')}</th>`).join('')}</tr>
      ${rows.map(p => `<tr${st.attendance[p.id] === 'non' ? ' class="absent"' : ''}><td>${av(p)}${h(p.name)}${p.active || p.memory ? '' : ' <span class="pill">ancien membre</span>'}</td>
        <td class="pres">${answer(p)}</td>${dishes(p)}</tr>`).join('')}
    </table></div>
    ${others.length ? `<div class="row" style="margin-top:12px;gap:6px"><select id="pastAdd"><option value="">Ajouter une personne présente…</option>${others.map(p => `<option value="${h(p.id)}">${h(p.name)}</option>`).join('')}</select></div>` : ''}
    </section>`;
}
// Petit menu de réponse sous l'icône cliquée.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-presmenu]');
  $$('.presMenu').forEach(m => m.remove());
  if (!b) return;
  const id = b.dataset.presmenu, cur = S.st.attendance[id];
  const m = document.createElement('div');
  m.className = 'presMenu';
  m.innerHTML = Object.entries(STATUS).map(([k, [ic, l]]) => `<button type="button" data-pres="${h(id)}" data-st="${k}"${cur === k ? ' class="on"' : ''}>${ic} ${l}</button>`).join('')
    + (cur && !(S.st.implied || []).includes(id) ? `<button type="button" data-pres="${h(id)}" data-st="">Effacer la réponse</button>` : '');
  // Fixe (hors du tableau qui défile) : placé sous l'icône.
  const r = b.getBoundingClientRect();
  m.style.left = `${r.left + r.width / 2}px`; m.style.top = `${r.bottom + 2}px`;
  document.body.append(m);
  if (r.bottom + m.offsetHeight + 8 > innerHeight) m.style.top = `${r.top - m.offsetHeight - 2}px`; // pas de place dessous : au-dessus
});
addEventListener('scroll', () => $$('.presMenu').forEach(m => m.remove()), true);
document.addEventListener('change', async e => {
  if (e.target.id !== 'pastAdd' || !e.target.value) return;
  try { await api(`groups/${S.gid}/events/${S.st.event.id}/presence`, { method: 'PUT', body: { member_id: e.target.value, status: 'oui' } }); await load(S.st.event.id); render(); } catch (err) { fail(err); }
});
function viewWho() {
  const st = S.st, by = new Map();
  for (const d of st.dishes) { if (!by.has(d.member_id)) by.set(d.member_id, []); by.get(d.member_id).push(d); }
  const cards = [...by.entries()].map(([k, list]) => ({ id: k, name: cookName(list[0]), list, me: k === st.me.id }))
    .sort((a, b) => b.me - a.me || byName(a, b));
  // Les invités de ce repas, sans ceux qui ont répondu « Absent ».
  const guests = st.guests.map(M).filter(Boolean);
  const absent = guests.filter(p => st.attendance[p.id] === 'non');
  const expected = guests.filter(p => st.attendance[p.id] !== 'non');
  const waiting = expected.filter(p => !by.has(p.id));
  $('#main').innerHTML = `
    <div class="spread" style="margin-bottom:14px"><h1>Qui apporte quoi</h1><span class="pill sec">${st.past ? `${expected.length} présent${expected.length > 1 ? 's' : ''}` : `${expected.length - waiting.length} sur ${expected.length} ont un plat`}</span></div>
    ${st.event.forWho ? `<p class="muted" style="margin:-6px 0 14px">👪 Repas pour : ${h(st.event.forWho)}</p>` : ''}
    ${guestTable(guests, by)}
    ${cards.length ? `<div class="people">${cards.map(c => `<section class="card person">
      <h3>${M(c.id) ? av(M(c.id), 34) : `<span class="avatar" style="background:${colorOf(c.name)}">${h(initial(c.name))}</span>`}${h(c.name)}${c.me ? ' <span class="pill gold">moi</span>' : ''}</h3>
      <ul>${c.list.map(d => `<li>${h(catOf(d.category_id)?.emoji || '•')} ${h(d.real_name || dishTitle(d))}</li>`).join('')}</ul>
    </section>`).join('')}</div>` : `<div class="empty">Personne n'a encore rien proposé. ${locked() ? '' : `<a href="${go('apporter')}">Sois le premier !</a>`}</div>`}`;
}

// ---------- vue : repas passés ----------
let histQuery = '', histEvent = 'all';
async function viewPast() {
  $('#main').innerHTML = `<h1>Repas passés</h1><p class="muted">Chargement…</p>`;
  if (S.hist === null) await loadHistory(); else loadHistory();
  if (S.view !== 'passes') return;
  const st = S.st;
  const events = st.events.filter(e => e.id !== st.event.id);
  const past = S.hist.filter(d => d.event_id !== st.event.id);
  if (!events.length || histEvent !== 'all' && !events.some(e => e.id === histEvent)) histEvent = 'all';
  $('#main').innerHTML = `
    <h1>Repas passés</h1>
    ${events.length ? `
    <input type="search" id="hq" placeholder="Chercher un plat ou une personne…" value="${h(histQuery)}" style="margin:14px 0 8px">
    <div class="catPick" id="hy" style="margin-bottom:10px">
      ${[['all', 'Tous'], ...events.map(e => [e.id, e.title])].map(([id, l]) => `<label><input type="radio" name="hy" value="${h(id)}"${histEvent === id ? ' checked' : ''}><span>${h(l)}</span></label>`).join('')}
    </div>
    <div class="card hist" id="hres"></div>` : `<div class="empty" style="margin-top:14px">C'est le premier repas du groupe : l'historique se remplira avec les prochains.</div>`}`;
  if (!events.length) return;
  const draw = () => {
    const q = words(histQuery);
    const list = past.filter(d => (histEvent === 'all' || d.event_id === histEvent) && (!q.length || (() => {
      const w = words(`${d.real_name || ''} ${d.fancy || ''} ${cookName(d)}`);
      return q.every(x => w.some(y => y.startsWith(x)));
    })()));
    const evs = events.filter(e => list.some(d => d.event_id === e.id));
    $('#hres').innerHTML = !list.length ? '<p class="muted" style="margin:0">Aucun plat trouvé.</p>' : evs.map(ev => {
      const ofEv = list.filter(d => d.event_id === ev.id);
      return `<h3>${h(ev.title)}</h3>` + groupByCat(ofEv).filter(g => g.list.length).map(g => `<div class="cat">${h(catLabel(g.c))}</div>
        <ul class="list">${g.list.map(d => `<li><div class="grow"><div class="t" style="font-size:16px">${h(plainTitle(d))}</div>${fancyLine(d)}
        <div class="small muted">${h(cookName(d))}${recipeLink(d)}</div></div>
        ${myIds().has(d.member_id) || st.me.admin ? `<button class="btn ghost sm" data-pedit="${h(d.id)}" title="Modifier ce plat (nom, recette…)">✏️</button>` : ''}
        ${!locked() ? `<button class="btn ghost sm" data-redo="${h(d.id)}" title="Proposer ce plat pour ${h(st.event.title)}">${isMine(d) ? '↻ Refaire' : '💡 M\'inspirer'}</button>` : ''}</li>`).join('')}</ul>`).join('');
    }).join('');
    $$('[data-redo]').forEach(b => b.onclick = () => { const d = S.hist.find(x => x.id === b.dataset.redo); redo(d, isMine(d)); });
    // Modifier un plat d'un repas passé : on ouvre ce repas-là, formulaire déjà rempli.
    $$('[data-pedit]').forEach(b => b.onclick = async () => {
      const d = S.hist.find(x => x.id === b.dataset.pedit);
      try { await load(d.event_id); store.set('ev:' + S.gid, d.event_id); S.prefill = null; S.edit = d.id; S.hist = null; location.hash = go('apporter'); } catch (e) { fail(e); }
    });
  };
  $('#hq').oninput = e => { histQuery = e.target.value; draw(); };
  $$('#hy input').forEach(i => i.onchange = () => { histEvent = i.value; draw(); });
  draw();
}

// ---------- vue : organiser ----------
let catDraft = null;
function viewAdmin() {
  const st = S.st, ev = st.event, admin = st.me.admin;
  const members = st.members.filter(p => p.active).sort(byName);
  const former = st.members.filter(p => !p.active).sort(byName);
  catDraft = st.categories.map(c => ({ ...c }));
  $('#main').innerHTML = `
    <h1>${admin ? 'Organiser' : 'Ce repas'}</h1>
    <div class="${admin ? 'grid2' : 'narrow'}" style="margin-top:16px">
      ${admin ? `<div class="stack">
        <section class="card">
          <div class="spread"><h2>Membres</h2><button class="btn sm" id="addMember">＋ Inviter quelqu'un</button></div>
          ${(() => { const n = notYet().length; return st.group.canMail && n ? `<button class="btn ghost sm" id="inviteAll" style="margin-top:8px">✉️ Inviter tous ceux qui ne sont pas encore venus (${n})</button>` : ''; })()}
          <p class="small muted" style="margin:6px 0 10px">Seuls les membres actifs voient ce groupe. Avec 🔗, copie le lien personnel d'un membre et envoie-le-lui comme tu veux (texto, Messenger…) : il le connecte sans courriel.${st.group.canMail ? ' Avec ✉️, l\'invitation part par courriel.' : ''}</p>
          ${(() => {
            const n = k => members.filter(p => loginStatus(p) === k).length;
            const opts = [['all', 'Tous', members.length], ['in', 'Connectés', n('in')], ['out', 'Pas encore', n('out')], ['parents', 'Via leurs parents', n('parents')]]
              .filter(([k, , c]) => k === 'all' || k === 'in' || c);
            if (!opts.some(o => o[0] === memberFilter)) memberFilter = 'all';
            return `<div class="catPick" id="memberFilter" style="margin-bottom:10px">${opts.map(([k, l, c]) => `<label><input type="radio" name="memberFilter" value="${k}"${memberFilter === k ? ' checked' : ''}><span>${l} (${c})</span></label>`).join('')}</div>`;
          })()}
          <div style="overflow-x:auto"><table class="t">
            <thead><tr><th>Nom</th><th>Connexion</th><th></th></tr></thead>
            <tbody>${members.map(p => `<tr data-login="${loginStatus(p)}"${memberFilter === 'all' || loginStatus(p) === memberFilter ? '' : ' hidden'}>
              <td>${av(p, 26)}<b>${h(p.full)}</b> ${p.admin ? '<span class="pill gold">organisateur</span>' : ''}
                <div class="small muted">${p.email ? h(p.email) : p.parents.length ? `géré par ${h(p.parents.map(x => M(x)?.name.split(' ')[0]).filter(Boolean).join(', '))}` : 'sans courriel'}${p.partner && M(p.partner) ? ` · 💞 ${h(M(p.partner).name.split(' ')[0])}` : ''}</div></td>
              <td class="small">${!p.active ? '—' : p.lastSeen && (p.linked || p.email) ? `✅ ${ago(p.lastSeen)}` : p.linkPending ? '🔗 lien pas encore ouvert' : p.invited ? `✉️ invité ${ago(p.invited)}` : viaParents(p) ? '<span class="muted">via ses parents</span>' : '<span class="muted">pas encore invité</span>'}</td>
              <td style="white-space:nowrap;text-align:right">
                ${p.active && !viaParents(p) ? `<button class="btn ghost sm" data-link="${h(p.id)}" title="Lien personnel à lui envoyer">🔗</button>` : ''}
                ${p.email && p.active && st.group.canMail ? `<button class="btn ghost sm" data-invite="${h(p.id)}" title="Envoyer l'invitation par courriel">✉️</button>` : ''}
                <button class="btn ghost sm" data-member="${h(p.id)}" title="Modifier">✏️</button>
                ${p.id !== st.me.id ? `<button class="btn ghost sm" data-remove="${h(p.id)}" title="Retirer">🗑️</button>` : ''}
              </td></tr>`).join('')}</tbody>
          </table></div>
          ${former.length ? `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">Anciens membres (${former.length})</summary>
            <p class="small muted" style="margin:6px 0 8px">Ils n'ont pas accès au groupe. Ceux qui ont déjà apporté des plats restent ici pour l'historique des repas passés.</p>
            <table class="t"><tbody>${former.map(p => `<tr style="opacity:.75">
              <td><b>${h(p.full)}</b><div class="small muted">${p.used ? `${p.used} plat${p.used > 1 ? 's' : ''} dans l'historique` : 'aucun plat'}</div></td>
              <td style="white-space:nowrap;text-align:right">
                ${p.memory ? `<span class="small muted">En mémoire</span> <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="0" title="Retirer la mention « en mémoire »">↩︎</button>`
                  : `<button class="btn ghost sm" data-reactivate="${h(p.id)}">Réactiver</button>
                     <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="1" title="En mémoire (personne décédée)">🕊️</button>
                     ${p.used ? '' : `<button class="btn ghost sm" data-remove="${h(p.id)}" title="Supprimer">🗑️</button>`}`}
              </td></tr>`).join('')}</tbody></table></details>` : ''}
        </section>
        <section class="card">
          <h2>Courriels</h2>
          ${mailCard(st.group.mail || {})}
        </section>
        <section class="card">
          <h2>Groupe</h2>
          <form id="groupForm" class="row" style="margin-top:10px;align-items:flex-end">
            <div style="flex:1;min-width:200px"><label class="f" for="gName" style="margin-top:0">Nom du groupe</label><input type="text" id="gName" maxlength="80" value="${h(st.group.name)}" required></div>
            <button class="btn">Renommer</button>
          </form>
        </section>
      </div>` : ''}
      <div class="stack">
        <section class="card">
          <div class="spread"><h2>${admin ? 'Ce repas' : h(ev.title)}</h2>${st.me.canCreate ? '<button type="button" class="btn ghost sm" id="newEvent">＋ Nouveau repas</button>' : ''}</div>
          <form id="eventEdit">
            <label class="f" for="eTitle">Titre</label><input type="text" id="eTitle" maxlength="80" required value="${h(ev.title)}">
            <div class="row" style="align-items:flex-start">
              <div style="flex:1;min-width:150px"><label class="f" for="eDate">Date</label><input type="date" id="eDate" value="${h(ev.date || '')}"></div>
              <div style="flex:2;min-width:180px"><label class="f" for="ePlace">Lieu</label><input type="text" id="ePlace" maxlength="120" value="${h(ev.place || '')}" placeholder="Chez…"></div>
            </div>
            <label class="f">Thème</label>
            <div class="themes" id="eThemes"></div>
            <label class="f" for="eNote">Mot aux invités</label><textarea id="eNote" maxlength="1000" rows="4" placeholder="Ex. : on sera environ 25, apportez vos plats prêts à servir.">${h(ev.note || '')}</textarea>
            ${st.past ? `<div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="ePresTitle">Présents</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="ePresEdit" title="Modifier les présents">✏️</button>
              <span id="ePresActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="ePresOk">✓ Enregistrer</button><button type="button" class="btn ghost sm" id="ePresCancel" title="Annuler">✕</button></span></span></div>
            <div id="ePresView" style="margin-top:6px"></div>
            <div class="catPick" id="ePres" style="margin-top:6px" hidden>${personBoxes('ePresP', activeMembers(), new Set(st.guests.filter(x => st.attendance[x] !== 'non')),
              st.members.filter(p => !p.active).sort(byName), 'Anciens membres et membres en mémoire')}</div>`
            : `<label class="f">Invités</label>${audienceEditor('eAud', ev.audience)}`}
            <label class="chk"><input type="checkbox" id="eConf"${ev.confidential ? ' checked' : ''}> 🤫 Repas confidentiel : seuls les invités le voient (sinon, tout le groupe le voit, sans pouvoir y apporter de plat)</label>
            <div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="eOwnersTitle">Organisateurs de ce repas</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="eOwnersEdit" title="Modifier les organisateurs">✏️</button>
              <span id="eOwnersActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="eOwnersOk">✓ Enregistrer</button><button type="button" class="btn ghost sm" id="eOwnersCancel" title="Annuler">✕</button></span></span></div>
            <div id="eOwnersView" style="margin-top:6px"></div>
            <div class="catPick" id="eOwners" style="margin-top:6px" hidden>${personBoxes('eOwner', st.members.filter(p => p.canOwn).sort(byName), new Set(ev.owners))}</div>
            <p class="small muted" style="margin:4px 0 0">Ils peuvent modifier ce repas, ses invités et les plats de chacun, et l'annoncer.${admin ? '' : ' Les organisateurs du groupe le peuvent aussi.'}</p>
            <label class="chk"><input type="checkbox" id="eLocked"${ev.locked ? ' checked' : ''}> Verrouiller le menu (seuls les organisateurs peuvent le modifier)</label>
            <div class="row" style="margin-top:16px"><button class="btn">Enregistrer</button>${st.group.canMail ? `<button type="button" class="btn ghost" id="announce">📣 Annoncer aux invités</button>${!st.past ? `<button type="button" class="btn ghost" id="remind" title="Courriel : le menu prend forme, venez donner votre avis sur les plats (et répondre ou proposer un plat si ce n'est pas fait)">📬 Rappel : venez voir le menu</button>` : ''}` : ''}${st.events.length > 1 ? `<button type="button" class="btn danger" id="delEvent">Supprimer ce repas</button>` : ''}</div>
          </form>
        </section>
        ${admin ? `<section class="card">
          <h2>Familles</h2>
          <p class="small muted" style="margin:6px 0 0">Pour inviter seulement une partie du groupe à un repas (ex. « Famille Tremblay »). Une personne peut faire partie de plusieurs familles.</p>
          <div id="famList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="famAdd">＋ Ajouter une famille</button></div>
        </section>
        <section class="card">
          <h2>Catégories de plats</h2>
          <p class="small muted" style="margin:6px 0 0">Communes à tous les repas du groupe.</p>
          <div id="catList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="catAdd">＋ Ajouter</button><button type="button" class="btn sm" id="catSave">Enregistrer les catégories</button></div>
        </section>` : ''}
      </div>
    </div>`;
  themePicker($('#eThemes'), 'etheme', ev.theme);
  $('#eThemes select').onchange = e => applyTheme(e.target.value);
  const reload = async (id = ev.id) => { await load(id); store.set('ev:' + S.gid, S.st.event.id); render(); };
  const readAud = st.past ? () => undefined : bindAudience('eAud', ev.audience);
  // Présents (repas passé) et organisateurs : comme les familles, ✏️ ouvre les cases, « ✓ Enregistrer » enregistre, ✕ annule.
  if (st.past) editList('ePres', ids => api(`groups/${S.gid}/events/${ev.id}/presents`, { method: 'PUT', body: { ids } }), 'Présents enregistrés', () => {
    const here = S.st.guests.filter(x => S.st.attendance[x] !== 'non');
    $('#ePresTitle').textContent = `Présents (${here.length})`;
    return namePills(here.map(M), 'Personne pour l\'instant');
  });
  editList('eOwners', owners => api(`groups/${S.gid}/events/${ev.id}/owners`, { method: 'PUT', body: { owners } }), 'Organisateurs enregistrés',
    () => namePills(S.st.event.owners.map(M), 'Aucun : les organisateurs du groupe s\'en occupent.'));
  if (admin) {
  drawCats();
  bindMail();
  famOpen = null; drawFams();
  $('#famAdd').onclick = () => { famOpen = null; drawFams(); famDraft.push({ id: null, name: '', members: [] }); famOpen = famDraft.length - 1; drawFams(); $('#famList input[data-k=name]').focus(); };
  famSave = async (msg) => {
    try { await api(`groups/${S.gid}/families`, { method: 'PUT', body: { families: famDraft } }); famOpen = null; await reload(); toast(msg); } catch (e) { fail(e); }
  };
  }
  const mailOut = (id, kind, what, icon) => { if ($('#' + id)) $('#' + id).onclick = async () => {
    const n = st.guests.filter(id => M(id)?.canLogin && M(id)?.active && st.attendance[id] !== 'non').length;
    if (!n) return toast('Aucun invité avec un courriel à prévenir', true);
    if (!confirm(`Envoyer ${what} de « ${ev.title} » par courriel à ${n} invité${n > 1 ? 's' : ''} ?\n\nCeux qui ont répondu « Absent » ne ${kind ? 'le' : 'la'} recevront pas.`)) return;
    const b = $('#' + id), label = b.textContent; b.disabled = true; b.textContent = `${icon} Envoi en cours…`;
    try {
      const r = await api(`groups/${S.gid}/events/${ev.id}/annoncer`, { method: 'POST', body: { kind } });
      toast(r.failed.length ? `${r.sent.length} envoyé(s). Échec pour : ${r.failed.join(', ')}` : `${kind ? 'Rappel envoyé' : 'Annonce envoyée'} à ${r.sent.length} invité${r.sent.length > 1 ? 's' : ''} ${icon}`, !!r.failed.length);
    } catch (e) { fail(e); }
    b.disabled = false; b.textContent = label;
  }; };
  mailOut('announce', '', "l'annonce", '📣');
  mailOut('remind', 'rappel', 'le rappel', '📬');
  if (admin) {
  $('#addMember').onclick = () => openMember(null);
  // Filtering hides rows in place, so unsaved edits elsewhere on the page are kept.
  $$('input[name=memberFilter]').forEach(i => i.onchange = () => {
    memberFilter = i.value;
    $$('tr[data-login]').forEach(tr => tr.hidden = memberFilter !== 'all' && tr.dataset.login !== memberFilter);
  });
  $$('[data-member]').forEach(b => b.onclick = () => openMember(M(b.dataset.member)));
  $$('[data-link]').forEach(b => b.onclick = () => memberLink(M(b.dataset.link)));
  if ($('#inviteAll')) $('#inviteAll').onclick = async () => {
    const list = notYet();
    const again = list.filter(p => p.invited).length;
    if (!confirm(`Envoyer l'invitation par courriel à ${list.length} personne${list.length > 1 ? 's' : ''} ?\n\n${list.map(p => p.name).join(', ')}${again ? `\n\n(${again} avai${again > 1 ? 'ent' : 't'} déjà reçu une invitation : elle${again > 1 ? 's' : ''} la recevr${again > 1 ? 'ont' : 'a'} de nouveau.)` : ''}`)) return;
    const b = $('#inviteAll'); b.disabled = true; b.textContent = `✉️ Envoi en cours… (${list.length})`;
    try {
      const r = await api(`groups/${S.gid}/members/inviter-tous`, { method: 'POST' });
      toast(r.failed.length ? `${r.sent.length} invitation(s) envoyée(s). Échec pour : ${r.failed.join(', ')}` : `${r.sent.length} invitation${r.sent.length > 1 ? 's' : ''} envoyée${r.sent.length > 1 ? 's' : ''} ✉️`, !!r.failed.length);
      await reload();
    } catch (e) { fail(e); b.disabled = false; }
  };
  $$('[data-invite]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.invite);
    if (!confirm(`Envoyer l'invitation à ${p.name} (${p.email}) ?`)) return;
    b.disabled = true;
    try { await api(`groups/${S.gid}/members/${p.id}/invite`, { method: 'POST' }); toast(`Invitation envoyée à ${p.name}`); await reload(); } catch (e) { fail(e); b.disabled = false; }
  });
  $$('[data-remove]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.remove);
    if (!confirm(p.used ? `Retirer ${p.name} du groupe ?\n\n${p.name} n'y aura plus accès. Ses plats restent dans l'historique, et sa fiche passe dans « Anciens membres ».` : `Supprimer ${p.name} du groupe ?`)) return;
    try { const r = await api(`groups/${S.gid}/members/${p.id}`, { method: 'DELETE' }); toast(r.kept ? `${p.name} est retiré : déplacé dans « Anciens membres »` : `${p.name} est supprimé`); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-memory]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.memory), on = b.dataset.on === '1';
    const name = p.full.replace(/ 🕊️$/, '');
    if (!confirm(on ? `Garder ${name} en mémoire ?\n\nUne colombe 🕊️ s'affichera à côté de son nom dans les repas passés, et on ne pourra plus l'inviter par erreur.` : `Retirer la mention « en mémoire » pour ${name} ?`)) return;
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { name, memory: on } }); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-reactivate]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.reactivate);
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { active: true } }); toast(`${p.name} est de retour dans le groupe`); await reload(); } catch (e) { fail(e); }
  });
  $('#groupForm').onsubmit = async e => {
    e.preventDefault();
    try { await api(`groups/${S.gid}`, { method: 'PUT', body: { name: $('#gName').value } }); S.me = await api('me'); await reload(); toast('Groupe renommé'); } catch (err) { fail(err); }
  };
  }
  $('#eventEdit').onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`groups/${S.gid}/events/${ev.id}`, { method: 'PUT', body: { title: $('#eTitle').value, date: $('#eDate').value, place: $('#ePlace').value, note: $('#eNote').value, theme: $('#eThemes select').value, locked: $('#eLocked').checked, confidential: $('#eConf').checked, audience: readAud() } });
      await reload(); toast('Enregistré');
    } catch (err) { fail(err); }
  };
  if ($('#delEvent')) $('#delEvent').onclick = async () => {
    if (!confirm(`Supprimer « ${ev.title} » et ses ${st.dishes.length} plat(s) ? C'est définitif.`)) return;
    try { await api(`groups/${S.gid}/events/${ev.id}`, { method: 'DELETE' }); store.set('ev:' + S.gid, null); await reload(null); toast('Repas supprimé'); } catch (e) { fail(e); }
  };
  if ($('#newEvent')) $('#newEvent').onclick = openNewEvent;
  if (admin) {
  $('#catAdd').onclick = () => { catDraft.push({ id: null, name: '', emoji: '' }); drawCats(); $$('#catList input[data-k=name]').pop().focus(); };
  $('#catSave').onclick = async () => {
    try { await api(`groups/${S.gid}/categories`, { method: 'PUT', body: { categories: catDraft } }); await reload(); toast('Catégories enregistrées'); } catch (e) { fail(e); }
  };
  }
}
// Une liste de noms (présents, organisateurs) : ✏️ ouvre les cases à cocher ; « ✓ Enregistrer » (seulement s'il
// y a un changement) l'enregistre tout de suite, sans toucher au reste du formulaire ; ✕ annule.
function editList(id, save, msg, view) {
  const inputs = () => $$(`#${id} input[type=checkbox]`), read = () => inputs().filter(i => i.checked).map(i => i.value);
  const start = new Set(read()), key = () => read().sort().join();
  const open = on => { $(`#${id}`).hidden = !on; $(`#${id}View`).hidden = on; $(`#${id}Edit`).hidden = on; $(`#${id}Acts`).hidden = !on; };
  const dirty = () => { $(`#${id}Ok`).disabled = key() === [...start].sort().join(); };
  $(`#${id}Edit`).onclick = () => { open(true); dirty(); };
  $(`#${id}Cancel`).onclick = () => { inputs().forEach(i => i.checked = start.has(i.value)); open(false); };
  inputs().forEach(i => i.onchange = dirty);
  $(`#${id}View`).innerHTML = view();
  $(`#${id}Ok`).onclick = async () => {
    try {
      await save(read()); await load(S.st.event.id);
      // On garde ce qui est en cours dans le formulaire : on redessine seulement cette liste.
      $(`#${id}View`).innerHTML = view();
      start.clear(); read().forEach(x => start.add(x)); open(false); toast(msg);
    } catch (e) { fail(e); }
  };
}
// Nouveau repas : depuis Organiser, le sélecteur de repas ou l'accueil. Propose la suite logique
// (« Réveillon 2026 » → « Réveillon 2027 », même thème) ; l'auteur en devient l'organisateur.
function openNewEvent() {
  const ev = S.st.event, m = ev.title.match(/(.*?)(\d{4})(.*)/);
  $('#nTitle').value = m ? `${m[1]}${+m[2] + 1}${m[3]}` : '';
  $('#nDate').value = ev.date && m ? ev.date.replace(/^\d{4}/, String(+ev.date.slice(0, 4) + 1)) : '';
  themePicker($('#nThemes'), 'ntheme', ev.theme);
  const aud = S.st.me.manage ? ev.audience : null;
  $('#nAud').innerHTML = audienceEditor('nA', aud);
  readNew = bindAudience('nA', aud);
  $('#nConf').checked = false;
  eventDlg.showModal(); $('#nTitle').focus();
}
$('#eventForm').onsubmit = async e => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  try {
    const r = await api(`groups/${S.gid}/events`, { method: 'POST', body: { title: $('#nTitle').value, date: $('#nDate').value, theme: $('#nThemes select').value, audience: readNew(), confidential: $('#nConf').checked } });
    eventDlg.close(); await load(r.id); store.set('ev:' + S.gid, r.id);
    location.hash = go('organiser'); render(); toast('Repas créé 🎉 Tu en es l\'organisateur.');
  } catch (err) { fail(err); }
};
let famDraft = [], famOpen = null, famSave = async () => {}, readNew = () => null;
// Familles : on voit seulement leurs membres ; ✏️ ouvre une famille (une à la fois), ✓ l'enregistre, ✕ annule.
function drawFams() {
  if (famOpen === null) famDraft = S.st.families.map(f => ({ ...f, members: [...f.members] }));
  const people = activeMembers();
  const count = f => f.members.filter(id => M(id)?.active).length;
  $('#famList').innerHTML = famDraft.length ? famDraft.map((f, i) => famOpen === i
    ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="row" style="gap:6px"><input type="text" data-k="name" maxlength="40" value="${h(f.name)}" placeholder="Ex. : Famille Gagnon" style="flex:1">
        <button type="button" class="btn sm" id="famOk">✓ Enregistrer</button>
        <button type="button" class="btn ghost sm" id="famCancel" title="Annuler">✕</button></div>
      <div class="catPick" style="margin-top:6px">${personBoxes('famP', people, new Set(f.members))}</div>
      <div class="spread" style="margin-top:6px"><span class="small muted" id="famCount">${count(f)} membre(s)</span>
        ${f.id ? '<button type="button" class="link small" id="famDel" style="color:var(--acc)">🗑️ Supprimer cette famille</button>' : ''}</div></div>`
    : `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="spread"><b>${h(f.name || 'Sans nom')} <span class="small muted">(${count(f)})</span></b>
        <button type="button" class="btn ghost sm" data-famedit="${i}" title="Modifier cette famille">✏️</button></div>
      <div style="margin-top:6px">${namePills(f.members.map(M).filter(p => p?.active), 'Personne pour l\'instant')}</div></div>`).join('')
    : `<p class="muted" style="margin-top:10px">Aucune famille : les repas sont pour tout le groupe.</p>`;
  const f = famDraft[famOpen];
  $$('#famList [data-famedit]').forEach(b => b.onclick = () => { famOpen = null; drawFams(); famOpen = +b.dataset.famedit; drawFams(); });
  if (!f) return;
  // « Enregistrer » seulement s'il y a un changement (et un nom).
  const key = x => JSON.stringify([x.name.trim(), [...x.members].sort()]);
  const orig = S.st.families.find(x => x.id && x.id === f.id);
  const dirty = () => { $('#famOk').disabled = !f.name.trim() || (orig ? key(orig) === key(f) : false); };
  dirty();
  $('#famList input[data-k=name]').oninput = e => { f.name = e.target.value; dirty(); };
  $$('#famList input[name=famP]').forEach(i => i.onchange = () => {
    f.members = i.checked ? [...new Set([...f.members, i.value])] : f.members.filter(x => x !== i.value);
    $('#famCount').textContent = `${count(f)} membre(s)`; dirty();
  });
  $('#famOk').onclick = () => famSave(`${f.name || 'Famille'} : enregistrée`);
  $('#famCancel').onclick = () => { famOpen = null; drawFams(); };
  if ($('#famDel')) $('#famDel').onclick = () => {
    if (!confirm(`Supprimer « ${f.name} » ? Les repas réservés à cette famille ne l'utiliseront plus.`)) return;
    famDraft.splice(famOpen, 1); famSave('Famille supprimée');
  };
}
function mailCard(m) {
  const status = m.own ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">✅ Les courriels partent de <b>${h(m.from)}</b>, avec la clé Resend du groupe.</p>`
    : m.platform ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">✅ Ce groupe utilise l'envoi de courriels de ${h(SKIN.name)}. Tu peux le remplacer par ta propre clé Resend.</p>`
    : `<p class="banner" style="margin-top:10px">🔗 Ce groupe fonctionne avec les liens personnels. Ajoute une clé Resend si tu veux aussi que les membres se connectent avec leur courriel et reçoivent les invitations par courriel.</p>`;
  return `${status}
    <form id="mailForm">
      <label class="f" for="mFrom">Adresse d'envoi</label>
      <input type="text" id="mFrom" maxlength="120" required value="${h(m.from || '')}" placeholder="Famille Tremblay <repas@tremblay.ca>">
      <label class="f" for="mKey">Clé Resend</label>
      <input type="text" id="mKey" autocomplete="off" spellcheck="false" placeholder="${m.own ? 'Enregistrée (laisser vide pour la garder)' : 're_…'}" style="font-family:ui-monospace,monospace">
      ${RESEND_HELP}
      <div class="row" style="margin-top:14px"><button class="btn">Enregistrer et m'envoyer un test</button>${m.own ? `<button type="button" class="btn danger" id="mRemove">Retirer</button>` : ''}</div>
    </form>`;
}
function bindMail() {
  $('#mailForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter; if (b) b.disabled = true;
    try {
      await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { mailFrom: $('#mFrom').value, resendKey: $('#mKey').value } });
      toast('Enregistré : un courriel test vient de partir ✉️'); await load(S.st.event.id); render();
    } catch (err) { fail(err); } finally { if (b) b.disabled = false; }
  };
  if ($('#mRemove')) $('#mRemove').onclick = async () => {
    if (!confirm(S.st.group.mail.platform ? 'Retirer la clé du groupe ? Il reviendra à l\'envoi de courriels de l\'app.' : 'Retirer la clé du groupe ? Les membres se connecteront seulement avec leur lien personnel.')) return;
    try { await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { remove: true } }); await load(S.st.event.id); render(); toast('Clé retirée'); } catch (e) { fail(e); }
  };
}
function drawCats() {
  $('#catList').innerHTML = catDraft.map((c, i) => `<div class="catRow" data-i="${i}">
    <button type="button" class="grip" aria-label="Déplacer (glisser, ou flèches du clavier)" title="Glisser pour déplacer">⠿</button>
    <input type="text" data-i="${i}" data-k="emoji" value="${h(c.emoji || '')}" maxlength="16" aria-label="Émoji" style="text-align:center">
    <input type="text" data-i="${i}" data-k="name" value="${h(c.name)}" maxlength="40" aria-label="Nom">
    <div class="row" style="gap:4px;flex-wrap:nowrap">
      <button type="button" class="btn ghost sm" data-rm="${i}" aria-label="Supprimer">✕</button>
    </div></div>`).join('');
  $$('#catList input').forEach(inp => inp.oninput = () => { catDraft[+inp.dataset.i][inp.dataset.k] = inp.value; });
  sortable($('#catList'), '.catRow', order => { catDraft = order.map(i => catDraft[i]); drawCats(); });
  $$('#catList [data-rm]').forEach(b => b.onclick = () => { catDraft.splice(+b.dataset.rm, 1); drawCats(); });
}
// Glisser-déposer par la poignée ⠿ (souris et tactile) ; au clavier, flèches haut et bas sur la poignée.
// onDrop reçoit le nouvel ordre : la liste des anciens indices (data-i) des lignes.
function sortable(box, rowSel, onDrop) {
  const rows = () => [...box.querySelectorAll(rowSel)];
  const done = () => onDrop(rows().map(r => +r.dataset.i));
  box.querySelectorAll('.grip').forEach(g => {
    const row = g.closest(rowSel);
    g.onkeydown = e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (!sib) return;
      e.key === 'ArrowUp' ? box.insertBefore(row, sib) : box.insertBefore(sib, row);
      const at = rows().indexOf(row); done(); rows()[at]?.querySelector('.grip').focus();
    };
    g.onpointerdown = e => {
      e.preventDefault(); // écoute sur la fenêtre : déplacer la ligne dans la page ferait perdre la capture du pointeur
      const startY = e.clientY, start = row.offsetTop;
      const follow = ev => { row.style.transform = `translateY(${ev.clientY - startY - (row.offsetTop - start)}px)`; };
      row.classList.add('dragging'); document.body.classList.add('sorting');
      const move = ev => {
        // La ligne suit le doigt ; elle change de place quand elle dépasse le milieu d'une voisine.
        follow(ev);
        // Nouvelle place : avant la première voisine dont le milieu est sous le pointeur.
        const others = rows().filter(o => o !== row); if (!others.length) return;
        const next = others.find(o => { const r = o.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
        if (next ? row.nextElementSibling !== next : row !== others.at(-1)?.nextElementSibling) {
          next ? box.insertBefore(row, next) : others.at(-1).after(row);
          follow(ev);
        }
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        row.classList.remove('dragging'); row.style.transform = ''; document.body.classList.remove('sorting');
        done();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
  });
}
async function memberLink(p) {
  if (p.linkPending && !confirm(`${p.name} a déjà un lien qui n'a pas encore servi. En créer un nouveau ? L'ancien ne fonctionnera plus.`)) return;
  try {
    const r = await api(`groups/${S.gid}/members/${p.id}/link`, { method: 'POST' });
    const mine = p.id === S.st.me.id;
    showLink(mine ? 'Mon lien personnel' : `Lien personnel de ${p.name}`,
      mine ? 'Ouvre ce lien sur ton autre appareil. Il ne sert qu\'une fois.'
           : `Envoie ce lien à ${p.name} (texto, Messenger, courriel…). En l'ouvrant, son appareil sera connecté au groupe « ${S.st.group.name} ». Il ne sert qu'une fois : au besoin, crées-en un nouveau.`,
      linkUrl('lien', r.token));
    await load(S.st.event.id);
    if (S.view === 'organiser') render();
  } catch (e) { fail(e); }
}
// Même règle que le serveur : actifs, avec courriel, jamais connectés.
const notYet = () => S.st.members.filter(p => p.active && p.email && !p.lastSeen && !p.linked);
let memberEditing = null;
function openMember(p) {
  memberEditing = p;
  $('#memberTitle').textContent = p ? `Modifier ${p.full}` : 'Inviter quelqu\'un';
  $('#pName').value = (p?.full || '').replace(/ 🕊️$/, ''); $('#pEmail').value = p?.email || '';
  $('#pAdmin').checked = !!p?.admin; $('#pActive').checked = p ? p.active : true;
  $('#pActiveRow').hidden = !p; $('#pSendRow').hidden = !!p || !S.st.group.canMail; $('#pSend').checked = S.st.group.canMail;
  const dietHere = !!p && !p.email && !p.linked;
  $('#pAvBox').hidden = !p; $('#pAv').innerHTML = p ? avatarEditor('pAvIn', p) : ''; if (p) bindAvatar('pAvIn', p);
  $('#pDietBox').hidden = !dietHere; $('#pDiet').innerHTML = dietHere ? dietEditor('pDietIn', p.diet) : '';
  $('#pPartnerBox').hidden = !p;
  $('#pPartner').innerHTML = p ? `<option value="">Aucun</option>` + S.st.members.filter(q => q.id !== p.id && (q.active || q.id === p.partner)).sort(byName)
    .map(q => `<option value="${h(q.id)}"${q.id === p.partner ? ' selected' : ''}>${h(q.name)}${q.partner && q.partner !== p.id ? ` (conjoint·e de ${h(M(q.partner)?.name.split(' ')[0] || '?')})` : ''}</option>`).join('') : '';
  $('#pParents').innerHTML = dietHere ? personBoxes('pParent', S.st.members.filter(q => q.active && q.id !== p.id && (q.email || q.linked)).sort(byName), new Set(p.parents)) : '';
  $('#pEmailHint').textContent = S.st.group.canMail
    ? 'Avec un courriel, la personne peut se connecter par code et recevoir l\'invitation par courriel. Sans courriel, envoie-lui son lien personnel (🔗).'
    : 'Facultatif : ce groupe n\'envoie pas de courriels. Tu enverras plutôt son lien personnel (🔗).';
  memberDlg.showModal(); $('#pName').focus();
}
$('#memberForm').onsubmit = async e => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const p = memberEditing;
  const body = { name: $('#pName').value, email: $('#pEmail').value.trim(), admin: $('#pAdmin').checked, active: $('#pActive').checked, send: $('#pSend').checked, avatar: p ? readAvatar('pAvIn') : undefined };
  if (p) body.partner = $('#pPartner').value || null;
  if (!$('#pDietBox').hidden) { body.diet = readDiet('pDietIn'); body.parents = $$('input[name=pParent]:checked').map(i => i.value); }
  try {
    if (p) { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body }); toast('Enregistré'); }
    else {
      const r = await api(`groups/${S.gid}/members`, { method: 'POST', body });
      memberDlg.close(); await load(S.st.event.id); render();
      if (r.mailed) toast(`${body.name} est invité, courriel envoyé ✉️`);
      else await memberLink(M(r.id));
      return;
    }
    memberDlg.close(); await load(S.st.event.id);
    if (!S.st.me.manage) location.hash = go('menu'); else render();
  } catch (err) { fail(err); }
};

start(true).catch(() => showLogin());

// A "Fermer" button (data-close) closes its dialog; the shared link selects itself when clicked.
document.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) b.closest('dialog')?.close(); });
$('#linkUrl').onclick = e => e.target.select();

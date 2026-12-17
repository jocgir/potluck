// Printing and TV mode: the whole menu fitted to N pages, and dish labels.
import { $$, fmtDate, h, store, toast } from './dom.ts';
import { cookName, dishTitle, groupByCat, tagIcons, TAGS } from './dishes.ts';
import { cur, M, S, T } from './state.ts';
import { av } from './avatar.ts';
import type { Category, Dish } from '../../shared/api.ts';

export type SheetsKind = 'print' | 'tv';
export type LabelSize = 'grand' | 'moyen' | 'petit' | 'mini' | 'micro';
/** The choices of the print dialog, remembered per kind. */
interface SheetsOptions {
  pages: number;
  orient: 'portrait' | 'paysage';
  what: 'menu' | 'etiquettes';
  size: LabelSize;
  fold: boolean;
}
/** The dialog's form: its radio groups and checkbox by name (TV mode has only `pages`). */
type SheetsForm = HTMLFormElement & { pages: RadioNodeList; what?: RadioNodeList; orient?: RadioNodeList; size?: RadioNodeList; fold?: HTMLInputElement };

// ---------- impression et mode télé : tout le menu ajusté à N pages ----------
// Le menu coule dans une seule grille de colonnes large de N pages ; chaque page en montre sa tranche.
// La taille du texte est cherchée par dichotomie : la plus grande qui fait tout entrer.
export function sheetsDialog(kind: SheetsKind): void {
  const tv = kind === 'tv', o: SheetsOptions = { pages: 1, orient: 'portrait', what: 'menu', size: 'moyen', fold: false, ...store.get<Partial<SheetsOptions>>('sheets:' + kind, {}) };
  const d = document.createElement('dialog');
  const pick = (name: string, list: [string | number, string | number][], cur: string | number) => `<div class="pick">${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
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
  const f = d.querySelector('form') as SheetsForm;
  const sync = () => {
    const w = f.what ? f.what.value : 'menu'; $$('[data-for]', f).forEach(x => x.hidden = x.dataset.for !== w);
    if (f.fold) { const micro = f.size!.value === 'micro'; f.fold.disabled = micro; (f.querySelector('[data-nofold]') as HTMLElement).hidden = !micro; }
  };
  f.onchange = sync; sync();
  d.addEventListener('close', () => {
    const ok = d.returnValue === 'ok';
    const c = { pages: +f.pages.value || 1, orient: f.orient ? f.orient.value : 'portrait', what: f.what ? f.what.value : 'menu', size: f.size ? f.size.value : 'moyen', fold: !!f.fold?.checked && !f.fold.disabled } as SheetsOptions;
    d.remove();
    if (!ok) return;
    store.set('sheets:' + kind, c);
    tv ? tvMode(c.pages) : c.what === 'etiquettes' ? printLabels(c.size, c.fold) : printSheets(c.pages, c.orient);
  });
  d.showModal();
}
// Étiquettes : une carte par plat (dans l'ordre du menu), pointillés pour découper,
// et en chevalet, la même face à l'envers au-dessus du pli. Le texte rapetisse au besoin pour entrer.
export const EMOJI = /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]|\u200D\p{Extended_Pictographic}\uFE0F?)*)+/gu;
export function printLabels(size: LabelSize, fold: boolean): void {
  const [cols, rows, max] = ({ grand: [2, 2, 40], moyen: [2, 3, 30], petit: [2, 5, 20], mini: [3, 6, 15], micro: [3, 8, 12] } as Record<string, [number, number, number]>)[size] || [2, 3, 30];
  const list = groupByCat(cur().dishes).flatMap(g => g.list.map((d): [Category | null, Dish] => [g.c, d]));
  if (!list.length) return toast('Aucun plat à étiqueter pour l\'instant.', true);
  const face = (c: Category | null, d: Dish) => {
    const real = d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase() ? `<div class="lr">${h(d.real_name)}</div>` : '';
    const tags = (d.tags || '').split(',').filter(t => TAGS[t]).map(t => `${TAGS[t][0]} ${h(TAGS[t][1])}`).join(' · ');
    return `<div class="lf">${c ? `<div class="lc">${h(c.emoji || '')} ${h(c.name)}</div>` : ''}<div class="ln">${h(dishTitle(d))}</div>${real}<div class="lb">${T().icon} par ${h(cookName(d))} ${T().icon}</div>${tags ? `<div class="lt">${tags}</div>` : ''}</div>`.replace(EMOJI, '<i class="ej">$&</i>');
  };
  const per = cols * rows, pages: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
  const host = document.createElement('div'); host.id = 'sheets'; document.body.append(host);
  const css = document.createElement('style'); css.textContent = '@page{size:letter portrait;margin:0}'; document.head.append(css);
  host.innerHTML = pages.map(pg => `<div class="sheet lsheet"><div class="lgrid" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)">
    ${pg.map(([c, d]) => `<div class="lab${fold ? ' fold' : ''}">${fold ? `<div class="half flip">${face(c, d)}</div>` : ''}<div class="half">${face(c, d)}</div></div>`).join('')}
  </div></div>`).join('');
  for (const half of $$('.half', host)) {
    const lf = half.firstChild as HTMLElement, cs = getComputedStyle(half);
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
      const ratio = parseFloat(getComputedStyle(e.parentElement as Element).fontSize) / base;
      e.style.fontSize = (Math.round(step * ratio * 100) / 100) + 'px';
    }
  }
  printNow(host, css);
}
// Lance l'impression des feuilles dans un cadre isolé qui ne contient qu'elles : Chrome dessine
// alors un document simple au lieu de toute l'appli (dialogues, animations, en-tête fixe…), ce qui
// faisait parfois échouer son aperçu. Le cadre reste en place tant que la fenêtre d'impression
// est ouverte (Chrome envoie « afterprint » dès l'aperçu dessiné et le redessine au besoin).
export function printNow(host: HTMLElement, css: HTMLStyleElement): void {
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
    const w = fr.contentWindow as Window, d = fr.contentDocument as Document;
    w.addEventListener('afterprint', () => { after = true; if (back) setTimeout(done, 500); });
    const go = () => { w.focus(); w.print(); back = true; if (after) setTimeout(done, 500); };
    // polices chargées et mise en page posée avant d'ouvrir la fenêtre d'impression
    Promise.race([d.fonts?.ready || Promise.resolve(), new Promise(r => setTimeout(r, 3000))])
      .then(() => w.requestAnimationFrame(() => w.requestAnimationFrame(go)));
  };
  fr.srcdoc = html;
  document.body.append(fr);
}
export function sheetFlow(): string {
  const reveal = store.get('reveal', false);
  return groupByCat(cur().dishes).filter(g => g.list.length).map(g => {
    const e = g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : '';
    const dish = (d: Dish) => `<div class="pd"><div class="fn">${h(dishTitle(d))}</div>${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}<div class="by">par ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}</div>${d.note ? `<div class="note">${h(d.note)}</div>` : ''}</div>`;
    const [first, ...rest] = g.list;
    // le titre de catégorie reste collé à son premier plat
    return `<section class="ps"><div class="grp"><h2>${e}${h(g.c ? g.c.name : 'Sans catégorie')}${e}</h2>${dish(first)}</div>${rest.map(dish).join('')}</section>`;
  }).join('') || '<p style="text-align:center">Aucun plat pour l\'instant.</p>';
}
// Construit N feuilles W×H dans host ; renvoie false si même le plus petit texte déborde.
export function buildSheets(host: HTMLElement, W: number, H: number, pages: number, cols: number, o: { head: number; min: number; max: number }): boolean {
  const ev = cur().event, P = Math.round(Math.min(W, H) * .055), g = Math.round(W * .025);
  host.innerHTML = Array.from({ length: pages }, (_, k) => `<div class="sheet" style="width:${W}px;height:${H}px;padding:${P}px;--in:${Math.round(P * .4)}px">
    <div class="ph" style="font-size:${o.head}px"><h1 style="font-size:2.1em">${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      <div class="orn">${T().icon} ${h(T().orn)}<span class="pg"></span> ${T().icon}</div></div>
    <div class="clip"><div class="pf"></div></div></div>`).join('');
  const clips = $$('.clip', host), Wc = clips[0].clientWidth, Hc = clips[0].clientHeight;
  const flow = clips[0].firstChild as HTMLElement;
  Object.assign(flow.style, { width: pages * Wc - g + 'px', height: Hc + 'px', columnCount: String(pages * cols), columnGap: g + 'px', marginLeft: g / 2 + 'px' });
  flow.innerHTML = sheetFlow() + '<div class="end"></div>';
  const end = flow.lastChild as HTMLElement, fits = (px: number) => { flow.style.fontSize = px + 'px'; return end.getBoundingClientRect().left < flow.getBoundingClientRect().right - 2; };
  let lo = o.min, hi = o.max;
  if (fits(hi)) lo = hi;
  else for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; fits(m) ? lo = m : hi = m; }
  const okay = fits(lo);
  // texte déjà au maximum : on retire les pages restées vides
  const used = Math.max(1, Math.min(pages, Math.floor((end.getBoundingClientRect().left - flow.getBoundingClientRect().left) / Wc) + 1));
  $$('.sheet', host).slice(used).forEach(x => x.remove());
  if (used > 1) $$('.pg', host).forEach((x, k) => x.textContent = ` · ${k + 1}/${used}`);
  clips.length = used;
  clips.slice(1).forEach((c, k) => { const f = flow.cloneNode(true) as HTMLElement; f.style.marginLeft = g / 2 - (k + 1) * Wc + 'px'; c.append(f); });
  return okay;
}
export function printSheets(pages: number, orient: SheetsOptions['orient']): void {
  const [W, H] = orient === 'paysage' ? [1056, 816] : [816, 1056]; // lettre à 96 px/po
  const host = document.createElement('div'); host.id = 'sheets'; document.body.append(host);
  const css = document.createElement('style'); css.textContent = `@page{size:letter ${orient === 'paysage' ? 'landscape' : 'portrait'};margin:0}`; document.head.append(css);
  const ok = buildSheets(host, W, H - 4, pages, orient === 'paysage' ? 3 : 2, { head: 15, min: 6, max: 26 });
  if (!ok) toast(`Le menu est long : même en petit, il déborde de ${pages} page${pages > 1 ? 's' : ''}. Essaie une page de plus.`, true);
  printNow(host, css);
}
export function tvMode(pages: number): void {
  const host = document.createElement('div'); host.id = 'tvShow'; document.body.append(host);
  let k = 0, timer: ReturnType<typeof setInterval> | undefined;
  const show = (i: number) => { host.classList.add('ready'); const all = $$('.sheet', host); k = (i + all.length) % all.length; all.forEach((s, j) => s.classList.toggle('on', j === k)); };
  const layout = () => {
    host.classList.remove('ready'); const W = innerWidth, H = innerHeight;
    buildSheets(host, W, H, pages, W >= 1400 ? 3 : W >= 760 ? 2 : 1, { head: Math.round(H / 38), min: 8, max: Math.round(H / 22) });
    show(Math.min(k, $$('.sheet', host).length - 1));
  };
  const next = () => { show(k + 1); };
  let rz: ReturnType<typeof setTimeout> | undefined; const onResize = () => { clearTimeout(rz); rz = setTimeout(layout, 150); };
  const x = document.createElement('button'); x.className = 'btn ghost sm tvExit'; x.textContent = '✕ Quitter le mode télé';
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') exit(); else if (e.key === 'ArrowRight' || e.key === ' ') next(); else if (e.key === 'ArrowLeft') show(k - 1); };
  const fs = () => { if (!document.fullscreenElement) exit(); };
  const exit = () => {
    clearInterval(timer); host.remove(); x.remove(); document.body.classList.remove('tv');
    document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fs); removeEventListener('resize', onResize);
    if (document.fullscreenElement) document.exitFullscreen();
  };
  document.body.classList.add('tv'); layout();
  if (pages > 1) { timer = setInterval(next, 20000); host.onclick = next; }
  x.onclick = exit; document.body.append(x); x.style.zIndex = '61';
  document.addEventListener('keydown', key); addEventListener('resize', onResize);
  document.documentElement.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', fs)).catch(() => {});
}

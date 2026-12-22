// Printing and TV mode: the whole menu fitted to N pages, and dish labels.
import { $$, fmtDate, h, store, toast } from './dom.ts';
import { cookName, dishTitle, groupByCat, tagIcons, TAGS } from './dishes.ts';
import { cur, M, T } from './state.ts';
import { av } from './avatar.ts';
import type { Category, Dish } from '../../shared/api.ts';
import { t, locale } from './i18n.ts';

export type SheetsKind = 'print' | 'tv';
export type LabelSize = 'large' | 'medium' | 'small' | 'mini' | 'micro';
/** The choices of the print dialog, remembered per kind. */
interface SheetsOptions {
  pages: number;
  orient: 'portrait' | 'landscape';
  what: 'menu' | 'labels';
  size: LabelSize;
  fold: boolean;
}
/** The dialog's form: its radio groups and checkbox by name (TV mode has only `pages`). */
type SheetsForm = HTMLFormElement & {
  pages: RadioNodeList;
  what?: RadioNodeList;
  orient?: RadioNodeList;
  size?: RadioNodeList;
  fold?: HTMLInputElement;
};

// The French values that earlier versions remembered in localStorage.
const OLD_VALUES: Record<string, string> = { paysage: 'landscape', etiquettes: 'labels', grand: 'large', moyen: 'medium', petit: 'small' };
const remembered = (kind: SheetsKind): Partial<SheetsOptions> =>
  Object.fromEntries(
    Object.entries(store.get<Record<string, unknown>>('sheets:' + kind, {})).map(([k, v]) => [
      k,
      typeof v === 'string' ? OLD_VALUES[v] || v : v,
    ]),
  );

// ---------- printing and TV mode: the whole menu fitted to N pages ----------
// The menu flows in one grid of columns N pages wide; each page shows its slice.
// The text size is found by bisection: the largest that makes everything fit.
export function sheetsDialog(kind: SheetsKind): void {
  const tv = kind === 'tv',
    o: SheetsOptions = { pages: 1, orient: 'portrait', what: 'menu', size: 'medium', fold: false, ...remembered(kind) };
  const d = document.createElement('dialog');
  const pick = (name: string, list: [string | number, string | number][], cur: string | number) =>
    `<div class="pick">${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  d.innerHTML = `<form method="dialog" class="in">
    <h2 class="m-0 mb-6">${tv ? t('print.tv') : t('print.print')}</h2>
    ${
      tv
        ? ''
        : `<label class="f">${t('print.what')}</label>${pick(
            'what',
            [
              ['menu', t('print.menu')],
              ['labels', t('print.labels')],
            ],
            o.what,
          )}`
    }
    <div data-for="menu">
      <p class="small muted m-0${tv ? '' : ' mt-10'}">${t(tv ? 'print.fitsScreens' : 'print.fitsPages')}</p>
      <label class="f">${t(tv ? 'print.countScreens' : 'print.countPages')}</label>${pick(
        'pages',
        [1, 2, 3, 4].map(n => [n, n]),
        o.pages,
      )}
      ${
        tv
          ? `<p class="small muted m-0 mt-10">${t('print.tvHint')}</p>`
          : `<label class="f">${t('print.orientation')}</label>${pick(
              'orient',
              [
                ['portrait', t('print.portrait')],
                ['landscape', t('print.landscape')],
              ],
              o.orient,
            )}`
      }
    </div>
    ${
      tv
        ? ''
        : `<div data-for="labels">
      <p class="small muted m-0 mt-10">${t('print.labelsHint')}</p>
      <label class="f">${t('print.size')}</label>${pick(
        'size',
        (['large', 'medium', 'small', 'mini', 'micro'] as const).map(k => [k, t(`print.sizes.${k}`)]),
        o.size,
      )}
      <label class="row gap-8 w700 pointer mt-12"><input type="checkbox" name="fold"${o.fold ? ' checked' : ''}> ${t('print.fold')}</label>
      <p class="small muted m-0 mt-6" data-nofold>${t('print.noFold')}</p>
    </div>
    <p class="small muted m-0 mt-10">${t('print.letter')}</p>`
    }
    <div class="row mt-18"><button class="btn" value="ok">${tv ? t('print.show') : t('print.print')}</button><button class="btn ghost" value="" formnovalidate>${t('common.cancel')}</button></div>
  </form>`;
  document.body.append(d);
  const f = d.querySelector('form') as SheetsForm;
  const sync = () => {
    const w = f.what ? f.what.value : 'menu';
    $$('[data-for]', f).forEach(x => (x.hidden = x.dataset.for !== w));
    if (f.fold) {
      const micro = f.size!.value === 'micro';
      f.fold.disabled = micro;
      (f.querySelector('[data-nofold]') as HTMLElement).hidden = !micro;
    }
  };
  f.onchange = sync;
  sync();
  d.addEventListener('close', () => {
    const ok = d.returnValue === 'ok';
    const c = {
      pages: +f.pages.value || 1,
      orient: f.orient ? f.orient.value : 'portrait',
      what: f.what ? f.what.value : 'menu',
      size: f.size ? f.size.value : 'medium',
      fold: !!f.fold?.checked && !f.fold.disabled,
    } as SheetsOptions;
    d.remove();
    if (!ok) return;
    store.set('sheets:' + kind, c);
    tv ? tvMode(c.pages) : c.what === 'labels' ? printLabels(c.size, c.fold) : printSheets(c.pages, c.orient);
  });
  d.showModal();
}
// Labels: one card per dish (in the menu's order), dotted lines to cut along,
// and when folded, the same face upside down above the fold. The text shrinks as needed to fit.
export const EMOJI =
  /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]|\u200D\p{Extended_Pictographic}\uFE0F?)*)+/gu;
export function printLabels(size: LabelSize, fold: boolean): void {
  const [cols, rows, max] = (
    { large: [2, 2, 40], medium: [2, 3, 30], small: [2, 5, 20], mini: [3, 6, 15], micro: [3, 8, 12] } as Record<
      string,
      [number, number, number]
    >
  )[size] || [2, 3, 30];
  const list = groupByCat(cur().dishes).flatMap(g => g.list.map((d): [Category | null, Dish] => [g.c, d]));
  if (!list.length) {
    toast(t('print.noDishToLabel'), true);
    return;
  }
  const face = (c: Category | null, d: Dish) => {
    const real =
      d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase()
        ? `<div class="lr">${h(d.real_name)}</div>`
        : '';
    const tags = (d.tags || '')
      .split(',')
      .filter(t => TAGS[t])
      .map(t => `${TAGS[t][0]} ${h(TAGS[t][1])}`)
      .join(' · ');
    return `<div class="lf">${c ? `<div class="lc">${h(c.emoji || '')} ${h(c.name)}</div>` : ''}<div class="ln">${h(dishTitle(d))}</div>${real}<div class="lb">${T().icon} ${t('dish.by')} ${h(cookName(d))} ${T().icon}</div>${tags ? `<div class="lt">${tags}</div>` : ''}</div>`.replace(
      EMOJI,
      '<i class="ej">$&</i>',
    );
  };
  const per = cols * rows,
    pages: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
  const host = document.createElement('div');
  host.id = 'sheets';
  document.body.append(host);
  const css = document.createElement('style');
  css.textContent = '@page{size:letter portrait;margin:0}';
  document.head.append(css);
  host.innerHTML = pages
    .map(
      pg => `<div class="sheet lsheet"><div class="lgrid" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)">
    ${pg.map(([c, d]) => `<div class="lab${fold ? ' fold' : ''}">${fold ? `<div class="half flip">${face(c, d)}</div>` : ''}<div class="half">${face(c, d)}</div></div>`).join('')}
  </div></div>`,
    )
    .join('');
  for (const half of $$('.half', host)) {
    const lf = half.firstChild as HTMLElement,
      cs = getComputedStyle(half);
    const room = half.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let fs = fold ? max * 0.8 : max;
    lf.style.fontSize = fs + 'px';
    while (fs > 6 && (lf.offsetHeight > room || lf.scrollWidth > lf.clientWidth + 1)) {
      fs *= 0.93;
      lf.style.fontSize = fs + 'px';
    }
  }
  // Chrome crashes while generating the print when the same emojis are drawn at too many different
  // sizes (one per label). So they are brought down to three steps at most (the smallest text, the
  // largest and the middle): each label takes the step just under its size, so nothing overflows.
  const lfs = $$('.lf', host),
    sizes = lfs.map(x => parseFloat(x.style.fontSize));
  const lo = Math.min(...sizes),
    hi = Math.max(...sizes),
    steps = [hi, Math.sqrt(lo * hi), lo];
  for (const lf of lfs) {
    const base = parseFloat(lf.style.fontSize),
      step = steps.find(v => v <= base + 0.01) || lo;
    for (const e of $$('.ej', lf)) {
      const ratio = parseFloat(getComputedStyle(e.parentElement as Element).fontSize) / base;
      e.style.fontSize = Math.round(step * ratio * 100) / 100 + 'px';
    }
  }
  printNow(host, css);
}
// Prints the sheets from an isolated frame that holds only them: Chrome then draws a simple document
// instead of the whole app (dialogs, animations, fixed header…), which sometimes made its preview fail.
// The frame stays while the print window is open (Chrome sends "afterprint" as soon as the preview is
// drawn, and draws it again when needed).
export function printNow(host: HTMLElement, css: HTMLStyleElement): void {
  const styles = $$('link[rel=stylesheet],style')
    .map(x => x.outerHTML)
    .join('');
  const html =
    `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8"><title>${h(document.title)}</title>${styles}</head>` +
    `<body data-theme="${h(document.body.dataset.theme || '')}" class="printing">${host.outerHTML}</body></html>`;
  host.remove();
  css.remove();
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true');
  fr.tabIndex = -1;
  fr.style.cssText = 'position:fixed;left:-20000px;top:0;width:816px;height:1056px;border:0';
  let back = false,
    after = false,
    gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    fr.remove();
  };
  fr.onload = () => {
    const w = fr.contentWindow as Window,
      d = fr.contentDocument as Document;
    w.addEventListener('afterprint', () => {
      after = true;
      if (back) setTimeout(done, 500);
    });
    const go = () => {
      w.focus();
      w.print();
      back = true;
      if (after) setTimeout(done, 500);
    };
    // fonts loaded and layout settled before opening the print window
    void Promise.race([d.fonts?.ready || Promise.resolve(), new Promise(r => setTimeout(r, 3000))]).then(() =>
      w.requestAnimationFrame(() => w.requestAnimationFrame(go)),
    );
  };
  fr.srcdoc = html;
  document.body.append(fr);
}
export function sheetFlow(): string {
  const reveal = store.get('reveal', false);
  return (
    groupByCat(cur().dishes)
      .filter(g => g.list.length)
      .map(g => {
        const e = g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : '';
        const dish = (d: Dish) =>
          `<div class="pd"><div class="fn">${h(dishTitle(d))}</div>${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}<div class="by">${t('dish.by')} ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}</div>${d.note ? `<div class="note">${h(d.note)}</div>` : ''}</div>`;
        const [first, ...rest] = g.list;
        // the category title sticks to its first dish
        return `<section class="ps"><div class="grp"><h2>${e}${h(g.c ? g.c.name : t('dish.noCategory'))}${e}</h2>${dish(first)}</div>${rest.map(dish).join('')}</section>`;
      })
      .join('') || `<p style="text-align:center">${t('print.noDishYet')}</p>`
  );
}
// Builds N sheets of W×H in host; returns false if even the smallest text overflows.
export function buildSheets(
  host: HTMLElement,
  W: number,
  H: number,
  pages: number,
  cols: number,
  o: { head: number; min: number; max: number },
): boolean {
  const ev = cur().event,
    P = Math.round(Math.min(W, H) * 0.055),
    g = Math.round(W * 0.025);
  host.innerHTML = Array.from(
    { length: pages },
    (_, k) => `<div class="sheet" style="width:${W}px;height:${H}px;padding:${P}px;--in:${Math.round(P * 0.4)}px">
    <div class="ph" style="font-size:${o.head}px"><h1 style="font-size:2.1em">${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      <div class="orn">${T().icon} ${h(T().orn)}<span class="pg"></span> ${T().icon}</div></div>
    <div class="clip"><div class="pf"></div></div></div>`,
  ).join('');
  const clips = $$('.clip', host),
    Wc = clips[0].clientWidth,
    Hc = clips[0].clientHeight;
  const flow = clips[0].firstChild as HTMLElement;
  Object.assign(flow.style, {
    width: pages * Wc - g + 'px',
    height: Hc + 'px',
    columnCount: String(pages * cols),
    columnGap: g + 'px',
    marginLeft: g / 2 + 'px',
  });
  flow.innerHTML = sheetFlow() + '<div class="end"></div>';
  const end = flow.lastChild as HTMLElement,
    fits = (px: number) => {
      flow.style.fontSize = px + 'px';
      return end.getBoundingClientRect().left < flow.getBoundingClientRect().right - 2;
    };
  let lo = o.min,
    hi = o.max;
  if (fits(hi)) lo = hi;
  else
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      fits(m) ? (lo = m) : (hi = m);
    }
  const okay = fits(lo);
  // text already at its largest: remove the pages left empty
  const used = Math.max(1, Math.min(pages, Math.floor((end.getBoundingClientRect().left - flow.getBoundingClientRect().left) / Wc) + 1));
  $$('.sheet', host)
    .slice(used)
    .forEach(x => x.remove());
  if (used > 1) $$('.pg', host).forEach((x, k) => (x.textContent = ` · ${k + 1}/${used}`));
  clips.length = used;
  clips.slice(1).forEach((c, k) => {
    const f = flow.cloneNode(true) as HTMLElement;
    f.style.marginLeft = g / 2 - (k + 1) * Wc + 'px';
    c.append(f);
  });
  return okay;
}
export function printSheets(pages: number, orient: SheetsOptions['orient']): void {
  const [W, H] = orient === 'landscape' ? [1056, 816] : [816, 1056]; // letter at 96 px/in
  const host = document.createElement('div');
  host.id = 'sheets';
  document.body.append(host);
  const css = document.createElement('style');
  css.textContent = `@page{size:letter ${orient};margin:0}`;
  document.head.append(css);
  const ok = buildSheets(host, W, H - 4, pages, orient === 'landscape' ? 3 : 2, { head: 15, min: 6, max: 26 });
  if (!ok) toast(t('print.tooLong', { pages }), true);
  printNow(host, css);
}
export function tvMode(pages: number): void {
  const host = document.createElement('div');
  host.id = 'tvShow';
  document.body.append(host);
  let k = 0,
    timer: ReturnType<typeof setInterval> | undefined;
  const show = (i: number) => {
    host.classList.add('ready');
    const all = $$('.sheet', host);
    k = (i + all.length) % all.length;
    all.forEach((s, j) => s.classList.toggle('on', j === k));
  };
  const layout = () => {
    host.classList.remove('ready');
    const W = innerWidth,
      H = innerHeight;
    buildSheets(host, W, H, pages, W >= 1400 ? 3 : W >= 760 ? 2 : 1, { head: Math.round(H / 38), min: 8, max: Math.round(H / 22) });
    show(Math.min(k, $$('.sheet', host).length - 1));
  };
  const next = () => {
    show(k + 1);
  };
  let rz: ReturnType<typeof setTimeout> | undefined;
  const onResize = () => {
    clearTimeout(rz);
    rz = setTimeout(layout, 150);
  };
  const x = document.createElement('button');
  x.className = 'btn ghost sm tvExit';
  x.textContent = t('print.exitTv');
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') exit();
    else if (e.key === 'ArrowRight' || e.key === ' ') next();
    else if (e.key === 'ArrowLeft') show(k - 1);
  };
  const fs = () => {
    if (!document.fullscreenElement) exit();
  };
  const exit = () => {
    clearInterval(timer);
    host.remove();
    x.remove();
    document.body.classList.remove('tv');
    document.removeEventListener('keydown', key);
    document.removeEventListener('fullscreenchange', fs);
    removeEventListener('resize', onResize);
    if (document.fullscreenElement) document.exitFullscreen();
  };
  document.body.classList.add('tv');
  layout();
  if (pages > 1) {
    timer = setInterval(next, 20000);
    host.onclick = next;
  }
  x.onclick = exit;
  document.body.append(x);
  x.style.zIndex = '61';
  document.addEventListener('keydown', key);
  addEventListener('resize', onResize);
  document.documentElement
    .requestFullscreen?.()
    .then(() => document.addEventListener('fullscreenchange', fs))
    .catch(() => {});
}

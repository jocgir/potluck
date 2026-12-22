// Fancy dish names ("Inspire me"): a small offline generator. The menu already shows what the
// dish really is, so the fancy name only hints at it: a form ("Lingots", "Élixir"), an image
// taken from its ingredients ("couleur caramel", "du grand large") and a scene from the theme.
// The dish name itself is never repeated.
// The shapes borrow the tics of AI-written menus on purpose: rule of three, em dash,
// "ou l'art de…", "Quand X rencontre Y", musical openers.
//
// Nothing here is in a language: the words are locales/fancy/<lang>.json (FancyWords) and the shapes are the
// fancy.* messages of the UI catalogs (locales/ui/<lang>.json), given as `say`. Images and scenes never agree
// with anything; only singular forms go where a verb or an adjective would have to agree (theme templates).
// Dishes are recognized from what they are called, in French or English (and a few words of other languages).

export type Rng = () => number;
type Kind = 'dessert' | 'drink' | 'dish';
/** The words of a motif in one language. */
export interface MotifWords {
  forms?: string[]; // when the motif says what shape the dish has (singular)
  pluralForms?: string[]; // the same, plural: never put before a verb or an adjective
  images: string[]; // invariable phrases: "couleur caramel", "from the open sea"
  nouns: string[]; // abstract nouns, for the rule of three
  meet: string[]; // "Quand <meet> rencontre …"
  colors?: string[]; // "Sonate en <colors>"
  secret?: string; // "Le secret le mieux gardé <secret>"
}
/** A language's words (locales/fancy/<lang>.json). */
export interface FancyWords {
  /** Whether a form is lowercased inside a name (not in German, Chinese or Japanese). */
  lowercaseForms: boolean;
  /** A leading article to strip from nouns in the rule of three (a regex, or ''). */
  articles: string;
  /** The words an alcohol-free drink must not get (a regex). */
  tipsy: string;
  motifs: Record<string, MotifWords>;
  forms: Record<Kind, string[]>;
  plain: { images: string[]; nouns: string[]; meet: string[] };
  partners: string[];
  openers: string[];
  titles: string[];
  art: Record<Kind, string[]>;
  scenes: Record<string, string[]>;
}
/** The shapes of a name: the fancy.<shape> messages of the UI catalogs. */
export type FancyShape = 'scene' | 'art' | 'title' | 'three' | 'meets' | 'threeScene' | 'colors' | 'secret';
export interface FancyOptions {
  words: FancyWords;
  /** Formats a shape (fancy.<shape>) with its parts. */
  say: (shape: FancyShape, parts: Record<string, string>) => string;
  /** Joins three nouns: "a, b and c" (Intl.ListFormat). */
  list: (items: string[]) => string;
  category?: { name: string; emoji?: string | null } | null;
  theme?: string; // theme key: neutre, noel, automne, ete, printemps, halloween, fete
  sparkle?: string[]; // theme emojis for decoration
  themeTemplates?: ((x: string) => string)[]; // the theme's own templates, given a singular form
  rng?: Rng;
}

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// What can be recognized in a dish (name + category, without accents), and its emoji.
const MOTIFS: { id: string; re: RegExp; emoji: string }[] = [
  { id: 'caramel', emoji: '🍁', re: /sucre a la creme|fudge|tire|caramel|toffee|maple fudge/ },
  { id: 'maple', emoji: '🍯', re: /erable|miel|sucre|maple|honey|sugar/ },
  { id: 'chocolate', emoji: '🍫', re: /chocolat|cacao|brownie|ganache|chocolate|cocoa/ },
  { id: 'flan', emoji: '🍮', re: /flan|pouding|souffle|pudding|custard/ },
  { id: 'cream', emoji: '🥛', re: /creme|beurre|lait\b|mascarpone|cream|butter|milk\b/ },
  { id: 'cheese', emoji: '🧀', re: /fromage|brie|cheddar|raclette|camembert|chevre|feta|cheese|goat/ },
  {
    id: 'seafood',
    emoji: '🦐',
    re: /crevette|homard|saumon|poisson|fruits de mer|petoncle|crabe|thon|moule|huitre|ceviche|shrimp|lobster|salmon|fish|seafood|scallop|crab|tuna|mussel|oyster/,
  },
  {
    id: 'drink',
    emoji: '🍹',
    re: /punch|cocktail|vin\b|biere|sangria|mousseux|champagne|spritz|mimosa|lait de poule|limonade|boisson|wine\b|beer|sparkling|eggnog|lemonade|drink/,
  },
  { id: 'pie', emoji: '🥧', re: /tarte|galette|quiche|pie\b|tart\b/ },
  { id: 'cake', emoji: '🍰', re: /gateau|buche|cake|cheesecake|log\b/ },
  { id: 'cookie', emoji: '🍪', re: /biscuit|carre|bouchee|beigne|muffin|cupcake|macaron|truffe|cookie|square|bite|donut|doughnut|truffle/ },
  { id: 'dip', emoji: '🥣', re: /trempette|dip|hoummos|houmous|tartinade|guacamole|pate\b|mousse|hummus|spread/ },
  { id: 'verrine', emoji: '🥂', re: /verrine|parfait/ },
  { id: 'salad', emoji: '🥗', re: /salade|crudite|chou\b|betterave|salad|slaw|cabbage|beet/ },
  { id: 'squash', emoji: '🥕', re: /carotte|courge|citrouille|patate douce|carrot|squash|pumpkin|sweet potato/ },
  { id: 'soup', emoji: '🍲', re: /soupe|potage|veloute|chaudree|soup|chowder|bisque/ },
  {
    id: 'fruit',
    emoji: '🍓',
    re: /pomme|fraise|bleuet|canneberge|fruit|citron|orange|ananas|mangue|framboise|cerise|poire|apple|strawberr|blueberr|cranberr|lemon|pineapple|mango|raspberr|cherr|pear/,
  },
  { id: 'avocado', emoji: '🥑', re: /avocat|guacamole|avocado/ },
  { id: 'bread', emoji: '🥟', re: /pain|brioche|baguette|focaccia|baozi|bao|feuillete|croissant|dumpling|pierogi|empanada|bread|bun/ },
  {
    id: 'meat',
    emoji: '🍖',
    re: /tourtiere|porc|boeuf|jambon|poulet|dinde|viande|cipaille|ragout|boulette|cretons|pate chinois|lasagne|meat pie|pork|beef|ham|chicken|turkey|meat|stew|meatball|shepherd/,
  },
  { id: 'spice', emoji: '🌶️', re: /epice|chili|piment|cari|curry|harissa|sriracha|cumin|spic|pepper/ },
  { id: 'mushroom', emoji: '🍄', re: /crevette|shiitake|champignon|mushroom/ },
];
const kindOf = (all: string): Kind =>
  /dessert|sucr|gateau|tarte|biscuit|sucre a la creme|fudge|buche|brownie|carre|sweet|cake|pie\b|cookie|square/.test(all)
    ? 'dessert'
    : /boisson|bar\b|punch|cocktail|vin\b|biere|sangria|mousseux|limonade|drink|wine\b|beer|lemonade/.test(all)
      ? 'drink'
      : 'dish';
/** A drink without alcohol, whatever the language it is written in. */
const SOBER = /sans alcool|alcohol-free|non-alcoholic|no alcohol|virgin|sin alcohol|sem alcool|alkoholfrei|analcolic|无酒精|ノンアルコール/;

const pickWith =
  (rng: Rng) =>
  <T>(a: readonly T[]): T =>
    a[Math.floor(rng() * a.length) % a.length];

// One fancy name that hints at the dish without naming it.
export function fancyName(real: string, o: FancyOptions): string {
  const rng = o.rng || Math.random,
    pick = pickWith(rng),
    W = o.words;
  const all = fold(`${real} ${o.category?.name || ''}`);
  const found = MOTIFS.filter(m => m.re.test(all)),
    motifs = found.map(m => W.motifs[m.id]);
  const kind = kindOf(all);
  const lower = (s: string): string => (W.lowercaseForms ? s.toLowerCase() : s);
  const singular = motifs.flatMap(m => m.forms || []);
  const formPool = [...singular, ...motifs.flatMap(m => m.pluralForms || [])];
  const forms = formPool.length ? formPool : W.forms[kind];
  // Without alcohol: no tipsiness and no moderation.
  const tipsy = new RegExp(W.tipsy || '$^', 'i'),
    sober = (x: string): boolean => !(SOBER.test(all) && tipsy.test(x));
  const images = (motifs.length ? motifs.flatMap(m => m.images) : W.plain.images).filter(sober);
  const nouns = [...new Set(motifs.length ? motifs.flatMap(m => m.nouns) : W.plain.nouns)].filter(sober);
  const meets = (motifs.length ? motifs.flatMap(m => m.meet) : W.plain.meet).filter(sober);
  const colors = motifs.flatMap(m => m.colors || []);
  const secrets = motifs.flatMap(m => (m.secret ? [m.secret] : []));
  const scenes = W.scenes[o.theme || 'neutre'] || W.scenes.neutre;
  const bare = (s: string): string => (W.articles ? s.replace(new RegExp(W.articles), '') : s);
  const form = (): string => pick(forms),
    image = (): string => pick(images),
    scene = (): string => pick(scenes);
  const three = (): string => {
    const pool = [...nouns, ...W.plain.nouns.filter(n => !nouns.includes(n))];
    const out: string[] = [];
    while (out.length < 3) {
      const n = bare(pick(pool));
      if (!out.includes(n)) out.push(n);
    }
    return o.list(out);
  };
  const shapes: (() => string)[] = [
    () => o.say('scene', { form: form(), image: image(), scene: scene() }),
    () => o.say('art', { form: form(), image: image(), art: pick(W.art[kind]) }),
    () => o.say('title', { title: pick(W.titles), form: lower(form()), image: image() }),
    () => o.say('three', { form: form(), image: image(), three: three() }),
    () => o.say('meets', { a: pick(meets), b: pick(W.partners.filter(p => !meets.includes(p))), scene: scene() }),
    () => o.say('threeScene', { three: three(), scene: scene() }),
    ...(colors.length ? [() => o.say('colors', { opener: pick(W.openers), colors: pick(colors), scene: scene() })] : []),
    ...(secrets.length ? [() => o.say('secret', { secret: pick(secrets) })] : []),
    ...(o.themeTemplates || []).map(t => () => t(lower(pick(singular.length ? singular : W.forms[kind])))),
  ];
  const lead = o.category?.emoji || found[0]?.emoji || (o.sparkle?.length ? pick(o.sparkle) : '✨');
  const tail = o.sparkle?.length ? pick(o.sparkle) : '✨';
  return `${lead} ${cap(pick(shapes)())} ${tail}`;
}

// Several different names, none already shown in this session (seen is updated).
export function fancyNames(real: string, n: number, seen: Set<string>, o: FancyOptions): string[] {
  const out: string[] = [];
  for (let tries = 0; out.length < n && tries < 80; tries++) {
    const s = fancyName(real, o);
    if (seen.has(s) || out.includes(s)) continue;
    out.push(s);
    seen.add(s);
  }
  return out;
}

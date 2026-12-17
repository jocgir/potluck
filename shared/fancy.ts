// Fancy dish names ("Inspire-moi"): a small offline generator that combines sentence shapes,
// words picked from the dish itself (ingredients, category) and the meal's theme.
// The shapes borrow the tics of AI-written menus on purpose: rule of three, em dash,
// "ou l'art de…", "Quand X rencontre Y", musical metaphors.
// French grammar: the dish name is only used where no word has to agree with it.

export type Rng = () => number;
export interface FancyOptions {
  category?: { name: string; emoji?: string | null } | null;
  theme?: string;                          // meal theme key: neutre, noel, automne, ete, printemps, halloween, fete
  sparkle?: string[];                      // theme emojis for decoration
  themeTemplates?: ((x: string) => string)[]; // the theme's own hand-written templates
  rng?: Rng;
}

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const de = (x: string): string => /^[aeiouyhàâéèêëîïôöùûü]/i.test(x) ? `d'${x}` : `de ${x}`;
const bare = (s: string): string => s.replace(/^(la |le |les |l')/, '');

// What the dish is, in short: "Sylvie: sucre à la crème, bouchées…" → "sucre à la crème".
export function shorten(real: string): string {
  return real.trim().replace(/\s+/g, ' ')
    .replace(/^[^:]{1,24}:\s*/, '')
    .split(/[,;(]| servie?s?\b| accompagnée?s?\b| avec\b| et son\b| et sa\b/i)[0]
    .trim().toLowerCase();
}

// Ingredients and kinds of dishes: an emoji, three abstract nouns (with article), and what it can "meet".
interface Motif { re: RegExp; emoji: string; nouns: string[]; meet: string[] }
const MOTIFS: Motif[] = [
  { re: /chocolat|cacao|brownie|ganache/, emoji: '🍫', nouns: ["l'intensité", 'le velours', 'la gourmandise', "l'audace"], meet: ['le cacao'] },
  { re: /erable|tire|sucre|caramel|fudge|miel/, emoji: '🍁', nouns: ['la douceur', 'la nostalgie', 'la tendresse', 'le réconfort'], meet: ["l'érable", 'le caramel'] },
  { re: /creme|beurre|lait\b|mascarpone/, emoji: '🥛', nouns: ["l'onctuosité", 'le velours', 'la douceur'], meet: ['la crème'] },
  { re: /fromage|brie|cheddar|raclette|camembert|chevre|feta/, emoji: '🧀', nouns: ['le caractère', 'le terroir', 'la générosité'], meet: ['le terroir'] },
  { re: /crevette|homard|saumon|poisson|fruits de mer|petoncle|crabe|thon|moule|huitre|ceviche/, emoji: '🦐', nouns: ['la fraîcheur', "l'iode", 'les embruns'], meet: ["l'océan", 'la marée'] },
  { re: /punch|cocktail|vin\b|biere|sangria|mousseux|champagne|alcool|spritz|mimosa|lait de poule/, emoji: '🍹', nouns: ['la pétillance', "l'ivresse", 'la fraîcheur', 'la fête'], meet: ["l'effervescence", "l'ivresse"] },
  { re: /tarte|gateau|biscuit|galette|beigne|buche|carre|muffin|cupcake|pouding|crumble|croustade/, emoji: '🥧', nouns: ['la gourmandise', 'le croustillant', 'le réconfort'], meet: ['la gourmandise'] },
  { re: /carotte|legume|salade|crudite|chou|betterave|courge|patate|pomme de terre|haricot/, emoji: '🥕', nouns: ['le croquant', 'la fraîcheur', 'la couleur'], meet: ['le potager', 'le jardin'] },
  { re: /pomme|fraise|bleuet|canneberge|fruit|citron|orange|ananas|mangue|avocat|framboise|cerise|poire/, emoji: '🍓', nouns: ['la fraîcheur', "l'éclat", 'la vitalité'], meet: ['le verger'] },
  { re: /pain|brioche|baguette|focaccia|baozi|bao|pate|feuillete|croissant/, emoji: '🥖', nouns: ['la chaleur', 'le moelleux', 'le croustillant'], meet: ['le fournil'] },
  { re: /tourtiere|porc|boeuf|jambon|poulet|dinde|viande|cipaille|ragout|boulette|cretons|pate chinois/, emoji: '🍖', nouns: ['le réconfort', 'la tradition', 'la générosité'], meet: ['la tradition'] },
  { re: /epice|chili|piment|cari|curry|harissa|sriracha|cumin/, emoji: '🌶️', nouns: ["l'audace", 'la chaleur', 'le caractère'], meet: ["l'audace"] },
  { re: /trempette|dip|hoummos|houmous|tartinade|guacamole|verrine|bouchee|canape/, emoji: '🥢', nouns: ["l'élégance", 'le partage', 'la convivialité'], meet: ['le partage'] }
];
const PLAIN: Pick<Motif, 'nouns' | 'meet'> = { nouns: ["l'élégance", "l'audace", "l'émotion", 'la gourmandise', 'le raffinement', 'la générosité'], meet: ['la gourmandise', "l'élégance"] };
const PARTNERS = ['la tendresse', "l'audace", "l'élégance", 'la fête', 'la tradition', 'la poésie', 'la nostalgie'];

type Kind = 'dessert' | 'drink' | 'dish';
const kindOf = (all: string): Kind =>
  /dessert|sucr|gateau|tarte|biscuit|sucre a la creme|fudge|buche|brownie/.test(all) ? 'dessert'
  : /boisson|bar\b|punch|cocktail|vin\b|biere|sangria|mousseux/.test(all) ? 'drink' : 'dish';

// "Symphonie [délicate] de …": the adjective agrees with the opener, never with the dish.
const OPENERS: [string, string][] = [
  ['Symphonie', 'délicate'], ['Ode', 'gourmande'], ['Écrin', 'précieux'], ['Ballade', 'tendre'], ['Sonate', 'automnale'],
  ['Rhapsodie', 'festive'], ['Valse', 'lente'], ['Murmure', 'gourmand'], ['Poème', 'comestible'], ['Rêverie', 'dorée'],
  ['Fantaisie', 'givrée'], ['Variation', 'audacieuse'], ['Caresse', 'veloutée'], ['Odyssée', 'sensorielle'],
  ['Prélude', 'gourmand'], ['Sérénade', 'nocturne'], ['Chronique', 'savoureuse'], ['Mosaïque', 'éclatante']
];
const TITLES = ['Instant suspendu', 'Pure poésie', 'Émotion gourmande', 'Moment de grâce', 'Promesse tenue', 'Signature de la maison', 'Rêverie dorée', 'Hommage gourmand', 'Grand cru de la tablée'];
const VERSIONS = ['version revisitée', 'version sublimée', 'version haute couture', 'grand cru', 'édition prestige', 'édition gala', 'édition collector', 'cuvée spéciale'];
const TAILS = ['tout simplement', 'sans fausse modestie', "avec une pointe d'insolence", 'pour les grandes occasions', 'comme au premier jour', 'dans le plus grand secret'];
const ART: Record<Kind, string[]> = {
  dessert: ['fondre sous la langue', 'faire fondre les cœurs', 'réconcilier les gourmands', 'justifier une deuxième portion'],
  drink: ['délier les langues', 'faire trinquer les cousins', 'rafraîchir les esprits', 'lancer la fête'],
  dish: ['ravir les papilles', 'faire jaser la tablée', 'voler la vedette', 'réunir la famille']
};
const STATEMENTS = ["une déclaration d'amour en bouchées", 'un hommage à grand-maman', 'une histoire de famille', 'un classique qui ne se démode pas', 'la recette qui fait taire la tablée'];
const SCENES: Record<string, string[]> = {
  neutre: ['à la lueur des chandelles', 'pour les palais les plus exigeants', 'dans un écrin de raffinement', 'comme au premier jour'],
  noel: ['sous les aurores boréales', 'au son des grelots', 'à la lueur du sapin', 'avant les douze coups de minuit', 'dans le traîneau du père Noël', 'sous une neige de décembre', 'au coin du feu'],
  automne: ['au fond des bois en octobre', "à l'ombre des érables rouges", 'au temps des sucres', 'sous une pluie de feuilles dorées'],
  ete: ['au bord du lac', 'sous le soleil de juillet', "à l'heure de l'apéro sur la terrasse", 'entre deux baignades'],
  printemps: ['au réveil du jardin', 'à la fonte des neiges', 'sous les pommiers en fleurs'],
  halloween: ['à minuit pile', 'sous la pleine lune', 'au fond du chaudron', 'dans le grenier hanté'],
  fete: ['entre deux confettis', 'au moment de souffler les bougies', 'sous une pluie de serpentins']
};

const pickWith = (rng: Rng) => <T>(a: T[]): T => a[Math.floor(rng() * a.length) % a.length];

// One fancy name for a dish.
export function fancyName(real: string, o: FancyOptions = {}): string {
  const rng = o.rng || Math.random, pick = pickWith(rng);
  const all = fold(`${real} ${o.category?.name || ''}`);
  const x = shorten(real) || (o.category ? `délice du rayon ${o.category.name.toLowerCase()}` : 'délice mystère');
  const X = cap(x);
  const motifs = MOTIFS.filter(m => m.re.test(all));
  const nouns = [...new Set(motifs.length ? motifs.flatMap(m => m.nouns) : PLAIN.nouns)];
  const meets = motifs.length ? motifs.flatMap(m => m.meet) : PLAIN.meet;
  const kind = kindOf(all);
  const scenes = [...(SCENES[o.theme || 'neutre'] || SCENES.neutre), ...(o.theme && o.theme !== 'neutre' ? [] : TAILS.slice(0, 2))];
  const three = (): string => {
    const pool = [...nouns, ...PLAIN.nouns.filter(n => !nouns.includes(n))];
    const out: string[] = [];
    while (out.length < 3) { const n = bare(pick(pool)); if (!out.includes(n)) out.push(n); }
    return `${out[0]}, ${out[1]} et ${out[2]}`;
  };
  const opener = (): string => { const [n, a] = pick(OPENERS); return rng() < 0.5 ? `${n} ${a}` : n; };
  const shapes: (() => string)[] = [
    () => `${opener()} ${de(x)} ${pick(scenes)}`,
    () => `${X}, ou l'art délicat de ${pick(ART[kind])}`,
    () => `${X} : ${three()}`,
    () => `${pick(TITLES)} — ${x} ${pick(scenes)}`,
    () => `Quand ${pick(meets)} rencontre ${pick(PARTNERS.filter(p => !meets.includes(p)))} : ${x}`,
    () => `Voyage sensoriel en pays ${de(x)}`,
    () => `${X}, ${pick(VERSIONS)}`,
    () => `${X} ${pick(scenes)}, ${pick(TAILS)}`,
    () => `${X} : ${pick(STATEMENTS)}`,
    ...(o.themeTemplates || []).map(t => () => t(x))
  ];
  const lead = o.category?.emoji || motifs[0]?.emoji || (o.sparkle?.length ? pick(o.sparkle) : '✨');
  const tail = o.sparkle?.length ? pick(o.sparkle) : '✨';
  return `${lead} ${pick(shapes)()} ${tail}`;
}

// Several different names, none already shown in this session (seen is updated).
export function fancyNames(real: string, n: number, seen: Set<string>, o: FancyOptions = {}): string[] {
  const out: string[] = [];
  for (let tries = 0; out.length < n && tries < 60; tries++) {
    const s = fancyName(real, o);
    if (seen.has(s) || out.includes(s)) continue;
    out.push(s); seen.add(s);
  }
  return out;
}

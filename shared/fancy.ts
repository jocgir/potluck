// Fancy dish names ("Inspire-moi"): a small offline generator. The menu already shows what the
// dish really is, so the fancy name only hints at it: a form ("Lingots", "Élixir"), an image
// taken from its ingredients ("couleur caramel", "du grand large") and a scene from the theme.
// The dish name itself is never repeated.
// The shapes borrow the tics of AI-written menus on purpose: rule of three, em dash,
// "ou l'art de…", "Quand X rencontre Y", musical openers.
// French grammar: images and scenes never agree with anything; only singular forms go where a
// verb or an adjective would have to agree.

export type Rng = () => number;
export interface FancyOptions {
  category?: { name: string; emoji?: string | null } | null;
  theme?: string;                             // theme key: neutre, noel, automne, ete, printemps, halloween, fete
  sparkle?: string[];                         // theme emojis for decoration
  themeTemplates?: ((x: string) => string)[]; // the theme's own templates, given a singular form
  rng?: Rng;
}

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const bare = (s: string): string => s.replace(/^(la |le |les |l')/, '');

// A form: what the dish looks like, in noble words. plural: never put before a verb or adjective.
type Form = { t: string; plural?: boolean };
const f = (t: string, plural = false): Form => ({ t, plural });

// What can be recognized in a dish (name + category, without accents).
interface Motif {
  re: RegExp;
  emoji: string;
  forms?: Form[];      // when the motif says what shape the dish has
  images: string[];    // invariable phrases: "couleur caramel", "du grand large"
  nouns: string[];     // abstract nouns, with article, for the rule of three
  meet: string[];      // "Quand <meet> rencontre …"
  colors?: string[];   // "Sonate en <colors>"
  secret?: string;     // "Le secret le mieux gardé <secret>"
}
const MOTIFS: Motif[] = [
  { re: /sucre a la creme|fudge|tire|caramel/, emoji: '🍁', forms: [f('Lingots', true), f('Pavés', true), f('Petits carrés', true), f('Trésor fondant')],
    images: ['couleur caramel', 'de la cabane à sucre', 'au cœur fondant', 'à faire pâlir les dentistes', 'du temps des sucres'], nouns: ['la douceur', 'la nostalgie', 'la tendresse', 'le réconfort'],
    meet: ["l'érable", 'le caramel'], colors: ['blond et caramel', 'or et ambre'], secret: 'de grand-maman' },
  { re: /erable|miel|sucre/, emoji: '🍯', images: ['couleur ambre', 'de la cabane à sucre', 'aux reflets dorés'], nouns: ['la douceur', 'la nostalgie', 'la tendresse'],
    meet: ["l'érable"], colors: ['or et ambre'], secret: 'de la cabane' },
  { re: /chocolat|cacao|brownie|ganache/, emoji: '🍫', images: ["aux reflets d'ébène", 'couleur cacao', 'de la forêt noire'], nouns: ["l'intensité", 'le velours', 'la gourmandise'],
    meet: ['le cacao'], colors: ['noir et ivoire', 'ébène et caramel'], secret: 'du chocolatier' },
  { re: /flan|pouding|souffle/, emoji: '🍮', forms: [f('Nuage'), f('Délicatesse'), f('Soufflé de tendresse')], images: ['à la légèreté de nuage', 'tout en frissons gourmands'], nouns: ['la légèreté', 'la douceur'], meet: ['la légèreté'] },
  { re: /creme|beurre|lait\b|mascarpone/, emoji: '🥛', images: ['tout en velours', 'à la légèreté de nuage', 'à la texture de soie'], nouns: ["l'onctuosité", 'le velours', 'la douceur'],
    meet: ['le velours'], colors: ['ivoire et velours'] },
  { re: /fromage|brie|cheddar|raclette|camembert|chevre|feta/, emoji: '🧀', images: ['du terroir', 'à l’affinage patient', 'aux accents de fromagerie'], nouns: ['le caractère', 'le terroir', 'la générosité'],
    meet: ['le terroir'], colors: ['ivoire et or'], secret: 'du fromager' },
  { re: /crevette|homard|saumon|poisson|fruits de mer|petoncle|crabe|thon|moule|huitre|ceviche/, emoji: '🦐', images: ['du grand large', 'aux parfums d’embruns', 'des marées du Saint-Laurent', 'de la pêche au clair de lune'],
    nouns: ['la fraîcheur', "l'iode", 'les embruns'], meet: ["l'océan", 'la marée'], colors: ['corail et émeraude'], secret: 'des pêcheurs' },
  { re: /punch|cocktail|vin\b|biere|sangria|mousseux|champagne|spritz|mimosa|lait de poule|limonade|boisson/, emoji: '🍹',
    forms: [f('Élixir'), f('Nectar'), f('Potion'), f('Breuvage'), f('Philtre')], images: ['aux mille bulles', 'à boire avec modération (ou pas)', 'couleur coucher de soleil', 'des grandes retrouvailles'],
    nouns: ['la pétillance', "l'ivresse", 'la fraîcheur', 'la fête'], meet: ["l'effervescence", 'le soleil'], colors: ['rubis et or', 'corail et soleil'], secret: 'du barman' },
  { re: /tarte|galette|quiche/, emoji: '🥧', forms: [f('Couronne croustillante'), f('Disque doré'), f('Rosace gourmande')], images: ['au cœur tendre', 'à la croûte dorée', 'de grand-maman'],
    nouns: ['la gourmandise', 'le croustillant', 'le réconfort'], meet: ['la gourmandise'], colors: ['or et caramel'], secret: 'de grand-maman' },
  { re: /gateau|buche|cake|cheesecake/, emoji: '🍰', forms: [f('Monument'), f('Édifice gourmand'), f('Architecture sucrée')], images: ['à étages', 'au cœur tendre', 'des grandes occasions'],
    nouns: ['la gourmandise', "l'élégance", 'la fête'], meet: ['la gourmandise'], colors: ['crème et or'] },
  { re: /biscuit|carre|bouchee|beigne|muffin|cupcake|macaron|truffe/, emoji: '🍪', forms: [f('Bouchées', true), f('Pépites', true), f('Petites merveilles', true), f('Joyaux', true)],
    images: ['à croquer', 'pour les gourmands assumés', 'à partager (en théorie)'], nouns: ['la gourmandise', 'le croquant', 'la complicité'], meet: ['la gourmandise'] },
  { re: /trempette|dip|hoummos|houmous|tartinade|guacamole|pate\b|mousse/, emoji: '🥣', forms: [f('Nuage onctueux'), f('Lagune crémeuse'), f('Velours à tremper')],
    images: ['à partager sans retenue', 'pour crudités en quête de sens', 'des soirs de fête'], nouns: ['le partage', 'la convivialité', "l'onctuosité"], meet: ['le partage'] },
  { re: /verrine/, emoji: '🥂', forms: [f('Petits écrins', true), f('Bijoux en verre', true)], images: ['en trois couches', 'à déguster à la cuillère'], nouns: ["l'élégance", 'la fraîcheur'], meet: ["l'élégance"] },
  { re: /salade|crudite|chou\b|betterave/, emoji: '🥗', forms: [f('Jardin'), f('Mosaïque'), f('Potager en fête')], images: ['de toutes les couleurs', 'de la cueillette du matin', 'du potager'],
    nouns: ['le croquant', 'la fraîcheur', 'la couleur'], meet: ['le potager', 'le jardin'], colors: ['vert et rubis'] },
  { re: /carotte|courge|citrouille|patate douce/, emoji: '🥕', images: ['couleur coucher de soleil', 'du potager', 'aux teintes d’automne'], nouns: ['la douceur', 'la couleur', 'la chaleur'],
    meet: ['le potager'], colors: ['orange et safran'] },
  { re: /soupe|potage|veloute|chaudree/, emoji: '🍲', forms: [f('Velouté'), f('Bol de réconfort'), f('Nectar fumant')], images: ['des soirs de tempête', 'à la cuillère', 'mijoté avec patience'],
    nouns: ['le réconfort', 'la chaleur', 'la tradition'], meet: ['la chaleur'] },
  { re: /pomme|fraise|bleuet|canneberge|fruit|citron|orange|ananas|mangue|framboise|cerise|poire/, emoji: '🍓', images: ['du verger', 'couleur rubis', 'au goût de plein soleil'],
    nouns: ['la fraîcheur', "l'éclat", 'la vitalité'], meet: ['le verger'], colors: ['rubis et or'], secret: 'du verger' },
  { re: /avocat|guacamole/, emoji: '🥑', images: ['vert émeraude', 'tout en onctuosité'], nouns: ['la fraîcheur', "l'onctuosité"], meet: ['le Mexique'], colors: ['émeraude et corail'] },
  { re: /pain|brioche|baguette|focaccia|baozi|bao|feuillete|croissant|dumpling|pierogi|empanada/, emoji: '🥟',
    forms: [f('Petits coussins', true), f('Nuages vapeur', true), f('Trésors dodus', true), f('Petits baluchons', true)], images: ['du fournil', 'au cœur généreux', "d'un autre continent"],
    nouns: ['la chaleur', 'le moelleux', 'le voyage'], meet: ["l'Orient", 'le fournil'] },
  { re: /tourtiere|porc|boeuf|jambon|poulet|dinde|viande|cipaille|ragout|boulette|cretons|pate chinois|lasagne/, emoji: '🍖',
    forms: [f('Festin'), f('Trésor familial'), f('Grand classique')], images: ['de la tradition', 'mijoté avec patience', 'des réveillons d’antan'], nouns: ['le réconfort', 'la tradition', 'la générosité'],
    meet: ['la tradition'], colors: ['or et cuivre'], secret: 'de la famille' },
  { re: /epice|chili|piment|cari|curry|harissa|sriracha|cumin/, emoji: '🌶️', images: ["aux épices d'Orient", 'au parfum de caravane', 'pour les palais audacieux'],
    nouns: ["l'audace", 'la chaleur', 'le caractère'], meet: ["l'audace", "l'Orient"], colors: ['safran et piment'] },
  { re: /crevette|shiitake|champignon/, emoji: '🍄', images: ['des sous-bois', 'aux parfums de forêt'], nouns: ['le mystère', 'la profondeur'], meet: ['la forêt'] }
];
type Kind = 'dessert' | 'drink' | 'dish';
const kindOf = (all: string): Kind =>
  /dessert|sucr|gateau|tarte|biscuit|sucre a la creme|fudge|buche|brownie|carre/.test(all) ? 'dessert'
  : /boisson|bar\b|punch|cocktail|vin\b|biere|sangria|mousseux|limonade/.test(all) ? 'drink' : 'dish';
const FORMS: Record<Kind, Form[]> = {
  dessert: [f('Douceur'), f('Petite merveille'), f('Tentation'), f('Péché mignon'), f('Gourmandise')],
  drink: [f('Élixir'), f('Nectar'), f('Potion')],
  dish: [f('Création'), f('Trésor'), f('Merveille'), f('Composition'), f('Ode au partage')]
};
const PLAIN = { images: ['de la maison', 'du chef', 'des grands jours', 'signature'], nouns: ["l'élégance", "l'audace", "l'émotion", 'la gourmandise', 'le raffinement', 'la générosité'], meet: ['la gourmandise', "l'élégance"] };
const PARTNERS = ['la tendresse', "l'audace", "l'élégance", 'la fête', 'la tradition', 'la poésie', 'la nostalgie', 'la gourmandise'];
const OPENERS = ['Symphonie', 'Sonate', 'Rhapsodie', 'Ballade', 'Valse', 'Fantaisie', 'Sérénade', 'Variation', 'Prélude', 'Poème'];
const TITLES = ['Instant suspendu', 'Pure poésie', 'Émotion gourmande', 'Moment de grâce', 'Promesse tenue', 'Hommage', 'Rêverie', 'Coup de cœur annoncé'];
const ART: Record<Kind, string[]> = {
  dessert: ['fondre sous la langue', 'faire fondre les cœurs', 'réconcilier les gourmands', 'justifier une deuxième portion'],
  drink: ['délier les langues', 'faire trinquer les cousins', 'rafraîchir les esprits', 'lancer la fête'],
  dish: ['ravir les papilles', 'faire jaser la tablée', 'voler la vedette', 'réunir la famille']
};
const SCENES: Record<string, string[]> = {
  neutre: ['à la lueur des chandelles', 'pour les palais les plus exigeants', 'dans le plus grand secret', 'comme au premier jour'],
  noel: ['sous les aurores boréales', 'au son des grelots', 'à la lueur du sapin', 'avant les douze coups de minuit', 'tout droit du traîneau', 'sous une neige de décembre', 'au coin du feu'],
  automne: ['au fond des bois en octobre', "à l'ombre des érables rouges", 'au temps des sucres', 'sous une pluie de feuilles dorées'],
  ete: ['au bord du lac', 'sous le soleil de juillet', "à l'heure de l'apéro", 'entre deux baignades'],
  printemps: ['au réveil du jardin', 'à la fonte des neiges', 'sous les pommiers en fleurs'],
  halloween: ['à minuit pile', 'sous la pleine lune', 'au fond du chaudron', 'dans le grenier hanté'],
  fete: ['entre deux confettis', 'au moment de souffler les bougies', 'sous une pluie de serpentins']
};

const pickWith = (rng: Rng) => <T>(a: T[]): T => a[Math.floor(rng() * a.length) % a.length];

// One fancy name that hints at the dish without naming it.
export function fancyName(real: string, o: FancyOptions = {}): string {
  const rng = o.rng || Math.random, pick = pickWith(rng);
  const all = fold(`${real} ${o.category?.name || ''}`);
  const motifs = MOTIFS.filter(m => m.re.test(all));
  const kind = kindOf(all);
  const forms = motifs.flatMap(m => m.forms || []);
  const formPool = forms.length ? forms : FORMS[kind];
  const images = (motifs.length ? motifs.flatMap(m => m.images) : PLAIN.images).filter(x => !/ivresse|modération/.test(x) || !/sans alcool/.test(all));
  // Sans alcool : pas d'ivresse ni de modération.
  const sober = (x: string): boolean => !(/sans alcool/.test(all) && /ivresse|modération/.test(x));
  const nouns = [...new Set(motifs.length ? motifs.flatMap(m => m.nouns) : PLAIN.nouns)].filter(sober);
  const meets = (motifs.length ? motifs.flatMap(m => m.meet) : PLAIN.meet).filter(x => !/ivresse/.test(x) || !/sans alcool/.test(all));
  const colors = motifs.flatMap(m => m.colors || []);
  const secrets = motifs.flatMap(m => m.secret ? [m.secret] : []);
  const scenes = SCENES[o.theme || 'neutre'] || SCENES.neutre;
  const singular = formPool.filter(x => !x.plural).length ? formPool.filter(x => !x.plural) : FORMS[kind];
  const form = (): string => pick(formPool).t;
  const image = (): string => pick(images);
  const three = (): string => {
    const pool = [...nouns, ...PLAIN.nouns.filter(n => !nouns.includes(n))];
    const out: string[] = [];
    while (out.length < 3) { const n = bare(pick(pool)); if (!out.includes(n)) out.push(n); }
    return `${out[0]}, ${out[1]} et ${out[2]}`;
  };
  const shapes: (() => string)[] = [
    () => `${form()} ${image()} ${pick(scenes)}`,
    () => `${form()} ${image()}, ou l'art délicat de ${pick(ART[kind])}`,
    () => `${pick(TITLES)} — ${form().toLowerCase()} ${image()}`,
    () => `${form()} ${image()} : ${three()}`,
    () => `Quand ${pick(meets)} rencontre ${pick(PARTNERS.filter(p => !meets.includes(p)))} ${pick(scenes)}`,
    () => `${cap(three())}, ${pick(scenes)}`,
    ...(colors.length ? [() => `${pick(OPENERS)} en ${pick(colors)} ${pick(scenes)}`] : []),
    ...(secrets.length ? [() => `Le secret le mieux gardé ${pick(secrets)}`] : []),
    ...(o.themeTemplates || []).map(t => () => t(pick(singular).t.toLowerCase()))
  ];
  const lead = o.category?.emoji || motifs[0]?.emoji || (o.sparkle?.length ? pick(o.sparkle) : '✨');
  const tail = o.sparkle?.length ? pick(o.sparkle) : '✨';
  return `${lead} ${pick(shapes)()} ${tail}`;
}

// Several different names, none already shown in this session (seen is updated).
export function fancyNames(real: string, n: number, seen: Set<string>, o: FancyOptions = {}): string[] {
  const out: string[] = [];
  for (let tries = 0; out.length < n && tries < 80; tries++) {
    const s = fancyName(real, o);
    if (seen.has(s) || out.includes(s)) continue;
    out.push(s); seen.add(s);
  }
  return out;
}

// Fancy dish names ("Inspire me"): a small offline generator. The menu already shows what the
// dish really is, so the fancy name only hints at it: a form ("Lingots", "Élixir"), an image
// taken from its ingredients ("couleur caramel", "du grand large") and a scene from the theme.
// The dish name itself is never repeated.
// The shapes borrow the tics of AI-written menus on purpose: rule of three, em dash,
// "ou l'art de…", "Quand X rencontre Y", musical openers.
// French grammar: images and scenes never agree with anything; only singular forms go where a
// verb or an adjective would have to agree. English gets its own words and connectors (FancyOptions.lang);
// both languages recognize dishes written in either one.

export type Rng = () => number;
export type FancyLang = 'fr' | 'en';
export interface FancyOptions {
  category?: { name: string; emoji?: string | null } | null;
  theme?: string;                             // theme key: neutre, noel, automne, ete, printemps, halloween, fete
  sparkle?: string[];                         // theme emojis for decoration
  themeTemplates?: ((x: string) => string)[]; // the theme's own templates, given a singular form
  rng?: Rng;
  lang?: FancyLang;                           // the language of the names (French by default)
}

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// A form: what the dish looks like, in noble words. plural: never put before a verb or adjective.
type Form = { t: string; plural?: boolean };
const f = (t: string, plural = false): Form => ({ t, plural });

// The words of a motif in one language.
interface Words {
  forms?: Form[];      // when the motif says what shape the dish has
  images: string[];    // invariable phrases: "couleur caramel", "from the open sea"
  nouns: string[];     // abstract nouns (with their article in French), for the rule of three
  meet: string[];      // "Quand <meet> rencontre …", "When <meet> meets …"
  colors?: string[];   // "Sonate en <colors>", "Sonata in <colors>"
  secret?: string;     // "Le secret le mieux gardé <secret>", "The best-kept secret <secret>"
}
// What can be recognized in a dish (name + category, in French or English, without accents).
// The French words sit on the motif itself; the English ones under `en`.
interface Motif extends Words {
  re: RegExp;
  emoji: string;
  en: Words;
}
const MOTIFS: Motif[] = [
  { re: /sucre a la creme|fudge|tire|caramel|toffee|maple fudge/, emoji: '🍁', forms: [f('Lingots', true), f('Pavés', true), f('Petits carrés', true), f('Trésor fondant')],
    images: ['couleur caramel', 'de la cabane à sucre', 'au cœur fondant', 'à faire pâlir les dentistes', 'du temps des sucres'], nouns: ['la douceur', 'la nostalgie', 'la tendresse', 'le réconfort'],
    meet: ["l'érable", 'le caramel'], colors: ['blond et caramel', 'or et ambre'], secret: 'de grand-maman',
    en: { forms: [f('Ingots', true), f('Golden bricks', true), f('Little squares', true), f('Melting treasure')], images: ['the color of caramel', 'from the sugar shack', 'with a melting heart', 'that would make dentists blush', 'from sugaring season'], nouns: ['sweetness', 'nostalgia', 'tenderness', 'comfort'], meet: ['maple', 'caramel'], colors: ['blond and caramel', 'gold and amber'], secret: "of grandma's kitchen" } },
  { re: /erable|miel|sucre|maple|honey|sugar/, emoji: '🍯', images: ['couleur ambre', 'de la cabane à sucre', 'aux reflets dorés'], nouns: ['la douceur', 'la nostalgie', 'la tendresse'],
    meet: ["l'érable"], colors: ['or et ambre'], secret: 'de la cabane',
    en: { images: ['the color of amber', 'from the sugar shack', 'with golden glints'], nouns: ['sweetness', 'nostalgia', 'tenderness'], meet: ['maple'], colors: ['gold and amber'], secret: 'of the sugar shack' } },
  { re: /chocolat|cacao|brownie|ganache|chocolate|cocoa/, emoji: '🍫', images: ["aux reflets d'ébène", 'couleur cacao', 'de la forêt noire'], nouns: ["l'intensité", 'le velours', 'la gourmandise'],
    meet: ['le cacao'], colors: ['noir et ivoire', 'ébène et caramel'], secret: 'du chocolatier',
    en: { images: ['with ebony glints', 'the color of cocoa', 'from the black forest'], nouns: ['intensity', 'velvet', 'indulgence'], meet: ['cocoa'], colors: ['black and ivory', 'ebony and caramel'], secret: 'of the chocolatier' } },
  { re: /flan|pouding|souffle|pudding|custard/, emoji: '🍮', forms: [f('Nuage'), f('Délicatesse'), f('Soufflé de tendresse')], images: ['à la légèreté de nuage', 'tout en frissons gourmands'], nouns: ['la légèreté', 'la douceur'], meet: ['la légèreté'],
    en: { forms: [f('Cloud'), f('Delicacy'), f('Soufflé of tenderness')], images: ['as light as a cloud', 'all sweet shivers'], nouns: ['lightness', 'sweetness'], meet: ['lightness'] } },
  { re: /creme|beurre|lait\b|mascarpone|cream|butter|milk\b/, emoji: '🥛', images: ['tout en velours', 'à la légèreté de nuage', 'à la texture de soie'], nouns: ["l'onctuosité", 'le velours', 'la douceur'],
    meet: ['le velours'], colors: ['ivoire et velours'],
    en: { images: ['all velvet', 'as light as a cloud', 'with a silken texture'], nouns: ['smoothness', 'velvet', 'sweetness'], meet: ['velvet'], colors: ['ivory and velvet'] } },
  { re: /fromage|brie|cheddar|raclette|camembert|chevre|feta|cheese|goat/, emoji: '🧀', images: ['du terroir', 'à l’affinage patient', 'aux accents de fromagerie'], nouns: ['le caractère', 'le terroir', 'la générosité'],
    meet: ['le terroir'], colors: ['ivoire et or'], secret: 'du fromager',
    en: { images: ['from the land', 'patiently aged', 'with a cheesemonger accent'], nouns: ['character', 'terroir', 'generosity'], meet: ['the land'], colors: ['ivory and gold'], secret: 'of the cheesemonger' } },
  { re: /crevette|homard|saumon|poisson|fruits de mer|petoncle|crabe|thon|moule|huitre|ceviche|shrimp|lobster|salmon|fish|seafood|scallop|crab|tuna|mussel|oyster/, emoji: '🦐', images: ['du grand large', 'aux parfums d’embruns', 'des marées du Saint-Laurent', 'de la pêche au clair de lune'],
    nouns: ['la fraîcheur', "l'iode", 'les embruns'], meet: ["l'océan", 'la marée'], colors: ['corail et émeraude'], secret: 'des pêcheurs',
    en: { images: ['from the open sea', 'scented with sea spray', 'from the tides of the St. Lawrence', 'caught by moonlight'], nouns: ['freshness', 'the sea breeze', 'sea spray'], meet: ['the ocean', 'the tide'], colors: ['coral and emerald'], secret: 'of the fishermen' } },
  { re: /punch|cocktail|vin\b|biere|sangria|mousseux|champagne|spritz|mimosa|lait de poule|limonade|boisson|wine\b|beer|sparkling|eggnog|lemonade|drink/, emoji: '🍹',
    forms: [f('Élixir'), f('Nectar'), f('Potion'), f('Breuvage'), f('Philtre')], images: ['aux mille bulles', 'à boire avec modération (ou pas)', 'couleur coucher de soleil', 'des grandes retrouvailles'],
    nouns: ['la pétillance', "l'ivresse", 'la fraîcheur', 'la fête'], meet: ["l'effervescence", 'le soleil'], colors: ['rubis et or', 'corail et soleil'], secret: 'du barman',
    en: { forms: [f('Elixir'), f('Nectar'), f('Potion'), f('Brew'), f('Philter')], images: ['with a thousand bubbles', 'to drink in moderation (or not)', 'the color of a sunset', 'for grand reunions'], nouns: ['sparkle', 'tipsiness', 'freshness', 'celebration'], meet: ['effervescence', 'the sun'], colors: ['ruby and gold', 'coral and sunshine'], secret: 'of the bartender' } },
  { re: /tarte|galette|quiche|pie\b|tart\b/, emoji: '🥧', forms: [f('Couronne croustillante'), f('Disque doré'), f('Rosace gourmande')], images: ['au cœur tendre', 'à la croûte dorée', 'de grand-maman'],
    nouns: ['la gourmandise', 'le croustillant', 'le réconfort'], meet: ['la gourmandise'], colors: ['or et caramel'], secret: 'de grand-maman',
    en: { forms: [f('Crispy crown'), f('Golden disc'), f('Gourmet rosette')], images: ['with a tender heart', 'with a golden crust', "from grandma's kitchen"], nouns: ['indulgence', 'crunch', 'comfort'], meet: ['indulgence'], colors: ['gold and caramel'], secret: "of grandma's kitchen" } },
  { re: /gateau|buche|cake|cheesecake|log\b/, emoji: '🍰', forms: [f('Monument'), f('Édifice gourmand'), f('Architecture sucrée')], images: ['à étages', 'au cœur tendre', 'des grandes occasions'],
    nouns: ['la gourmandise', "l'élégance", 'la fête'], meet: ['la gourmandise'], colors: ['crème et or'],
    en: { forms: [f('Monument'), f('Sweet edifice'), f('Sugar architecture')], images: ['in many layers', 'with a tender heart', 'for great occasions'], nouns: ['indulgence', 'elegance', 'celebration'], meet: ['indulgence'], colors: ['cream and gold'] } },
  { re: /biscuit|carre|bouchee|beigne|muffin|cupcake|macaron|truffe|cookie|square|bite|donut|doughnut|truffle/, emoji: '🍪', forms: [f('Bouchées', true), f('Pépites', true), f('Petites merveilles', true), f('Joyaux', true)],
    images: ['à croquer', 'pour les gourmands assumés', 'à partager (en théorie)'], nouns: ['la gourmandise', 'le croquant', 'la complicité'], meet: ['la gourmandise'],
    en: { forms: [f('Morsels', true), f('Nuggets', true), f('Little wonders', true), f('Jewels', true)], images: ['to nibble', 'for proud sweet tooths', 'to share (in theory)'], nouns: ['indulgence', 'crunch', 'friendship'], meet: ['indulgence'] } },
  { re: /trempette|dip|hoummos|houmous|tartinade|guacamole|pate\b|mousse|hummus|spread|pate\b/, emoji: '🥣', forms: [f('Nuage onctueux'), f('Lagune crémeuse'), f('Velours à tremper')],
    images: ['à partager sans retenue', 'pour crudités en quête de sens', 'des soirs de fête'], nouns: ['le partage', 'la convivialité', "l'onctuosité"], meet: ['le partage'],
    en: { forms: [f('Creamy cloud'), f('Smooth lagoon'), f('Velvet for dipping')], images: ['to share without restraint', 'for veggies in search of meaning', 'for festive evenings'], nouns: ['sharing', 'conviviality', 'smoothness'], meet: ['sharing'] } },
  { re: /verrine|parfait/, emoji: '🥂', forms: [f('Petits écrins', true), f('Bijoux en verre', true)], images: ['en trois couches', 'à déguster à la cuillère'], nouns: ["l'élégance", 'la fraîcheur'], meet: ["l'élégance"],
    en: { forms: [f('Little jewel boxes', true), f('Glass jewels', true)], images: ['in three layers', 'to savor with a spoon'], nouns: ['elegance', 'freshness'], meet: ['elegance'] } },
  { re: /salade|crudite|chou\b|betterave|salad|slaw|cabbage|beet/, emoji: '🥗', forms: [f('Jardin'), f('Mosaïque'), f('Potager en fête')], images: ['de toutes les couleurs', 'de la cueillette du matin', 'du potager'],
    nouns: ['le croquant', 'la fraîcheur', 'la couleur'], meet: ['le potager', 'le jardin'], colors: ['vert et rubis'],
    en: { forms: [f('Garden'), f('Mosaic'), f('Festive vegetable patch')], images: ['in every color', "from the morning's harvest", 'from the vegetable patch'], nouns: ['crunch', 'freshness', 'color'], meet: ['the vegetable patch', 'the garden'], colors: ['green and ruby'] } },
  { re: /carotte|courge|citrouille|patate douce|carrot|squash|pumpkin|sweet potato/, emoji: '🥕', images: ['couleur coucher de soleil', 'du potager', 'aux teintes d’automne'], nouns: ['la douceur', 'la couleur', 'la chaleur'],
    meet: ['le potager'], colors: ['orange et safran'],
    en: { images: ['the color of a sunset', 'from the vegetable patch', 'in autumn hues'], nouns: ['sweetness', 'color', 'warmth'], meet: ['the vegetable patch'], colors: ['orange and saffron'] } },
  { re: /soupe|potage|veloute|chaudree|soup|chowder|bisque/, emoji: '🍲', forms: [f('Velouté'), f('Bol de réconfort'), f('Nectar fumant')], images: ['des soirs de tempête', 'à la cuillère', 'mijoté avec patience'],
    nouns: ['le réconfort', 'la chaleur', 'la tradition'], meet: ['la chaleur'],
    en: { forms: [f('Velouté'), f('Bowl of comfort'), f('Steaming nectar')], images: ['for stormy evenings', 'by the spoonful', 'patiently simmered'], nouns: ['comfort', 'warmth', 'tradition'], meet: ['warmth'] } },
  { re: /pomme|fraise|bleuet|canneberge|fruit|citron|orange|ananas|mangue|framboise|cerise|poire|apple|strawberr|blueberr|cranberr|lemon|pineapple|mango|raspberr|cherr|pear/, emoji: '🍓', images: ['du verger', 'couleur rubis', 'au goût de plein soleil'],
    nouns: ['la fraîcheur', "l'éclat", 'la vitalité'], meet: ['le verger'], colors: ['rubis et or'], secret: 'du verger',
    en: { images: ['from the orchard', 'the color of rubies', 'tasting of full sunshine'], nouns: ['freshness', 'radiance', 'vitality'], meet: ['the orchard'], colors: ['ruby and gold'], secret: 'of the orchard' } },
  { re: /avocat|guacamole|avocado/, emoji: '🥑', images: ['vert émeraude', 'tout en onctuosité'], nouns: ['la fraîcheur', "l'onctuosité"], meet: ['le Mexique'], colors: ['émeraude et corail'],
    en: { images: ['emerald green', 'all smoothness'], nouns: ['freshness', 'smoothness'], meet: ['Mexico'], colors: ['emerald and coral'] } },
  { re: /pain|brioche|baguette|focaccia|baozi|bao|feuillete|croissant|dumpling|pierogi|empanada|bread|bun/, emoji: '🥟',
    forms: [f('Petits coussins', true), f('Nuages vapeur', true), f('Trésors dodus', true), f('Petits baluchons', true)], images: ['du fournil', 'au cœur généreux', "d'un autre continent"],
    nouns: ['la chaleur', 'le moelleux', 'le voyage'], meet: ["l'Orient", 'le fournil'],
    en: { forms: [f('Little cushions', true), f('Steamed clouds', true), f('Plump treasures', true), f('Little bundles', true)], images: ['from the bakehouse', 'with a generous heart', 'from another continent'], nouns: ['warmth', 'softness', 'travel'], meet: ['the Orient', 'the bakehouse'] } },
  { re: /tourtiere|porc|boeuf|jambon|poulet|dinde|viande|cipaille|ragout|boulette|cretons|pate chinois|lasagne|meat pie|pork|beef|ham|chicken|turkey|meat|stew|meatball|shepherd/, emoji: '🍖',
    forms: [f('Festin'), f('Trésor familial'), f('Grand classique')], images: ['de la tradition', 'mijoté avec patience', 'des réveillons d’antan'], nouns: ['le réconfort', 'la tradition', 'la générosité'],
    meet: ['la tradition'], colors: ['or et cuivre'], secret: 'de la famille',
    en: { forms: [f('Feast'), f('Family treasure'), f('Great classic')], images: ['of tradition', 'patiently simmered', 'from Christmas Eves of old'], nouns: ['comfort', 'tradition', 'generosity'], meet: ['tradition'], colors: ['gold and copper'], secret: 'of the family' } },
  { re: /epice|chili|piment|cari|curry|harissa|sriracha|cumin|spic|pepper/, emoji: '🌶️', images: ["aux épices d'Orient", 'au parfum de caravane', 'pour les palais audacieux'],
    nouns: ["l'audace", 'la chaleur', 'le caractère'], meet: ["l'audace", "l'Orient"], colors: ['safran et piment'],
    en: { images: ['with spices from the Orient', 'scented like a caravan', 'for daring palates'], nouns: ['daring', 'warmth', 'character'], meet: ['daring', 'the Orient'], colors: ['saffron and chili'] } },
  { re: /crevette|shiitake|champignon|mushroom/, emoji: '🍄', images: ['des sous-bois', 'aux parfums de forêt'], nouns: ['le mystère', 'la profondeur'], meet: ['la forêt'],
    en: { images: ['from the undergrowth', 'with forest scents'], nouns: ['mystery', 'depth'], meet: ['the forest'] } }
];
type Kind = 'dessert' | 'drink' | 'dish';
const kindOf = (all: string): Kind =>
  /dessert|sucr|gateau|tarte|biscuit|sucre a la creme|fudge|buche|brownie|carre|sweet|cake|pie\b|cookie|square/.test(all) ? 'dessert'
  : /boisson|bar\b|punch|cocktail|vin\b|biere|sangria|mousseux|limonade|drink|wine\b|beer|lemonade/.test(all) ? 'drink' : 'dish';

/** Everything a language needs besides the motifs: the fallback words, and how the shapes read. */
interface Phrases {
  forms: Record<Kind, Form[]>;
  plain: { images: string[]; nouns: string[]; meet: string[] };
  partners: string[];
  openers: string[];
  titles: string[];
  art: Record<Kind, string[]>;
  scenes: Record<string, string[]>;
  bare: (s: string) => string;
  and: string;
  orTheArtOf: string;
  meets: (a: string, b: string) => string;
  colorsIn: string;
  secret: string;
  /** A drink without alcohol, and the words it must not get. */
  sober: RegExp;
  tipsy: RegExp;
}
const PHRASES: Record<FancyLang, Phrases> = {
  fr: {
    forms: {
      dessert: [f('Douceur'), f('Petite merveille'), f('Tentation'), f('Péché mignon'), f('Gourmandise')],
      drink: [f('Élixir'), f('Nectar'), f('Potion')],
      dish: [f('Création'), f('Trésor'), f('Merveille'), f('Composition'), f('Ode au partage')]
    },
    plain: { images: ['de la maison', 'du chef', 'des grands jours', 'signature'], nouns: ["l'élégance", "l'audace", "l'émotion", 'la gourmandise', 'le raffinement', 'la générosité'], meet: ['la gourmandise', "l'élégance"] },
    partners: ['la tendresse', "l'audace", "l'élégance", 'la fête', 'la tradition', 'la poésie', 'la nostalgie', 'la gourmandise'],
    openers: ['Symphonie', 'Sonate', 'Rhapsodie', 'Ballade', 'Valse', 'Fantaisie', 'Sérénade', 'Variation', 'Prélude', 'Poème'],
    titles: ['Instant suspendu', 'Pure poésie', 'Émotion gourmande', 'Moment de grâce', 'Promesse tenue', 'Hommage', 'Rêverie', 'Coup de cœur annoncé'],
    art: {
      dessert: ['fondre sous la langue', 'faire fondre les cœurs', 'réconcilier les gourmands', 'justifier une deuxième portion'],
      drink: ['délier les langues', 'faire trinquer les cousins', 'rafraîchir les esprits', 'lancer la fête'],
      dish: ['ravir les papilles', 'faire jaser la tablée', 'voler la vedette', 'réunir la famille']
    },
    scenes: {
      neutre: ['à la lueur des chandelles', 'pour les palais les plus exigeants', 'dans le plus grand secret', 'comme au premier jour'],
      noel: ['sous les aurores boréales', 'au son des grelots', 'à la lueur du sapin', 'avant les douze coups de minuit', 'tout droit du traîneau', 'sous une neige de décembre', 'au coin du feu'],
      automne: ['au fond des bois en octobre', "à l'ombre des érables rouges", 'au temps des sucres', 'sous une pluie de feuilles dorées'],
      ete: ['au bord du lac', 'sous le soleil de juillet', "à l'heure de l'apéro", 'entre deux baignades'],
      printemps: ['au réveil du jardin', 'à la fonte des neiges', 'sous les pommiers en fleurs'],
      halloween: ['à minuit pile', 'sous la pleine lune', 'au fond du chaudron', 'dans le grenier hanté'],
      fete: ['entre deux confettis', 'au moment de souffler les bougies', 'sous une pluie de serpentins']
    },
    bare: s => s.replace(/^(la |le |les |l')/, ''),
    and: 'et',
    orTheArtOf: "ou l'art délicat de",
    meets: (a, b) => `Quand ${a} rencontre ${b}`,
    colorsIn: 'en',
    secret: 'Le secret le mieux gardé',
    sober: /sans alcool/,
    tipsy: /ivresse|modération/
  },
  en: {
    forms: {
      dessert: [f('Sweet nothing'), f('Little wonder'), f('Temptation'), f('Guilty pleasure'), f('Indulgence')],
      drink: [f('Elixir'), f('Nectar'), f('Potion')],
      dish: [f('Creation'), f('Treasure'), f('Wonder'), f('Composition'), f('Ode to sharing')]
    },
    plain: { images: ['of the house', "from the chef", 'for grand days', 'signature'], nouns: ['elegance', 'daring', 'emotion', 'indulgence', 'refinement', 'generosity'], meet: ['indulgence', 'elegance'] },
    partners: ['tenderness', 'daring', 'elegance', 'celebration', 'tradition', 'poetry', 'nostalgia', 'indulgence'],
    openers: ['Symphony', 'Sonata', 'Rhapsody', 'Ballad', 'Waltz', 'Fantasia', 'Serenade', 'Variation', 'Prelude', 'Poem'],
    titles: ['A moment suspended', 'Pure poetry', 'Delicious emotion', 'A moment of grace', 'A promise kept', 'Homage', 'Reverie', 'Love at first bite'],
    art: {
      dessert: ['melting on the tongue', 'melting hearts', 'reconciling sweet tooths', 'justifying a second helping'],
      drink: ['loosening tongues', 'getting the cousins to clink glasses', 'refreshing the mind', 'starting the party'],
      dish: ['delighting taste buds', 'getting the table talking', 'stealing the show', 'bringing the family together']
    },
    scenes: {
      neutre: ['by candlelight', 'for the most demanding palates', 'in the greatest secrecy', 'as on the first day'],
      noel: ['under the northern lights', 'to the sound of sleigh bells', 'by the glow of the tree', 'before the stroke of midnight', 'straight from the sleigh', 'under a December snowfall', 'by the fireside'],
      automne: ['deep in the October woods', 'in the shade of red maples', 'in sugaring season', 'under a shower of golden leaves'],
      ete: ['by the lake', 'under the July sun', 'at happy hour', 'between two swims'],
      printemps: ['as the garden wakes', 'as the snow melts', 'under the apple blossoms'],
      halloween: ['at the stroke of midnight', 'under the full moon', 'from the bottom of the cauldron', 'in the haunted attic'],
      fete: ['between two confetti showers', 'just as the candles are blown out', 'under a rain of streamers']
    },
    bare: s => s.replace(/^the /, ''),
    and: 'and',
    orTheArtOf: 'or the delicate art of',
    meets: (a, b) => `When ${a} meets ${b}`,
    colorsIn: 'in',
    secret: 'The best-kept secret',
    sober: /sans alcool|alcohol-free|non-alcoholic|no alcohol|virgin/,
    tipsy: /ivresse|modération|tipsiness|moderation/
  }
};

const pickWith = (rng: Rng) => <T>(a: T[]): T => a[Math.floor(rng() * a.length) % a.length];

// One fancy name that hints at the dish without naming it.
export function fancyName(real: string, o: FancyOptions = {}): string {
  const rng = o.rng || Math.random, pick = pickWith(rng);
  const P = PHRASES[o.lang || 'fr'], words = (m: Motif): Words => o.lang === 'en' ? m.en : m;
  const all = fold(`${real} ${o.category?.name || ''}`);
  const motifs = MOTIFS.filter(m => m.re.test(all)).map(words);
  const kind = kindOf(all);
  const forms = motifs.flatMap(m => m.forms || []);
  const formPool = forms.length ? forms : P.forms[kind];
  // Without alcohol: no tipsiness and no moderation.
  const sober = (x: string): boolean => !(P.sober.test(all) && P.tipsy.test(x));
  const images = (motifs.length ? motifs.flatMap(m => m.images) : P.plain.images).filter(sober);
  const nouns = [...new Set(motifs.length ? motifs.flatMap(m => m.nouns) : P.plain.nouns)].filter(sober);
  const meets = (motifs.length ? motifs.flatMap(m => m.meet) : P.plain.meet).filter(sober);
  const colors = motifs.flatMap(m => m.colors || []);
  const secrets = motifs.flatMap(m => m.secret ? [m.secret] : []);
  const scenes = P.scenes[o.theme || 'neutre'] || P.scenes.neutre;
  const singular = formPool.filter(x => !x.plural).length ? formPool.filter(x => !x.plural) : P.forms[kind];
  const form = (): string => pick(formPool).t;
  const image = (): string => pick(images);
  const three = (): string => {
    const pool = [...nouns, ...P.plain.nouns.filter(n => !nouns.includes(n))];
    const out: string[] = [];
    while (out.length < 3) { const n = P.bare(pick(pool)); if (!out.includes(n)) out.push(n); }
    return `${out[0]}, ${out[1]} ${P.and} ${out[2]}`;
  };
  const shapes: (() => string)[] = [
    () => `${form()} ${image()} ${pick(scenes)}`,
    () => `${form()} ${image()}, ${P.orTheArtOf} ${pick(P.art[kind])}`,
    () => `${pick(P.titles)} — ${form().toLowerCase()} ${image()}`,
    () => `${form()} ${image()}${o.lang === 'en' ? ':' : ' :'} ${three()}`,
    () => `${P.meets(pick(meets), pick(P.partners.filter(p => !meets.includes(p))))} ${pick(scenes)}`,
    () => `${cap(three())}, ${pick(scenes)}`,
    ...(colors.length ? [() => `${pick(P.openers)} ${P.colorsIn} ${pick(colors)} ${pick(scenes)}`] : []),
    ...(secrets.length ? [() => `${P.secret} ${pick(secrets)}`] : []),
    ...(o.themeTemplates || []).map(t => () => t(pick(singular).t.toLowerCase()))
  ];
  const lead = o.category?.emoji || MOTIFS.find(m => m.re.test(all))?.emoji || (o.sparkle?.length ? pick(o.sparkle) : '✨');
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

// What the server says to people, in French and English: API errors, emails, default category names and the
// "for whom" line of a meal. The language comes from the request (shared/i18n.ts, langOf in server/util.ts).
//
// Errors are thrown by key (fail(400, 'invalidEmail')); the router answers { error: <message>, code: <key> }
// in the language of the request. Emails are written in the language of the person who triggers them.
import type { Lang } from '../shared/i18n.ts';
import type { Audience, FamilyName } from '../shared/audience.ts';

// ---------- API errors ----------

const fr = {
  // router and requests
  jsonExpected: 'JSON attendu',
  loginRequired: 'Connexion requise',
  unknownRoute: 'Route inconnue',
  serverError: 'Erreur du serveur',
  unknownLang: 'Langue inconnue',
  // logging in
  invalidEmail: 'Ce courriel ne semble pas valide',
  codeJustSent: 'Un code vient d\'être envoyé. Attends 30 secondes avant d\'en demander un autre.',
  tooManyCodes: 'Trop de codes demandés. Réessaie dans une heure.',
  tooManyCodesDevice: 'Trop de codes demandés depuis cet appareil. Réessaie dans une heure.',
  emailInNoGroup: 'Ce courriel ne fait partie d\'aucun groupe. Demande une invitation à un organisateur, ou crée ton propre groupe.',
  noMailForYourGroups: 'Tes groupes n\'ont pas encore d\'envoi de courriels configuré. Demande à un organisateur de l\'ajouter dans Organiser → Courriels.',
  codeExpired: 'Ce code est expiré. Demandes-en un nouveau.',
  tooManyTries: 'Trop d\'essais. Demande un nouveau code.',
  wrongCodeLast: 'Code incorrect. Demande un nouveau code.',
  wrongCode: 'Code incorrect. Vérifie et réessaie.',
  memberLinkUsed: 'Ce lien a déjà servi ou a été remplacé. Demande un nouveau lien à ton organisateur.',
  deviceLinkExpired: 'Ce lien a expiré ou a déjà servi. Crée-en un nouveau depuis ton autre appareil.',
  returnRefused: 'Adresse de retour refusée',
  // creating a group
  groupNameRequired: 'Donne un nom à ton groupe',
  yourNameRequired: 'Indique ton nom',
  firstMealTitleRequired: 'Donne un titre à ton premier repas',
  createCodeExpired: 'Ce code est expiré. Recommence la création.',
  createTooManyTries: 'Trop d\'essais. Recommence la création.',
  tooManyGroupsDevice: 'Trop de groupes créés depuis cet appareil. Réessaie dans une heure.',
  // email settings and sending
  configKeyMissing: 'Le secret CONFIG_KEY n\'est pas configuré.',
  mailFromInvalid: 'L\'adresse d\'envoi doit ressembler à « Nom <repas@mondomaine.ca> »',
  resendKeyInvalid: 'La clé Resend commence par « re_ ». Copie-la depuis resend.com → API Keys.',
  noMailConfigured: 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.',
  tooManyMailsToday: 'Trop de courriels envoyés aujourd\'hui. Réessaie demain.',
  resendRefused: (p: { detail: string }) => `Resend a refusé le courriel${p.detail ? ' : ' + p.detail : ''}. Vérifie la clé et que le domaine de l'adresse d'envoi est vérifié chez Resend.`,
  mailFailed: 'Le courriel n\'a pas pu être envoyé. Réessaie dans un moment.',
  groupMailKeyRequired: 'Entre la clé Resend du groupe',
  addEmailForTest: 'Ajoute ton courriel pour recevoir le courriel test',
  // groups and members
  noMealYet: 'Ce groupe n\'a pas encore de repas.',
  noMealForYou: 'Aucun repas de ce groupe ne t\'est destiné pour l\'instant.',
  ownerCannotLeave: 'Tu es le propriétaire de ce groupe : tu ne peux pas le quitter.',
  onlyOrganizerLeaving: 'Tu es le seul organisateur : nomme quelqu\'un d\'autre avant de partir.',
  memberNotFound: 'Membre introuvable',
  memberNoEmail: 'Ce membre n\'a pas de courriel',
  memberInactive: 'Ce membre est inactif',
  photoTooBig: 'Cette photo est trop lourde',
  avatarInvalid: 'Avatar non valide',
  noPhoto: 'Pas de photo',
  nothingToSave: 'Rien à enregistrer',
  dietSelfOnly: 'Chacun indique lui-même ses besoins alimentaires',
  // meals
  mealOrganizersOnly: 'Réservé aux organisateurs de ce repas',
  cannotOrganize: (p: { name: string }) => `${p.name} ne peut pas organiser un repas`,
  mealKeepsOrganizer: 'Un repas garde au moins un organisateur',
  askAdultToCreate: 'Demande à un adulte du groupe de créer ce repas',
  mealTitleRequired: 'Donne un titre au repas',
  tooManyMeals: 'Ce groupe a atteint 300 repas',
  groupKeepsMeal: 'Un groupe garde au moins un repas',
  notInvited: (p: { name: string }) => `${p.name} n'est pas invité à ce repas`,
  unknownAnswer: 'Réponse inconnue',
  audienceEmpty: 'Choisis au moins une famille ou une personne à inviter',
  mealNotPast: 'Ce repas n\'est pas encore passé',
  checkSomeone: 'Coche au moins une personne',
  mealNotFound: 'Ce repas n\'existe pas',
  mealLocked: 'Ce repas est verrouillé. Demande à un organisateur.',
  mealGuestsOnly: 'Ce repas est réservé à ses invités',
  // categories and dishes
  categoryRequired: 'Il faut au moins une catégorie',
  categoryNameRequired: 'Chaque catégorie doit avoir un nom',
  categoryHasDishes: 'Une catégorie qui contient déjà des plats ne peut pas être supprimée',
  unknownCategory: 'Catégorie inconnue',
  dishNameRequired: 'Donne au moins un nom à ton plat',
  dishGone: 'Ce plat n\'existe plus',
  dishesActForOnly: 'Tu peux seulement gérer tes plats, ceux de ton conjoint et ceux des enfants dont tu es responsable',
  unknownReaction: 'Réaction inconnue',
  recipeUrlInvalid: 'Le lien de la recette n\'est pas une adresse web valide',
  recipeUrlHttp: 'Le lien de la recette doit être une adresse web (https://…)',
  // refusals of the shared group code (commun/), translated here until it has message keys of its own
  groupGone: 'Ce groupe n\'existe plus',
  notMember: 'Tu ne fais pas partie de ce groupe. Demande une invitation à son organisateur.',
  groupOrganizersOnly: 'Réservé aux organisateurs du groupe',
  ownerNotRemovable: 'Le propriétaire du groupe ne peut pas en être retiré.',
  ownerOnlyDemote: 'Seul le propriétaire du groupe peut se retirer le rôle d\'organisateur ou se désactiver.',
  familyNameRequired: 'Chaque famille doit avoir un nom',
  keepOneOrganizer: 'Il doit rester au moins un organisateur',
  nameRequired: 'Il faut un nom',
  partnerMustBeActive: 'Le conjoint doit être un membre actif',
  removeMemoryFirst: 'Retire d\'abord la mention « en mémoire »',
  notOwnPartner: 'Une personne ne peut pas être son propre conjoint',
  cannotBeGuardian: (p: { name: string }) => `${p.name} ne peut pas être responsable : il faut un membre actif qui se connecte`,
  tooManyMembers: (p: { n: string }) => `Ce groupe a atteint ${p.n} membres`,
  emailTaken: (p: { name: string }) => `Ce courriel est déjà utilisé par ${p.name}`,
  tooManyGroupsToday: 'Trop de groupes créés aujourd\'hui. Réessaie demain.'
};
export type ErrorMessages = typeof fr;
export type ErrorKey = keyof ErrorMessages;

const en: ErrorMessages = {
  jsonExpected: 'JSON expected',
  loginRequired: 'Please log in',
  unknownRoute: 'Unknown route',
  serverError: 'Server error',
  unknownLang: 'Unknown language',
  invalidEmail: 'This email does not look valid',
  codeJustSent: 'A code was just sent. Wait 30 seconds before asking for another one.',
  tooManyCodes: 'Too many codes requested. Try again in an hour.',
  tooManyCodesDevice: 'Too many codes requested from this device. Try again in an hour.',
  emailInNoGroup: 'This email is not part of any group. Ask an organizer for an invitation, or create your own group.',
  noMailForYourGroups: 'Your groups do not send emails yet. Ask an organizer to set it up in Organize → Emails.',
  codeExpired: 'This code has expired. Ask for a new one.',
  tooManyTries: 'Too many tries. Ask for a new code.',
  wrongCodeLast: 'Wrong code. Ask for a new code.',
  wrongCode: 'Wrong code. Check it and try again.',
  memberLinkUsed: 'This link was already used or was replaced. Ask your organizer for a new link.',
  deviceLinkExpired: 'This link has expired or was already used. Make a new one from your other device.',
  returnRefused: 'Return address refused',
  groupNameRequired: 'Give your group a name',
  yourNameRequired: 'Enter your name',
  firstMealTitleRequired: 'Give your first meal a title',
  createCodeExpired: 'This code has expired. Start the group over.',
  createTooManyTries: 'Too many tries. Start the group over.',
  tooManyGroupsDevice: 'Too many groups created from this device. Try again in an hour.',
  configKeyMissing: 'The CONFIG_KEY secret is not set.',
  mailFromInvalid: 'The sender address should look like “Name <meals@mydomain.com>”',
  resendKeyInvalid: 'A Resend key starts with “re_”. Copy it from resend.com → API Keys.',
  noMailConfigured: 'This group does not send emails. An organizer can set it up in Organize → Emails.',
  tooManyMailsToday: 'Too many emails sent today. Try again tomorrow.',
  resendRefused: p => `Resend refused the email${p.detail ? ': ' + p.detail : ''}. Check the key, and that the domain of the sender address is verified at Resend.`,
  mailFailed: 'The email could not be sent. Try again in a moment.',
  groupMailKeyRequired: 'Enter the group\'s Resend key',
  addEmailForTest: 'Add your email to receive the test email',
  noMealYet: 'This group has no meal yet.',
  noMealForYou: 'No meal of this group is meant for you yet.',
  ownerCannotLeave: 'You own this group: you cannot leave it.',
  onlyOrganizerLeaving: 'You are the only organizer: name someone else before leaving.',
  memberNotFound: 'Member not found',
  memberNoEmail: 'This member has no email',
  memberInactive: 'This member is inactive',
  photoTooBig: 'This photo is too large',
  avatarInvalid: 'Invalid avatar',
  noPhoto: 'No photo',
  nothingToSave: 'Nothing to save',
  dietSelfOnly: 'Everyone enters their own dietary needs',
  mealOrganizersOnly: 'For this meal\'s organizers only',
  cannotOrganize: p => `${p.name} cannot organize a meal`,
  mealKeepsOrganizer: 'A meal keeps at least one organizer',
  askAdultToCreate: 'Ask an adult of the group to create this meal',
  mealTitleRequired: 'Give the meal a title',
  tooManyMeals: 'This group has reached 300 meals',
  groupKeepsMeal: 'A group keeps at least one meal',
  notInvited: p => `${p.name} is not invited to this meal`,
  unknownAnswer: 'Unknown answer',
  audienceEmpty: 'Choose at least one family or one person to invite',
  mealNotPast: 'This meal is not over yet',
  checkSomeone: 'Check at least one person',
  mealNotFound: 'This meal does not exist',
  mealLocked: 'This meal is locked. Ask an organizer.',
  mealGuestsOnly: 'This meal is for its guests only',
  categoryRequired: 'At least one category is needed',
  categoryNameRequired: 'Every category needs a name',
  categoryHasDishes: 'A category that already has dishes cannot be deleted',
  unknownCategory: 'Unknown category',
  dishNameRequired: 'Give your dish at least one name',
  dishGone: 'This dish no longer exists',
  dishesActForOnly: 'You can only manage your dishes, your partner\'s and those of the children you are responsible for',
  unknownReaction: 'Unknown reaction',
  recipeUrlInvalid: 'The recipe link is not a valid web address',
  recipeUrlHttp: 'The recipe link must be a web address (https://…)',
  groupGone: 'This group no longer exists',
  notMember: 'You are not part of this group. Ask its organizer for an invitation.',
  groupOrganizersOnly: 'For the group\'s organizers only',
  ownerNotRemovable: 'The group\'s owner cannot be removed from it.',
  ownerOnlyDemote: 'Only the group\'s owner can give up the organizer role or deactivate themselves.',
  familyNameRequired: 'Every family needs a name',
  keepOneOrganizer: 'At least one organizer must remain',
  nameRequired: 'A name is needed',
  partnerMustBeActive: 'The partner must be an active member',
  removeMemoryFirst: 'First remove the “in memory” mention',
  notOwnPartner: 'Nobody can be their own partner',
  cannotBeGuardian: p => `${p.name} cannot be responsible: it takes an active member who logs in`,
  tooManyMembers: p => `This group has reached ${p.n} members`,
  emailTaken: p => `This email is already used by ${p.name}`,
  tooManyGroupsToday: 'Too many groups created today. Try again tomorrow.'
};
export const ERRORS: Record<Lang, ErrorMessages> = { fr, en };

/** The parameters an error message takes: none for a plain string. */
export type ErrorParams<K extends ErrorKey> = ErrorMessages[K] extends (p: infer P) => string ? [P] : [];

export function errorText(lang: Lang, key: ErrorKey, params?: object): string {
  const m = ERRORS[lang][key] as string | ((p: object) => string);
  return typeof m === 'function' ? m(params || {}) : m;
}

/** The shared group code (commun/) still refuses with French sentences: find their key, until it has keys of its own. */
const COMMON_REFUSALS: [RegExp, ErrorKey, string?][] = [
  [/^Ce courriel ne semble pas valide$/, 'invalidEmail'],
  [/^Chaque famille doit avoir un nom$/, 'familyNameRequired'],
  [/^Donne un nom à ton groupe$/, 'groupNameRequired'],
  [/^Il doit rester au moins un organisateur$/, 'keepOneOrganizer'],
  [/^Il faut un nom$/, 'nameRequired'],
  [/^Indique ton nom$/, 'yourNameRequired'],
  [/^Le conjoint doit être un membre actif$/, 'partnerMustBeActive'],
  [/^Retire d'abord la mention/, 'removeMemoryFirst'],
  [/^Une personne ne peut pas être son propre conjoint$/, 'notOwnPartner'],
  [/^(.+) ne peut pas être responsable/, 'cannotBeGuardian', 'name'],
  [/^Ce groupe a atteint (\d+) membres$/, 'tooManyMembers', 'n'],
  [/^Le propriétaire du groupe ne peut pas en être retiré/, 'ownerNotRemovable'],
  [/^Réservé aux organisateurs du groupe$/, 'groupOrganizersOnly'],
  [/^Seul le propriétaire du groupe peut/, 'ownerOnlyDemote'],
  [/^Tu ne fais pas partie de ce groupe/, 'notMember'],
  [/^Ce groupe n'existe plus$/, 'groupGone'],
  [/^Membre introuvable$/, 'memberNotFound'],
  [/^Ce courriel est déjà utilisé par (.+)$/, 'emailTaken', 'name'],
  [/^Trop de groupes créés aujourd'hui/, 'tooManyGroupsToday']
];
export function commonRefusal(msg: string): { key: ErrorKey; params?: Record<string, string> } | null {
  for (const [re, key, param] of COMMON_REFUSALS) {
    const m = re.exec(msg);
    if (m) return { key, params: param ? { [param]: m[1] } : undefined };
  }
  return null;
}

// ---------- emails ----------

/** An email's text: its subject, the inside of its HTML body (see mailShell) and its plain text. */
export interface MailText {
  subject: string;
  html: string;
  text: string;
}
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const BIG_CODE = 'font-size:34px;font-weight:bold;letter-spacing:6px;text-align:center;background:#f6efe6;border-radius:12px;padding:14px';
const SMALL = 'color:#7a6355;font-size:14px';
const button = (url: string, label: string) => `<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">${esc(label)}</a></p>`;

interface Mails {
  appName: { potluck: string; christmas: string };
  loginCode(p: { code: string; app: string; host: string; minutes: number }): MailText;
  createCode(p: { code: string; group: string; memberName: string; minutes: number }): MailText;
  invite(p: { name: string; inviter: string; meal: string | null; url: string; email: string; canReply: boolean; group: string }): MailText;
  /** "jeudi 24 décembre, chez Julie": the date and place of a meal, either may be missing. */
  when(p: { date: string | null; place: string | null }): string;
  announce(p: { first: string; inviter: string; title: string; when: string; note: string | null; dishes: number; url: string; email: string; canReply: boolean }): MailText;
  reminder(p: { first: string; title: string; when: string; dishes: number; answered: boolean; mine: number; url: string; email: string; canReply: boolean }): MailText;
  testMail(p: { name: string; group: string; from: string }): MailText;
}

const MAILS: Record<Lang, Mails> = {
  fr: {
    appName: { potluck: 'Potluck', christmas: 'Menu de Noël' },
    loginCode: ({ code, app, host, minutes }) => ({
      subject: `Ton code de connexion : ${code}`,
      html: `<p>Bonjour,</p><p>Voici ton code pour te connecter au site ${esc(app)} (${esc(host)}) :</p>
<p style="${BIG_CODE}">${code}</p>
<p style="${SMALL}">Il est valide ${minutes} minutes. Si tu n'as rien demandé, ignore ce courriel.</p>`,
      text: `Ton code de connexion à ${app} : ${code}\nIl est valide ${minutes} minutes. Si tu n'as rien demandé, ignore ce courriel.`
    }),
    createCode: ({ code, group, memberName, minutes }) => ({
      subject: `Ton code pour créer « ${group} » : ${code}`,
      html: `<p>Bonjour ${esc(memberName)},</p><p>Voici ton code pour créer le groupe « ${esc(group)} » :</p>
<p style="${BIG_CODE}">${code}</p>
<p style="${SMALL}">Ce courriel est parti avec ta propre configuration Resend : elle fonctionne. Le code est valide ${minutes} minutes.</p>`,
      text: `Ton code pour créer « ${group} » : ${code}\nIl est valide ${minutes} minutes.`
    }),
    invite: ({ name, inviter, meal, url, email, canReply, group }) => {
      const what = meal ? `« ${meal} »` : 'le prochain repas';
      return {
        subject: `${inviter} t'invite : ${meal || group}`,
        html: `<p>Bonjour ${esc(name)},</p>
<p>${esc(inviter)} t'invite à dire ce que tu apportes pour ${esc(what)}, et à voir ce que les autres préparent.</p>
${button(url, 'Voir le menu')}
<p style="${SMALL}">Pour te connecter, entre ton courriel (${esc(email)}) : tu recevras un code à 6 chiffres. Pas de mot de passe.</p>${canReply ? `<p style="${SMALL}">Une question ? Réponds simplement à ce courriel : ${esc(inviter)} le recevra.</p>` : ''}`,
        text: `Bonjour ${name},\n\n${inviter} t'invite à dire ce que tu apportes pour ${what} : ${url}\nConnecte-toi avec ton courriel (${email}) : tu recevras un code à 6 chiffres.${canReply ? `\nUne question ? Réponds à ce courriel : ${inviter} le recevra.` : ''}`
      };
    },
    when: ({ date, place }) => [date ? new Date(date + 'T12:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '',
      place ? `chez ${place.replace(/^chez\s+/i, '')}` : ''].filter(Boolean).join(', '),
    announce: ({ first, inviter, title, when, note, dishes, url, email, canReply }) => {
      const opinion = 'Jette un œil aux plats déjà proposés et donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun peut ajuster ses quantités, ou sa recette.';
      return {
        subject: `${title}${when ? ' · ' + when : ''}`,
        html: `<p>Bonjour ${esc(first)},</p>
<p>${esc(inviter)} t'invite à <b>${esc(title)}</b>${when ? ` : ${esc(when)}` : ''}.</p>
${note ? `<p style="white-space:pre-line;background:#f6efe6;border-radius:12px;padding:12px">${esc(note)}</p>` : ''}
<p>Dis-nous si tu seras là et ce que tu apportes.${dishes ? ` ${esc(opinion)}` : ' Quand les plats arriveront, donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun pourra ajuster ses quantités.'}</p>
${button(url, 'Voir le repas')}
<p style="${SMALL}">Pour te connecter, entre ton courriel (${esc(email)}) : tu recevras un code à 6 chiffres.${canReply ? ' Une question ? Réponds simplement à ce courriel.' : ''}</p>`,
        text: `Bonjour ${first},\n\n${inviter} t'invite à ${title}${when ? ' : ' + when : ''}.\n${note ? note + '\n' : ''}Dis-nous si tu seras là et ce que tu apportes : ${url}`
      };
    },
    reminder: ({ first, title, when, dishes, answered, mine, url, email, canReply }) => {
      const opinion = 'Jette un œil aux plats déjà proposés et donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun peut ajuster ses quantités, ou sa recette.';
      const todo = [!answered && !mine ? 'Dis-nous si tu seras là' : '', !mine ? 'propose ce que tu apportes' : ''].filter(Boolean);
      const todoTxt = todo.length ? todo.join(' et ').replace(/^p/, 'P') + '.' : '';
      const s = dishes > 1 ? 's' : '';
      return {
        subject: `Rappel · ${title}${when ? ' · ' + when : ''}`,
        html: `<p>Bonjour ${esc(first)},</p>
<p>Le menu de <b>${esc(title)}</b>${when ? ` (${esc(when)})` : ''} prend forme : ${dishes} plat${s} proposé${s} jusqu'ici.</p>
<p>${esc(opinion)}</p>
${todoTxt ? `<p><b>${esc(todoTxt)}</b></p>` : ''}
${button(url, 'Voir le menu')}
<p style="${SMALL}">Pour te connecter, entre ton courriel (${esc(email)}) : tu recevras un code à 6 chiffres.${canReply ? ' Une question ? Réponds simplement à ce courriel.' : ''}</p>`,
        text: `Bonjour ${first},\n\nLe menu de ${title}${when ? ' (' + when + ')' : ''} prend forme : ${dishes} plat(s) proposé(s) jusqu'ici.\n${opinion}\n${todoTxt ? todoTxt + '\n' : ''}${url}`
      };
    },
    testMail: ({ name, group, from }) => ({
      subject: `Courriel test : ${group}`,
      html: `<p>Bonjour ${esc(name)},</p><p>Ça fonctionne : les codes de connexion et les invitations du groupe « ${esc(group)} » partiront maintenant de <b>${esc(from)}</b>.</p>`,
      text: `Ça fonctionne : les courriels du groupe « ${group} » partiront de ${from}.`
    })
  },
  en: {
    appName: { potluck: 'Potluck', christmas: 'Christmas Menu' },
    loginCode: ({ code, app, host, minutes }) => ({
      subject: `Your login code: ${code}`,
      html: `<p>Hello,</p><p>Here is your code to log in to ${esc(app)} (${esc(host)}):</p>
<p style="${BIG_CODE}">${code}</p>
<p style="${SMALL}">It is valid for ${minutes} minutes. If you did not ask for it, ignore this email.</p>`,
      text: `Your login code for ${app}: ${code}\nIt is valid for ${minutes} minutes. If you did not ask for it, ignore this email.`
    }),
    createCode: ({ code, group, memberName, minutes }) => ({
      subject: `Your code to create “${group}”: ${code}`,
      html: `<p>Hello ${esc(memberName)},</p><p>Here is your code to create the group “${esc(group)}”:</p>
<p style="${BIG_CODE}">${code}</p>
<p style="${SMALL}">This email was sent with your own Resend settings: they work. The code is valid for ${minutes} minutes.</p>`,
      text: `Your code to create “${group}”: ${code}\nIt is valid for ${minutes} minutes.`
    }),
    invite: ({ name, inviter, meal, url, email, canReply, group }) => {
      const what = meal ? `“${meal}”` : 'the next meal';
      return {
        subject: `${inviter} invites you: ${meal || group}`,
        html: `<p>Hello ${esc(name)},</p>
<p>${esc(inviter)} invites you to say what you are bringing to ${esc(what)}, and to see what the others are making.</p>
${button(url, 'See the menu')}
<p style="${SMALL}">To log in, enter your email (${esc(email)}): you will get a 6-digit code. No password.</p>${canReply ? `<p style="${SMALL}">A question? Just reply to this email: ${esc(inviter)} will get it.</p>` : ''}`,
        text: `Hello ${name},\n\n${inviter} invites you to say what you are bringing to ${what}: ${url}\nLog in with your email (${email}): you will get a 6-digit code.${canReply ? `\nA question? Reply to this email: ${inviter} will get it.` : ''}`
      };
    },
    when: ({ date, place }) => [date ? new Date(date + 'T12:00').toLocaleDateString('en-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '',
      place ? `at ${place.replace(/^(chez|at)\s+/i, '')}` : ''].filter(Boolean).join(', '),
    announce: ({ first, inviter, title, when, note, dishes, url, email, canReply }) => {
      const opinion = 'Have a look at the dishes already offered and give your opinion (❤️ 🤤 😍 🤔 🙅): depending on the enthusiasm, everyone can adjust their quantities, or their recipe.';
      return {
        subject: `${title}${when ? ' · ' + when : ''}`,
        html: `<p>Hello ${esc(first)},</p>
<p>${esc(inviter)} invites you to <b>${esc(title)}</b>${when ? `: ${esc(when)}` : ''}.</p>
${note ? `<p style="white-space:pre-line;background:#f6efe6;border-radius:12px;padding:12px">${esc(note)}</p>` : ''}
<p>Tell us whether you will be there and what you are bringing.${dishes ? ` ${esc(opinion)}` : ' When the dishes come in, give your opinion (❤️ 🤤 😍 🤔 🙅): depending on the enthusiasm, everyone can adjust their quantities.'}</p>
${button(url, 'See the meal')}
<p style="${SMALL}">To log in, enter your email (${esc(email)}): you will get a 6-digit code.${canReply ? ' A question? Just reply to this email.' : ''}</p>`,
        text: `Hello ${first},\n\n${inviter} invites you to ${title}${when ? ': ' + when : ''}.\n${note ? note + '\n' : ''}Tell us whether you will be there and what you are bringing: ${url}`
      };
    },
    reminder: ({ first, title, when, dishes, answered, mine, url, email, canReply }) => {
      const opinion = 'Have a look at the dishes already offered and give your opinion (❤️ 🤤 😍 🤔 🙅): depending on the enthusiasm, everyone can adjust their quantities, or their recipe.';
      const todo = [!answered && !mine ? 'Tell us whether you will be there' : '', !mine ? 'offer what you are bringing' : ''].filter(Boolean);
      const todoTxt = todo.length ? todo.join(' and ').replace(/^o/, 'O') + '.' : '';
      return {
        subject: `Reminder · ${title}${when ? ' · ' + when : ''}`,
        html: `<p>Hello ${esc(first)},</p>
<p>The menu of <b>${esc(title)}</b>${when ? ` (${esc(when)})` : ''} is taking shape: ${dishes} dish${dishes === 1 ? '' : 'es'} offered so far.</p>
<p>${esc(opinion)}</p>
${todoTxt ? `<p><b>${esc(todoTxt)}</b></p>` : ''}
${button(url, 'See the menu')}
<p style="${SMALL}">To log in, enter your email (${esc(email)}): you will get a 6-digit code.${canReply ? ' A question? Just reply to this email.' : ''}</p>`,
        text: `Hello ${first},\n\nThe menu of ${title}${when ? ' (' + when + ')' : ''} is taking shape: ${dishes} dish(es) offered so far.\n${opinion}\n${todoTxt ? todoTxt + '\n' : ''}${url}`
      };
    },
    testMail: ({ name, group, from }) => ({
      subject: `Test email: ${group}`,
      html: `<p>Hello ${esc(name)},</p><p>It works: the login codes and invitations of the group “${esc(group)}” will now be sent from <b>${esc(from)}</b>.</p>`,
      text: `It works: the emails of the group “${group}” will be sent from ${from}.`
    })
  }
};
export const mails = (lang: Lang): Mails => MAILS[lang];

// ---------- other text ----------

/** The dish categories of a new group. The shared code creates them in French; an English group gets these names. */
export const DEFAULT_CATEGORY_NAMES: Record<Lang, string[]> = {
  fr: ['Entrées', 'Plats principaux', 'Accompagnements', 'Salades', 'Desserts', 'Boissons', 'Autres'],
  en: ['Appetizers', 'Main dishes', 'Sides', 'Salads', 'Desserts', 'Drinks', 'Other']
};

/** "Famille Gagnon", "Famille Tremblay + 2 personnes", "3 personnes"; null = the whole group. */
export function forWhoText(lang: Lang, a: Audience | null, families: FamilyName[]): string | null {
  if (!a) return null;
  const fr = lang === 'fr';
  const people = (n: number) => fr ? `${n} personne${n > 1 ? 's' : ''}` : `${n} ${n === 1 ? 'person' : 'people'}`;
  if (!a.all && !a.families.length) return people(a.add.length);
  const names = a.all ? [fr ? 'Tout le groupe' : 'The whole group'] : a.families.map(id => families.find(f => f.id === id)?.name).filter(Boolean);
  const plus = a.add.length, minus = a.remove.length;
  return (names.join(fr ? ' et ' : ' and ') || (fr ? 'Quelques personnes' : 'A few people'))
    + (plus ? ` + ${people(plus)}` : '') + (minus ? (fr ? ` (sauf ${minus})` : ` (except ${minus})`) : '');
}

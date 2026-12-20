// What the server says to people: API errors and emails. The sentences are in locales/server/<lang>.json (ICU
// MessageFormat), translated by the shared runtime of descaps-common; the language comes from the request (pickLang, with the account's choice).
// Refusals of the shared group code, default category names and the "for whom" line of a meal come from descaps-common.
//
// Errors are thrown by key (fail(400, 'invalidEmail')); the router answers { error: <message>, code: <key> }
// in the language of the request. Emails are written in the language of the person who gets them when their account has one,
// else in that of the person who triggers them.
import { createI18n, formatDate, type Lang, type Params } from 'descaps-common/i18n';
import { h as esc, htmlMessage } from '../shared/html.ts';
import fr from '../locales/server/fr.json' with { type: 'json' };
import en from '../locales/server/en.json' with { type: 'json' };
import es from '../locales/server/es.json' with { type: 'json' };
import pt from '../locales/server/pt.json' with { type: 'json' };
import de from '../locales/server/de.json' with { type: 'json' };
import it from '../locales/server/it.json' with { type: 'json' };
import zh from '../locales/server/zh.json' with { type: 'json' };
import ja from '../locales/server/ja.json' with { type: 'json' };
import ru from '../locales/server/ru.json' with { type: 'json' };
import ko from '../locales/server/ko.json' with { type: 'json' };
import hi from '../locales/server/hi.json' with { type: 'json' };
import ht from '../locales/server/ht.json' with { type: 'json' };

export type ServerKey = keyof typeof fr;
/** The server's catalogs, one per language. */
export const SERVER_CATALOGS = { fr, en, es, pt, de, it, zh, ja, ru, ko, hi, ht };
export const { t } = createI18n<ServerKey>(SERVER_CATALOGS);

// ---------- API errors ----------
type ErrorOf<K> = K extends `error.${infer E}` ? E : never;
export type ErrorKey = ErrorOf<ServerKey>;
export const errorText = (lang: Lang, key: ErrorKey, params?: Params): string => t(lang, `error.${key}`, params);

// ---------- emails ----------

/** An email's text: its subject, the inside of its HTML body (see mailShell) and its plain text. */
export interface MailText {
  subject: string;
  html: string;
  text: string;
}
const BIG_CODE = 'font-size:34px;font-weight:bold;letter-spacing:6px;text-align:center;background:#f6efe6;border-radius:12px;padding:14px';
const SMALL = 'color:#7a6355;font-size:14px';
const NOTE = 'white-space:pre-line;background:#f6efe6;border-radius:12px;padding:12px';
const button = (url: string, label: string) => `<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">${esc(label)}</a></p>`;
const p = (html: string, style?: string) => `<p${style ? ` style="${style}"` : ''}>${html}</p>`;

/** The emails of a language. */
export function mails(lang: Lang) {
  const say = (key: ServerKey, params?: Params) => t(lang, key, params);
  /** A message with some values in bold, as HTML. */
  const bold = (key: ServerKey, boldParams: Record<string, string>, params: Params = {}) =>
    htmlMessage(x => say(key, x), Object.fromEntries(Object.entries(boldParams).map(([k, v]) => [k, `<b>${esc(v)}</b>`])), params);
  /** How to log in, and that a reply reaches the sender. */
  const login = (email: string, canReply: boolean) => p(esc(say('mail.howToLogin', { email }) + (canReply ? ' ' + say('mail.reply') : '')), SMALL);
  // "chez Luc" typed as the place: not "chez chez Luc" (nor "en casa de en casa de Luc").
  const prefix = say('mail.at', { place: '' }).trim().toLowerCase();
  const unprefixed = (place: string) => (prefix && place.toLowerCase().startsWith(prefix + ' ') ? place.slice(prefix.length) : place).replace(/^(chez|at)\s+/i, '').trim();
  return {
    appName: (christmas: boolean): string => say(christmas ? 'mail.appName.christmas' : 'mail.appName.potluck'),
    loginCode: ({ code, app, host, minutes }: { code: string; app: string; host: string; minutes: number }): MailText => ({
      subject: say('mail.loginCode.subject', { code }),
      html: p(esc(say('mail.hello'))) + p(esc(say('mail.loginCode.intro', { app, host }))) + p(code, BIG_CODE)
        + p(esc(`${say('mail.validFor', { minutes })} ${say('mail.ignore')}`), SMALL),
      text: `${say('mail.loginCode.text', { app, code })}\n${say('mail.validFor', { minutes })} ${say('mail.ignore')}`
    }),
    createCode: ({ code, group, memberName, minutes }: { code: string; group: string; memberName: string; minutes: number }): MailText => ({
      subject: say('mail.createCode.subject', { group, code }),
      html: p(esc(say('mail.helloName', { name: memberName }))) + p(esc(say('mail.createCode.intro', { group }))) + p(code, BIG_CODE)
        + p(esc(`${say('mail.createCode.works')} ${say('mail.validFor', { minutes })}`), SMALL),
      text: `${say('mail.createCode.subject', { group, code })}\n${say('mail.validFor', { minutes })}`
    }),
    invite: ({ name, inviter, meal, url, email, canReply, group }: { name: string; inviter: string; meal: string | null; url: string; email: string; canReply: boolean; group: string }): MailText => {
      const body = meal ? say('mail.invite.body', { inviter, meal }) : say('mail.invite.bodyNextMeal', { inviter });
      return {
        subject: say('mail.invite.subject', { inviter, what: meal || group }),
        html: p(esc(say('mail.helloName', { name }))) + p(esc(body)) + button(url, say('mail.seeMenu'))
          + p(esc(`${say('mail.howToLogin', { email })} ${say('mail.noPassword')}`), SMALL) + (canReply ? p(esc(say('mail.replyTo', { name: inviter })), SMALL) : ''),
        text: `${say('mail.helloName', { name })}\n\n${body}\n${url}\n${say('mail.howToLogin', { email })}${canReply ? `\n${say('mail.replyTo', { name: inviter })}` : ''}`
      };
    },
    /** "jeudi 24 décembre, chez Julie": the date and place of a meal, either may be missing. */
    when: ({ date, place }: { date: string | null; place: string | null }): string => [
      date ? formatDate(lang, date, { weekday: 'long', day: 'numeric', month: 'long' }) : '',
      place ? say('mail.at', { place: unprefixed(place) }) : ''
    ].filter(Boolean).join(', '),
    announce: ({ first, inviter, title, when, note, dishes, url, email, canReply }: { first: string; inviter: string; title: string; when: string; note: string | null; dishes: number; url: string; email: string; canReply: boolean }): MailText => {
      const invites = when ? 'mail.announce.invitesWhen' : 'mail.announce.invites';
      const opinion = say(dishes ? 'mail.opinion' : 'mail.announce.opinionLater');
      return {
        subject: `${title}${when ? ' · ' + when : ''}`,
        html: p(esc(say('mail.helloName', { name: first }))) + p(bold(invites, { title }, { inviter, when }))
          + (note ? p(esc(note), NOTE) : '') + p(esc(`${say('mail.announce.tellUs')} ${opinion}`))
          + button(url, say('mail.seeMeal')) + login(email, canReply),
        text: `${say('mail.helloName', { name: first })}\n\n${say(invites, { inviter, title, when })}\n${note ? note + '\n' : ''}${say('mail.announce.tellUs')}\n${url}`
      };
    },
    reminder: ({ first, title, when, dishes, answered, mine, url, email, canReply }: { first: string; title: string; when: string; dishes: number; answered: boolean; mine: number; url: string; email: string; canReply: boolean }): MailText => {
      const shaping = when ? 'mail.reminder.shapingWhen' : 'mail.reminder.shaping';
      const todo = mine ? '' : say(answered ? 'mail.reminder.todoDish' : 'mail.reminder.todoBoth');
      return {
        subject: `${say('mail.reminder.subject', { title })}${when ? ' · ' + when : ''}`,
        html: p(esc(say('mail.helloName', { name: first }))) + p(bold(shaping, { title }, { when, dishes })) + p(esc(say('mail.opinion')))
          + (todo ? p(`<b>${esc(todo)}</b>`) : '') + button(url, say('mail.seeMenu')) + login(email, canReply),
        text: `${say('mail.helloName', { name: first })}\n\n${say(shaping, { title, when, dishes })}\n${say('mail.opinion')}\n${todo ? todo + '\n' : ''}${url}`
      };
    },
    testMail: ({ name, group, from }: { name: string; group: string; from: string }): MailText => ({
      subject: say('mail.test.subject', { group }),
      html: p(esc(say('mail.helloName', { name }))) + p(bold('mail.test.body', { from }, { group })),
      text: say('mail.test.body', { group, from })
    })
  };
}
export type Mails = ReturnType<typeof mails>;

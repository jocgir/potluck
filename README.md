# Potluck: the meal where everyone brings something

*[Version française : LISEZMOI.md](LISEZMOI.md)*

https://potluck.descaps.ca, and its holiday edition, https://menu-noel.descaps.ca. The app speaks French, English, Spanish, Portuguese, German, Italian, Chinese, Japanese, Russian, Korean, Hindi and Haitian Creole (see [Languages](#languages)).

Anyone can create a **group** (a family, friends, a team, neighbours) and invite members to it. A group organizes **meals** (a Christmas Eve dinner, a sugar shack outing, a team lunch), each with its title, date, place and theme. Nothing in a group is visible to another group: not its members, not its meals, not its history.

- **The menu**: the meal's menu, grouped by category, with the fancy names in the spotlight. You can reveal the real names, react (❤️ Love it, 🤤 Can't wait, 😍 Favourite, 🤔 Not sure, 🙅 Not for me), print, or switch to **TV mode**. Each dish can have a **link to its recipe** (📖 Recipe, opened in a new tab); the cook adds or fixes it on their dishes of past meals too (✏️ in "Past meals"). Both only show the styled menu, fitted to the chosen number of pages (or screens): the text size adapts so everything fits. When printing you also choose portrait or landscape (letter size); in TV mode, several screens rotate every 20 seconds. Printing also offers **labels**: one card per dish (fancy name, real name, cook, particulars), 4, 6, 10, 18 or 24 per page, with dotted lines to cut, flat or folded as a tent card (except the 24, too small).
- **I'm bringing**: suggest a dish (category, real name, fancy name, note, particulars such as vegetarian or nut-free). The app warns when it looks like a dish already suggested, shows what is already in the category and points out empty categories. The 🎲 *Inspire me* button offers three fancy names to choose from, which hint at the dish without naming it (its shape, its ingredients, its category) in the meal's theme, never repeating an idea already seen (`shared/fancy.ts`). *My classics* redoes, in one click, a dish brought to another meal of the group.
- **Who brings what**: the dishes per person, and the list of those who have not suggested anything yet.
- **Past meals**: the group's other meals, with a search.
- **Organize** (organizers only): the meal (title, date, place, theme, note to guests, lock), a new meal, and **« Manage the group »** (see below).

The themes: Elegant, Christmas, Autumn and maple, Summer and BBQ, Spring and Easter, Halloween, Party.

The page refreshes itself every 20 seconds.

## Two addresses, one app

`menu-noel.descaps.ca` serves exactly the same app and the same database as `potluck.descaps.ca`, but with the Christmas theme fixed everywhere: the login screen, the home page, the meals and the emails carry the name "Menu de Noël", and the theme picker is hidden. A meal's saved theme is not changed. Its names are translated like the rest ("Menu de Noël", "Christmas Menu", "Weihnachtsmenü"…). To try this skin locally, add `?skin=noel` to the address (`?skin=` to remove it; the older `?habillage=` still works).

With `COOKIE_DOMAIN`, the login is valid on both addresses (and for Pigeon). A session opened on a single address before this sharing is set again for the whole domain on the next visit (the `pl_dom` cookie records that it was done). And when Pigeon asks who is logged in, Potluck looks for the session on every address in `SITES` before asking to log in.


## Logging in

Anyone can create an account, here or in another descaps.ca app (Pigeon, Popote): the account is shared, its code is in [descaps-common](https://github.com/jocgir/descaps-common) (`descaps-common/accounts`) and its tables are in this app's database. You enter your email, then either a password or a 6-digit code sent by email (valid 10 minutes). A new account can choose a password right away, or later in **account button → My account**. Once an account has a password, it signs in with it on every device and no code is offered any more. A forgotten password is recovered with an emailed code, which only sets a new one: it never signs in, and it ends every open session.

The sign-in form is descaps-common's, the same in Pigeon and Popote, in Potluck's look (`mountSignIn` from `descaps-common/ui/signin`, mounted by `src/ui/login.ts`): the address (the last one this browser used is prefilled), then its password or a code, with the strength hint under a new password, « Forgot password », « Use another address » and « Send the code again ». Potluck adds the note above it (an invitation, creating a group, another app waiting) and what follows signing in (accepting a personal link, the page that asked, going back to the other app). Its server is descaps-common's `signInApi`, on Potluck's routes `/api/auth/start`, `code`, `password`, `reset` and `reset-finish` (`server/login.ts`), with Potluck's own session cookie and emails. A language change reloads the page: the form starts again at the address, the address kept.

**Signing in never makes anyone a member of a group.** A person is a member of a group when one of their account's **confirmed** addresses is the email of an active member of that group. **My account** lists the addresses: you add one, it counts once confirmed with the code it receives, and you can make it the main one or remove it.

**My account** (the round account button of the header → My account) is descaps-common's page, the same in Pigeon and Popote, drawn in Potluck's look inside its dialog (`mountAccountPage` from `descaps-common/ui/account`, `src/ui/account.ts`): the addresses, the password (with a strength hint), the language, the account's images (up to 6; one default, and « the image used here » for Potluck) and « Sign out of all my devices ». Its server is descaps-common's `accountApi`, mounted on `/api/account` (`server/login.ts`); its texts are descaps-common's, in the 12 languages. Choosing a language in it reloads the page in that language and opens the dialog again.

- **Personal link**: in **Organize → Members**, the 🔗 button creates a member's link. It only serves the first access: whoever opens it signs in or creates their account, and the confirmed address they use becomes the member's email. The link then no longer works; a new one can be made when needed, which cancels the old one. Older ties made by a link before this change, without an email, keep their access, and the app asks those people to add an address.
- **Creating a group** needs a signed-in account with a confirmed address (see [Emails](#emails-optional-each-group-has-its-own-resend-setup)).

The device then stays signed in for 6 months. For another device: **account button → My profile → Connect another device** gives a link valid for 15 minutes, **account button → My profile → Sign out my other devices** ends every other session, and **My account → Sign out of all my devices** ends them all, this one included. **account button → Sign out** ends the session in every app of descaps.ca (descaps-common's `signOut`: the session row goes, and the cookie is removed for the whole domain and for this host), so another account can sign in. The logo (in the header, and on the sign-in page) opens the other apps that share sign-in, for everyone, signed in or not (descaps-common's app switcher, `descaps-common/ui/apps`, drawn by `src/ui/nav.ts`): Potluck's home (`#/`) first, then Pigeon, Popote, Pep and Ensemble; they open signed in, in the same tab.

- A new password has 12 characters at least, is not built on the person's address, an app's name or a common word, and is not a known breached one (descaps-common's rules). Passwords are hashed with PBKDF2-SHA-256 (WebCrypto, 100,000 iterations, a salt per account, the count kept with the hash), over an HMAC of the password under a key derived from `ACCOUNTS_SECRET` (since descaps-common 1.5.0; older hashes are upgraded at the next sign-in). Codes are kept as an HMAC under the `ACCOUNTS_SECRET` secret, session tokens as their SHA-256 hash: nothing is stored in the clear.
- A code accepts at most 5 tries. Sending is limited: 30 seconds between two codes, 6 codes per hour per email and 15 per hour per IP address, and 90 account emails a day. A password accepts 10 wrong tries per 15 minutes per email (30 per IP address).
- The session token is in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. The API only accepts JSON, which blocks forms from other sites.
- Every request checks that the person is an active member of the requested group, and that the dish, meal, category or member concerned belongs to that group.
- Removing someone from a group removes their access. Their past dishes stay in the history.
- A member without an email (a child, for example) cannot log in, but an organizer can bring dishes for them.

## Sub-groups, guests and attendance

- **Sub-groups** (Organize → Sub-groups, in « Manage the group »): parts of the group, each with its own name ("The Gagnons", "The hockey team"), for example one household in a blended family, or the friends among the relatives. A person can be in several sub-groups. The database keeps its original names (`families`, `member_families`), so Pigeon and Popote read them unchanged.
- **A meal's guests** (Organize → This meal → Guests): the whole group (future members included), some sub-groups, or some people (start from the current list and tick or untick). For a past meal, this list is who was there (This meal → Present, ✏️ to change it, including former members and those in memoriam 🕊️); "Who brings what" shows the same people. As soon as sub-groups or members change, the list of past meals is frozen: a newcomer never appears in meals from before they arrived. A member only sees the meals where they, or one of their children, are invited or were present. Organizers see everything.
- **Theme**: a drop-down list; you only see the chosen theme.
- **Avatars**: in "My profile", everyone picks a photo (shrunk to 128 px in the browser, kept in the database) or an emoji; parents do it for their children, organizers for members who do not log in (Organize → Members → Edit). A member whose account has an image (**My account → Images**: the one chosen for Potluck, else the default) shows it instead of the member's photo or emoji; the others keep theirs. Otherwise, a coloured initial. Shown next to names (dishes, guests, members, profile button), not when printing.
- **Feedback on dishes**: a legend above the menu explains the reactions; in "My dishes", the cook sees the feedback received and a tip about the quantity. "📬 Reminder: come see the menu" (Organize → This meal) sends an email inviting people to give their feedback, and to answer or suggest a dish if they have not yet.
- **Past meals**: even when locked, everyone can edit their dishes (✏️ in "I'm bringing") to say what it really was; nobody can add or remove any.
- **Private meal** (a checkbox in This meal): only its guests (and their parents), its organizers and the group's see it. Otherwise the whole group sees the meal, but only guests can bring a dish.
- **Attendance**: each guest answers Present / Maybe / Absent on the menu; a parent answers for their children. The allergy box only counts those who are not absent.
- **Creating a meal**: any adult member who logs in (not children, who have a responsible parent). Its author becomes its organizer and can name co-organizers (This meal → Organizers of this meal). A meal's organizers edit it, choose its guests, manage everyone's dishes and attendance, announce it or delete it. The group's organizers keep every right.
- **Home**: "My meals" (upcoming, with my answer) above "My groups".
- **Announce**: an email to guests who have an email and did not answer "Absent".
- **Responsible parents**: a member who does not log in (a child) can have parents, who manage their dishes, attendance and allergies.
- **Same groups in Pigeon**: groups, their members, couples and sub-groups are the same in Pigeon (the gift exchange of descaps.ca), with the same rules ([descaps-common](https://github.com/jocgir/descaps-common)). They are managed in either app. A group has an **owner** (who created it): only they can drop their own organizer role, and they can't be removed from the group nor leave it. A group created in Pigeon has no meal: its organizers create the first one by opening it here.
- **Partners**: an organizer can link two members (✏️ → Partner). Each then manages the other's dishes, attendance and allergies, whether or not they log in, and keeps their own rights.

## « Manage the group »: the screen shared by the apps of descaps.ca

Since descaps-common 1.7.0, the group's name, its members (add, rename, email, organizer, active, in memory, remove), couples, responsible parents and sub-groups are managed on **the same screen in Potluck, Pigeon and Popote**: descaps-common's `mountGroupManager`, drawn in Potluck's look in **Organize** (left column, for the group's organizers; the meal stays on the right). Its server is descaps-common's `manageApi`, mounted at `/api/groups/:gid/manage` (`server/manage.ts`); only organizers change anything. Potluck adds its own to it:

- its sections: inviting by email those who have not come yet, the **dish categories** (drag ⠿ to sort) and the group's **emails** (Resend key);
- in each member's row: their login status, the 🔗 personal link and the ✉️ invitation;
- in the editor of a member who does not log in (a child, for example): their **dietary needs** and their **avatar**; when adding someone, « send them the invitation by email ».

The old member dialog and its routes (renaming the group, adding, editing or removing a member as an organizer, saving the sub-groups) are gone. `PUT /api/groups/:gid/members/:id` remains for « My profile »: one's own name, dietary needs and avatar, and those of a partner or a child one is responsible for.

## Emails (optional): each group has its own Resend setup

A group's emails (invitations, announcements, reminders) are sent through [Resend](https://resend.com), **with the group's setup**: each group has its own quota and nobody is limited by the others. Account emails (sign-in codes, address confirmations, password resets) use one descaps-wide key instead, saved encrypted in the database (see [Account emails](#account-emails)).

- **Create a group** (signed in, with a confirmed address) offers two modes: "Personal links" (created right away, nothing to set up) or "Emails with my Resend key" (a key and a sender address whose domain is verified at Resend; a confirmation code is sent with that setup to the creator's address, which proves it works). The creator's confirmed address becomes their member email.
- **Organize → Emails**: an organizer changes the address or the key. The new setup is only saved after a test email is sent successfully.
- Keys are encrypted in the database (AES-GCM, with the `CONFIG_KEY` secret) and never sent back to the browser.
- **The app's key** (`RESEND_API_KEY`, address `MAIL_FROM`) is only used by groups marked `platform_mail`, that is, ours. To mark one of our groups:
  ```bash
  scripts/platform-mail.sh <group-id> on
  ```
  Such a group can still use its own key, which takes priority.

## Install it on a phone or tablet

Potluck installs like an app, with its own icon, full screen, without an app store:

- **iPhone, iPad**: open potluck.descaps.ca in Safari, tap Share (the square with an arrow), then **Add to Home Screen**. Since iOS 16.4, Chrome, Edge and Firefox offer it in their Share menu too.
- **Android**: open it in Chrome, open the ⋮ menu, then **Install app** (or **Add to Home screen**). Chrome may also offer it in a banner.
- **Computer**: Chrome and Edge show an install button in the address bar.

Sign in once inside the installed app. On iPhone and iPad an installed app keeps its own cookies, apart from Safari: being signed in in Safari does not carry over, and each installed app of descaps.ca (Potluck, Pigeon, Popote) asks once. On Android it shares Chrome's. The code arrives by email: iOS offers it above the keyboard, or switch to Mail and back, the app stays on the code step. Personal links received by email open in the browser, not in the installed app (an iOS rule); they work there as before.

When a new version is online, the app says « A new version is ready » with a Reload button: nothing changes under your feet. Offline, it still opens (the last version kept) and says so; the data (meals, dishes, guests) need the internet.

How it works: `scripts/pwa.mjs` holds the name, the colours and the logo; `public/icons/` the icons drawn from that logo (`node node_modules/descaps-common/scripts/pwa-icons.mjs scripts/pwa.mjs public/icons`, with Chrome; committed, so the build does not need it). `npm run build` writes into `dist/` one manifest per language (`manifest.<lang>.webmanifest`, the page picks its own), the offline page and the service worker (`sw.js`), versioned by the content of what it keeps. That worker is descaps-common's (`descaps-common/pwa/build`, `descaps-common/ui/pwa`): it keeps only the app shell (the page, `app.js`, `style.css`, the chunks, the icons, the fonts), never anything under `/api`, never a request other than GET, never a response that could carry the session. `npm run dev` serves `public/`, without a worker: to try it, `npm run build && npx wrangler pages dev dist`.

## Layout

| File | Role |
|---|---|
| `public/index.html` | The page (HTML only: structure and dialogs) |
| `public/style.css` | The styles |
| `src/ui/*.ts` | The UI code (TypeScript), one module per view (`menu`, `bring`, `who`, `history`, `organize`…) and per tool (`state`, `api`, `dom`, `people`, `audience`…). `main.ts` loads them and starts the app. `npm run build:ui` bundles them with esbuild into `public/app.js` (an ES module) and `public/chunks/` (one chunk per catalog, loaded on demand), generated files that are not in git |
| `functions/api/[[path]].ts` | The API router (Cloudflare Pages Functions) |
| `server/*.ts` | The API code, one module per area: login, groups, members, meals, guests, dishes, emails… (TypeScript; table types are in `server/types.ts`) |
| `descaps-common` (dependency) | The group rules, shared with the other apps of descaps.ca (Pigeon): members, organizers and owner, couples, parents, sub-groups (`families` in the database), freezing past meals, a meal's guests, their messages in every language, the one i18n runtime of the apps (`descaps-common/i18n`), plus the database schema (`node_modules/descaps-common/schema.sql`). It is the npm package of the [descaps-common](https://github.com/jocgir/descaps-common) repository, pinned to a version tag in `package.json`; to change it, change that repository, tag a version, then bump the tag here |
| `locales/ui/<lang>.json` | Every text of the UI, one catalog per language (ICU MessageFormat) |
| `locales/server/<lang>.json` | The server's own texts: API errors and emails (the shared rules' refusals, default categories and guest lists come from descaps-common) |
| `locales/fancy/<lang>.json` | The words of the fancy-name generator (`shared/fancy.ts`), per language |
| `server/messages.ts`, `src/ui/i18n.ts` | Load the catalogs into the shared runtime (`createI18n`), and build the emails |
| `shared/html.ts` | HTML escaping, and messages with HTML around some of their values (`htmlMessage`) |
| `shared/api.ts` | The API types, shared by the server and the UI: the responses (the server produces them, the UI reads them) and the request bodies (the UI must name one for each call that sends a body). tsc checks that both sides agree |
| `scripts/organizer-link.sh` | Creates a member's personal link and makes them an organizer (to take over an imported group) |
| `scripts/platform-mail.sh` | Grants or removes a group's use of the app's Resend key |
| `wrangler.toml` | The Cloudflare configuration |

## Try it locally

```bash
npm install
npm run db:local   # the tables, and the test group (made-up people) of test/fixture.sql
npm run dev
```

A local database created before descaps-common 1.5.0 also needs its migration 0003 (or delete `.wrangler/` and run `npm run db:local` again):

```bash
npx wrangler d1 execute potluck --local --file node_modules/descaps-common/migrations/0003-account-center.sql
```

Then open http://localhost:8790. Locally (`DEV=1`, `CONFIG_KEY` and `ACCOUNTS_SECRET` in `.dev.vars`; add `BREACH_CHECK=0` to skip the breached-password check, which the tests do), emails are not sent: the code shows under the field (sign in as `alice@example.test`, organizer of the test group). To create a group locally without a real key, enter `simulated` as the Resend key.

`npm run dev` bundles the UI once at startup. To rebundle it on every change in `src/ui/`, also run `npm run build:ui -- --watch` in another terminal, then reload the page.

## Tests

```bash
npm test
npm run typecheck
npm run lint
```

`npm run lint` checks the code's style and common mistakes with [Biome](https://biomejs.dev) (`biome.json`); `npm run format` fixes what it can.

The tests (`test/api.test.mjs`) start the app on a throwaway local database, filled with descaps-common's `schema.sql` and made-up data (`test/fixture.sql`), then use it the way a browser does: guests, who was at a past meal, sub-groups that do not change the past, private meals, organizers, shared accounts (sign-up by code or password through the shared form's routes, reset, added addresses, personal links, old link-only ties, group creation), « My account » on `/api/account` (401 without a session, its view, an image served without a session) and members' account images (shown instead of the avatar, the others keeping theirs). They also run on GitHub for every PR.

`test/pwa.test.mjs` checks the installable app: the icons' sizes, a manifest per language from the build, and the service worker run against a fake network: no `/api` response (with a session cookie, even with cacheable headers, GET or not, a navigation or not) is ever cached or answered by the worker.

`npm run typecheck` checks the TypeScript types: the API (`tsconfig.json`), the tests (`test/tsconfig.json`) and the UI (`src/ui/tsconfig.json`). The move to TypeScript is done in steps: see issue #4.

## Putting it online

### Deploying descaps-common 1.7.0 (« Manage the group »)

No database migration. descaps-common **v1.7.0 must be tagged first**; then refresh the lock (`npm install`, which records v1.7.0 in `package-lock.json`) and deploy (`npm run deploy`). Potluck, Pigeon and Popote can deploy in any order.

### First time


This is already done. For reference, here are the first-time steps:

1. `npx wrangler d1 create potluck`, then copy the `database_id` into `wrangler.toml`.
2. `npm run db:remote`: creates the tables.
3. `npx wrangler pages project create potluck --production-branch main`
4. Secrets:
   ```bash
   npx wrangler pages secret put CONFIG_KEY --project-name potluck   # encrypts the groups' keys: never change it
   npx wrangler pages secret put PEPPER --project-name potluck
   npx wrangler pages secret put RESEND_API_KEY --project-name potluck   # our key, for our groups
   npx wrangler pages secret put ACCOUNTS_SECRET --project-name potluck   # same value in Pigeon and Popote: never change it
   ```
5. `npm run deploy`: bundles the UI (`src/ui/` → `public/app.js`), builds `dist/` (a copy of `public/` where `index.html` loads `app.js` and `style.css` with a content hash, `?v=…`, so each deploy is seen right away), then puts it online.
6. Custom domains: **Workers & Pages → potluck → Custom domains**: `potluck.descaps.ca` and `menu-noel.descaps.ca`.
7. `scripts/organizer-link.sh "Alex" <group id>` makes the member "Alex" of that group an organizer and prints their personal link (to take over an imported group where nobody has an account yet). After that, everything happens in the app.

**For an update**, redo step 5 only: `npm run deploy`.

**Database changes.** `schema.sql` (descaps-common) creates a new database; an existing one gets what a new descaps-common version adds from its `migrations/`, run once on the production D1 **before** deploying the version that needs it. descaps-common 1.2.0 adds `accounts.lang`:

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0001-account-lang.sql
```

descaps-common 1.3.0 adds shared accounts (passwords, confirmed addresses, codes, settings). The migration only adds; it counts every existing account email as confirmed, and no session ends:

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0002-shared-accounts.sql
```

descaps-common 1.5.0 (« My account », account images, peppered passwords) adds `accounts.pw_ver`, `accounts.image_id`, `account_images` and `account_app_images`. The migration only adds. Order: merge descaps-common#8 and tag v1.5.0, run the migration, then deploy Potluck, Pigeon and Popote one right after the other (until all three run 1.5.0, a password set or upgraded in one of them is refused by the others):

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0003-account-center.sql
```

**Optional, once, and only with the owner's go-ahead (not run yet):** after the migration and Potluck's deploy, members' photo avatars can be copied into their accounts' images (each distinct photo of an account's members, most recently seen first, 6 at most; the most recent becomes the default; running it again adds nothing; `members.avatar` is left as it is):

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/scripts/avatars-to-accounts.sql
```

### Account emails

Sign-in codes, address confirmations and password resets go out with one descaps-wide Resend key, stored encrypted (with `ACCOUNTS_SECRET`) in the `descaps_settings` table, so Pigeon and Popote use it too. To save or change it (once, after the migration):

```bash
ACCOUNTS_SECRET=… RESEND_KEY=re_… MAIL_FROM="descaps <comptes@descaps.ca>" node node_modules/descaps-common/scripts/account-mail.mjs > /tmp/account-mail.sql
npx wrangler d1 execute potluck --remote --file /tmp/account-mail.sql
```

### Our Resend key (for our groups)

1. Create a free account at https://resend.com.
2. **Domains → Add domain → `descaps.ca`**, then add the DNS records it shows in Cloudflare. Resend can also add them itself with its Cloudflare button.
3. **API Keys → Create API key** (*Sending access* permission), then save it with the command of step 4. Do not paste it anywhere else.

Our groups' sender address is set by `MAIL_FROM` in `wrangler.toml` (`potluck@descaps.ca`). The displayed name becomes "Menu de Noël" for emails sent from menu-noel.descaps.ca.

If `CONFIG_KEY` is lost or changed, the keys already saved by groups can no longer be read: their organizers will have to enter them again in **Organize → Emails**.

## One login for the apps of descaps.ca

With `COOKIE_DOMAIN = "descaps.ca"` (in `wrangler.toml`), the session cookie is valid for the whole domain: [Pigeon](https://github.com/jocgir/pigeon) recognizes who is logged in, without logging in again. On pages.dev and locally, each site keeps its own cookie. Browsers that still have the old cookie, valid only for potluck.descaps.ca, get the new one on their next visit. They also get it right away through `/api/auth/share?return=…`, the address where Pigeon sends people to log in.

### Addresses that must keep working

Pigeon and links people already have use the French names of earlier versions. They stay accepted next to the English ones:

| English | Still accepted |
|---|---|
| `/api/auth/share?return=…&silent=1&tried=…` | `/api/auth/partage?retour=…&silencieux=1&essaye=…` |
| `/api/groups/…/members/invite-all` | `…/members/inviter-tous` |
| `/api/groups/…/events/…/announce` (kind `reminder`) | `…/annoncer` (kind `rappel`) |
| `#/new`, `#/link/…`, `#/device/…`, `#/<group>/bring`, `who`, `past`, `organize` | `#/nouveau`, `#/lien/…`, `#/appareil/…`, `apporter`, `qui`, `passes`, `organiser` |
| `?skin=noel` | `?habillage=noel` |

The return address still gets `?pl=0` when nobody is logged in. Database tables, columns and stored values (attendance `oui`/`non`/`peut-etre`, theme keys, diet and tag keys, the `pl_session` cookie) keep their French names.

## Languages

The app speaks French (the source: catalogs are written in French first), English, Spanish, Portuguese (Brazil), German, Italian, Chinese (Simplified), Japanese, Russian, Korean, Hindi and Haitian Creole, through the one i18n runtime of descaps-common (`descaps-common/i18n`): this app keeps no language code of its own. The language comes from the `lang` cookie (this browser's choice), else from the logged-in person's account (`accounts.lang`), else from the browser's languages, else English (`DEFAULT_LANG`). The language menu (on the login page and, once signed in, on « My account », descaps-common's `descaps-common/ui`) lists every language in itself with a small flag, and under a › the regions some are offered in (French of Canada or France, English of Canada, the United States or the United Kingdom, Spanish of Spain or Mexico, Portuguese of Brazil or Portugal: same texts, the region's dates, numbers and money); it sets the cookie with `POST /api/lang {"lang":"de"}` (or `"fr-FR"`: the cookie keeps the region, the account only the language); when someone is logged in, the choice is also kept on their account (`setAccountLang`), so it follows them to another device and to Pigeon. On descaps.ca the cookie is valid for the whole domain, so Pigeon shares it. The session lookup reads the account's language with the account, so it costs no extra query; `GET /api/me` returns it (`lang`), and a browser without a cookie switches to it. `<html lang>` follows the language's locale. API errors come as `{ "error": "<text in the request's language>", "code": "<key>" }`: programs should read `code`. An email to a person goes out in their account's language when they have one (invitations, announcements, reminders, login codes), else in the language of the request that sends it, and a new group gets its default categories in its creator's language.

### The catalogs

No sentence lives in the code, only a key and its values. The sentences are JSON catalogs, one file per language, with flat dotted keys, in [ICU MessageFormat](https://formatjs.github.io/docs/core-concepts/icu-syntax/):

- `locales/server/<lang>.json`: API errors (`error.<code>`) and emails (`mail.*`);
- `locales/ui/<lang>.json`: the pages, including the shapes of fancy names (`fancy.*`);
- `locales/fancy/<lang>.json`: the word lists of the fancy-name generator.

Values go in braces (`{name}`), plurals through ICU (`{n, plural, one {# dish} other {# dishes}}`), never `n > 1 ?` in the code. Dates, numbers and lists go through Intl (`formatDate`, `formatList`). The catalogs hold no HTML: where a value needs markup (`<b>`), the code passes it to `htmlMessage`, which escapes the text around it. French is complete and gives the keys their type (a wrong key does not typecheck); a key missing in a language falls back to English, then French.

The UI bundle carries no catalog: each one is a chunk of its own, and the page loads French, English and its own language only (the fancy words, at the first 🎲 click).

`npm test` checks the catalogs with `checkCatalogs` of descaps-common: every language has every French key, no more, valid ICU and the same arguments as French.

### Adding a language

1. Add it to descaps-common (`LANGS`, `LANG_NAMES`, its locale and its catalogs), release a version and bump the tag in `package.json`.
2. Copy `locales/server/fr.json`, `locales/ui/fr.json` and `locales/fancy/fr.json` to `<lang>.json` and translate them, informally (like the French "tu").
3. Import the server catalog in `server/messages.ts`.
4. `npm test` says what is missing.

## Automatic deploy

Every merge to `main` is deployed by GitHub Actions (the `deploy` job of `.github/workflows/tests.yml`) once the tests pass. `npm run deploy` still works by hand. The repository needs these Actions secrets: `CLOUDFLARE_API_TOKEN` (permissions: Cloudflare Pages Edit) and `CLOUDFLARE_ACCOUNT_ID`.

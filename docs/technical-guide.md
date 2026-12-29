# Technical guide

For the person who looks after ProTrack. Start with the [README](../README.md).

- [How it fits together](#how-it-fits-together)
- [The code](#the-code)
- [The database](#the-database)
- [Access rules](#access-rules)
- [Tests](#tests)
- [Going live and going back](#going-live-and-going-back)
- [Backups](#backups)
- [Email](#email)
- [Set it up from nothing](#set-it-up-from-nothing)
- [Things to watch](#things-to-watch)

## How it fits together

```mermaid
flowchart LR
  B["Browser or phone"] -->|loads the site| C["Cloudflare Pages"]
  B -->|sign-in, reads, changes| S["Supabase"]
  S -->|live updates| B
  G["GitHub, main branch"] -->|builds and publishes| C
```

There is no server of our own. The browser talks to Supabase directly, so the database itself decides who may read and change what. The website holds no secret.

## The code

| File in `src/` | What it does |
|---|---|
| `main.tsx`, `App.tsx` | Start, session, page addresses and menus |
| `auth.tsx` | Sign in, create account, forgot password, new password |
| `overview.tsx` | The owner's overview and its chart |
| `orders.tsx` | The orders list for every role, the add form, the order window, the side lists |
| `floor.tsx` | The dark panel with the work waiting at each step |
| `customers.tsx`, `daily.tsx`, `staff.tsx`, `history.tsx` | The owner's other pages |
| `stats.ts` | Every calculation on the owner's pages. No network and no screen, so it is easy to test. |
| `util.ts` | Days, times, numbers, reading typed order lists, CSV files |
| `model.ts` | Names and types shared by everything, and error messages in plain words |
| `db.ts` | Every request to Supabase. Nothing else talks to it, apart from sign-in in `auth.tsx` and `App.tsx`. |
| `demo.ts`, `preview.tsx` | The design preview: a stand-in for `db.ts` with sample orders. A new function in `db.ts` needs one here too. |
| `time.ts` | Corrects a wrong computer clock from the server's time |
| `ui.tsx`, `icons.tsx`, `install.tsx`, `styles.css` | Shared pieces, icons, the home-screen help and all styles |

Cyan, magenta and amber stand for Design, Print and Heat press everywhere, and are used for nothing else.

## The database

One migration holds everything: [`20261229000000_protrack.sql`](../supabase/migrations/20261229000000_protrack.sql).

```mermaid
erDiagram
  staff ||--o{ orders : "adds and marks"
  customers ||--o{ orders : places
  orders ||--o{ activity : "is logged in"
  staff ||--o{ activity : "is logged in"
```

| Table | What it holds |
|---|---|
| `staff` | One row per account: name, the job asked for, the role given, and whether it is switched on |
| `customers` | Name, and a phone field the site does not use yet. Capital letters do not make a new customer. |
| `orders` | Customer, pieces, notes, the factory day, and for each step who marked it and when |
| `activity` | The history. Rows are written by the database itself. |
| `private.settings` | The time zone that decides when a factory day starts |

The website cannot write to a table. It calls these functions, and each one checks the person's role first:

| Function | Who | What it does |
|---|---|---|
| `add_order` | Owner, manager | Adds an order. The browser makes the id, so a retry cannot add it twice. |
| `edit_order` | Owner, manager | Changes customer, pieces or notes |
| `cancel_order` | Owner, manager | Cancels or restores |
| `set_step` | Owner, or the role for that step | Marks a step done or undoes it, only in the right order |
| `set_staff` | Owner | Role, and switched on or off. Refuses to leave ProTrack without an owner. |
| `daily_totals` | Owner | Totals per day, up to a year at a time |

`private.make_owner('email')` can only be run in the Supabase SQL editor.

**To change the database,** add a new file with `npx supabase migration new <name>`. Never edit a migration that is already live. Test it locally with `npx supabase db reset`, then send it to the live database:

```sh
npx supabase link --project-ref <project ref>
npx supabase db push --remote --dry-run     # shows what would run
npx supabase db push --remote
```

Without `--remote`, `db push` only changes the local database. The project ref is the first part of your Supabase address.

## Access rules

- Someone who is not signed in can read nothing and call nothing.
- A new account can see only its own row until the owner approves it. Asking for the owner role at sign-up is ignored.
- Designers, printers and heat press can read orders in production. Heat press can also read what they finished today, so they can undo it.
- Managers can read all orders, customers and staff. They cannot read the history or call `daily_totals`.
- Orders cannot be deleted, and history cannot be changed, by anyone who uses the site.
- `public/_headers` limits what the page may load and connect to. If you add an outside service, add its address there and in `vercel.json`.

## Tests

`npm test` needs nothing. GitHub runs all three on every branch. To run the other two yourself, use the **local** database, emptied before each run, because they create test accounts.

```sh
# access rules
npx supabase db reset
npm run test:rules -- postgresql://postgres:postgres@127.0.0.1:54322/postgres

# the whole site, with .env.local pointing at the local database
npx supabase db reset
npx playwright install chromium        # once
mkdir -p shots                         # pictures of each screen are saved here
npm run build
npx vite preview --port 4173           # leave this running
npm run test:site                      # in a second terminal
```

`test:site` stops by itself if the site it is given uses a live Supabase database. `test:rules` has no such check, so never give it the live address. Both use the `psql` command.

## Going live and going back

The live site is published from a private repository connected to Cloudflare. It is worked on like this.

Never push a change straight to `main`. Test it on its own branch first:

```sh
git switch -c <short-name>            # start a branch
git push -u origin <short-name>       # GitHub now runs every check on it
# wait until "build" and "site" are both green on GitHub, then:
git switch main && git pull
git merge --ff-only <short-name>
git push                              # this puts it live
git push origin --delete <short-name>
```

If `--ff-only` refuses, `main` has moved on. Run `git rebase main` on your branch, push it again and wait for the checks again.

| Check | What it runs |
|---|---|
| `build` | Unit tests, types and the build |
| `site` | The access rules, then the whole site as five people, on a throwaway database |

Cloudflare builds `main` with `npm run build` and publishes `dist`. That command runs the unit tests first, so if one fails nothing is published and the old version stays online. Cloudflare does not wait for the `site` check, and GitHub's free plan cannot block a push to `main` in a private repository. Waiting for green is a rule to follow.

**Versions:** each release has a label such as `v1.1.0`. Raise the version in `package.json` with the change, and after it is live run `git tag -a v1.2.0 -m "What changed"` and `git push origin v1.2.0`. `git tag -n` lists them.

**Other branches:** Cloudflare can also publish a preview address for each branch. A preview uses the **live database**, so changes made there are real.

**To go back to an earlier version:** in Cloudflare, open **Workers & Pages**, then `protrack`, then **Deployments**. Open the menu next to the version you want and choose **Rollback to this deployment**. This changes the website only, not the database. The next push to `main` publishes over it, so also undo the change in Git. To see what changed since a version, run `git diff v1.1.0`. To undo a commit, use `git revert <commit>` on a branch.

## Backups

The free Supabase plan has no automatic backups. The paid Pro plan makes one every day.

To take a copy yourself, with the project linked and Docker running:

```sh
npx supabase db dump --remote -f backup-structure.sql
npx supabase db dump --remote --data-only -f backup-data.sql
```

The data file holds customers, orders, history and the staff accounts with their emails and scrambled passwords. Keep it private and never commit it. From the website, the owner can also export customers and daily totals as CSV files, but those are not a full backup.

## Email

Email confirmation is switched off, so a new account works as soon as the owner approves it. This was chosen because no email service is connected. Supabase's built-in sender only reaches members of the Supabase team, and only 2 emails an hour. **Forgot your password?** on the sign-in page therefore does not work for staff yet.

To fix it, connect an email service (SMTP) in Supabase under **Authentication, Emails, SMTP Settings**. A Gmail account with an app password works for a small team. Then test a password reset. You can switch confirmation back on afterwards.

## Set it up from nothing

1. Create a Supabase project in a region near Bangladesh.
2. Link it and run `npx supabase db push --remote`, as above.
3. In Supabase, under **Authentication, URL Configuration**, set the Site URL to the website's address and add the same address to the redirect list.
4. Connect an email service, or switch off email confirmation.
5. Put the project's address and **publishable** key in a file named `.env`, or in the settings of the hosting service.
6. In Cloudflare Pages, connect the GitHub repository. Build command `npm run build`, output folder `dist`. Vercel also works and reads `vercel.json`.
7. Create your own account on the site. Then run this once in the Supabase SQL editor: `select private.make_owner('you@example.com');`
8. Staff create their accounts, and you approve them on the Staff page.

## Things to watch

- **Time zone.** Bangladesh time is set in three places that must match: `private.settings` in the database, `ZONE` in `src/model.ts`, and `+06:00` in `recentOrders` in `src/db.ts`.
- **Rows per request.** Supabase sends at most 1,000 rows at a time. The owner's pages read longer lists in parts. The orders list shows at most 1,000 orders in production.
- **The customers page reads every order** each time it opens. That is fine for many thousands of orders. If it becomes slow, move the sums into a database function like `daily_totals`.
- **Keys.** The publishable key is safe in public because the access rules protect the data. The secret and `service_role` keys skip every rule. Never put them in this repository or in the website.

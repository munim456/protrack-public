# ProTrack

ProTrack is the production tracking system for a printing and heat-press factory. Every order moves through three steps, and each person marks only their own step done:

**Manager adds the order → Design → Print → Heat press → Finished**

The next person sees the order the moment the step before it is marked. The owner sees everything.

- **Live site:** https://protrack-cd8.pages.dev
- **How to use it, for every role:** [docs/user-guide.md](docs/user-guide.md)
- **How it is built and how to look after it:** [docs/technical-guide.md](docs/technical-guide.md)

![The owner's overview, with sample orders](docs/images/overview.png)

## What it does

- Tracks each order by customer, pieces and notes, with the time and the person for every step.
- Updates every open screen by itself. Nobody needs to refresh.
- Gives the owner an overview, customers, daily totals, staff and a full history of changes.
- Lets staff sign up themselves. Nobody gets in until the owner approves them.
- Works on phones and can be added to the home screen like an app.
- Shows factory days in Bangladesh time, even when a computer's clock is wrong.
- Never deletes an order. A cancelled order is kept and can be restored.

## Who can do what

| | Owner | Manager | Designer | Printer | Heat press |
|---|---|---|---|---|---|
| Add, edit, cancel and restore orders | Yes | Yes | | | |
| Mark a step done or undo it | Any step | | Design | Print | Heat press |
| See orders in production | Yes | Yes | Yes | Yes | Yes |
| See finished and cancelled orders | Yes | Yes | | | Only what they finished today |
| Overview, customers, daily totals, history | Yes | | | | |
| Approve staff, change roles, switch accounts off | Yes | | | | |

The database enforces these rules, not only the screens. The customers page and the totals are on the owner's screens only, but a manager can read all orders and customers in the database, because they need them to do their job.

## What it is made of

| Part | What we use |
|---|---|
| Website | React, TypeScript and Vite |
| Database, sign-in, live updates | Supabase (PostgreSQL), in Singapore |
| Hosting | Cloudflare Pages |
| Code and automatic checks | GitHub and GitHub Actions |

This is a public copy of the code. The live site is published from a separate private repository. Changes are made on their own branch and tested there by GitHub first. The steps are in the [technical guide](docs/technical-guide.md#going-live-and-going-back).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer (22 or 24) and [Docker](https://www.docker.com).

```sh
npm install
npx supabase start            # starts a local database and prints its URL and publishable key
cp .env.example .env.local    # paste the local URL and publishable key into this file
npm run dev                   # open the address it prints
```

> Without `.env.local` the site opens but says it is not connected to a database.

To use your local copy, create an account on it. Then make that account the owner:

```sh
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "select private.make_owner('you@example.com')"
```

To look at the screens without any database, run `npm run preview:design`, then `npx vite preview --outDir dist-preview --open /preview.html`. It uses sample orders and saves nothing.

## Check your changes

| Command | What it checks |
|---|---|
| `npm test` | The calculations, dates, typed order lists and messages. Takes seconds and needs no database. |
| `npm run build` | The same tests and the types, then builds the site into `dist`. |
| `npm run test:rules -- <database>` | The access rules in the database. Needs an empty local database. |
| `npm run test:site` | The whole site with five people, on computer and phone sizes. Needs an empty local database. |

GitHub runs the first two on every change. The [technical guide](docs/technical-guide.md#tests) explains how to run the other two.

## Folders

```
src/                    the website
supabase/migrations/    the database: tables, access rules and functions
supabase/tests/         tests of the access rules
tests/unit/             unit tests
tests/e2e.mjs           test of the whole site
docs/                   the guides and their pictures
public/                 app icons, home-screen settings and security headers
```

## Good to know

- **Backups:** the free Supabase plan makes none. Until you move to a paid plan, take a copy yourself, as described in [Backups](docs/technical-guide.md#backups).
- **Pausing:** Supabase may pause a free project that has little activity for 7 days. You can start it again from the Supabase dashboard.
- **Forgotten passwords:** reset emails do not reach staff yet, because no email service is connected. See [Email](docs/technical-guide.md#email).
- **Secrets:** the website needs only the Supabase address and publishable key, which every visitor's browser gets. The Supabase secret key must never go into a repository.
- **Names:** the customers and orders in the pictures, examples and tests are made up.

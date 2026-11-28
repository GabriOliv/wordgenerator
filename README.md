<div align="center">

<img src="public/icons/icon.svg" width="96" height="96" alt="">

# Password Generator

### Remember one keyword. Get a strong password anywhere.

Made to live on your phone. No account. No server. No personal data saved or sent.

**[Open the app on your phone →](https://gabrioliv.github.io/wordgenerator/)**

![PWA: installable](https://img.shields.io/badge/PWA-installable-0030a8?style=flat-square)
![Works offline](https://img.shields.io/badge/works-offline-0030a8?style=flat-square)
![Personal data: none stored or sent](https://img.shields.io/badge/personal%20data-none%20stored%20or%20sent-0a0b0d?style=flat-square)

</div>

---

## Install it on your phone

<img src="docs/screenshots/hero.png" width="820" alt="Password Generator installed on a phone. Your passwords, in your pocket: installs from the browser, works offline, no personal data saved or sent">

Open the link, add it to your home screen, and it opens like any other app. No app store needed, and it **works offline** after the first visit.

| Phone | How to install |
| --- | --- |
| **Android** (Chrome) | Menu **⋮** → **Install app** or **Add to Home screen** |
| **iPhone / iPad** (Safari) | **Share** → **Add to Home Screen** |

---

## Why you'll like it

| | |
| --- | --- |
| 🔒 **Private by design** | Your keyword and passwords never leave your device, and are never saved. No sign-up, no ads, no trackers. |
| ♻️ **Nothing to lose** | Passwords are calculated, not stored. Same keyword, version and mode, same password, on any device. |
| ⚡ **Copy in seconds** | Type, tap, paste. Ready-made cuts of 5 to 25 characters, or choose your own size. |
| 🔁 **16 passwords per keyword** | Need a new one? Change the version (0 to 15) and keep the same keyword. |
| 🔣 **Symbols when you need them** | One switch adds uppercase letters and symbols for sites with strict rules. |
| 🌗 **Comfortable day and night** | Light and dark themes. Everything stays masked until you ask to see it. |

---

## Three steps

1. **Type** a keyword you will remember.
2. **Pick** a version and mode, or keep the defaults.
3. **Copy** the password and paste it where you need it.

> **Tip:** your password is only as strong as your keyword. Use a long phrase that nobody can guess, and keep it to yourself.

---

## Your privacy, plainly

- Everything is calculated **inside your browser** (SHA-256 and SHA-512 through WebCrypto).
- Your keyword, version and passwords are **never stored** and **never sent**.
- The only things saved on your device are your **theme** and the **version you accepted**. The app files sit next to them for offline use.
- **No silent updates.** The app stays on the version you accepted. A new one shows a small **available** button; it opens what changed, and the app switches only when you confirm. The code of every version can be audited in this repository.
- **Clear all** wipes the screen and empties the clipboard, when the browser allows it.

**[Try it now →](https://gabrioliv.github.io/wordgenerator/)**

---

## Light and dark on mobile

<div align="center">

<img src="docs/screenshots/mobile-light.png" width="40%" alt="Password Generator on a phone, light theme">
&nbsp;&nbsp;
<img src="docs/screenshots/mobile-dark.png" width="40%" alt="Password Generator on a phone, dark theme">

</div>

---

## Also on your computer

The same app runs in any modern desktop browser, with the same passwords. In Chrome or Edge you can install it too, from the icon in the address bar.

<div align="center">

<img src="docs/screenshots/desktop.png" width="820" alt="Password Generator in a desktop browser, with the keyword and passwords masked">

</div>

---

## For developers

Built with [Vite](https://vite.dev/), [React](https://react.dev/), TypeScript and the [Dossier](https://gabrioliv.github.io/dossier/) design system (`@gabrioliv/dossier`), tested with [Playwright](https://playwright.dev/) and [axe-core](https://github.com/dequelabs/axe-core). WebCrypto needs HTTPS (or `localhost`); over plain HTTP the page shows an error instead of passwords.

Nothing is installed on the host. Node, npm, Vite and Playwright run in the Playwright image through Docker Compose.

```sh
# Install the dependencies
docker compose run --rm node npm ci

# Dev server on http://localhost:5173/wordgenerator/
docker compose run --rm --service-ports node npm run dev

# Type check and production build in dist/
docker compose run --rm node npm run build

# Build, then run the whole Playwright suite against dist/
docker compose run --rm node npm test
```

### Release

The app keeps serving the version each person accepted, so a release reaches nobody until they confirm it.

1. Raise `version` in `package.json` and `package-lock.json` ([semver](https://semver.org/)).
2. Add a `## v<version>` section to `CHANGELOG.md`, one `- ` line per change. These lines are what the update dialog shows. The build fails when the section is missing or empty.
3. Merge to `main`. Open apps show **v&lt;version&gt; available** on the next visit.

---

## Deploy

Every push to `main` runs `.github/workflows/pages.yml`: `npm ci`, the build, the tests, and then the deploy of `dist/` to GitHub Pages. A red test stops the deploy.

> **Before merging the Vite build into `main`:** the repository owner sets **Settings → Pages → Source** to **GitHub Actions** (once).  
> Otherwise Pages keeps publishing the branch as it is: it serves the raw source `index.html`, which loads `/src/main.tsx`, and the site breaks.

---

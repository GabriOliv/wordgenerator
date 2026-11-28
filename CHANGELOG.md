# Changelog

Each version the page offers in its update dialog. A release adds a section `## v<version>` with one `- ` line per change.

## v1.0.0

- New page built with React and the Dossier design system, in light and dark themes.
- Hashing runs locally with WebCrypto; MD5, Random Key and the salt field are gone.
- Keyword in Unicode NFC, so an accent typed either way gives the same password.
- Version 1 to 15 gives sixteen passwords from one keyword; Alphanumeric + symbols mode.
- Copy the first or last 5 to 25 characters, or a custom size, with a toast on every copy.
- Works offline and installs as an app.
- The page stays on the version you accepted; a new version is offered here, with what changed.

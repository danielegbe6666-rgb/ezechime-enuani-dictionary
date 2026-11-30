# Ezechime Énuani Dictionary

**The language of Aniocha North, Delta State, Nigeria.**

A living community dictionary of Ezechime Énuani, compiled by Ndudi Daniel Egbe (Alex) of Onicha-Ugbo. Anyone can search it in Énuani or English, hear how words are said, and cite each word. A small team looks after it from the dashboard at `/admin.html`.

## What is in this repository

| Path | What it is |
| --- | --- |
| `index.html`, `assets/app.js` | The public dictionary |
| `admin.html`, `assets/admin.js` | The team dashboard: words, recordings, suggestions, future features, data, team, activity |
| `assets/core.js` | Shared code: search, sorting in Igbo alphabet order, citations, data loading |
| `assets/features.js` | The register of future features behind the lock-and-activate switchboard |
| `assets/recorder.js` | Records uncompressed WAV audio from the microphone |
| `assets/config.js` | Site name, address, Firebase settings, founding administrator |
| `data/seed-entries.json` | The original 95 words, numbered EZ-0001 to EZ-0095 |
| `firestore.rules` | Database security rules. **Must be published in Firebase** (see `docs/SETUP.md`) |
| `docs/` | Setup, data model, spelling, search engines and citation |

## Deploy

Vercel deploys the `main` branch. It is a static site with no build step; `vercel.json` sends word addresses such as `/w/EZ-0001` to the app.

## Licence

Words and meanings: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Recordings belong to the speakers who gave them with consent and are shared on the same terms unless marked otherwise. Material marked "community only" is not public.

Never put service account keys or private credentials in this repository. The Firebase web settings in `assets/config.js` are public by design.

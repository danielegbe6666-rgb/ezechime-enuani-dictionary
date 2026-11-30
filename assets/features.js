// The feature register behind the lock-and-activate switchboard.
// status "core"    = always on, part of the foundation.
// built: true      = code ships now, hidden until an administrator activates it.
// built: false     = planned; the app collects the data it needs, the code comes later.
// unlock.metric    = a readiness measure computed in the admin dashboard (see metrics()).

export const FEATURES = [
  // Foundation, always on
  { id: "one-database", name: "All words in one database", horizon: "Now", core: true, about: "Every word lives in one place and can be corrected from the dashboard." },
  { id: "rich-entries", name: "Rich entries", horizon: "Now", core: true, about: "Part of speech, examples, variants, tone, speaker, village and notes on every word." },
  { id: "audio", name: "Recorded pronunciation", horizon: "Now", core: true, about: "Record a word on a phone and play it back on the public site." },
  { id: "stories", name: "Stories with text that follows the voice", horizon: "Now", core: true, about: "Stories, proverbs and songs, one short recording per line, with the line lighting up as it is spoken." },
  { id: "spelling-search", name: "Spelling-tolerant search", horizon: "Now", core: true, about: "Finds a word however its accents are typed. Both community and standard spellings are stored." },
  { id: "exports", name: "Exports and backups", horizon: "Now", core: true, about: "Download everything as JSON, CSV or LIFT at any time." },
  { id: "roles", name: "Team roles and activity log", horizon: "Now", core: true, about: "Administrators, editors, reviewers and recorders. Every change is logged." },
  { id: "consent", name: "Consent and licence", horizon: "Now", core: true, about: "Speakers and contributors agree before their words or voices are published." },
  { id: "offline", name: "Offline use", horizon: "Now", core: true, about: "Words stay on the phone after the first visit." },
  { id: "switchboard", name: "This switchboard", horizon: "Now", core: true, about: "Future features wait here until you activate them." },

  // Built and locked
  { id: "word-of-day", name: "Word of the day", horizon: "1–5 years", built: true, about: "A daily word on the home page, with a card people can share.", unlock: { metric: "audioWords", target: 300, label: "words with audio" } },
  { id: "flashcards", name: "Flashcards", horizon: "1–5 years", built: true, about: "Practise words: see the Énuani, guess the meaning, flip to check, hear it.", unlock: { metric: "audioWords", target: 500, label: "words with audio" } },
  { id: "kids-mode", name: "Kids' mode", horizon: "1–5 years", about: "Pictures, songs and voice-first games for children.", unlock: { metric: "audioWords", target: 200, label: "basic words with audio and pictures" } },
  { id: "proverbs", name: "Proverbs, folktales and songs", horizon: "1–5 years", about: "Longer recordings with transcripts and translations.", unlock: { metric: "proverbs", target: 20, label: "proverbs recorded" } },
  { id: "names-expanded", name: "Native names collection", horizon: "1–5 years", about: "Each name's meaning, ceremony and family story.", unlock: { metric: "names", target: 50, label: "names recorded" } },
  { id: "phrasebook", name: "Everyday phrasebook", horizon: "1–5 years", about: "Phrases grouped by situation: greetings, market, family visits.", unlock: { metric: "phrases", target: 100, label: "phrases" } },
  { id: "contributors", name: "Contributor credits", horizon: "1–5 years", about: "Public credit pages for people who give words and recordings.", unlock: { metric: "team", target: 3, label: "team members" } },
  { id: "diaspora", name: "Diaspora learning kit", horizon: "1–5 years", about: "Family lessons and an online class kit for Énuani families abroad.", unlock: { metric: "manual", label: "Flashcards live first" } },
  { id: "variants-towns", name: "Variants from other towns", horizon: "1–5 years", about: "Other Énuani towns' forms shown side by side, clearly labelled.", unlock: { metric: "towns", target: 2, label: "towns represented" } },
  { id: "oral-history", name: "Oral history", horizon: "1–5 years", about: "Elders' life stories, recorded with consent and transcribed.", unlock: { metric: "manual", label: "Recording kit tested" } },
  { id: "teacher-pack", name: "Teacher and school pack", horizon: "5–10 years", about: "Lessons and printables for classrooms.", unlock: { metric: "manual", label: "Mother-tongue schooling returns, or a school asks" } },
  { id: "grant-report", name: "Grant and research report", horizon: "5–10 years", about: "One-click counts and coverage for funders and researchers.", unlock: { metric: "manual", label: "First grant application" } },

  // Planned: data is collected now, software comes later
  { id: "speech-dataset", name: "Consented speech dataset for AI", horizon: "5–10 years", twoPerson: true, about: "Export consented recordings so speech tools can learn Ezechime Énuani.", unlock: { metric: "audioHours", target: 10, label: "hours of consented audio" } },
  { id: "pronunciation-ai", name: "AI pronunciation checker", horizon: "5–10 years", about: "Say a word and get feedback.", unlock: { metric: "audioHours", target: 10, label: "hours of consented audio" } },
  { id: "translator", name: "Énuani ↔ English translator", horizon: "10–20 years", about: "Sentence translation in both directions.", unlock: { metric: "examples", target: 2000, label: "example sentences" } },
  { id: "voice-search", name: "Talk to the dictionary", horizon: "10–20 years", about: "Search by speaking.", unlock: { metric: "audioHours", target: 10, label: "hours of consented audio" } },
  { id: "ai-tutor", name: "AI conversation partner", horizon: "10–20 years", about: "Practise conversation in Ezechime Énuani.", unlock: { metric: "manual", label: "Translator and speech tools work" } },
  { id: "word-map", name: "Word map", horizon: "10–20 years", about: "Where each word and variant is used.", unlock: { metric: "towns", target: 5, label: "towns represented" } },
  { id: "heritage-mode", name: "Heritage archive mode", horizon: "20–50 years", about: "Read-only archive with full documentation, for handover to an institution.", unlock: { metric: "manual", label: "Handover agreed" } },
  { id: "revitalisation-kit", name: "Revitalisation kit", horizon: "20–50 years", about: "Rebuild a full course from the archive.", unlock: { metric: "manual", label: "Archive complete enough to teach from" } },
  { id: "format-migration", name: "Format migration toolkit", horizon: "50–100 years", about: "Move files to new formats as old ones fade.", unlock: { metric: "manual", label: "Each time formats change" } }
];

export function metrics(entries, team = []) {
  const withAudio = entries.filter(e => (e.audio || []).length);
  const seconds = entries.reduce((s, e) => s + (e.audio || []).reduce((t, a) => t + (a.durationSec || 0), 0), 0);
  return {
    audioWords: withAudio.length,
    audioHours: Math.round(seconds / 36) / 100,
    names: entries.filter(e => e.category === "Native Human Names").length,
    proverbs: entries.filter(e => e.category === "Proverbs" && (e.audio || []).length).length,
    phrases: entries.filter(e => e.partOfSpeech === "phrase").length,
    examples: entries.reduce((s, e) => s + (e.examples || []).length, 0),
    towns: new Set(entries.map(e => (e.village || "").trim().toLowerCase()).filter(Boolean)).size,
    team: team.length + 1
  };
}

// A feature is visible to the public when "on", and to staff when "preview" or "on".
export function isOn(flags, id, isStaff = false) {
  const s = flags?.[id]?.status;
  return s === "on" || (isStaff && s === "preview");
}

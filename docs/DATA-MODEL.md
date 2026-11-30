# Data model

Written for whoever looks after this archive in 10, 50 or 100 years.

## Words: `entries/{ref}` (public) and `private_entries/{ref}` (community only)

| Field | Meaning |
| --- | --- |
| `ref` | Permanent reference number, `EZ-` plus four digits. Never reused, never changed. Used in web addresses and citations. |
| `term` | The word as the Ezechime community writes it. Kept exactly as given. |
| `standardForm` | The standard Igbo (Ọnwụ orthography) spelling, with dotted vowels, if known. |
| `variants` | Other spellings in use. |
| `meaning` | English meaning. |
| `partOfSpeech` | noun, verb, adjective, adverb, pronoun, numeral, phrase, name, interjection, other. |
| `category` | Subject area, such as Family or Market days. |
| `tone` | Tone pattern, for example H-L. |
| `examples` | List of `{ text, translation }` sentences. |
| `notes`, `culturalExplanation` | Free notes; culture, belief or history behind the word. |
| `gender`, `shortName`, `originalPurpose`, `englishMeaning` | For personal names only. |
| `village`, `source` | Where the word was recorded and who gave it. |
| `audio` | List of `{ clipId, speaker, village, durationSec, sampleRate, recordedAt }`. |
| `createdAt/By`, `updatedAt/By` | Who changed what, when. |

Older words may have a random document id instead of their `ref`; the `ref` field is what counts.

## Recordings: `audio/{clipId}` and `private_audio/{clipId}`

`data` is the WAV file encoded as base64. Decode it to get a standard `.wav` file. `consent: true` records that the speaker agreed to archiving and sharing under CC BY-NC 4.0.

## Other collections

- `suggestions`: words and corrections sent by visitors, with status pending, approved or rejected.
- `settings/features`: feature switch states. `settings/site`: site flags such as `seedImported`.
- `roles/{email}`: team members and their roles.
- `audit`: permanent activity log.
- `meta/counters`: the next free reference number.

## Language tags

Énuani text is tagged `ig` (Igbo); exports use the private-use tag `ig-x-ezechime` for the Ezechime variety.

## Exports

JSON (everything), CSV (spreadsheets) and LIFT 0.13 (the dictionary interchange standard read by SIL FieldWorks, Lexique Pro and language archives).

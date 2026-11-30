# Search engines and citation

## Already in place

- Every word has a permanent number (EZ-0001) and its own address: `https://ezechime-enuani-dictionary.vercel.app/w/EZ-0001`.
- Each word page sets its own title, description and canonical address, and describes itself to search engines as a `DefinedTerm` (schema.org).
- The home page describes the site as a `DefinedTermSet` with a search box that Google can link to (`/?q=word`).
- Every word has a **Cite this word** box with APA, MLA and plain citations.
- `robots.txt` lets search engines in and keeps the team dashboard out.

## Next, when the word list is ready to share widely

1. **Own domain.** A short address such as `enuani.org` makes citations last. Vercel can point it at the site.
2. **Google Search Console.** Verify the site, then submit the sitemap.
3. **Sitemap.** A build step will write `sitemap.xml` with one line per word, from the database export.
4. **Pre-rendered word pages.** A build step will write a small HTML page per word, so every search engine sees the word without running JavaScript.
5. **Permanent identifier (DOI).** Deposit a yearly export on Zenodo to get a DOI that researchers can cite even if the website moves.
6. **Wikidata and Wiktionary.** Add the dictionary as a source, so words link back here.

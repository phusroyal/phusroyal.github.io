---
published: false
---

# Writing

## Translating personal study notes

- Start from the original note and the author's latest decisions. Repeated edits to an English draft can quietly lose ideas. After editing, compare each claim, example, formula and footnote with the source, including the reasoning that connects them.
- Keep the author's voice, order of ideas and level of detail. Natural English allows changes in phrasing. It does not justify inventing reactions such as “where I ran into trouble,” adding a dramatic question or expanding a short note into a tutorial.
- Separate mathematical corrections from editorial preferences. When a claim needs a condition, state it briefly and preserve the original intuition. Explain any change in meaning to the author. Keep optional extensions out of the article unless requested.
- Define notation once, then use it. Remove redundant restatements before cutting an argument. Follow the source's paragraph breaks where they carry meaning and keep related sentences together. Avoid a run of one-sentence paragraphs.
- Keep the description short and faithful to the author's motivation. For a self-study note, a simple first-person description can convey the intent better than a broad research question.
- Preserve footnotes as part of the argument. Use a short intuitive note for unfamiliar terms when useful. Link primary sources directly on the relevant phrase and give distinct architectures their own citations.

## Reading layout

- Use `compact: true` for the compact study-note layout. Keep it opt-in. The LessWrong reference informed the line height of `1.43`. Paragraphs use a `1.5em` first-line indent and `0.5em` vertical margins.
- Use a real ordered list. Indent the numbers beyond the lead-in paragraph, keep each bold label and its explanation on the same line, and align wrapped lines with the item text. The compact layout uses `4em` list padding and `0.3em` item margins.
- Prefer inline math when it reads naturally in a sentence. Reserve display math for central expressions or multi-line derivations. Keep a proof together in a blockquote.
- Use Kramdown footnotes such as `[^identity]`. At widths of 1080px and above, keep the contents on the left and the notes on the right, aligned with their references and stacked without overlap. On narrower screens, tapping the number opens the note in place. Preserve backlinks and the endnote fallback without JavaScript.

## Decisions for Composition Monoids and Transformers

- Keep the three original sections and Appendix A. Keep “Why should we care?” short. Omit the Pre-LN/Post-LN interactive figure and the proposed extra sections on weight sharing and attention.
- In “Identity element,” start with “In a Pre-LayerNorm block…” and the sublayer formula. Preserve the parameterized family, the normalization sphere and the manifold of normalized vectors. The first translation lost the geometric argument. Keep the simplifying assumptions and their consequences in footnote 4.
- Keep the short explanation of *monoid anti-homomorphism* at its first use (footnote 5). Use descriptive footnote IDs so the numbering follows the order of references.
- End the proof in Appendix A at injectivity. The author removed the surjectivity argument and the associated diffeomorphism footnote.
- Keep the study-note framing in the description and the brief “Check out my new study note” wording in News.

## Before handing back an article

- After merging paragraphs with inline math, check the rendered article for unprocessed delimiters and misplaced emphasis. Kramdown can pair underscores across separate expressions even when Jekyll builds successfully.
- Check the article in both themes and at desktop and phone widths. Test nearby footnotes, notes inside lists and proofs, section links, citations and any links from Writing or News.

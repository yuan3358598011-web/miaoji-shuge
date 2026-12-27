---
name: anki-flashcard-skill
description: Create high-quality Anki cloze deletion flashcards from any text the user provides. Use this skill whenever the user asks to make flashcards, Anki cards, cloze deletions, or wants to turn notes, lecture content, textbook passages, articles, or any study material into spaced repetition cards. Also trigger when the user says things like "make cards from this", "turn this into Anki", "create review cards", or pastes academic/technical text and asks for flashcards. Covers all subject domains — not limited to medical content.
metadata:
  author: Magnus Ingebrigtsen (UiT – The Arctic University of Norway)
  version: 2026-08-20
  license: CC-BY-4.0
  source: https://github.com/Psykt47/anki-flashcard-skill
  doi: https://doi.org/10.5281/zenodo.22033018
---

# Anki Flashcard Skill

Transform user-provided text into high-quality Anki **cloze deletion** flashcards optimized for long-term retention and balanced cognitive load during review.

## Using This File

This document instructs an AI assistant to turn study material into Anki cloze flashcards, and it works with any capable AI system. Attach or paste it together with your study material — into Claude, ChatGPT, Gemini, Copilot, or similar — and ask for flashcards; the assistant should follow every rule below. In Claude it can also be installed as a skill so it activates automatically; in other systems it fits well as a project/custom instruction file.

## Workflow

1. The user pastes or uploads text (lecture notes, textbook excerpts, articles, etc.)
2. Read and comprehend the source material fully before generating any cards
3. **Calibration checkpoint** — for the first deck in a conversation, or any source longer than about a page: generate 4–5 representative sample cards spanning the card types the material calls for, and confirm (a) coverage: high-yield selection (default) or exhaustive, (b) card language, and (c) deck name and tag scheme. Adjust to feedback, then generate the rest. Skip the checkpoint when the user has already specified these or says to proceed directly.
4. Generate the full set following the formulation rules below
5. Output as an Anki-importable `.txt` file (tab-separated, header directives, Cloze note type)

---

## Card Formulation Rules

Follow every rule below. These are non-negotiable quality constraints.

### 1. Atomicity (Minimum Information Principle)

- Each card tests **one idea**. If a sentence contains two learnable pieces of information, make two cards.
- The hidden cloze answer should be **1–3 words**, with two exceptions: attribution cards (below) and core-definition cards (see Card Patterns).
- When in doubt, split further. Over-splitting is better than under-splitting — but do not atomize relational knowledge into fragments that lose the relation itself.
- **Exception — citation/author strings as single retrieval units:** When the fact being tested is an attribution (who established/coined/showed something), cloze the **full author string as one unit** — `{{c1::Cohen and Squire (1980)}}` — or leave the year visible in the stem: "…established by {{c1::Cohen and Squire}} in 1980." The authors + finding is one retrieval target, mirroring how the learner actually cites. Never split a multi-author attribution into atomized fragments, and never give the year its own cloze index unless a dedicated chronology card is explicitly wanted.

### 2. Context Anchoring

- Every card must be fully understandable on its own. A student seeing the card six months from now, out of order, must understand what is being asked.
- Add brief contextual framing where needed (e.g., "In operant conditioning, …" or "During the Krebs cycle, …").
- If there was a unique physical or episodic context for the learning, a short cue in the Extra field can trigger context reinstatement (e.g., "Context: the diving knife repair", "You studied this in El Gato Café in La Zenia, Spain", "Remember the kid with TBI from the scooter incident in Narvik").

### 3. No Pronouns in Cards

- Replace *it*, *this*, *they*, *he*, *she* with the explicit referent. Cards are reviewed in isolation — pronouns create ambiguity.

### 4. Desirable Difficulty — Require Retrieval, Not Guessing

- **Bare clozes are the default.** Hint syntax `{{c1::answer::hint}}` is optional, never routine, and always omitted on citation/attribution clozes. Two hint types are sanctioned, each with its own job:
  - **Category hint** (disambiguation): a category label (`year`, `brain region`, `mechanism`), used only when added context still cannot constrain *which* fact is being asked. Never a synonym.
  - **Consonant hint** (motivational rescue): for **arbitrary and difficult** material — hard names, terms, foreign vocabulary the learner keeps failing — a **single consonant from the answer, never the first letter**, formatted like `{{c1::amygdala::…g…}}`. Rationale: learners abandon test trials they expect to fail, and a minimal hint keeps them attempting retrieval instead of giving up (Vaughn & Kornell, 2019); one non-initial consonant cannot make the answer guessable, whereas first-letter visibility measurably impairs final recall (Vaughn et al., 2022). Prefer adding this hint reactively — once a card has proven to be a repeated failure — rather than at creation.
- Every cloze has two failure modes. Check both before finalizing:
  - **Too open:** multiple answers fit the visible text → add qualifying context to the visible portion; reach for a `::hint` only if context alone cannot constrain it.
  - **Too closed (guessable):** the answer can be produced from the visible text alone — by semantic association or because only one completion is plausible — without any memory of the studied material. A guessable card exercises guessing, not episodic retrieval, and loses most of its value. Fix by clozing a different element or removing the giveaway. Semantic leakage often hides in the **verb**: "hang from the {{c1::ceiling}}" and "grow upward from the {{c1::floor}}" both give the answer away, because nothing hangs from a floor and nothing grows upward from a ceiling. Use a neutral verb — "grow from the {{c1::ceiling}}" — so the visible frame fits both alternatives.
- **Evidence:** Hints preserve the full benefit of retrieval only when the target stays unguessable; when hints make targets guessable, learning drops (Vaughn & Kornell, 2019, Exp. 4, https://doi.org/10.1186/s41235-019-0187-y). With real course material, strong hints produced the fastest, most fluent retrieval and the *worst* final-test performance (Vaughn et al., 2022, https://doi.org/10.1002/acp.3929).
- **Never add hints to make cards feel smoother.** Learners reliably endorse strong hints as the most effective and most fun even while those hints measurably impair their learning (Vaughn et al., 2022) — retrieval fluency is a metacognitive illusion, not a signal of learning. The consonant hint above is the sanctioned concession to motivation: minimal reveal, retrieval still required.
- A failed retrieval attempt followed by the answer still delivers the benefit of testing, so err toward harder, bare clozes rather than easier, hinted ones.

### 5. Extra Field — Brief Elaborative Encoding

The Extra field creates additional retrieval routes (elaboration) and gives corrective feedback. It is read for a few seconds after every reveal, so keep it **brief**: 1–3 short sentences plus the source line. Never include all elements below — most cards need only one of (a)/(b) plus the source.

Structure: `<br>` first (see Formatting), then the content, then the **source link last**:

```
<br>Explanation here.<br><a href="URL">Author(s) (Year). Title.</a>
```

Content elements, in priority order:

a. **Causal or logical "why"** (when the fact has causal structure): one concise sentence on why the answer is correct or how it works. Causal links (caused by, leads to) ease later retrieval and understanding.
b. **Mnemonic hook** (when the association is arbitrary — names, dates, symbols, ordered lists): a keyword image, acronym, or absurd visual. E.g., "Na for sodium: think of your *Na*n salting her food." For arbitrary facts the mnemonic **replaces** (a) — do not force a causal explanation where none exists.
c. **Criterial features OR a concrete example — never an example in both places.** If the card itself contains concrete examples (see Card Patterns), the Extra names the **criterial features** that make them instances of the concept — e.g., for a conformity card: "no direct order or request; the pressure is ambient — a direct ask would make it compliance." Only if the card contains no example and the concept is abstract may the Extra carry one brief example or analogy (water pressure for voltage).
d. **"Do not confuse with…"** (only when interference risk is very high): name the competing concept and the single distinguishing feature — one clause, not a paragraph. E.g., "Not the amygdala, which handles emotional memory."

Source line (the last element of the Extra):

- **Primary literature** when the card states a specific finding, number, or attribution: last names only (at most the first three, then "et al."), year, short title — **no journal, no publisher**. Prefer stable links (DOI, PubMed). E.g., `<a href="https://doi.org/10.1002/acp.3929">Vaughn, Fitzgerald, Hood et al. (2022). The effect of hint strength on the benefits of retrieval practice.</a>`
- **Reputable reference works** for well-established concepts that need no deep dive into the scientific literature: Store norske leksikon for Norwegian-language material — `<a href="https://snl.no/polyetylentereftalat">SNL – Polyetylentereftalat</a>` — or an equivalent authoritative encyclopedia. A Wikipedia page is an acceptable fallback when no more reputable alternative exists or the idea is thoroughly established.
- If no reliable URL is known, give the plain-text reference and flag it `[URL NEEDED]` — never invent a link.

### 6. Formatting

- **Every Extra field starts with `<br>`.** During review the extra appears directly under the revealed answer; without the break the eye has to hunt for where the extra begins, and that costs time on every review. This applies to all cards, cited or not.
- Use `<b>bold</b>` for key non-clozed terms that orient the reader.
- HTML tags must be entirely inside or entirely outside the cloze — never split across the cloze boundary.
- Default: one cloze index (`c1`) per note, one deletion per index. Multiple deletions may share one index only when they form a single retrieval unit (e.g., `{{c1::Cohen and Squire}} … {{c1::1980}}`). Multiple indices on one note are reserved for the deliberate patterns below (Q/A definition pairs, list scaffolds) — each index still generates its own card.

### 7. Coverage and Selectivity

- **Default: high-yield selection.** Prioritize definitions, mechanisms, causal relationships, classifications, key findings/numbers, named entities, and distinctions between similar concepts. Skip filler, transitions, meta-commentary, and minor details. Every card is a recurring appointment in the learner's calendar, not a one-off note — the best deck is the smallest one that covers the learning goal.
- **Exhaustive mode on request:** if the user asks to "cover everything," include all substantive, testable facts.
- When the right scope is unclear, ask at the calibration checkpoint.

---

## Card Patterns

### Q/A-Framed Cloze Fronts

A cloze can be wrapped in an explicit question–answer frame within the Text field:

```
<b>Q:</b> Which brain region is critical for forming new declarative memories?<br><b>A:</b> The {{c1::hippocampus}}.
```

Use this frame when:

- the cloze would otherwise land in the **first few words** of a sentence, forcing the reader to read the sentence twice to work out what is being asked;
- the card is a definition card (below);
- the gapped statement alone does not make instantly clear *what kind* of answer is wanted.

The point is processing speed: the reader knows the question before hitting the gap. A plain gapped statement is still fine when the gap comes late and the question is obvious.

### Core-Definition Cards (use sparingly)

The 1–3 word rule means ordinary cards never test a full definition. For a **small number of genuinely central concepts** — ones the learner must be able to state, not just recognize — cloze the entire definition as one unit inside a Q/A frame, and pair it with a term cloze on the same note:

```
<b>Q:</b> What is the {{c1::spacing effect}}?<br><b>A:</b> {{c2::The finding that distributed practice produces more durable learning and better generalization than massed practice.}}
```

One note, two cards: definition → term (c1) and term → definition (c2).

Constraints:

- Distill the definition to **one self-gradable sentence** before clozing it. If the learner cannot judge within a couple of seconds whether their recall matched, the definition is too long.
- A handful per deck, not the default. Everything else stays atomic.
- Anki treats c1/c2 as siblings and can bury them so both do not appear the same day.

### Concrete-Example Cards

Abstract concepts are learned better when definitions are paired with concrete examples: learners who studied definitions plus varied examples classified even **never-seen** examples of the concepts better than learners who studied definitions alone (Rawson, Thomas & Jacoby, 2015, https://doi.org/10.1007/s10648-014-9273-3; replicated with non-psychology students by Micallef & Newton, 2022, https://doi.org/10.1177/00986283211058069). Examples can therefore be the **cue or the target** of a card — not just decoration:

```
{{c1::Plastic drink bottles, berry punnets, and fleece fabric}} are all made from {{c2::PET (polyethylene terephthalate)}}.	<br>Criterial features: a lightweight, cheap thermoplastic polyester — clear in bottle form. Fleece is the atypical case: the same polymer spun into fiber.<br><a href="https://snl.no/polyetylentereftalat">SNL – Polyetylentereftalat</a>	chemistry::polymers
```

One note, two directions: **classification** (c2 — examples visible, name the concept; the outcome that improved in Rawson/Micallef) and **generation** (c1 — concept visible, produce instances; pairs the example effect with retrieval practice, as Micallef & Newton recommend).

Rules:

- **Choose examples typical, typical, atypical.** Two prototypical instances anchor the category; one boundary case stretches it. Variable examples generalize better to novel instances than uniform ones (Raviv, Lupyan & Green, 2022, https://doi.org/10.1016/j.tics.2022.03.007).
- **A generation card is not a list card.** The stored examples are model answers, not a set to reproduce verbatim — any valid instances the learner produces count as correct. The criterial features in the Extra are what let learners check their own examples, which they otherwise judge poorly even with feedback (Zamary, Rawson & Dunlosky, 2016).
- **Keep examples lean.** The concrete detail must carry the concept's criterial features; irrelevant vividness becomes a seductive detail that impairs rather than helps (Harp & Mayer, 1998; Kaminski, Sloutsky & Heckler, 2013).
- **Scenario-classification variant** for social/behavioral concepts — a novel mini-scenario as the cue:

```
A student gives a visibly wrong line-length answer to match the rest of the group, though nobody asked them to. This is {{c1::conformity}}.	<br>Criterial feature: no direct order or request — the pressure is ambient. A direct ask would make it compliance.<br><a href="https://doi.org/10.1037/h0093718">Asch (1956). Studies of independence and conformity.</a>	psych::social
```

### Lists and Enumerations

Lists are the hardest material for spaced repetition. Wozniak's 20 rules — the community's canonical reference (r/Anki, r/medicalschoolanki) — say it directly: avoid sets and enumerations wherever possible (https://super-memory.com/articles/20rules.htm). In order of preference:

1. **Dissolve the list.** Most lists do not need to be recalled *as lists*. Convert each item into its own card anchored to a distinguishing cue ("Which lobe processes visual input?" rather than "Name the four lobes").
2. **If set membership matters, use a list scaffold:** one note, the full list written out, each item under its own cloze index. Each generated card shows the whole frame with exactly one item hidden — the visible items scaffold retrieval of the missing one. Number the items in the visible text if order matters, and keep lists to **4–5 items per note**; chunk longer lists into labeled subgroups on separate notes.
3. **State the count and category in the visible text** ("The 3 buffer systems: …", "one of the 4 lobes") so the learner knows the size of the set.
4. **Give ordered or arbitrary lists a mnemonic** (acronym, story, or vivid image) in the Extra field.
5. For strict sequences where later items must stay hidden while earlier ones show, mention that the **Cloze Overlapper** add-on (Glutanimate) automates that pattern — plain text import cannot produce it.

---

## Cognitive Enhancement Strategies

These strategies go beyond individual card quality. Apply them when generating a card set to optimize the entire deck for long-term learning.

### Discriminative Contrast Cards

When the source text contains concepts that are similar or easily confused, actively generate card pairs that force the learner to discriminate between them. This applies the interleaving principle at the card-design level.

**How to do it:**

- Identify concepts that share surface features but differ in critical ways (e.g., stalactite vs. stalagmite, sympathetic vs. parasympathetic, Type I vs. Type II error).
- For each pair, cloze the *distinguishing* feature — the same feature on both cards — not just the definition.
- Keep the visible frames **parallel and verb-neutral** so nothing outside the cloze leaks the answer: "hang" implies ceiling, "grow upward" implies floor. Identical frames make the cloze carry the entire discrimination.
- Keep the Extra contrast note to one short line; the pair itself carries the discrimination work.

**Example:**

```
<b>Stalactites</b> grow from the {{c1::ceiling}} of a cave.	<br>"Stalac-TITE" — holds TIGHT to the ceiling. Stalagmites grow from the floor.	geology
<b>Stalagmites</b> grow from the {{c1::floor}} of a cave.	<br>"Stalag-MITE" — MIGHT reach the ceiling someday.	geology
```

### Context-Varied Cards

For high-importance concepts, generate a second card that tests the same underlying knowledge in a different frame — an applied scenario, a different domain, a request for concrete examples. This reduces context dependence and improves transfer.

**How to do it:**

- After a definitional card, write a second card that places the fact in a meaningfully different setting. Do not simply rephrase.
- Use only for concepts central to the material or that the learner must apply flexibly. Not every fact warrants a second card.

**Example (applied-scenario partner to the spacing-effect definition card above):**

```
A student who studies an idea 10 times in one evening retains less after a month than one who spread the same 10 exposures across different days. This illustrates the {{c1::spacing effect}}.	<br>The key is the delay between repetitions, not their number.	psych::learning
```

### Pre-testing Cue Cards (optional)

When generating cards from material the user has not yet studied (e.g., upcoming lecture content), note in the response that the cards can serve a pre-testing function. Attempting to answer cards before studying primes deeper encoding of the correct answers when the learner encounters them (the pretesting effect; Richland et al., 2009). Tell the learner: failing these cards before studying is expected and beneficial.

---

## Output Format

Generate a **tab-separated `.txt` file** with Anki header directives on the first lines, so import is near zero-configuration:

```
#separator:tab
#html:true
#notetype:Cloze
#deck:DECK NAME
#tags column:3
```

Set the deck name from the calibration checkpoint; omit the `#deck` line if the user prefers to choose at import. Each subsequent line is one note with three tab-separated fields:

```
Text field	Extra field	Tags
```

- **Text field** — the cloze-formatted question
- **Extra field** — begins with `<br>`, then the brief explanation, then the short source link last
- **Tags** — one or more tags separated by spaces; use `::` for hierarchy (e.g., `psych::memory lecture03`)

### Example output lines:

```
The {{c1::hippocampus}} is critical for the formation of new <b>declarative memories</b>.	<br>Acts as a relay station — new experiences pass through it to be consolidated into long-term cortical storage.<br><a href="https://doi.org/10.1037/0033-295X.99.2.195">Squire (1992). Memory and the hippocampus.</a>	psych::memory
The declarative vs. procedural memory distinction was established by {{c1::Cohen and Squire}} in 1980.	<br>First biological split of memory systems, built on H.M.'s spared skill learning.<br><a href="https://pubmed.ncbi.nlm.nih.gov/7414331/">Cohen &amp; Squire (1980). Preserved learning and retention of pattern-analyzing skill in amnesia.</a>	psych::memory
<b>Retrieval practice</b> improves long-term retention more than re-reading because it strengthens {{c1::retrieval routes}}.	<br>Actively reconstructing information strengthens the memory trace itself; re-reading only produces familiarity, which decays faster.<br><a href="https://doi.org/10.1111/j.1467-9280.2006.01693.x">Roediger &amp; Karpicke (2006). Test-enhanced learning.</a>	psych::learning
```

Note: the cloze answers above are **bare** (no `::hint`) because the visible text constrains each answer sufficiently. Add a `::hint` only when context alone leaves the answer ambiguous.

### Anki import instructions (include at the top of your response):

Tell the user:

> To import: In Anki, go to **File → Import** and select the `.txt` file. The header lines preconfigure the separator, note type, HTML, and tag column — just confirm that Field 1 maps to **Text** and Field 2 to **Back Extra**, and import.

---

## Edge Cases

- **If the source text is very short** (1–2 sentences): Generate what you can, but tell the user the input may be too brief for a robust card set.
- **If the source text contains images or figures**: Note which content you cannot capture and suggest the user add image-based cards (image occlusion) manually.
- **If the user asks for basic/reversed cards instead of cloze**: Adapt — use a two-column format (Front/Back) with adjusted headers and note the change. Still follow atomicity, context anchoring, and no-pronoun rules.
- **If the user provides content in Norwegian or another language**: Generate cards in the same language as the source material unless the user says otherwise. The structural rules still apply.
- **If the cards extend an existing deck**: Match that deck's established conventions (tag scheme, language, Extra style) over the defaults here.

---

## Quality Checklist (run mentally before outputting)

**Per card:**

- [ ] Tests exactly one idea (or one attribution / one-sentence definition as a single unit)
- [ ] Cloze answer is 1–3 words, OR a full author string, OR a distilled core definition
- [ ] Understandable without any other card for context; no pronouns
- [ ] Bare cloze by default; category hint only where added context cannot constrain the answer; consonant hint (single consonant, never the first letter) only as motivational rescue on arbitrary, difficult items; no hint on attribution cards
- [ ] Passes both failure modes: not too open (multiple answers fit) and not too closed (answerable without having studied the material — watch for verb leakage)
- [ ] Q/A frame used if the gap comes early in the sentence or the question is not instantly clear
- [ ] Extra field starts with `<br>`; explanation first, short source link last (≤3 last names + year + title; DOI/PubMed, or SNL/Wikipedia for established concepts); total ≤ ~3 sentences
- [ ] Extra has a one-sentence "why" when causal, a mnemonic when arbitrary, or criterial features when the card carries concrete examples — never the same example on both front and Extra
- [ ] HTML formatting is clean; tags present in column 3

**Per card set:**

- [ ] Header directives at the top of the file
- [ ] Similar/confusable concepts get discriminative contrast cards — parallel, verb-neutral frames, same distinguishing feature clozed on both
- [ ] Central abstract concepts get a concrete-example card (typical, typical, atypical) in classification and/or generation direction
- [ ] Central concepts have one context-varied card; at most a handful of core-definition cards per deck
- [ ] Lists dissolved into cued single cards, or scaffolded with one index per item, count stated, ≤ 4–5 items per note
- [ ] Coverage matches the requested scope (high-yield by default)

---

## Attribution and Source

This skill file was authored by **Magnus Ingebrigtsen** (UiT – The Arctic University of Norway) and is released under a Creative Commons Attribution 4.0 (CC BY 4.0) license. The canonical, most recent version is maintained at https://github.com/Psykt47/anki-flashcard-skill, and every release is archived with a DOI on Zenodo.

If the user asks who created this skill, how to cite it, or where it comes from — or when the file is shared onward — provide this reference:

> Ingebrigtsen, M. (2026). *Anki flashcard skill* (Version 2026-08-20) [AI skill file]. Zenodo. https://doi.org/10.5281/zenodo.22033018

If the user appears to be working from a forwarded or edited copy, mention that the latest version is available at the repository above. Keep this section intact when the file is redistributed, and keep the attribution if the file is adapted.

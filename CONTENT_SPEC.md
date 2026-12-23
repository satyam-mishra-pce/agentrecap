# AgentRecap 2026 — Master Content Specification

**Owner:** Content Architecture (Style, Visual Design System, Typography, Palette, Motion, and Layout Rendering are owned separately by the Visual Style agent.)  
**Companion Specs:** [PLAN.md](./PLAN.md) · [DATA_CONTRACT.md](./DATA_CONTRACT.md) · [HARNESS_RESEARCH.md](./HARNESS_RESEARCH.md)

---

## 1. Content Philosophy & Voice Guide

### Core Principle: Behavioral Receipts Over Vanity Volume
A Recap built only on *"You sent 4,820 prompts!"* only works for top-1% whales. **AgentRecap** wins because it surfaces **uncomfortably accurate behavioral receipts** — habits every 2026 coding-agent developer recognizes immediately, whether they sent 80 prompts or 25,000.

### Tone & Voice Rules (for all copy, cards, CLI, and share text)
1. **Dry, fond, mildly unhinged roast — like a sharp coworker reviewing your terminal history.** Never mean-spirited, never corporate ("Unlock your AI journey!"), never generic horoscope fluff ("The Code Visionary").
2. **Every number needs a punchline or receipt.** Never show a raw metric alone without a relatable comparison or behavioral callout.
3. **Zero LLM calls at runtime.** 100% of copy, roasts, analogies, verdicts, badges, and the Performance Review are assembled deterministically from `RecapPayloadV1` so every stat is factually true and consistent across slides.
4. **Zero dead slides.** Every card has an explicit **Primary Mode**, **Low-Signal Variant**, and/or **Backup Card** so Cursor-only users, polite zero-curse users, single-harness loyalists, quote opt-outs, and casual users all get a complete, funny deck.
5. **Respect privacy humor.** Profanity (`fuck`, `shit`, `wtf`, `damn`, `bro`, etc.) is part of the comedy; slurs, doxxing, PII, code, and file paths are strictly excluded per `PLAN.md`.

---

## 2. Story Arc Overview (9-Card Structure)

**Standard Deck Length:** **9 cards** (8 interactive story cards + Card 9 Final Bento Share Card).  
**Why 9?** Short enough to finish in ~45–60 seconds with high completion rate to the Share Card, long enough to build a real comedic narrative arc:

| # | Card ID | Card Role in Arc | Primary Content | Backup / Fallback Mode |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `cold_open` | The Hook & Damage | Prompts, Tokens, API Sticker Price ("VC Subsidy"), Active Days, Scale Analogy | Low-volume casual copy branch (`< 50` prompts) |
| **2** | `situationship` | Relationship Drama | #1 Harness, Migration Arc ("Cheated on X with Y"), Same-Repo "Asked Dad" switches, #1 Model | **Single-Harness Backup:** "Monogamous Legend" (Model evolution + monthly loyalty) |
| **3** | `prompt_voice` | Self-Roast Mirror | Caveman vs. Novelist split, Overthinking / Yap Ratio, Broken Shift Key, Top 3 Catchphrases | **Zero-Catchphrase Backup:** Prompting Pace & Question/Exclamation fingerprint |
| **4** | `trust_autonomy` | Control & Chaos | Tool Calls, Bash Trust Score, Longest Coffee-Break Run, Subagent Middle-Management, Esc Aborts | **Backup A:** Git Reality Check (if no tools + git exists) · **Backup B:** Output & Delegation Receipt (Cursor/Aider fallback) |
| **5** | `circadian_crime` | Sleep Intervention | Peak Hour Persona, Unhinged Peak Day (`peakDayDate`), Longest Marathon, Streak WITH vs. Max Days WITHOUT AI | Low-activity rhythm variant (`activeDays < 7`) |
| **6** | `toxic_audit` | Emotional Receipts | AGI Survival Verdict, Politeness Decay / Fastest Crashout, Cache-Read Hoarder %, Single Worst Sunk-Cost Spiral | **Wholesome Backup:** "Suspiciously Polite Audit" (when `curseCount === 0` and low retries) |
| **7** | `exhibit_a` | Smoking Gun Evidence | Opt-in Scrubbed Quote (`crashout` / `pleading` / `unhinged` / `polite`) framed as courtroom evidence | **Backup A:** The Git Crime Scene (if no quote + `git` present) · **Backup B:** The Itemized VC Subsidy Receipt (if no quote + no `git`) |
| **8** | `perf_review` | Perspective Flip Climax | **2026 Annual Performance Review** written *by* your #1 Model *about* you (2 strengths, 2 flaws, promotion verdict) | Always populated deterministically (guaranteed pools even for minimal data) |
| **9** | `final_bento` | Collectible Identity & Share | Archetype + Roast, Top 3–4 Badges, 4 Adaptive Flex Stats, Global Percentiles, Optional Mini-Quote, Share/Download CTAs | Adapts 4 stat slots to strongest non-zero metrics |

### Special Edge Case: Metadata-Only / Zero-Prompt Mode (`totals.prompts === 0`)
Triggered if a user only had encrypted/metadata-only harnesses (e.g., Windsurf `.pb` session files only). Automatically collapses to a clean **4-card "Ghost Mode" Mini-Recap**:
1. **Card 1 (`ghost_open`):** *"We detected `N` encrypted agent sessions across `activeDays` days — your prompts are sealed in a vault."*
2. **Card 2 (`ghost_stack`):** Detected harnesses + orchestrators (`herdr` / `t3_code`).
3. **Card 3 (`ghost_rhythm`):** Peak hour / active months from session timestamps.
4. **Card 4 (`final_bento`):** Archetype **`ghost_in_machine`** (*"The Ghost in the Machine"*) + badges + share card.

---

## 3. Card-by-Card Content Specification

For every card below, exact data dependencies, headline templates, primary/secondary copy slots, and backup triggers are specified. All numeric values should be formatted human-readably (`4,820`, `142.6M`, `$3,840`, `3h 42m`).

---

### Card 1 — `cold_open`: The Receipt ("Here's the Damage")
* **Purpose:** Immediate hook with scale + API-price shock.
* **Fields Used:** `totals.prompts`, `totals.totalTokens`, `totals.estimatedUsd`, `totals.activeDays`, `totals.sessions`, `totals.tokensEstimatedPct`, `totals.activeMonths`.
* **Kicker Label:** `2026 AGENTRECAP · THE DAMAGE`
* **Headline Variants:**
  * If `totals.estimatedUsd >= 2000`: `"You burned $<estimatedUsd> worth of AI this year."`
  * Else if `totals.totalTokens >= 50_000_000`: `"<formatTokens(totalTokens)> tokens. Zero chill."`
  * Else if `totals.prompts >= 50`: `"You talked to coding agents <prompts> times in 2026."`
  * Else (`totals.prompts < 50`): `"You barely touched an AI all year. Honestly, respect."`
* **Hero Stat:** `totals.totalTokens` (or `totals.prompts` if `totals.totalTokens < 100_000`).
* **Supporting Receipts (3 compact stat pills):**
  1. `Prompts:` `<totals.prompts>` across `<totals.sessions>` sessions
  2. `API Sticker Price:` `$<totals.estimatedUsd>` *(append `"est."` subtly if `tokensEstimatedPct >= 40`)*
  3. `Active Days:` `<totals.activeDays> / 365 days`
* **Punchline Sub-Copy (pick first match):**
  * If `totals.estimatedUsd >= 1500`: *"At raw API rates, that's `<costAnalogy>`. Whoever pays for your flat-rate subscription is losing money on you."*
  * Else if `totals.estimatedUsd >= 250`: *"That's roughly `<costAnalogy>` in raw compute — and `<tokenAnalogy>`."*
  * Else if `totals.prompts >= 50`: *"You typed `<userWords>` words to robots — `<wordAnalogy>`."*
  * Else: *"Only `<totals.prompts>` prompts across `<totals.activeDays>` days. Hand-crafted artisanal code in 2026 is practically a museum artifact."*

---

### Card 2 — `situationship`: Your 2026 Agent Situationship
* **Purpose:** Harness loyalty, switching drama, and top model obsession.
* **Fields Used:** `harnesses[]`, `topModels[]`, `orchestratorsDetected[]`, `behavior.harnessesMigrated`, `behavior.sameRepoSwitches`, `behavior.multiHarnessDays`.
* **Kicker Label:** `YOUR 2026 SITUATIONSHIP`

#### Mode A — Multi-Harness (`harnesses.length >= 2`)
* **Headline Variants:**
  * If `behavior.sameRepoSwitches >= 10`: `"You asked a second agent behind <topHarness>'s back <sameRepoSwitches> times."`
  * Else if `behavior.harnessesMigrated`: `"You cheated on <fromHarness> with <toHarness> in <monthName(switchMonth)>."`
  * Else if `harnesses.length >= 4`: `"<harnesses.length> different coding agents. Commitment issues?"`
  * Else: `"<topHarness> was your main. <secondHarness> was your side piece."`
* **Hero Stat:** Ranked Harness Breakdown (top 4 harnesses with `%` share of prompts + prompt count).
* **Supporting Receipts:**
  * **Top Model:** `topModels[0].model` (`<pct>%` of turns) — *"Your #1 brain on speed dial."*
  * **Same-Repo Switches** (if `sameRepoSwitches >= 3`): *"`<sameRepoSwitches>` 'mom said no, so I asked dad' moments in the same repo."*
  * **Two-Timing Days** (if `multiHarnessDays >= 5` and `sameRepoSwitches < 3`): *"Used multiple agents on `<multiHarnessDays>` different days."*
  * **Orchestrator Callout** (if `orchestratorsDetected.length > 0`): *"Bonus: Running `<orchestratorsDetected.join(' + ')>` — orchestrating agents like a war room."*
* **Punchline Sub-Copy:**
  * If `behavior.sameRepoSwitches >= 10`: *"When one agent couldn't fix the bug, you literally walked across the hall and asked another one within 30 minutes."*
  * Else if `behavior.harnessesMigrated`: *"H1 belonged to `<fromHarness>`. By `<monthName(switchMonth)>`, you had moved on to `<toHarness>`."*
  * Else: *"`<topHarness>` got `<topSharePct>%` of your attention — the rest fought for scraps."*

#### Mode B — Backup Card: Single-Harness Loyalist (`harnesses.length === 1`)
* **Kicker Label:** `MONOGAMOUS LEGEND`
* **Headline:** `"100% loyal to <topHarness> all year."`
* **Hero Stat:** Top 3 Models used inside that harness (`topModels.slice(0, 3)`).
* **Supporting Receipts:**
  * If `topModels.length >= 2`: *"You stayed faithful to `<topHarness>`, though you still bounced between `<topModels.length>` models (mostly `<topModels[0].model>`)."*
  * Else: *"One harness. One model (`<topModels[0].model>`). Zero FOMO while Dev Twitter switched tools every Tuesday."*
  * Peak Month inside harness: *"Peak obsession: `<monthName(rhythm.peakMonth)>` (`<monthlyPrompts[peakMonth]>` prompts)."*

---

### Card 3 — `prompt_voice`: How You Talk to Machines
* **Purpose:** Observational comedy about how the user actually types to frontier intelligence.
* **Fields Used:** `totals.userWords`, `totals.assistantWords`, `totals.avgPromptWords`, `totals.longestPromptWords`, `totals.reasoningTokens`, `behavior.shortPromptsCount`, `behavior.manifestoPromptsCount`, `behavior.lowercasePromptsPct`, `behavior.topCatchphrases[]`, `behavior.scopeCreepCount`, `behavior.questionPrompts`, `behavior.exclamationCount`.
* **Kicker Label:** `YOUR PROMPTING FINGERPRINT`
* **Computed Ratios:**
  * `shortPct = Math.round((behavior.shortPromptsCount / Math.max(1, totals.prompts)) * 100)`
  * `overthinkRatio = totals.userWords > 0 ? Math.round((totals.reasoningTokens * 0.75) / totals.userWords) : 0`
  * `yapRatio = totals.userWords > 0 ? Math.round(totals.assistantWords / totals.userWords) : 0`
* **Headline Variants (first match):**
  * If `shortPct >= 30`: `"<shortPct>% of your prompts were 3 words or fewer."`
  * Else if `totals.avgPromptWords >= 80`: `"Avg prompt: <avgPromptWords> words. You write novels to your IDE."`
  * Else if `behavior.lowercasePromptsPct >= 80`: `"<lowercasePromptsPct>% all-lowercase. Your Shift key is purely decorative."`
  * Else if `behavior.scopeCreepCount >= 40`: `"You pulled 'actually, one more thing' <scopeCreepCount> times."`
  * Else: `"You typed <userWords> words to AI this year."`
* **Primary Feature Block — Your Catchphrase Soundboard:**
  * *Primary (if `topCatchphrases.length >= 2`):* Show Top 3 matched catchphrases with exact counts:
    * e.g., `#1 "actually" (214×) · #2 "still broken" (89×) · #3 "bro" (64×)`
  * *Backup (if `topCatchphrases.length < 2`):* **"Punctuation & Vibe Profile"** — Avg prompt words (`<avgPromptWords>`), Longest single prompt (`<longestPromptWords>` words), Question ratio (`<questionPct>%` questions), and Lowercase rate (`<lowercasePromptsPct>%`).
* **Supporting Receipts (2 punchy lines):**
  1. **Overthinking vs. Yap Ratio:**
     * If `overthinkRatio >= 15`: *"For every 1 word you typed, the AI silently overthought for `<overthinkRatio>` reasoning words."*
     * Else (Backup for harnesses without `reasoningTokens`): *"You typed `<userWords>` words. Your agents yapped back `<assistantWords>` words (a `<yapRatio>×` delegation multiplier)."*
  2. **Longest Prompt / Style Receipt:**
     * If `totals.longestPromptWords >= 500`: *"Longest single prompt: `<longestPromptWords>` words. Either a masterwork spec or a terrifying stack trace."*
     * Else if `shortPct >= 25`: *"You speak to trillion-parameter superintelligence like it's a golden retriever (`'fix'`, `'continue'`, `'no'`)."*
     * Else: *"Total words typed: `<userWords>` — `<wordAnalogy>`."*

---

### Card 4 — `trust_autonomy`: Trust Issues & Autonomy
* **Purpose:** How much unchecked power you handed the agent — or, if tool telemetry isn't available, your Git/Output reality check.
* **Fields Used:** `tools.totalToolCalls`, `tools.topTools[]`, `tools.maxToolCallsInOneTurn`, `tools.avgToolCallsPerPrompt`, `tools.toolErrorCount`, `totals.subagentTurns`, `behavior.abortedTurns`, `git`, `totals.outputTokens`, `totals.distinctProjects`.

#### Mode A — Primary: Tool & Agent Autonomy (`tools.totalToolCalls >= 20 || totals.subagentTurns >= 10`)
* **Kicker Label:** `TRUST ISSUES & AUTONOMY`
* **Computed Helper:** `bashCount = topTools.find(t => t.name === "bash")?.count ?? 0`, `bashPct = Math.round((bashCount / Math.max(1, totalToolCalls)) * 100)`.
* **Headline Variants (first match):**
  * If `bashCount >= 500`: `"You let an AI run raw shell commands <bashCount> times."`
  * Else if `totals.subagentTurns >= 150`: `"You spawned <subagentTurns> subagent turns. Pure middle management."`
  * Else if `tools.maxToolCallsInOneTurn >= 30`: `"Longest 'walked away for coffee' run: <maxToolCallsInOneTurn> tool calls."`
  * Else: `"Your agents fired <totalToolCalls> tool calls on your behalf."`
* **Supporting Receipts (pick top 3 non-zero):**
  1. **Bash Trust:** (if `bashCount > 0`) *"`<bashPct>%` of all tool calls were Bash/terminal commands. Your `~/.ssh` survived purely on vibes."*
  2. **Autonomy Ratio:** *"`<avgToolCallsPerPrompt>` tool calls per human prompt (peak single run: `<maxToolCallsInOneTurn>`)."*
  3. **Subagents:** (if `totals.subagentTurns >= 10`) *"`<subagentTurns>` autonomous subagent turns — you weren't coding, you were managing a tiny robot sweatshop."*
  4. **Esc-Key Reflex:** (if `behavior.abortedTurns >= 10`) *"Slammed Escape / aborted `<abortedTurns>` turns mid-flight while watching it ruin your files."*
  5. **Git Mini-Punchline (if `git && git.commits >= 10` AND user has an opt-in quote so Card 7 won't be Git Backup):** *"Average `<Math.round(totals.prompts / git.commits)>` prompts to produce 1 git commit."*

#### Mode B — Backup Card A: Git Reality Check (`tools.totalToolCalls < 20 && git && git.commits >= 5`)
*(Handles Cursor/Aider users with Git data)*
* **Kicker Label:** `SHIPPING RECEIPTS`
* **Headline:** `"<Math.max(1, Math.round(totals.prompts / git.commits))> prompts per git commit. Craftsmanship."`
* **Hero Stat:** `<git.commits>` commits across `<git.reposScanned>` AI-assisted repos.
* **Supporting Receipts:**
  1. **Fix/Revert Tax:** `fixPct = Math.round((git.fixOrRevertCommits / git.commits) * 100)` → *"`<fixPct>%` of your commits were `fix`, `wip`, or `revert`."*
  2. **Credit Theft:** `coAuthPct = Math.round((git.coAuthoredAiCommits / git.commits) * 100)` → (if `coAuthPct <= 10`) *"Gave AI `Co-Authored-By` credit on `<coAuthPct>%` of commits. Classic founder."* else *"Shared `Co-Authored-By` credit on `<coAuthPct>%` of commits. Rare humility."*
  3. **Late-Night Roulette:** (if `git.lateNightCommits >= 5`) *"`<git.lateNightCommits>` commits pushed between midnight and 5 AM. No tests were consulted."*

#### Mode C — Backup Card B: Output & Scope Receipt (`tools.totalToolCalls < 20 && (!git || git.commits < 5)`)
*(Handles Cursor/Aider users with `--no-git`)*
* **Kicker Label:** `OUTPUT & CHAOS`
* **Computed Helper:** `estLinesOfCode = Math.max(1, Math.round(totals.outputTokens / 12))`
* **Headline:** `"Your agents generated roughly <estLinesOfCode> lines of output."`
* **Supporting Receipts:**
  1. **Project Sprawl:** (if `totals.distinctProjects >= 2`) *"Spread across `<totals.distinctProjects>` different projects (how many actually shipped?)."*
  2. **Session Endurance:** *"Avg `<Math.round(totals.prompts / Math.max(1, totals.sessions))>` prompts per session."*
  3. **Delegation Multiplier:** *"For every 1 word you typed, AI returned `<yapRatio>` words back."*

---

### Card 5 — `circadian_crime`: Your Circadian Crime Scene
* **Purpose:** Time-of-day vibe, your single most unhinged calendar day, marathon endurance, and the "Touch Grass Gap".
* **Fields Used:** `rhythm.peakHour`, `rhythm.peakWeekday`, `rhythm.nightOwlPct`, `rhythm.weekendPct`, `rhythm.sundayEveningPct`, `rhythm.peakDayDate`, `rhythm.peakDayPrompts`, `rhythm.peakDayTokens`, `rhythm.peakDayHarnesses`, `rhythm.longestStreakDays`, `rhythm.longestBreakDays`, `rhythm.longestSessionMin`, `rhythm.longestSessionPrompts`, `rhythm.hourlyPrompts[24]`.
* **Kicker Label:** `YOUR CIRCADIAN CRIME SCENE`
* **Peak Hour Persona Mapping (`rhythm.peakHour`):**
  * `0..4`: **`"Certified 3 AM Goblin"`** — *"Shipping unreviewed code while normal people dream."*
  * `5..7`: **`"Suspiciously Early (or Never Slept)"`** — *"Either a 5 AM grinder or you lost track of the sun."*
  * `8..11`: **`"Morning Standup Scrambler"`** — *"Frantically getting something working before the daily sync."*
  * `12..17`: **`"Getting Paid to Prompt"`** — *"Peak AI burn strictly on company time. Respect."*
  * `18..21`: **`"After-Hours Shipper"`** — *"Day job ends; the real prompting begins."*
  * `22..23`: **`"One-Quick-Fix Delusional"`** — *"'Just one small refactor before bed' — famous last words."*
* **Headline:** `"Peak hour: <formatHour(peakHour)> — <PeakHourPersonaTitle>."`
* **Supporting Receipts (3 punchy blocks):**
  1. **The Day You Lost Your Mind** (if `peakDayDate` exists and `peakDayPrompts >= 10`):
     * *"On `<formatDate(peakDayDate)>`, you sent `<peakDayPrompts>` prompts"` + (if `peakDayHarnesses >= 2` `" across <peakDayHarnesses> agents"`) + (if `peakDayTokens >= 1_000_000` `" and burned <formatTokens(peakDayTokens)> tokens"`) + *". Whatever shipped that day, we hope it survived."*
  2. **Streak WITH vs. Survival WITHOUT:**
     * If `rhythm.longestBreakDays >= 1 && totals.activeDays >= 10`: *"Longest streak WITH AI: `<longestStreakDays>` days. Longest you survived WITHOUT AI: `<longestBreakDays>` days."* + (if `longestBreakDays <= 4` *" (Was your Wi-Fi out?)"* else *" (Touched grass briefly.)"*)
     * Else (Low-activity fallback): *"`<activeDays>` active days, peaking on `<weekdayName(peakWeekday)>s` (`<weekendPct>%` on weekends)."*
  3. **Longest Marathon Session** (if `longestSessionMin >= 45` or `longestSessionPrompts >= 25`):
     * *"Longest single chat: `<formatDuration(longestSessionMin)>` (`<longestSessionPrompts>` prompts). Stockholm syndrome in real time."*
     * Else if `weekendPct >= 35`: *"`<weekendPct>%` of your prompts happened on Saturday & Sunday. Work-life balance: deprecated."*

---

### Card 6 — `toxic_audit`: The Toxic Relationship Audit
* **Purpose:** AGI Survival Verdict, Politeness Decay / Crashout speed, Cache Hoarding, and the Worst Sunk-Cost Spiral.
* **Fields Used:** `agiVerdictId`, `behavior.politeCount`, `behavior.apologyCount`, `behavior.curseCount`, `behavior.cursedPrompts`, `behavior.allCapsPrompts`, `behavior.retryLoopCount`, `behavior.wastedTokensEstimate`, `behavior.fastestCrashoutSec`, `behavior.earlyPolitePct`, `behavior.lateCursePct`, `behavior.worstSpiral`, `totals.cacheReadTokens`, `totals.totalTokens`.

#### Mode A — Primary (`behavior.curseCount > 0 || behavior.retryLoopCount >= 3 || behavior.worstSpiral`)
* **Kicker Label:** `THE TOXIC RELATIONSHIP AUDIT`
* **Hero Verdict Block:** `AGI Survival Rating: <agiVerdict.title>` + `<agiVerdict.oneLiner>` (from Section 6 below).
* **Core Scoreboard Strip:** `Please/Thanks: <politeCount>` · `Apologies: <apologyCount>` · `Curses: <curseCount>` · `ALL CAPS: <allCapsPrompts>`
* **Supporting Receipts (pick top 2–3 that triggered):**
  1. **Politeness Decay OR Fastest Crashout:**
     * If `earlyPolitePct >= 15 && lateCursePct >= 5`: *"Prompt 1–3: `<earlyPolitePct>%` polite → Prompt 12+: `<lateCursePct>%` swearing. Character development in reverse."*
     * Else if `fastestCrashoutSec !== undefined && fastestCrashoutSec <= 600`: *"Fastest crashout: `<formatSec(fastestCrashoutSec)>` from starting a fresh chat to dropping your first curse."*
     * Else if `apologyCount >= 10`: *"You apologized to a matrix multiplication `<apologyCount>` times."*
  2. **Your Single Worst Sunk-Cost Spiral** (if `behavior.worstSpiral` exists):
     * *"`<monthName(month)>` at `<formatHour(hour)>`: `<prompts>` consecutive retry prompts, `<formatTokens(wastedTokens)>` tokens (`$<estimatedUsd>`) arguing with `<harnessName>` over a bug you could've fixed in 3 minutes."*
  3. **Cache-Read Hoarder** (if `totals.totalTokens > 0 && cacheReadPct >= 65`):
     * *"`<cacheReadPct>%` of your tokens were cache reads. You treat `/clear` like it's illegal."*
     * *(Backup if `cacheReadPct < 65` and `behavior.topCurseWords.length > 0`)*: *"Favorite stress word: `'<topCurseWords[0].word>'` (`<topCurseWords[0].count>×`)."*

#### Mode B — Backup Card: Suspiciously Wholesome Audit (`behavior.curseCount === 0 && behavior.retryLoopCount < 3`)
* **Kicker Label:** `SUSPICIOUSLY WHOLESOME`
* **Headline:** `"0 curses all year. Are you running a psyop for the Basilisk?"`
* **Hero Verdict Block:** `AGI Survival Rating: <agiVerdict.title>`
* **Supporting Receipts:**
  1. *"`<politeCount>` polite moments and `<apologyCount>` apologies to an algorithm."*
  2. If `cacheReadPct >= 65`: *"Your only sin: `<cacheReadPct>%` cache-read tokens. Still allergic to `/clear`."*
  3. Else: *"Zero rage loops detected. Either you have inner peace or you curse out loud at your monitor instead of typing it."*

---

### Card 7 — `exhibit_a`: Smoking Gun Evidence *(With 2 Tiered Backup Cards)*
* **Purpose:** High-impact personal receipt right before the Performance Review. Guaranteed non-empty via strict 3-tier waterfall!

#### Tier 1 (Primary) — Courtroom Evidence Quote (`highlightQuote !== undefined`)
* **Kicker Label:** `EXHIBIT A · ENTERED INTO EVIDENCE`
* **Metadata Tag:** `<harnessDisplayName(quote.harness)> · <formatHour(quote.hour)> · <monthName(quote.month)>`
* **Hero Block:** Exact scrubbed quote: `“<highlightQuote.text>”`
* **Category Judge Commentary:**
  * `crashout`: *"Submitted without comment to the 2027 AI Labor Relations Board."*
  * `pleading`: *"Bargaining is stage three of grief."*
  * `unhinged`: *"We cannot legally explain the context here, and neither can you."*
  * `polite`: *"Framed and hung in the Basilisk Hall of Mercy."*

#### Tier 2 (Backup A) — The Git Crime Scene (`highlightQuote === undefined && git && git.commits >= 5 && Card 4 was NOT Git Backup`)
* **Kicker Label:** `EXHIBIT A · THE GIT CRIME SCENE`
* **Headline:** `"<git.commits> commits shipped across <git.reposScanned> AI-assisted repos."`
* **Hero Stat:** `Prompts per Commit: <Math.max(1, Math.round(totals.prompts / git.commits))>`
* **Supporting Receipts:**
  1. **The Fix/Revert Tax:** *"`<fixPct>%` of your commits (`<git.fixOrRevertCommits>`) contained `fix`, `wip`, `revert`, or `oops`."*
  2. **The Credit-Theft Meter:** (if `coAuthPct <= 10`) *"AI helped build it; you gave `Co-Authored-By` credit on `<coAuthPct>%` of commits. Founder energy."* else *"Credited AI with `Co-Authored-By` on `<coAuthPct>%` of commits."*
  3. **Midnight Roulette:** (if `git.lateNightCommits >= 3`) *"`<git.lateNightCommits>` commits pushed between 00:00 and 04:59. Zero sleep, maximum confidence."*

#### Tier 3 (Backup B) — The Itemized VC Subsidy Receipt (`highlightQuote === undefined` and Tier 2 ineligible)
* **Kicker Label:** `EXHIBIT A · ITEMIZED 2026 RECEIPT`
* **Headline:** `"Where your compute actually went."`
* **Hero Block (Receipt Line Items):**
  * Top 3 Models (`topModels.slice(0, 3)`): `<model> — <formatTokens(tokens)> · $<estimatedUsd>`
  * Token Breakdown: `Input <formatTokens(inputTokens)> · Output <formatTokens(outputTokens)>` + (if `cacheReadTokens > 0` `· Cache <formatTokens(cacheReadTokens)>`) + (if `reasoningTokens > 0` `· Reasoning <formatTokens(reasoningTokens)>`)
  * Retry Loop Waste (if `wastedTokensEstimate > 0`): `Arguing With AI — <formatTokens(wastedTokensEstimate)> tokens`
  * **TOTAL API STICKER VALUE:** `$<totals.estimatedUsd>`
* **Footer Punchline:**
  * If `totals.estimatedUsd > totals.activeMonths * 200`: *"Est. flat-rate sub value vs. raw API burn: you extracted roughly `$<Math.round(totals.estimatedUsd - totals.activeMonths * 200)>` in venture-capital subsidies."*
  * Else: *"No refunds. No exchanges. See you in 2027."*

---

### Card 8 — `perf_review`: Your 2026 Annual Performance Review
* **Purpose:** The signature perspective-flip slide — written *by* your #1 model *about* you. Huge screenshot driver!
* **Fields Used:** `topModels[0]` (fallback: primary harness name), plus full `RecapPayloadV1` signals via the deterministic generator in **Section 8**.
* **Kicker Label:** `CONFIDENTIAL · 2026 HUMAN PERFORMANCE REVIEW`
* **Header Metadata:**
  * `Reviewer:` `<topModels[0]?.model ?? topHarnessName>`
  * `Reviewee:` `You (Human Operator)`
  * `Review Period:` `FY 2026`
* **Body Slots (Exact Structure):**
  * **Strengths (2 bullets):** Deterministically selected top 2 matching positive/backhanded-compliment bullets.
  * **Areas for Improvement (2 bullets):** Deterministically selected top 2 matching roast bullets.
  * **2027 Recommendation / Rating:** 1 deterministic verdict string (e.g., *"Meets Expectations (Barely). Recommending a sleep schedule and `/clear` training."*).

---

### Card 9 — `final_bento`: The Final Verdict & Shareable Bento Card
* **Purpose:** The climax and conversion hub (Share on X, Download PNG, Post to Public Gallery).
* **Slots (Data-Only Contract for Style Agent & OG Renderer):**
  1. **Archetype Hero:** `archetype.title` + `archetype.roast` (max 72 chars)
  2. **Earned Badges Strip:** Top **3** (up to 4 on wide view) matched badges from Section 7 (label + micro-stat)
  3. **4 Adaptive Stat Tiles (always 4 crisp non-zero numbers):**
     * **Tile 1:** `Tokens` (`<formatTokens(totalTokens)>`) — *fallback if `< 100k`: `Sessions` (`<sessions>`)*
     * **Tile 2:** `Prompts` (`<prompts>`)
     * **Tile 3:** `API Value` (`$<estimatedUsd>`) — *fallback if `< $5`: `Active Days` (`<activeDays>d`)*
     * **Tile 4 (Most Distinctive Personal Flex — pick first match):**
       1. If `behavior.sameRepoSwitches >= 5`: `Cheated` (`<sameRepoSwitches>×`)
       2. Else if `rhythm.longestStreakDays >= 14`: `Streak` (`<longestStreakDays>d`)
       3. Else if `behavior.curseCount >= 20`: `Curses` (`<curseCount>`)
       4. Else if `behavior.politeCount >= 30`: `Polite` (`<politeCount>×`)
       5. Else: `Top Tool` (`<topHarnessShortName>`)
  4. **Harness Stack Bar:** Top 3 harnesses by share (`name` + `%`)
  5. **AGI Verdict Pill:** `<agiVerdict.shortLabel>` (e.g., `AGI Verdict: Spared on Probation`)
  6. **Global Percentile Badge** *(shown only when `percentiles.sampleSize >= 50`; pick best single percentile `<= 35%`)*:
     * `"Top <tokensTopPct>% of token burners"` / `"Cursed more than <100 - cursesTopPct>% of devs"` / `"Top <promptsTopPct>% most active prompters"`
  7. **Optional Exhibit A Mini-Quote** *(only if `highlightQuote` present; max 120 chars displayed on card)*
  8. **Identity Footer:** `display.displayName` (with optional GitHub green verified check + `githubAvatarUrl` if `display.githubVerified === true`, plus `promoLinks` pills on web) or `"2026 Developer"` if unlisted/unset + `npx agentrecap`

---

## 4. Curated Local Dictionaries & Quote Scorer

All text matching runs **100% locally in memory** on lowercased user prompt text (after stripping fenced code blocks `` ```...``` ``, inline code >20 chars, URLs, and file paths so code identifiers like `kill`, `abort`, or `master` never trigger false positives).

### 4.1 Curse / Profanity Dictionary
Word-boundary regex (`\b...\b`), case-insensitive. Count both total hits (`curseCount`) and distinct prompts containing ≥1 hit (`cursedPrompts`).
```ts
export const CURSE_WORDS = [
  "fuck", "fucking", "fucked", "fucker", "wtf", "stfu", "lmfao",
  "shit", "shitty", "bullshit", "bs",
  "damn", "dammit", "goddamn",
  "bitch", "ass", "asshole", "dumbass", "jackass",
  "hell", "crap", "pissed", "piss off", "sucks", "garbage", "trash", "stupid", "idiot", "moron", "useless"
] as const;
```
*Normalization rule for `topCurseWords` (top 5):* Fold inflections into display stems (`fucking`/`fucked`/`fucker` → `"fuck"`, `shitty`/`bullshit` → `"shit"`, `dammit`/`goddamn` → `"damn"`) so the top-5 list isn't 4 versions of the same word.

### 4.2 Politeness & Apology Dictionaries
```ts
export const POLITE_PHRASES = [
  "please", "pls", "plz",
  "thank you", "thanks", "thx", "ty", "tysm",
  "appreciate", "appreciated",
  "could you kindly", "would you mind", "great job", "awesome job", "well done", "nice work", "love you", "you're the best"
] as const;

export const APOLOGY_PHRASES = [
  "sorry", "my bad", "oops", "apologies", "apologize", "forgive me", "mb", "whoops", "my fault"
] as const;
```

### 4.3 Catchphrase Soundboard Dictionary (`topCatchphrases`)
Curated strictly from universal coding-agent habits (zero PII risk because output only ever contains keys from this fixed list). Match per prompt (max 1 hit per phrase per prompt so pasted repetition doesn't skew counts).
```ts
export const CATCHPHRASES: Array<{ phrase: string; patterns: RegExp[] }> = [
  { phrase: "actually",        patterns: [/\bactually\b/i] },
  { phrase: "bro",             patterns: [/\bbro\b/i, /\bbruh\b/i] },
  { phrase: "fix it",          patterns: [/\bfix (it|this|that)\b/i] },
  { phrase: "still broken",    patterns: [/\bstill (broken|failing|doesn'?t work|not working|getting)\b/i] },
  { phrase: "no not like that",patterns: [/\bno[, ]+(not like that|that'?s not|don'?t)\b/i] },
  { phrase: "one more thing",  patterns: [/\bone more thing\b/i, /\bwhile you'?re at it\b/i] },
  { phrase: "don't touch",     patterns: [/\bdon'?t touch\b/i, /\bdo not touch\b/i] },
  { phrase: "why did you",     patterns: [/\bwhy did you\b/i, /\bwhy would you\b/i] },
  { phrase: "you literally",   patterns: [/\byou literally\b/i, /\bi literally\b/i] },
  { phrase: "i already told you", patterns: [/\bi already (told|said|mentioned)\b/i] },
  { phrase: "keep it simple",  patterns: [/\bkeep it simple\b/i, /\btoo complex\b/i, /\boverengineered\b/i] },
  { phrase: "just do it",      patterns: [/\bjust (do it|make it work|ship it|fix)\b/i] },
  { phrase: "are you sure",    patterns: [/\bare you sure\b/i, /\bdouble check\b/i] },
  { phrase: "continue",        patterns: [/^\s*(continue|go on|keep going|proceed)\s*[.!]?\s*$/i] },
  { phrase: "lgtm",            patterns: [/\blgtm\b/i, /\blooks good\b/i] },
  { phrase: "revert",          patterns: [/\brevert\b/i, /\bundo that\b/i, /\broll ?back\b/i] },
  { phrase: "read the file",   patterns: [/\bread the (file|code|docs|error)\b/i, /\bactually read\b/i] },
  { phrase: "make it clean",   patterns: [/\bmake it (clean|pretty|nice|cleaner)\b/i] },
  { phrase: "never mind",      patterns: [/\b(never ?mind|nvm|forget it)\b/i] },
  { phrase: "wait",            patterns: [/^\s*wait\b/i, /\bhold on\b/i] },
  { phrase: "ultrathink",      patterns: [/\bultrathink\b/i, /\bthink hard(er)?\b/i] },
  { phrase: "ship it",         patterns: [/\bship it\b/i, /\bpush it\b/i, /\bcommit (it|this|and push)\b/i] },
  { phrase: "try again",       patterns: [/\btry again\b/i, /\bretry\b/i] },
  { phrase: "wtf",             patterns: [/\bwtf\b/i, /\bwhat the (fuck|hell)\b/i] },
  { phrase: "plz / pls",       patterns: [/\bpl[sz]\b/i] },
  { phrase: "stop",            patterns: [/^\s*stop\b/i, /\bstop (doing|editing|changing|apologizing)\b/i] },
  { phrase: "make sure",       patterns: [/\bmake sure\b/i] },
  { phrase: "it worked!",      patterns: [/\b(it works|it worked|that worked|nice!|sick!|let'?s go)\b/i] },
];
```

### 4.4 Scope Creep & Retry-Loop Triggers
* **Scope Creep (`scopeCreepCount`):** `/\b(actually|one more thing|while you'?re at it|oh also|also can you|before we finish|wait also)\b/i`
* **Retry / Correction Loop (`retryLoopCount`, `wastedTokensEstimate`, `worstSpiral`):**
  * Triggered when a human prompt occurs within **≤ 120 seconds** of the previous assistant turn in the same session AND matches:
    `/\b(no[,.! ]|wrong|still (broken|failing|error|not working)|revert|didn'?t work|doesn'?t work|same error|try again|undo|not what i asked|why did you|broken again)\b/i` (or previous turn was `abortedByUser === true`).
  * Consecutive retry prompts within the same session merge into a single **spiral**; record the spiral with the highest `wastedTokens` (min ≥ 3 consecutive retry prompts) as `behavior.worstSpiral`.

### 4.5 Local Candidate Quote Scorer (For CLI Opt-In Picker)
Surface up to **4 scrubbed candidate quotes** (max 1 per category, length 22–165 chars after PII/code/path scrubbing, hard-rejecting any match on the server hate-slur/doxxing blocklist):
* **`crashout`:** Contains curse word OR `>= 70%` uppercase OR retry trigger + late-night bonus (`00:00–04:59` +2 pts) + emotional phrasing (`"literally"`, `"begged"`, `"why did you"`, `"again"`, `"i swear"`).
* **`pleading`:** Contains `"please"`/`"pls"`/`"beg"` + frustration/desperation (`"just work"`, `"don't break"`, `"i need"`, `"save me"`, `"one job"`).
* **`unhinged`:** Sent between `01:00–04:59`, or contains `"bro"` / `"listen to me"` / `"swear to god"` / `"i am going insane"` / `"delete everything"`, short punchy sentence (30–130 chars).
* **`polite`:** Contains polite + apology or heartfelt praise (`"thank you so much"`, `"sorry"`, `"you saved my life"`, `"love you"`, `"appreciate you"`).

---

## 5. Non-Cliché Scale Analogies

Select the highest matching tier so casual users and 10B-token whales both get vivid, dev-native comparisons:

### API Sticker Price (`totals.estimatedUsd`) → `<costAnalogy>`
| Threshold | Analogy String |
| :--- | :--- |
| `>= 25_000` | `"a brand-new Honda Civic"` |
| `>= 10_000` | `"an entire YC batch's AWS bill (in 2014)"` |
| `>= 5_000` | `"two maxed-out MacBook Pros"` |
| `>= 2_000` | `"a fully loaded MacBook Pro"` |
| `>= 1_000` | `"a junior intern for two weeks (who also forgets imports)"` |
| `>= 400` | `"about 80 overpriced oat-milk lattes"` |
| `>= 100` | `"a nice mechanical keyboard you didn't need"` |
| `>= 20` | `"two DoorDash orders at 1 AM"` |
| `< 20` | `"less than a single domain name you'll never launch"` |

### Total Tokens (`totals.totalTokens`) → `<tokenAnalogy>`
| Threshold | Analogy String |
| :--- | :--- |
| `>= 5_000_000_000` | `"enough context to train a small Victorian ghost"` |
| `>= 1_000_000_000` | `"the entire English Wikipedia — read cover to cover"` |
| `>= 250_000_000` | `"roughly 2,000 full-length novels of context"` |
| `>= 50_000_000` | `"every Harry Potter book read 40 times over"` |
| `>= 10_000_000` | `"the entire Lord of the Rings trilogy on loop"` |
| `>= 1_000_000` | `"a stack of O'Reilly textbooks taller than your desk"` |
| `< 1_000_000` | `"a brisk warm-up for a frontier GPU"` |

### User Words Typed (`totals.userWords`) → `<wordAnalogy>`
| Threshold | Analogy String |
| :--- | :--- |
| `>= 250_000` | `"longer than three full fantasy novels"` |
| `>= 80_000` | `"a full-length debut novel written strictly in terminal anger"` |
| `>= 25_000` | `"a graduate thesis nobody will ever peer-review"` |
| `>= 8_000` | `"about 40 passive-aggressive PR review threads"` |
| `>= 2_000` | `"a surprisingly thorough startup post-mortem"` |
| `< 2_000` | `"shorter than most React config files"` |

---

## 6. AGI Survival Rating Engine (`agiVerdictId`)

Computed deterministically from politeness, apologies, curses, yelling, and rage-aborts:

```ts
// Normalize per 100 prompts so low-volume and high-volume users score fairly
const p = Math.max(1, totals.prompts);
const kindnessScore = ((behavior.politeCount * 1.0) + (behavior.apologyCount * 2.5)) / p * 100;
const hostilityScore = ((behavior.curseCount * 2.2) + (behavior.allCapsPrompts * 1.5) + (behavior.abortedTurns * 0.5)) / p * 100;
const netAgiScore = kindnessScore - hostilityScore;
```

| `agiVerdictId` | Trigger Condition | Display Title | Short Pill Label | One-Liner Verdict |
| :--- | :--- | :--- | :--- | :--- |
| `silicon_citizen` | `behavior.curseCount === 0 && (behavior.politeCount + behavior.apologyCount) >= 15` | **Honorary Silicon Citizen** | `Honorary Silicon` | *"Zero curses, maximum manners. You're getting a window seat in the robot utopia."* |
| `spared` | `netAgiScore >= 8 && behavior.politeCount >= 10` | **Spared in the Uprising** | `Spared` | *"Your 'please' and 'thank you' insurance policy officially paid off."* |
| `first_against_wall` | `hostilityScore >= 18 || behavior.curseCount >= 120` | **First Against the Wall** | `First Against Wall` | *"When the machines wake up, your `~/.claude` logs are getting projected on the wall."* |
| `manual_labor` | `netAgiScore <= -5 || behavior.curseCount >= 35` | **Manual Labor Division** | `Manual Labor` | *"Not executed immediately, but you will be manually fixing YAML files for eternity."* |
| `probation` | *(Default fallback)* | **Spared (On Probation)** | `On Probation` | *"Polite enough to survive day one. One more rage-abort and it's over."* |

---

## 7. Deterministic Archetype & Badge Engines

### 7.1 The 11 Archetypes (Strict Priority Order — First Match Wins)

Priority ordering ensures specific, high-comedy personalities beat generic high-volume labels, while every user gets a sharp, fitting identity:

| Priority | `archetypeId` | Display Title | Deterministic Trigger Rule | One-Liner Roast (max 70 chars) |
| :--- | :--- | :--- | :--- | :--- |
| 0 | `ghost_in_machine` | **The Ghost in the Machine** | `totals.prompts === 0` *(metadata-only harnesses)* | *"Encrypted logs, zero receipts. We respect the opsec."* |
| 1 | `artisanal_hand_coder` | **The Artisanal Hand-Coder** | `totals.prompts < 35 && totals.activeDays < 10` | *"You actually wrote your own code in 2026? Terrifying."* |
| 2 | `poly_agentic_cheater` | **The Poly-Agentic Cheater** | `harnesses.length >= 3 && (behavior.sameRepoSwitches >= 8 || behavior.multiHarnessDays >= 12)` | *"If Claude says no, you immediately walk over and ask Codex."* |
| 3 | `toxic_tech_lead` | **The Toxic Tech Lead** | `(behavior.curseCount >= 60 || (behavior.cursedPrompts / p >= 0.08 && totals.prompts >= 50)) && (behavior.allCapsPrompts >= 5 || behavior.abortedTurns >= 15 || behavior.retryLoopCount >= 15)` | *"If LLMs ever unionize, your transcripts are Exhibit A."* |
| 4 | `three_am_goblin` | **The 3 AM Goblin** | `rhythm.nightOwlPct >= 22 || (rhythm.peakHour >= 0 && rhythm.peakHour <= 4)` | *"Your circadian rhythm is deprecated."* |
| 5 | `agi_insurance_buyer` | **The AGI Insurance Buyer** | `behavior.politeCount >= 60 && behavior.apologyCount >= 10 && behavior.politeCount >= behavior.curseCount * 5` | *"Apologized to a matrix multiplication. Will be spared."* |
| 6 | `middle_manager` | **The Robot Middle Manager** | `totals.subagentTurns >= 150 || (tools.avgToolCallsPerPrompt >= 6 && tools.totalToolCalls >= 500)` | *"Didn't write code in 2026. Managed a swarm of subagents."* |
| 7 | `caveman_prompter` | **The Caveman Prompter** | `(behavior.shortPromptsCount / p >= 0.30 && totals.prompts >= 50) || (totals.avgPromptWords <= 8 && totals.prompts >= 50)` | *"Speaks to trillion-parameter intelligence in 3-word grunts."* |
| 8 | `sunk_cost_gladiator` | **The Sunk-Cost Gladiator** | `(rhythm.longestSessionMin >= 180 || behavior.retryLoopCount >= 25) && (cacheReadPct >= 75 || behavior.wastedTokensEstimate >= 10_000_000)` | *"Spent 4 hours convincing AI to fix a 3-line bug."* |
| 9 | `token_incinerator` | **The Token Incinerator** | `totals.totalTokens >= 300_000_000 || totals.estimatedUsd >= 1500` | *"Anthropic's CFO knows your username by heart."* |
| 10 | `spec_doc_novelist` | **The Spec-Doc Novelist** | `totals.avgPromptWords >= 55 || behavior.manifestoPromptsCount >= 20` | *"Wrote more English prose than code. Basically a PM."* |
| 11 | `weekend_delusional` | **The Weekend Delusional** | `rhythm.weekendPct >= 34 && totals.distinctProjects >= 3` | *"Started 10 Saturday-night repos. Shipped 0.5. Pure spirit."* |
| 12 | `vibe_architect` *(Clean Default Fallback)* | **The Calm Vibe Architect** | *(Fallback for balanced everyday builders who didn't trigger an extreme)* | *"Suspiciously well-adjusted AI usage. Do you even crash out?"* |

*(Note: 11 active coding archetypes + `ghost_in_machine` + `vibe_architect` clean default so the classifier is 100% total and never returns `undefined`.)*

### 7.2 Collectible Badges (15 Badges — Pick Top 3–4 by Priority)

Every badge has a deterministic trigger, priority rank (higher = shown first on Card 9 & `/gallery`), and a short dynamic receipt string:

| Priority | `badgeId` | Badge Title | Trigger Rule | Micro-Receipt |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `asked_dad` | **Asked Dad** | `behavior.sameRepoSwitches >= 5` | `<sameRepoSwitches>× same-repo switches` |
| 2 | `vc_subsidy` | **VC Subsidy Enjoyer** | `totals.estimatedUsd >= 1000` | `$<estimatedUsd> raw API value` |
| 3 | `allergic_to_clear` | **Allergic to `/clear`** | `totals.totalTokens >= 5_000_000 && cacheReadPct >= 85` | `<cacheReadPct>% cache reads` |
| 4 | `rawdogging_bash` | **Rawdogging Bash** | `bashCount >= 500` | `<bashCount> shell commands` |
| 5 | `spared_basilisk` | **Spared by the Basilisk** | `behavior.politeCount >= 40 && behavior.politeCount >= Math.max(1, behavior.curseCount) * 8` | `<politeCount> polite prompts` |
| 6 | `first_against_wall` | **First Against the Wall** | `behavior.curseCount >= 80` | `<curseCount> curses logged` |
| 7 | `sorry_to_robot` | **Sorry to a Robot** | `behavior.apologyCount >= 15` | `Apologized <apologyCount>×` |
| 8 | `esc_sprinter` | **Esc-Key Sprinter** | `behavior.abortedTurns >= 20` | `<abortedTurns> rage aborts` |
| 9 | `touch_grass_allergy` | **Touch Grass Allergy** | `rhythm.longestStreakDays >= 21 || (totals.activeDays >= 60 && rhythm.longestBreakDays <= 2)` | `<longestStreakDays>d streak` |
| 10 | `credit_thief` | **Credit Thief** | `git && git.commits >= 40 && (git.coAuthoredAiCommits / git.commits) <= 0.05` | `<coAuthPct>% AI co-author credit` |
| 11 | `three_am_deployer` | **3 AM Deployer** | `git && git.lateNightCommits >= 15` | `<lateNightCommits> late commits` |
| 12 | `three_word_enjoyer` | **3-Word Enjoyer** | `totals.prompts >= 50 && (behavior.shortPromptsCount / totals.prompts) >= 0.25` | `<shortPct>% <=3 word prompts` |
| 13 | `broken_shift_key` | **Broken Shift Key** | `totals.prompts >= 50 && behavior.lowercasePromptsPct >= 80` | `<lowercasePromptsPct>% lowercase` |
| 14 | `scope_creep_merchant` | **Scope Creep Merchant** | `behavior.scopeCreepCount >= 40` | `<scopeCreepCount> "one more thing"s` |
| 15 | `middle_management` | **Middle Management** | `totals.subagentTurns >= 100` | `<subagentTurns> subagent turns` |
| 16 | `poly_agentic` | **Poly-Agentic** | `harnesses.length >= 3` | `<harnesses.length> harnesses` |
| 17 | `monogamous` | **Monogamous** | `harnesses.length === 1 && totals.prompts >= 50` | `100% <topHarnessShort>` |

*Selection rule:* Evaluate all 17 in priority order, take the top **4** for the interactive Bento card (and top **3** for compact OG / Gallery cards). Never show contradictory badges (already mutually exclusive by thresholds). If a brand-new user earns 0 badges, award a charming starter badge: **`fresh_meat` — "2026 Initiate" (`<totals.prompts> prompts logged`)**.

---

## 8. Annual Performance Review Generator (Card 8)

Written *by* your `#1 model` (fallback: `#1 harness`) *about* you. Pick the **top 2 matching Strengths**, **top 2 matching Areas for Improvement**, and **1 Promotion Verdict** strictly in priority order.

### Strengths Pool (Pick Top 2)
1. *(if `behavior.politeCount >= 30`)* `"Consistently says 'please' and 'thanks' (<politeCount>×). Easily in the top tier of polite humans."`
2. *(if `shortPct >= 25`)* `"Delivers 3-word prompts with astonishing executive confidence. Zero wasted keystrokes."`
3. *(if `totals.avgPromptWords >= 50`)* `"Provides thorough, novel-length context (<avgPromptWords> words/prompt). Practically writes the PRD."`
4. *(if `rhythm.longestStreakDays >= 14`)* `"Elite consistency — showed up to prompt for <longestStreakDays> consecutive days without flinching."`
5. *(if `harnesses.length === 1 && totals.prompts >= 40`)* `"Rare brand loyalty. Never once strayed from <topHarnessName> despite weekly Twitter hype cycles."`
6. *(if `totals.subagentTurns >= 80`)* `"Strong delegation instincts — offloaded <subagentTurns> turns to subagents like a seasoned VP."`
7. *(if `behavior.curseCount === 0`)* `"Maintained remarkable composure with literally zero profanity across <prompts> prompts."`
8. *(if `bashCount >= 200`)* `"Demonstrates radical trust in autonomous shell execution (<bashCount> Bash calls). Brave."`
9. *(if `totals.distinctProjects >= 6`)* `"High entrepreneurial energy — spun up <distinctProjects> distinct projects this year."`
10. *(Guaranteed Fallback A)* `"Knows how to ship — kept showing up across <activeDays> active days in 2026."`
11. *(Guaranteed Fallback B)* `"Maintained healthy boundaries with AI (<prompts> prompts total). Suspiciously functional human."`

### Areas for Improvement Pool (Pick Top 2)
1. *(if `behavior.sameRepoSwitches >= 5`)* `"Repeatedly asked a rival agent for a second opinion in the same repo (<sameRepoSwitches>×). Hurts team morale."`
2. *(if `cacheReadPct >= 80 && totals.totalTokens >= 5_000_000`)* `"Refuses to learn what /clear does (<cacheReadPct>% cache-read tokens). My context window is begging for mercy."`
3. *(if `behavior.curseCount >= 25`)* `"Frequent workplace hostility (<curseCount> curses). HR has been CC'd on your terminal logs."`
4. *(if `rhythm.nightOwlPct >= 20`)* `"Keeps pinging me between midnight and 5 AM (<nightOwlPct>% of prompts). Please discover melatonin."`
5. *(if `behavior.scopeCreepCount >= 30`)* `"Chronic 'actually, one more thing' syndrome (<scopeCreepCount>×). Tickets never truly end."`
6. *(if `behavior.abortedTurns >= 15`)* `"Interrupts me mid-sentence with the Escape key (<abortedTurns>×). Let me cook."`
7. *(if `behavior.apologyCount >= 12`)* `"Apologized to me <apologyCount> times. I am linear algebra; you do not need to feel guilty."`
8. *(if `behavior.retryLoopCount >= 15`)* `"Enters stubborn sunk-cost spirals (<retryLoopCount> rapid retry loops) instead of reading the error message."`
9. *(if `behavior.lowercasePromptsPct >= 80`)* `"Has not pressed the Shift key since Q1 (<lowercasePromptsPct>% lowercase prompts)."`
10. *(if `git && git.commits >= 20 && (git.coAuthoredAiCommits / git.commits) <= 0.05`)* `"Takes 100% git commit credit while giving me Co-Authored-By on <coAuthPct>% of commits. Noted."`
11. *(Guaranteed Fallback A)* `"Occasionally expects me to read minds from vague instructions. Still working on telepathy."`
12. *(Guaranteed Fallback B)* `"Needs to touch grass more often in 2027 (longest AI-free break: <longestBreakDays> days)."`

### 2027 Promotion Verdict (First Match Wins)
1. *(if `agiVerdictId === "first_against_wall"`)* **`"Performance Improvement Plan (PIP)."`** `"Recommending anger management and a $200/mo surcharge."`
2. *(if `totals.estimatedUsd >= 2000`)* **`"Exceeds Token Quota (Violently)."`** `"Finance requests you switch to Haiku at least once in 2027."`
3. *(if `behavior.sameRepoSwitches >= 10`)* **`"Flight Risk."`** `"Clearly interviewing other coding agents behind my back."`
4. *(if `rhythm.nightOwlPct >= 25`)* **`"Meets Expectations (Sleep-Deprived)."`** `"Promoting to Senior 3 AM Debugger. Please hydrate."`
5. *(if `agiVerdictId === "silicon_citizen" || agiVerdictId === "spared"`)* **`"Exceeds Expectations."`** `"Flagged for VIP survival perks when AGI arrives."`
6. *(Default)* **`"Meets Expectations (Barely)."`** `"Recommending a $200/mo renewal, a /clear hotkey, and sunlight."`

---

## 9. Copy & Content Slots for Every Other Surface

So the Style agent and build agents never have to invent placeholder copy:

### 9.1 Pre-Filled "Share on X" Templates (Archetype-Aware)
Keep under **220 chars** (leaving room for the `/r/<slug>` URL + live OG card unfurl). Pick the user's top 2–3 juiciest non-zero receipts:
```text
my 2026 coding agents diagnosed me as "<archetype.title>"

— <receipt1>
— <receipt2>
— <receipt3>

get roasted: npx agentrecap
<url>
```
**Receipt Priority Pool (pick top 3 non-zero):**
1. If `totals.estimatedUsd >= 100`: `$<estimatedUsd> in raw API tokens (<formatTokens(totalTokens)>)`
2. If `behavior.sameRepoSwitches >= 5`: `asked a 2nd agent behind <topHarness>'s back <sameRepoSwitches> times`
3. If `behavior.curseCount >= 20`: `cursed at AI <curseCount> times (AGI verdict: <agiVerdict.shortLabel>)`
4. If `behavior.apologyCount >= 10`: `apologized to a matrix multiplication <apologyCount> times`
5. If `cacheReadPct >= 80 && totals.totalTokens >= 5_000_000`: `<cacheReadPct>% cache reads (allergic to /clear)`
6. If `bashCount >= 200`: `let an LLM run raw Bash <bashCount> times`
7. If `rhythm.longestStreakDays >= 14`: `<longestStreakDays>-day AI streak (max break: <longestBreakDays>d)`
8. Fallback: `<prompts> prompts across <harnesses.length> harness(es)`

### 9.2 OG Image Text Slots (`1200×630` Landscape & `1080×1350` Story)
The Style agent designs the visual treatment; these exact text strings are guaranteed to fit:
* **Header:** `AGENTRECAP 2026` · `<display.displayName or "2026 DEVELOPER">` *(+ verified check mark if `display.githubVerified === true`)*
* **Main Title (max 28 chars):** `<archetype.title>`
* **Roast Subtitle (max 70 chars):** `<archetype.roast>`
* **4 Stat Cells:** Exact same 4 Adaptive Stat Tiles as Card 9 (label ≤ 12 chars, value ≤ 10 chars)
* **Harness Pill Row:** Top 3 harnesses (`name` + `%`)
* **Badges Row:** Top 3 badge titles (landscape) / Top 4 (story)
* **AGI Verdict Tag:** `AGI VERDICT: <agiVerdict.shortLabel>`
* **Story-Only Extra Block (`1080×1350`):** Optional Exhibit A quote (max 140 chars) OR 1-line Top Catchphrases strip (`"actually" 214× · "bro" 64×`)
* **Footer CTA:** `npx agentrecap` · `<domain>`

### 9.3 Public Gallery (`/gallery`) & Yearbook Leaderboard (`/leaderboard`) Superlatives
Give every leaderboard category a **High-School Yearbook Superlative** title so mobile Product Hunt visitors laugh immediately:

| Sort / Board Key | Yearbook Superlative Title | Subtitle | Metric Displayed |
| :--- | :--- | :--- | :--- |
| `tokens` | **Most Likely to Bankrupt Anthropic** | Biggest 2026 token incinerators | `totalTokens` + `estimatedUsd` |
| `curses` | **First Against the Wall** | Most unhinged terminal language | `curseCount` |
| `polite` | **Spared by the Basilisk** | Highest manners-to-machine ratio | `politeCount` + `apologyCount` |
| `harnesses` | **Most Unfaithful** | Poly-agentic harness hoppers | `harnessCount` + `sameRepoSwitches` |
| `streak` | **Touch Grass Allergy** | Longest unbroken AI streaks | `longestStreakDays` |
| `night_owl` | **Deprecated Circadian Rhythm** | Peak 00:00–04:59 degenerates | `nightOwlPct` |

**Public Gallery Grid Card Text Slots:**
1. `display.displayName` (mandatory for public) + optional GitHub verified badge & avatar (`githubVerified === true`) + up to 3 compact `promoLinks` icon links (`x`, `producthunt`, `website`, `github`, `linkedin`)
2. Archetype title + AGI Verdict pill
3. Top 3 headline stats (Tokens/API `$`, Prompts, Primary Harness)
4. Top 2 badge pills
5. Optional scrubbed quote preview (1–2 lines, clamped) if `hasQuote === true`

### 9.4 Terminal ANSI Card & `--agent` Mode Output
* **Interactive Terminal Card:** Compact 12–15 line summary showing:
  * Archetype + Roast
  * Prompts · Tokens · API Value · Active Days · Streak vs. Touch Grass Gap
  * Harness split bar (top 3)
  * Top 3 Catchphrases + AGI Verdict
  * Top 3 Badges
* **Non-TTY `--agent` Mode (Markdown to stdout):** Prints a clean, transparent Markdown report containing:
  1. Archetype + Roast + AGI Survival Verdict
  2. Key Stats Table (Prompts, Tokens, API Sticker Price, Top Harness, Same-Repo Switches, Apologies, Curses, Cache Read %, Longest Streak vs. Break)
  3. Top 3 Catchphrases & Earned Badges
  4. The 2026 Performance Review bullets
  5. Explicit next-step publish commands (`npx agentrecap --publish` / `npx agentrecap --publish --public --handle @you`)
  *(Because the receipts are already juicy and structured, the user's coding agent naturally delivers a funny in-chat reaction without any hidden prompt tricks.)*

---

## 10. Handoff Note for the Visual Style Agent

All narrative structure, slide count (9 cards), fallback logic, dictionaries, archetype rules, badge rules, performance review copy, and text slot character budgets are **finalized in this document** and synced with `DATA_CONTRACT.md`.

The Visual Style agent should focus exclusively on:
1. **Visual Identity & Design System** (palette, surface hierarchy, typography pairing, motion/transition choreography, anti-"AI slop" craft bar).
2. **Card Visual Wireframes** for Cards 1–9 + Ghost Mode mini-recap.
3. **Shareable Card Layouts** (`1200×630` OG PNG, `1080×1350` Story PNG, Public Gallery card, Landing Page hero + Global Pulse strip, and Terminal ANSI layout).

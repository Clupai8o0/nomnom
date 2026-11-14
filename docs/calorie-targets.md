# Recommending a calorie target

**Answer:** estimate each person's daily burn with the 2023 US National Academies
formula (sex, age, height, weight, activity). Adjust it for their goal, round it,
and call it a starting point. Later, nomnom can suggest a re-tune from the person's
own logs and weight trend. Some people get no suggested number at all (see Safety).

Research done 14 Nov 2026 for onboarding and settings. Nothing here is built yet.
v2 (`mc/revamp-mobile-photo-tracker`) tracks only calories, so the target is a
calorie number. Protein is a one-line guide, not a tracked target.
Codex fact-checked an earlier draft; its 18 findings are folded in.

---

## Why this formula

| | 2023 National Academies (pick) | Mifflin-St Jeor × activity factor |
|---|---|---|
| What it predicts | Total daily burn, fitted to measured burn (doubly labelled water, the gold standard) | Resting burn, then a multiplier (1.2, 1.375 ...) that isn't from the paper |
| Status | The current official US reference (DRI, 2023) | What most apps use; landed within 10% more often than other resting formulas (Frankenfield 2005) |
| Spread for one person | Women: about 2 in 3 fall within ±240 kcal of the estimate, if the activity level is right | Not stated for total burn; individual errors can be large |
| Pregnancy, teens | Separate equations exist | None |

The two give different numbers. For a 30-year-old, 178 cm, 80 kg man: 2,700 here
vs 2,120 for Mifflin × 1.2. Either can be wrong for a given person, so the number is
always shown as a starting point.

---

## What onboarding asks

| # | Question | Options | Default |
|---|---|---|---|
| 1 | Goal | Lose · Keep · Gain · **Just track** (no target) | Keep |
| 2 | "Do any of these apply?" (every goal) | Pregnant or breastfeeding · Kidney disease · Insulin or diabetes tablets · Eating disorder, now or before · A doctor or dietitian set my diet · None | None |
| 3 | Body | Female · Male · Use the average | none |
| 4 | Age | birth year | none |
| 5 | Height | cm (ft/in toggle) | none |
| 6 | Weight | kg (lb toggle) | none |
| 7 | Day-to-day movement | 4 levels below | **Level 1** |
| 8 | Pace (Lose/Gain only) | below | Steady (Gentle at 65+) |

Any answer but "None" on question 2 means no suggested number (see Safety). Store one
flag, `noAutoTarget`, never the reason.

"Use the average" averages the male and female formulas. It is a fallback for anyone
either option doesn't fit. It has not been validated, so say so in the help text.

Activity levels, from the formula's own examples. All of them include normal daily
life (errands, chores, about 30 minutes of walking around). The report says no quiz
places people reliably, so default to level 1.

| Level | Show the user | Formula category |
|---|---|---|
| 1 | Mostly sitting. Normal errands and chores, little exercise | Inactive |
| 2 | Normal day plus about an hour of brisk walking, or a job where you move around | Low active |
| 3 | Normal day plus about 2 hours of walking and sport, or a standing job with lots of movement | Active |
| 4 | Hard physical work, or 2+ hours of hard training a day | Very active |

---

## The math (spec for `lib/services`)

**1. Daily burn (kcal).** Age in years, height in cm, weight in kg. Adults 19+ only.

| Level | Men | Women |
|---|---|---|
| 1 Inactive | 753.07 − 10.83·age + 6.50·h + 14.10·w | 584.90 − 7.01·age + 5.72·h + 11.71·w |
| 2 Low active | 581.47 − 10.83·age + 8.30·h + 14.94·w | 575.77 − 7.01·age + 6.60·h + 12.14·w |
| 3 Active | 1004.82 − 10.83·age + 6.52·h + 15.91·w | 710.25 − 7.01·age + 6.54·h + 12.34·w |
| 4 Very active | −517.88 − 10.83·age + 15.61·h + 19.11·w | 511.83 − 7.01·age + 9.07·h + 12.56·w |

"Use the average" = mean of the two columns.

**2. Goal.**

| Goal | Pace | Change per day |
|---|---|---|
| Lose | Gentle 0.25 kg/wk | −275 |
| Lose | Steady 0.5 kg/wk | −550 |
| Lose | Faster 0.75 kg/wk | −825 |
| Keep | | 0 |
| Gain | Lean | +250 |
| Gain | Faster | +500 |

(1 kg/week ≈ 7,700 kcal ÷ 7 = 1,100 kcal/day. Real loss runs slower, because burn
falls as weight falls.)

**3. Round and clamp, in this order.**
- Keep and Gain: round to the nearest 50.
- Lose: deficit at most 1% of body weight a week (`≤ 11 × weight_kg` kcal/day).
  Then round **up** to 50, so rounding never deepens the deficit.
- Lose: never below **1,200** (women), **1,500** (men), **1,350** (average; a
  midpoint, not a validated number). These are the lowest the app will *suggest*.
  They don't make a target safe for everyone.
- Show the estimated pace after clamps ("about 0.4 kg a week").
- In kJ: × 4.184, round to 100 kJ. Australian labels use kJ, so honour `energyUnit`.

**4. Show it as an estimate:** "About 1,550 a day. A starting point; nomnom will
suggest changes once it has a few weeks of your logs."

**5. Protein guide (optional line, not tracked).** This is a product rule, not a
guideline. g/day = factor × reference weight, rounded to 5 g. Reference weight is
current weight, capped at the weight for BMI 25. Factor: Lose 1.4, Keep 1.2, Gain 1.6.
Never shown when `noAutoTarget` is set (kidney disease needs less, not more).
Evidence it sits inside: 1.0–1.2 g/kg at 65+ (PROT-AGE); 1.2–1.5 g/kg on obesity
medicines (AACE); lean-mass gains from training levelled off around 1.6 g/kg (Morton).

### Worked examples (use as unit tests)

| Person | BMI | Burn | Goal | Target | Protein |
|---|---|---|---|---|---|
| M, 30, 178 cm, 80 kg, level 1 | 25.2 | 2,713 | Keep | **2,700** (11,300 kJ) | 95 g |
| F, 30, 165 cm, 65 kg, level 1 | 23.9 | 2,080 | Lose steady | **1,550** | 90 g |
| M, 45, 175 cm, 95 kg, level 2 | 31.0 | 2,966 | Lose faster | **2,150** | 105 g |
| F, 62, 150 cm, 62 kg, level 1 | 27.6 | 1,734 | Lose steady | **1,200** (floor) | 80 g |
| F, 70, 155 cm, 75 kg, level 1 | 31.2 | 1,859 | Lose gentle | **1,600** | 85 g |
| M, 22, 183 cm, 68 kg, level 3 | 20.3 | 3,042 | Gain lean | **3,300** | 110 g |
| Average, 35, 170 cm, 72 kg, level 1 | 24.9 | 2,325 | Keep | **2,300** | 85 g |
| F, 50, 160 cm, 110 kg, level 1 | 43.0 | 2,438 | Lose steady | **1,900** | 90 g |

---

## Safety rules

| Situation | What the app does |
|---|---|
| Any answer but "None" on the screening question | No suggested number, no protein line, no re-tunes. Offer: "Enter the number your doctor or dietitian gave you, or just track." |
| Under 19 | No suggested number. The adult formulas start at 19; teens use growth equations |
| BMI under 18.5 | No Lose. Offer Keep, Gain or Just track |
| 65 or older | Lose only at BMI 30+, and only the Gentle pace. Older adults lose muscle easily (ESPEN) |
| Level 4 and Lose | No Faster pace (risk of under-fuelling) |
| Goal weight under BMI 18.5 | Don't accept it |
| Manual target under the floor | Ask once: "Did a doctor or dietitian set this?" Yes: accept, and stop suggestions. No: keep the floor |
| Any time | "Just track" in Settings hides the target, weight-loss prompts and re-tunes. Settings also shows: "Food feeling hard? Butterfly: 1800 33 4673" |

Never count a big day as a failure, break a streak for going over, or show a red
number. The existing rule (reward logging, never eating) covers targets too.

---

## Re-tuning later (experimental)

Logs plus weigh-ins can estimate real burn. MacroFactor-style apps do this, and
nomnom already has a smoothed weight trend (`weight.ts`). It is an estimate, not a
measurement: water, salt and gut contents move the scale. A 1 kg water swing over
28 days looks like 275 kcal/day. Build it after onboarding, and check it against the
owner's own data for a couple of months before showing it to anyone else.

1. **Window:** 28 days, starting at least 14 days after any goal or target change
   (early loss is mostly water).
2. **Complete days only.** A day counts when the user taps "That's everything today."
   That tap rewards logging, so it fits the game. One logged meal does not make a
   day complete. Need ≥ 24 complete days of 28, and weigh-ins on ≥ 8 days, including
   the first and last week.
3. Burn estimate = average kcal on complete days − (trend change in kg × 7,700 ÷ 28).
4. Move the stored estimate at most **100 kcal a week**.
5. **Re-run every safety rule** on the new number: floors, deficit cap, current BMI,
   age, `noAutoTarget`, Just track.
6. **Suggest, don't apply:** "Your logs point to a burn of about 2,450. Move your
   target to 1,900?" One tap writes a new `Target` row from today. Past days keep
   their old target (targets are already effective-dated).

Because the re-tune works from nomnom's own numbers, a steady counting bias (say,
photos that always miss some oil) is partly absorbed. It does not make the burn
estimate true.

Also re-offer the formula when weight changes by 3 kg or more, a birthday passes,
or the goal changes.

---

## Settings

- Show the target and, under it, "Suggested: about 1,550" with a **Recalculate** link
  that re-runs the questions, prefilled. Hidden when `noAutoTarget` or Just track.
- Keep manual entry (v2 accepts 800–6,000), with the floor confirm above.
- Store on `User`: `sex`, `birthYear`, `heightCm`, `activityLevel`, `goal`, `pace`,
  `noAutoTarget`. Weight comes from `WeightLog`.
- Code: pure functions in `lib/services/recommend.ts` (`estimateBurn`,
  `recommendTarget`, `suggestRetune`). The API route stays a thin caller.

---

## Don't

- **Don't adjust for the menstrual cycle.** Resting burn rises only about 30–120 kcal
  in the second half, inside daily noise. Intake rises about 170 kcal on average.
  A tip covers it.
- **Don't add back habitual exercise.** The activity level already counts it. After
  a rare big day (a long hike, a race), eating more is fine, and going over is never
  penalised.
- **Don't ask for body-fat %.** Home readings are noisy.
- **Don't promise a goal date.** Loss slows as weight drops. Show pace, not a date.

---

## Tips for in-app copy

One line each. Rotate them on Home or after a log. Hide the weighing tips in Just track.

| Tip | Source |
|---|---|
| Your weight moves with water and salt from day to day. Read the trend line | Madigan 2015 (self-weighing) |
| People who log consistently tend to lose more. A rough log beats no log | Burke 2011 review |
| Oil is what a photo can't see. 1 Australian tablespoon (20 mL) ≈ 160 kcal | USDA values |
| Drinks count. Alcohol has 7 kcal a gram, and juice and soft drinks add up fast | Atwater factors |
| In sleep-loss studies, people ate about 385 kcal more the next day, on average | Al Khatib 2017 |
| On ultra-processed meals, people ate ~500 kcal/day more without meaning to | Hall 2019, NIH trial |
| Some protein at each meal helps keep muscle while you lose | AACE; PROT-AGE |
| Pick the diet you'll keep. Low-carb and low-fat gave no significant difference at 12 months | DIETFITS 2018 |
| Aim for fibre: 25 g (women), 30 g (men). Veg, beans, whole grains | NHMRC NRVs |
| Weight and appetite often rise before a period. The trend smooths it out | Menstrual-cycle reviews |
| Watch calorie numbers can be far off. Your activity level already counts exercise | Shcherbina 2017 |
| Slower loss later on is normal. Your burn drops as you get lighter | Hall, dynamic model |
| On a GLP-1 medicine? Protein first, and some strength training | 2025 joint advisory |
| Missed a day? Never miss two | (app principle) |

---

## Sources

- National Academies (2023), *Dietary Reference Intakes for Energy*. Equations: [Summary, Table S-1](https://www.nationalacademies.org/read/26818/chapter/2). Activity levels and spread: [Chapter 7](https://www.nationalacademies.org/read/26818/chapter/9)
- Frankenfield et al. (2005), resting-burn formulas compared: [PSU record](https://pure.psu.edu/en/publications/comparison-of-predictive-equations-for-resting-metabolic-rate-in-/)
- Pontzer et al. (2021), burn steady 20–60, falls after 60: [Duke summary](https://dupri.duke.edu/news-events/news/pontzer-and-colleagues-explore-how-metabolism-changes-throughout-life-course)
- Hall & Chow, the 3,500 kcal rule overstates loss: [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC3859816). Water and modelling noise: [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC4035446/)
- NICE NG246 (2025), 800–1,200 kcal diets only with specialist support, max 12 weeks: [NICE](https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet). Eating disorders, NG69: [NICE](https://www.nice.org.uk/guidance/ng69/chapter/Recommendations)
- ESPEN (2022), weight-loss diets in older adults only for obesity with health problems: [PubMed](https://pubmed.ncbi.nlm.nih.gov/35306388/)
- KDIGO (2024), kidney disease protein ~0.8 g/kg: [Kidney Int](https://doi.org/10.1016/j.kint.2023.10.016). Low blood sugar on diabetes medicines: [NIDDK](https://www.niddk.nih.gov/health-information/diabetes/overview/preventing-problems/low-blood-glucose-hypoglycemia)
- NHMRC (2013, rescinded 2019), 2,500 kJ/day deficit: [MJA](https://www.mja.com.au/journal/2014/201/4/weight-loss-options-general-practice)
- Australian ranges, protein 15–25%, fat 20–35%, carbs 45–65% of energy: [Eat for Health](https://www.eatforhealth.gov.au/node/77)
- Protein: PROT-AGE ([JAMDA 2013](https://doi.org/10.1016/j.jamda.2013.05.021)); AACE ([AACE](https://pro.aace.com/nutritional-considerations-for-patients-on-obesity-medications)); Morton 2018 ([BJSM](https://bjsm.bmj.com/content/early/2018/01/18/bjsports-2017-097608))
- GLP-1 joint advisory (ACLM, ASN, OMA, TOS, 2025): [Obesity](https://onlinelibrary.wiley.com/doi/pdfdirect/10.1002/oby.24336)
- Menstrual cycle: resting burn ([2026 review](https://pubmed.ncbi.nlm.nih.gov/41971666/)), intake ([Nutr Rev 2025](https://pubmed.ncbi.nlm.nih.gov/39008822/))
- Self-weighing: [Madigan 2015](https://pubmed.ncbi.nlm.nih.gov/26293454/). Food logging: [Burke 2011](https://pubmed.ncbi.nlm.nih.gov/21185970/). Diet type: [DIETFITS 2018](https://jamanetwork.com/journals/jama/fullarticle/2673150)
- Sleep: [Al Khatib 2017](https://pubmed.ncbi.nlm.nih.gov/27804960/). Ultra-processed food: [Hall 2019, NIH](https://www.nih.gov/news-events/news-releases/nih-study-finds-heavily-processed-foods-cause-overeating-weight-gain)
- Wearables: [Shcherbina 2017](https://www.mdpi.com/2075-4426/7/2/3)
- Under-fuelling in athletes: [ACSM](https://pubmed.ncbi.nlm.nih.gov/17909417/)
- Butterfly National Helpline: [butterfly.org.au](https://butterfly.org.au/get-support/helpline/)

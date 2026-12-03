# Strength and hybrid assessment protocols

Research snapshot: 2026-12-03. Scope: practical, repeatable assessments for a consumer fitness app; no medical claims; no unsupervised maximal-lift testing for beginners.

## 1. What Ascensis should add beyond push-ups and pull-ups

### Takeaway

Ascensis should add a small, standardized lower-body and work-capacity layer rather than a large “fitness test.” The strongest candidates are: (1) a 30-second chair stand, (2) optional handgrip dynamometry when the user has a suitable device, (3) one low-intensity walk/step capacity test, and (4) a simple mobility check such as knee-to-wall ankle dorsiflexion. Push-ups and pull-ups can remain, but should be standardized and capped rather than taken to failure by default.

### Cited Findings

- ACSM’s Fitness Assessment Manual is organized around cardiorespiratory fitness, muscular fitness, flexibility, and maximal/submaximal exercise testing; this supports adding tests by fitness component rather than adding more exercise-specific “challenges.” [ACSM Fitness Assessment Manual](https://acsm.org/education-resources/books/fitness-assessment-manual/)
- ACSM materials identify familiarization, strict posture, consistent repetition duration, full range of motion, and spotters where necessary as standardization requirements for muscular-fitness assessment. [ACSM Guidelines excerpt](https://www.acsm.org/docs/default-source/publications-files/acsm-guidelines-download-10th-edabf32a97415a400e9b3be594a6cd7fbf.pdf)
- The 30-second chair-stand protocol uses a standard chair, arms crossed over the chest, full stand and full sit, one timed trial after practice, and a count of complete stands. Duke’s university aging center lists it as a functional leg-strength measure; the original Rikli/Jones work reported excellent test-retest reliability and criterion validity against weight-adjusted leg press performance. [Duke functional assessment protocols](https://agingcenter.duke.edu/functional-assessment); [RehabMeasures summary of Jones, Rikli & Beam](https://www.sralab.org/rehabilitation-measures/30-second-sit-stand-test); [original study PDF](https://icucycle.com/wp-content/uploads/2018/06/Jones-30s-chair-test-Res-Q-Exs-Sport-1999.pdf)
- The chair-stand test is particularly attractive for a consumer app because it requires only a stable chair and timer, can be video-guided, and measures a lower-body capacity not represented by push-ups or pull-ups. This is a product inference from the cited protocol and validity evidence, not a medical interpretation.
- The American Society of Hand Therapists (ASHT) provides a standardized grip-strength method: seated, shoulder adducted and neutrally rotated, elbow at about 90 degrees, forearm and wrist neutral, and a specified dynamometer/handle position. [ASHT Clinical Assessment Recommendations](https://www.asht.org/practice/clinical-assessment-recommendations); [ASHT methodology summary](https://higherlogicdownload.s3.amazonaws.com/THEACADEMY/aa80a424-34b3-48c8-a4e7-e0e85d09865a/UploadedImages/Healthy_Aging/Grip_Strength_Toolkit/Grip_Strength_Toolkit_with_Article__8-1-2017.pdf)
- Handgrip dynamometry is highly repeatable when standardized, but different devices can give materially different absolute values despite high reliability. Therefore Ascensis should store device model, handle setting, hand, posture, number of attempts, and whether the score is the best or mean trial; cross-device normative comparisons should be avoided. [Benton, Spicher & Silva-Smith, 2022](https://pubmed.ncbi.nlm.nih.gov/35727792/)
- The American Thoracic Society/European Respiratory Society 6-minute walk test is a standardized field-walking protocol; the ATS guidance is built around a marked corridor and safety procedures, and the American Thoracic Society describes the test as a field walking measure rather than a maximal-lift assessment. [ATS field walking tests](https://site.thoracic.org/assemblies/pr/outcome-measures/field-walking-tests); [ATS statement](https://academic.oup.com/ajrccm/article-abstract/166/1/111/8515833)
- A self-administered smartphone 6-minute walk study in asymptomatic adults found excellent repeatability between two self-administered tests (ICC 0.91; coefficient of variation 6.4%), but agreement with supervised testing was limited enough that the app should present it as a route-specific personal baseline, not a clinical or universal score. [Self-administered 6MWT study](https://pubmed.ncbi.nlm.nih.gov/35162141/)
- The 2-minute step test is a compact alternative when a 30 m walking route is impractical. The established protocol marks a knee-height target halfway between the patella and iliac crest and counts right-knee raises for two minutes; a university extension manual gives the operational procedure. [University of Arkansas Extension protocol](https://www.uaex.uada.edu/life-skills-wellness/health/health-programs/EGF%20Program%20Guide_revised.pdf); [Lewis University virtual 2-minute step study](https://digitalcommons.lewisu.edu/rehabilitation_facpubs/8/)
- A systematic review of adult field tests found strong evidence for the 6-minute walk, YMCA step, 2 km walk, 1.5-mile run, and 20 m shuttle run as cardiorespiratory-fitness estimates, and for handgrip as a maximal-isometric-strength field test. It found that sit-and-reach/toe-touch variants are not valid measures of hamstring and low-back flexibility, so Ascensis should not treat toe-touch distance as a general mobility score. [Criterion-related validity systematic review](https://pubmed.ncbi.nlm.nih.gov/34442050/)
- Knee-to-wall testing is a practical ankle-dorsiflexion option. A recent systematic review of lower-extremity functional tests found moderate certainty for reliability and criterion validity of knee-to-wall testing in athletic populations. The result should be stored side-to-side and used as a personal movement-range measure, not as an injury diagnosis or universal pass/fail threshold. [BMJ Open Sport & Exercise systematic review](https://bmjopensem.bmj.com/content/bmjosem/11/2/e002389.full.pdf)
- The Functional Movement Screen (FMS) has moderate evidence for acceptable rater reliability, but recent validity work found weak methodological quality and generally weak convergence with other mobility/stability measures. It is not a good fit for a consumer app as a single composite “movement quality” score unless Ascensis can provide trained, consistent scoring. [FMS reliability meta-analysis](https://pubmed.ncbi.nlm.nih.gov/26777566/); [FMS convergent-validity systematic review](https://pubmed.ncbi.nlm.nih.gov/40325772/); [earlier reliability/limitations study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3655746/)
- NSCA guidance and research reviews treat maximal or repetition-maximum assessments as useful but potentially intrusive and fatiguing. A peer-reviewed resistance-training monitoring review notes that 1RM/RM testing can be high-stress, and that novice 1RM scores are affected by rapid skill/learning changes. [NSCA peak-wattage/testing article](https://dxpprod.nsca.com/education/articles/nsca-coach/integrating-sports-science-with-the-general-population-using-peak-wattage-testing/); [Helms et al., Methods for Regulating and Monitoring Resistance Training](https://pubmed.ncbi.nlm.nih.gov/33312273/)
- NSCA’s discussion of load-setting methods warns that regular training to failure can create avoidable fatigue and that beginners/novices change quickly, making fixed 1RM-based prescriptions unstable. [NSCA load-setting article](https://www.nsca.com/education/articles/nsca-coach/using-intensity-based-on-sets-and-repetitions-over-50-years-of-experience-a-brief-overview-of-load-setting-and-programming-strategy/)
- Repetitions-in-reserve estimates are not perfectly accurate and tend to be less reliable for less experienced trainees or when the set is far from failure. Ascensis can collect RPE/RIR as a supplemental training-log field after familiarization, but should not make a beginner’s self-estimated RIR the basis of a mandatory strength test. [Hackett et al., RIR prediction study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5712461/); [RIR feasibility scoping review](https://pmc.ncbi.nlm.nih.gov/articles/PMC11127506/)

### Recommended Ascensis base battery

1. **30-second chair stand — lower-body strength/endurance.** Use a stable, non-rolling chair against a wall; record chair height, arms-crossed versus modified version, full-stand/full-sit rule, practice repetitions, and completed repetitions. For younger or athletic users, use within-person change rather than older-adult normative bands.
2. **Handgrip dynamometry — optional equipment-based isometric strength.** Use a fixed ASHT-style seated position and the same device/handle setting each time. Record three brief attempts with rest, and do not compare scores across devices without calibration data. Omit or modify if gripping is uncomfortable.
3. **Choose one capacity test, not both.** Prefer a route-standardized 6-minute walk when the user can safely walk on a consistent route; offer the 2-minute step as the space-efficient alternative. Record route/space, footwear, assistance, interruptions, and the exact protocol. Use personal trend lines, not clinical cutoffs.
4. **Knee-to-wall ankle dorsiflexion — mobility.** Measure both sides with the heel down and identical foot orientation; record distance and any compensations. Add a simple video-guided controlled squat-to-box observation only as a technique/movement note, not as a diagnostic FMS-style score.
5. **Keep push-ups/pull-ups as the upper-body layer, but standardize them.** Fix the movement standard, range of motion, cadence where used, camera angle, assistance/band, and stopping rule. Do not require failure. A submaximal fixed-repetition or fixed-time version with a technique stop is safer for a general consumer population than an open-ended “maximum reps” attempt.

### Safety and repeatability rules for the product

- Screen for obvious reasons not to proceed within the app’s scope, ask the user to stop for pain, loss of balance, unusual symptoms, or technique breakdown, and avoid presenting any result as a diagnosis or clearance decision. Users with concerns should be directed to an appropriately qualified professional; the app should not infer a condition from a score.
- Use a short familiarization/demo, the same equipment and surface, consistent footwear and camera placement, fixed range of motion, fixed cadence where applicable, and a defined rest/warm-up procedure. Store all protocol metadata with the score.
- Repeat after a reasonable training block rather than testing every session. A second familiarization/retest can reduce day-to-day noise, but frequent fatigue-inducing tests can contaminate training.
- Do not add a mandatory 1RM, 3RM, 5RM, 10RM-to-failure, maximal deadlift/squat, loaded carry to exhaustion, sprint, jump, or high-repetition kettlebell/snatch test for unsupervised beginners. These may be appropriate only as coach-supervised or advanced-user modules with clear technical prerequisites.

### Inferences

- The highest-value addition is a lower-body measure plus one capacity measure, because push-ups/pull-ups already cover upper-body bodyweight endurance while leaving lower-body function, walking/stepping capacity, and ankle mobility underrepresented.
- Handgrip is technically repeatable but equipment-dependent and not exercise-specific; it should be optional and treated as a standardized measurement channel, not as a proxy for every strength quality.
- The best consumer-app pattern is “protocol + personal baseline + repeatability metadata,” not “one score with universal pass/fail norms.”

### Gaps

- I did not find a widely accepted, low-risk, consumer-standardized test that captures whole-body hybrid capacity across strength, running, carries, gymnastics, and conditioning in one score. Existing composite events are usually sport- or brand-specific and often high-intensity.
- Open-access sources did not provide a single NSCA consumer protocol for a submaximal barbell strength test that would be preferable to the chair stand/grip/log-derived approach for unsupervised beginners.

## 2. CrossFit as a distinct path versus Hybrid Fitness

### Takeaway

CrossFit merits its own Ascensis discipline path for terminology, movement standards, scaling, benchmark-workout logging, and community-specific progress views. It does not merit a separate duplicate physical-test battery. The safest architecture is a shared Hybrid/Strength base battery plus an optional CrossFit benchmark layer that records exact workout version, scale, movements, time domain, and score. High-intensity benchmark attempts should be reserved for users with movement familiarity and appropriate scaling, not used as a first-day self-test.

### Cited Findings

- CrossFit defines its methodology through constantly varied functional movements performed at high intensity; its official educational material also describes 10 general physical skills, including cardiovascular/respiratory endurance, stamina, strength, flexibility, power, coordination, agility, balance, and accuracy. [CrossFit methodology](https://www.crossfit.com/crossfit-methodology); [10 physical skills](https://www.crossfit.com/essentials/what-is-fitness-lecture-10-physical-skills)
- CrossFit distinguishes a benchmark workout by repeatability: the same movements, repetitions, and standards are repeated so time or rounds/reps can be compared later. It explicitly describes Cindy, Helen, and Murph as benchmark examples. [CrossFit methodology and benchmark explanation](https://www.crossfit.com/crossfit-methodology)
- Cindy is an official example of a time-priority benchmark: 20-minute AMRAP of 5 pull-ups, 10 push-ups, and 15 squats for the Rx version, with a beginner version using 12 minutes of 3 ring rows, 6 assisted push-ups, and 9 squats. Its score is rounds and reps. [CrossFit Cindy](https://www.crossfit.com/benchmark/cindy)
- Helen is an official mixed-modality benchmark combining a 400 m run, kettlebell swings, and pull-ups for three rounds, with a beginner scale that reduces distance/load and uses jumping pull-ups. [CrossFit Helen](https://www.crossfit.com/benchmark/helen)
- CrossFit’s Level 1 training guide states that beginners should prioritize mechanics, then consistency, then intensity; it recommends scaling and gradual exposure, and says an athlete should end or reduce the workout when mechanics become unsafe. [CrossFit Level 1 Training Guide, scaling](https://library.crossfit.com/free/pdf/CFJ_English_Level1_TrainingGuide.pdf?trk=public_post_comment-text#page=79)
- CrossFit’s current coaching guidance says scaling can change load, movement, reps, or duration, and that new athletes should emphasize mechanics over intensity. [CrossFit “How to Coach and Scale New-to-You Members”](https://www.crossfit.com/pro-coach/how-to-coach-and-scale-new-to-you-members); [CrossFit scaling guidance](https://www.crossfit.com/essentials/professional-training-scaling-part-2?topicId=article.20200115094134353)
- CrossFit’s own coaching material emphasizes recording benchmark results and repeating workouts as a way to evaluate programming; its Level 2 guide lists benchmark outcomes such as heavier loads, faster task-priority times, and more rounds/repetitions. [CrossFit retest guidance](https://www.crossfit.com/pro-coach/ask-a-coach-test-retest-workouts); [Level 2 Training Guide](https://library.crossfit.com/free/pdf/CFJ_English_L2_TrainingGuide.pdf#page=51)
- Independent evidence is not strong enough to support broad claims that CrossFit is uniquely unsafe or uniquely safe. A systematic review found limited evidence around risk factors and noted that novices or users increasing training load may need closer supervision; a prospective cohort study found switching between prescribed and scaled-down loads was associated with higher odds of reported injury. These findings support conservative scaling and progression, not a medical judgment about any individual. [Mehrab et al., systematic review](https://pmc.ncbi.nlm.nih.gov/articles/PMC10072928/); [CrossFit prospective cohort](https://pubmed.ncbi.nlm.nih.gov/32284938/)
- A separate systematic review of CrossFit/cross-training/high-intensity functional-training injury prevalence found shoulders, knees, and back among commonly affected regions, while also noting that most included studies had poor methodological quality. This is a reason for careful protocol design, not a basis for a blanket risk claim. [Barranco-Ruiz et al. systematic review](https://pubmed.ncbi.nlm.nih.gov/32774557/)

### Recommendation: taxonomy and product design

- **Create a CrossFit path, but share the physical-assessment core with Hybrid Fitness.** CrossFit has a distinct user mental model: WODs, Rx/scaled versions, benchmark names, movement standards, rounds/reps/time, and a mechanics-consistency-intensity progression. Those semantics justify a separate path and onboarding experience.
- **Do not create a second generic “CrossFit fitness test.”** Cindy overlaps with the existing push-up/pull-up layer and adds a high-fatigue 20-minute AMRAP; Helen overlaps with the shared capacity and pulling layers while adding running and kettlebell technique. The tests are valuable as benchmark records for CrossFit users, but they are not necessary additions to a general safety-oriented battery.
- **Treat CrossFit benchmark results as logged training data first.** A user can log a benchmark completed in normal training, with exact scale and standards, and Ascensis can compare like-with-like repetitions over time. This avoids turning a high-intensity WOD into a compulsory assessment event.
- **Use an advanced/coach-supervised benchmark module.** Require movement familiarity, allow a preselected scale, include a hard stop for technique degradation, and prohibit “Rx by default.” For unsupervised beginners, show a low-intensity skill/familiarization route rather than a scored WOD.

### Small non-duplicative CrossFit/Hybrid battery

**Shared base (all strength/hybrid users):**

1. 30-second chair stand.
2. Standardized push-up or pull-up layer, using the user’s appropriate variation; do not require both as separate maximal tests.
3. One capacity test: 6-minute walk or 2-minute step.
4. Knee-to-wall ankle mobility, both sides.
5. Optional ASHT-style handgrip dynamometry.

**CrossFit-specific add-on:**

- One repeatable benchmark workout selected from a small catalog and logged only with exact movement standard, scale, load, duration, and score. Cindy is the clearest low-skill bodyweight example, but its 20-minute AMRAP should be an experienced-user/coach-supervised option; use the official beginner scale or an even more conservative version where needed. Helen is a later-stage option because it adds running, kettlebell swings, and pull-ups in a time-priority format. Do not add both as mandatory tests.

**Hybrid-specific add-on:**

- Keep the base capacity test and derive multi-modal work capacity from normal logged sessions: completed work, elapsed time, load, distance, repetitions, rest, and perceived exertion. A universal “hybrid test” would duplicate those components and has no single broadly accepted official protocol in the sources reviewed.

### Inferences

- CrossFit is best represented as a discipline-specific data model layered on common fitness components, not as a wholly separate physiology battery.
- The distinctive CrossFit signal is benchmark comparability under exact standards and scaling; the distinctive risk is that benchmark scoring can incentivize intensity before technique. The app should therefore make scale fidelity and movement-quality stops first-class data.
- Hybrid Fitness should remain a broader umbrella for mixed strength/endurance training. CrossFit can be a named path within or alongside it, sharing the same base metrics while adding CrossFit-native benchmark metadata.

### Gaps

- CrossFit does not publish one universally accepted consumer “entry test” across all affiliates; official benchmark choices, scaling, and coaching context vary.
- There is no strong peer-reviewed basis for selecting one CrossFit benchmark as a universal measure of general fitness for all users. Benchmark choice should remain a product decision tied to user experience and safety gating.

## 3. What should be derived from logged training rather than self-tested

### Takeaway

Ascensis should derive most strength and hybrid progression metrics from ordinary, already-completed training logs. Direct self-tests should be limited to a few low-equipment, low-complexity anchor measures. Maximal strength, WOD capacity, training density, and readiness are more useful as longitudinal records than as repeated “test days.”

### Cited Findings

- Resistance-training monitoring research identifies load, volume, velocity, RPE, and RIR as practical monitoring inputs, while noting that some objective measures are logistically restrictive and that methods should be selected for practicality and representativeness. [Helms et al. review](https://pubmed.ncbi.nlm.nih.gov/33312273/)
- A review of strength-monitoring methods describes load, time, velocity, and process measures as complementary longitudinal data, and recommends using load-adjustment/monitoring methods to supplement practitioner observation rather than treating one number as the whole assessment. [Suchomel et al. review](https://pubmed.ncbi.nlm.nih.gov/34101157/)
- NSCA sport-science material describes resistance-training external load using sets, repetitions, volume load, and displacement velocity. [NSCA quantifying training load](https://dxpprod.nsca.com/education/articles/kinetic-select/quantifying-training-and-competition-load/)
- CrossFit’s own training guidance frames progress through repeated logged results: increased loads on heavy days, decreased times on task-priority workouts, and increased repetitions or rounds on time-priority workouts. [CrossFit Level 2 Training Guide](https://library.crossfit.com/free/pdf/CFJ_English_L2_TrainingGuide.pdf#page=51)
- CrossFit explicitly encourages repeating benchmark workouts at an irregular cadence and logging the score, which supports using benchmark performance as logged training evidence rather than adding a separate test session. [CrossFit benchmark logging](https://www.crossfit.com/essentials/community-invited-to-complete-benchmark-workouts-log-score-in-app)
- Session RPE is supported as a practical measure of internal training load, but the literature also cautions that RPE should be familiarized and interpreted with context such as training status, motivation, and environment. [RPE systematic review](https://pubmed.ncbi.nlm.nih.gov/38910451/); [RPE validity meta-analysis](https://pubmed.ncbi.nlm.nih.gov/35000021/)

### Recommended derived metrics

- **Exercise-specific strength trend:** derive a conservative estimated-strength trend from repeated submaximal logged sets of the same exercise, preserving load, reps, set number, range-of-motion standard, tempo, assistance, and optional RPE/RIR. Label it “training estimate,” not tested 1RM. Avoid generating an estimate from a set taken to failure or from a new/technically unstable movement.
- **Volume load:** sum load × repetitions by exercise/session, with bodyweight/assistance and unilateral work represented explicitly rather than forced into a misleading kilogram total. [NSCA quantifying training load](https://dxpprod.nsca.com/education/articles/kinetic-select/quantifying-training-and-competition-load/)
- **Density:** compare like-for-like work completed per elapsed time, with rest and transitions recorded. Do not compare density across materially different movement standards or scales.
- **CrossFit benchmark progress:** compare only the same benchmark, same time cap, same movement standards, same scale, and same load/distance. Store Rx/scaled, substitutions, breaks if relevant, and whether range of motion was externally verified.
- **Hybrid work capacity:** derive from repeated sessions by modality and time domain: total work, time to completion, rounds/reps, distance, load, rest, and session RPE. Keep strength, endurance, and mixed-modal outputs separate before making any composite view.
- **Consistency/adherence:** track completion of planned sets/reps, number of sessions, and repeated exposure to the same movement. This is often more interpretable than a one-off test, especially for novices whose scores are affected by skill learning.
- **Readiness/fatigue context:** use session RPE, optional pre-session readiness, recent training load, sleep if the user chooses to log it, and performance relative to the user’s recent baseline. Do not convert these into medical or injury predictions.
- **Technique confidence:** store user-selected or coach/video-reviewed variation and whether the set stayed within the prescribed range of motion. A consumer app should not claim to validate technique from a phone camera unless that capability has been separately validated.

### Keep as direct tests

- 30-second chair stand.
- A standardized capacity anchor: 6-minute walk or 2-minute step.
- Knee-to-wall ankle mobility.
- Optional standardized handgrip dynamometry.
- Push-up/pull-up anchor only when the user chooses the appropriate variation and can keep consistent form; use submaximal caps for general users.

### Keep out of mandatory self-testing

- 1RM, 3RM, 5RM, or any maximal barbell lift.
- Repetition-to-failure tests on compound lifts.
- High-intensity benchmark WODs for beginners.
- Maximal sprint, shuttle, or jump tests without environment and technique controls.
- “Mobility scores” based only on toe touch or a composite FMS score.
- Cross-device comparisons for dynamometer numbers without device-specific calibration.

### Inferences

- The product can be safer and more useful by making training logs the primary assessment surface, then using a small anchor battery to calibrate broad capacities that logs cannot capture consistently.
- A composite “Ascensis score” should be optional and transparent. The underlying component trends should remain visible because a faster WOD may reflect pacing, scale, or skill changes rather than a single improvement in strength or conditioning.
- A CrossFit path should emphasize “same benchmark, same standards, same scale” and a Hybrid path should emphasize “same modality mix, same time domain, same workload descriptors.”

### Gaps

- The reviewed sources do not establish a universally valid equation for converting consumer training logs into whole-body strength or hybrid-fitness scores. Any Ascensis composite should therefore be labeled as a product-derived index and validated internally for repeatability and user comprehension, not presented as an official fitness standard.
- RIR/RPE-based estimates remain user-dependent; they are useful context but should not replace objective load/repetition/time records or be treated as precise measurements for beginners.

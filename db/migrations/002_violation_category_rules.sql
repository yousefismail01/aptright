-- 002_violation_category_rules.sql
--
-- Maps HPD NOVDescription free text to a scoring category.
--
-- WHY THIS IS A TABLE AND NOT CODE:
-- The category base weight swings 15x (lead) to 1x (administrative). A
-- misrouted description is the single largest source of scoring error in the
-- product, and the rules need revising as HPD's boilerplate changes -- without
-- a redeploy, and with a measurable audit trail.
--
-- THESE RULES ARE FITTED TO THE DATA, NOT GUESSED.
-- A first cut with seven rules (lead/heat/mold/pests/leak/structural/paint)
-- matched only 47.8% of 11,175,406 real violations. Everything else fell
-- through to 'other' at base weight 2, which meant the weight table was barely
-- doing anything. Inspecting the unmatched rows showed they were not noise --
-- they were whole missing categories:
--
--   845k  owner failed to file registration / post required signage  -> administrative
--   330k  smoke and carbon monoxide detectors missing or defective   -> safety
--   202k  self-closing doors (28 RCNY 25-171)                        -> safety
--   116k  window guards (27-2043.1)                                  -> safety
--    44k  certificate of inspection visits                           -> administrative
--    39k  accumulation of refuse and rubbish                         -> sanitation
--    33k  unlawful alteration, legalize or restore                   -> structural
--    28k  broken fire-retardant material                             -> safety
--    28k  water closet / flushing apparatus                          -> plumbing
--
-- Two of those matter a great deal for scoring quality. Life-safety devices
-- (detectors, window guards, self-closing doors) were scoring at weight 2, far
-- below their real severity. Registration paperwork -- the single largest
-- bucket in the entire corpus at 845k rows -- was scoring the same as a genuine
-- unknown, which let administrative noise crowd out habitability signal.
--
-- ORDER IS LOAD-BEARING. First match by ascending priority wins:
--   * lead BEFORE paint       -- "LEAD-BASED PAINT" contains "PAINT"
--   * administrative BEFORE safety
--       "POST A PROPER NOTICE OF SMOKE DETECTOR REQUIREMENTS" is paperwork;
--       "REPAIR OR REPLACE THE SMOKE DETECTOR" is life safety. Both contain
--       "SMOKE DETECTOR". Reverse these two and 120k paperwork violations get
--       scored as life-safety failures.
--   * mold BEFORE leak        -- mold citations routinely describe water
--   * mold BEFORE pests       -- both are cited under sec. 27-2017.4
--   * sanitation BEFORE pests -- refuse citations mention vermin attraction
--
-- After any edit, run `make etl-refresh` and read category_match_rate.

CREATE TABLE IF NOT EXISTS aptscore.violation_category_rules (
  priority    smallint PRIMARY KEY,
  category    text     NOT NULL,
  pattern     text     NOT NULL,   -- POSIX regex, applied case-insensitively (~*)
  note        text
);

TRUNCATE aptscore.violation_category_rules;
INSERT INTO aptscore.violation_category_rules (priority, category, pattern, note) VALUES
  (5,  'vacate',     '(VACATED BY THIS DEPARTMENT|CANNOT BE REOCCUPIED|VACATE ORDER|27-?2142)',
       'HPD has ordered the unit vacated. Nothing outranks this: the apartment '
       'is legally uninhabitable.'),

  (10, 'lead',       '(LEAD[- ]BASED PAINT|LEAD PAINT|\mXRF\M|27-?2056)',
       'Local Law 1. Highest base weight: irreversible childhood harm.'),

  -- Must precede safety: these are notices ABOUT safety devices, not the
  -- devices themselves.
  (15, 'administrative',
       '(FAILED TO FILE|VALID REGISTRATION STATEMENT|POST AND MAINTAIN A PROPER|'
       'POST A PROPER (SIGN|NOTICE)|POST SIGN|CERTIFICATE OF INSPECTION VISITS|'
       '27-?210[3-7]|27-?2053|26-?1103)',
       'Paperwork and signage. Real violations, but they say nothing about '
       'whether the apartment is habitable. Largest single bucket in the corpus '
       '(845k), which is why it must not sit in ''other''.'),

  (25, 'gas',        '(SUPPLY OF GAS|GAS LEAK|GAS SERVICE|27-?2070)',
       'Placed before leak so a gas leak is not scored as a plumbing drip.'),

  (20, 'heat',       '(PROVIDE (ADEQUATE )?HEAT|\mHEAT\M|HOT WATER|27-?20(28|29|31|33))',
       'Heat/hot water season runs Oct 1 - May 31.'),

  (30, 'mold',       '(\mMOLD\M|MILDEW)',
       'Escalates A->B->C by area OR by owner failing to certify. A Class C '
       'mold violation does not reliably mean severe -- see class_mult comment '
       'in packages/scoring.'),

  (35, 'safety',
       '(SMOKE DETECT|CARBON MONOXIDE|WINDOW GUARD|SELF.?CLOS|FIRE RETARDANT|'
       'SPRINKLER|FIRE ?PROOF|27-?204[356]|27-?2041\.1|25-?171)',
       'Life-safety devices. Missing detectors and window guards are how people '
       'die in fires and how children fall from windows; weight accordingly.'),

  (36, 'electrical', '(ELECTRIC(AL)? WIRING|ELECTRIC SERVICE|\mWIRING\M|ADEQUATE LIGHTING|'
       '27-?203[78])',
       'Unsafe wiring is a fire cause; unlit entryways are an assault risk.'),

  (40, 'pests',      '(\mMICE\M|\mMOUSE\M|\mRATS?\M|RODENT|ROACH|VERMIN|INFESTATION|BED ?BUGS?|CIMEX)',
       'ALL pest violations are Class C by statute under Local Law 55. This is '
       'why base weight must moderate class multiplier -- see packages/scoring.'),

  (45, 'sanitation', '(REFUSE|RUBBISH|GARBAGE|\mWASTE\M|CLEAN CONDITION)',
       'Placed before pests: refuse citations often mention vermin attraction, '
       'but the violation is the garbage, not an infestation.'),

  (50, 'leak',       '(\mLEAKS?\M|LEAKING|WATER DAMAGE|SEEPAGE|DAMPNESS)',
       'Includes gas leaks, which are far more hazardous than water leaks. '
       'Known imprecision; revisit with a dedicated gas rule if coverage shows '
       'meaningful volume.'),

  (55, 'plumbing',   '(WATER CLOSET|FLUSHING APPARATUS|\mTOILET|WASH ?BASIN|BATHTUB|'
       '\mSINK\M|PLUMBING|FAUCET|27-?2026)',
       NULL),

  (60, 'structural', '(STRUCTURAL|\mBEAMS?\M|\mJOISTS?\M|COLLAPSE|FIRE ESCAPE|\mSTAIRS?\M|'
       'BULGING|LEGALIZE|UNLAWFUL(LY)? (ALTER|CONVERT)|RESTORE TO THE LEGAL)',
       'Includes illegal conversions: a unit that is not legal is a unit that '
       'can be vacated.'),

  (70, 'paint',      '(\mPAINT|PLASTER|PEELING)',
       'The ordinary peeling-paint citation. Reached only when the lead rule '
       'at priority 10 did not match.'),

  -- Deliberately last. This is HPD's generic sec. 27-2005 repair citation and
  -- it matches broadly, so every more specific rule must get first refusal.
  (90, 'disrepair',  '(BROKEN OR DEFECTIVE|PROPERLY REPAIR WITH SIMILAR MATERIAL|'
       'DEFECTIVE (FLOOR|TILE|DOOR|WINDOW|CEILING|WALL|CABINET)|FIRE DAMAGE)',
       'Generic disrepair: floors, tiles, doors, fixtures. Real but rarely '
       'severe, which is why it sits just above ''other''.');

-- Anything matching no rule scores as 'other' (base weight 2). refresh_all()
-- reports the share that falls through; if that share is large, the weights are
-- theater and the rules need work before anyone trusts a score.

# Changelog

## Unreleased

- `Featureblock` and `FeatureblockDTO` declare `kind`, `role` and `terrain_type` (all optional
  strings) and keep the block's `type`: `dynamic-terrain` stays, and any other or missing type
  is `featureblock`, as before. Before, a JSON or YAML write lost all three fields and turned
  `dynamic-terrain` into `featureblock`. `Featureblock.DYNAMIC_TERRAIN_TYPE` names the new
  value; `modelType()` is still `featureblock`.
- A featureblock's own features are no longer written with `type` or `feature_type`. This is
  safe because the reader derives `feature_type` from the feature's shape, as the writer did.
  A standalone `Feature` and a `Statblock`'s features still have both keys.
- A published featureblock now passes `featureblock.schema.json` after a JSON or YAML round
  trip. Before, the two keys on its features, which the schema rejects, made it fail.
- `SteelCompendiumIdentifier.identify` reads JSON or YAML with `type: dynamic-terrain` as a
  `Featureblock`. Before, it did not identify published dynamic terrain.
- The sc-md featureblock reader and writer carry none of `kind`, `role`, `terrain_type` or the
  `dynamic-terrain` type.
- `Feature` and `FeatureDTO` declare the featureblock feature fields `power_roll`, `sections`,
  `enhancements`, `intro`, `body`, `trailing` and `level` (all optional), with the exported
  types `FeaturePowerRoll`, `FeatureSection` and `FeatureEnhancement`. Before, all seven were
  lost on a JSON or YAML write even though `featureblock.schema.json` declared them; all seven
  now survive, so featureblock output grows by these keys. The sc-md readers and writers do
  not carry them as fields.
- The sc-md statblock reader recognizes the `Champion`, `Companion` and `Retainer`
  organizations. Before, reading one of these statblocks from sc-md lost the organization:
  `organization` came back empty. A Champion or Companion got that word as its `role`; a
  Retainer kept its real role but dropped `Retainer`, with a "multiple non-organization
  tokens" warning. All three organizations now survive an sc-md round trip. This needed no
  writer change.
- A `|` in a statblock table cell, such as the stamina `5 | 5`, no longer breaks the sc-md
  table. The writer emits `\|` and the reader turns it back into `|`. Before, reading such a
  statblock back lost `stamina` and `free_strike`, and with two pipes also `stability`.
- An empty EV (`ev: ""`) now survives an sc-md round trip: the reader reads a bare `EV` cell
  as an empty value instead of leaving `ev` unset.
- The README and the `MarkdownStatblockReader` class comment now say that the Markdown readers
  read the SDK's own sc-md format, not the markdown published in data-unified.
- `Statblock` and `StatblockDTO` carry `cost` and `flavor` (both optional strings, omitted when
  empty). Before, both were lost on a JSON or YAML round trip even though
  `statblock.schema.json` declared them; both now survive. The sc-md statblock reader and
  writer still do not carry them.
- The sc-md readers no longer read an ability's cost as its ability type. A trailing `(…)` in
  a title is an ability type only when it is Signature, Signature Ability, Heroic, Heroic
  Ability, Triggered or Free-strike (or Free Strike), in any case; anything else is a cost. In
  `Name (9 Wrath) (Triggered)` both are now read, where `(9 Wrath)` used to stay in the name.
  Villain actions now read as `cost`, as in the published data, and so do `Encounter` and
  `With All of Us`. Before, all of these came back as `ability_type`, so code that looks there
  after an sc-md read needs to look in `cost`.
- An empty cell in an ability's table now stays in its column and leaves its field unset.
  Before, the cells after it shifted: an ability with no keywords came back with its usage as a
  keyword and no `usage`, and a row with both cells empty threw.
- Text that follows a power roll, its tiers or a nested feature now starts a new effect. Before,
  it was stored as the `effect` of the roll or feature above it.
- A power roll that contains a link keeps the colons inside it. Before, `scc.v1:mcdm…` came
  back as `scc.v1mcdm…`, which broke the link.
- The sc-md feature, statblock and featureblock readers accept CRLF line endings. Before, a
  statblock with CRLF endings and a title line lost its whole table.
- A bold bullet such as `- **Label:** text` stays in effect text. A `- **…` line is a power roll
  tier only when its bold label names a tier (`≤11`, `12-16`, `17+`, `19-20`; an en dash works
  like the hyphen). Before, any other such bullet was dropped. A repeated tier starts a new
  effect instead of overwriting the first.
- Effect text keeps its paragraph breaks. Before, the reader removed every blank line, so a
  multi-paragraph effect came back as one block, and an effect with no name came back with an
  extra blank line after its first line.
- A cost range such as `1–5 Ferocity` or `Spend 1–5 Ferocity`, with an en dash or a hyphen, is
  read as a cost. Before, it was read as the effect's name.
- A trigger's text ends at a blank line, so unnamed text after it is read as an effect. A second
  `**Trigger:**` in one feature is read as an effect named `Trigger`, where it used to
  overwrite the first.
- A markdown link at the end of a title or an effect name is no longer split. Before, its
  target was read as the cost, and writing the feature again broke the link.

## 3.1.1

Additive schema fix; no code changes (#16, contributed by LegendaryGatz).

- `feature.schema.json` declares the optional embedded `ability`. A trait or class feature
  that grants an ability carries it as a full Feature object under `ability`, the same way a
  kit carries its `signature_ability`. The schema did not declare the property, so 67
  published feature records failed with an unevaluated property; they now validate. The
  matching change to steel-etl's schema copy is steel-etl#21.
- Known gap: the `Feature` model and `FeatureDTO` do not carry `ability` yet, so
  `Feature.fromDTO(...).toDTO()` drops it.

## 3.1.0

Additive, backward-compatible statblock widening so beastheart companions can be
`type: statblock` (steel-etl / Draw Steel Elements SC-390). Existing statblock data and
code keep working; only a type widening may need a TypeScript tweak for code that reads
`freeStrike` and assumes a number.

- Statblock `free_strike` accepts an integer **or a string** (`integer | string` in
  `statblock.schema.json`; `number | string` on `StatblockDTO.free_strike` and
  `Statblock.freeStrike`). Companions' Free Strike is the formula `1 + M`. The sc-md
  statblock reader keeps a non-integer Free Strike cell as text instead of coercing it
  to a number (integers still read as numbers).
- Statblock gains an optional `skills: string[]` (schema, `StatblockDTO.skills`,
  `Statblock.skills`; omitted when empty). The sc-md statblock reader/writer carry it as
  a `Skills` cell in the centre of the third stat row, so it round-trips through sc-md too.
- `stamina` already allowed free text; companions use `= yours`.

## 3.0.1

### Fixed

- `Featureblock.fromDTO` / `Feature.fromDTO` no longer throw
  `TypeError: dto.isTrait is not a function` on entries without `feature_type`. Every
  real reader (`YamlReader`, `JsonReader`, `AutoDataReader`) hands `fromDTO` plain parsed
  objects, and steel-etl's featureblock entries (the schema's `richFeature` shape) never
  carry `feature_type`, so every corpus featureblock and dynamic-terrain file failed to
  load. Trait-ness is now derived with the static, duck-typed `Feature.isTrait(dto)`.
  (SC-155)

## 3.0.0

First **3.x** release. Versions 3.0.0, 3.1.0, and 3.2.0 were developed but never
published to npm (the published `latest` was 2.2.0), so their changes are
consolidated here into this single 3.0.0 entry.

**For existing consumers:** this is a major (breaking) bump from 2.2.0. If you depend
on a released version — a caret/tilde range (`^2.2.0`, `~2.2.0`), an exact pin, or a
dist-tag — you are **not** affected until you deliberately upgrade to `3.x`; npm will
not pull a new major into a `2.x` range. (Only a floating `*`/`latest` dependency, or
depending on the git branch directly, would pick this up automatically.) Read the
BREAKING items below before upgrading.

### Breaking

- Statblock field rename: `roles: string[]` and `ancestry: string[]` are **removed**,
  replaced by `role: string`, `organization: string`, and `keywords: string[]`. A
  Draw Steel statblock has exactly one combat role (Ambusher, Artillery, Brute,
  Controller, Defender, Harrier, Hexer, Mount, Support) and one organization tier
  (Minion, Horde, Platoon, Elite, Solo, Leader); the old `roles` array conflated those
  two single-valued axes, so this split is a normalization. `keywords` remains an array
  (creatures genuinely carry multiple keywords, e.g. "Human, Humanoid"). Schema `$id`
  bumped to `statblock.schema.json-3.0.0`; `required` grew to include `level`, `role`,
  `organization`, `keywords`.
- Statblock schema moved from JSON Schema **draft-07 to 2019-09**, and
  `additionalProperties: false` became `unevaluatedProperties: false`. The SDK's
  validator now instantiates Ajv from `ajv/dist/2019` — external validation against SDK
  schemas needs a 2019-09-capable Ajv.
- `FeatureDTO.name` is now optional (`name!: string` → `name?: string`), matching the
  model (optional since 1.0.0). Type-level break for DTO consumers reading `.name`
  unguarded.

### New models & schemas

- Ten new model families, each with DTO + JSON schema + validator registration:
  `Ancestry`, `Career`, `Class`, `Complication`, `Condition`, `Culture`, `Kit`,
  `Perk`, `Title`, `Treasure`.
- Featureblock schema registered in the SDK exports and validator (the model existed
  since 1.0.0 but was missing from `./schema` and the validator registry).

### Field additions (parity with what the steel-etl pipeline already emits)

- Statblock: optional `cost` (a summon's Essence cost, distinct from EV — Summoner
  book), optional `flavor` (read-aloud text), and fixture fields `statblock_kind`
  (`"fixture"`; non-creature variants that use the loose 2-column stat header and render
  via the featureblock path) and `terrain_type` (fixture classifier from the italic
  role line, e.g. `"Hazard"`).
- Featureblock: `intro` on the `richFeature` shape — lead-in prose before a feature's
  power roll/spec table (e.g. "As a maneuver, … make a **Might test**."), distinct from
  `body` (passive prose) and `trailing` (post-table notes).
- Card-data parity: `flavor` on Culture and Perk; `echelon` on Treasure;
  `Treasure.project_goal` now accepts a string or number (the ETL emits annotated goals
  like `"45 (yields 1d3 darts)"`).

### Fixes

- Declare the top-level `scc` key (optional `string`) on the ten entity
  schemas/DTOs/models where steel-etl emits it at the entity root — `Ancestry`,
  `Career`, `Class`, `Complication`, `Condition`, `Culture`, `Kit`, `Perk`, `Title`,
  `Treasure`. Previously undeclared, so every strict (`unevaluatedProperties: false`)
  validation of a real generated file failed on its own SCC code (data-sdk-npm#13).
  `Feature`/`Featureblock`/`Statblock` are unaffected — they already carry `scc` inside
  the untyped `metadata` object.
- `MarkdownStatblockReader` now warns (instead of silently dropping) when a statblock's
  organization/role cell contains more than one non-organization token, since a
  statblock is expected to have exactly one role.

### Internal

- `MarkdownStatblockReader` / `SteelCompendiumIdentifier` rework: the sc-md reader
  derives `organization`/`role` from the header row against the fixed organization
  set (MINION/HORDE/PLATOON/ELITE/SOLO/LEADER).

## 2.2.0

- Adds support for subtrait

## 2.1.5

- Fixes parsing of Feature effects with nested features

## 2.1.4

- Updates to publish the schemas

## 2.1.0

- Adds `--version` flag to `sc-convert`

## 2.0.0

- Adds `ability_type` to the Feature model (`Signature`, `Heroic`)
- [BREAKING] Parsing Features with `cost` of `Signature Ability` or `Villain Acton *` now populate the `ability_type` field instead
  - Unfortunately, this is technically a breaking change.  Sorry this didnt get bundled in the 1.0.0 release.

## 1.0.0

- [BREAKING] The `Ability` and `Trait` models have merged together into a `Feature` model.  Turns out an `Ability` is a superset of `Trait` and differentiating them in code isnt very useful and adds complexity.
  - New `feature_type` field added to differentiate between a trait and ability 
-  All models are getting a top-level `type` field that declares if its a `Feature`, `Featureblock`, or `Statblock`
- [BREAKING] Models with an existing `type` field had it renamed.  
  - Featureblock's `type` field renamed to `featureblock_type`
  - Ability's `type` field (for `Main Action`, `Maneuver`, etc) has been renamed to `usage`
- [BREAKING] The `traits` and `abilities` fields are replaced with a single `features` field
- [BREAKING] The `PowerRollEffect`, `TestEffect`, `MundaneEffect`, etc models are all getting merged together.  After parsing all the abilities in the final pdf release, its clear that Effects can come in a ton of different permutations and differentiating them isnt useful and just adds complexity.  
  - Now there is a single `Effect` class which supports any permutation of the effect fields
- The `Effect` model supports the `features` field which will add support for Features that grant abilities
- `t1`, `t2`, and `t3` are getting renamed to `tier1`, `tier2`, and `tier3`
  - Reading in alternate forms (`t1`, `≤11`, etc) is still supported
- [BREAKING] `meleeDistance` and `rangedDistance` are removed from the Statblock model.  These were cut from the final pdf.
- [BREAKING] Support for xml has been removed across the board.  Juice to maintain it isnt worth the squeeze.
- The Feature (previously Ability) model's `name` field is now optional (to support unnamed features nested under an Effect)
- Fixes to the Identifier to function better
- Schema updates to account for the above changes
- The `metadata` field is added to all models

## 0.0.44

- Adds bin dir to package files

## 0.0.43

- Adds leniency for effects without colons

## 0.0.42

- Properly exports `MarkdownFeatureblockWriter` and `MarkdownFeatureblockReader`

## 0.0.41

- Updates Ability reader to handle name+cost effects better

## 0.0.40

- Avoids empty `stats` array in Featureblocks
- [DEPRECATION] The XML format is Deprecated and scheduled for removal in `1.0.0` release
  - If there is a need for xml, the user likely needs it in a highly specific format for their use case and will likely
    need to convert from our data format any.  Since XML is annoying to build for, we are just going to drop support for
    it until a significant demand for it is made.  Let us know if you have a need for XML.

## 0.0.39

- Corrects bug that produced empty `name` for abilities

## 0.0.38

- Adds support for Featureblocks
- Ability and Traits now support the `icon` (`string`) field!
- Lots of bugfixes with serialization
- Minor fix to identification (its still not good)

## 0.0.37

- Corrects a bug with TestEffects being parsed with the name in the effect
- TestEffects now support a `name` and `cost` field
- Effects with name "Effect" are no longer parsed without populating the `name` field

## 0.0.36

- Adds a new "Effect" type: Test Effects
  - Use case is to handle abilities with an effect where the target rolls a Power Roll. Like this:

```markdown
> ☠️ **Howl (Villain Action 1)**
>
> | **Area**       |                         **-** |
> | -------------- | ----------------------------: |
> | **📏 5 burst** | **🎯 Each enemy in the area** |
>
> **Effect:** Each target makes an Intuition test.
>
> - **≤11:** The target must move their speed in a straight line away from the werewolf; frightened (save ends)
> - **12-16:** Frightened (EoT)
> - **17+:** No effect
```

## 0.0.35

- Villain action moved to cost
- Support for writing icons in markdown
- Readers/writers updated to support new format
- Test data updated

## 0.0.34

- Adds support for `sc-convert` to convert statblocks (except xml)

## 0.0.33

- Updates the markdown reader/writer to support the new format

## 0.0.31

- Markdown ability reader updated to support titles as low as H3

## 0.0.30

- When converting to xml, corrects extension to `.xml`

## 0.0.29

- Correctly exports xml package

## 0.0.28

- Adds support for metadata in abilities

## 0.0.27

- Adds support for reader/writing abilities as XML

## 0.0.26

- Wires in the Identifier to automatically figure out the model in `sc-convert`

## 0.0.25

- `sc-convert` will properly ignore `index.md` files regardless of casing

## 0.0.24

- Better handling of "feature"-type abilities

## 0.0.23

- Ignores `index.md` files in `sc-convert` cli

## 0.0.22

- Adds cli utility `sc-convert`

## 0.0.21

- Changes `stamina` field to a string because the Familiar statblock

## 0.0.20

- Adds new fields to statblocks:
  - movement (string)
  - melee distance (integer)
  - ranged distance (integer)

## 0.0.19

- Adds support for markdown reading/writing for abilities and statblocks

## 0.0.17

- Extractor updated to improve truncating statblocks

## 0.0.16

- Fixes issue in removing OCR errors in certain strings

## 0.0.15

- Adds `PrereleasePdfStatblockExtractor` to extract statblocks from pdf texts

## 0.0.14

- Schema + docs cleanup
  - The `type` field in `Trait` is removed
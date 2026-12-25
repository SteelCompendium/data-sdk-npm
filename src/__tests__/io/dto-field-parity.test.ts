import { describe, it, expect } from "@jest/globals";
import { TreasureDTO, CultureDTO, PerkDTO, StatblockDTO, FeatureDTO, FeatureblockDTO } from "../../dto";
import { Statblock, Feature, Featureblock } from "../../model";
import type { FeaturePowerRoll, FeatureSection, FeatureEnhancement } from "../..";
import { JsonReader, JsonWriter, YamlReader, YamlWriter } from "../../io";
import { parse, stringify } from "yaml";

// Round-trip tests for the card-data field-parity additions:
//   treasure: echelon + string project_goal
//   culture:  flavor
//   perk:     flavor
//   statblock: string free_strike + skills[] (beastheart companions, SC-390)
//   statblock: cost + flavor, omitted when empty (SC-747)
//   feature:   power_roll, sections, enhancements, intro, body, trailing, level
//              (featureblock features, SC-420)
//   featureblock: kind + role + terrain_type, and the block's own type
//              (featureblock / dynamic-terrain); its features are written without
//              type and feature_type (SC-805)
// Each constructs a DTO, converts to model and back, and asserts the new
// fields survive (fromDTO spreads ...dto; partialFromModel copies them back).

// The annotations make ts-jest check that Feature and FeatureDTO both declare these (SC-420).
type FeatureblockKey = "power_roll" | "sections" | "enhancements" | "intro" | "body" | "trailing" | "level";
type FeatureblockFields = Required<Pick<Feature, FeatureblockKey> & Pick<FeatureDTO, FeatureblockKey>>;

const powerRoll: FeaturePowerRoll = { formula: "+ 2", tiers: { low: "2 damage", mid: "4 damage", high: "5 damage" } };
const section: FeatureSection = { label: "Trigger", text: "A pressure plate is activated." };
const enhancement: FeatureEnhancement = { cost: "2 Malice", text: "The dart also slows the target." };

const filled: FeatureblockFields = {
    power_roll: powerRoll,
    sections: [section],
    enhancements: [enhancement],
    intro: "As a maneuver, a creature can make an Agility test.",
    body: "The trap is hidden until triggered.",
    trailing: "The trap then resets.",
    level: 4,
};
const empty: FeatureblockFields = {
    power_roll: { tiers: {} }, sections: [], enhancements: [], intro: "", body: "", trailing: "", level: 0,
};
const featureblockKeys = Object.keys(filled) as FeatureblockKey[];

type TerrainKey = "kind" | "role" | "terrain_type";
type TerrainFields = Required<Pick<Featureblock, TerrainKey> & Pick<FeatureblockDTO, TerrainKey>>;

const terrain: TerrainFields = { kind: "feature", role: "Ambusher", terrain_type: "Trap" };
const terrainKeys = Object.keys(terrain) as TerrainKey[];

const featureblockFormats = [
    ["JSON", new JsonReader(Featureblock.modelDTOAdapter), new JsonWriter<Featureblock>()],
    ["YAML", new YamlReader(Featureblock.modelDTOAdapter), new YamlWriter<Featureblock>()],
] as const;

describe("DTO field parity round-trips", () => {
    it("round-trips treasure echelon and string project_goal", () => {
        const dto = new TreasureDTO({
            name: "Bag of Holding",
            echelon: "3",
            project_goal: "45",
            project_roll_characteristic: "Reason",
            flavor: "A bag that holds far more than its size suggests.",
        });
        const back = TreasureDTO.fromModel(dto.toModel());
        expect(back.echelon).toBe("3");
        expect(back.project_goal).toBe("45");
        expect(back.flavor).toBe("A bag that holds far more than its size suggests.");
    });

    it("still accepts a numeric treasure project_goal", () => {
        const dto = new TreasureDTO({ name: "Flame Tongue", project_goal: 450 });
        const back = TreasureDTO.fromModel(dto.toModel());
        expect(back.project_goal).toBe(450);
    });

    it("round-trips culture flavor", () => {
        const dto = new CultureDTO({ name: "Nomadic", flavor: "A wandering people of the high steppes." });
        const back = CultureDTO.fromModel(dto.toModel());
        expect(back.flavor).toBe("A wandering people of the high steppes.");
    });

    it("round-trips perk flavor", () => {
        const dto = new PerkDTO({ name: "Alert", flavor: "You always keep one eye on the door." });
        const back = PerkDTO.fromModel(dto.toModel());
        expect(back.flavor).toBe("You always keep one eye on the door.");
    });

    it("round-trips a companion statblock's text free_strike and skills", () => {
        const dto = new StatblockDTO({
            name: "Panther", organization: "Companion", keywords: ["Animal", "Companion"],
            stamina: "= yours", free_strike: "1 + M", skills: ["Sneak"],
        });
        const back = StatblockDTO.fromModel(dto.toModel());
        expect(back.free_strike).toBe("1 + M");
        expect(back.skills).toEqual(["Sneak"]);
        expect(back.stamina).toBe("= yours");
    });

    it("still accepts a numeric statblock free_strike and omits empty skills", () => {
        const dto = new StatblockDTO({ name: "Goblin Warrior", free_strike: 2 });
        const back = StatblockDTO.fromModel(dto.toModel());
        expect(back.free_strike).toBe(2);
        expect(back.skills).toBeUndefined();
    });

    it("round-trips statblock cost and flavor", () => {
        const dto = new StatblockDTO({ name: "Devil Adjudicator", cost: "5 Essence", flavor: "A contract given legs." });
        const back = StatblockDTO.fromModel(dto.toModel());
        expect(back.cost).toBe("5 Essence");
        expect(back.flavor).toBe("A contract given legs.");
    });

    it.each([
        ["unset", {}],
        ["empty", { cost: "", flavor: "" }],
    ])("omits the statblock cost and flavor keys when %s", (_label, fields) => {
        const out = new StatblockDTO({ name: "Goblin Warrior", ...fields }).toModel().toDTO();
        expect(out).not.toHaveProperty("cost");
        expect(out).not.toHaveProperty("flavor");
    });

    it.each([
        ["JSON", new JsonReader(Statblock.modelDTOAdapter), new JsonWriter<Statblock>()],
        ["YAML", new YamlReader(Statblock.modelDTOAdapter), new YamlWriter<Statblock>()],
    ])("keeps statblock cost and flavor through a %s write and read", (_format, reader, writer) => {
        const sb = new Statblock({ name: "Devil Adjudicator", cost: "5 Essence", flavor: "A contract given legs." });
        const back = reader.read(writer.write(sb));
        expect(back.cost).toBe("5 Essence");
        expect(back.flavor).toBe("A contract given legs.");
    });

    it.each([
        ["filled", filled],
        ["empty", empty],
    ])("round-trips %s featureblock feature fields", (_label, fields) => {
        const back = FeatureDTO.fromModel(new FeatureDTO({ name: "Dart", ...fields }).toModel());
        for (const key of featureblockKeys) expect(back[key]).toEqual(fields[key]);
    });

    it("omits the featureblock feature keys when unset", () => {
        const out = new FeatureDTO({ name: "Dart" }).toModel().toDTO();
        for (const key of featureblockKeys) expect(out).not.toHaveProperty(key);
    });

    it.each([
        ["JSON", new JsonReader(Featureblock.modelDTOAdapter), new JsonWriter<Featureblock>()],
        ["YAML", new YamlReader(Featureblock.modelDTOAdapter), new YamlWriter<Featureblock>()],
    ])("keeps a featureblock feature's fields through a %s write and read", (_format, reader, writer) => {
        const fb = new Featureblock({ name: "Dart Trap", features: [new Feature({ name: "Dart", ...filled })] });
        const back = reader.read(writer.write(fb));
        for (const key of featureblockKeys) expect(back.features[0][key]).toEqual(filled[key]);
    });

    it("loads a companion statblock from a plain object with a feature_type 'feature' member (DSE readYaml path)", () => {
        const sb = Statblock.modelDTOAdapter({
            name: "Panther", type: "statblock", organization: "Companion", stamina: "= yours",
            free_strike: "1 + M", skills: ["Sneak"],
            features: [
                { type: "feature", feature_type: "ability", name: "Pounce", ability_type: "Signature Ability",
                  usage: "Maneuver", keywords: ["Melee"], distance: "Melee 1", target: "One enemy", effects: [{ effect: "x" }] },
                { type: "feature", feature_type: "feature", name: "Mighty Spring", effects: [{ effect: "y" }] },
            ],
        } as any);
        expect(sb.features.map(f => f.feature_type)).toEqual(["ability", "trait"]);
        expect(sb.freeStrike).toBe("1 + M");
        expect(sb.skills).toEqual(["Sneak"]);
    });

    it("round-trips featureblock kind, role and terrain_type", () => {
        const back = FeatureblockDTO.fromModel(new FeatureblockDTO({ name: "Dart Trap", ...terrain }).toModel());
        for (const key of terrainKeys) expect(back[key]).toBe(terrain[key]);
    });

    it.each(featureblockFormats)("keeps featureblock kind, role, terrain_type and dynamic-terrain through a %s write and read", (_format, reader, writer) => {
        const fb = new Featureblock({ name: "Dart Trap", type: "dynamic-terrain", ...terrain });
        const back = reader.read(writer.write(fb));
        for (const key of terrainKeys) expect(back[key]).toBe(terrain[key]);
        expect(back.type).toBe("dynamic-terrain");
        expect(back.modelType()).toBe("featureblock");
    });

    it.each(featureblockFormats)("omits the featureblock kind, role and terrain_type keys from %s when unset", (_format, _reader, writer) => {
        const fb = new Featureblock({ name: "Dart Trap" });
        const dto = fb.toDTO();
        const out = parse(writer.write(fb));
        for (const key of terrainKeys) {
            expect(dto).not.toHaveProperty(key);
            expect(out).not.toHaveProperty(key);
        }
    });

    it("keeps dynamic-terrain however the featureblock is built", () => {
        const source = { name: "Dart Trap", type: Featureblock.DYNAMIC_TERRAIN_TYPE };
        const dto = new FeatureblockDTO(source);
        const models = [
            new Featureblock(source),
            Featureblock.fromDTO(dto),
            Featureblock.modelDTOAdapter(source),
        ];
        expect(dto.type).toBe("dynamic-terrain");
        for (const model of models) {
            expect(model.type).toBe("dynamic-terrain");
            expect(model.toDTO().type).toBe("dynamic-terrain");
            expect(FeatureblockDTO.fromModel(model).type).toBe("dynamic-terrain");
        }
    });

    it.each([
        ["missing", {}],
        ["unknown", { type: "statblock" }],
    ])("writes a %s featureblock type as featureblock", (_label, fields) => {
        const source = { name: "Dart Trap", ...fields };
        const dto = new FeatureblockDTO(source);
        const models = [
            new Featureblock(source),
            dto.toModel(),
            Featureblock.modelDTOAdapter(source),
        ];
        expect(dto.type).toBe("featureblock");
        for (const model of models) {
            expect(model.type).toBe("featureblock");
            expect(model.toDTO().type).toBe("featureblock");
            expect(FeatureblockDTO.fromModel(model).type).toBe("featureblock");
        }
    });

    it.each(featureblockFormats)("writes a featureblock's features to %s without type and feature_type", (_format, reader, writer) => {
        const fb = new Featureblock({
            name: "Dart Trap",
            features: [
                new Feature({ name: "Hidden", effects: [] }),
                new Feature({ name: "Dart", distance: "Ranged 5", effects: [] }),
            ],
        });
        const written = writer.write(fb);
        for (const feature of parse(written).features) {
            expect(feature).not.toHaveProperty("type");
            expect(feature).not.toHaveProperty("feature_type");
        }
        expect(reader.read(written).features.map(f => f.feature_type)).toEqual(["trait", "ability"]);
    });

    it.each([
        ["unknown", { type: "statblock" }],
        ["unset", { type: undefined }],
    ])("writes a type made %s after construction as featureblock", (_label, fields) => {
        const fb = Object.assign(new Featureblock({ name: "Dart Trap" }), fields);
        expect(fb.toDTO().type).toBe("featureblock");
    });

    // Files written before SC-805 carry these keys, and an explicit value wins over the shape.
    it.each([
        ["JSON", JSON.stringify, featureblockFormats[0]],
        ["YAML", stringify, featureblockFormats[1]],
    ] as const)("keeps a block feature's explicit feature_type read from %s", (_format, serialize, [, reader, writer]) => {
        const back = reader.read(serialize({
            name: "Dart Trap", type: "featureblock", features: [
                { type: "feature", feature_type: "subtrait", name: "Hidden", effects: [] },
                { type: "feature", feature_type: "trait", name: "Dart", distance: "Ranged 5", effects: [] },
            ],
        }));
        expect(back.features.map(f => f.feature_type)).toEqual(["subtrait", "trait"]);
        for (const feature of parse(writer.write(back)).features) {
            expect(feature).not.toHaveProperty("type");
            expect(feature).not.toHaveProperty("feature_type");
        }
    });

    it("still writes type and feature_type on a standalone feature and a statblock's features", () => {
        const feature = new Feature({ name: "Dart", distance: "Ranged 5" });
        const statblock = new Statblock({ name: "Goblin Warrior", features: [feature] });
        for (const out of [feature.toDTO(), statblock.toDTO().features![0]]) {
            expect(out).toMatchObject({ type: "feature", feature_type: "ability" });
        }
    });
});

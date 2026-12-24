import { describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { MarkdownFeatureReader } from "../../../io/markdown/MarkdownFeatureReader";
import { MarkdownFeatureWriter } from "../../../io/markdown/MarkdownFeatureWriter";
import { Effect, Feature, FeatureType } from "../../../model";

describe("MarkdownFeatureReader", () => {
    const reader = new MarkdownFeatureReader();
    const inputsDir = path.join(__dirname, "..", "..", "data", "feature", "sc-md");
    const outputsDir = path.join(__dirname, "..", "..", "data", "feature", "dto-json");

    const mdFiles = fs.readdirSync(inputsDir).filter(file => file.endsWith(".md"));
    const jsonFiles = fs.readdirSync(outputsDir).filter(file => file.endsWith(".json"));
    const testFiles = mdFiles.filter(file => jsonFiles.includes(file.replace('.md', '.json')));

    testFiles.forEach(file => {
        it(`should correctly parse ${file}`, () => {
            const inputPath = path.join(inputsDir, file);
            const outputPath = path.join(outputsDir, file.replace(".md", ".json"));

            const inputText = fs.readFileSync(inputPath, "utf-8");
            const expectedOutput = JSON.parse(fs.readFileSync(outputPath, "utf-8"));

            const result = reader.read(inputText).toDTO();

            expect(result).toEqual(expectedOutput);
        });
    });
}); 

describe("MarkdownFeatureReader title line", () => {
    const reader = new MarkdownFeatureReader();
    const read = (title: string) => reader.read(`**${title}**`).toDTO();

    it.each([
        "3 Wrath", "Villain Action 1", "Encounter", "With All of Us",
    ])("reads '(%s)' as a cost", cost => {
        const dto = read(`Shoot! (${cost})`);
        expect(dto.name).toBe("Shoot!");
        expect(dto.cost).toBe(cost);
        expect(dto.ability_type).toBeUndefined();
    });

    it.each([
        "Signature", "Signature Ability", "Heroic", "Heroic Ability", "Triggered", "Free-strike", "free-STRIKE", "Free Strike",
    ])("reads '(%s)' as an ability type", abilityType => {
        const dto = read(`Shoot! (${abilityType})`);
        expect(dto.name).toBe("Shoot!");
        expect(dto.ability_type).toBe(abilityType);
        expect(dto.cost).toBeUndefined();
    });

    it("reads the group before an ability type as the cost", () => {
        const dto = read("Judgment (9 Wrath) (Triggered)");
        expect(dto.name).toBe("Judgment");
        expect(dto.cost).toBe("9 Wrath");
        expect(dto.ability_type).toBe("Triggered");
    });
});

describe("MarkdownFeatureReader ability table", () => {
    const reader = new MarkdownFeatureReader();
    const writer = new MarkdownFeatureWriter();
    const columns = {keywords: ["Melee", "Weapon"], usage: "Maneuver", distance: "Melee 1", target: "One creature"};

    it.each([
        ["keywords"], ["usage"], ["distance"], ["target"],
        ["keywords", "usage"], ["distance", "target"], ["keywords", "distance"], ["usage", "target"],
        ["keywords", "usage", "distance"], ["keywords", "usage", "target"],
        ["keywords", "distance", "target"], ["usage", "distance", "target"],
    ].map(empty => [empty.join(", "), empty]))("leaves empty cells unset and keeps the others in place (empty: %s)", (_, empty) => {
        const fields: Record<string, any> = {...columns};
        (empty as string[]).forEach(key => delete fields[key]);
        const feature = new Feature({
            feature_type: FeatureType.Ability, name: "Shove", ...fields,
            effects: [new Effect({effect: "The target is pushed."})],
        });

        const back = reader.read(writer.write(feature)).toDTO();

        expect(back).toStrictEqual(feature.toDTO());
    });

    const tableHead = "**Shove**\n\n| **Melee** | **Maneuver** |\n|---|---:|";

    it("does not take the line after a table without a data row as a cell", () => {
        const dto = reader.read(`${tableHead}\n\n**Power Roll + 2:**\n- **≤11:** a`).toDTO();

        expect(dto.distance).toBeUndefined();
        expect(dto.target).toBeUndefined();
        expect(dto.effects).toEqual([{roll: "Power Roll + 2", tier1: "a"}]);
    });

    it("reads a table whose separator is the last line", () => {
        const dto = reader.read(tableHead).toDTO();

        expect(dto.keywords).toEqual(["Melee"]);
        expect(dto.usage).toBe("Maneuver");
        expect(dto.effects).toEqual([]);
    });
});

describe("MarkdownFeatureReader effect boundaries", () => {
    const reader = new MarkdownFeatureReader();
    const effectsOf = (...blocks: string[]) => reader.read(["**Throw Fit**", ...blocks].join("\n\n")).toDTO().effects;

    it("starts a new effect for text after a roll", () => {
        expect(effectsOf("**Power Roll + 2:**", "The ground shakes.")).toEqual([
            {roll: "Power Roll + 2"},
            {effect: "The ground shakes."},
        ]);
    });

    it("starts a new effect for text after tiers", () => {
        expect(effectsOf("**Power Roll + 2:**", "- **≤11:** 2 damage\n- **17+:** 6 damage", "The ground shakes.")).toEqual([
            {roll: "Power Roll + 2", tier1: "2 damage", tier3: "6 damage"},
            {effect: "The ground shakes."},
        ]);
    });

    it.each([
        ["two spaces", "  "], ["one space", " "], ["a tab", "\t"],
    ])("keeps tiers indented by %s on their roll", (_, indent) => {
        expect(effectsOf("**Power Roll + 2:**", `${indent}- **≤11:** a\n${indent}- **17+:** c`)).toEqual([
            {roll: "Power Roll + 2", tier1: "a", tier3: "c"},
        ]);
    });

    it("keeps the effect text when an indented bold bullet follows a nested feature", () => {
        const effects = effectsOf("w1", "> **K**\n> \n> w2", "  - **Foo** w3");

        expect(effects).toHaveLength(2);
        expect(effects![0].effect).toBe("w1");
        expect(effects![0].features[0].name).toBe("K");
        expect(effects![1]).toEqual({effect: "- **Foo** w3"});
    });

    it("starts a new effect for text after a nested feature", () => {
        const effects = effectsOf("> **Kick**\n> \n> A kick.", "The ground shakes.");

        expect(effects).toHaveLength(2);
        expect(effects![0].features[0].name).toBe("Kick");
        expect(effects![0].effect).toBeUndefined();
        expect(effects![1]).toEqual({effect: "The ground shakes."});
    });
});

describe("MarkdownFeatureReader CRLF input", () => {
    const reader = new MarkdownFeatureReader();
    const body = [
        "**Shoot! (Villain Action 1)**", "",
        "*A volley.*", "",
        "| **Ranged** | **Maneuver** |", "| --- | ---:|", "| **📏 Ranged 5** | **🎯 One creature** |", "",
        "**Trigger:** A creature moves.", "",
        "**Effect:** First line.", "Second line.", "",
        "**Power Roll + 2:**", "",
        "- **≤11:** 2 damage", "",
        "> **Kick**", "> ", "> A kick.",
    ].join("\n");

    it.each([
        ["without", body],
        ["with", `---\nitem_name: Shoot!\n---\n\n${body}`],
    ])("reads the same as LF input %s frontmatter", (_, lf) => {
        expect(reader.read(lf.replace(/\n/g, "\r\n")).toDTO()).toStrictEqual(reader.read(lf).toDTO());
    });
});

describe("MarkdownFeatureReader roll line", () => {
    it("keeps the colon in a link inside the roll", () => {
        const roll = "Power Roll + [Might](scc.v1:mcdm.heroes.v1/rule.character/might)";

        const dto = new MarkdownFeatureReader().read(`**Shove**\n\n**${roll}:**`).toDTO();

        expect(dto.effects).toEqual([{roll}]);
    });
});

describe("MarkdownFeatureReader effect text", () => {
    const reader = new MarkdownFeatureReader();
    const writer = new MarkdownFeatureWriter();
    const read = (...blocks: string[]) => reader.read(["**Throw Fit**", ...blocks].join("\n\n")).toDTO();
    const effectsOf = (...blocks: string[]) => read(...blocks).effects;

    it.each([
        ["named", "**Effect:** Pick one:", {name: "Effect"}],
        ["unnamed", "Pick one:", {}],
    ])("keeps a bold bullet that names no tier in %s effect text", (_, first, named) => {
        const bullets = "- **Fire:** 17+ damage\n- **Ice**: 2 damage";

        expect(effectsOf(`${first}\n${bullets}`)).toEqual([
            {...named, effect: `Pick one:\n${bullets}`},
        ]);
    });

    it.each([
        ["a roll", ["**Power Roll + 2:**"]],
        ["tiers", ["**Power Roll + 2:**", "- **≤11:** a"]],
        ["a nested feature", ["> **Kick**\n> \n> A kick."]],
    ])("starts a new effect for a bold bullet that names no tier after %s", (_, before) => {
        const effects = effectsOf(...before, "- **Fire:** 2 damage");

        expect(effects).toHaveLength(2);
        expect(effects![1]).toEqual({effect: "- **Fire:** 2 damage"});
    });

    it.each([
        ["named", "**Effect:** ", {name: "Effect"}],
        ["unnamed", "", {}],
    ])("keeps the blank lines inside %s effect text", (_, label, named) => {
        const text = "One.\n\nTwo.\n\n\nThree.\n  \nFour.";

        expect(effectsOf(`${label}${text}`)).toEqual([{...named, effect: text}]);
    });

    it("keeps a single newline in unnamed effect text single", () => {
        expect(effectsOf("One.\nTwo.\nThree.")).toEqual([{effect: "One.\nTwo.\nThree."}]);
    });

    it("keeps the blank lines of a nested feature written as bare '>' lines", () => {
        const effects = effectsOf("> **Kick**\n>\n> **Effect:** One.\n>\n> - **Fire:** two");

        expect(effects![0].features[0].effects).toEqual([{name: "Effect", effect: "One.\n\n- **Fire:** two"}]);
    });

    it.each([
        ["no blank line", "\n"], ["one blank line", "\n\n"], ["several blank lines", "\n\n\n\n"],
        ["whitespace-only lines", "\n  \n\t\n"],
    ])("reads the components with %s between them", (_, gap) => {
        const content = [
            "", "**Shove**", "*A shove.*",
            "| **Melee** | **Maneuver** |\n|---|---:|\n| **📏 Melee 1** | **🎯 One creature** |",
            "**Trigger:** A creature moves.", "**Effect:** It is pushed.",
            "**Power Roll + 2:**", "- **≤11:** a", "- **17+:** c", "",
        ].join(gap);

        expect(reader.read(content).toDTO()).toStrictEqual({
            type: "feature", feature_type: "ability", name: "Shove", flavor: "A shove.",
            keywords: ["Melee"], usage: "Maneuver", distance: "Melee 1", target: "One creature",
            trigger: "A creature moves.",
            effects: [{name: "Effect", effect: "It is pushed."}, {roll: "Power Roll + 2", tier1: "a", tier3: "c"}],
        });
    });

    it.each([
        ["between paragraphs", "One.\n\n<!-- c -->\n\nTwo.", "One.\n\nTwo."],
        ["before a blank line", "One.\n<!-- c -->\n\nTwo.", "One.\n\nTwo."],
        ["after a blank line", "One.\n\n<!-- c -->\nTwo.", "One.\n\nTwo."],
        ["between two lines", "One.\n<!-- c -->\nTwo.", "One.\nTwo."],
        ["twice between paragraphs", "One.\n\n<!-- a -->\n\n<!-- b -->\n\nTwo.", "One.\n\nTwo."],
    ])("leaves no extra blank line for a comment %s", (_, text, expected) => {
        expect(effectsOf(`**Effect:** ${text}`)).toEqual([{name: "Effect", effect: expected}]);
    });

    it("makes no effect of a comment standing between components", () => {
        expect(effectsOf("**Power Roll + 2:**", "<!-- a -->", "- **≤11:** a", "<!-- b -->", "**Effect:** b")).toEqual([
            {roll: "Power Roll + 2", tier1: "a"},
            {name: "Effect", effect: "b"},
        ]);
    });

    it.each([
        "1–5 Ferocity", "1-5 Ferocity", "Spend 1–5 Ferocity", "Spend 1-5 Ferocity",
    ])("reads '%s' as a cost", cost => {
        expect(effectsOf(`**${cost}:** You roar.`)).toEqual([{cost, effect: "You roar."}]);
    });

    it("ends the trigger text at a blank line", () => {
        const dto = read("**Trigger:** A creature moves.\nOr it stands.", "You react.");

        expect(dto.trigger).toBe("A creature moves.\nOr it stands.");
        expect(dto.effects).toEqual([{effect: "You react."}]);
    });

    it("reads a second Trigger as an effect named Trigger", () => {
        const dto = read("**Trigger:** A creature moves.", "**Trigger:** A creature falls.");

        expect(dto.trigger).toBe("A creature moves.");
        expect(dto.effects).toEqual([{name: "Trigger", effect: "A creature falls."}]);
    });

    it("writes the same bytes after reading paragraphs, bullets and a nested feature", () => {
        const text = "One.\n\n- **Fire:** two\n- three\n\nFour.";
        const md = writer.write(new Feature({
            feature_type: FeatureType.Trait, name: "Throw Fit",
            effects: [
                new Effect({name: "Effect", effect: text}),
                new Effect({features: [new Feature({
                    feature_type: FeatureType.Trait, name: "Kick", icon: "⭐️", effects: [new Effect({effect: text})],
                })]}),
            ],
        }));

        expect(writer.write(reader.read(md))).toBe(md);
    });
});

describe("MarkdownFeatureReader links", () => {
    const reader = new MarkdownFeatureReader();
    const link = "[Stamina](scc.v1:mcdm.heroes.v1/rule.health/stamina)";

    it("does not read a link target as the cost of a title or an effect", () => {
        const dto = reader.read(`**Pooled ${link}**\n\n**${link}:** Shared.`).toDTO();

        expect(dto.name).toBe(`Pooled ${link}`);
        expect(dto.cost).toBeUndefined();
        expect(dto.effects).toEqual([{name: link, effect: "Shared."}]);
    });

    it("reads the cost after a name that holds a link", () => {
        const dto = reader.read(`**Pooled ${link} (2 Essence)**\n\n**${link} (1 Essence):** Shared.`).toDTO();

        expect(dto.name).toBe(`Pooled ${link}`);
        expect(dto.cost).toBe("2 Essence");
        expect(dto.effects).toEqual([{name: link, cost: "1 Essence", effect: "Shared."}]);
    });
});

describe("MarkdownFeatureReader tier and name edges", () => {
    const reader = new MarkdownFeatureReader();
    const read = (...blocks: string[]) => reader.read(["**Throw Fit**", ...blocks].join("\n\n")).toDTO();
    const effectsOf = (...blocks: string[]) => read(...blocks).effects;

    it.each([
        ["without a comment", []],
        ["with a comment", ["<!-- note -->"]],
    ])("starts a new effect for a repeated tier %s between", (_, between) => {
        expect(effectsOf("- **≤11:** a", ...between, "- **≤11:** b")).toEqual([{tier1: "a"}, {tier1: "b"}]);
    });

    it("reads tier labels written with an en dash", () => {
        expect(effectsOf("**Power Roll + 2:**", "- **≤11:** a\n- **12–16:** b\n- **17+:** c\n- **19–20:** d")).toEqual([
            {roll: "Power Roll + 2", tier1: "a", tier2: "b", tier3: "c", crit: "d"},
        ]);
    });

    it("reads a Natural 19-20 tier as the crit", () => {
        expect(effectsOf("**Power Roll + 2:**", "- **17+:** c\n- **Natural 19-20:** d")).toEqual([
            {roll: "Power Roll + 2", tier3: "c", crit: "d"},
        ]);
    });

    it("keeps a bullet that names a tier only outside its bold label", () => {
        expect(effectsOf("**Effect:** Pick one:\n- **Fire** 17+: b")).toEqual([
            {name: "Effect", effect: "Pick one:\n- **Fire** 17+: b"},
        ]);
    });

    it.each(["1-10", "2-12", "1–10"])("reads the digits-only range '%s' as a name", name => {
        expect(effectsOf(`**${name}:** t`)).toEqual([{name, effect: "t"}]);
    });

    it.each([
        "[A](http://h/a_(b))", "Eat (2 [A](url))", "[A](url) tail", "Eat (1 X) more",
    ])("keeps the whole of the effect name '%s'", name => {
        expect(effectsOf(`**${name}:** t`)).toEqual([{name, effect: "t"}]);
    });

    it("reads trigger text that follows a blank line", () => {
        const dto = read("**Trigger:**", "A creature moves.");

        expect(dto.trigger).toBe("A creature moves.");
        expect(dto.effects).toEqual([]);
    });
});

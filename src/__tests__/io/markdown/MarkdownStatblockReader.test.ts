import { describe, it, expect, jest, afterEach } from "@jest/globals";
import fs from "fs";
import path from "path";
import { MarkdownStatblockReader } from "../../../io/markdown/MarkdownStatblockReader";
import { MarkdownStatblockWriter } from "../../../io/markdown/MarkdownStatblockWriter";
import { Statblock } from "../../../model";

// Builds a minimal but valid 5-column statblock whose organization/role cell
// (formerly "Roles") is `rolesCell`, so the reader's organization-vs-role split
// can be exercised in isolation.
function statblockWith(rolesCell: string): string {
    return [
        "###### TEST CREATURE",
        "",
        `| Goblin, Humanoid | - | Level 1 | ${rolesCell} | EV 3 |`,
        "|:---:|:---:|:---:|:---:|:---:|",
        "| **1S**<br>Size | **6**<br>Speed | **15**<br>Stamina | **0**<br>Stability | **1**<br>Free Strike |",
        "| **-**<br>Immunity | **climb**<br>Movement | - | **-**<br>With Captain | **-**<br>Weakness |",
        "| **-2**<br>Might | **+2**<br>Agility | **+0**<br>Reason | **+0**<br>Intuition | **-1**<br>Presence |",
        "",
    ].join("\n");
}

describe("MarkdownStatblockReader", () => {
    const reader = new MarkdownStatblockReader();
    const inputsDir = path.join(__dirname, "..", "..", "data", "statblock", "sc-md");
    const outputsDir = path.join(__dirname, "..", "..", "data", "statblock", "dto-json");

    if (!fs.existsSync(inputsDir)) {
        console.warn(`Skipping MarkdownStatblockReader tests: input directory not found at ${inputsDir}`);
        return;
    }

    if (!fs.existsSync(outputsDir)) {
        console.warn(`Skipping MarkdownStatblockReader tests: output directory not found at ${outputsDir}`);
        return;
    }

    const mdFiles = fs.readdirSync(inputsDir).filter(file => file.endsWith(".md"));
    const jsonFiles = fs.readdirSync(outputsDir).filter(file => file.endsWith(".json"));
    const testFiles = mdFiles.filter(file => jsonFiles.includes(file.replace('.md', '.json')));

    testFiles.forEach(file => {
        it(`should correctly read ${file} (validated wth json)`, () => {
            const inputPath = path.join(inputsDir, file);
            const outputPath = path.join(outputsDir, file.replace(".md", ".json"));

            const inputText = fs.readFileSync(inputPath, "utf-8");
            const expectedOutput = JSON.parse(fs.readFileSync(outputPath, "utf-8"));

            const result = reader.read(inputText).toDTO();

            expect(result).toEqual(expectedOutput);
        });
    });

    describe("CRLF input", () => {
        const body = statblockWith("HORDE, HARRIER") + "\n> **Kick**\n>\n> A kick.\n";

        it.each([
            ["without", body],
            ["with", `---\nitem_name: Test Creature\n---\n\n${body}`],
        ])("reads the same as LF input %s frontmatter", (_, lf) => {
            const dto = reader.read(lf.replace(/\n/g, "\r\n")).toDTO();
            expect(dto).toStrictEqual(reader.read(lf).toDTO());
            expect(dto.name).toBe("TEST CREATURE");
            expect(dto.ev).toBe("3");
        });
    });

    describe("free strike", () => {
        const withFreeStrike = (cell: string) =>
            statblockWith("HORDE, HARRIER").replace("**1**<br>Free Strike", `**${cell}**<br>Free Strike`);

        it("keeps an integer free strike numeric", () => {
            expect(reader.read(withFreeStrike("2")).toDTO().free_strike).toBe(2);
        });

        it("keeps a formula free strike such as a companion's '1 + M' as text", () => {
            expect(reader.read(withFreeStrike("1 + M")).toDTO().free_strike).toBe("1 + M");
        });
    });

    describe("companion round trip (skills + text free strike)", () => {
        const companion = () => new Statblock({
            name: "Panther", level: 1, role: "", organization: "Companion", keywords: ["Animal", "Companion"],
            ev: "", stamina: "= yours", speed: 7, movement: "Climb", size: "1M", stability: 1,
            freeStrike: "1 + M", skills: ["Sneak", "Hide"],
        });

        it("writes a Skills cell and reads it back with the text free strike", () => {
            const md = new MarkdownStatblockWriter().write(companion());
            expect(md).toContain("**Sneak, Hide**<br>Skills");
            const back = reader.read(md).toDTO();
            expect(back.skills).toEqual(["Sneak", "Hide"]);
            expect(back.free_strike).toBe("1 + M");
            expect(back.stamina).toBe("= yours");
        });

        it("writes no Skills cell when there are none", () => {
            const sb = companion();
            sb.skills = undefined;
            const md = new MarkdownStatblockWriter().write(sb);
            expect(md).not.toContain("Skills");
            expect(reader.read(md).toDTO().skills).toBeUndefined();
        });
    });

    describe("escaped pipes", () => {
        const roundTrip = (fields: Partial<Statblock>) => {
            const statblock = new Statblock({
                name: "Test Creature", level: 1, organization: "Minion", role: "Harrier", keywords: ["Humanoid"],
                ev: "3", stamina: "15", speed: 5, movement: "Climb", size: "1M", stability: 2,
                freeStrike: 4, ...fields,
            });
            return reader.read(new MarkdownStatblockWriter().write(statblock)).toDTO();
        };

        it.each(["5 | 5", "5 | 5 | 5"])("round trips stamina '%s' without losing its neighbours", stamina => {
            const back = roundTrip({stamina});
            expect(back.stamina).toBe(stamina);
            expect(back.stability).toBe(2);
            expect(back.free_strike).toBe(4);
        });

        it("round trips a pipe in another cell (with_captain)", () => {
            const back = roundTrip({withCaptain: "+1 damage | +2 speed", weaknesses: ["Fire 5"]});
            expect(back.with_captain).toBe("+1 damage | +2 speed");
            expect(back.weaknesses).toEqual(["Fire 5"]);
            expect(back.movement).toBe("Climb");
        });

        it("reads a published-style escaped stamina cell", () => {
            const md = statblockWith("MINION, HARRIER").replace("**15**<br>Stamina", "**5 \\| 5**<br>Stamina");
            const dto = reader.read(md).toDTO();
            expect(dto.stamina).toBe("5 | 5");
            expect(dto.free_strike).toBe(1);
        });

        it("keeps an escaped pipe that ends a row with no closing pipe", () => {
            const md = statblockWith("HORDE, HARRIER").replace("| EV 3 |", "| EV 3 \\|");
            expect(reader.read(md).toDTO().ev).toBe("3 |");
        });

        it("round trips a pipe in a header cell and a lone backslash", () => {
            const back = roundTrip({ev: "3 | 4", withCaptain: "a\\b"});
            expect(back.ev).toBe("3 | 4");
            expect(back.with_captain).toBe("a\\b");
        });
    });

    describe("EV", () => {
        const withEv = (cell: string) => statblockWith("HORDE, HARRIER").replace("| EV 3 |", `| ${cell} |`);

        it("round trips an empty EV", () => {
            const statblock = new Statblock({
                name: "Test Creature", level: 1, organization: "Minion", role: "", keywords: ["Humanoid"],
                ev: "", stamina: "15", speed: 5, movement: "Climb", size: "1M", stability: 0, freeStrike: 1,
            });
            expect(reader.read(new MarkdownStatblockWriter().write(statblock)).toDTO().ev).toBe("");
        });

        it.each(["", "-"])("leaves ev unset for a '%s' cell", cell => {
            expect(reader.read(withEv(cell)).toDTO().ev).toBeUndefined();
        });

        it.each([["EV 3", "3"], ["EV -", "-"], ["EV 3 for four minions", "3 for four minions"]])(
            "reads '%s' as '%s'", (cell, ev) => {
                expect(reader.read(withEv(cell)).toDTO().ev).toBe(ev);
            });
    });

    describe("organization / role split", () => {
        afterEach(() => { jest.restoreAllMocks(); });

        it("splits a two-token cell into a single organization and a single role", () => {
            const dto = reader.read(statblockWith("HORDE, HARRIER")).toDTO();
            expect(dto.organization).toBe("HORDE");
            expect(dto.role).toBe("HARRIER");
        });

        it("treats an organization-only cell (e.g. Solo) as the organization with an empty role", () => {
            const dto = reader.read(statblockWith("SOLO")).toDTO();
            expect(dto.organization).toBe("SOLO");
            expect(dto.role).toBe("");
        });

        it("leaves both empty for a '-' cell", () => {
            const dto = reader.read(statblockWith("-")).toDTO();
            expect(dto.organization).toBe("");
            expect(dto.role).toBe("");
        });

        it("warns and keeps the last role when a cell has multiple non-organization tokens", () => {
            const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
            const dto = reader.read(statblockWith("HORDE, HARRIER, AMBUSHER")).toDTO();
            expect(dto.organization).toBe("HORDE");
            expect(dto.role).toBe("AMBUSHER"); // last non-org token wins (unchanged behavior)
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("multiple");
            expect(warn.mock.calls[0][0]).toContain("HARRIER");
        });

        it("does not warn for a well-formed single-role cell", () => {
            const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
            reader.read(statblockWith("HORDE, HARRIER")).toDTO();
            expect(warn).not.toHaveBeenCalled();
        });

        it("warns when a cell has two tokens that are not organizations", () => {
            const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
            const dto = reader.read(statblockWith("Harrier, Ambusher")).toDTO();
            expect(dto.organization).toBe("");
            expect(dto.role).toBe("Ambusher");
            expect(warn).toHaveBeenCalledTimes(1);
        });
    });

    describe("organization / role round trip", () => {
        afterEach(() => { jest.restoreAllMocks(); });

        const roundTrip = (organization: string, role: string) => {
            const statblock = new Statblock({
                name: "Test Creature", level: 1, organization, role, keywords: ["Humanoid"],
                ev: "3", stamina: "15", speed: 5, movement: "Climb", size: "1M", stability: 0,
                freeStrike: 1,
            });
            return reader.read(new MarkdownStatblockWriter().write(statblock)).toDTO();
        };

        // Every organization the unified data emits.
        const organizations = [
            "Champion", "Companion", "Elite", "Horde", "Leader", "Minion", "Platoon", "Retainer", "Solo",
        ];
        const cases = organizations.flatMap(organization => [[organization, "Harrier"], [organization, ""]]);

        it.each([...cases, ["", "Harrier"]])("keeps organization '%s' and role '%s'", (organization, role) => {
            const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
            const back = roundTrip(organization, role);
            expect(back.organization).toBe(organization);
            expect(back.role).toBe(role);
            expect(warn).not.toHaveBeenCalled();
        });
    });
});
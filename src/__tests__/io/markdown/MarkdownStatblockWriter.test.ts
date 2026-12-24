import { describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { MarkdownStatblockWriter } from "../../../io/markdown/MarkdownStatblockWriter";
import { Statblock } from "../../../model";

describe("MarkdownStatblockWriter", () => {
    const writer = new MarkdownStatblockWriter();
    const inputsDir = path.join(__dirname, "..", "..", "data", "statblock", "dto-json");
    const outputsDir = path.join(__dirname, "..", "..", "data", "statblock", "sc-md");

    const jsonFiles = fs.readdirSync(inputsDir).filter(file => file.endsWith(".json"));
    const mdFiles = fs.readdirSync(outputsDir).filter(file => file.endsWith(".md"));
    const testFiles = jsonFiles.filter(file => mdFiles.includes(file.replace('.json', '.md')));

    testFiles.forEach(file => {
        it(`should correctly write ${file}`, () => {
            const inputPath = path.join(inputsDir, file);
            const outputPath = path.join(outputsDir, file.replace(".json", ".md"));

            const inputText = fs.readFileSync(inputPath, "utf-8");
            const expectedOutput = fs.readFileSync(outputPath, "utf-8");

            const statblock = Statblock.fromDTO(JSON.parse(inputText));
            const result = writer.write(statblock);

            expect(result.trim()).toEqual(expectedOutput.trim());
        });
    });

    it("escapes pipes in table cells and keeps the source columns aligned", () => {
        const statblock = new Statblock({
            name: "Test Creature", level: 1, organization: "Minion", role: "Harrier", keywords: ["Humanoid"],
            ev: "3", stamina: "5 | 5", speed: 5, movement: "Climb", size: "1M", stability: 0, freeStrike: 1,
        });

        expect(writer.write(statblock)).toEqual([
            "###### Test Creature",
            "",
            "|     Humanoid      |           -           |        Level 1        |    Minion, Harrier    |         EV 3         |",
            "|:-----------------:|:---------------------:|:---------------------:|:---------------------:|:--------------------:|",
            "|  **1M**<br>Size   |    **5**<br>Speed     | **5 \\| 5**<br>Stamina |  **0**<br>Stability   | **1**<br>Free Strike |",
            "| **-**<br>Immunity | **Climb**<br>Movement |           -           | **-**<br>With Captain |  **-**<br>Weakness   |",
            "|  **+0**<br>Might  |   **+0**<br>Agility   |   **+0**<br>Reason    |  **+0**<br>Intuition  |  **+0**<br>Presence  |",
        ].join("\n"));
    });
});

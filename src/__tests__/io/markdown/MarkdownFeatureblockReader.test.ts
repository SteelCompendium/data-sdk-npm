import { describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { MarkdownFeatureblockReader } from "../../../io/markdown/MarkdownFeatureblockReader";

describe("MarkdownFeatureblockReader", () => {
    const reader = new MarkdownFeatureblockReader();
    const inputsDir = path.join(__dirname, "..", "..", "data", "featureblock", "sc-md");
    const outputsDir = path.join(__dirname, "..", "..", "data", "featureblock", "dto-json");

    const mdFiles = fs.readdirSync(inputsDir).filter(file => file.endsWith(".md"));
    const jsonFiles = fs.readdirSync(outputsDir).filter(file => file.endsWith(".json"));
    const testFiles = mdFiles.filter(file => jsonFiles.includes(file.replace('.md', '.json')));

    it.each([
        ["without", ""],
        ["with", "---\nitem_name: Beehive\n---\n\n"],
    ])("reads CRLF input the same as LF input %s frontmatter", (_, frontmatter) => {
        const lf = frontmatter + [
            "###### Angry Beehive (Level 2 Hazard Hexer)", "",
            "A hive full of bees.", "They are angry.", "",
            "- **EV:** 2", "- **Stamina:** 3", "",
            "<!-- -->", "> ⭐️ **Deactivate**", "> ", "> Line one.", "> Line two.", "",
        ].join("\n");

        const dto = reader.read(lf.replace(/\n/g, "\r\n")).toDTO();

        expect(dto).toStrictEqual(reader.read(lf).toDTO());
        expect(dto.flavor).toBe("A hive full of bees.\nThey are angry.");
    });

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
import * as fs from 'fs';
import * as path from 'path';
import { SteelCompendiumIdentifier, SteelCompendiumFormat, Featureblock, Feature, Statblock } from '../..';

describe('SteelCompendiumIdentifier', () => {
    const dataDir = path.join(__dirname, '../../__tests__/data');

    const getTestFiles = (dir: string): string[] => {
        let files: string[] = [];
        const items = fs.readdirSync(dir);
        for (const item of items) {
            const fullPath = path.join(dir, item);
            const stat = fs.statSync(fullPath);
            if (stat.isDirectory()) {
                files = files.concat(getTestFiles(fullPath));
            } else {
                files.push(fullPath);
            }
        }
        return files;
    };

    const getExpectedFormat = (filePath: string): SteelCompendiumFormat => {
        if (filePath.includes('dto-json')) {
            return SteelCompendiumFormat.Json;
        }
        if (filePath.includes('dto-yaml')) {
            return SteelCompendiumFormat.Yaml;
        }
        if (filePath.includes('sc-md')) {
            return SteelCompendiumFormat.Markdown;
        }
        return SteelCompendiumFormat.Unknown;
    };

    const getExpectedModel = (filePath: string): typeof Feature | typeof Featureblock | typeof Statblock | null => {
        if (filePath.includes('featureblock')) {
            return Featureblock;
        }
        if (filePath.includes('feature')) {
            return Feature;
        }
        if (filePath.includes('statblock')) {
            return Statblock;
        }
        return null;
    };

    const allFiles = getTestFiles(dataDir);

    allFiles.forEach(file => {
        // Relative to dataDir: the checkout's own path may contain "feature" or "statblock"
        const relativePath = path.relative(dataDir, file);
        const expectedFormat = getExpectedFormat(relativePath);
        if (expectedFormat === SteelCompendiumFormat.Unknown) {
            return;
        }
        const expectedModel = getExpectedModel(relativePath);
        if (expectedModel === null) {
            return;
        }

        it(`should identify ${path.relative(dataDir, file)} as ${expectedFormat} and model ${expectedModel.name}`, () => {
            const content = fs.readFileSync(file, 'utf-8');
            const result = SteelCompendiumIdentifier.identify(content);
            expect(result.format).toBe(expectedFormat);
            expect(result.model).toBe(expectedModel);
        });
    });

    it.each([
        [SteelCompendiumFormat.Json, '{"name": "Dart Trap", "type": "dynamic-terrain", "features": []}'],
        [SteelCompendiumFormat.Yaml, 'name: Dart Trap\ntype: dynamic-terrain\nfeatures: []\n'],
    ])('should identify %s dynamic terrain as a Featureblock', (format, content) => {
        const result = SteelCompendiumIdentifier.identify(content);
        expect(result.format).toBe(format);
        expect(result.model).toBe(Featureblock);
        expect((result.getReader().read(content) as Featureblock).type).toBe('dynamic-terrain');
    });

    it('should return Unknown for an unidentifiable format', () => {
        const content = 'this is not a valid format';
        const result = SteelCompendiumIdentifier.identify(content);
        expect(result.format).toBe(SteelCompendiumFormat.Unknown);
        expect(result.model).toBeNull();
    });
}); 
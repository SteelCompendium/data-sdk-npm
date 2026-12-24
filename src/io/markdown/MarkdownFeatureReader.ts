import {Effect, Feature, FeatureType} from "../../model";
import {IDataReader} from "../IDataReader";
import * as yaml from 'js-yaml';

// The closed set of ability types; a title's trailing `(…)` holding anything else is a cost.
const ABILITY_TYPES = new Set([
    'signature', 'signature ability', 'heroic', 'heroic ability', 'triggered', 'free-strike', 'free strike',
]);

/**
 * Reads the sc-md format that MarkdownFeatureWriter produces.
 *
 * Title: a trailing `(…)` is the ability type when it is Signature, Signature Ability, Heroic,
 * Heroic Ability, Triggered or Free-strike (or Free Strike), in any case, and otherwise the
 * cost. In `Name (cost) (type)` both are read.
 *
 * The format cannot represent some things: text followed by a roll reads as two effects, an
 * unnamed effect right after effect text, named or not, reads as part of it, and an icon the
 * writer supplied by default is read back as set.
 */
export class MarkdownFeatureReader implements IDataReader<Feature> {
    public constructor() {
    }

    read(content: string): Feature {
        let lines = content.replace(/\r\n/g, '\n').split('\n');
        const partial: Partial<Feature> = {};

        // Find the end of the frontmatter
        let frontmatterEndIndex = -1;
        if (lines[0].trim() === '---') {
            frontmatterEndIndex = lines.slice(1).findIndex(line => line.trim() === '---');
            if (frontmatterEndIndex !== -1) {
                const frontmatterLines = lines.slice(1, frontmatterEndIndex + 1).join('\n');
                try {
                    partial.metadata = yaml.load(frontmatterLines) as Record<string, any>;
                } catch (e) {
                    console.error("Error parsing frontmatter:", e);
                }

                // The index is in the sliced array, so we add 1 to get the index in the original array
                // and another 1 to get the line after the '---'
                lines = lines.slice(frontmatterEndIndex + 2);
            }
        }

        // If the entire input is nested in a blockquote, strip the (first layer of) blockquote
        if (lines[0].trim().startsWith('> ')) {
            lines = lines.map(l => l.replace(/^\s*>\s?/, ''));
        }

        // Only keep non-empty lines or empty lines where the next line starts a blockquote
        lines = lines.filter((line, i, arr) => {
            const notEmpty = line.trim() !== "";
            const nextStartsBlockquote = arr[i + 1]?.startsWith(">") ?? false;
            return notEmpty || nextStartsBlockquote;
        });

        // TODO - this might be the cause for needing the extra newline in the unnamed effect case
        // lines = lines.filter(line => line.trim() !== '');
        let i = 0;

        // Title, icon, and Cost
        const titleLine = lines[i];
        const parsed = this.parseTitleLine(titleLine);
        if (parsed.icon) partial.icon = parsed.icon;
        if (parsed.name) partial.name = parsed.name;
        if (parsed.cost) partial.cost = parsed.cost;
        if (parsed.ability_type) partial.ability_type = parsed.ability_type;

        // Only increment the line if there is a title line
        if (parsed.icon || partial.name || parsed.cost) {
            i++
        }

        // Flavor Text
        if (i < lines.length && lines[i].startsWith('*') && !lines[i].startsWith('**')) {
            partial.flavor = lines[i++].replace(/\*/g, '');
        }

        // Table
        partial.feature_type = FeatureType.Trait;
        if (i < lines.length && lines[i].includes('|')) {
            const [keywords, usage] = this.splitTableRow(lines[i++]);
            i++; // Skip separator
            const [distanceCell, targetCell]: string[] = lines[i]?.includes('|') ? this.splitTableRow(lines[i++]) : [];
            const distance = distanceCell?.replace('📏', '').trim();
            const target = targetCell?.replace('🎯', '').trim();
            // An empty cell leaves its field unset
            if (keywords) partial.keywords = keywords.split(', ').map(k => k.trim());
            if (usage) partial.usage = usage;
            if (distance) partial.distance = distance;
            if (target) partial.target = target;
            partial.feature_type = FeatureType.Ability;
        }

        this.parseEffects(i, lines, [], partial);
        return new Feature(partial);
    }

    // Strips only the outer pipes before splitting, so that empty cells keep their column
    private splitTableRow(line: string): string[] {
        return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.replace(/\*/g, '').trim());
    }

    private parseEffects(lineIdx: number, lines: string[], effects: Effect[], feature: Partial<Feature>) {
        let partial: Partial<Effect> = {};
        while (lineIdx < lines.length) {
            // Special case for **Trigger:**
            if (lines[lineIdx].startsWith('**Trigger:**')) {
                let triggerText = lines[lineIdx].substring('**Trigger:**'.length).trim();
                lineIdx++;
                const __ret = this.readUntilNextEffectComponent(lineIdx, lines, triggerText);
                lineIdx = __ret.lineIdx;
                feature.trigger = __ret.effect;
                continue;
            }

            // Check if we need to start a new effect
            if (Object.keys(partial).length !== 0) {
                // Start a new effect if:
                // - the line starts with a new effect component (is bold: power roll, effect name, etc) OR
                // - the line isnt a known continuation (tier, nested feature, empty line between nested features, etc),
                //   i.e. it is text following an effect, roll, tiers or nested features
                if (lines[lineIdx].startsWith('**') ||
                    (!(partial.features ? lines[lineIdx] : lines[lineIdx].trim()).startsWith('- **') && !lines[lineIdx].startsWith('> ') && !lines[lineIdx].startsWith('<!-- -->') && lines[lineIdx].trim() !== '')) {
                    effects.push(new Effect(partial));
                    partial = {};
                }
            }

            lineIdx = this.parseEffectSubblock(lineIdx, lines, partial)
        }

        // Close out our last non-empty partial
        if (Object.keys(partial).length !== 0) {
            effects.push(new Effect(partial));
        }
        feature.effects = effects;
    }

    private parseEffectSubblock(lineIdx: number, lines: string[], currentEffect: Partial<Effect>): number {
        const line = lines[lineIdx];

        if (lines[lineIdx].startsWith('<!-- -->')){
            lineIdx++;
            return lineIdx;
        }

        // Roll
        if (line.startsWith('**') && line.endsWith(':**')) {
            if (line.includes("Power Roll") || line.includes("2d10")) {
                // Drop the `**` and the closing colon only: a link inside the roll has its own
                currentEffect.roll = line.slice(2, -3).replace(/\*\*/g, '').trim()
                lineIdx++;
                return lineIdx;
            }
        }

        // Named Effect (e.g., **Effect:**, **Persistent:**, **Effect (1 Malice):**)
        const effectMatch = line.match(/^\*\*(.+?):?\*\* (.*)/);
        if (effectMatch) {
            const nameAndCost = effectMatch[1];
            let effect = effectMatch[2];
            lineIdx++;
            const __ret = this.readUntilNextEffectComponent(lineIdx, lines, effect);
            lineIdx = __ret.lineIdx;
            currentEffect.effect = __ret.effect;
            this.parseNameAndCost(nameAndCost.trim(), currentEffect);
            return lineIdx;
        }

        // Power Roll Tiers
        let hasTiers = this.peekToCheckForTiers(lineIdx, lines);
        if (hasTiers) {
            return this.parseTiers(lineIdx, lines, currentEffect);
        }

        // Nested Feature
        if (line.startsWith('> ')) {
            const block: string[] = [];
            while (lineIdx < lines.length && lines[lineIdx].startsWith('>')) {
                block.push(lines[lineIdx].replace(/^\s*>\s?/, ''));
                lineIdx++;
            }
            let feature = this.read(block.join('\n').trim());
            feature.feature_type = feature.isTrait() ? FeatureType.Trait : FeatureType.Ability;
            if (!currentEffect.features) {
                currentEffect.features = [];
            }
            currentEffect.features.push(feature);
            return lineIdx;
        }

        // If we've reached here and the line is not empty, it must be an effect without a name/cost
        if (line.trim()) {
            lineIdx++;
            // im not sure I fully understand why this one needs en extra newline, so im calling it out
            const __ret = this.readUntilNextEffectComponent(lineIdx, lines, line + '\n');
            lineIdx = __ret.lineIdx;
            currentEffect.effect = __ret.effect;
            return lineIdx;
        }

        // Empty line (likely between nested feature quoteblocks)
        if (lines[lineIdx].trim() === '') {
            lineIdx++;
            return lineIdx;
        }

        console.warn("Unexpected line in effect block, skipping:", line);
        lineIdx++;
        return lineIdx;
    }

    // Continues reading lines until the next effect component (effect name, power roll, tier, nested feature, etc)
    // Returns the line index and the effect text
    private readUntilNextEffectComponent(lineIdx: number, lines: string[], effect: string) {
        while (lineIdx < lines.length && !this.lineStartsNewEffectComponent(lines[lineIdx])) {
            effect += '\n' + lines[lineIdx];
            lineIdx++;
        }
        effect = effect.replace(/^\s*<!--.*?-->\s*$/gm, "").trim();
        return {lineIdx, effect};
    }

    // returns true if given line starts a new effect component (effect name, power roll, tier, nested feature, etc)
    private lineStartsNewEffectComponent(line: string): boolean {
        return line.startsWith('**') || line.startsWith('- **') || line.startsWith('> ');
    }

    private parseNameAndCost(nameAndCost: string, currEffect: Partial<Effect>) {
        // Just cost (ex: `1+ Piety`)
        if (nameAndCost.match(/^\d+\+*\s*\w+/) || nameAndCost.match(/^Spend \d+\+*\s*\w+/)) {
            currEffect.cost = nameAndCost;
            return;
        }

        // Name and cost (ex: `Eat (1 Piety)`)
        const nameWithCost = nameAndCost.match(/^(.*)\s*\((.*)\)/);
        if (nameWithCost) {
            currEffect.name = nameWithCost[1].trim();
            currEffect.cost = nameWithCost[2].trim();
            return;
        }

        // Just name (ex: `Eat`)
        currEffect.name = nameAndCost;
        return;
    }

    // Parse a single line into { icon?, name, cost? }
    private parseTitleLine(raw: string) {
        // If the line looks like an effect or ability table, there is no title
        if (raw.startsWith('|') || raw.match(/^\*\*\w:\*\*/u)) {
            return {icon: undefined, name: undefined, cost: undefined};
        }

        // 1) Trim and strip leading markdown header hashes
        let s = raw.trim().replace(/^#{1,9}\s*/, "");

        // 2) Optional leading icon token (e.g., 📏) before the title/bold
        //    We treat any leading run of non-word, non-space, non-#/* chars as an "icon"
        let icon = "";
        const iconMatch = s.match(/^([^\w\s#*][^\w\s#*]*)\s+/u);
        if (iconMatch) {
            icon = iconMatch[1].trim();
            s = s.slice(iconMatch[0].length);
        }

        // 3) If the whole remainder is **bold**, unwrap it
        const boldMatch = s.match(/^\*\*(.+?)\*\*$/);
        if (boldMatch) s = boldMatch[1];

        // 4) Split into name + optional trailing (cost) and (ability type), in that order
        const trailingGroup = /^(.*?)\s*\(([^()]+)\)$/;
        let name = s.trim();
        let cost: string | undefined;
        let ability_type: string | undefined;

        let group = name.match(trailingGroup);
        if (group && ABILITY_TYPES.has(group[2].trim().toLowerCase())) {
            name = group[1].trim();
            ability_type = group[2].trim();
            group = name.match(trailingGroup);
        }
        if (group) {
            name = group[1].trim();
            cost = group[2].trim();
        }

        return {
            icon: icon || undefined,
            name,
            cost: cost || undefined,
            ability_type: ability_type || undefined
        };
    }

    private parseTiers(i: number, lines: string[], effect: Partial<Effect>) {
        while (i < lines.length && (lines[i].trim().startsWith('- **') || lines[i].trim() === '')) {
            const tierLine = lines[i].trim();
            if (tierLine === '') {
                i++;
                continue;
            }
            const separatorIndex = tierLine.indexOf(':');
            const tier = tierLine.substring(0, separatorIndex);
            const description = tierLine.substring(separatorIndex + 1).replace(/^\*\*\s*/, "").trim();
            if (tier.includes('≤11')) effect.tier1 = description.trim();
            else if (tier.includes('12-16')) effect.tier2 = description.trim();
            else if (tier.includes('17+')) effect.tier3 = description.trim();
            else if (tier.includes('19-20')) effect.crit = description.trim();
            i++;
        }
        return i;
    }

    private peekToCheckForTiers(i: number, lines: string[]) {
        // Peek ahead to see if there are roll tiers
        if (i < lines.length) {
            const line = lines[i].trim();
            if (line.startsWith('- **') && line.includes(':')) {
                return true
            }
        }
        return false;
    }
}
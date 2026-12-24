import {Effect, Feature, FeatureType} from "../../model";
import {IDataReader} from "../IDataReader";
import * as yaml from 'js-yaml';

// The closed set of ability types; a title's trailing `(…)` holding anything else is a cost.
const ABILITY_TYPES = new Set([
    'signature', 'signature ability', 'heroic', 'heroic ability', 'triggered', 'free-strike', 'free strike',
]);

// Text ending in a markdown link: that trailing `(…)` is the link's target, not a cost
const ENDS_WITH_LINK = /\]\([^()]*\)$/;

// A line that is an HTML comment and nothing else
const COMMENT_LINE = /^\s*<!--.*?-->\s*$/;

/**
 * Reads the sc-md format that MarkdownFeatureWriter produces.
 *
 * Title: a trailing `(…)` is the ability type when it is Signature, Signature Ability, Heroic,
 * Heroic Ability, Triggered or Free-strike (or Free Strike), in any case, and otherwise the
 * cost. In `Name (cost) (type)` both are read.
 *
 * The format cannot represent some things: text followed by a roll reads as two effects, an
 * unnamed effect right after effect text, named or not, reads as part of it, and an icon the
 * writer supplied by default is read back as set. Inside effect text, a `**Label:**` paragraph
 * reads as its own effect, tier bullets as tiers and a blockquote as a nested feature. An effect
 * named Trigger reads as the feature's trigger.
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

        let i = this.skipBlankLines(0, lines);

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
        i = this.skipBlankLines(i, lines);

        // Flavor Text
        if (i < lines.length && lines[i].startsWith('*') && !lines[i].startsWith('**')) {
            partial.flavor = lines[i++].replace(/\*/g, '');
            i = this.skipBlankLines(i, lines);
        }

        // Table
        partial.feature_type = FeatureType.Trait;
        if (i < lines.length && lines[i].includes('|')) {
            const [keywords, usage] = this.splitTableRow(lines[i++]);
            i = this.skipBlankLines(i, lines) + 1; // Skip separator
            i = this.skipBlankLines(i, lines);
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

    // Skips blank lines between components, all but one right before a blockquote: that one keeps
    // a nested feature from being read as the title or a table
    private skipBlankLines(lineIdx: number, lines: string[]): number {
        while (lineIdx < lines.length && lines[lineIdx].trim() === '' && !lines[lineIdx + 1]?.startsWith('>')) {
            lineIdx++;
        }
        return lineIdx;
    }

    // Strips only the outer pipes before splitting, so that empty cells keep their column
    private splitTableRow(line: string): string[] {
        return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.replace(/\*/g, '').trim());
    }

    private parseEffects(lineIdx: number, lines: string[], effects: Effect[], feature: Partial<Feature>) {
        let partial: Partial<Effect> = {};
        while (lineIdx < lines.length) {
            // Special case for **Trigger:**; a second one is an effect named Trigger
            if (feature.trigger === undefined && lines[lineIdx].startsWith('**Trigger:**')) {
                let triggerText = lines[lineIdx].substring('**Trigger:**'.length).trim();
                lineIdx++;
                const __ret = this.readUntilNextEffectComponent(lineIdx, lines, triggerText, true);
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
                const field = this.tierField(partial.features ? lines[lineIdx] : lines[lineIdx].trim());
                if (lines[lineIdx].startsWith('**') ||
                    ((!field || partial[field] !== undefined) && !lines[lineIdx].startsWith('> ') && !this.isComment(lines[lineIdx]) && lines[lineIdx].trim() !== '')) {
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

        if (this.isComment(line)) {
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
        if (this.tierField(line.trim())) {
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
            const __ret = this.readUntilNextEffectComponent(lineIdx, lines, line);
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
    // Returns the line index and the effect text. Blank lines are part of the text unless `endsAtBlank`.
    private readUntilNextEffectComponent(lineIdx: number, lines: string[], firstLine: string, endsAtBlank = false) {
        const text = [firstLine];
        let started = firstLine !== '';
        while (lineIdx < lines.length && !this.lineStartsNewEffectComponent(lines[lineIdx])) {
            const blank = lines[lineIdx].trim() === '';
            if (endsAtBlank && blank && started) break;
            started ||= !blank;
            text.push(lines[lineIdx]);
            lineIdx++;
        }
        const effect = this.removeCommentLines(text).join('\n').trim();
        return {lineIdx, effect};
    }

    // A comment between components is skipped, not read as text
    private isComment(line: string): boolean {
        return line.startsWith('<!-- -->') || COMMENT_LINE.test(line);
    }

    // Drops comment-only lines, along with the blank lines that would double up where one stood
    private removeCommentLines(lines: string[]): string[] {
        const kept: string[] = [];
        let removed = false;
        for (const line of lines) {
            if (COMMENT_LINE.test(line)) {
                removed = true;
                continue;
            }
            if (removed && line.trim() === '' && kept[kept.length - 1]?.trim() === '') continue;
            removed = false;
            kept.push(line);
        }
        return kept;
    }

    // returns true if given line starts a new effect component (effect name, power roll, tier, nested feature, etc)
    private lineStartsNewEffectComponent(line: string): boolean {
        return line.startsWith('**') || !!this.tierField(line) || line.startsWith('> ');
    }

    // The effect field a tier line fills. A `- **` bullet is a tier only when its bold label names
    // one; any other is effect text.
    private tierField(line: string): 'tier1' | 'tier2' | 'tier3' | 'crit' | undefined {
        const label = line.match(/^- \*\*+([^:]*?)(?:\*\*|:)/)?.[1];
        if (label === undefined || !line.includes(':')) return undefined;
        if (label.includes('≤11')) return 'tier1';
        if (/12[–-]16/.test(label)) return 'tier2';
        if (label.includes('17+')) return 'tier3';
        if (/19[–-]20/.test(label)) return 'crit';
        return undefined;
    }

    private parseNameAndCost(nameAndCost: string, currEffect: Partial<Effect>) {
        // Just cost (ex: `1+ Piety`)
        // A range such as `1–5 Ferocity` (en dash or hyphen) is a cost too
        if (nameAndCost.match(/^(?:Spend )?(?:\d+\+*\s*\w+|\d+[–-]\d+\+*\s*[^\W\d])/)) {
            currEffect.cost = nameAndCost;
            return;
        }

        // Name and cost (ex: `Eat (1 Piety)`)
        const nameWithCost = nameAndCost.match(/^(.*?)\s*\(([^()]+)\)$/);
        if (nameWithCost && !ENDS_WITH_LINK.test(nameAndCost)) {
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
        if (group && !ENDS_WITH_LINK.test(name)) {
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
        while (i < lines.length) {
            const tierLine = lines[i].trim();
            const field = this.tierField(tierLine);
            if (field && effect[field] === undefined) {
                effect[field] = tierLine.substring(tierLine.indexOf(':') + 1).replace(/^\*\*\s*/, "").trim();
            } else if (tierLine !== '') {
                break;
            }
            i++;
        }
        return i;
    }
}
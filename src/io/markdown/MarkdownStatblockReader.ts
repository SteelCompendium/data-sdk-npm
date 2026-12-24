import {Feature, FeatureType, Statblock} from "../../model";
import {IDataReader} from "../IDataReader";
import {MarkdownFeatureReader} from "./MarkdownFeatureReader";

// Upper-cased organizations, used to tell the organization apart from the role in the
// header cell. Must cover every organization the unified data emits.
const ORGANIZATIONS = new Set([
    'CHAMPION', 'COMPANION', 'ELITE', 'HORDE', 'LEADER', 'MINION', 'PLATOON', 'RETAINER', 'SOLO',
]);

/**
 * Reads the sc-md format that MarkdownStatblockWriter produces. The markdown published in
 * data-unified (`en/unified/md` and the other md variants) is a different layout meant for
 * display that loses fields here, such as the name; read the `json` or `yaml` files beside it
 * instead.
 */
export class MarkdownStatblockReader implements IDataReader<Statblock> {
    private featureReader = new MarkdownFeatureReader();

    public read(content: string): Statblock {
        const partial: Partial<Statblock> & { characteristics: any } = {
            characteristics: { might: 0, agility: 0, reason: 0, intuition: 0, presence: 0 },
        };

        // Find the end of the frontmatter
        let lines = content.replace(/\r\n/g, '\n').split('\n');
        let frontmatterEndIndex = -1;
        if (lines[0].trim() === '---') {
            frontmatterEndIndex = lines.slice(1).findIndex(line => line.trim() === '---');
            if (frontmatterEndIndex !== -1) {
                const frontmatterLines = lines.slice(1, frontmatterEndIndex + 1).join('\n');
                try {
                    // partial.metadata = yaml.load(frontmatterLines) as Record<string, any>;
                } catch (e) {
                    console.error("Error parsing frontmatter:", e);
                }

                // The index is in the sliced array, so we add 1 to get the index in the original array
                // and another 1 to get the line after the '---'
                lines = lines.slice(frontmatterEndIndex + 2);
            }
        }

        content = lines.join("\n")

        // ── Split main vs. abilities (after ---)
        const sep = '\n---\n';
        const sepIdx = content.indexOf(sep);
        const mainContent      = sepIdx !== -1 ? content.substring(0, sepIdx) : content;

        const mainLines = mainContent.split('\n');

        // ── 0) Optional bold title line **NAME** before the table
        let i = 0;
        while (i < mainLines.length && mainLines[i].trim() === '') i++;
        if (i < mainLines.length) {
            const m = mainLines[i].match(/^###### (.+?)$/);
            if (m) {
                partial.name = m[1].trim();
                i++;
                while (i < mainLines.length && mainLines[i].trim() === '') i++;
            }
        }

        // ── 1) Table: gather contiguous |...| lines starting at the first table row
        const tableLines: string[] = [];
        while (i < mainLines.length && mainLines[i].trim().startsWith('|')) {
            tableLines.push(mainLines[i]);
            i++;
        }

        this.parseStatblockTable(tableLines, partial);

        // ── 2) Traits: contiguous block-quote chunks after the table
        while (i < mainLines.length && mainLines[i].trim() === '') i++;

        const features: Feature[] = [];
        while (i < mainLines.length) {
            if (/^\s*>\s?/.test(mainLines[i])) {
                const block: string[] = [];
                while (i < mainLines.length && /^\s*>\s?/.test(mainLines[i])) {
                    block.push(mainLines[i].replace(/^\s*>\s?/, ''));
                    i++;
                }
                let feature = this.featureReader.read(block.join('\n').trim());
                feature.feature_type = feature.isTrait() ? FeatureType.Trait : FeatureType.Ability;
                features.push(feature);
            } else {
                i++;
            }
        }
        partial.features = features;

        return new Statblock(partial as any);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // New 5-column table parser
    // ──────────────────────────────────────────────────────────────────────────
    private parseStatblockTable(lines: string[], partial: Partial<Statblock> & { characteristics: any }) {
        if (!lines.length) return;

        const isSep = (s: string) => {
            const inner = s.trim().replace(/^\|/, '').replace(/\|$/, '');
            return /^[\s:\-\|]+$/.test(inner);
        };
        // Splits on unescaped pipes only and turns `\|` back into `|`. Tokenized rather than
        // split with a regex lookbehind, which older iOS WebKit cannot parse.
        const splitRow = (line: string): string[] => {
            let inner = line.trim().replace(/^\|/, '');
            if (inner.endsWith('|') && !inner.endsWith('\\|')) inner = inner.slice(0, -1);

            const cells: string[] = [];
            let cell = '';
            for (const token of inner.match(/\\\||\||[^\\|]+|\\/g) ?? []) {
                if (token === '|') {
                    cells.push(cell.trim());
                    cell = '';
                } else {
                    cell += token === '\\|' ? '|' : token;
                }
            }
            // preserve empties
            cells.push(cell.trim());
            return cells;
        };

        // Expect: header row, separator, then 3 data rows
        const rows: string[][] = [];
        for (const ln of lines) {
            if (!ln.trim().startsWith('|')) break;
            rows.push(splitRow(ln));
        }
        if (rows.length < 2 || !isSep(lines[1])) {
            // Not in the expected 5-col format; bail gracefully
            return;
        }

        // Row 0 (header data row): Ancestry | Movement | Level N | Roles | EV M
        const row0 = rows[0];
        // Normalize to 5 cells
        while (row0.length < 5) row0.push('');
        const [ancestryCell, /*movementHdr*/, levelHdr, rolesHdr, evHdr] = row0;

        // Name might have been read above; keywords (formerly ancestry) can be list or '-'
        if (ancestryCell && ancestryCell !== '-') {
            partial.keywords = ancestryCell.split(',').map(s => s.trim()).filter(Boolean);
        } else {
            partial.keywords = [];
        }

        // Level N
        const mLevel = (levelHdr || '').match(/Level\s+(\d+)/i);
        if (mLevel) partial.level = parseInt(mLevel[1], 10) || 0;

        // Roles header contains "Organization, Role" or just "Organization" or '-'
        if (rolesHdr && rolesHdr !== '-') {
            const parts = rolesHdr.split(',').map(s => s.trim()).filter(Boolean);
            partial.organization = '';
            partial.role = '';
            for (const part of parts) {
                if (ORGANIZATIONS.has(part.toUpperCase())) {
                    partial.organization = part;
                } else {
                    // A statblock is expected to carry a single role. If a second
                    // non-organization token appears, the header is malformed (or an
                    // organization is missing from the known set) — keep the last and
                    // warn rather than silently dropping the earlier value.
                    if (partial.role) {
                        console.warn(
                            `MarkdownStatblockReader: role cell "${rolesHdr}" has multiple ` +
                            `non-organization tokens; keeping "${part}" and dropping "${partial.role}". ` +
                            `A statblock is expected to have exactly one role.`
                        );
                    }
                    partial.role = part;
                }
            }
        } else {
            partial.organization = '';
            partial.role = '';
        }

        // EV M; a bare "EV" is an empty value
        const mEv = (evHdr || '').match(/^EV$|EV\s+(.+)/i);
        if (mEv) partial.ev = mEv[1] ?? '';

        // Data rows start at index 2
        for (let r = 2; r < rows.length; r++) {
            const cells = rows[r];
            while (cells.length < 5) cells.push('');

            for (let c = 0; c < 5; c++) {
                const cell = cells[c];
                if (!cell) continue;

                // Expect "**value**<br>Label"
                const m = cell.match(/^\s*\*\*(.*?)\*\*\s*<br\s*\/?>\s*(.+?)\s*$/i);
                if (!m) continue;

                const valueRaw = m[1].trim();
                const label = m[2].trim().toLowerCase();

                const setList = (val: string) =>
                    val === '-' ? [] : val.split(',').map(s => s.trim()).filter(Boolean);

                switch (label) {
                    case 'size':
                        if (valueRaw) partial.size = valueRaw;
                        break;

                    case 'speed':
                        if (valueRaw && valueRaw !== '-') partial.speed = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'stamina':
                        if (valueRaw) partial.stamina = valueRaw;
                        break;

                    case 'stability':
                        if (valueRaw && valueRaw !== '-') partial.stability = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'free strike':
                        // An integer for monsters; formula text ("1 + M") for beastheart
                        // companions is kept verbatim (schema: integer | string).
                        if (valueRaw && valueRaw !== '-') {
                            partial.freeStrike = /^[+-]?\d+$/.test(valueRaw) ? parseInt(valueRaw, 10) : valueRaw;
                        }
                        break;

                    case 'immunities':
                        partial.immunities = setList(valueRaw);
                        break;
                    case 'immunity':
                        partial.immunities = setList(valueRaw);
                        break;

                    case 'movement':
                        if (valueRaw !== '-') partial.movement = valueRaw;
                        break;

                    case 'skills':
                        // Beastheart companions (centre cell of the third row); a lone '-' is none.
                        partial.skills = setList(valueRaw);
                        break;

                    case 'with captain':
                        if (valueRaw !== '-') partial.withCaptain = valueRaw;
                        break;

                    case 'weaknesses':
                        partial.weaknesses = setList(valueRaw);
                        break;
                    case 'weakness':
                        partial.weaknesses = setList(valueRaw);
                        break;

                    case 'might':
                        partial.characteristics.might = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'agility':
                        partial.characteristics.agility = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'reason':
                        partial.characteristics.reason = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'intuition':
                        partial.characteristics.intuition = parseInt(valueRaw, 10) || 0;
                        break;

                    case 'presence':
                        partial.characteristics.presence = parseInt(valueRaw, 10) || 0;
                        break;

                    default:
                        // Unknown label – ignore for forward-compat
                        break;
                }
            }
        }
    }
}

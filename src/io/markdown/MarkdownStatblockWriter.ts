import { Statblock } from "../../model/Statblock";
import { IDataWriter } from "../IDataWriter";
import { MarkdownFeatureWriter } from "./MarkdownFeatureWriter";

export class MarkdownStatblockWriter implements IDataWriter<Statblock> {
    private featureWriter = new MarkdownFeatureWriter();

    write(data: Statblock): string {
        const parts: string[] = [];

        // Create the main statblock table
        parts.push(this.createStatblockTable(data));

        // Add features
        if (data.features && data.features.length > 0) {
            parts.push(""); // Empty line for spacing
            // parts.push("---"); // Separator
            // parts.push(""); // Empty line for spacing

            for (const feature of data.features) {
                parts.push(this.featureWriter.write(feature, true));
                parts.push(""); // Empty line between features
            }
        }

        return parts.join('\n');
    }

    /**
     *  New stat-block layout
     *
     * **NAME**
     *
     * |  Ancestry  | Movement |    Level    | With Captain |     EV     |
     * |:----------:|:--------:|:-----------:|:------------:|:----------:|
     * | **Size**<br>Size      | **Speed**<br>Speed | **Stamina**<br>Stamina | **Stability**<br>Stability | **Free Strike**<br>Free Strike |
     * | **Immunities**<br>Immunities | **Movement**<br>Movement |           | **With Captain**<br>WithCaptain | **Weaknesses**<br>Weakness |
     * | **Might**<br>Might | **Agility**<br>Agility | **Reason**<br>Reason | **Intuition**<br>Intuition | **Presence**<br>Presence |
     */
    private createStatblockTable(data: Statblock): string {
        // ---- helpers (raw-width based) ----
        const rawWidth = (s: string) => [...(s ?? '')].length;   // count code points in *source*
        const padBothTo = (s: string, w: number) => {
            const cur = rawWidth(s);
            const need = Math.max(0, w - cur);
            const left = Math.floor(need / 2);
            const right = need - left;
            return ' '.repeat(left) + (s || '') + ' '.repeat(right);
        };
        const toRow = (cells: string[], widths: number[]) =>
            '| ' + cells.map((c, i) => padBothTo(c ?? '', widths[i])).join(' | ') + ' |';

        // separator must span exactly the same width between pipes as content rows
        const separator = (widths: number[]) =>
            '|' + widths.map(w => ':' + '-'.repeat(Math.max(3, w)) + ':').join('|') + '|';

        const cell = (val: string | number | undefined, label: string) =>
            `**${val ?? '-'}**<br>${label}`;

        // ---- build rows (same as before) ----
        const name = `###### ${data.name ?? 'Unnamed'}`;

        const keywords = data.keywords?.length ? data.keywords.join(', ') : '-';
        const blankDash = '-';
        const levelCell = `Level ${data.level ?? 0}`;
        const roleParts = [data.organization, data.role].filter(Boolean);
        const rolesCell = roleParts.length ? roleParts.join(', ') : '-';
        const evCell = `EV ${data.ev ?? 0}`;
        const row0 = [keywords, blankDash, levelCell, rolesCell, evCell];

        const row1 = [
            cell(data.size ?? '-', 'Size'),
            cell(data.speed ?? '-', 'Speed'),
            cell(data.stamina ?? 0, 'Stamina'),
            cell(data.stability ?? 0, 'Stability'),
            cell(data.freeStrike ?? 0, 'Free Strike'),
        ];

        const immunities = data.immunities?.length ? data.immunities.join(', ') : '-';
        const weaknesses = data.weaknesses?.length ? data.weaknesses.join(', ') : '-';
        const withCaptain = data.withCaptain ?? '-';
        const row2 = [
            cell(immunities, 'Immunity'),
            cell(data.movement ?? '-', 'Movement'),
            // centre cell: Skills (beastheart companions), blank otherwise
            data.skills?.length ? cell(data.skills.join(', '), 'Skills') : '-',
            cell(withCaptain, 'With Captain'),
            cell(weaknesses, 'Weakness'),
        ];

        const ch = data.characteristics;
        const row3 = [
            cell(this.formatCharacteristic(ch.might), 'Might'),
            cell(this.formatCharacteristic(ch.agility), 'Agility'),
            cell(this.formatCharacteristic(ch.reason), 'Reason'),
            cell(this.formatCharacteristic(ch.intuition), 'Intuition'),
            cell(this.formatCharacteristic(ch.presence), 'Presence'),
        ];

        // A literal pipe would end the cell, so escape it. This happens before the widths are
        // computed so the source columns still align.
        const allRows = [row0, row1, row2, row3].map(r => r.map(c => c.replace(/\|/g, '\\|')));

        // ---- compute *raw* widths (so pipes align in source) ----
        const widths = Array(5).fill(0);
        for (const r of allRows) r.forEach((c, i) => { widths[i] = Math.max(widths[i], rawWidth(c ?? '')); });

        // ---- output ----
        const lines = [
            name,
            '',
            toRow(allRows[0], widths),
            separator(widths),
            toRow(allRows[1], widths),
            toRow(allRows[2], widths),
            toRow(allRows[3], widths),
        ];
        return lines.join('\n');
    }

    private formatCharacteristic(value: number): string {
        if (value > 0) {
            return `+${value}`;
        } else if (value < 0) {
            return `${value}`;
        } else {
            return `+0`;
        }
    }
} 
import {SteelCompendiumDTO} from './SteelCompendiumDTO';
import {Statblock} from '../model/Statblock';
import {Feature} from '../model/Feature';

export class StatblockDTO extends SteelCompendiumDTO<Statblock> {
    type = Statblock.STATBLOCK_TYPE;

    name!: string;
    role!: string;
    organization!: string;
    keywords!: string[];
    ev!: string;
    stamina!: string;
    flavor?: string;
    cost?: string;
    speed!: number;
    movement!: string;
    size!: string;
    stability!: number;
    free_strike!: number | string;
    melee_distance?: number;
    ranged_distance?: number;
    might!: number;
    agility!: number;
    reason!: number;
    intuition!: number;
    presence!: number;
    level?: number;
    immunities?: string[];
    weaknesses?: string[];
    skills?: string[];
    with_captain?: string;
    features?: any[];
    metadata?: Record<string, any>;

    public constructor(source: Partial<StatblockDTO>) {
        super(source, Statblock.STATBLOCK_TYPE);
        this.features = source.features ?? [];
    }

    static partialFromModel(model: Statblock): Partial<StatblockDTO> {
        const data: Partial<StatblockDTO> = { type: model.modelType() }
        if (model.name !== undefined) data.name = model.name;
        if (model.level !== undefined) data.level = model.level;
        if (model.role !== undefined) data.role = model.role;
        if (model.organization !== undefined) data.organization = model.organization;
        if (model.keywords !== undefined) data.keywords = model.keywords;
        if (model.ev !== undefined) data.ev = model.ev;
        if (model.stamina !== undefined) data.stamina = model.stamina;
        if (model.flavor) data.flavor = model.flavor;
        if (model.cost) data.cost = model.cost;
        if (model.immunities !== undefined && model.immunities.length > 0) data.immunities = model.immunities;
        if (model.weaknesses !== undefined && model.weaknesses.length > 0) data.weaknesses = model.weaknesses;
        if (model.speed !== undefined) data.speed = model.speed;
        if (model.movement !== undefined) data.movement = model.movement;
        if (model.meleeDistance !== undefined) data.melee_distance = model.meleeDistance;
        if (model.rangedDistance !== undefined) data.ranged_distance = model.rangedDistance;
        if (model.size !== undefined) data.size = model.size;
        if (model.stability !== undefined) data.stability = model.stability;
        if (model.freeStrike !== undefined) data.free_strike = model.freeStrike;
        if (model.skills !== undefined && model.skills.length > 0) data.skills = model.skills;
        if (model.withCaptain !== undefined) data.with_captain = model.withCaptain;
        if (model.characteristics !== undefined) {
            if (model.characteristics.might !== undefined) data.might = model.characteristics.might;
            if (model.characteristics.agility !== undefined) data.agility = model.characteristics.agility;
            if (model.characteristics.reason !== undefined) data.reason = model.characteristics.reason;
            if (model.characteristics.intuition !== undefined) data.intuition = model.characteristics.intuition;
            if (model.characteristics.presence !== undefined) data.presence = model.characteristics.presence;
        }
        if (model.features !== undefined) data.features = model.features.map((f: Feature) => f.toDTO());
        if (model.metadata !== undefined) data.metadata = model.metadata;
        return data;
    }

    public static fromModel(model: Statblock): StatblockDTO {
        return new StatblockDTO(model.toDTO());
    }

    public toModel(): Statblock {
        return Statblock.fromDTO(this);
    }
} 
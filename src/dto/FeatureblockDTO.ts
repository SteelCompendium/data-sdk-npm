import {Featureblock} from '../model/Featureblock';
import {SteelCompendiumDTO} from './SteelCompendiumDTO';

export class FeatureblockDTO extends SteelCompendiumDTO<Featureblock> {
    featureblock_type?: string;
    name!: string;
    level?: number;
    ev?: string;
    flavor?: string;
    stamina?: string;
    size?: string;
    stats?: any[];
    features!: any[];
    metadata?: Record<string, any>;
    kind?: string;
    role?: string;
    terrain_type?: string;

    public constructor(source: Partial<FeatureblockDTO>) {
        super(source, Featureblock.normalizeType(source.type));
        this.features = source.features ?? [];
    }

    static partialFromModel(model: Featureblock): Partial<FeatureblockDTO> {
        const data: Partial<FeatureblockDTO> = { type: Featureblock.normalizeType(model.type) }
        if (model.featureblock_type !== undefined) data.featureblock_type = model.featureblock_type;
        if (model.name !== undefined) data.name = model.name;
        if (model.level !== undefined) data.level = model.level;
        if (model.ev !== undefined) data.ev = model.ev;
        if (model.flavor !== undefined) data.flavor = model.flavor;
        if (model.stamina !== undefined) data.stamina = model.stamina;
        if (model.size !== undefined) data.size = model.size;
        if (model.stats !== undefined) data.stats = model.stats;
        // A block's own features are written without type and feature_type: published data has
        // neither, featureblock.schema.json rejects both, and the reader derives feature_type.
        if (model.features !== undefined) data.features = model.features.map(f => {
            const { type, feature_type, ...feature } = f.toDTO();
            return feature;
        });
        if (model.metadata !== undefined) data.metadata = model.metadata;
        if (model.kind !== undefined) data.kind = model.kind;
        if (model.role !== undefined) data.role = model.role;
        if (model.terrain_type !== undefined) data.terrain_type = model.terrain_type;
        return data;
    }

    public static fromModel(model: Featureblock): FeatureblockDTO {
        return new FeatureblockDTO(model.toDTO());
    }

    public toModel(): Featureblock {
        return Featureblock.fromDTO(this);
    }
} 
import { Feature } from "./Feature";
import { FeatureblockDTO } from "../dto";
import { ModelDTOAdapter, SteelCompendiumModel } from "./SteelCompendiumModel";
import {FeatureStat} from "./FeatureStat";

export class Featureblock extends SteelCompendiumModel<FeatureblockDTO> {
    public static readonly FEATUREBLOCK_TYPE: string = "featureblock";
    public static readonly DYNAMIC_TERRAIN_TYPE: string = "dynamic-terrain";

    // The `type` the block was read with. Dynamic terrain is a featureblock at the schema level.
    type!: string;
    name!: string;
    featureblock_type?: string;
    level?: number;
    ev?: string;
    flavor?: string;
    stamina?: string;
    size!: string;
    stats?: FeatureStat[];
    features!: Feature[];
    metadata?: Record<string, any>;
    kind?: string;
    role?: string;
    terrain_type?: string;

    public constructor(source: Partial<Featureblock>) {
        super();
        Object.assign(this, source);
        this.type = Featureblock.normalizeType(source.type);
        this.features = source.features ?? [];
    }

    // `dynamic-terrain` is kept; any other or missing type is `featureblock`.
    public static normalizeType(type?: string): string {
        return type === Featureblock.DYNAMIC_TERRAIN_TYPE ? type : Featureblock.FEATUREBLOCK_TYPE;
    }

    public static modelDTOAdapter: ModelDTOAdapter<Featureblock, FeatureblockDTO> = (source: Partial<FeatureblockDTO>) => new FeatureblockDTO(source).toModel();

    public static fromDTO(dto: FeatureblockDTO): Featureblock {
        return new Featureblock({
            ...dto,
            stats: dto.stats?.map(s => FeatureStat.fromDTO(s)),
            features: dto.features?.map(f => Feature.fromDTO(f)) ?? [],
        });
    }

    public toDTO(): Partial<FeatureblockDTO> {
        return FeatureblockDTO.partialFromModel(this);
    }

    public modelType(): string {
        return Featureblock.FEATUREBLOCK_TYPE;
    }
}



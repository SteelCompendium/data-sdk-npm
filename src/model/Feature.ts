import {FeatureDTO} from "../dto";
import {ModelDTOAdapter, SteelCompendiumModel} from "./SteelCompendiumModel";
import {Effect} from "./Effect";

export enum FeatureType {
    Ability = "ability",
    Trait = "trait",
    Subtrait = "subtrait"
}

// The nested shapes of featureblock.schema.json's `$defs.richFeature`.
export interface FeaturePowerRoll {
    formula?: string;
    tiers: { low?: string; mid?: string; high?: string };
}

export interface FeatureSection {
    label: string;
    text: string;
}

export interface FeatureEnhancement {
    cost: string;
    text: string;
}

// Features are either an Ability, Trait, or Subtrait...
export class Feature extends SteelCompendiumModel<FeatureDTO> {
    public static readonly FEATURE_TYPE = "feature";

    feature_type!: FeatureType;
    name?: string;
    icon?: string;
    cost?: string;
    ability_type?: string;
    flavor?: string;
    keywords?: string[];
    usage?: string;
    distance?: string;
    target?: string;
    trigger?: string;
    effects: Effect[];
    metadata?: Record<string, any>;

    // Only featureblock features carry these. `effects` is the authoritative, ordered body;
    // these are flat copies of it, except `level` (see featureblock.schema.json's `effects`).
    power_roll?: FeaturePowerRoll;
    sections?: FeatureSection[];
    enhancements?: FeatureEnhancement[];
    intro?: string;
    body?: string;
    trailing?: string;
    level?: number;

    public constructor(source: Partial<Feature>) {
        super();
        Object.assign(this, source);
        this.effects = source.effects ?? [];
    }

    public static modelDTOAdapter: ModelDTOAdapter<Feature, FeatureDTO> = (source: Partial<FeatureDTO>) => new FeatureDTO(source).toModel();

    public static fromDTO(dto: FeatureDTO): Feature {
        let ft: FeatureType;
        if (dto.feature_type === FeatureType.Ability) {
            ft = FeatureType.Ability;
        } else if (dto.feature_type === FeatureType.Trait) {
            ft = FeatureType.Trait;
        } else if (dto.feature_type === FeatureType.Subtrait) {
            ft = FeatureType.Subtrait;
        } else {
            // `dto` is not guaranteed to be a real FeatureDTO instance here: every real
            // deserialization path (YamlReader/JsonReader/AutoDataReader, and
            // Featureblock.fromDTO's dto.features.map(...)) hands this plain parsed
            // JSON/YAML objects — FeatureblockDTO.features is `any[]` and is never
            // wrapped in `new FeatureDTO(...)` before Feature.fromDTO sees it. Calling
            // the instance method `dto.isTrait()` throws `TypeError: dto.isTrait is not
            // a function` on those plain objects (SC-155). The static `Feature.isTrait`
            // takes `data: any` and works identically on both plain objects and real
            // FeatureDTO/Feature instances, so use it instead.
            ft = Feature.isTrait(dto) ? FeatureType.Trait : FeatureType.Ability;
        }
        return new Feature({
            ...dto,
            feature_type: ft,
            effects: dto.effects?.map(e => Effect.fromDTO(e))
        });
    }

    public toDTO(): Partial<FeatureDTO> {
        return FeatureDTO.partialFromModel(this);
    }

    public modelType(): string {
        return Feature.FEATURE_TYPE;
    }

    public isTrait() {
        return Feature.isTrait(this);
    }

    // Here for FeatureDTO (and used in writer?)
    // A trait is defined as a feature without keywords, usage, distance, and target
    // This is more accurately "isNotAbility"
    public static isTrait(data: any): boolean {
        return (!data.keywords || data.keywords?.length == 0) && !data.usage && !data.distance && !data.target;
    }
}

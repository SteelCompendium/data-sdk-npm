import { Feature, FeatureEnhancement, FeaturePowerRoll, FeatureSection } from '../model/Feature';
import { SteelCompendiumDTO } from './SteelCompendiumDTO';

export class FeatureDTO extends SteelCompendiumDTO<Feature> {
    type = Feature.FEATURE_TYPE;

    feature_type!: string;
    name?: string;
    icon?: string;
    cost?: string;
    ability_type?: string;
    keywords?: string[];
    usage?: string;
    distance?: string;
    target?: string;
    trigger?: string;
    effects!: any[];
    flavor?: string;
    metadata?: Record<string, any>;
    power_roll?: FeaturePowerRoll;
    sections?: FeatureSection[];
    enhancements?: FeatureEnhancement[];
    intro?: string;
    body?: string;
    trailing?: string;
    level?: number;

    public constructor(source: Partial<FeatureDTO>) {
        super(source, Feature.FEATURE_TYPE);
        this.effects = source.effects ?? [];
    }

    public static partialFromModel(model: Feature): Partial<FeatureDTO> {
        const dto: Partial<FeatureDTO> = { type: model.modelType() };
        // TODO - subtrait...?
        dto.feature_type = model.isTrait() ? "trait" : "ability";
        if (model.name !== undefined) dto.name = model.name;
        if (model.icon !== undefined) dto.icon = model.icon;
        if (model.cost !== undefined) dto.cost = model.cost;
        if (model.ability_type !== undefined) dto.ability_type = model.ability_type;
        if (model.flavor !== undefined) dto.flavor = model.flavor;
        if (model.keywords !== undefined) dto.keywords = model.keywords;
        if (model.usage !== undefined) dto.usage = model.usage;
        if (model.distance !== undefined) dto.distance = model.distance;
        if (model.target !== undefined) dto.target = model.target;
        if (model.trigger !== undefined) dto.trigger = model.trigger;
        if (model.metadata !== undefined) dto.metadata = model.metadata;
        if (model.power_roll !== undefined) dto.power_roll = model.power_roll;
        if (model.sections !== undefined) dto.sections = model.sections;
        if (model.enhancements !== undefined) dto.enhancements = model.enhancements;
        if (model.intro !== undefined) dto.intro = model.intro;
        if (model.body !== undefined) dto.body = model.body;
        if (model.trailing !== undefined) dto.trailing = model.trailing;
        if (model.level !== undefined) dto.level = model.level;
        dto.effects = model.effects.map(e => e.toDTO());
        return dto;
    }

    public static fromModel(model: Feature): FeatureDTO {
        return new FeatureDTO(model.toDTO());
    }

    public toModel(): Feature {
        return Feature.fromDTO(this);
    }

    // A trait is defined as a feature without keywords, usage, distance, and target
    isTrait() {
        return Feature.isTrait(this);
    }
} 
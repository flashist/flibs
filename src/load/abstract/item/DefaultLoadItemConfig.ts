import {ObjectTools} from "@flashist/fcore";

import {ILoadItemConfig} from "./ILoadItemConfig";

export class DefaultLoadItemConfig implements Partial<ILoadItemConfig> {

    static DEFAULT_LOADER_ID: string = "default";
    static DEFAULT_LOAD_WEIGHT: number = 1;
    static DEFAULT_LOAD_GROUP: string = "default";

    public loader: string;
    public loadWeight: number;

    constructor() {
        this.loader = DefaultLoadItemConfig.DEFAULT_LOADER_ID;
        this.loadWeight = DefaultLoadItemConfig.DEFAULT_LOAD_WEIGHT;
    }

    static defaultLoadItem: DefaultLoadItemConfig = new DefaultLoadItemConfig();
    static addDefaultData(item: ILoadItemConfig): void {
        ObjectTools.copyProps(
            item,
            DefaultLoadItemConfig.defaultLoadItem,
            {
                ignoreExistedProperties: true
            }
        );

        item.loadGroups = Array.from(new Set([...(item.loadGroups ?? []), this.DEFAULT_LOAD_GROUP]));
    }
}

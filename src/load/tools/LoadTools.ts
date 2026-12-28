import {ILoadItemConfig} from "../abstract/item/ILoadItemConfig";

export class LoadTools {
    public static getUniqueLoadingId(config: ILoadItemConfig): string {
        return JSON.stringify([config.id, config.basePath, config.src, config.uniqueId, config.fileType]);
    }
}
import { AbstractLoadItem } from "../item/AbstractLoadItem";
import type { ILoadProgressVO } from "./ILoadProgressVO";
import { LoadStatus } from "../loadstatus/LoadStatus";

export class LoadProgressTool {
    static getProgressForItems(items: AbstractLoadItem[]): ILoadProgressVO {

        let totalWeight: number = 0;
        let loadedWeight: number = 0;

        let tempItemWeight: number;
        for (let singleItem of items) {
            tempItemWeight = singleItem.config.loadWeight;
            if (!Number.isFinite(tempItemWeight) || tempItemWeight <= 0) {
                tempItemWeight = 1;
            }

            totalWeight += tempItemWeight;
            if (singleItem.status === LoadStatus.COMPLETE || singleItem.status === LoadStatus.ERROR) {
                loadedWeight += tempItemWeight;
            } else if (singleItem.status === LoadStatus.LOADING) {
                loadedWeight += tempItemWeight * singleItem.progress;
            }
        }

        const progress: number = totalWeight ? loadedWeight / totalWeight : 0;

        const result: ILoadProgressVO = {
            progress: progress,
            loadedWeight: loadedWeight,
            totalWeight: totalWeight
        };
        return result;
    }
}
import {AssociativeArray} from "@flashist/fcore";
import {AbstractLoadItem} from "./item/AbstractLoadItem";
import {ILoadItemConfig} from "./item/ILoadItemConfig";
import {LoadTools} from "../tools/LoadTools";

export class LoaderQueue {
    public items = new AssociativeArray<AbstractLoadItem>();
    public itemsToLoad = new AssociativeArray<AbstractLoadItem>();
    public loadedItems = new AssociativeArray<AbstractLoadItem>();
    protected isNeedSort = false;
    private readonly keysById = new Map<string,string>();

    public add(item: AbstractLoadItem, original = item.config): void {
        if (this.get(original)) return;
        const key = LoadTools.getUniqueLoadingId(original);
        this.keysById.set(original.id, key);
        this.isNeedSort = true;
        this.items.push(item, key);
        this.itemsToLoad.push(item, key);
    }

    public get(config: ILoadItemConfig): AbstractLoadItem {
        const key = this.keysById.get(config.id);
        if (!key) return undefined;
        if (this.items.getItem(key).config !== config && key !== LoadTools.getUniqueLoadingId(config)) {
            throw new Error("Conflicting load configuration for " + config.id);
        }
        return this.items.getItem(key);
    }

    public getNextToLoad(ready?: (item: AbstractLoadItem) => boolean): AbstractLoadItem {
        if (this.isNeedSort) this.sortItems();
        return ready ? this.itemsToLoad.getAllItems(false).find(ready) : this.itemsToLoad.getItemByIndex(0);
    }

    protected sortItems(): void {
        this.isNeedSort = false;
        this.itemsToLoad.sort((a,b) => (b.config.priority ?? 0) - (a.config.priority ?? 0));
    }

    public onItemLoad(item: AbstractLoadItem): void {
        const key = this.keysById.get(item.config.id);
        if (!key || this.itemsToLoad.getItem(key) !== item) return;
        this.itemsToLoad.removeByKey(key);
        this.loadedItems.push(item, key);
    }
}

import { Cleanup } from "../../Cleanup";
import type {AbstractLoadFactory} from "./AbstractLoadFactory";
import {ObjectTools, StringTools, AssociativeArray, BaseObject} from "@flashist/fcore";

import {ILoadItemConfig} from "./item/ILoadItemConfig";
import {Loader} from "./Loader";
import {AbstractLoadItem} from "./item/AbstractLoadItem";
import {DefaultLoadItemConfig} from "./item/DefaultLoadItemConfig";
import {LoadGroup} from "./group/LoadGroup";
import {LoadStatusPriorityTools} from "./loadstatus/LoadStatusPriorityTools";
import {LoadStatus} from "./loadstatus/LoadStatus";

export abstract class AbstractLoadManager extends BaseObject {

    protected factory?: AbstractLoadFactory;
    protected loadersToIdMap: AssociativeArray<Loader>;
    protected loadGroupsToNameMap: AssociativeArray<LoadGroup>;
    protected loadItemsToIdMap: AssociativeArray<AbstractLoadItem>;

    protected substituteUrlParams: object = {};

    protected construction(...args: unknown[]): void {
        super.construction(...args);

        this.loadersToIdMap = new AssociativeArray();
        this.loadGroupsToNameMap = new AssociativeArray();
        this.loadItemsToIdMap = new AssociativeArray();

        this.addLoader(new Loader(DefaultLoadItemConfig.DEFAULT_LOADER_ID));
    }

    public addLoader(loader: Loader): void {
        this.loadersToIdMap.push(loader, loader.id);
    }

    protected getLoader(loaderId?: string): Loader {
        let result: Loader;
        if (loaderId) {
            result = this.loadersToIdMap.getItem(loaderId);
        }

        if (!result) {
            result = this.defaultLoader;
        }

        return result;
    }

    protected get defaultLoader(): Loader {
        return this.loadersToIdMap.getItem(DefaultLoadItemConfig.DEFAULT_LOADER_ID);
    }

    public getAllLoaders(): Loader[] {
        return this.loadersToIdMap.getAllItems();
    }

    public load<DataType extends any = any>(itemConfig: ILoadItemConfig): AbstractLoadItem<DataType> {
        if (this.isDisposed) throw new Error("Load manager is disposed");
        const config = {...itemConfig};
        DefaultLoadItemConfig.addDefaultData(config);
        const loader = this.getLoader(config.loader);
        const previous = this.loadItemsToIdMap.getItem(config.id);
        if (previous && this.getLoader(previous.config.loader) !== loader) {
            throw new Error("Load ID already belongs to another queue: " + config.id);
        }
        const item = loader.add(config, this.factory);
        this.loadItemsToIdMap.push(item, config.id);
        item.config.loadGroups = Array.from(new Set([...(item.config.loadGroups ?? []), ...config.loadGroups]));
        this.addItemToLoadGroups(item);
        return item;
    }

    public destruction(): void {
        if (this.isDisposed) return;
        const cleanup = new Cleanup();
        cleanup.run(() => super.destruction());
        for (const group of this.loadGroupsToNameMap.getAllItems()) cleanup.run(() => group.destruction());
        for (const loader of this.getAllLoaders()) cleanup.run(() => loader.destruction());
        this.loadGroupsToNameMap.reset();
        this.loadersToIdMap.reset();
        this.loadItemsToIdMap.reset();
        cleanup.finish();
    }

    public getLoadItem(id: string): AbstractLoadItem {
        return this.loadItemsToIdMap.getItem(id);
    }

    public getGroup(groupName: string): LoadGroup {
        let result: LoadGroup = this.loadGroupsToNameMap.getItem(groupName);

        if (!result) {
            result = new LoadGroup(groupName);
            this.loadGroupsToNameMap.push(result, groupName);
        }

        return result;
    }

    protected addItemToLoadGroups(item: AbstractLoadItem): void {
        for (let groupName of item.config.loadGroups) {
            const tempGroup: LoadGroup = this.getGroup(groupName);
            tempGroup.addItem(item);
        }
    }

    public getLoadStatusForGroups(groupNames: string | readonly string[]): LoadStatus {
        const statuses: LoadStatus[] = [];
        for (const name of typeof groupNames === "string" ? [groupNames] : groupNames) {
            const loadGroup: LoadGroup = this.getGroup(name);
            statuses.push(
                loadGroup.status
            );
        }

        const result: LoadStatus = LoadStatusPriorityTools.getTopPriorityStatus(statuses);
        return result ?? LoadStatus.WAIT;
    }

    public substituteUrlPlaceholders(sourceUrl: string): string {
        return StringTools.substitute(
            sourceUrl,
            this.substituteUrlParams
        );
    }

    public addSubstituteParams(params: object): void {
        ObjectTools.copyProps(
            this.substituteUrlParams,
            params
        );
    }
}

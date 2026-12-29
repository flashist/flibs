import { Cleanup } from "../../Cleanup";
import {queueAdmission} from "./queueAdmission";
import {LoadTools} from "../tools/LoadTools";
import {BaseObject, EventListenerHelper} from "@flashist/fcore";
import {AbstractLoadItem} from "./item/AbstractLoadItem";
import {ILoadItemConfig} from "./item/ILoadItemConfig";
import {LoaderQueue} from "./LoaderQueue";
import {AbstractLoadFactory} from "./AbstractLoadFactory";
import {LoadStatus} from "./loadstatus/LoadStatus";
import {LoadStatusEvent} from "./loadstatus/LoadStatusEvent";
import {LoadEvent} from "./LoadEvent";
import {LoadGroup} from "./group/LoadGroup";

export class Loader extends BaseObject {
    public id: string;
    protected queue: LoaderQueue;
    protected group: LoadGroup;
    protected curItem: AbstractLoadItem;
    protected curItemEventListenerHelper: EventListenerHelper<string>;
    public stopOnError = false;
    public autoStartOnAdd = true;

    private readonly active = new Set<AbstractLoadItem>();
    private running = false;
    private pumping = false;
    private stopping = false;
    private paused = false;

    /** Concurrency is per loader. Existing queues remain serial. */
    constructor(id: string, public readonly maxConcurrent = 1) {
        if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) {
            throw new RangeError("maxConcurrent must be a positive integer");
        }
        super(id);
    }

    construction(id: string): void {
        super.construction();
        this.id = id;
        this.group = new LoadGroup(id);
        this.queue = new LoaderQueue();
        this.curItemEventListenerHelper = new EventListenerHelper<string>(this);
    }

    destruction(): void {
        if (this.isDisposed) return;
        const cleanup = new Cleanup();
        cleanup.run(() => super.destruction());
        cleanup.run(() => this.stop());
        cleanup.run(() => this.curItemEventListenerHelper.destruction());
        cleanup.run(() => this.group.destruction());
        const items = this.queue.items.getAllItems();
        this.queue = new LoaderQueue();
        for (const item of items) cleanup.run(() => item.destruction());
        cleanup.finish();
    }

    protected addListeners(): void {
        super.addListeners();
        this.eventListenerHelper.addEventListener(this.group, LoadStatusEvent.STATUS_CHANGE, this.onGroupStatusChange);
        this.eventListenerHelper.addEventListener(this.group, LoadEvent.PROGRESS, this.onGroupProgress);
    }

    protected onGroupStatusChange(): void { this.dispatchEvent(LoadStatusEvent.STATUS_CHANGE); }
    protected onGroupProgress(): void { this.dispatchEvent(LoadEvent.PROGRESS); }

    public start(): void {
        if (this.isDisposed || this.stopping) return;
        this.paused = false;
        this.running = true;
        this.loadNext();
    }

    public stop(): void {
        if (this.stopping) return;
        this.stopping = true;
        this.running = false;
        this.paused = true;
        try {
            const items = this.queue.itemsToLoad.getAllItems();
            this.active.clear();
            this.curItem = null;
            this.curItemEventListenerHelper.removeAllListeners();
            const errors: unknown[] = [];
            for (const item of items) {
                // A synchronous status listener can pause before the final event.
                if (item.status === LoadStatus.COMPLETE || item.status === LoadStatus.ERROR) {
                    queueAdmission.delete(item);
                    this.queue.onItemLoad(item);
                } else {
                    try { item.stop(); } catch (error) { errors.push(error); }
                }
            }
            if (errors.length) throw errors[0];
        } finally {
            this.stopping = false;
        }
    }

    add(config: ILoadItemConfig, factory = AbstractLoadFactory.instance): AbstractLoadItem {
        if (this.isDisposed) throw new Error("Loader is disposed");
        // Validate the graph before constructing any adapters or starting requests.
        const path = new Set<string>();
        const ordered = new Map<string, ILoadItemConfig>();
        const visit = (node: ILoadItemConfig) => {
            if (path.has(node.id)) throw new Error("Cyclic load dependency at " + node.id);
            const existing = ordered.get(node.id);
            if (existing && LoadTools.getUniqueLoadingId(existing) !== LoadTools.getUniqueLoadingId(node)) {
                throw new Error("Conflicting load configuration for " + node.id);
            }
            if (existing || this.queue.get(node)) return;
            path.add(node.id);
            node.dependencies?.forEach(visit);
            path.delete(node.id);
            ordered.set(node.id, node);
        };
        visit(config);
        // A throwing adapter constructor must not leave orphaned dependencies
        // in a running queue. Only publish the batch after every item exists.
        const batch = new Map<ILoadItemConfig, AbstractLoadItem>();
        try {
            for (const node of ordered.values()) batch.set(node, factory.createItem({...node}));
        } catch (error) {
            for (const item of batch.values()) {
                try { item.destruction(); } catch { /* Keep the adapter construction error. */ }
            }
            throw error;
        }
        for (const [node, item] of batch) {
            item.dependencies = node.dependencies?.map(dep => this.queue.get(dep)) ?? [];
            queueAdmission.set(item, () => {
                if (this.active.has(item)) return true;
                if (this.stopping || this.isDisposed) {
                    item.stop();
                    return false;
                }
                this.start();
                return false;
            });
            this.queue.add(item, node);
            this.group.addItem(item);
        }
        const result = this.queue.get(config);
        if (!this.paused && (this.autoStartOnAdd || this.running)) this.start();
        return result;
    }

    protected loadNext(): void {
        if (this.pumping || !this.running) return;
        this.pumping = true;
        try {
            while (this.running && this.active.size < this.maxConcurrent) {
                const next = this.queue.getNextToLoad(item => !this.active.has(item) &&
                    item.dependencies.every(dep => dep.status === LoadStatus.COMPLETE || dep.status === LoadStatus.ERROR || dep.isDisposed));
                if (!next) {
                    if (!this.active.size) this.running = false;
                    break;
                }
                this.load(next);
            }
        } finally {
            this.pumping = false;
        }
    }

    protected load(item: AbstractLoadItem): void {
        this.active.add(item);
        this.curItem = item;
        this.addCurItemListeners();
        this.curItem = this.getCurrentLoadingItem();
        // The lifecycle events below account for failures and cancellation.
        const attempt = item.start();
        // A listener registered before the loader can throw before our event hook.
        const reconcile = () => {
            if (!this.active.has(item)) return;
            if (item.status === LoadStatus.COMPLETE) this.onItemComplete(item);
            if (item.status === LoadStatus.ERROR || item.isDisposed) this.onItemError(item);
        };
        attempt.then(reconcile, reconcile);
    }

    protected addCurItemListeners(): void {
        const item = this.curItem;
        const helper = this.curItemEventListenerHelper;
        helper.addEventListener(item, LoadEvent.COMPLETE, () => this.onItemComplete(item));
        helper.addEventListener(item, LoadEvent.ERROR, () => this.onItemError(item));
        helper.addEventListener(item, LoadStatusEvent.STATUS_CHANGE, () => {
            if (item.status === LoadStatus.WAIT) this.stop();
        });
    }

    protected removeCurItemListeners(item = this.curItem): void {
        if (item) this.curItemEventListenerHelper.removeAllListeners(item);
    }

    private finish(item: AbstractLoadItem, pause: boolean): void {
        if (!this.active.delete(item)) return;
        queueAdmission.delete(item);
        this.removeCurItemListeners(item);
        this.queue.onItemLoad(item);
        this.curItem = this.getCurrentLoadingItem();
        if (pause) this.stop();
        else this.loadNext();
    }

    protected onItemComplete(item = this.curItem): void { this.finish(item, false); }
    protected onItemError(item = this.curItem): void { this.finish(item, this.stopOnError); }
    public getCurrentLoadingItem(): AbstractLoadItem { return this.active.values().next().value ?? null; }
    public getCurrentLoadingItems(): AbstractLoadItem[] { return Array.from(this.active); }
    get status(): LoadStatus { return this.group.status; }
    get progress(): number { return this.group.progress; }
}

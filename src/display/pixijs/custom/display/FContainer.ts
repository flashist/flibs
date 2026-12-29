import { EventListenerHelper, IDatable, Logger } from "@flashist/fcore";

import { DisplayTools } from "../../display/tools/DisplayTools";
import { DisplayEvent } from "../../display/events/DisplayEvent";
import { FDisplayEvent } from "./events/FDisplayEvent";
import { Cleanup } from "../../../../Cleanup";
import { FStage } from "./FStage";
import { serviceLocatorProcessItemOnActivate, serviceLocatorProcessItemOnDeactivate } from "../../../../servicelocator/ServiceLocatorShortcuts";
import { Container } from "../../display/Container";
import { DisplayObjectContainer } from "../../display/DisplayObjectContainer";

type DestroyOptions = Parameters<Container["destroy"]>[0];

// Pixi walks children synchronously. Report errors at the outer boundary so
// a failed hook doesn't interrupt Pixi's removal or recursive destroy loops.
let currentCleanup: Cleanup | undefined;
function runCleanup(action: (cleanup: Cleanup) => void): void {
    const outer = currentCleanup;
    const cleanup = currentCleanup = outer ?? new Cleanup();
    try {
        cleanup.run(() => action(cleanup));
    } finally {
        currentCleanup = outer;
    }
    if (!outer) cleanup.finish();
}

export class FContainer<DataType extends any = any> extends DisplayObjectContainer implements IDatable {

    public isFContainer: boolean = true;

    protected isConstructed: boolean;
    public isNeedToDestructOnRemoveFromStage: boolean = false;

    private _data: DataType;
    private _stage: FStage = null;
    private destroyingView = false;
    private recursiveOptions?: DestroyOptions;
    private wrappers?: Container[];
    private removalPending = false;

    /** Allow synchronous moves between staged parents before automatic disposal. */
    public deferDestructionOnRemoveFromStage = false;

    protected eventListenerHelper: EventListenerHelper<Event | string | any>;
    protected stageListenerHelper: EventListenerHelper<Event | string | any>;

    constructor(...args: unknown[]) {
        super();

        this.eventListenerHelper = new EventListenerHelper(this);
        this.stageListenerHelper = new EventListenerHelper(this);

        this.construction(...args);
        this.isConstructed = true;
        this.onConstructedComplete();

        this.stageListenerHelper.addEventListener(this, DisplayEvent.ADDED, this.refreshStage);
        this.stageListenerHelper.addEventListener(this, DisplayEvent.REMOVED, this.refreshStage);
        // Custom events
        this.stageListenerHelper.addEventListener(
            this,
            FDisplayEvent.ADDED_TO_STAGE,
            this.onAddedToStage
        );
        this.stageListenerHelper.addEventListener(
            this,
            FDisplayEvent.REMOVED_FROM_STAGE,
            this.onRemovedFromStage
        );
    }


    protected construction(...args: unknown[]): void {
        // Note: subclasses should implement their own logic here
    }

    // Plain Pixi containers do not propagate FLibs stage changes. Observe
    // only the gap to the nearest FLibs ancestor, and rebind when it moves.
    private clearWrappers(): void {
        if (!this.wrappers) return;
        for (const wrapper of this.wrappers) {
            wrapper.off("added", this.refreshStage, this);
            wrapper.off("removed", this.refreshStage, this);
        }
        this.wrappers.length = 0;
    }

    private refreshStage(previousParent?: Container): void {
        this.clearWrappers();
        if (this.destroyed) {
            this.stage = null;
            return;
        }
        let parent = this.parent;
        while (parent && !FStage.isFStage(parent) && !FContainer.isFContainer(parent)) {
            (this.wrappers ??= []).push(parent);
            parent.on("added", this.refreshStage, this);
            parent.on("removed", this.refreshStage, this);
            parent = parent.parent;
        }
        const stage = parent && FStage.isFStage(parent) ? parent as FStage : (parent as FContainer)?.stage;
        // When automatic disposal runs inside removeChildren, keep the
        // original recursive options (including texture ownership flags).
        const previous = this.recursiveOptions;
        if (!stage && FContainer.isFContainer(previousParent)) {
            this.recursiveOptions = (previousParent as FContainer).recursiveOptions;
        }
        try {
            this.stage = stage ?? null;
        } finally {
            this.recursiveOptions = previous;
        }
    }

    public destruction(): void {
        this.destroy(this.recursiveOptions ?? {children:true});
    }

    /** Release subclass resources here. Called once before Pixi tears down children. */
    protected onDestroy(): void {}

    override destroy(...args: Parameters<Container["destroy"]>): void {
        if (this.destroyed || this.destroyingView) return;
        this.destroyingView = true;
        runCleanup(cleanup => {
            cleanup.run(() => this.onDestroy());
            const options = args[0];
            this.recursiveOptions = options === true || (options && options.children) ? options : undefined;
            cleanup.run(() => super.destroy(...args));
            this.recursiveOptions = undefined;
            if (this._stage) cleanup.run(() => { this.stage = null; });
            cleanup.run(() => this.clearWrappers());
            cleanup.run(() => this.removeListeners());
            cleanup.run(() => this.eventListenerHelper.destruction());
            cleanup.run(() => this.stageListenerHelper.destruction());
        });
    }

    protected addListeners(): void {
        this.removeListeners();

        // Note: subclasses should implement their own logic here
    }

    protected removeListeners(): void {
        if (this.eventListenerHelper) {
            this.eventListenerHelper.removeAllListeners();
        }
    }

    protected onConstructedComplete(): void {
        // this.commitData();
    }

    protected onAddedToStage(): void {
        serviceLocatorProcessItemOnActivate(this);
        if (!this.stage || this.destroyed) return;

        this.addListeners();
        this.commitData();
        this.processDataSet(this.data);
    }

    protected onRemovedFromStage(): void {
        runCleanup(cleanup => {
            cleanup.run(() => serviceLocatorProcessItemOnDeactivate(this));
            cleanup.run(() => this.removeListeners());
            if (!this.isNeedToDestructOnRemoveFromStage || this.destroyingView || this.destroyed || this.stage) return;
            if (!this.deferDestructionOnRemoveFromStage) {
                this.destruction();
            } else if (!this.removalPending) {
                this.removalPending = true;
                queueMicrotask(() => {
                    this.removalPending = false;
                    if (!this.stage && !this.destroyed && this.isNeedToDestructOnRemoveFromStage) this.destruction();
                });
            }
        });
    }

    public forceCommitData(): void {
        this.commitData();
    }

    protected commitData(): void {
        // Note: subclasses should implement their own logic here

        this.arrange();
    }

    public forceArrange(): void {
        this.arrange();
    }

    protected arrange(): void {
        // Note: subclasses should implement their own logic here
    }


    public addChildBefore(child: Container, beforeChild: Container): void {
        DisplayTools.addChildBefore(this, child, beforeChild);
    }

    public addChildAfter(child: Container, afterChild: Container): void {
        DisplayTools.addChildAfter(this, child, afterChild);
    }

    public get data(): DataType {
        return this._data;
    }
    public set data(value: DataType) {
        if (this.data == value) {
            return;
        }

        this.processDataUnset(this._data);
        this._data = value;
        this.processDataSet(this._data);

        this.commitData();
    }

    protected processDataUnset(value: DataType): void {
        // Subclasses should implement their logic
    }

    protected processDataSet(value: DataType): void {
        // Subclasses should implement their logic
    }

    public get stage(): FStage {
        return this._stage;
    }
    public set stage(value: FStage) {

        value ??= null;
        if (value === this._stage || (value && this.destroyed)) {
            return;
        }

        if (this._stage && value) {
            Logger.error("FContainer | set stage __ The stage param can't be set to different value, before being empty!");
            return;
        }

        this._stage = value;
        if (value) {
            this.updateChildrenStage();
            if (this.stage === value) this.emit(FDisplayEvent.ADDED_TO_STAGE as any);
        } else {
            runCleanup(cleanup => {
                cleanup.run(() => this.updateChildrenStage());
                if (!this.stage) this.emit(FDisplayEvent.REMOVED_FROM_STAGE as any);
            });
        }
    }

    protected updateChildrenStage(): void {
        this.propagateStage(this);
    }

    private propagateStage(parent: Container): void {
        // Stage callbacks can remove or reparent siblings.
        for (const child of parent.children.slice()) {
            if (child.parent !== parent) continue;
            if (FContainer.isFContainer(child)) {
                const view = child as FContainer;
                const previous = view.recursiveOptions;
                view.recursiveOptions = this.recursiveOptions;
                try {
                    view.stage = this.stage;
                } finally {
                    view.recursiveOptions = previous;
                }
            } else if (child.children?.length) {
                this.propagateStage(child);
            }
        }
    }

    //
    static isFContainer(object: any): boolean {
        return !!object?.isFContainer;
    }
}
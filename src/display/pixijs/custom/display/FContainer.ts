import { EventListenerHelper, IDatable, Logger } from "@flashist/fcore";

import { DisplayTools } from "../../display/tools/DisplayTools";
import { DisplayEvent } from "../../display/events/DisplayEvent";
import { FDisplayEvent } from "./events/FDisplayEvent";
import { FDisplayTools } from "./tools/FDisplayTools";
import { FStage } from "./FStage";
import { serviceLocatorProcessItemOnActivate, serviceLocatorProcessItemOnDeactivate } from "../../../../servicelocator/ServiceLocatorShortcuts";
import { Container } from "../../display/Container";
import { DisplayObjectContainer } from "../../display/DisplayObjectContainer";

export class FContainer<DataType extends any = any> extends DisplayObjectContainer implements IDatable {

    public isFContainer: boolean = true;

    protected isConstructed: boolean;
    public isNeedToDestructOnRemoveFromStage: boolean = false;

    private _data: DataType;
    private _stage: FStage;

    protected eventListenerHelper: EventListenerHelper<Event | string | any>;
    protected stageListenerHelper: EventListenerHelper<Event | string | any>;

    constructor(...args: unknown[]) {
        super();

        this.eventListenerHelper = new EventListenerHelper(this);
        this.stageListenerHelper = new EventListenerHelper(this);

        this.construction(...args);
        this.isConstructed = true;
        this.onConstructedComplete();

        // Pixi events
        this.stageListenerHelper.addEventListener(
            this,
            DisplayEvent.ADDED,
            () => {
                this.stage = FDisplayTools.findStageInDisplayList(this);
            }
        );
        this.stageListenerHelper.addEventListener(
            this,
            DisplayEvent.REMOVED,
            (container: DisplayObjectContainer) => {
                this.stage = null;
            }
        );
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

    public destruction(): void {
        this.destroy({children:true});
    }

    override destroy(...args: Parameters<Container["destroy"]>): void {
        if (this.destroyed) return;
        try {
            super.destroy(...args);
        } finally {
            this.removeListeners();
            this.eventListenerHelper.destruction();
            this.stageListenerHelper.destruction();
            this._stage = null;
        }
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

        this.addListeners();
        this.commitData();
        this.processDataSet(this.data);
    }

    protected onRemovedFromStage(): void {
        try {
            serviceLocatorProcessItemOnDeactivate(this);
        } finally {
            this.removeListeners();
            if (this.isNeedToDestructOnRemoveFromStage && !this.destroyed) this.destruction();
        }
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

        if (value === this._stage) {
            return;
        }

        if (this._stage && value) {
            Logger.error("FContainer | set stage __ The stage param can't be set to different value, before being empty!");
            return;
        }

        this._stage = value;
        this.updateChildrenStage();

        if (this.stage) {
            this.emit(FDisplayEvent.ADDED_TO_STAGE as any);
        } else {
            this.emit(FDisplayEvent.REMOVED_FROM_STAGE as any);
        }
    }

    protected updateChildrenStage(): void {
        // Stage callbacks can remove or reparent siblings.
        for (const child of this.children.slice()) {
            if (child.parent === this && FContainer.isFContainer(child)) {
                (child as FContainer).stage = this.stage;
            }
        }
    }

    //
    static isFContainer(object: any): boolean {
        return !!object?.isFContainer;
    }
}
import { Assets } from "pixi.js";
import { AbstractLoadItem } from "../../abstract/item/AbstractLoadItem";

export class FileLoadItem<DataType extends any = any> extends AbstractLoadItem<DataType> {

    protected listenersEnabled: boolean;
    protected loadPromise: Promise<Record<string, any>>;

    protected internalPrepare(): void {
        super.internalPrepare();
        const src = this.config.basePath
            ? new URL(this.config.src, this.config.basePath).href
            : this.config.src;
        Assets.add({ alias: this.config.id, src });
    }

    protected internalStart(): void {
        super.internalStart();
        const attempt = this.startPromise;
        this.loadPromise = Assets.load(this.config.id, (progress: number) => {
            if (this.listenersEnabled && this.isCurrentAttempt(attempt)) {
                this.processLoadingProgress(progress);
            }
        });

        this.loadPromise.then(
            data => {
                if (this.listenersEnabled && this.isCurrentAttempt(attempt)) {
                    this.processLoadingComplete(data, data);
                }
            },
            error => {
                if (this.listenersEnabled && this.isCurrentAttempt(attempt)) {
                    this.processLoadingError({ data: error, errorCode: String(error) });
                }
            }
        );
    }

    protected onLoadingComplete(): void {
    }

    protected addLoadingListeners(): void {
        super.addLoadingListeners();
        this.listenersEnabled = true;
    }

    protected removeLoadingListeners(): void {
        super.removeLoadingListeners();
        this.listenersEnabled = false;
    }
}

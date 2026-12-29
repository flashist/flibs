import {Cleanup} from "../../../Cleanup";
import {queueAdmission} from "../queueAdmission";
import {BaseObject} from "@flashist/fcore";
import {ILoadItemConfig} from "./ILoadItemConfig";
import {LoadStatus} from "../loadstatus/LoadStatus";
import {IErrorVO} from "../data/IErrorVO";
import {LoadStatusEvent} from "../loadstatus/LoadStatusEvent";
import {LoadEvent} from "../LoadEvent";
import {LoadResourcesCache} from "../LoadResourcesCache";

export abstract class AbstractLoadItem<DataType = any> extends BaseObject<DataType> {
    private disposingItem = false;
    public progress = 0;
    public errorData: IErrorVO;
    public sourceData: any;
    private _status = LoadStatus.WAIT;
    protected startPromise: Promise<void>;
    protected startPromiseResolve: () => void;
    protected startPromiseReject: (error: unknown) => void;
    public dependencies: AbstractLoadItem[] = [];

    constructor(public config: ILoadItemConfig) {
        super();
        this.internalPrepare();
    }

    protected internalPrepare(): void {}

    private checkDependencies(path: Set<AbstractLoadItem>, visited: Set<AbstractLoadItem>): void {
        if (path.has(this)) throw new Error("Cyclic dependency at " + this.config.id);
        if (visited.has(this) || this.status === LoadStatus.COMPLETE) return;
        path.add(this);
        for (const item of this.dependencies) item.checkDependencies(path, visited);
        path.delete(this);
        visited.add(this);
    }

    start(): Promise<void> {
        if (this.disposingItem || this.isDisposed) return Promise.reject(new Error("Load item is disposed"));
        if (this.startPromise && this.status !== LoadStatus.WAIT) return this.startPromise;

        // Publish the attempt before notifying any synchronous listeners.
        const attempt = this.startPromise ??= new Promise<void>((resolve, reject) => {
            this.startPromiseResolve = resolve;
            this.startPromiseReject = reject;
        });
        // Event-only consumers can cancel without awaiting the promise.
        void attempt.catch(() => {});
        const admit = queueAdmission.get(this);
        if (admit && !admit()) return attempt;
        this.errorData = undefined;
        try {
            this.status = LoadStatus.LOADING;
            if (!this.isCurrentAttempt(attempt)) return attempt;
            if (this.dependencies.length) this.checkDependencies(new Set(), new Set());
            const pending = this.dependencies.map(item => item.start());
            Promise.all(pending).then(() => {
                if (!this.isCurrentAttempt(attempt)) return;
                this.addLoadingListeners();
                if (this.isCurrentAttempt(attempt)) return this.internalStart();
            }).catch(error => {
                if (this.isCurrentAttempt(attempt)) this.processLoadingError(error);
            });
        } catch (error) {
            this.processLoadingError(error);
        }
        return attempt;
    }

    /** Capture startPromise before starting asynchronous adapter work. */
    protected isCurrentAttempt(attempt: Promise<void>): boolean {
        return !!attempt && !this.isDisposed && attempt === this.startPromise && this.status === LoadStatus.LOADING;
    }

    protected internalStart(): void {}

    stop(): void {
        if (!this.startPromise || (this.status !== LoadStatus.LOADING && this.status !== LoadStatus.WAIT)) return;
        const reject = this.startPromiseReject;
        this.startPromise = undefined;
        this.progress = 0;
        reject(Object.assign(new Error("Loading stopped"), {name:"AbortError"}));
        if (this.status === LoadStatus.WAIT) return;
        try {
            try { this.removeLoadingListeners(); } finally { this.internalStop(); }
        } finally {
            this.status = LoadStatus.WAIT;
        }
    }

    destruction(): void {
        if (this.disposingItem || this.isDisposed) return;
        this.disposingItem = true;
        const queued = queueAdmission.delete(this);
        const cleanup = new Cleanup();
        cleanup.run(() => this.stop());
        if (queued && this.status === LoadStatus.WAIT) {
            this.errorData = {errorCode:"DISPOSED"};
            cleanup.run(() => { this.status = LoadStatus.ERROR; });
        }
        cleanup.run(() => this.dispatchEvent(LoadEvent.DISPOSE));
        cleanup.run(() => super.destruction());
        cleanup.finish();
    }

    protected internalStop(): void {}
    protected addLoadingListeners(): void {}
    protected removeLoadingListeners(): void { this.eventListenerHelper.removeAllListeners(); }

    protected processLoadingProgress(progress: number): void {
        if (!this.isCurrentAttempt(this.startPromise) || !Number.isFinite(progress)) return;
        this.progress = Math.max(0, Math.min(1, progress));
        this.dispatchEvent(LoadEvent.PROGRESS);
    }

    protected processLoadingComplete(sourceData: any, data: any): void {
        const attempt = this.startPromise;
        if (!this.isCurrentAttempt(attempt)) return;
        this.sourceData = sourceData;
        this.data = data;
        if (!this.isCurrentAttempt(attempt)) return;
        this.removeLoadingListeners();
        LoadResourcesCache.add(this.config.id, data);
        this.progress = 1;
        this.startPromiseResolve();
        try { this.status = LoadStatus.COMPLETE; }
        finally { this.dispatchEvent(LoadEvent.COMPLETE); }
    }

    protected processLoadingError(errorData: IErrorVO): void {
        if (!this.isCurrentAttempt(this.startPromise)) return;
        this.errorData = errorData;
        this.removeLoadingListeners();
        this.startPromiseReject(errorData);
        try { this.status = LoadStatus.ERROR; }
        finally { this.dispatchEvent(LoadEvent.ERROR); }
    }

    public getIsSuccess(): boolean { return this.status === LoadStatus.COMPLETE; }
    get status(): LoadStatus { return this._status; }
    set status(value: LoadStatus) {
        if (value === this._status) return;
        this._status = value;
        this.dispatchEvent(LoadStatusEvent.STATUS_CHANGE);
    }
}

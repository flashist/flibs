import {FStage} from "./display/FStage";
import {Point} from "../../../geom/pixijs/Point";
import {App} from "../App";

export class FApp extends App {
    private static _instance: FApp;
    private static readonly observers = new Set<(app: FApp) => void>();
    private static nextId = 0;
    private static currentId = 0;
    private disposed = false;
    public stage: FStage;
    protected fpsLimitterEnabled: boolean;
    protected lastTimeRendered = 0;
    protected targetRenderInterval: number;

    constructor() {
        super();
        this.stage.isFStage = true;
    }

    override async init(...args: Parameters<App["init"]>): Promise<void> {
        const id = ++FApp.nextId;
        await super.init(...args);
        if (this.disposed) {
            super.destroy({removeView:true});
            return;
        }
        if (id > FApp.currentId) {
            FApp.currentId = id;
            FApp.setCurrent(this);
        }
    }

    override destroy(...args: Parameters<App["destroy"]>): void {
        if (this.disposed) return;
        this.disposed = true;
        try {
            if (FApp._instance === this) FApp.setCurrent(null);
        } finally {
            if (this.renderer) super.destroy(...args);
        }
    }

    private static setCurrent(app: FApp): void {
        this._instance = app;
        for (const observer of this.observers) observer(app);
    }

    static onInstanceChange(observer: (app: FApp) => void): () => void {
        this.observers.add(observer);
        return () => this.observers.delete(observer);
    }

    public getGlobalInteractionPosition(): Point {
        return this.renderer.events.pointer.global.clone();
    }

    public static get instance(): FApp { return FApp._instance; }
}

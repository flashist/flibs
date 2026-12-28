import { AbstractLoadManager } from "../abstract/AbstractLoadManager";
import { AbstractLoadFactory } from "../abstract/AbstractLoadFactory";
import { PreloadjsPixiLoadFactory } from "./PreloadjsPixiLoadFactory";

export class PreloadjsPixiLoadManager extends AbstractLoadManager {
    constructor() {
        super();

        this.factory = new PreloadjsPixiLoadFactory(url => this.substituteUrlPlaceholders(url));
        AbstractLoadFactory.instance = this.factory;
    }

    override destruction(): void {
        if (AbstractLoadFactory.instance === this.factory) AbstractLoadFactory.instance = undefined;
        super.destruction();
    }
}

// TODO: change when more adapters are supported,
// probably builds of the flibs should be separated per adapter
export class LoadManager extends PreloadjsPixiLoadManager {
}
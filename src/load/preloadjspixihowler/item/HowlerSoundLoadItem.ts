import { StringTools } from "@flashist/fcore";

import { HowlerSound } from "../../../sounds/howler/HowlerSound";
import { HowlerSoundEvent } from "../../../sounds/howler/HowlerSoundEvent";
import { AbstractSoundLoadItem } from "../../abstract/item/AbstractSoundLoadItem";
import { getInstance } from "../../../servicelocator/ServiceLocatorShortcuts";
import { SoundsManager } from "../../../sounds/howler/HowlerSoundsManager";


export class HowlerSoundLoadItem<DataType extends any = any> extends AbstractSoundLoadItem<DataType> {

    protected soundsManager: SoundsManager = getInstance(SoundsManager);

    public sound: HowlerSound;

    protected internalPrepare(): void {
        super.internalPrepare();

        this.createSound();
    }

    private createSound(): void {
        let src: string | string[] = this.config.src;
        if (this.config.extensions && this.config.extensions.length) {
            src = [];

            let extCount: number = this.config.extensions.length;
            for (let extIndex: number = 0; extIndex < extCount; extIndex++) {
                src.push(
                    StringTools.substitute(
                        this.config.src,
                        {
                            extension: this.config.extensions[extIndex]
                        }
                    )
                );
            }
        }

        this.sound = new HowlerSound({
            id: this.config.id,
            src: src,
            preload: false,
            tags: this.config.tags
        });
    }

    protected internalStart(): void {
        super.internalStart();

        this.sound.engineSound.load();
    }

    private onLoaded: () => void;
    private onFailed: (id: number, error: unknown) => void;

    protected internalStop(): void {
        super.internalStop();
        this.sound?.destruction();
    }

    destruction(): void {
        try {
            super.destruction();
        } finally {
            // A successfully registered sound belongs to the sound manager.
            if (this.isDisposed && !this.isRegistered && !this.sound?.isDisposed) this.sound?.destruction();
        }
    }

    private isRegistered = false;

    protected addLoadingListeners(): void {
        super.addLoadingListeners();
        if (!this.sound?.engineSound) this.createSound();
        const attempt = this.startPromise;
        const engine = this.sound.engineSound;
        this.onLoaded = () => {
            if (this.isCurrentAttempt(attempt)) this.processLoadingComplete(engine, engine);
        };
        this.onFailed = (_, error) => {
            if (this.isCurrentAttempt(attempt)) this.processLoadingError({errorCode:String(error), data:error});
        };
        engine.on(HowlerSoundEvent.LOAD, this.onLoaded);
        engine.on(HowlerSoundEvent.LOAD_ERROR, this.onFailed);
    }

    protected removeLoadingListeners(): void {
        super.removeLoadingListeners();
        const engine = this.sound?.engineSound;
        if (this.onLoaded) engine?.off(HowlerSoundEvent.LOAD, this.onLoaded);
        if (this.onFailed) engine?.off(HowlerSoundEvent.LOAD_ERROR, this.onFailed);
        this.onLoaded = this.onFailed = undefined;
    }

    protected processLoadingComplete(sourceData: any, data: any): void {
        const id = this.config.id;
        this.soundsManager.registerSound(id, this.sound, true);
        const registered = this.soundsManager.getSound(id);
        if (!registered) {
            this.processLoadingError({errorCode:"Sound manager disposed"});
            this.sound.destruction();
            return;
        }
        if (registered !== this.sound) {
            // A second loader can finish the same id. Keep the winning engine
            // in both registries and release the unused duplicate.
            this.removeLoadingListeners();
            this.sound.destruction();
            this.sound = registered;
            sourceData = data = registered.engineSound;
        }
        this.isRegistered = true;
        super.processLoadingComplete(sourceData, data);
    }
}

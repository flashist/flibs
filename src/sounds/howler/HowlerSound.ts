import { Howl } from "howler";

import { AbstractSound } from "../abstract/AbstractSound";
import { IPlaySoundConfig } from "../abstract/IPlaySoundConfig";
import { IHowlerSoundConfig } from "./IHowlerSoundConfig";

export class HowlerSound extends AbstractSound {

    public config: IHowlerSoundConfig;

    public engineSound: Howl;

    constructor(config: IHowlerSoundConfig) {
        super(config);
    }

    protected construction(config: IHowlerSoundConfig): void {
        super.construction(config);

        this.engineSound = new Howl({ src: this.config.src, preload: this.config.preload });
    }

    destruction(): void {
        if (this.isDisposed) return;
        try {
            super.destruction();
        } finally {
            const engine = this.engineSound;
            this.engineSound = null;
            engine?.unload();
        }
    }

    getVolume(): number {
        return this.engineSound.volume();
    }

    protected internalSetVolume(value: number): void {
        this.engineSound.volume(value);
    }

    play(config?: IPlaySoundConfig): void {
        if (!config) {
            config = {};
        }

        this.engineSound.loop(config.loop);
        this.engineSound.play();
    }

    stop(): void {
        this.engineSound.stop();
    }

    protected commitData(): void {
        super.commitData();

        if (this.engineSound) {
            this.engineSound.mute(this.muted)
        }
    }
}

export class Sound extends HowlerSound {}

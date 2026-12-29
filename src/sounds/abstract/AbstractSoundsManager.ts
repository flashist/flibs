import { LoadResourcesCache } from "../../load/abstract/LoadResourcesCache";
import { Cleanup } from "../../Cleanup";
import { AssociativeArray, BaseObject, Lock } from "@flashist/fcore";

import { gsap } from "gsap";

import { SoundsManagerEvent } from "./SoundsManagerEvent";
import { Sound } from "../howler/HowlerSound";

export abstract class AbstractSoundsManager extends BaseObject {

    protected soundsToIdMap: AssociativeArray<Sound>;

    protected disableLock: Lock;
    private _enabled: boolean;

    private _isActivated: boolean;
    private _isMuted: boolean;

    private _tweenVolumeValue: number;
    private volumeTween: gsap.core.Tween;

    public defaultTweenTime: number;
    protected volume: number;

    protected isMutedToTagsMap: { [tag: string]: boolean };

    protected construction(...args: unknown[]): void {
        super.construction(...args);

        this.soundsToIdMap = new AssociativeArray<Sound>();

        this._enabled = false
        this.disableLock = new Lock();

        this.defaultTweenTime = 0.5;
        this.volume = 1;

        this.isMutedToTagsMap = Object.create(null);

        this.setVolume(this.volume);

        this.calculateEnabled();
    }

    private readonly ownedSounds = new Map<string, Sound>();

    /** Caller-supplied sounds remain borrowed unless ownership is explicitly transferred. */
    public registerSound(id: string, sound: Sound, owned = false): void {
        if (this.isDisposed || this.soundsToIdMap.containsKey(id)) return;
        if (owned) this.ownedSounds.set(id, sound);
        this.soundsToIdMap.push(sound, id);
        this.updateSoundTags(sound);
    }

    public getSound(id: string): Sound {
        return this.soundsToIdMap.getItem(id);
    }

    // ENABLED: START

    /**
     * Used to disable (aka mute) Sounds Manager (e.g. when focus is lost / tab is switched).
     * It's different from the mute value, because the mute value will be controlled by the sound control buttons
     * and saved / restored from the local storage (aka save system)
     */
    public get enabled(): boolean {
        return this._enabled;
    }

    protected calculateEnabled(): void {
        const prevEnabled: boolean = this.enabled;

        const newEnabled: boolean = !this.disableLock.enabled;
        this._enabled = newEnabled;

        if (newEnabled !== prevEnabled) {
            this.dispatchEvent(SoundsManagerEvent.ENABLED_CHANGE);
        }

        this.commitData();
    }

    public addDisableLock(locker: any): void {
        this.disableLock.add(locker);

        this.calculateEnabled();
    }

    public removeDisableLock(locker: any): void {
        this.disableLock.remove(locker);

        this.calculateEnabled();
    }

    // ENABLED: END

    public get isActivated(): boolean {
        return this._isActivated;
    }

    public activate(): void {
        this._isActivated = true;
        this.commitData();
    }

    get isMuted(): boolean {
        return this._isMuted;
    }

    set isMuted(value: boolean) {
        if (value === this.isMuted) {
            return;
        }

        this._isMuted = value;
        this.dispatchEvent(SoundsManagerEvent.IS_MUTED_CHANGE);

        this.commitData();
    }

    protected commitData(): void {
        super.commitData();

        let newVolume: number = this.getVolume();
        if (!this.isActivated) {
            newVolume = 0;
        }
        if (this.isMuted) {
            newVolume = 0;
        }
        if (!this.enabled) {
            newVolume = 0;
        }

        // this.internalSetVolume(newVolume);
        try {
            this.internalSetVolume(newVolume);

        } catch (error) {
            console.log("AbstractSoundsManager | commitData __ error: ", error);
        }

    }

    private updateSoundTags(sound: Sound): void {
        if (sound.config.tags?.some(tag => this.getTagIsMuted(tag))) sound.addMutedLock(this);
        else sound.removeMutedLock(this);
    }

    protected commitTagsData(): void {
        this.soundsToIdMap.forEach(sound => this.updateSoundTags(sound));
    }

    public destruction(): void {
        if (this.isDisposed) return;
        const cleanup = new Cleanup();
        cleanup.run(() => super.destruction());
        cleanup.run(() => this.volumeTween?.kill());
        this.volumeTween = undefined;
        cleanup.run(() => this.disableLock.destruction());
        for (const sound of this.soundsToIdMap.getAllItems()) cleanup.run(() => sound.removeMutedLock(this));
        this.soundsToIdMap.reset();
        for (const [id, sound] of this.ownedSounds) {
            if (LoadResourcesCache.get(id) === sound.engineSound) LoadResourcesCache.remove(id);
            cleanup.run(() => sound.destruction());
        }
        this.ownedSounds.clear();
        cleanup.finish();
    }

    // VOLUME: START

    public getVolume(): number {
        return this.volume;
    }

    public setVolume(value: number): void {
        this.volumeTween?.kill();
        this.volumeTween = undefined;
        this.applyVolume(value);
    }

    private applyVolume(value: number): void {
        this.volume = value;

        this.dispatchEvent(SoundsManagerEvent.VOLUME_CHANGE);

        this.commitData();
    }
    protected abstract internalSetVolume(value: number): void;

    public tweenVolume(volume: number, time?: number, onComplete?: Function): void {
        if (!time && time !== 0) {
            time = this.defaultTweenTime;
        }

        this._tweenVolumeValue = this.getVolume();

        this.volumeTween?.kill();
        this.volumeTween = gsap.to(
            this,
            {
                duration: time,

                tweenVolumeValue: volume,

                onComplete: () => {
                    if (onComplete) {
                        onComplete();
                    }
                }
            }
        );
    }

    protected get tweenVolumeValue(): number {
        return this._tweenVolumeValue;
    }
    protected set tweenVolumeValue(value: number) {
        if (value === this._tweenVolumeValue) {
            return;
        }

        this._tweenVolumeValue = value;
        this.applyVolume(this._tweenVolumeValue);
    }


    public getTagIsMuted(tag: string): boolean {
        return !!this.isMutedToTagsMap[tag];
    }

    public setTagIsMuted(tag: string, isMuted: boolean): void {
        if (this.getTagIsMuted(tag) === isMuted) {
            return;
        }

        this.isMutedToTagsMap[tag] = isMuted;
        this.dispatchEvent(SoundsManagerEvent.TAGS_IS_MUTED_CHANGE);

        this.commitTagsData();
    }

    public getTagsMuted(): string[] {
        let result: string[] = [];

        const allTags: string[] = Object.keys(this.isMutedToTagsMap);
        for (let singleTag of allTags) {
            if (this.getTagIsMuted(singleTag)) {
                result.push(singleTag);
            }
        }

        return result;
    }
}
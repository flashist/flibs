import {it, expect, vi} from "vitest";
import {HowlerSoundLoadItem} from "../src/load/preloadjspixihowler/item/HowlerSoundLoadItem";
import {LoadResourcesCache} from "../src/load/abstract/LoadResourcesCache";

vi.mock("howler",()=>({
    Howler: {volume:vi.fn()},
    Howl: class {
        on = vi.fn();
        off = vi.fn();
        unload = vi.fn();
        load = vi.fn();
        mute = vi.fn();
    }
}));

it("unsubscribes only its own Howler callbacks, recreates the engine and ignores late completion",async () => {
    const item = new HowlerSoundLoadItem({id:"tone",src:"tone.mp3"});
    const first = item.start();
    await Promise.resolve();
    const old = item.sound.engineSound;
    const callbacks = vi.mocked(old.on).mock.calls;
    item.stop();
    await expect(first).rejects.toMatchObject({name:"AbortError"});
    expect(old.unload).toHaveBeenCalledOnce();
    expect(vi.mocked(old.off).mock.calls).toEqual(callbacks);
    const second = item.start();
    await Promise.resolve();
    const current = item.sound.engineSound;
    expect(current).not.toBe(old);
    callbacks[0][1](1,undefined);
    expect(LoadResourcesCache.get("tone")).toBeUndefined();
    vi.mocked(current.on).mock.calls[0][1](1,undefined);
    await second;
    expect(LoadResourcesCache.get("tone")).toBe(current);
    item.destruction();
    expect(current.unload).not.toHaveBeenCalled();
});

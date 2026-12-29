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

it("unloads only owned engines, preserves replacement cache entries and releases duplicates", async () => {
    class TestItem extends HowlerSoundLoadItem {
        get manager() { return this.soundsManager; }
        set manager(value) { this.soundsManager = value; }
    }
    const first = new TestItem({id:"owned",src:"owned.mp3"});
    const manager = first.manager;
    const load = async (item: TestItem) => {
        item.manager = manager;
        const done = item.start();
        await Promise.resolve();
        const engine = item.sound.engineSound;
        vi.mocked(engine.on).mock.calls[0][1](1,undefined);
        await done;
        item.destruction();
        return engine;
    };
    const engine = await load(first);
    const duplicate = await load(new TestItem({id:"owned",src:"dup.mp3"}));
    expect(duplicate.unload).toHaveBeenCalledOnce();
    expect(LoadResourcesCache.get("owned")).toBe(engine);
    const replaced = await load(new TestItem({id:"another",src:"another.mp3"}));
    LoadResourcesCache.add("another", "replacement");
    const borrowed = new TestItem({id:"borrowed",src:"borrowed.mp3"});
    manager.registerSound("borrowed", borrowed.sound);
    manager.destruction();
    manager.destruction();
    expect(engine.unload).toHaveBeenCalledOnce();
    expect(replaced.unload).toHaveBeenCalledOnce();
    expect(borrowed.sound.engineSound.unload).not.toHaveBeenCalled();
    expect(LoadResourcesCache.get("owned")).toBeUndefined();
    expect(LoadResourcesCache.get("another")).toBe("replacement");
    borrowed.destruction();
});

import {beforeEach, expect, it, vi} from "vitest";
import {AbstractLoadFactory} from "../src/load/abstract/AbstractLoadFactory";
import {AbstractLoadManager} from "../src/load/abstract/AbstractLoadManager";
import {AbstractLoadItem} from "../src/load/abstract/item/AbstractLoadItem";
import {Loader} from "../src/load/abstract/Loader";
import {LoadEvent} from "../src/load/abstract/LoadEvent";
import {LoadStatus} from "../src/load/abstract/loadstatus/LoadStatus";
import {LoadResourcesCache} from "../src/load/abstract/LoadResourcesCache";
import {LoadProgressTool} from "../src/load/abstract/progress/LoadProgressTool";
import type {ILoadItemConfig} from "../src/load/abstract/item/ILoadItemConfig";

class Item extends AbstractLoadItem {
    starts = 0;
    protected internalStart() { this.starts++; }
    finish() { this.processLoadingComplete(this.config.id, this.config.id); }
    fail() { this.processLoadingError({errorCode:"failed"}); }
    report(n: number) { this.processLoadingProgress(n); }
}
class Queue extends Loader {
    add(config: ILoadItemConfig) { return super.add(config) as Item; }
    get pending() { return this.queue.itemsToLoad.length; }
    get items() { return this.queue.items.getAllItems() as Item[]; }
    countSorts() { return vi.spyOn(this.queue as any, "sortItems"); }
}
class Manager extends AbstractLoadManager {}
const config = (id: string, priority = 0) => ({id, src:id + ".txt", priority});
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
beforeEach(() => {
    LoadResourcesCache.reset();
    AbstractLoadFactory.instance = new class extends AbstractLoadFactory {
        override createItem(c: ILoadItemConfig) { return new Item(c); }
    }();
});

it("keeps the active serial request when a higher priority item arrives", async () => {
    const q = new Queue("default");
    const a = q.add(config("a"));
    await tick();
    const b = q.add(config("b", 10));
    expect(q.getCurrentLoadingItem()).toBe(a);
    expect(q.status).toBe(LoadStatus.LOADING);
    a.finish();
    await tick();
    expect(b.starts).toBe(1);
    expect(q.progress).toBe(.5);
    b.finish();
    expect(q.status).toBe(LoadStatus.COMPLETE);
    expect(q.getCurrentLoadingItem()).toBeFalsy();
});
it("sorts once per batch, including zero and negative priorities", async () => {
    const q = new Queue("batch");
    q.autoStartOnAdd = false;
    const spy = q.countSorts();
    const items = Array.from({length:100}, (_,i) => q.add(config(String(i), i-50)));
    q.start();
    for (const item of items.reverse()) {
        await Promise.resolve();
        expect(q.getCurrentLoadingItem()).toBe(item);
        item.finish();
    }
    expect(spy).toHaveBeenCalledTimes(1);
});
it("reports intermediate weighted progress and caches before completion", async () => {
    const q = new Queue("q", 2);
    const cb = vi.fn();
    q.addEventListener(LoadEvent.PROGRESS, cb);
    const a = q.add({...config("a"),loadWeight:3});
    const b = q.add(config("b"));
    await tick();
    expect(LoadProgressTool.getProgressForItems([]).progress).toBe(0);
    a.report(.5);
    expect(q.progress).toBe(.375);
    expect(cb).toHaveBeenCalledTimes(1);
    b.addEventListener(LoadEvent.COMPLETE, () => expect(LoadResourcesCache.get("b")).toBe("b"));
    b.finish();
    expect(q.progress).toBe(.625);
    a.finish();
    expect(q.progress).toBe(1);
});
it.each([0,-1,1.5,Infinity,NaN])("rejects invalid concurrency %s", n => {
    expect(() => new Queue("q", n)).toThrow(RangeError);
});
it.each([1,2,4,8])("respects %i slots with out of order completions and repeated starts", async n => {
    const q = new Queue("q", n);
    const items = Array.from({length:80}, (_,i) => q.add(config(String(i), i%7)));
    for (let remaining=items.length; remaining; remaining--) {
        q.start();
        await Promise.resolve();
        const active = q.getCurrentLoadingItems() as Item[];
        expect(active).toHaveLength(Math.min(remaining,n));
        expect(items.filter(i => i.status === LoadStatus.LOADING)).toHaveLength(active.length);
        active[remaining % active.length].finish();
    }
    expect(items.every(i => i.starts === 1)).toBe(true);
    expect(q.pending).toBe(0);
});
it("handles shared dependencies once and never occupies a slot waiting for one", async () => {
    const q = new Queue("q",2);
    const dep = config("shared");
    const a = q.add({...config("a",10), dependencies:[dep]});
    const b = q.add({...config("b",20), dependencies:[dep]});
    const c = q.add(config("c"));
    await tick();
    const shared = q.add(dep);
    expect(q.getCurrentLoadingItems()).toEqual([shared,c]);
    shared.finish();
    await tick();
    expect(b.starts).toBe(1);
    expect(a.starts).toBe(0);
    c.finish();
    await tick();
    expect(a.starts).toBe(1);
    expect(shared.starts).toBe(1);
});
it("rejects dependency cycles without queuing a partial graph", async () => {
    const q = new Queue("q",2);
    const a: ILoadItemConfig = config("a");
    a.dependencies = [config("b"),a];
    expect(() => q.add(a)).toThrow(/cycl/i);
    expect(q.items).toEqual([]);
    const standalone = new Item(a);
    standalone.dependencies = [standalone];
    await expect(standalone.start()).rejects.toThrow(/cycl/i);
});
it("does not start a dependent on failure and drains unrelated work", async () => {
    const q = new Queue("q",2);
    const a = q.add({...config("a"),dependencies:[config("b")]});
    const c = q.add(config("c"));
    await tick();
    q.add(config("b")).fail();
    await tick();
    expect(a.starts).toBe(0);
    expect(a.status).toBe(LoadStatus.ERROR);
    c.finish();
    expect(q.pending).toBe(0);
    expect(q.status).toBe(LoadStatus.ERROR);
});
it("pauses siblings on stopOnError and resumes only unfinished work", async () => {
    const q = new Queue("q",2);
    q.stopOnError = true;
    const [a,b,c] = ["a","b","c"].map(id=>q.add(config(id)));
    await tick();
    a.fail();
    expect(a.status).toBe(LoadStatus.ERROR);
    expect(b.status).toBe(LoadStatus.WAIT);
    expect(q.getCurrentLoadingItems()).toEqual([]);
    q.start();
    await tick();
    expect([a.starts,b.starts,c.starts]).toEqual([1,2,1]);
});
it("settles cancellation, invalidates deferred starts and can retry", async () => {
    const item = new Item(config("a"));
    const first = item.start();
    item.stop();
    const second = item.start();
    await expect(first).rejects.toMatchObject({name:"AbortError"});
    await tick();
    expect(item.starts).toBe(1);
    item.finish();
    await second;
});
it("stops every slot, including during synchronous callbacks, and discards late results", async () => {
    const q = new Queue("q",3);
    const list = ["a","b","c","d"].map(id=>q.add(config(id)));
    await tick();
    q.stop();
    list[1].finish();
    expect(LoadResourcesCache.get("b")).toBeUndefined();
    q.start();
    await tick();
    q.destruction();
    list.forEach(i => i.finish());
    expect(q.getCurrentLoadingItems()).toEqual([]);
    expect(list.map(i=>i.starts)).toEqual([2,2,2,0]);
    expect(LoadResourcesCache.get("a")).toBeUndefined();
});
it("does not mutate configs, lose group membership, or conflate two IDs", async () => {
    const m = new Manager();
    const q = new Queue("parallel",2);
    m.addLoader(q);
    const input = Object.freeze({...config("first"),loader:q.id, loadGroups:["one"]});
    const a = m.load(input) as Item;
    expect(m.load({...input,loadGroups:["two"]})).toBe(a);
    const b = m.load({...input,id:"alias"}) as Item;
    await tick();
    a.finish(); b.finish();
    expect(input.loadGroups).toEqual(["one"]);
    expect(m.getGroup("default").getAllItems()).toHaveLength(2);
    expect(m.getGroup("two").getAllItems()).toEqual([a]);
    expect(m.getLoadStatusForGroups("one")).toBe(LoadStatus.COMPLETE);
    expect(LoadResourcesCache.get("alias")).toBe("alias");
});
it("keeps direct promise consumers inside the queue limit", async () => {
    const q = new Queue("q",2);
    const [a,b,c] = ["a","b","c"].map(id=>q.add(config(id)));
    const all = Promise.all([a.start(),b.start(),c.start()]);
    await tick();
    expect(c.starts).toBe(0);
    b.finish();
    await tick();
    expect(c.starts).toBe(1);
    c.finish(); a.finish();
    await all;
    expect(q.pending).toBe(0);
});
it("stays paused when another item is added and settles queued promises", async () => {
    const q = new Queue("q");
    q.add(config("first"));
    const waiting = q.add(config("second")).start();
    q.stop();
    q.add(config("third"));
    await expect(waiting).rejects.toMatchObject({name:"AbortError"});
    expect(q.getCurrentLoadingItems()).toEqual([]);
    q.start();
    expect(q.getCurrentLoadingItems()).toHaveLength(1);
});
it("reuses the promise during synchronous state notifications and cannot restart a stopped attempt", async () => {
    const q = new Queue("q", 2);
    q.autoStartOnAdd = false;
    const a = q.add(config("a"));
    const b = q.add(config("b"));
    let attempted: Promise<void>;
    const listen = () => {
        if (q.status !== LoadStatus.LOADING || attempted) return;
        attempted = a.start();
        q.stop();
    };
    q.addEventListener("LoadStatusEvent.STATUS_CHANGE",listen);
    q.start();
    await expect(attempted).rejects.toMatchObject({name:"AbortError"});
    await tick();
    expect([a.starts,b.starts]).toEqual([0,0]);
    q.start();
    await tick();
    expect([a.starts,b.starts]).toEqual([1,1]);
});
it("does not drop a newly queued item when completion synchronously mutates the queue", async () => {
    const q = new Queue("q",2);
    const a = q.add(config("a"));
    const b = q.add(config("b"));
    let c: Item;
    a.addEventListener(LoadEvent.COMPLETE, () => { c = q.add(config("c",100)); });
    await tick();
    a.finish();
    await tick();
    expect(q.getCurrentLoadingItems()).toEqual([b,c]);
    expect(c.starts).toBe(1);
    b.finish();
    c.finish();
    expect(q.progress).toBe(1);
});
it("settles a stopped standalone dependency wait without starting the cancelled parent", async () => {
    const parent = new Item(config("parent"));
    const dependency = new Item(config("dep"));
    parent.dependencies = [dependency];
    const first = parent.start();
    await tick();
    parent.stop();
    dependency.finish();
    await expect(first).rejects.toMatchObject({name:"AbortError"});
    await tick();
    expect(parent.starts).toBe(0);
    const second = parent.start();
    await tick();
    expect(parent.starts).toBe(1);
    parent.finish();
    await second;
});
it("rejects conflicting IDs before partially enqueuing dependencies", () => {
    const q = new Queue("q",2);
    const dep = config("shared");
    expect(() => q.add({...config("a"),dependencies:[dep,{...dep,src:"different"}]})).toThrow(/conflict/i);
    expect(q.items).toEqual([]);
});
it("cleans up the remaining slots even when one adapter fails to stop", async () => {
    const q = new Queue("q",2);
    const a = q.add(config("a"));
    const b = q.add(config("b"));
    await tick();
    vi.spyOn(a as any,"internalStop").mockImplementation(() => { throw Error("cleanup"); });
    expect(() => q.stop()).toThrow("cleanup");
    expect([a.status,b.status]).toEqual(["WAIT","WAIT"]);
    expect(q.getCurrentLoadingItems()).toEqual([]);
});
it("rolls back a batch whose adapter fails to construct", () => {
    const q = new Queue("queue",2);
    const first = new Item(config("dep"));
    vi.spyOn(AbstractLoadFactory.instance,"createItem")
        .mockReturnValueOnce(first)
        .mockImplementationOnce(() => { throw new Error("initialization failed"); });
    expect(() => q.add({...config("a"), dependencies:[config("dep")]})).toThrow("initialization failed");
    expect(q.pending).toBe(0);
    expect(first.isDisposed).toBe(true);
});

it("finishes disposal even if a group reenters and an item throws", () => {
    class TestQueue extends Queue { get loadGroup() { return this.group; } }
    const queue = new TestQueue("disposal");
    queue.autoStartOnAdd = false;
    const first = queue.add(config("a")), second = queue.add(config("b"));
    const group = queue.loadGroup;
    const dispose = vi.fn(() => { group.destruction(); throw Error("group failure"); });
    group.addEventListener(LoadEvent.DISPOSE, dispose);
    vi.spyOn(first, "destruction").mockImplementation(() => { throw Error("item failure"); });
    expect(() => queue.destruction()).toThrow("group failure");
    queue.destruction();
    expect(dispose).toHaveBeenCalledOnce();
    expect(group.isDisposed).toBe(true);
    expect(first.destruction).toHaveBeenCalledOnce();
    expect(second.isDisposed).toBe(true);
    expect(queue.items).toEqual([]);
});

it("notifies disposal once and rejects restarts even from a disposal listener", async () => {
    const item = new Item(config("reentrant"));
    let restart: Promise<void>;
    const dispose = vi.fn(() => {
        item.destruction();
        restart = item.start();
    });
    item.addEventListener(LoadEvent.DISPOSE, dispose);
    item.destruction();
    expect(dispose).toHaveBeenCalledOnce();
    await expect(restart!).rejects.toThrow("disposed");
    expect(item.isDisposed).toBe(true);
});

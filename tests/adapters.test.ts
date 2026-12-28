import {afterEach, expect, it, vi} from "vitest";
import {Assets, DOMAdapter} from "pixi.js";
import {Loader} from "../src/load/abstract/Loader";
import {LoadManager} from "../src/load/preloadjspixihowler/PreloadjsPixiLoadManager";
import {FileLoadItem} from "../src/load/preloadjspixihowler/item/FileLoadItem";
import {FontLoadItem} from "../src/load/preloadjspixihowler/item/FontLoadItem";
import {LoadResourcesCache} from "../src/load/abstract/LoadResourcesCache";

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    LoadResourcesCache.reset();
});

it("runs two real Pixi JSON parsers concurrently and dispatches the next fetch in completion order", async () => {
    const adapter = DOMAdapter.get();
    vi.spyOn(adapter,"getBaseUrl").mockReturnValue("https://assets.example/");
    const pending = new Map<string,(response: Response)=>void>();
    const fetch = vi.spyOn(adapter,"fetch").mockImplementation(url => new Promise(resolve => {
        pending.set(String(url).split("/").pop()!,resolve);
    }));
    await Assets.init({skipDetections:true});
    const manager = new LoadManager();
    const loader = new Loader("parallel",2);
    manager.addLoader(loader);
    manager.addSubstituteParams({ext:"json"});
    const items = ["first","second","third"].map(id =>
        manager.load({id,src:id+".{ext}",loader:loader.id}));
    await vi.waitFor(() => expect(pending.size).toBe(2));
    expect([...pending.keys()].sort()).toEqual(["first.json","second.json"]);
    pending.get("second.json")!(Response.json({id:2}));
    await vi.waitFor(() => expect(pending.size).toBe(3));
    expect(items.map(item=>item.status)).toEqual(["LOADING","COMPLETE","LOADING"]);
    pending.get("third.json")!(Response.json({id:3}));
    pending.get("first.json")!(Response.json({id:1}));
    await vi.waitFor(() => expect(loader.status).toBe("COMPLETE"));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(items.map(item=>item.data.id)).toEqual([1,2,3]);
    expect(loader.progress).toBe(1);
    manager.destruction();
});

it("ignores stale progress and results from a previous Pixi request after restart", async () => {
    const requests: Array<{progress:Function, resolve:Function}> = [];
    vi.spyOn(Assets,"add").mockImplementation(()=>{});
    vi.spyOn(Assets,"load").mockImplementation((_, progress: any) =>
        new Promise(resolve => requests.push({progress,resolve})));
    const item = new FileLoadItem({id:"late",src:"late.json"});
    const first = item.start();
    await Promise.resolve();
    item.stop();
    const second = item.start();
    await expect(first).rejects.toMatchObject({name:"AbortError"});
    requests[0].progress(1);
    requests[0].resolve("old");
    await Promise.resolve();
    expect(item.progress).toBe(0);
    expect(LoadResourcesCache.get("late")).toBeUndefined();
    requests[1].resolve("new");
    await second;
    expect(item.data).toBe("new");
});

const load = vi.hoisted(() => vi.fn());
vi.mock("webfontloader", () => ({default:{load}}));
it("removes pending font probes, rules and timers on stop and ignores stale callbacks", async () => {
    vi.useFakeTimers();
    const nodes = new Set();
    const parent = {appendChild:(node: unknown) => nodes.add(node)};
    vi.stubGlobal("document", {head:parent,body:parent,createElement:()=>({
        style:{},sheet:{insertRule:vi.fn()},remove(){ nodes.delete(this); }
    })});
    const item = new FontLoadItem({id:"font",src:"test.woff",fontFace:{"font-family":"test"}} as any);
    const first = item.start();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    const config = load.mock.calls[0][0];
    config.fontloading();
    config.fontactive("old");
    expect(nodes.size).toBe(2);
    item.stop();
    await expect(first).rejects.toMatchObject({name:"AbortError"});
    expect(nodes.size).toBe(0);
    const second = item.start();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    config.fontinactive("old");
    vi.advanceTimersByTime(600);
    expect(item.status).toBe("LOADING");
    load.mock.calls[1][0].fontactive("new");
    vi.advanceTimersByTime(500);
    await second;
    expect(item.data).toBe("new");
    expect(nodes.size).toBe(1);
});
it("keeps URL substitutions scoped to the originating manager", async () => {
    const add = vi.spyOn(Assets,"add").mockImplementation(()=>{});
    const a = new LoadManager(), b = new LoadManager();
    a.addSubstituteParams({lang:"en"});
    b.addSubstituteParams({lang:"fr"});
    const input = Object.freeze({id:"a",src:"{lang}.json"});
    a.load(input);
    b.load({...input,id:"b"});
    expect(add.mock.calls.map(([asset])=>asset)).toEqual([
        {alias:"a",src:"en.json"},{alias:"b",src:"fr.json"}
    ]);
    a.destruction(); b.destruction();
});
it("settles commands waiting for disposed managers, including never-started queue items", async () => {
    const {ServiceLocator} = await import("../src/servicelocator/ServiceLocator");
    const {LoadItemCommand} = await import("../src/load/abstract/commands/LoadItemCommand");
    const {WaitGroupLoadingCompleteCommand} = await import("../src/load/abstract/commands/WaitGroupLoadingCompleteCommand");
    vi.spyOn(Assets,"add").mockImplementation(()=>{});
    ServiceLocator.add(LoadManager,{isSingleton:true});
    const manager = ServiceLocator.getInstance(LoadManager);
    manager.getAllLoaders()[0].autoStartOnAdd = false;
    const command = new LoadItemCommand({id:"pending",src:"pending.json"});
    const group = new WaitGroupLoadingCompleteCommand("default");
    const results = Promise.allSettled([command.execute(),group.execute()]);
    ServiceLocator.reset();
    expect((await results).map(result=>result.status)).toEqual(["rejected","rejected"]);
    expect(command.isExecuting || group.isExecuting).toBe(false);
});
it("terminating a batch releases child listeners without destroying shared items", async () => {
    const {ServiceLocator} = await import("../src/servicelocator/ServiceLocator");
    const {LoadItemsListCommand} = await import("../src/load/abstract/commands/LoadItemsListCommand");
    vi.spyOn(Assets,"add").mockImplementation(()=>{});
    ServiceLocator.add(LoadManager,{isSingleton:true});
    const manager = ServiceLocator.getInstance(LoadManager);
    manager.getAllLoaders()[0].autoStartOnAdd = false;
    const command = new LoadItemsListCommand([{id:"one",src:"one.json"},{id:"two",src:"two.json"}]);
    const result = command.execute();
    const item = manager.getLoadItem("one");
    const remove = vi.spyOn(item,"removeEventListener");
    command.terminate();
    await expect(result).rejects.toBe("TERMINATE");
    expect(remove).toHaveBeenCalledTimes(2);
    expect(item.isDisposed).toBe(false);
    ServiceLocator.reset();
});

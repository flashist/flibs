import {expect, it, vi, afterEach} from "vitest";
import {Container, Graphics} from "pixi.js";
import {FContainer} from "../src/display/pixijs/custom/display/FContainer";
import {FStage} from "../src/display/pixijs/custom/display/FStage";
import {DisplayResizeTools} from "../src/display/pixijs/display/tools/DisplayResizeTools";
import {InputManager} from "../src/input/pixijs/InputManager";
import {InputManagerEvent} from "../src/input/pixijs/InputManagerEvent";
import {FApp} from "../src/display/pixijs/custom/FApp";
import {App} from "../src/display/pixijs/App";

it("inserts before and after without skipping neighbors, including same-parent moves", () => {
    const root = new FContainer();
    const [a,b,c,x] = ["a","b","c","x"].map(label => new Container({label}));
    root.addChild(a,b,c);
    root.addChildBefore(x,c);
    root.addChildAfter(a,c);
    root.addChildBefore(b,a);
    root.addChildAfter(a,a);
    root.addChildBefore(x,new Container());
    expect(root.children.map(child=>child.label)).toEqual(["x","c","b","a"]);
    root.destruction();
    root.destruction();
});
it("clears every sibling's stage while another sibling destroys itself", () => {
    const stage = new class extends FStage {}();
    const root = new FContainer();
    const a = new FContainer(), b = new FContainer();
    a.isNeedToDestructOnRemoveFromStage = true;
    root.addChild(a,b);
    stage.addChild(root);
    expect(b.stage).toBe(stage);
    stage.removeChild(root);
    expect(a.destroyed).toBe(true);
    expect(b.stage).toBeNull();
});
it("scales repeatedly using the original dimensions", () => {
    const g = new Graphics().rect(0,0,200,100).fill(0);
    for (let i=0;i<4;i++) {
        DisplayResizeTools.scaleObject(g,100,100);
        expect(g.width).toBe(100);
        expect(g.height).toBe(50);
    }
    expect(DisplayResizeTools.getScale(0,0,100,100,{upscaleAllowed:true})).toBe(1);
    g.destroy();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});
it("hands input over only after init, cancels holds and releases keys and listeners", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document",new EventTarget());
    vi.stubGlobal("window",new EventTarget());
    vi.spyOn(App.prototype,"init").mockImplementation(async function(this: App) {
        Object.assign(this,{ticker:{add:vi.fn(),remove:vi.fn()},renderer:{}});
    });
    vi.spyOn(App.prototype,"destroy").mockImplementation(() => {});
    const first = new FApp();
    await first.init();
    const manager = InputManager.instance;
    const tick = () => (vi.mocked(first.ticker.add).mock.calls[0][0] as Function).call(manager);
    const key = (type:string) => document.dispatchEvent(Object.assign(new Event(type),{code:"KeyA"}));
    key("keydown");
    expect(manager.checkIfKeyCodeJustPressed("KeyA")).toBe(true);
    tick();
    key("keydown");
    expect(manager.checkIfKeyCodeDown("KeyA")).toBe(true);
    expect(manager.checkIfKeyCodeJustPressed("KeyA")).toBe(false);
    key("keyup");
    expect(manager.checkIfKeyCodeJustReleased("KeyA")).toBe(true);
    tick();
    expect(manager.checkIfKeyCodeJustReleased("KeyA")).toBe(false);
    const pointer = {pointerId:1,globalX:3,globalY:4} as any;
    const hold = vi.fn();
    manager.addEventListener(InputManagerEvent.HOLD_START,hold);
    first.stage.emit("pointermove",pointer);
    expect(manager.getActivePointers()).toEqual([]);
    first.stage.emit("pointerdown",pointer);
    first.stage.emit("pointerdown",{...pointer,pointerId:2});
    vi.advanceTimersByTime(600);
    expect(hold).not.toHaveBeenCalled();
    first.stage.emit("pointerupoutside",pointer);
    first.stage.emit("pointercancel",{...pointer,pointerId:2});
    expect(manager.getActivePointers()).toEqual([]);
    first.stage.emit("pointerdown",pointer);
    pointer.globalX = 42;
    vi.advanceTimersByTime(600);
    expect(hold.mock.calls[0][0].nativeEvent.globalX).toBe(3);
    key("keydown");
    window.dispatchEvent(new Event("blur"));
    expect(manager.checkIfKeyCodeDown("KeyA")).toBe(false);
    expect(manager.getActivePointers()).toEqual([]);
    const replacement = new FApp();
    expect(FApp.instance).toBe(first);
    await replacement.init();
    expect(InputManager.instance).toBe(manager);
    expect(first.stage.listenerCount("pointerdown")).toBe(0);
    expect(first.ticker.remove).toHaveBeenCalledOnce();
    expect(replacement.stage.listenerCount("pointerdown")).toBe(1);
    first.destroy();
    expect(FApp.instance).toBe(replacement);
    replacement.destroy();
    expect(FApp.instance).toBeNull();
    expect(replacement.stage.listenerCount("pointerdown")).toBe(0);
    manager.destruction();
});
it("preserves the current app when another renderer fails to initialize", async () => {
    vi.spyOn(App.prototype,"init").mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("init failed"));
    const a = new FApp();
    await a.init();
    const b = new FApp();
    await expect(b.init()).rejects.toThrow("init failed");
    expect(FApp.instance).toBe(a);
    b.destroy();
    a.destroy();
    expect(FApp.instance).toBeNull();
});

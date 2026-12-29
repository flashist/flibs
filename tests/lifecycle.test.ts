import {afterEach, expect, it, vi} from "vitest";
import {Container} from "pixi.js";
import {FContainer} from "../src/display/pixijs/custom/display/FContainer";
import {FStage} from "../src/display/pixijs/custom/display/FStage";
import {ServiceLocator} from "../src/servicelocator/ServiceLocator";

class Stage extends FStage {}
class View extends FContainer {
    readonly release = vi.fn();
    readonly legacy = vi.fn();
    readonly enter = vi.fn();
    readonly leave = vi.fn();
    override destruction() {
        this.legacy();
        super.destruction();
    }
    protected override onDestroy() { this.release(); }
    protected override onAddedToStage() { super.onAddedToStage(); this.enter(); }
    protected override onRemovedFromStage() { super.onRemovedFromStage(); this.leave(); }
}

afterEach(() => ServiceLocator.reset());

it.each(["destruction", "destroy", "recursive"] as const)("releases once via %s, even on re-entry", mode => {
    const stage = new Stage(), parent = new FContainer(), view = new View(), leaf = new Container();
    stage.addChild(parent);
    parent.addChild(view);
    view.addChild(leaf);
    view.release.mockImplementation(() => {
        expect(view.destroyed).toBe(false);
        expect(leaf.destroyed).toBe(false);
        view.destroy();
    });
    if (mode === "recursive") parent.destruction();
    else view[mode]();
    view.destroy();
    expect(view.release).toHaveBeenCalledOnce();
    expect(view.legacy).toHaveBeenCalledTimes(mode === "destruction" ? 1 : 0);
    expect(view.leave).toHaveBeenCalledOnce();
    expect(leaf.destroyed).toBe(mode !== "destroy");
});

it("survives plain Pixi wrappers moving on and off stage and releases subscriptions", () => {
    const stage = new Stage(), root = new FContainer(), a = new Container(), b = new Container(), view = new View();
    b.addChild(view);
    a.addChild(b);
    root.addChild(a);
    stage.addChild(root);
    expect(view.stage).toBe(stage);
    a.removeFromParent();
    expect(view.stage).toBeNull();
    stage.addChild(a);
    b.removeFromParent();
    root.addChild(b);
    root.removeFromParent();
    expect(view.enter).toHaveBeenCalledTimes(3);
    expect(view.leave).toHaveBeenCalledTimes(3);
    expect(view.release).not.toHaveBeenCalled();
    view.destruction();
    for (const wrapper of [a, b]) {
        expect(wrapper.listenerCount("added")).toBe(0);
        expect(wrapper.listenerCount("removed")).toBe(0);
    }
});

it("ignores offstage moves and preserves synchronous removal by default", () => {
    const root = new FContainer(), view = new View();
    view.isNeedToDestructOnRemoveFromStage = true;
    root.addChild(view);
    root.removeChild(view);
    expect(view.destroyed).toBe(false);
    const stage = new Stage();
    stage.addChild(view);
    view.removeFromParent();
    expect(view.destroyed).toBe(true);
    expect(view.legacy).toHaveBeenCalledOnce();
});

it("allows synchronous reparenting when deferred removal is enabled", async () => {
    const stage = new Stage(), a = new FContainer(), b = new FContainer(), v = new View();
    stage.addChild(a,b);
    v.isNeedToDestructOnRemoveFromStage = v.deferDestructionOnRemoveFromStage = true;
    a.addChild(v);
    b.addChild(v);
    await Promise.resolve();
    expect(v.destroyed).toBe(false);
    expect(v.stage).toBe(stage);
    b.removeFromParent();
    await Promise.resolve();
    expect(v.release).toHaveBeenCalledOnce();
});

it("keeps recursive Pixi options even with automatic removal", () => {
    const stage = new Stage(), p = new FContainer(), v = new View(), leaf = new Container();
    const destroy = vi.spyOn(leaf, "destroy");
    v.isNeedToDestructOnRemoveFromStage = true;
    stage.addChild(p);
    p.addChild(v);
    v.addChild(leaf);
    const options = {children:true, texture:true, textureSource:true};
    p.destroy(options);
    expect(destroy).toHaveBeenCalledExactlyOnceWith(options);
    expect(v.release).toHaveBeenCalledOnce();
});

it("finishes sibling cleanup and deactivates mediators before rethrowing", () => {
    const stage = new Stage(), p = new FContainer(), a = new View(), b = new View();
    const end = vi.fn();
    class Mediator {
        owner!: View;
        onActivatorStart(view: View) { this.owner = view; }
        onActivatorEnd() { end(); if (this.owner === b) throw Error("deactivate"); }
    }
    ServiceLocator.add(View, {activateeConstructors:[Mediator]});
    stage.addChild(p);
    p.addChild(a,b);
    b.release.mockImplementation(() => { throw Error("cleanup"); });
    expect(() => p.destruction()).toThrow("deactivate");
    expect(p.parent).toBeNull();
    expect(end).toHaveBeenCalledTimes(2);
    for (const view of [a,b]) {
        expect(view.destroyed).toBe(true);
        expect(view.release).toHaveBeenCalledOnce();
        expect(view.stage).toBeNull();
    }
});

it("releases debug references without clearing another owner or a borrowed service", () => {
    class Screen {}
    class Shared {}
    const globals: Record<string, unknown> = {Screen:"original", Shared:null};
    vi.stubGlobal("window", globals);
    try {
        ServiceLocator.add(Shared, {isSingleton:true});
        const first = ServiceLocator.startInit({debug:true});
        const shared = ServiceLocator.getInstance(Shared);
        ServiceLocator.getInstance(Screen);
        const second = ServiceLocator.startInit({debug:true});
        const next = ServiceLocator.getInstance(Screen);
        globals.Shared = "external";
        first();
        expect(globals.Screen).toBe(next);
        expect(globals.Shared).toBe("external");
        second();
        expect(globals.Screen).toBe("original");
        expect(ServiceLocator.getInstance(Shared)).toBe(shared);
        expect(globals.Shared).toBe("external");
    } finally {
        vi.unstubAllGlobals();
    }
});

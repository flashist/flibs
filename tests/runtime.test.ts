import {afterEach, expect, it, vi} from "vitest";
import {gsap} from "gsap";
import {BaseDataVO} from "../src/base/data/BaseDataVO";
import {BaseDataVOEvent} from "../src/base/data/BaseDataVOEvent";
import {LocaleManager} from "../src/locale/LocaleManager";
import {ServiceLocator as services} from "../src/servicelocator/ServiceLocator";
import {AbstractSoundsManager} from "../src/sounds/abstract/AbstractSoundsManager";
import {AbstractSound} from "../src/sounds/abstract/AbstractSound";

afterEach(() => services.reset());

class Data extends BaseDataVO {
    protected explicitSourcePropertyNames = ["type"];
    protected addSourcePropertyNames = ["id","type"];
    protected copyAsLinkPropertyNames = ["target"];
    target: {value:number};
    calls = 0;
    private _value = 0;
    get value() { return this._value; }
    set value(n: number) { this.calls++; this._value = n; }
    get names() { return this.explicitSourcePropertyNames; }
}

it("uses one setter call and keeps the serialization list stable", () => {
    const data = new Data();
    data.update({value: 5});
    expect(data.calls).toBe(1);
    for (let i=0;i<100;i++) expect(data.sourceJsonObj).toEqual({type:"",id:"",value:5});
    expect(data.names).toEqual(["type"]);
});
it("never merges into a former linked target and observes reference changes", () => {
    const data = new Data();
    const onChange = vi.fn();
    data.addEventListener(BaseDataVOEvent.CHANGE,onChange);
    const old = {value:1}, target = {value:2};
    data.update({target:old});
    data.update({target});
    data.update({target});
    expect(old.value).toBe(1);
    expect(data.target).toBe(target);
    expect(onChange).toHaveBeenCalledTimes(2);
});
it("keeps nested data and event subscriptions independent", () => {
    const a = new BaseDataVO({id:"a",data:{x:1}});
    const b = new BaseDataVO();
    const change = vi.fn();
    a.addEventListener(BaseDataVOEvent.CHANGE,change);
    b.update(a);
    b.update({id:"b"});
    expect(change).not.toHaveBeenCalled();
    expect(b.sourceJsonObj).toEqual({type:"",id:"b",data:{x:1}});
});
it("resolves empty, missing, linked and cyclic locale keys", () => {
    const m = new LocaleManager();
    expect(m.findAllUniqueCharactersForCurrentLocale()).toEqual([]);
    m.addLocaleTexts({texts:{empty:"", name:"global",hello:"Hi @person.name@ {n}",person:{name:"Jane"},a:"@b@",b:"@a@"}},"en");
    expect(m.getText("empty")).toBe("");
    expect(m.getText("missing.name")).toBe("missing.name");
    expect(m.getText("hello",{n:2})).toBe("Hi Jane 2");
    expect(m.getText("a")).toBe("a");
    expect(m.getText("b")).toBe("b");
    expect(m.getText("toString")).toBe("toString");
});
it("passes ID arguments, inherits singleton registration, rejects cycles and releases services once", () => {
    class A { destruction=vi.fn(); constructor(public name:string) {} }
    class B extends A {}
    services.add(A,{id:"test",isSingleton:true});
    services.add(B,Object.freeze({toSubstitute:A}));
    const item = services.getInstanceById<A>("test","first");
    expect(item).toBeInstanceOf(B);
    expect(item.name).toBe("first");
    expect(services.getInstance(A)).toBe(item);
    expect(() => services.add(A,{toSubstitute:B})).toThrow(/cyclic/i);
    services.reset();
    expect(item.destruction).toHaveBeenCalledOnce();
    expect(services.getInstanceById("test")).toBeNull();
});
it("rolls back a partial activation and preserves the first error", () => {
    class Owner {}
    const end = vi.fn();
    class Good { onActivatorStart() {} onActivatorEnd = end; }
    class Bad { onActivatorStart() { throw new Error("startup"); } onActivatorEnd() { throw new Error("cleanup"); } }
    const owner = new Owner();
    services.add(Owner,{activateeConstructors:[Good,Bad]});
    expect(() => services.processItemOnActivate(owner)).toThrow("startup");
    services.processItemOnDeactivate(owner);
    expect(end).toHaveBeenCalledOnce();
});
it("continues teardown after a throwing hook without retaining duplicate activations", () => {
    class Owner {}
    const end = vi.fn();
    class Good { onActivatorStart() {} onActivatorEnd = end; }
    class Bad { onActivatorStart() {} onActivatorEnd() { throw new Error("cleanup"); } }
    services.add(Owner,{activateeConstructors:[Bad,Good]});
    const owner = new Owner();
    services.processItemOnActivate(owner);
    services.processItemOnActivate(owner);
    expect(() => services.processItemOnDeactivate(owner)).toThrow("cleanup");
    services.processItemOnDeactivate(owner);
    expect(end).toHaveBeenCalledOnce();
});

class Manager extends AbstractSoundsManager {
    protected internalSetVolume() {}
}
class Sound extends AbstractSound {
    value = 1;
    getVolume() { return this.value; }
    protected internalSetVolume(n:number) { this.value=n; }
    play() {}
    stop() {}
}
it.each([new Manager(),new Sound({id:"test",src:"test"})])("finishes volume fades without killing unrelated animations", sound => {
    const done = vi.fn();
    sound.tweenVolume(0,10,done);
    const tween = gsap.getTweensOf(sound)[0];
    tween.progress(.25);
    expect(gsap.getTweensOf(sound)).toContain(tween);
    tween.progress(1);
    expect(done).toHaveBeenCalledOnce();
    expect(sound.getVolume()).toBe(0);
    const other = gsap.to(sound,{duration:10,onComplete:vi.fn()});
    sound.tweenVolume(1,10,done);
    sound.setVolume(.5);
    expect(gsap.getTweensOf(sound)).toEqual([other]);
    sound.tweenVolume(1,10,done);
    sound.destruction();
    expect(gsap.getTweensOf(sound)).toEqual([other]);
    other.kill();
});

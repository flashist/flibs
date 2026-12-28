import type {IConstructor} from "@flashist/fcore";
import type {IServiceLocatorOptions} from "./IServiceLocatorOptions";
import type {IActivatee} from "./IActivatee";
import type {ICreateConfig} from "./ICreateConfig";

interface Injection {
    item: IConstructor;
    config?: ICreateConfig;
    substitution?: IConstructor;
    singletonInstance?: any;
}

export class ServiceLocator {
    private static config: IServiceLocatorOptions = {};
    private static readonly injections = new Map<IConstructor, Injection>();
    private static readonly ids = new Map<string, IConstructor>();
    private static readonly active = new Map<object, IActivatee[]>();
    private static readonly debugValues = new Map<string, unknown>();

    static startInit(config: IServiceLocatorOptions = {}): void {
        ServiceLocator.config = {...config};
    }

    static activate(): void {
        for (const injection of Array.from(ServiceLocator.injections.values())) {
            if (injection.config?.forceCreation) ServiceLocator.getInstance(injection.item);
        }
    }

    static add(item: IConstructor, config: ICreateConfig = {}): void {
        const injection = ServiceLocator.getInjection(item);
        let inherited: ICreateConfig;
        if (config.toSubstitute) {
            const target = ServiceLocator.getInjection(config.toSubstitute);
            if (target === injection) {
                if (item === config.toSubstitute || item !== injection.item) {
                    throw new Error("Cyclic service substitution");
                }
                // The same substitution can be registered again during initialization.
                inherited = ServiceLocator.injections.get(config.toSubstitute)?.config;
            } else {
                inherited = target.config;
                target.substitution = item;
            }
        }
        const activatees = [...(config.activateeConstructors ?? []), ...(inherited?.activateeConstructors ?? [])];
        injection.config = {...inherited, ...config, activateeConstructors: Array.from(new Set(activatees))};
        // Preserve first-registration precedence, including inherited IDs.
        ServiceLocator.ids.clear();
        for (const entry of ServiceLocator.injections.values()) {
            const id = entry.config?.id;
            if (id !== undefined && !ServiceLocator.ids.has(id)) ServiceLocator.ids.set(id, entry.item);
        }
    }

    private static getInjection(item: IConstructor): Injection {
        let result = ServiceLocator.injections.get(item);
        if (!result) {
            result = {item};
            ServiceLocator.injections.set(item, result);
        }
        while (result.substitution) result = ServiceLocator.injections.get(result.substitution);
        return result;
    }

    static getInstance<T>(item: IConstructor<T>, ...args: ConstructorParameters<IConstructor<T>>): T {
        const injection = ServiceLocator.getInjection(item);
        const result = injection.config?.isSingleton
            ? (injection.singletonInstance ??= new injection.item(...args))
            : new injection.item(...args);
        if (ServiceLocator.config.debug && typeof window !== "undefined") {
            ServiceLocator.debugValues.set(item.name, result);
            Reflect.set(window, item.name, result);
        }
        return result;
    }

    static getInstanceById<T>(id: string, ...args: ConstructorParameters<IConstructor<T>>): T {
        const item = ServiceLocator.ids.get(id);
        return item ? ServiceLocator.getInstance(item, ...args) : null;
    }

    static processItemOnActivate(item: any): void {
        if (!item?.constructor || ServiceLocator.active.has(item)) return;
        const constructors = ServiceLocator.getInjection(item.constructor).config?.activateeConstructors;
        if (!constructors?.length) return;
        const list: IActivatee[] = [];
        ServiceLocator.active.set(item, list);
        try {
            for (const ctor of constructors) {
                const instance = ServiceLocator.getInstance(ctor);
                list.push(instance);
                instance.onActivatorStart(item);
                if (ServiceLocator.active.get(item) !== list) break;
            }
        } catch (error) {
            try { ServiceLocator.processItemOnDeactivate(item); }
            catch { /* Preserve the original activation error. */ }
            throw error;
        }
    }

    static processItemOnDeactivate(item: any): void {
        const list = ServiceLocator.active.get(item);
        if (!list) return;
        ServiceLocator.active.delete(item);
        ServiceLocator.cleanup(list.map(instance => () => instance.onActivatorEnd()));
    }

    private static cleanup(actions: (() => void)[]): void {
        const errors: unknown[] = [];
        for (const action of actions) {
            try { action(); } catch (error) { errors.push(error); }
        }
        if (errors.length) throw errors[0];
    }

    /** Explicit shutdown only. Starting initialization does not reset existing services. */
    static reset(): void {
        const actions = Array.from(ServiceLocator.active.keys(), item =>
            () => ServiceLocator.processItemOnDeactivate(item));
        for (const injection of Array.from(ServiceLocator.injections.values()).reverse()) {
            const instance = injection.singletonInstance;
            if (typeof instance?.destruction === "function") actions.push(() => instance.destruction());
        }
        try {
            ServiceLocator.cleanup(actions);
        } finally {
            for (const [key,value] of ServiceLocator.debugValues) {
                if (Reflect.get(window,key) === value) Reflect.deleteProperty(window,key);
            }
            ServiceLocator.debugValues.clear();
            ServiceLocator.active.clear();
            ServiceLocator.injections.clear();
            ServiceLocator.ids.clear();
            ServiceLocator.config = {};
        }
    }
}

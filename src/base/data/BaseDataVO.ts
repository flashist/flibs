import { ObjectTools, BaseEventDispatcher } from "@flashist/fcore";

import type { IGenericObjectVO } from "../../model/generic/IGenericObjectVO";
import { BaseDataVOEvent } from "./BaseDataVOEvent";

export class BaseDataVO extends BaseEventDispatcher implements IGenericObjectVO {

    public type: string = "";
    public id: string = "";

    protected explicitSourcePropertyNames: string[] = [];
    protected ignoreSourcePropertyNames: string[] = [];
    protected addSourcePropertyNames: string[] = [];
    protected copyAsLinkPropertyNames: string[] = [];

    constructor(sourceData?: any, ...args: unknown[]) {
        super(sourceData, ...args);

        this.ignoreSourcePropertyNames.push(
            "eventEmitter",
            "explicitSourcePropertyNames",
            "ignoreSourcePropertyNames",
            "addSourcePropertyNames",
            "copyAsLinkPropertyNames"
        );

        if (sourceData) {
            this.update(sourceData);
        }
    }

    update(source: Partial<this>): void {
        if (!source || source === this) return;
        const links = this.copyAsLinkPropertyNames;
        let changed = false;
        if (!links.length) {
            changed = ObjectTools.copyProps(this, source);
        } else {
            // Exclude references before merging so an old target is never modified.
            const values: Record<string, unknown> = Object.create(null);
            for (const name of Object.keys(source)) {
                const key = name as keyof this;
                if (!links.includes(name) || name === "__proto__") {
                    values[name] = source[key];
                } else if (!Object.is(this[key], source[key])) {
                    this[key] = source[key];
                    changed = true;
                }
            }
            changed = ObjectTools.copyProps(this, values) || changed;
        }
        if (changed) this.dispatchEvent(BaseDataVOEvent.CHANGE);
    }

    public get sourceJsonObj(): Partial<this> {
        const names = new Set(this.explicitSourcePropertyNames?.length
            ? this.explicitSourcePropertyNames : Object.keys(this));
        for (const name of this.addSourcePropertyNames) names.add(name);
        const proto = Object.getPrototypeOf(this);
        for (const name of Object.getOwnPropertyNames(proto)) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            if (descriptor?.get && descriptor.set) {
                names.add(name);
                names.delete("_" + name);
            }
        }
        for (const name of this.ignoreSourcePropertyNames) names.delete(name);
        const result: Partial<this> = {};
        for (const name of Array.from(names).sort()) {
            const key = name as keyof this;
            if (name !== "__proto__" && this.copyAsLinkPropertyNames.includes(name)) {
                result[key] = this[key];
            } else {
                ObjectTools.copySingleProp(result, this, name);
            }
        }
        return result;
    }

    public get sourceJsonText(): string {
        return JSON.stringify(this.sourceJsonObj);
    }
}

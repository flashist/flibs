import { ObjectTools, StringTools } from "@flashist/fcore";
import { getInstance } from "../servicelocator/ServiceLocatorShortcuts";

import { ILocaleConfig } from "./ILocaleConfig";
import { LocaleId } from "./LocaleId";

export class LocaleManager {

    protected localeToIdMap: Record<string, ILocaleConfig>;
    private readonly resolving = new Set<string>();

    private _currentLocaleId: string;
    protected currentLocaleTexts: ILocaleConfig;
    protected defaultLocaleId: string;

    public useTextLinks: boolean = true;

    protected bindMethodReplaceRegExpKeyByStrings: (substring: string, ...params: unknown[]) => string;

    public constructor() {
        this.localeToIdMap = Object.create(null);
        this.bindMethodReplaceRegExpKeyByStrings = this.replaceRegExpKeyByStrings.bind(this);

        this.defaultLocaleId = LocaleId.EN;

        this.setCurrentLocaleId("");
    }

    public addLocaleTexts(data: ILocaleConfig, localeId: string): void {
        // Support adding texts to the old localization
        let oldLocale: ILocaleConfig = {
            texts: Object.create(null)
        };
        if (this.localeToIdMap[localeId]) {
            oldLocale = this.localeToIdMap[localeId];
        }

        Object.assign(
            oldLocale.texts,
            data.texts
        );

        this.localeToIdMap[localeId] = oldLocale;

        this.commitLocaleData();
    }


    public getCurrentLocaleId(): string {
        return this._currentLocaleId;
    }

    public setCurrentLocaleId(value: string) {
        if (value == this._currentLocaleId) {
            return;
        }

        this._currentLocaleId = value;

        this.commitLocaleData();
    }

    public checkIfLocaleExists(localeId: string): boolean {
        return !!this.localeToIdMap[localeId];
    }


    protected commitLocaleData(): void {
        // this.currentLocaleTexts = this.localeToIdMap[this._currentLocaleId];
        let newLocaleTexts = this.localeToIdMap[this._currentLocaleId];
        if (!newLocaleTexts) {
            newLocaleTexts = this.localeToIdMap[this.defaultLocaleId];
        }

        this.currentLocaleTexts = newLocaleTexts;
    }


    public getText(textId: string, params: any = null): string {
        if (this.resolving.has(textId) || this.resolving.size >= 32) return textId;
        let value: unknown = this.currentLocaleTexts?.texts;
        for (const key of textId.split(".")) {
            if (!value || typeof value !== "object" || !Object.prototype.hasOwnProperty.call(value,key)) return textId;
            value = Reflect.get(value, key);
        }
        if (typeof value !== "string") return textId;
        this.resolving.add(textId);
        try {
            return this.format(value, params);
        } finally {
            this.resolving.delete(textId);
        }
    }

    protected format(str: string, params: any = null): string {
        var res: string = str;

        if (this.useTextLinks) {
            // Change links by key L on the specific locales
            res = res.replace(/@([^@]+)@/gi, this.bindMethodReplaceRegExpKeyByStrings);
        }

        //
        if (str && params) {
            res = StringTools.substitute(res, params);
        }

        if (this.useTextLinks) {
            // Check the links with L again
            res = res.replace(/@([^@]+)@/gi, this.bindMethodReplaceRegExpKeyByStrings);
        }

        return res;
    }

    protected replaceRegExpKeyByStrings(substring: string, group1: string, ...args: unknown[]): string {
        // return this.currentLocale.texts[group1];
        return this.getText(group1);
    }

    public findAllUniqueCharactersForCurrentLocale(): string[] {
        if (!this.currentLocaleTexts) return [];
        const allTexts: string[] = [];
        this.getAllTextsOf(this.currentLocaleTexts.texts, allTexts);

        let usedCharactersMap: Record<string, boolean> = {};
        let result: string[] = [];
        for (let singleText of allTexts) {
            const singleCharsList: string[] = Array.from(singleText);
            for (let singleChar of singleCharsList) {
                if (!usedCharactersMap[singleChar]) {
                    usedCharactersMap[singleChar] = true;

                    result.push(singleChar);
                }
            }
        }

        return result;
    }

    protected getAllTextsOf(textNode: any, result: string[]): void {
        for (let singleKey in textNode) {
            let childNode: any = textNode[singleKey];
            if (ObjectTools.isObject(childNode)) {
                this.getAllTextsOf(childNode, result);

            } else if (typeof childNode === "string") {
                result.push(childNode);
            }
        }
    }

}

export function getText(textId: string, params: any = null): string {
    return (getInstance(LocaleManager) as LocaleManager).getText(textId, params);
};
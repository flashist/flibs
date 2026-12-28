import type * as WebFont from "webfontloader";

import { AbstractLoadItem } from "../../abstract/item/AbstractLoadItem";
import { IFontLoadItemConfig } from "../../abstract/item/IFontLoadItemConfig";

export class FontLoadItem<DataType extends any = any> extends AbstractLoadItem<DataType> {

    public config: IFontLoadItemConfig;

    protected fontLoadingConfig: WebFont.Config;

    private probe: HTMLParagraphElement;
    private timer: ReturnType<typeof setTimeout>;
    private style: HTMLStyleElement;

    protected internalStart(): void {
        super.internalStart();
        const attempt = this.startPromise;
        this.style = document.createElement("style");
        document.head.appendChild(this.style);
        this.style.sheet.insertRule(this.generateFontFaceRule());
        // Fetch the optional adapter only when a font is actually requested.
        import("webfontloader").then(module => {
            if (this.isCurrentAttempt(attempt)) (module.default ?? module).load(this.fontLoadingConfig);
        }).catch(error => {
            if (this.isCurrentAttempt(attempt)) this.processLoadingError({data:error});
        });
    }

    protected addLoadingListeners(): void {
        super.addLoadingListeners();
        const attempt = this.startPromise;
        const face = this.config.fontFace;
        this.fontLoadingConfig = {
            custom: {families:[face["font-family"]]},
            timeout: this.config.timeout || 10000,
            fontloading: () => {
                if (!this.isCurrentAttempt(attempt) || this.probe) return;
                const probe = this.probe = document.createElement("p");
                Object.assign(probe.style, {
                    fontFamily: face["font-family"], fontWeight: face["font-weight"],
                    fontStyle: face["font-style"], fontSize:"0px", visibility:"hidden"
                });
                probe.textContent = ".";
                document.body.appendChild(probe);
            },
            fontactive: family => {
                if (!this.isCurrentAttempt(attempt)) return;
                clearTimeout(this.timer);
                this.timer = setTimeout(() => {
                    if (!this.isCurrentAttempt(attempt)) return;
                    // The active face must remain available after completion.
                    this.style = undefined;
                    this.processLoadingComplete(family, family);
                }, 500);
            },
            fontinactive: family => {
                if (this.isCurrentAttempt(attempt)) this.processLoadingError({data:family});
            }
        };
    }

    protected removeLoadingListeners(): void {
        clearTimeout(this.timer);
        this.probe?.remove();
        this.style?.remove();
        this.probe = undefined;
        this.style = undefined;
        super.removeLoadingListeners();
    }

    protected generateFontFaceRule(): string {

        let filepathWithoutExtension: string = this.config.src;
        let lastDotIndex: number = filepathWithoutExtension.lastIndexOf('.');
        if (lastDotIndex >= 0) {
            filepathWithoutExtension = filepathWithoutExtension.substring(0, lastDotIndex);
        }

        // The text after the last slash is the filename without extension
        let fileNameWithoutExtension: string = filepathWithoutExtension.split("/").pop();

        let result: string = `@font-face {
            src: url('${filepathWithoutExtension}.eot');
            src: url('${filepathWithoutExtension}.woff2') format('woff2'),
                url('${filepathWithoutExtension}.woff') format('woff'),
                url('${filepathWithoutExtension}.ttf') format('truetype'),
                url('${filepathWithoutExtension}.svg#${fileNameWithoutExtension}') format('svg'),
                url('${filepathWithoutExtension}.eot?#iefix') format('embedded-opentype');`;

        for (const [propName, value] of Object.entries(this.config.fontFace)) {
            if (propName == "font-family") {
                result += `${propName}: "${value}";\n`;

            } else {
                result += `${propName}: ${value};\n`;
            }
        }

        result += "}";

        return result;
    }
}
import { ObjectTools } from "@flashist/fcore";
import { Bounds, StrokeInput } from "pixi.js";

import { Text } from "../../../display/Text";
import { BitmapText } from "../../../display/BitmapText";
import type { IFLabelConfig } from "./IFLabelConfig";
import { Graphics } from "../../../display/Graphics";
import { Align } from "../../../../../other/align/Align";
import { VAlign } from "../../../../../other/align/VAlign";
import { FLabelEvent } from "./FLabelEvent";
import { AutosizeType } from "./AutosizeType";
import { DisplayResizeTools } from "../../../display/tools/DisplayResizeTools";
import { FLabelTools } from "../../../display/tools/FLabelTools";
import { HTMLText } from "../../../display/HTMLText";

import { FLabelDefaultConfig } from "./FLabelDefaultConfig";

import { FContainer } from "../FContainer";
import { FLabelTextType } from "./FLabelTextType";

export class FLabel extends FContainer {

    public static DEFAULT_CONFIG: IFLabelConfig = new FLabelDefaultConfig();

    protected config: IFLabelConfig;

    private maskGraphic: Graphics;
    private drawnWidth: number;
    private drawnHeight: number;

    // Pixi v8 labels do not use a mask by default. Keep it available to subclasses.
    protected get fieldMask(): Graphics {
        if (!this.maskGraphic) {
            this.maskGraphic = new Graphics().rect(0, 0, 10, 10).fill(0x00ff00);
            this.maskGraphic.alpha = 0;
            this.updateMask();
        }
        return this.maskGraphic;
    }

    protected set fieldMask(value: Graphics) { this.maskGraphic = value; }

    protected bg: Graphics;
    protected field: Text | BitmapText | HTMLText;

    protected _height: number;
    protected _width: number;

    protected fieldLocalBounds: Bounds;

    protected _text: string;

    constructor(config?: IFLabelConfig) {
        super(config);
    }

    protected construction(config?: IFLabelConfig): void {
        super.construction();

        this.fieldLocalBounds = new Bounds();

        this._text = "";

        Object.defineProperty(
            this,
            "width",
            {
                get() {
                    return this._width;
                },
                set(value: number) {
                    if (value === this._width) {
                        return;
                    }

                    this._width = value;

                    this.applyStyle();
                }
            }
        );

        Object.defineProperty(
            this,
            "height",
            {
                get() {
                    return this._height;
                },
                set(value: number) {
                    if (value === this._height) {
                        return;
                    }

                    this._height = value;

                    this.applyStyle();
                }
            }
        );

        this.config = {...config, nativeTextStyle:ObjectTools.clone(config?.nativeTextStyle ?? {})};
        ObjectTools.copyProps(
            this.config,
            FLabel.DEFAULT_CONFIG,
            {
                ignoreExistedProperties: true
            }
        );

        this.bg = new Graphics();
        this.addChild(this.bg);

        this.createField();
        this._width = this.field.width;
        this._height = this.field.height;

        this.updateBg();
    }

    override destroy(...args: Parameters<FContainer["destroy"]>): void {
        if (this.destroyed) return;
        this.maskGraphic?.destroy();
        super.destroy(...args);
    }

    protected onAddedToStage(): void {
        super.onAddedToStage();

        this.applyText();
    }

    protected createField(): void {
        if (this.field) {
            this.field.destroy();
            this.field = null;
        }

        if (this.config.textType === FLabelTextType.BITMAP) {

            this.field = new BitmapText();

        } else if (this.config.textType === FLabelTextType.HTML_TEXT) {
            this.field = new HTMLText();
        } else {
            this.field = new Text();
        }
        this.applyStyle();

        this.addChild(this.field);
    }

    protected applyStyle(): void {

        if (this.config.nativeTextStyle) {
            this.field.style = this.config.nativeTextStyle;
        }

        this.arrange();
    }

    protected arrange(): void {
        super.arrange();

        this.field.scale.set(1);
        this.fieldLocalBounds = this.field.getLocalBounds();

        if (this.autosize) {
            if (!this.autosizeType || this.autosizeType === AutosizeType.BOTH || this.autosizeType === AutosizeType.WIDTH) {
                this._width = this.textWidth + (this.fieldPaddingX * 2);
                if (this.maxAutosizeWidth) {
                    this._width = Math.min(this._width, this.maxAutosizeWidth);
                }
            }

            if (!this.autosizeType || this.autosizeType === AutosizeType.BOTH || this.autosizeType === AutosizeType.HEIGHT) {
                this._height = this.textHeight + (this.fieldPaddingY * 2);
                if (this.maxAutosizeHeight) {
                    this._height = Math.min(this._height, this.maxAutosizeHeight);
                }
            }
        }

        let tempFieldScale: number = 1;
        if (this.fitToSize) {
            if (this.changeFontSizeToFit) {
                this.config.fitToSize = false;
                try {
                    this.config.nativeTextStyle.fontSize = this.config.changeFontSizeToFitStartSize;
                    this.applyStyle();
                    FLabelTools.changeFontSizeToFit(this, { stepChange: this.config.changeFontSizeStepChange });
                } finally {
                    this.config.fitToSize = true;
                }

            } else {
                tempFieldScale = DisplayResizeTools.getScale(
                    this.textWidth,
                    this.textHeight,
                    this.textAvailableWidth,
                    this.textAvailableHeight
                );
            }
        }

        this.field.scale.set(tempFieldScale);

        this.updateBg();

        let newX: number = this.fieldPaddingX;
        switch (this.config.nativeTextStyle.align) {
            case Align.CENTER:
                newX = Math.floor((this._width - (this.textWidth * this.field.scale.x)) * 0.5);
                break;
            case Align.RIGHT:
                newX = Math.floor(this._width - (this.textWidth * this.field.scale.x)) - this.fieldPaddingX;
                break;
        }
        this.field.x = newX;

        let newY: number = this.fieldPaddingY;
        switch (this.valign) {
            case VAlign.MIDDLE:
                newY = Math.floor((this._height - (this.textHeight * this.field.scale.y)) * 0.5);
                break;
            case VAlign.BOTTOM:
                newY = Math.floor(this._height - (this.textHeight * this.field.scale.y)) - this.fieldPaddingY;
                break;
        }
        this.field.y = newY;

        if (this.maskGraphic) this.updateMask();
    }

    private updateMask(): void {
        this.fieldMask.x = this.fieldPaddingX;
        this.fieldMask.y = this.fieldPaddingY;
        this.fieldMask.width = this.fieldMaskWidth;
        this.fieldMask.height = this.fieldMaskHeight;
    }

    public get fieldMaskWidth(): number {
        return this._width - (this.fieldPaddingX * 2) + this.maskToFieldShiftWidth;
    }

    public get fieldMaskHeight(): number {
        return this._height - (this.fieldPaddingY * 2) + this.maskToFieldShiftHeight;
    }

    public get valign(): VAlign {
        return this.config.valign;
    }

    public get size(): number {
        return this.config.nativeTextStyle.fontSize;
    }

    public get bgAlpha(): number {
        return this.config.bgAlpha;
    }

    public get bgColor(): number {
        return this.config.bgColor;
    }

    public get bgStrokeStyle(): StrokeInput {
        return this.config.bgStrokeStyle;
    }

    private updateBg(): void {

        const bgColor = this.config.bgColor || 0;
        const bgAlpha = this.config.bgAlpha || 0;
        const bgCornerRadius = this.config.bgCornerRadius || 0;

        if (!Number.isFinite(this._width) || !Number.isFinite(this._height)) return;
        if (this.drawnWidth === this._width && this.drawnHeight === this._height) return;
        this.drawnWidth = this._width;
        this.drawnHeight = this._height;
        this.bg.clear();

        this.bg.roundRect(0, 0, this._width, this._height, bgCornerRadius);
        this.bg.fill({ color: bgColor, alpha: 1 });

        if (this.bgStrokeStyle) {
            this.bg.stroke(this.bgStrokeStyle);
        }

        this.bg.alpha = bgAlpha;
    }

    public get text(): string {
        return this._text;
    }

    public set text(value: string) {
        if (value === undefined) {
            value = "";
        }

        if (value === this.field.text) {
            return;
        }

        this._text = value;
        this.emit(FLabelEvent.TEXT_CHANGE);

        this.applyText();
    }

    protected applyText(): void {
        this.field.text = this._text;
        this.commitData();
    }

    public get autosize(): boolean {
        return this.config.autosize;
    }

    public get autosizeType(): AutosizeType {
        return this.config.autosizeType;
    }

    public get maxAutosizeWidth(): number {
        return this.config.maxAutosizeWidth || 0;
    }

    public get maxAutosizeHeight(): number {
        return this.config.maxAutosizeHeight || 0;
    }

    public get fitToSize(): boolean {
        return this.config.fitToSize;
    }

    public get changeFontSizeToFit(): boolean {
        return this.config.changeFontSizeToFit;
    }

    get textWidth() {
        if (this.config.textType === FLabelTextType.BITMAP) {
            return this.fieldLocalBounds.x + this.fieldLocalBounds.width;
        } else {
            return this.field.width / this.field.scale.x;
        }
    }

    get textHeight() {
        if (this.config.textType === FLabelTextType.BITMAP) {
            return this.fieldLocalBounds.y + this.fieldLocalBounds.height;
        } else {
            return this.field.height / this.field.scale.y;
        }
    }

    get textAvailableWidth(): number {
        return this.width - (this.fieldPaddingX * 2);
    }
    get textAvailableHeight(): number {
        return this.height - (this.fieldPaddingY * 2);
    }

    get fieldPaddingX(): number {
        return this.config.fieldPaddingX || 0;
    }

    get fieldPaddingY(): number {
        return this.config.fieldPaddingY || 0;
    }

    get maskToFieldShiftWidth(): number {
        return this.config.maskToFieldShiftWidth || 0;
    }

    get maskToFieldShiftHeight(): number {
        return this.config.maskToFieldShiftHeight || 0;
    }

    public get nativeField(): any {
        return this.field;
    }

    public changeConfig(value: Partial<IFLabelConfig>): void {

        this.drawnWidth = undefined;
        value = {...value};
        let nativeStyleTempCopy = value.nativeTextStyle;
        delete value.nativeTextStyle;
        ObjectTools.copyProps(this.config, value);

        if (nativeStyleTempCopy) {
            ObjectTools.copyProps(this.config.nativeTextStyle, nativeStyleTempCopy);
        }

        this.applyStyle();
    }

}
import { DisplayObjectContainer } from "../DisplayObjectContainer";
import { IResizeConfig } from "./IResizeConfig";
import { ScaleSide } from "./ScaleSide";

export class DisplayResizeTools {

    public static scaleObject(
        object: DisplayObjectContainer,
        width: number,
        height: number,
        config?: IResizeConfig): void {

        const bounds = object.getLocalBounds();
        const tempScale = DisplayResizeTools.getScale(
            bounds.width,
            bounds.height,
            width,
            height,
            config
        );
        object.scale.set(tempScale, tempScale);
    }

    public static getScale(
        origWidth: number,
        origHeight: number,
        targetWidth: number,
        targetHeight: number,
        config?: IResizeConfig): number {

        const side = this.getScaleSide(origWidth, origHeight, targetWidth, targetHeight, config);
        if (side === ScaleSide.WIDTH) return targetWidth / origWidth;
        if (side === ScaleSide.HEIGHT) return targetHeight / origHeight;
        return 1;
    }

    public static getScaleSide(
        origWidth: number,
        origHeight: number,
        targetWidth: number,
        targetHeight: number,
        config?: IResizeConfig): ScaleSide {

        if (![origWidth, origHeight, targetWidth, targetHeight].every(n => Number.isFinite(n) && n > 0)) {
            return ScaleSide.NONE;
        }
        if (!config?.upscaleAllowed && origWidth <= targetWidth && origHeight <= targetHeight) {
            return ScaleSide.NONE;
        }
        const wider = origWidth / origHeight > targetWidth / targetHeight;
        return wider !== !!config?.scaleByMinSide ? ScaleSide.WIDTH : ScaleSide.HEIGHT;
    }
}

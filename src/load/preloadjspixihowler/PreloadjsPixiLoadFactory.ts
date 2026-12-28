import { AbstractLoadFactory } from "../abstract/AbstractLoadFactory";
import { FileLoadItem } from "./item/FileLoadItem";
import { FileType } from "../abstract/data/FileType";
import { PixiImageLoadItem } from "./item/PixiImageLoadItem";
import { FontLoadItem } from "./item/FontLoadItem";
import { HowlerSoundLoadItem } from "./item/HowlerSoundLoadItem";
import { PixiSpineLoadItem } from "./item/PixiSpineLoadItem";

export class PreloadjsPixiLoadFactory extends AbstractLoadFactory {
    constructor(substitute?: (url: string) => string) {
        super(substitute);

        this.fileTypeToLoadItemClassMap[FileType.DEFAULT] = FileLoadItem;
        this.fileTypeToLoadItemClassMap[FileType.FONT] = FontLoadItem;
        this.fileTypeToLoadItemClassMap[FileType.SOUND] = HowlerSoundLoadItem;
        this.fileTypeToLoadItemClassMap[FileType.IMAGE] = PixiImageLoadItem;
        this.fileTypeToLoadItemClassMap[FileType.SPRITESHEET] = PixiImageLoadItem;
        this.fileTypeToLoadItemClassMap[FileType.SPINE] = PixiSpineLoadItem;
    }

}

export class LoadFactory extends PreloadjsPixiLoadFactory {}

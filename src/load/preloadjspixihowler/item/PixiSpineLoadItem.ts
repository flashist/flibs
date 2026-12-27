import { FileLoadItem } from "./FileLoadItem";

export class PixiSpineLoadItem<DataType extends any = any> extends FileLoadItem<DataType> {

    protected processLoadingComplete(sourceData: any, data: any): void {
        // Assets.load returns the parsed asset directly in Pixi v8.
        super.processLoadingComplete(sourceData, sourceData.spineData ?? data);
    }
}

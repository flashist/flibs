import { Container } from "../../../display/Container";
import { DisplayObjectContainer } from "../../../display/DisplayObjectContainer";
import { FStage } from "../FStage";
import type { IFDisplayObjectUnderPointVO } from "./IFDisplayObjectUnderPointVO";
import { Point } from "../../../../../geom/pixijs/Point";

export class FDisplayTools {

    private static cachedPoint: Point = new Point();

    static findStageInDisplayList(object: Container): FStage {
        let result: FStage;

        let tempParent: DisplayObjectContainer = object.parent;
        while (tempParent) {
            if (FStage.isFStage(tempParent)) {
                result = (tempParent as FStage);
                break;
            } else {
                tempParent = tempParent.parent;
            }
        }

        return result;
    }

    public static getObjectsUnderPoint(
        root: Container,
        x: number,
        y: number,
        filter: (object: Container) => boolean = null): IFDisplayObjectUnderPointVO {

        let result: IFDisplayObjectUnderPointVO;

        if (root.visible && root.renderable) {
            let rootContainer: DisplayObjectContainer = root as DisplayObjectContainer;
            // If the object is a container
            if (rootContainer.children && rootContainer.children.length > 0) {
                let tempChildren: IFDisplayObjectUnderPointVO[] = [];
                let tempChild: any;
                let tempChildResult: any;
                let childrenCount: number = rootContainer.children.length;
                for (let childIndex: number = 0; childIndex < childrenCount; childIndex++) {
                    tempChild = rootContainer.children[childIndex];
                    if (!filter || filter(tempChild)) {
                        tempChildResult = this.getObjectsUnderPoint(tempChild, x, y, filter);
                        if (tempChildResult) {
                            tempChildren.push(tempChildResult);
                        }
                    }
                }

                // The container might be added only if at least one of its children is under cursor
                if (tempChildren.length > 0) {
                    result = { object: root, children: tempChildren };
                }

                // If the object isn't a container
            } else {

                // Pixi hit shapes use local coordinates. Bounds are already global.
                let isUnderPoint: boolean;
                if ("containsPoint" in root && typeof root.containsPoint === "function") {
                    this.cachedPoint.set(x, y);
                    root.toLocal(this.cachedPoint, undefined, this.cachedPoint);
                    isUnderPoint = root.containsPoint(this.cachedPoint);
                } else {
                    isUnderPoint = root.getBounds().containsPoint(x, y);
                }

                if (isUnderPoint) {
                    result = { object: root };
                }
            }
        }

        return result;
    }

    public static iterateThroughUnderPointData(data: IFDisplayObjectUnderPointVO, iterateMethod: (item: IFDisplayObjectUnderPointVO) => void): void {
        if (data && data.object) {
            if (data.children && data.children.length > 0) {
                let childrenCount: number = data.children.length;
                for (let childIndex: number = 0; childIndex < childrenCount; childIndex++) {
                    const tempChild: IFDisplayObjectUnderPointVO = data.children[childIndex];
                    iterateMethod(tempChild);

                    this.iterateThroughUnderPointData(tempChild, iterateMethod);
                }
            }
        }
    };
}
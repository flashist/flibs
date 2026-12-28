import { DisplayObjectContainer } from "../DisplayObjectContainer";
import { Container } from "../Container";

export class DisplayTools {
    public static removeAllChildren(container: DisplayObjectContainer): void {
        while (container.children.length > 0) {
            container.removeChildAt(0);
        }
    }

    public static childRemoveItselfFromParent(child: Container): void {
        if (!child || !child.parent) {
            return;
        }

        child.parent.removeChild(child);
    }

    public static moveObjectToTopLayer(object: Container): void {
        if (!object || !object.parent) {
            return;
        }

        object.parent.setChildIndex(object, object.parent.children.length - 1);
    }

    public static safeAddChildAt(container: DisplayObjectContainer,
        child: Container,
        index: number): void {
        if (index < 0) {
            index = 0;
        } else if (index > container.children.length) {
            index = container.children.length;
        }

        container.addChildAt(child, index);
    }

    static addChildBefore(container: DisplayObjectContainer, child: Container, beforeTarget: Container): void {
        DisplayTools.insertRelative(container, child, beforeTarget, 0);
    }

    static addChildAfter(container: DisplayObjectContainer, child: Container, target: Container): void {
        DisplayTools.insertRelative(container, child, target, 1);
    }

    private static insertRelative(container: Container, child: Container, target: Container, offset: number): void {
        if (child === target || target?.parent !== container) return;
        let index = container.getChildIndex(target);
        if (child.parent === container && container.getChildIndex(child) < index) index--;
        container.addChildAt(child, index + offset);
    }

    static findParentInDisplayList(
        object: Container,
        condition: (object: DisplayObjectContainer) => boolean,
        filter: (object: Container) => boolean = null): DisplayObjectContainer {

        let result: DisplayObjectContainer;

        let tempParent: DisplayObjectContainer = object.parent;
        while (tempParent) {
            if (!filter || filter(tempParent)) {
                if (condition(tempParent)) {
                    result = tempParent;
                    break;

                } else {
                    tempParent = tempParent.parent;
                }

            } else {
                // Stop looking for a class, because one of the parent classes doesn't pass the filter func
                break;
            }
        }

        return result;

    }
}

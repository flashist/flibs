import { ObjectsPool, IConstructor } from "@flashist/fcore";
import { getInstance } from "../servicelocator/ServiceLocatorShortcuts";

export class ServiceLocatorObjectsPool extends ObjectsPool {

    protected createNewObject<T>(ObjectClass: IConstructor<T>, ...args: unknown[]): T {
        return getInstance(ObjectClass, ...args);
    }
}
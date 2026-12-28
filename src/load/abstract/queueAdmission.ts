import type {AbstractLoadItem} from "./item/AbstractLoadItem";

// A caller may await item.start() even while its queue has no free slots.
// Standalone items have no entry and retain their normal start behavior.
export const queueAdmission = new WeakMap<AbstractLoadItem, () => boolean>();

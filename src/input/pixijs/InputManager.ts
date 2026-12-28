import { JSMouseEvent, JSKeyboardEvent, BaseObject, AssociativeArray } from "@flashist/fcore";
import { FApp } from "../../display/pixijs/custom/FApp";
import { InteractiveEvent } from "../../display/pixijs/display/events/InteractiveEvent";
import { Point } from "../../geom/pixijs/Point";

import { InputManagerEvent } from "./InputManagerEvent";
import { InputManagerEventData } from "./InputManagerEventData";
import { IPointerVO } from "./IPointerVO";
import { FederatedPointerEvent, UPDATE_PRIORITY } from "pixi.js";

export class InputManager extends BaseObject {

    protected static _instance: InputManager;

    private readonly pressedKeyCodes = new Set<string>();
    private readonly justPressedKeyCodes = new Set<string>();
    private readonly justReleasedKeyCodes = new Set<string>();
    private owner: FApp;
    private unsubscribe: () => void;

    private lastGlobalInteractionPos: Point;

    private isHoldActive: boolean = false;
    private holdStartDelay: number = 500;
    private isHoldCancelOnMultitouch: boolean = true;
    private isHoldJustStopped: boolean = false;

    private activePointers: AssociativeArray<IPointerVO> = new AssociativeArray<IPointerVO>();

    protected constructor(...args: unknown[]) {
        super(BaseObject.DEFER_INITIALIZATION);
        this.initializeBaseObject(...args);
        this.unsubscribe = FApp.onInstanceChange(() => this.addListeners());
    }

    protected addListeners(): void {
        super.addListeners();
        const app = this.owner = FApp.instance;
        if (!app) return;
        const listeners = this.eventListenerHelper;
        listeners.addEventListener(document, JSKeyboardEvent.KEY_DOWN, this.onKeyDown);
        listeners.addEventListener(document, JSKeyboardEvent.KEY_UP, this.onKeyUp);
        listeners.addEventListener(document, JSMouseEvent.MOUSE_WHEEL, this.onMouseWheel);
        listeners.addEventListener(window, "blur", this.resetInput);
        listeners.addEventListener(document, "visibilitychange", () => {
            if (document.hidden) this.resetInput();
        });
        listeners.addEventListener(app.stage, InteractiveEvent.DOWN, this.onStageDown);
        listeners.addEventListener(app.stage, InteractiveEvent.MOVE, this.onStageMove);
        for (const event of [InteractiveEvent.UP, InteractiveEvent.UP_OUTSIDE, InteractiveEvent.CANCEL]) {
            listeners.addEventListener(app.stage, event, this.onStageUp);
        }
        // Let normal gameplay callbacks see edge flags for one frame.
        app.ticker.add(this.onTick, this, UPDATE_PRIORITY.LOW - 1);
    }

    protected removeListeners(): void {
        this.owner?.ticker?.remove(this.onTick, this);
        this.owner = null;
        super.removeListeners();
        this.resetInput();
    }

    private resetInput(): void {
        this.stopHoldTimeout();
        this.activePointers.reset();
        this.pressedKeyCodes.clear();
        this.justPressedKeyCodes.clear();
        this.justReleasedKeyCodes.clear();
        this.lastGlobalInteractionPos = null;
        this.endHold();
        this.isHoldJustStopped = false;
    }

    public destruction(): void {
        this.unsubscribe?.();
        if (InputManager._instance === this) InputManager._instance = null;
        super.destruction();
    }

    protected onMouseWheel(event: WheelEvent): void {
        this.dispatchEvent(InputManagerEvent.MOUSE_WHEEL, event);
    }

    protected onStageUp(event: FederatedPointerEvent): void {
        this.removePointer(event.pointerId);

        this.stopHoldTimeout();
        this.endHold();

        this.lastGlobalInteractionPos = new Point(event.globalX, event.globalY);
        this.dispatchEvent(InputManagerEvent.STAGE_UP, this.lastGlobalInteractionPos);
    }

    protected onStageDown(event: FederatedPointerEvent): void {
        this.updatePointer(event.pointerId, event.globalX, event.globalY);

        if (this.activePointers.length === 1) this.startHoldWithTimeout(event);

        this.lastGlobalInteractionPos = new Point(event.globalX, event.globalY);
        this.dispatchEvent(InputManagerEvent.STAGE_DOWN, this.lastGlobalInteractionPos);
    }

    protected onStageMove(event: FederatedPointerEvent): void {
        if (this.activePointers.containsKey(String(event.pointerId))) {
            this.updatePointer(event.pointerId, event.globalX, event.globalY);
        }

        this.lastGlobalInteractionPos = new Point(event.globalX, event.globalY);
        this.dispatchEvent(InputManagerEvent.MOVE, this.lastGlobalInteractionPos);
    }

    protected onTick(): void {
        this.updateInput();
    }

    protected onKeyDown(event: KeyboardEvent): void {
        if (!this.pressedKeyCodes.has(event.code)) {
            this.pressedKeyCodes.add(event.code);
            this.justPressedKeyCodes.add(event.code);
            this.dispatchEvent(InputManagerEvent.KEYS_DATA_CHANGE);
        }
        const data = new InputManagerEventData(event);
        data.nativeKeyboardEvent = event;
        this.dispatchEvent(InputManagerEvent.KEY_DOWN, data);
    }

    protected onKeyUp(event: KeyboardEvent): void {
        if (this.pressedKeyCodes.delete(event.code)) {
            this.justReleasedKeyCodes.add(event.code);
            this.dispatchEvent(InputManagerEvent.KEYS_DATA_CHANGE);
        }
        const data = new InputManagerEventData(event);
        data.nativeKeyboardEvent = event;
        this.dispatchEvent(InputManagerEvent.KEY_UP, data);
    }

    protected updateInput(): void {
        this.justPressedKeyCodes.clear();
        this.justReleasedKeyCodes.clear();
        this.isHoldJustStopped = false;
    }

    public checkIfKeyCodeJustPressed(keyCode: string): boolean {
        return this.justPressedKeyCodes.has(keyCode);
    }

    public checkIfKeyCodeJustReleased(keyCode: string): boolean {
        return this.justReleasedKeyCodes.has(keyCode);
    }

    public checkIfKeyCodeDown(keyCode: string): boolean {
        return this.pressedKeyCodes.has(keyCode);
    }

    public checkIfAnyCodeDown(keyCodes: string[]): boolean {
        return keyCodes.some(
            (code: string) => {
                return this.pressedKeyCodes.has(code);
            }
        )
    }

    public checkIfAnyCodeJustPressed(keyCodes: string[]): boolean {
        return keyCodes.some(
            (code: string) => {
                return this.justPressedKeyCodes.has(code);
            }
        )
    }

    public checkIfAnyCodeJustReleased(keyCodes: string[]): boolean {
        return keyCodes.some(
            (code: string) => {
                return this.justReleasedKeyCodes.has(code);
            }
        )
    }

    public getLastGlobalInteractionPos(): Point {
        return this.lastGlobalInteractionPos;
    }

    // Static

    public static get instance(): InputManager {
        if (!InputManager._instance) {
            InputManager._instance = new InputManager();
        }

        return InputManager._instance;
    }

    // POINTERS
    // protected addPointer(id: number, x: number, y: number): void {
    //     this.addPointer(id, x, y);
    // }

    protected removePointer(id: number): void {
        this.activePointers.removeByKey(id.toString());

        this.commitPointerData();
    }

    protected updatePointer(id: number, x: number, y: number): void {
        let tempId: string = id.toString();

        let tempPointer: IPointerVO = this.activePointers.getItem(tempId);
        if (!tempPointer) {
            tempPointer = {
                id: id,
                x: x,
                y: y
            };

            this.activePointers.push(
                tempPointer,
                tempId
            );
        }

        tempPointer.x = x;
        tempPointer.y = y;

        this.commitPointerData();
    }

    protected commitPointerData(): void {
        if (this.activePointers.length > 1) {
            if (this.isHoldCancelOnMultitouch) {
                this.stopHoldTimeout();
                this.endHold();
            }
        }
    }

    public getActivePointers(): IPointerVO[] {
        return this.activePointers.getAllItems();
    }

    // HOLD
    protected startHold(event: FederatedPointerEvent): void {
        if (this.isHoldActive) {
            return;
        }
        this.isHoldActive = true;

        let tempData: InputManagerEventData = new InputManagerEventData(event);
        this.dispatchEvent(InputManagerEvent.HOLD_START, tempData);
    }
    protected endHold(): void {
        if (!this.isHoldActive) {
            return;
        }
        this.isHoldActive = false;

        this.isHoldJustStopped = true;

        this.dispatchEvent(InputManagerEvent.HOLD_END);
    }

    protected holdStartTimeout: ReturnType<typeof setTimeout>;
    protected startHoldWithTimeout(event: FederatedPointerEvent): void {
        this.stopHoldTimeout();

        // Pixi recycles pointer events after dispatch. Snapshot the coordinates too.
        const snapshot = Object.assign(Object.create(Object.getPrototypeOf(event)), event);
        for (const key of ["global", "client", "screen", "page", "movement", "offset"]) {
            if (snapshot[key]?.clone) snapshot[key] = snapshot[key].clone();
        }
        this.holdStartTimeout = setTimeout(
            () => {
                this.startHold(snapshot);
            },
            this.holdStartDelay
        );
    }
    protected stopHoldTimeout(): void {
        if (!this.holdStartTimeout && this.holdStartTimeout !== 0) {
            return;
        }

        clearTimeout(this.holdStartTimeout);
        this.holdStartTimeout = null;
    }
}

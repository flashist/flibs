import { DeviceFullscreenToolsEvent } from "./DeviceFullscreenToolsEvent";

export class DeviceFullscreenTools {

    private static methodMap = [
        [
            'requestFullscreen',
            'exitFullscreen',
            'fullscreenElement',
            'fullscreenEnabled',
            'fullscreenchange',
            'fullscreenerror',
        ],
        // New WebKit
        [
            'webkitRequestFullscreen',
            'webkitExitFullscreen',
            'webkitFullscreenElement',
            'webkitFullscreenEnabled',
            'webkitfullscreenchange',
            'webkitfullscreenerror',

        ],
        // Old WebKit
        [
            'webkitRequestFullScreen',
            'webkitCancelFullScreen',
            'webkitCurrentFullScreenElement',
            'webkitCancelFullScreen',
            'webkitfullscreenchange',
            'webkitfullscreenerror',

        ],
        [
            'mozRequestFullScreen',
            'mozCancelFullScreen',
            'mozFullScreenElement',
            'mozFullScreenEnabled',
            'mozfullscreenchange',
            'mozfullscreenerror',
        ],
        [
            'msRequestFullscreen',
            'msExitFullscreen',
            'msFullscreenElement',
            'msFullscreenEnabled',
            'MSFullscreenChange',
            'MSFullscreenError',
        ],
    ];

    // API prepared with correct prefixes
    private static nativeAPI: { [nativeApiKey: string]: string } = (() => {
        if (typeof document === 'undefined') {
            return {};
        }

        const unprefixedMethods = DeviceFullscreenTools.methodMap[0];
        const returnValue: Record<string,string> = {};

        for (const methodList of DeviceFullscreenTools.methodMap) {
            const exitFullscreenMethod = methodList?.[1];
            if (exitFullscreenMethod in document) {
                const methodsCount: number = methodList.length;
                for (let methodIndex: number = 0; methodIndex < methodsCount; methodIndex++) {
                    returnValue[unprefixedMethods[methodIndex]] = methodList[methodIndex];
                }

                return returnValue;
            }
        }

        return {};
    })();

    private static eventNameMap = {
        [DeviceFullscreenToolsEvent.CHANGE]: DeviceFullscreenTools.nativeAPI.fullscreenchange,
        [DeviceFullscreenToolsEvent.ERROR]: DeviceFullscreenTools.nativeAPI.fullscreenerror,
    };


    private static perform(target: Element | Document, name: string, ...args: unknown[]): Promise<void> {
        return new Promise((resolve,reject) => {
            const method = name && Reflect.get(target, name);
            if (typeof method !== "function") {
                reject(new Error("Fullscreen unavailable"));
                return;
            }
            const clear = () => {
                DeviceFullscreenTools.off("change", complete);
                DeviceFullscreenTools.off("error", fail);
            };
            const complete = () => { clear(); resolve(); };
            const fail = (error: unknown) => { clear(); reject(error); };
            DeviceFullscreenTools.on("change", complete);
            DeviceFullscreenTools.on("error", fail);
            try {
                const result = method.apply(target, args);
                if (result?.then) result.then(complete, fail);
            } catch (error) {
                fail(error);
            }
        });
    }

    static request(element: Element = document.documentElement, options?: FullscreenOptions) {
        return this.perform(element, this.nativeAPI.requestFullscreen, options);
    }

    static exit() {
        if (!this.isFullscreen) return Promise.resolve();
        return this.perform(document, this.nativeAPI.exitFullscreen);
    }

    static toggle(element: Element = document.documentElement, options?: any) {
        return DeviceFullscreenTools.isFullscreen ? DeviceFullscreenTools.exit() : DeviceFullscreenTools.request(element, options);
    }

    static onChange(callback: any) {
        DeviceFullscreenTools.on('change', callback);
    }

    static onError(callback: any) {
        DeviceFullscreenTools.on('error', callback);
    }

    private static on(event: "change" | "error", callback: EventListener) {
        const eventName = DeviceFullscreenTools.eventNameMap[event];
        if (eventName) {
            document.addEventListener(eventName, callback, false);
        }
    }

    private static off(event: "change" | "error", callback: EventListener) {
        const eventName = DeviceFullscreenTools.eventNameMap[event];
        if (eventName) {
            document.removeEventListener(eventName, callback, false);
        }
    }

    static get isFullscreen(): boolean { return !!this.element; }

    static get element(): Element {
        return this.nativeAPI.fullscreenElement && Reflect.get(document, this.nativeAPI.fullscreenElement);
    }

    static get isEnabled(): boolean {
        return !!(this.nativeAPI.fullscreenEnabled && Reflect.get(document, this.nativeAPI.fullscreenEnabled));
    }
}

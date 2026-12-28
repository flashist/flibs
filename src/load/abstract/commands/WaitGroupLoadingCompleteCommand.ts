import { LoadEvent } from "../LoadEvent";
import { Command, CommandErrorCode } from "@flashist/fcore";
import { getInstance } from "../../../servicelocator/ServiceLocatorShortcuts";
import { LoadGroup } from "../group/LoadGroup";
import { LoadManager } from "../../preloadjspixihowler/PreloadjsPixiLoadManager";
import { LoadStatus } from "../loadstatus/LoadStatus";
import { LoadStatusEvent } from "../loadstatus/LoadStatusEvent";

export class WaitGroupLoadingCompleteCommand extends Command {

    constructor(protected groupName: string) {
        super();
    }

    protected executeInternal(): void {
        const group: LoadGroup = getInstance(LoadManager).getGroup(this.groupName);
        const checkStatus = () => {
            if (group.status === LoadStatus.ERROR) {
                this.terminate(CommandErrorCode.GENERAL_ERROR);
            } else if (group.status === LoadStatus.COMPLETE ||
                (group.status === LoadStatus.WAIT && !group.getAllItems().length)) {
                this.notifyComplete();
            }
        };

        this.eventListenerHelper.addEventListener(group, LoadEvent.DISPOSE, () => this.terminate());
        this.eventListenerHelper.addEventListener(group, LoadStatusEvent.STATUS_CHANGE, checkStatus);
        checkStatus();
    }
}

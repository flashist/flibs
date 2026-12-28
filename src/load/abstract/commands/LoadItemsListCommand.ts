import { Command, CommandErrorCode } from "@flashist/fcore";
import type { AbstractLoadItem } from "../item/AbstractLoadItem";
import type { ILoadItemConfig } from "../item/ILoadItemConfig";
import { LoadItemCommand } from "./LoadItemCommand";

export class LoadItemsListCommand extends Command {
    public loadItem: AbstractLoadItem;
    private readonly commands: LoadItemCommand[] = [];

    constructor(protected items: ILoadItemConfig[]) {
        super();
    }

    protected executeInternal(): void {
        const pending = this.items.map(config => {
            const command = new LoadItemCommand(config);
            this.commands.push(command);
            return command.execute();
        });
        Promise.all(pending).then(
            () => this.notifyComplete(),
            () => { this.terminate(CommandErrorCode.GENERAL_ERROR); }
        );
    }

    protected beforeComplete(): void {
        // Release the command listeners without cancelling shared resource loads.
        for (const command of this.commands) {
            if (command.isExecuting) command.terminate();
        }
        this.commands.length = 0;
        super.beforeComplete();
    }
}

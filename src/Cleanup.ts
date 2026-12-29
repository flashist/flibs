/** Attempt every independent release, then report the first failure. */
export class Cleanup {
    private failed = false;
    private error: unknown;

    run(release: () => void): void {
        try {
            release();
        } catch (error) {
            if (!this.failed) {
                this.failed = true;
                this.error = error;
            }
        }
    }

    finish(): void {
        if (this.failed) throw this.error;
    }
}

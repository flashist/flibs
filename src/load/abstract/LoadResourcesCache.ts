export class LoadResourcesCache {
    private static cache: {[key: string]: any} = Object.create(null);

    static add(id: string, data: any): void {
        LoadResourcesCache.cache[id] = data;
    }

    static get(id: string): any {
        return LoadResourcesCache.cache[id];
    }

    static remove(id: string): void {
        delete LoadResourcesCache.cache[id];
    }

    static reset(): void {
        LoadResourcesCache.cache = Object.create(null);
    }
}
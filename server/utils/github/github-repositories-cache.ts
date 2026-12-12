export const REPOSITORIES_CACHE_KEY = "github-repositories";
export const REPOSITORIES_CACHE_MAX_AGE_SECONDS = 300;
export const REPOSITORIES_STALE_WHILE_REVALIDATE_SECONDS = 3600;

export const REPOSITORIES_CACHE_CONTROL =
    `public, max-age=0, s-maxage=${REPOSITORIES_CACHE_MAX_AGE_SECONDS}, stale-while-revalidate=${REPOSITORIES_STALE_WHILE_REVALIDATE_SECONDS}`;

export const REPOSITORIES_ERROR_CACHE_CONTROL = "no-store";

export async function withRepositoriesCacheControl<T>(
    setCacheControl: (value: string) => void,
    load: () => Promise<T>
): Promise<T> {
    try {
        const result = await load();
        setCacheControl(REPOSITORIES_CACHE_CONTROL);
        return result;
    } catch (err) {
        setCacheControl(REPOSITORIES_ERROR_CACHE_CONTROL);
        throw err;
    }
}

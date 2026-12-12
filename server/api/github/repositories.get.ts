import { useRuntimeConfig } from "#imports";
import { getActiveRepositories, MissingGitHubUserError } from "#server/utils/github/github-repositories";
import {
    REPOSITORIES_CACHE_KEY,
    REPOSITORIES_CACHE_MAX_AGE_SECONDS,
    withRepositoriesCacheControl
} from "#server/utils/github/github-repositories-cache";

const getCachedActiveRepositories = defineCachedFunction(getActiveRepositories, {
    maxAge: REPOSITORIES_CACHE_MAX_AGE_SECONDS,
    swr: false,
    name: REPOSITORIES_CACHE_KEY,
    getKey: () => REPOSITORIES_CACHE_KEY
});

export default defineEventHandler((event) => {
    const runtimeConfig = useRuntimeConfig(event);

    return withRepositoriesCacheControl(
        (value) => setResponseHeader(event, "Cache-Control", value),
        () => getCachedActiveRepositories(runtimeConfig.githubApiToken, runtimeConfig.public.githubUser)
            .catch(handleGitHubError)
    );
});

function handleGitHubError(err: unknown): never {
    if (err instanceof MissingGitHubUserError) {
        throw createError({ statusCode: 500, statusMessage: err.message });
    }

    throw createError({ statusCode: 502, statusMessage: "GitHub API error", cause: err });
}

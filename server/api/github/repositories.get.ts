import { useRuntimeConfig } from "#imports";
import { getActiveRepositories, MissingGitHubUserError } from "#server/utils/github/github-repositories";

export default defineCachedEventHandler(async (event) => {
    const runtimeConfig = useRuntimeConfig(event);

    return getActiveRepositories(runtimeConfig.githubApiToken, runtimeConfig.public.githubUser)
        .catch(handleGitHubError);
}, {
    maxAge: 300,
    getKey: () => "github-repositories"
});

function handleGitHubError(err: unknown): never {
    if (err instanceof MissingGitHubUserError) {
        throw createError({ statusCode: 500, statusMessage: err.message });
    }

    throw createError({ statusCode: 502, statusMessage: "GitHub API error", cause: err });
}

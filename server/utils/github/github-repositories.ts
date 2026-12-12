import type { Repository } from "~/shared/types/github";
import { getRepositories, getRepositoryLanguages } from "./github-api";

export const MAX_CONCURRENT_LANGUAGE_REQUESTS = 5;

export class MissingGitHubUserError extends Error {
    constructor() {
        super("GitHub user is not configured");
        this.name = "MissingGitHubUserError";
    }
}

export async function getActiveRepositories(githubApiToken: string, username?: string): Promise<Repository[]> {
    const trimmedUsername = username?.trim();
    if (!trimmedUsername) {
        throw new MissingGitHubUserError();
    }

    const octokitRepositories = await getRepositories(githubApiToken, trimmedUsername);

    const activeRepositories = octokitRepositories.filter((repository) => !repository.archived);

    return mapWithConcurrency(
        activeRepositories,
        MAX_CONCURRENT_LANGUAGE_REQUESTS,
        async (octokitRepository) => {
            const languages = await getLanguagesOrFallback(
                githubApiToken,
                trimmedUsername,
                octokitRepository.name,
                octokitRepository.language
            );

            return {
                url: octokitRepository.html_url,
                name: octokitRepository.name,
                description: octokitRepository.description,
                stars: octokitRepository.stargazers_count ?? 0,
                languages
            } satisfies Repository;
        }
    );
}

async function getLanguagesOrFallback(
    githubApiToken: string,
    username: string,
    repositoryName: string,
    primaryLanguage: string | null | undefined
): Promise<string[]> {
    try {
        const languages = await getRepositoryLanguages(githubApiToken, username, repositoryName);
        return Object.keys(languages);
    } catch {
        return primaryLanguage ? [primaryLanguage] : [];
    }
}

async function mapWithConcurrency<T, R>(
    items: readonly T[],
    concurrency: number,
    mapper: (item: T) => Promise<R>
): Promise<R[]> {
    const results = new Array<R>(items.length);
    let nextIndex = 0;

    async function worker() {
        while (nextIndex < items.length) {
            const index = nextIndex;
            nextIndex += 1;
            results[index] = await mapper(items[index]!);
        }
    }

    const workerCount = Math.min(Math.max(1, concurrency), items.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return results;
}

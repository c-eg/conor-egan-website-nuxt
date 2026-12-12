import type { Repository } from "~/shared/types/github";
import { getRepositories, getRepositoryLanguages } from "./github-api";

const MAX_CONCURRENT_LANGUAGE_REQUESTS = 5;
const SYSTEMIC_GITHUB_ERROR_STATUSES = new Set([401, 403, 429]);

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

function isSystemicGitHubError(error: unknown): boolean {
    if (typeof error !== "object" || error === null || !("status" in error)) {
        return false;
    }

    return typeof error.status === "number" && SYSTEMIC_GITHUB_ERROR_STATUSES.has(error.status);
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
    } catch (error) {
        if (isSystemicGitHubError(error)) {
            throw error;
        }

        console.warn(`Failed to fetch languages for ${username}/${repositoryName}`, error);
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
    let failed = false;

    async function worker() {
        while (!failed && nextIndex < items.length) {
            const index = nextIndex;
            nextIndex += 1;
            try {
                results[index] = await mapper(items[index]!);
            } catch (error) {
                failed = true;
                throw error;
            }
        }
    }

    const workerCount = Math.min(Math.max(1, concurrency), items.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return results;
}

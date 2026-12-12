import type { Repository } from "~/shared/types/github";
import { getRepositories, getRepositoryLanguages } from "./github-api";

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

    return Promise.all(
        activeRepositories.map(async (octokitRepository) => {
            const languages = await getRepositoryLanguages(githubApiToken, trimmedUsername, octokitRepository.name);

            return {
                url: octokitRepository.html_url,
                name: octokitRepository.name,
                description: octokitRepository.description,
                stars: octokitRepository.stargazers_count ?? 0,
                languages: Object.keys(languages)
            } satisfies Repository;
        })
    );
}

import { request } from "@octokit/request";
import type { Repository } from "~/shared/types/github";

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

async function getRepositories(githubApiToken: string, username: string) {
    const response = await request("GET /users/{username}/repos", {
        headers: githubHeaders(githubApiToken),
        username
    });

    return response.data;
}

async function getRepositoryLanguages(githubApiToken: string, username: string, repository: string) {
    const response = await request("GET /repos/{owner}/{repo}/languages", {
        headers: githubHeaders(githubApiToken),
        owner: username,
        repo: repository
    });

    return response.data;
}

function githubHeaders(githubApiToken: string) {
    return { authorization: `token ${githubApiToken}` };
}

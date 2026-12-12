import { request } from "@octokit/request";

function createHeaders(githubApiToken: string): { authorization?: string } {
    const token = githubApiToken.trim();
    return token ? { authorization: `token ${token}` } : {};
}

export async function getRepositories(githubApiToken: string, username: string) {
    const response = await request('GET /users/{username}/repos', {
        headers: createHeaders(githubApiToken),
        username,
    });

    return response.data;
}

export async function getRepositoryLanguages(githubApiToken: string, username: string, repository: string) {
    const response = await request('GET /repos/{owner}/{repo}/languages', {
        headers: createHeaders(githubApiToken),
        owner: username,
        repo: repository
    });

    return response.data;
}

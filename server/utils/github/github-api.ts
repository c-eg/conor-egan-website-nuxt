import { request } from "@octokit/request";

const REPOSITORIES_PER_PAGE = 100;
const MAX_REPOSITORY_PAGES = 10;

function hasNextPage(linkHeader: string | undefined): boolean {
    if (!linkHeader) {
        return false;
    }

    return linkHeader
        .split(",")
        .some((part) => /;\s*rel=(?:"next"|next)(?:\s*;|$)/i.test(part.trim()));
}

async function getRepositoriesPage(githubApiToken: string, username: string, page: number) {
    return request('GET /users/{username}/repos', {
        headers: {
            authorization: `token ${githubApiToken}`
        },
        username,
        per_page: REPOSITORIES_PER_PAGE,
        page
    });
}

type GitHubRepository = Awaited<ReturnType<typeof getRepositoriesPage>>["data"][number];

export async function getRepositories(githubApiToken: string, username: string): Promise<GitHubRepository[]> {
    const repositories: GitHubRepository[] = [];

    for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
        const response = await getRepositoriesPage(githubApiToken, username, page);
        repositories.push(...response.data);

        if (!hasNextPage(response.headers.link) || response.data.length === 0) {
            return repositories;
        }
    }

    return repositories;
}

export async function getRepositoryLanguages(githubApiToken: string, username: string, repository: string) {
    const response = await request('GET /repos/{owner}/{repo}/languages', {
        headers: {
            authorization: `token ${githubApiToken}`
        },
        owner: username,
        repo: repository
    });

    return response.data;
}

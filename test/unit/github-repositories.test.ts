import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRepositories, getRepositoryLanguages } from "../../server/utils/github/github-api";
import { getActiveRepositories, MissingGitHubUserError } from "../../server/utils/github/github-repositories";

vi.mock("../../server/utils/github/github-api", () => ({
    getRepositories: vi.fn(),
    getRepositoryLanguages: vi.fn()
}));

type OctokitRepository = Awaited<ReturnType<typeof getRepositories>>[number];

const githubApiToken = "test-token";
const username = "example-user";

function createOctokitRepository(overrides: Partial<OctokitRepository>): OctokitRepository {
    return {
        name: "repository",
        html_url: "https://github.com/example-user/repository",
        description: null,
        stargazers_count: 0,
        archived: false,
        language: null,
        ...overrides
    } as OctokitRepository;
}

function flushTurn(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

function createHttpError(status: number, message: string): Error & { status: number } {
    return Object.assign(new Error(message), { status });
}

describe("getActiveRepositories", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getRepositoryLanguages).mockResolvedValue({});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("converts GitHub repositories into portfolio repositories", async () => {
        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({
                name: "website",
                html_url: "https://github.com/example-user/website",
                description: "My personal website",
                stargazers_count: 7
            })
        ]);
        vi.mocked(getRepositoryLanguages).mockResolvedValue({ Vue: 5000, TypeScript: 3000 });

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories).toEqual([{
            url: "https://github.com/example-user/website",
            name: "website",
            description: "My personal website",
            stars: 7,
            languages: ["Vue", "TypeScript"]
        }]);
    });

    it("requests repositories and languages with the given token and username", async () => {
        vi.mocked(getRepositories).mockResolvedValue([createOctokitRepository({ name: "website" })]);

        await getActiveRepositories(githubApiToken, username);

        expect(getRepositories).toHaveBeenCalledWith(githubApiToken, username);
        expect(getRepositoryLanguages).toHaveBeenCalledWith(githubApiToken, username, "website");
    });

    it("leaves out archived repositories", async () => {
        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({ name: "active" }),
            createOctokitRepository({ name: "archived", archived: true })
        ]);

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories.map((repository) => repository.name)).toEqual(["active"]);
        expect(getRepositoryLanguages).not.toHaveBeenCalledWith(githubApiToken, username, "archived");
    });

    it("returns an empty list without fetching languages when all repositories are archived", async () => {
        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({ name: "archived-1", archived: true }),
            createOctokitRepository({ name: "archived-2", archived: true })
        ]);

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories).toEqual([]);
        expect(getRepositoryLanguages).not.toHaveBeenCalled();
    });

    it("treats a missing star count as zero stars", async () => {
        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({ stargazers_count: undefined })
        ]);

        const [repository] = await getActiveRepositories(githubApiToken, username);

        expect(repository?.stars).toBe(0);
    });

    it("logs a warning and falls back to the primary language when an individual language request fails", async () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const transientError = createHttpError(500, "Internal Server Error");

        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({ name: "website", language: "Vue" }),
            createOctokitRepository({ name: "failing-with-language", language: "TypeScript" }),
            createOctokitRepository({ name: "failing-without-language", language: null }),
            createOctokitRepository({ name: "failing-with-undefined-language", language: undefined })
        ]);
        vi.mocked(getRepositoryLanguages).mockImplementation(async (_token, _user, repo) => {
            if (repo === "website") {
                return { Vue: 5000, TypeScript: 3000 };
            }
            throw transientError;
        });

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories.map((repository) => ({
            name: repository.name,
            languages: repository.languages
        }))).toEqual([
            { name: "website", languages: ["Vue", "TypeScript"] },
            { name: "failing-with-language", languages: ["TypeScript"] },
            { name: "failing-without-language", languages: [] },
            { name: "failing-with-undefined-language", languages: [] }
        ]);
        expect(warnSpy).toHaveBeenCalledTimes(3);
        expect(warnSpy).toHaveBeenCalledWith(
            "Failed to fetch languages for example-user/failing-with-language",
            transientError
        );
    });

    it.each([401, 403, 429])("rethrows systemic %i language errors instead of falling back", async (status) => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const systemicError = createHttpError(status, `GitHub error ${status}`);

        vi.mocked(getRepositories).mockResolvedValue([
            createOctokitRepository({ name: "website", language: "Vue" })
        ]);
        vi.mocked(getRepositoryLanguages).mockRejectedValue(systemicError);

        await expect(getActiveRepositories(githubApiToken, username)).rejects.toBe(systemicError);
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it("stops scheduling remaining language requests after a systemic error", async () => {
        const systemicError = createHttpError(429, "Too Many Requests");
        const octokitRepositories = Array.from({ length: 12 }, (_, index) =>
            createOctokitRepository({ name: `repo-${index}`, language: "TypeScript" })
        );
        vi.mocked(getRepositories).mockResolvedValue(octokitRepositories);

        const pendingRequests: Array<{
            resolve: (value: Record<string, number>) => void;
            reject: (reason: unknown) => void;
        }> = [];

        vi.mocked(getRepositoryLanguages).mockImplementation(() => {
            return new Promise<Record<string, number>>((resolve, reject) => {
                pendingRequests.push({ resolve, reject });
            });
        });

        const repositoriesPromise = getActiveRepositories(githubApiToken, username);
        await flushTurn();

        expect(pendingRequests).toHaveLength(5);

        pendingRequests[0]!.reject(systemicError);
        await expect(repositoriesPromise).rejects.toBe(systemicError);

        for (const pending of pendingRequests.slice(1)) {
            pending.resolve({ TypeScript: 100 });
        }
        await flushTurn();

        expect(getRepositoryLanguages).toHaveBeenCalledTimes(5);
    });

    it("rejects when fetching repositories fails", async () => {
        const gitHubError = new Error("GitHub is unavailable");
        vi.mocked(getRepositories).mockRejectedValue(gitHubError);

        await expect(getActiveRepositories(githubApiToken, username)).rejects.toBe(gitHubError);
    });

    it("trims surrounding whitespace from the username before querying GitHub", async () => {
        vi.mocked(getRepositories).mockResolvedValue([createOctokitRepository({ name: "website" })]);

        await getActiveRepositories(githubApiToken, `  ${username}  `);

        expect(getRepositories).toHaveBeenCalledWith(githubApiToken, username);
        expect(getRepositoryLanguages).toHaveBeenCalledWith(githubApiToken, username, "website");
    });

    it.each([undefined, "", "   "])("fails with MissingGitHubUserError when the username is %j", async (invalidUsername) => {
        await expect(getActiveRepositories(githubApiToken, invalidUsername))
            .rejects.toThrow(MissingGitHubUserError);

        expect(getRepositories).not.toHaveBeenCalled();
    });

    it("bounds concurrent language requests and preserves repository order", async () => {
        const expectedConcurrency = 5;
        const totalRepositories = 12;
        const octokitRepositories = Array.from({ length: totalRepositories }, (_, index) =>
            createOctokitRepository({ name: `repo-${index}` })
        );
        vi.mocked(getRepositories).mockResolvedValue(octokitRepositories);

        let inFlight = 0;
        let maxInFlight = 0;
        const pendingResolvers: Array<{ repo: string; resolve: (value: Record<string, number>) => void }> = [];

        vi.mocked(getRepositoryLanguages).mockImplementation((_token, _user, repo) => {
            inFlight += 1;
            maxInFlight = Math.max(maxInFlight, inFlight);

            return new Promise<Record<string, number>>((resolve) => {
                pendingResolvers.push({
                    repo,
                    resolve: (value) => {
                        inFlight -= 1;
                        resolve(value);
                    }
                });
            });
        });

        const repositoriesPromise = getActiveRepositories(githubApiToken, username);

        await flushTurn();
        expect(inFlight).toBe(expectedConcurrency);

        while (pendingResolvers.length > 0) {
            const next = pendingResolvers.pop()!;
            next.resolve({ [`Lang-${next.repo}`]: 100 });
            await flushTurn();
        }

        const repositories = await repositoriesPromise;

        expect(maxInFlight).toBe(expectedConcurrency);
        expect(repositories.map((repository) => ({
            name: repository.name,
            languages: repository.languages
        }))).toEqual(
            octokitRepositories.map((repository) => ({
                name: repository.name,
                languages: [`Lang-${repository.name}`]
            }))
        );
    });
});

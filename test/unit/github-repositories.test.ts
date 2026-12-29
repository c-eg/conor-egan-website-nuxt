import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getActiveRepositories, MissingGitHubUserError } from "../../server/utils/github/github-repositories";

const githubApiToken = "test-token";
const username = "example-user";
const fetchMock = vi.fn<typeof fetch>();

const website = {
    name: "website",
    html_url: "https://github.com/example-user/website",
    description: "My personal website",
    stargazers_count: 7,
    archived: false
};
const library = {
    name: "library",
    html_url: "https://github.com/example-user/library",
    description: null,
    archived: false
};

function respondWithRepository(repository: Record<string, unknown>, languages: Record<string, number> = {}) {
    fetchMock.mockResolvedValueOnce(Response.json([repository]))
        .mockResolvedValueOnce(Response.json(languages));
}

describe("getActiveRepositories", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("requests repositories and languages with the trimmed username and API token", async () => {
        respondWithRepository(website);

        await getActiveRepositories(githubApiToken, `  ${username}  `);

        const requests = fetchMock.mock.calls.map(([url, init]) => new Request(url, init));
        expect(requests.map((request) => request.url)).toEqual([
            "https://api.github.com/users/example-user/repos",
            "https://api.github.com/repos/example-user/website/languages"
        ]);
        for (const request of requests) {
            expect(request.method).toBe("GET");
            expect(request.headers.get("authorization")).toBe("token test-token");
        }
    });

    it("converts GitHub repositories into portfolio repositories", async () => {
        respondWithRepository(website, { Vue: 5000, TypeScript: 3000 });

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories).toEqual([{
            url: "https://github.com/example-user/website",
            name: "website",
            description: "My personal website",
            stars: 7,
            languages: ["Vue", "TypeScript"]
        }]);
    });

    it("keeps active repositories in source order when the second language response arrives first", async () => {
        const languageUrls: string[] = [];
        const bothLanguagesRequested = Promise.withResolvers<void>();

        fetchMock.mockResolvedValueOnce(Response.json([
            website,
            { name: "archived", archived: true },
            library
        ])).mockImplementation(async (url) => {
            languageUrls.push(String(url));
            if (languageUrls.length === 2) {
                bothLanguagesRequested.resolve();
            }

            if (url === "https://api.github.com/repos/example-user/website/languages") {
                await bothLanguagesRequested.promise;
                return Response.json({ Vue: 5000 });
            }
            if (url === "https://api.github.com/repos/example-user/library/languages") {
                return Response.json({ Java: 3000 });
            }
            throw new Error(`Unexpected GitHub request: ${url}`);
        });

        const repositories = await getActiveRepositories(githubApiToken, username);

        expect(repositories).toMatchObject([
            { name: "website", languages: ["Vue"] },
            { name: "library", languages: ["Java"] }
        ]);
        expect(languageUrls).not.toContain("https://api.github.com/repos/example-user/archived/languages");
    });

    it("treats a missing star count as zero stars", async () => {
        respondWithRepository({ ...website, stargazers_count: undefined });

        const [repository] = await getActiveRepositories(githubApiToken, username);

        expect(repository?.stars).toBe(0);
    });

    it("rejects when GitHub refuses the repository request", async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ message: "Bad credentials" }, { status: 401 }));

        await expect(getActiveRepositories(githubApiToken, username)).rejects.toMatchObject({ status: 401 });
    });

    it("rejects the whole result when one language request fails", async () => {
        fetchMock.mockResolvedValueOnce(Response.json([website, library]))
            .mockResolvedValueOnce(Response.json({ Vue: 5000 }))
            .mockResolvedValueOnce(Response.json({ message: "Not Found" }, { status: 404 }));

        await expect(getActiveRepositories(githubApiToken, username)).rejects.toMatchObject({ status: 404 });
    });

    it.each([undefined, "", "   "])("fails with MissingGitHubUserError when the username is %j", async (invalidUsername) => {
        await expect(getActiveRepositories(githubApiToken, invalidUsername))
            .rejects.toThrow(MissingGitHubUserError);

        expect(fetchMock).not.toHaveBeenCalled();
    });
});

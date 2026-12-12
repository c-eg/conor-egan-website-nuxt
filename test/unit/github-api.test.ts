import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRepositories, getRepositoryLanguages } from "../../server/utils/github/github-api";

const githubApiToken = "test-token";
const username = "example-user";

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            "content-type": "application/json",
            ...headers
        }
    });
}

function respondWith(status: number, body: unknown, headers?: Record<string, string>) {
    fetchMock.mockResolvedValue(jsonResponse(status, body, headers));
}

function respondOnceWith(status: number, body: unknown, headers?: Record<string, string>) {
    fetchMock.mockResolvedValueOnce(jsonResponse(status, body, headers));
}

function sentRequest(index = 0) {
    const [url, init] = fetchMock.mock.calls[index] ?? [];
    return {
        url: String(url),
        method: init?.method,
        headers: new Headers(init?.headers)
    };
}

function sentRequests() {
    return fetchMock.mock.calls.map((_, index) => sentRequest(index));
}

describe("GitHub API", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe("getRepositories", () => {
        it("requests the user's repositories with the API token and page parameters", async () => {
            respondWith(200, []);

            await getRepositories(githubApiToken, username);

            const request = sentRequest();
            expect(request.method).toBe("GET");
            expect(request.url).toBe("https://api.github.com/users/example-user/repos?per_page=100&page=1");
            expect(request.headers.get("authorization")).toBe("token test-token");
        });

        it("returns the repositories from a single-page response", async () => {
            const repositories = [{ name: "website" }, { name: "library" }];
            respondWith(200, repositories);

            await expect(getRepositories(githubApiToken, username)).resolves.toEqual(repositories);
            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it("paginates while the Link header includes a next page", async () => {
            respondOnceWith(200, [{ name: "repo-1" }, { name: "repo-2" }], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=2>; rel="next", <https://api.github.com/users/example-user/repos?per_page=100&page=3>; rel="last"'
            });
            respondOnceWith(200, [{ name: "repo-3" }], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=1>; rel="prev", <https://api.github.com/users/example-user/repos?per_page=100&page=3>; rel="next", <https://api.github.com/users/example-user/repos?per_page=100&page=3>; rel="last"'
            });
            respondOnceWith(200, [{ name: "repo-4" }], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=2>; rel="prev", <https://api.github.com/users/example-user/repos?per_page=100&page=1>; rel="first"'
            });

            const repositories = await getRepositories(githubApiToken, username);

            expect(repositories).toEqual([
                { name: "repo-1" },
                { name: "repo-2" },
                { name: "repo-3" },
                { name: "repo-4" }
            ]);
            expect(sentRequests().map((request) => request.url)).toEqual([
                "https://api.github.com/users/example-user/repos?per_page=100&page=1",
                "https://api.github.com/users/example-user/repos?per_page=100&page=2",
                "https://api.github.com/users/example-user/repos?per_page=100&page=3"
            ]);
        });

        it("stops paginating when a page is empty even if a next link is present", async () => {
            respondOnceWith(200, [{ name: "repo-1" }], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=2>; rel="next"'
            });
            respondOnceWith(200, [], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=3>; rel="next"'
            });

            await expect(getRepositories(githubApiToken, username)).resolves.toEqual([{ name: "repo-1" }]);
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        it("stops paginating once the maximum page cap is reached", async () => {
            fetchMock.mockImplementation(async (input) => {
                const url = new URL(String(input));
                const page = Number(url.searchParams.get("page"));
                return jsonResponse(200, [{ name: `repo-${page}` }], {
                    link: `<https://api.github.com/users/example-user/repos?per_page=100&page=${page + 1}>; rel="next"`
                });
            });

            const repositories = await getRepositories(githubApiToken, username);

            expect(fetchMock).toHaveBeenCalledTimes(10);
            expect(repositories).toHaveLength(10);
            expect(repositories[0]).toEqual({ name: "repo-1" });
            expect(repositories[9]).toEqual({ name: "repo-10" });
        });

        it("rejects when GitHub responds with an error", async () => {
            respondWith(401, { message: "Bad credentials" });

            await expect(getRepositories(githubApiToken, username)).rejects.toMatchObject({ status: 401 });
        });

        it("rejects when a subsequent page responds with an error", async () => {
            respondOnceWith(200, [{ name: "repo-1" }], {
                link: '<https://api.github.com/users/example-user/repos?per_page=100&page=2>; rel="next"'
            });
            respondOnceWith(500, { message: "Internal Server Error" });

            await expect(getRepositories(githubApiToken, username)).rejects.toMatchObject({ status: 500 });
        });
    });

    describe("getRepositoryLanguages", () => {
        it("requests the repository's languages with the API token", async () => {
            respondWith(200, {});

            await getRepositoryLanguages(githubApiToken, username, "website");

            const request = sentRequest();
            expect(request.method).toBe("GET");
            expect(request.url).toBe("https://api.github.com/repos/example-user/website/languages");
            expect(request.headers.get("authorization")).toBe("token test-token");
        });

        it("returns the languages from the response", async () => {
            respondWith(200, { Vue: 5000, TypeScript: 3000 });

            await expect(getRepositoryLanguages(githubApiToken, username, "website"))
                .resolves.toEqual({ Vue: 5000, TypeScript: 3000 });
        });

        it("rejects when GitHub responds with an error", async () => {
            respondWith(404, { message: "Not Found" });

            await expect(getRepositoryLanguages(githubApiToken, username, "missing"))
                .rejects.toMatchObject({ status: 404 });
        });
    });
});

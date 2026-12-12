import { describe, expect, it, vi } from "vitest";
import {
    REPOSITORIES_CACHE_CONTROL,
    REPOSITORIES_ERROR_CACHE_CONTROL,
    withRepositoriesCacheControl
} from "../../server/utils/github/github-repositories-cache";

describe("GitHub repositories cache", () => {
    describe("REPOSITORIES_CACHE_CONTROL", () => {
        it("configures Vercel CDN caching with s-maxage and stale-while-revalidate", () => {
            expect(REPOSITORIES_CACHE_CONTROL).toBe("public, max-age=0, s-maxage=300, stale-while-revalidate=3600");
        });
    });

    describe("withRepositoriesCacheControl", () => {
        it("sets the CDN Cache-Control header and returns the result on success", async () => {
            const setCacheControl = vi.fn();
            const repositories = [{ name: "website" }];

            const result = await withRepositoriesCacheControl(
                setCacheControl,
                async () => repositories
            );

            expect(result).toBe(repositories);
            expect(setCacheControl).toHaveBeenCalledTimes(1);
            expect(setCacheControl).toHaveBeenCalledWith(REPOSITORIES_CACHE_CONTROL);
        });

        it("sets no-store and rethrows when loading fails", async () => {
            const setCacheControl = vi.fn();
            const error = new Error("GitHub API error");

            await expect(
                withRepositoriesCacheControl(setCacheControl, async () => {
                    throw error;
                })
            ).rejects.toBe(error);

            expect(setCacheControl).toHaveBeenCalledTimes(1);
            expect(setCacheControl).toHaveBeenCalledWith(REPOSITORIES_ERROR_CACHE_CONTROL);
            expect(REPOSITORIES_ERROR_CACHE_CONTROL).toBe("no-store");
        });
    });
});

import { describe, expect, it } from "vitest";
import { registerEndpoint, renderSuspended } from "@nuxt/test-utils/runtime";
import { fireEvent, screen, waitFor } from "@testing-library/vue";
import type { Repository } from "~/shared/types/github";
import ProjectsPage from "~/pages/projects.vue";
import { createRepository } from "./fixtures/repository";

const website = createRepository({ name: "website", stars: 7, languages: ["Vue", "TypeScript"] });
const library = createRepository({ name: "library", stars: 20, languages: ["Java"] });
const scripts = createRepository({ name: "scripts", stars: 3, languages: ["TypeScript", "Shell"] });

function respondWithRepositories(handler: () => Repository[] | Promise<Repository[]>) {
    registerEndpoint("/api/github/repositories", { handler, once: true });
}

async function renderLoadedProjectsPage() {
    await renderSuspended(ProjectsPage);
    await screen.findByRole("heading", { level: 1 });
}

function projectNames(): string[] {
    return screen.getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent?.trim() ?? "");
}

function projectControls() {
    return {
        filter: screen.getByRole<HTMLSelectElement>("combobox", { name: /filter/i }),
        sort: screen.getByRole<HTMLSelectElement>("combobox", { name: /sort/i })
    };
}

describe("projects page", () => {
    it("announces that the projects are loading while they load", async () => {
        respondWithRepositories(() => new Promise(() => {}));

        await renderSuspended(ProjectsPage);

        expect(screen.getByRole("status").textContent).toBe("Loading projects...");
        expect(screen.queryAllByRole("heading")).toEqual([]);
    });

    it("shows an error message when the projects fail to load", async () => {
        respondWithRepositories(() => {
            throw createError({ statusCode: 502 });
        });

        await renderSuspended(ProjectsPage);

        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Sorry, there was an error loading the projects. Please come back later.");
    });

    it("shows a message when there are no projects", async () => {
        respondWithRepositories(() => []);

        await renderSuspended(ProjectsPage);

        expect(await screen.findByText("There are no projects at the moment.")).toBeTruthy();
    });

    it("defaults to all projects with the most stars first", async () => {
        respondWithRepositories(() => [website, library, scripts]);

        await renderLoadedProjectsPage();

        const { filter, sort } = projectControls();
        expect(filter.value).toBe("All");
        expect(sort.value).toBe("Stars Descending");
        expect(projectNames()).toEqual(["library", "website", "scripts"]);
    });

    it("shows only the projects that use the chosen language", async () => {
        respondWithRepositories(() => [website, library, scripts]);
        await renderLoadedProjectsPage();

        await fireEvent.update(projectControls().filter, "TypeScript");

        expect(projectNames()).toEqual(["website", "scripts"]);
    });

    it("keeps the chosen sort when filtering by language and returning to All", async () => {
        respondWithRepositories(() => [website, library, scripts]);
        await renderLoadedProjectsPage();
        const { filter, sort } = projectControls();

        await fireEvent.update(sort, "Name Ascending");

        expect(projectNames()).toEqual(["library", "scripts", "website"]);

        await fireEvent.update(filter, "TypeScript");

        expect(projectNames()).toEqual(["scripts", "website"]);
        expect(sort.value).toBe("Name Ascending");

        await fireEvent.update(filter, "All");

        expect(projectNames()).toEqual(["library", "scripts", "website"]);
        expect(sort.value).toBe("Name Ascending");
    });

    it("sets the page title", async () => {
        respondWithRepositories(() => []);

        await renderSuspended(ProjectsPage);

        await waitFor(() => expect(document.title).toBe("Projects | Conor Egan"));
    });
});

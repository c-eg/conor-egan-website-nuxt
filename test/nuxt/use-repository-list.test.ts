import { describe, expect, it } from "vitest";
import { useRepositoryList, type RepositorySortOption } from "~/composables/repositories/use-repository-list";
import type { Repository } from "~/shared/types/github";
import { createRepository, namesOf } from "./fixtures/repository";

const alpha = createRepository({ name: "alpha", stars: 5, languages: ["Vue", "TypeScript"] });
const bravo = createRepository({ name: "bravo", stars: 20, languages: ["Java"] });
const charlie = createRepository({ name: "charlie", stars: 1, languages: ["TypeScript", "Shell"] });
const notes = createRepository({ name: "notes", languages: [] });

const sortCases: { sortOption: RepositorySortOption, expectedNames: string[] }[] = [
    { sortOption: "Name Ascending", expectedNames: ["alpha", "bravo", "charlie"] },
    { sortOption: "Name Descending", expectedNames: ["charlie", "bravo", "alpha"] },
    { sortOption: "Stars Ascending", expectedNames: ["charlie", "alpha", "bravo"] },
    { sortOption: "Stars Descending", expectedNames: ["bravo", "alpha", "charlie"] }
];

describe("useRepositoryList", () => {
    it("shows all repositories with the most stars first by default", () => {
        const repositories = ref([alpha, notes, bravo, charlie]);
        const { visibleRepositories, selectedLanguage, selectedSort } = useRepositoryList(repositories);

        expect(selectedLanguage.value).toBe("All");
        expect(selectedSort.value).toBe("Stars Descending");
        expect(namesOf(visibleRepositories.value)).toEqual(["bravo", "alpha", "charlie", "notes"]);
    });

    it("shows only repositories that use the selected language", () => {
        const { visibleRepositories, selectedLanguage } = useRepositoryList(ref([charlie, notes, bravo, alpha]));

        selectedLanguage.value = "TypeScript";

        expect(namesOf(visibleRepositories.value)).toEqual(["alpha", "charlie"]);
    });

    it("offers All and every distinct language in alphabetical order even while filtering", () => {
        const { languageOptions, selectedLanguage } = useRepositoryList(ref([alpha, bravo, charlie, notes]));

        selectedLanguage.value = "TypeScript";

        expect(languageOptions.value).toEqual(["All", "Java", "Shell", "TypeScript", "Vue"]);
    });

    it("updates the language options and sorted list when repositories load", () => {
        const repositories = ref<Repository[]>([]);
        const { languageOptions, visibleRepositories } = useRepositoryList(repositories);

        expect(languageOptions.value).toEqual(["All"]);
        expect(visibleRepositories.value).toEqual([]);

        repositories.value = [alpha, bravo];

        expect(languageOptions.value).toEqual(["All", "Java", "TypeScript", "Vue"]);
        expect(namesOf(visibleRepositories.value)).toEqual(["bravo", "alpha"]);
    });

    it("applies the current language and sort to replacement repositories", () => {
        const repositories = ref([alpha, bravo]);
        const { visibleRepositories, selectedLanguage, selectedSort } = useRepositoryList(repositories);
        selectedLanguage.value = "TypeScript";
        selectedSort.value = "Name Descending";

        expect(namesOf(visibleRepositories.value)).toEqual(["alpha"]);

        repositories.value = [alpha, notes, charlie];

        expect(namesOf(visibleRepositories.value)).toEqual(["charlie", "alpha"]);
    });

    it("offers the sort choices in display order", () => {
        const { sortOptions } = useRepositoryList(ref([]));

        expect(sortOptions).toEqual(sortCases.map(({ sortOption }) => sortOption));
    });

    it.each(sortCases)("sorts by $sortOption", ({ sortOption, expectedNames }) => {
        const { visibleRepositories, selectedSort } = useRepositoryList(ref([bravo, charlie, alpha]));

        selectedSort.value = sortOption;

        expect(namesOf(visibleRepositories.value)).toEqual(expectedNames);
    });

    it("leaves the source repositories in their original order", () => {
        const repositories = ref([charlie, alpha, bravo]);
        const { visibleRepositories, selectedSort } = useRepositoryList(repositories);

        selectedSort.value = "Name Ascending";

        expect(namesOf(visibleRepositories.value)).toEqual(["alpha", "bravo", "charlie"]);
        expect(namesOf(repositories.value)).toEqual(["charlie", "alpha", "bravo"]);
    });
});

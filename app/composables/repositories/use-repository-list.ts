import type { Repository } from "~/shared/types/github";

const allLanguages = "All";

const sortComparisons = {
    "Name Ascending": (a, b) => a.name.localeCompare(b.name),
    "Name Descending": (a, b) => b.name.localeCompare(a.name),
    "Stars Ascending": (a, b) => a.stars - b.stars,
    "Stars Descending": (a, b) => b.stars - a.stars
} satisfies Record<string, (a: Repository, b: Repository) => number>;

export type RepositorySortOption = keyof typeof sortComparisons;

export function useRepositoryList(repositories: Ref<Repository[]>) {
    const selectedLanguage = ref(allLanguages);
    const sortOptions = Object.keys(sortComparisons);
    const selectedSort = ref<RepositorySortOption>("Stars Descending");

    const languageOptions = computed(() => {
        const languages = [...new Set(repositories.value.flatMap(repo => repo.languages))];
        return [allLanguages, ...languages.sort((a, b) => a.localeCompare(b))];
    });

    const visibleRepositories = computed(() => {
        const language = selectedLanguage.value;
        return repositories.value
            .filter(repo => language === allLanguages || repo.languages.includes(language))
            .sort(sortComparisons[selectedSort.value]);
    });

    return { visibleRepositories, languageOptions, selectedLanguage, sortOptions, selectedSort };
}

export function useRepositories() {
    return useLazyFetch("/api/github/repositories", {
        key: "github-repositories",
        default: () => []
    });
}

/** Die wenigen Stellen, an denen sich die WebView unter Windows anders verhält als die unter Linux */
export const isWindows = typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");

package io.github.eyalshimshi.newscenter.data

import java.net.URI
import java.util.Locale

/**
 * What the elections screen's page may read through the app, over HTTPS: Wikipedia in English and
 * Hebrew, Wikidata, Google News searches, and the elections list GitHub's daily job publishes in
 * this project's repository. Anything else is refused, so the page can't be used to reach other
 * sites.
 */
object ElectionsFetch {
    private val HOSTS = setOf("en.wikipedia.org", "he.wikipedia.org", "www.wikidata.org", "news.google.com")
    private const val DATA_HOST = "raw.githubusercontent.com"
    private const val DATA_PATH = "/EyalShimshi/news-center/"

    fun isAllowed(url: String): Boolean {
        if (!isHttpUrl(url) || isBlockedAddress(url)) return false
        val uri = runCatching { URI(url.trim()) }.getOrNull() ?: return false
        if (!uri.scheme.equals("https", ignoreCase = true) || uri.rawUserInfo != null) return false
        val host = uri.host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
        return host in HOSTS || (host == DATA_HOST && uri.path.orEmpty().startsWith(DATA_PATH))
    }
}

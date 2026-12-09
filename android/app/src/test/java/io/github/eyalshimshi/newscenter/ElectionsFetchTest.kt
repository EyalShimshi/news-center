package io.github.eyalshimshi.newscenter

import io.github.eyalshimshi.newscenter.data.BLOCKED_DOMAINS
import io.github.eyalshimshi.newscenter.data.ElectionsFetch
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ElectionsFetchTest {

    @Test
    fun theElectionSourcesAreAllowed() {
        assertTrue(ElectionsFetch.isAllowed("https://en.wikipedia.org/w/api.php?action=parse&page=2027%20national%20electoral%20calendar"))
        assertTrue(ElectionsFetch.isAllowed("https://he.wikipedia.org/w/api.php?action=query&prop=extracts&titles=x"))
        assertTrue(ElectionsFetch.isAllowed("https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q403"))
        assertTrue(ElectionsFetch.isAllowed("https://news.google.com/rss/search?q=election&hl=en-US&gl=US&ceid=US:en"))
        assertTrue(ElectionsFetch.isAllowed("https://raw.githubusercontent.com/EyalShimshi/news-center/data/elections.json"))
    }

    @Test
    fun otherSitesAndPlainHttpAreRefused() {
        assertFalse(ElectionsFetch.isAllowed("http://en.wikipedia.org/w/api.php"))
        assertFalse(ElectionsFetch.isAllowed("https://fr.wikipedia.org/w/api.php"))
        assertFalse(ElectionsFetch.isAllowed("https://en.wikipedia.org.example.com/"))
        assertFalse(ElectionsFetch.isAllowed("https://raw.githubusercontent.com/someone/else/main/data.json"))
        assertFalse(ElectionsFetch.isAllowed("https://user@news.google.com/rss"))
        assertFalse(ElectionsFetch.isAllowed("https://${BLOCKED_DOMAINS.first()}/"))
        assertFalse(ElectionsFetch.isAllowed("file:///data/data/x"))
        assertFalse(ElectionsFetch.isAllowed(""))
    }
}

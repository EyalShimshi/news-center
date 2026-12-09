package io.github.eyalshimshi.newscenter.ui.web

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.material3.ColorScheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import io.github.eyalshimshi.newscenter.data.BLOCKED_DOMAINS
import io.github.eyalshimshi.newscenter.data.Http
import io.github.eyalshimshi.newscenter.data.KnessetFetch
import io.github.eyalshimshi.newscenter.data.hostName
import io.github.eyalshimshi.newscenter.data.isBlockedAddress
import io.github.eyalshimshi.newscenter.playback.PlayerPool
import io.github.eyalshimshi.newscenter.ui.openUrl
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.Locale
import kotlin.math.roundToInt
import org.json.JSONObject

/** What a section's page asks the app to do. */
sealed interface PageRequest {
    /** Show this Knesset channel big on the Watch screen, heard alone. */
    data class Watch(val id: String) : PageRequest

    /** Play a recording (or a live room that isn't among the channels). */
    data class Play(val url: String, val title: String) : PageRequest

    data object RefreshChannels : PageRequest

    data class Message(val text: String) : PageRequest
}

/**
 * A section that shows one of the Windows app's views: the Knesset (assets/knesset/) or world
 * elections (assets/elections/), in one WebView that lives as long as the app's screen, so
 * switching tabs keeps its place and its data. A page can't read other sites, so it asks at
 * /__fetch, which the app answers through [Http] (blocked sites refused at every redirect) for the
 * addresses [isAllowed] lets through. The page's address names the blocked sites, so it can leave
 * out news from them too.
 */
class SectionWeb(
    private val context: Context,
    private val http: Http,
    /** The page's folder in the assets, also the start of its lines in the log ("knesset"). */
    private val page: String,
    private val isAllowed: (String) -> Boolean,
) {

    /** Changes when the page had to start over (its renderer was stopped), so it's shown anew. */
    var generation by mutableIntStateOf(0)
        private set

    /** The page has a detail or a player open, which the back gesture closes first. */
    var canGoBack by mutableStateOf(false)
        private set

    var onRequest: ((PageRequest) -> Unit)? = null

    private var webView: WebView? = null
    private val main = Handler(Looper.getMainLooper())
    private var ready = false
    private var theme = ""
    private var channels = ""

    /** The page, created on first use with the app's colors ([theme], see KnessetScreen). */
    fun obtain(theme: String): WebView {
        this.theme = theme
        return webView ?: create().also { webView = it }
    }

    fun setTheme(json: String) {
        if (json == theme) return
        theme = json
        if (ready) evaluate("window.__nc&&window.__nc.theme($json)")
    }

    fun setChannels(json: String) {
        if (json == channels) return
        channels = json
        if (ready) evaluate("window.__nc&&window.__nc.channels($json)")
    }

    fun back() = evaluate("window.__nc&&window.__nc.back()")

    /** While the screen is out of sight the page counts as hidden and stops refreshing. */
    fun onShown() {
        webView?.onResume()
    }

    fun onHidden() {
        webView?.onPause()
    }

    fun destroy() {
        webView?.let { view ->
            (view.parent as? ViewGroup)?.removeView(view)
            view.destroy()
        }
        webView = null
        ready = false
        canGoBack = false
    }

    private fun evaluate(script: String) {
        webView?.evaluateJavascript(script, null)
    }

    private fun handle(data: String?) {
        val message = runCatching { JSONObject(data.orEmpty()) }.getOrNull() ?: return
        when (message.optString("type")) {
            "ready" -> {
                ready = true
                if (theme.isNotEmpty()) evaluate("window.__nc&&window.__nc.theme($theme)")
                if (channels.isNotEmpty()) evaluate("window.__nc&&window.__nc.channels($channels)")
            }
            "back" -> canGoBack = message.optBoolean("open")
            "log" -> Log.i(PlayerPool.TAG, "$page: " + message.optString("text").take(MAX_LOG_CHARS))
            "watch" -> onRequest?.invoke(PageRequest.Watch(message.optString("id")))
            "play" -> onRequest?.invoke(PageRequest.Play(message.optString("url"), message.optString("title")))
            "refresh" -> onRequest?.invoke(PageRequest.RefreshChannels)
            "toast" -> onRequest?.invoke(PageRequest.Message(message.optString("text").take(MAX_MESSAGE_CHARS)))
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(): WebView {
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()
        return WebView(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            // Desktop-sized text, a little larger for a phone, following the system's font size.
            settings.textZoom = (context.resources.configuration.fontScale * TEXT_ZOOM).roundToInt()
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                WebViewCompat.addWebMessageListener(this, BRIDGE, setOf(ORIGIN)) { _, message, _, isMainFrame, _ ->
                    if (isMainFrame) handle(message.data)
                }
            } else {
                addJavascriptInterface(Bridge(), BRIDGE)
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    val url = request.url
                    if (url.host == HOST) return if (url.path == FETCH_PATH) fetch(request) else assets.shouldInterceptRequest(url)
                    return if (isBlockedAddress(url.toString())) reply(403, "") else null
                }

                // The page stays put; its links (articles, documents) open in the browser.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url
                    if (url.host == HOST) return false
                    val address = url.toString()
                    if ((url.scheme == "https" || url.scheme == "http") && !isBlockedAddress(address)) openUrl(context, address)
                    return true
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    Log.w(PlayerPool.TAG, "$page: the page's renderer stopped (crash: ${detail.didCrash()})")
                    if (view === webView) {
                        destroy()
                        generation++
                    }
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                    if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        Log.w(PlayerPool.TAG, "$page page: ${message.message()} (${message.sourceId()}:${message.lineNumber()})")
                    }
                    return true
                }
            }
            val blocked = Uri.encode(BLOCKED_DOMAINS.joinToString(","))
            loadUrl("$ORIGIN/assets/$page/index.html?theme=${Uri.encode(theme)}&blocked=$blocked")
        }
    }

    /** Runs on one of the WebView's network threads, so it may wait for the answer. */
    private fun fetch(request: WebResourceRequest): WebResourceResponse {
        val target = request.url.getQueryParameter("u").orEmpty()
        if (request.method != "GET" || !isAllowed(target)) return reply(403, "")
        return try {
            val response = http.fetchText(target)
            reply(KnessetFetch.pageStatus(response.status), response.text)
        } catch (e: IOException) {
            Log.w(PlayerPool.TAG, "$page: ${hostName(target)} didn't answer: ${e.message}")
            reply(502, "", mapOf(ERROR_HEADER to "network"))
        }
    }

    private fun reply(status: Int, text: String, headers: Map<String, String> = emptyMap()): WebResourceResponse =
        WebResourceResponse(
            "text/plain",
            "utf-8",
            status,
            if (status in 200..299) "OK" else "Error",
            headers + ("Cache-Control" to "no-store"),
            ByteArrayInputStream(text.toByteArray(Charsets.UTF_8)),
        )

    /** For WebViews without message listeners; the page only ever posts JSON text. */
    private inner class Bridge {
        @JavascriptInterface
        fun postMessage(data: String?) {
            main.post { handle(data) }
        }
    }

    private companion object {
        const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val ORIGIN = "https://$HOST"
        const val FETCH_PATH = "/__fetch"
        const val BRIDGE = "NewsCenterHost"
        const val ERROR_HEADER = "X-NC-Error"
        const val TEXT_ZOOM = 110f
        const val MAX_LOG_CHARS = 300
        const val MAX_MESSAGE_CHARS = 200
    }
}

/** The Material colors a section's page uses (its index.html sets them as --m-* variables). */
fun pageTheme(colors: ColorScheme): String {
    val roles = linkedMapOf(
        "background" to colors.background,
        "surfaceContainerLow" to colors.surfaceContainerLow,
        "surfaceContainer" to colors.surfaceContainer,
        "surfaceContainerHigh" to colors.surfaceContainerHigh,
        "surfaceContainerHighest" to colors.surfaceContainerHighest,
        "onSurface" to colors.onSurface,
        "onSurfaceVariant" to colors.onSurfaceVariant,
        "outline" to colors.outline,
        "outlineVariant" to colors.outlineVariant,
        "primary" to colors.primary,
        "onPrimary" to colors.onPrimary,
        "primaryContainer" to colors.primaryContainer,
        "onPrimaryContainer" to colors.onPrimaryContainer,
        "secondaryContainer" to colors.secondaryContainer,
        "onSecondaryContainer" to colors.onSecondaryContainer,
        "error" to colors.error,
    )
    val values = JSONObject()
    roles.forEach { (name, color) -> values.put(name, String.format(Locale.ROOT, "#%06X", color.toArgb() and 0xFFFFFF)) }
    return JSONObject().put("dark", colors.background.luminance() < 0.5f).put("colors", values).toString()
}

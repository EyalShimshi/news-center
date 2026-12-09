package io.github.eyalshimshi.newscenter.ui.elections

import android.view.ViewGroup
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.github.eyalshimshi.newscenter.ui.NewsCenterViewModel
import io.github.eyalshimshi.newscenter.ui.web.PageRequest
import io.github.eyalshimshi.newscenter.ui.web.SectionWeb
import io.github.eyalshimshi.newscenter.ui.web.pageTheme

/**
 * Elections around the world in Hebrew, as in the Windows app's elections view: the coming ones
 * with a countdown, the latest ones, a calendar, the news and a guide (assets/elections/).
 */
@Composable
fun ElectionsScreen(web: SectionWeb, viewModel: NewsCenterViewModel) {
    val colors = MaterialTheme.colorScheme
    val theme = remember(colors) { pageTheme(colors) }

    val page = remember(web.generation) { web.obtain(theme) }
    LaunchedEffect(theme) { web.setTheme(theme) }

    DisposableEffect(web, viewModel) {
        web.onRequest = { request -> if (request is PageRequest.Message) viewModel.showMessage(request.text) }
        onDispose { web.onRequest = null }
    }

    // Out of sight (another tab, or the app in the background), the page counts as hidden.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle, page) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> web.onShown()
                Lifecycle.Event.ON_STOP -> web.onHidden()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            web.onHidden()
        }
    }

    BackHandler(enabled = web.canGoBack) { web.back() }

    key(page) {
        AndroidView(
            // The same page comes back each time the tab is shown; it's destroyed with the screen.
            factory = {
                (page.parent as? ViewGroup)?.removeView(page)
                page
            },
            modifier = Modifier.fillMaxSize(),
        )
    }
}

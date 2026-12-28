# Keep RankUp WebView JavascriptInterface methods intact in release builds
-keepclassmembers class com.rankup.app.MainActivity$RankUpNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface

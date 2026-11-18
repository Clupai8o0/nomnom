/**
 * Share a photo into nomnom from Android's share sheet (Photos, Camera...).
 *
 * The share arrives as ACTION_SEND with a content:// stream this app has been
 * granted for as long as the activity lives. MainActivity swaps the intent for
 * a nomnom://share?uri=content://... link before React sees it, so
 * expo-router opens src/app/share.tsx on a cold start and a warm one alike.
 * The intent filter itself is `android.intentFilters` in app.json.
 */
const { withMainActivity } = require("expo/config-plugins");

const MARK = "// nomnom share intent";

const IMPORTS = ["android.content.Intent", "android.net.Uri"];

const METHODS = `
  ${MARK}: a photo shared from another app, rewritten into a deep link.
  override fun onNewIntent(intent: Intent) {
    val shared = shareToView(intent) ?: intent
    setIntent(shared)
    super.onNewIntent(shared)
  }

  private fun shareToView(intent: Intent?): Intent? {
    if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("image/") != true) {
      return intent
    }
    val source: Uri = (if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }) ?: return intent
    // Only another app's content; never a path into our own storage. A "0@"
    // user prefix is stripped by Android, so refuse any authority carrying one.
    val authority = source.authority ?: return intent
    if (source.scheme != "content" || authority.contains('@') || authority.startsWith(packageName)) {
      return intent
    }
    // No reading here: a cloud photo can take seconds and this is the UI
    // thread. share.tsx copies it with expo-file-system's async copy.
    return Intent(Intent.ACTION_VIEW, Uri.parse("nomnom://share?uri=" + Uri.encode(source.toString())))
  }
`;

function addShare(src)
{
  if (src.includes(MARK)) {
    return src;
  }
  for (const name of IMPORTS) {
    if (!src.includes(`import ${name}\n`)) {
      src = src.replace(/^(package [^\n]+\n)/, `$1import ${name}\n`);
    }
  }
  if (!/^\s*super\.onCreate\(/m.test(src)) {
    throw new Error("with-share-intent: MainActivity has no super.onCreate call to hook");
  }
  src = src.replace(/^(\s*)(super\.onCreate\()/m, `$1${MARK}\n$1shareToView(intent)?.let { intent = it }\n$1$2`);
  const end = src.lastIndexOf("}");
  return src.slice(0, end) + METHODS + src.slice(end);
}

module.exports = function withShareIntent(config)
{
  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== "kt") {
      throw new Error("with-share-intent: expected a Kotlin MainActivity");
    }
    mod.modResults.contents = addShare(mod.modResults.contents);
    return mod;
  });
};

module.exports.addShare = addShare;

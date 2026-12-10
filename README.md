# Torrent Client (TorBox)

This is a web torrent client that uses your [TorBox](https://torbox.app) account to do the downloading. TorBox fetches each torrent on its own servers, connecting to normal peers just like a desktop client. You then download the finished files from TorBox at full speed, or stream them.

It's one static `index.html`, so it runs free on GitHub Pages.

## Features
- **Plays MKV/HEVC in the app**: files Safari can't play directly are streamed through TorBox, which converts them when needed. Pick the audio language and subtitles under the video.
- **Poster library**: ▦ shows your downloads as posters with titles and years (from Cinemeta, the free catalog Stremio uses). ☰ switches back to the list. Tap a poster for details, episodes and actions.
- **Trakt sync**: watched movies and episodes (files named like S01E05) are marked on your Trakt account. See *Trakt setup* below.
- **Direct links and Usenet**: paste a file-host link or an NZB link (or upload a .nzb) in Add, and TorBox downloads it like a torrent.
- **Search filters**: filter results by quality and size, hide dead torrents, and sort by seeds, size or date.
- **Home Screen app**: in Safari, tap Share → Add to Home Screen. It opens full screen with its own icon.
- **Filter and sort** your list: All / Downloading / Ready tabs, a filter box, and sorting by newest, oldest, name or size.
- **Episodes**: series play in order, with Prev/Next, an episode picker and auto-play of the next episode. "Continue" picks up where you are.
- **Resume**: playback position is saved on your device, and progress and ✓ watched marks show in the file list. For formats that open in VLC/Infuse, tap **Mark watched**.
- **Read ebooks**: PDFs and EPUBs open in the app with 📖 Read. Your page is remembered, and the button changes to Continue. Tap the screen edges or ‹ › to turn pages, A−/A+ to change text size (zoom for PDFs), and pick chapters from the menu. **Send to Books** opens the iPhone share sheet so you can save the book to Apple Books, Kindle or Files.
- **Subtitles**: .srt/.vtt files in the torrent load into the player automatically. Use the captions button to switch tracks.
- **Search** the public [Torrents.csv](https://torrents-csv.com) index through your Worker. Results TorBox already has are marked ⚡ Instant and listed first. Tap **Add** to send one to your account.
- **Web search buttons**: add your own sites in ⚙︎ Settings (one per line, `Name | https://site/search?q=%s`). Copy a magnet link there, then tap **Paste & add**.
- Add torrents from magnet links, info hashes, or `.torrent` files
- See live progress, speed, seeds, peers, and time left for each torrent
- Download single files or a whole torrent as a .zip
- **▶ Play**: watch or listen to finished files in the app. MP4, MOV, M4V, MP3, M4A and similar formats play in the browser. Other formats, like MKV, open in VLC or Infuse with one tap.
- **AirPlay / Chromecast**: the player has an AirPlay button in Safari. **Cast to TV** appears in Chrome on Android or a computer. On iPhone, to use a Chromecast, open the file in VLC and cast from there.
- **Copy link**: paste a file's link into another player to stream it
- Delete torrents, or ask trackers for more peers
- Auto-add from a link: `https://<you>.github.io/<repo>/?magnet=<magnet-uri>`

## 1. Deploy on GitHub Pages
1. Create a public repo, for example `torrent-client`, and upload `index.html` and `README.md`. Don't upload anything that contains your API key.
2. Go to **Settings → Pages**. Choose **Deploy from a branch**, pick `main` and `/ (root)`, then click **Save**.
3. The app goes live at `https://<your-username>.github.io/<repo-name>/`.
4. Open it, tap ⚙︎, paste your TorBox API key (from torbox.app → Settings), and tap **Save & test**.

## 2. If it says the connection was blocked (proxy setup)
Browsers only let a page talk to another site's API when that API allows it. If TorBox doesn't allow calls from your GitHub Pages site, use the included Cloudflare Worker as a private proxy. It's free:

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Worker**. Name it something like `torbox-proxy` and deploy it.
2. Click **Edit code**, replace the code with the contents of `worker.js`, and deploy again.
3. Under **Settings → Variables and Secrets**, add `ALLOWED_ORIGIN` set to `https://<your-username>.github.io`. This makes sure only your site can use the proxy.
4. In the app's ⚙︎ settings, paste the Worker's URL (for example `https://torbox-proxy.<you>.workers.dev`) into **API proxy URL** and tap **Save & test**.

Don't use a public CORS proxy. It would see your API key.

## Notes
- Your API key is stored only in your browser's local storage on each device. Pages on any of your `github.io` repos share that storage, so only host your own code there.
- Your TorBox plan's limits apply, such as active download slots and storage time.
- Only download content you have the right to.

## Updates
The app checks for a new version each time it opens or comes back to the screen, and reloads itself when there is one. When you change `index.html`, increase `APP_VERSION` near the top of the script so open copies pick up the change.

## Trakt setup (one time)
1. On trakt.tv, create an API app (https://trakt.tv/oauth/applications/new) named `Tor-Client`.
2. In the app's **Settings**, set **Redirect URI** to your Worker's address with a slash at the end, for example `https://tor-client.<you>.workers.dev/`, and save.
3. In Cloudflare, open your **tor-client** Worker → **Settings → Variables and Secrets** → add `TRAKT_CLIENT_ID` with your app's Client ID, then deploy. New Trakt apps use PKCE sign-in and have no Client Secret. If yours is an older app with one, you can also add `TRAKT_CLIENT_SECRET` as a Secret.
4. In the app, open ⚙︎ → Trakt → **Connect**, approve on Trakt, and you'll be brought back, signed in.

## iPhone Shortcut: send magnets and links from anywhere
This adds things to TorBox straight from the Share button, without opening the app.
1. Open the **Shortcuts** app → **+** → name the shortcut **Send to TorBox**.
2. Tap the **ⓘ** button → turn on **Show in Share Sheet**. Under **Share Sheet Types**, keep only **URLs** and **Text**.
3. Add the action **Get Contents of URL**:
   - URL: `https://api.torbox.app/v1/api/torrents/createtorrent`
   - Method: **POST**
   - Headers: add `Authorization` with the value `Bearer YOUR_TORBOX_API_KEY`
   - Request Body: **Form**, add a field `magnet` set to **Shortcut Input**
4. Add the action **Show Notification** with the text `Sent to TorBox`.
5. Now, in Safari, long-press a magnet link (or select one) → **Share** → **Send to TorBox**.

For file-host links, make a second shortcut with URL `https://api.torbox.app/v1/api/webdl/createwebdownload` and the form field `link` instead of `magnet`.

Or skip the Shortcut and open `https://<your-worker>.workers.dev/?add=<magnet-or-link>` to add from a bookmark.

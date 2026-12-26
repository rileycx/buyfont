# Identify a font on a website

Select some text, click **Buyfont** in Chrome, and choose **Copy for agent**. Paste that request into the conversation with your agent. A [Buyfont connection](agents.md) gives the agent access to the licensing tools.

![Buyfont reads Instrument Serif, 400 italic and offers an agent request or local lookup](images/picker.png)

## Set up the picker

1. Download [buyfont-chrome.zip](https://github.com/rileycx/buyfont/releases/download/v0.3.0/buyfont-chrome.zip). Extract it into a folder you plan to keep.
2. Follow Chrome’s [unpacked extension instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked). Open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked** and choose the folder containing `manifest.json`. Pin Buyfont to the toolbar.
3. Open a normal web page, select a few words and click the extension. The first styled element in the selection supplies the hint. Without a selection, choose from headings, paragraphs, links or the body.

**Copy for agent** works independently of the local app. **Copy name** copies only the family. In the CSS font stack, a fallback might be used for a missing font or character. Check the exact edition and weight before purchasing. The picker cannot identify images, outlines, canvas text, embedded frames or protected pages.

## Open a search in the local app

With [Buyfont running](../README.md#try-it), click the extension on the local app tab and select **Connect**. Return to a website and choose **Find in Buyfont**. An exact available open style is preselected. When the weight or slant is unavailable the app leaves the style choice to you. A paid font always requires confirmation of the actual style or bundle.

Reconnect if the app starts on a new port. Click **Disconnect** to remove the current association.

## What stays private

The picker uses [temporary access to the active tab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) on invocation. It reads computed type styles in the main frame. It has no background worker, ongoing site access or network requests. It saves only the paired loopback address in [session storage](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session).

The copied request and local lookup include the chosen family, weight and slant. They exclude selected words, the page address, cookies and font files. Once you request a lookup, the [normal catalog data policy](../SECURITY.md#data-handling) applies. A family name may be an internal alias. Check before sharing it. Never use the site’s font files as a source of license rights.

## Build from source

Run `npm ci` in the repository, then load `dist/extension/`. The same files are packaged in `dist/buyfont-chrome.zip`. Inspect [the source](../extension/) before installing. This is a manual download from GitHub. To update it, replace your extracted folder with a later release and reload it in Chrome.

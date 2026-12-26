# Pick web fonts from Figma

For a single text style, choose **Identify a font → Paste CSS** in Buyfont. Paste the text styling from your design inspector and choose **Check CSS**. A declaration list such as this works without a class name or braces.

```css
font-family: 'Inter', sans-serif;
font-weight: 700;
```

Choose **Inter** in the results to check the Bold style. CSS is read on your computer. The app doesn't request font files or URLs from the pasted styles.

## Check several layers

The optional development plugin reads the active text range, selected layers or frames in Figma Design. It lists families, styles and available variable axis values. It makes no document changes, font downloads, network requests or purchases.

![Buyfont’s Figma popup with one of four styles selected](images/figma.png)

### Set up in the desktop app

1. Download [buyfont-figma.zip](https://github.com/rileycx/buyfont/releases/download/v0.4.0/buyfont-figma.zip) from the release or **Identify a font → Identify text in Figma** in the local app. Extract it.
2. In Figma desktop, open a design file and choose **Plugins → Development → New plugin**. Select **Figma design**, call it Buyfont, and select **Custom UI**. Save to a **new folder**. See [Figma’s quickstart](https://developers.figma.com/docs/plugins/plugin-quickstart-guide/).
3. Replace the two starter files `code.js` and `ui.html` in that folder with the downloaded copies. Keep Figma’s generated `manifest.json` and [its plugin ID](https://developers.figma.com/docs/plugins/manifest/). There is no build step. Running the starter template’s build can overwrite Buyfont.
4. Select some text or a frame. Open **Plugins → Development → Buyfont**. Check the styles you need and click **Copy for agent**. Paste the request into your [connected agent](agents.md). If the clipboard is blocked, use the selected text and your usual copy shortcut.

For a single family, **Copy family name** gives you a plain name to paste into Buyfont. To update a development installation, replace the same two files in your existing Buyfont plugin folder. Remove the development plugin in Figma when you no longer need it.

### What gets read

- A nonempty [text range](https://developers.figma.com/docs/plugins/api/properties/PageNode-selectedtextrange/) takes priority. Otherwise the plugin visits selected layers and their descendants. It skips hidden children, zero-opacity layers and empty text.
- It uses [getRangeAllFontNames](https://developers.figma.com/docs/plugins/api/properties/TextNode-getrangeallfontnames/) and keeps distinct [variable settings](https://developers.figma.com/docs/plugins/api/FontName/). It does not load or modify fonts. Changing the selection refreshes the list. If you change a style without changing the selection, choose **Refresh**.
- The request contains only the chosen font names, styles, axes, any scan warnings and the licensing instructions. Layer text, names, IDs, document links and file contents are excluded.
- A warning appears for missing fonts, unreadable selections or a limit of 5,000 layers or 300 distinct styles. Check smaller selections when needed. Outlined text and images lack editable text metadata.
- A design may use fonts installed on one machine or shared by a team. Check the actual web license and style with the publisher before using them on a website.

The release tests run the shipped code against sample Plugin API objects and check the popup separately in browsers. They do not install or publish a Figma Community plugin. The [source](../figma) and [tests](../test/figma.test.ts) are included in the repository.

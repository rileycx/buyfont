# Which fonts can I get?

Start with any family name or public HTTPS product page. A name can identify several different products. Buyfont asks you to choose when it cannot resolve one listing. If no listing matches, it suggests a web search for the official seller. Your agent can bring a seller-confirmed checkout back for review.

**A search result, a style list and a cart are different levels of support.** Only a delivered kit or the original seller documents can tell you what files you have. Read the applicable license for the rights you received.

## Open files

[Fontsource](https://fontsource.org/docs/api/introduction) provided 2,899 families for the [December 27, 2026 snapshot](../registry/v1/index.json). The live catalog changes. An open catalog entry is a lead until Buyfont verifies a supported package and its license. Buyfont looks up exact family metadata, checks the selected weights, slants and subsets, and fetches a versioned package from [jsDelivr](https://www.jsdelivr.com/). It checks for the expected license text before returning the WOFF2 files. [Variable weights](https://fontsource.org/docs/api/variable) require a confirmed weight axis. Choose static or variable files for a given kit.

The release checks exercised real static, italic, variable and multi-subset files, including Noto Sans JP. A Latin subset alone cannot cover Japanese text. Specify the scripts you use. Keep all license and attribution notices with the files. A new or unrecognized license goes to manual review.

## Commercial carts

The local directory contains **1,743 listings across 36 sellers**, including related families, collections and individual cuts. It overlaps the live catalogs. Of these, 1,049 entries have a cart adapter at 14 foundries, 204 support live selection at five other foundries and 490 provide links. Nine of the cart integrations use Fontdue. The other integrations work independently. Listings are starting points. They do not guarantee stock, availability or a valid cart.

The following examples were checked against signed-out storefronts. No payment, login, acceptance of a commercial EULA or paid download took place. Each test covers a specific selection. Other products, scripts, regions and seller changes can require manual review.

| Seller and primary guidance                                  | Example tested                                              | What the cart uses                                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [Swiss Typefaces](https://www.swisstypefaces.com/licensing/) | Suisse Int’l Regular and Euclid Circular B Regular and Bold | Personal for one individual, or Company with the licensed company’s staff count and an explicit Sharing Extension choice. |
| [Dinamo](https://abcdinamo.com/licenses)                     | ABC Diatype Regular                                         | Web only. Company size including related entities. Requires the buyer’s role and enterprise eligibility.                  |
| [Klim Type Foundry](https://klim.co.nz/licences/web-fonts/)  | Söhne Buch and Fett                                         | Web with monthly page views.                                                                                              |
| [Grilli Type](https://www.grillitype.com/support)            | GT America Standard Regular                                 | Web with monthly unique visitors across the covered domains.                                                              |
| [Commercial Type](https://commercialtype.com/eula)           | Druk Wide Super                                             | Web, one domain and monthly unique visitors. An account is required to complete the order.                                |
| [Mass-Driver](https://mass-driver.com/licensing)             | MD Nichrome Regular                                         | The Commercial license includes web use. The selection uses the licensee’s staff count.                                   |
| [Dopestype](https://www.dopestype.com/licenses)              | Postmark Bold                                               | Web for one website, priced by monthly visitors. Confirm the seller’s counting method.                                    |
| [Domicile Foundry](https://domicilefoundry.com/eula)         | Rondeau Regular                                             | Web with monthly unique visitors.                                                                                         |
| [Fort Foundry](https://fortfoundry.com/licenses)             | Termina Regular                                             | Web priced by pageviews per month.                                                                                        |
| [Latinotype](https://www.latinotype.com/licensing)           | Recoleta Basic Regular                                      | Annual web option, priced by monthly pageviews. Confirm renewal. Contact the seller for other terms.                      |
| [Identity Letters](https://www.identity-letters.com/eula)    | Allrounder Grotesk Regular                                  | Monthly pageviews for one domain owned by the licensee. Choose one, three or five years, or perpetual.                    |
| [Type Du Nord](https://www.typedunord.com/license)           | Stockinette Regular                                         | One domain. Include subdomains in the monthly pageview total.                                                             |
| [Typejockeys](https://www.typejockeys.com/en/licensing)      | Marie Regular                                               | Commercial license including web use. Count full-time, part-time and temporary staff at the end client.                   |
| [JTD Type Foundry](https://jtdtype.com/eula/DesktopWeb)      | Oculi Display Regular                                       | Combined desktop, web and social offer. Verify the seller’s monthly views and the number of computers separately.         |

Run `buyfont install-browser` once for these shops. Buyfont uses a fresh Chromium session for style lists and cart preparation. It checks the selected lines, license type and pricing tier before returning a seller’s share link. [Shared carts](https://www.fontdue.com/docs/platform/cart-and-checkout) can expose the contents to anyone with the link. Dinamo receives the client name when an agent prepares a client bag.

For Dinamo, use `--enterprise` if the group is publicly traded or had more than €100 million in revenue in the last full calendar year. Use `--standard` only after confirming the other case. Enterprise orders and staff counts over 2,000 go to the foundry. Mass-Driver orders above 300 staff also require a quote. Typejockeys asks buyers above 250 staff to contact the foundry. The seller’s current terms take precedence.

### Work with a client at Swiss Typefaces

The [seller’s plan guide](https://www.swisstypefaces.com/support/license/) distinguishes a single person, one legal entity and a group. For a company, supply its employee count separately from any group headcount. Choose the Sharing Extension if the client wants its license to cover eligible contractors. Without it, the contractor needs separate coverage. For a group, use **Draft group request**. The draft stays on your device.

On the [Suisse page](https://www.swisstypefaces.com/fonts/suisse/), a style name like Regular appears in several subfamilies. Choose the exact subfamily or supply a fully qualified name. A package includes the number of styles in its label. The test checked a company cart for 33 employees without the extension. A separate Personal test reopened a two-style [Euclid](https://www.swisstypefaces.com/fonts/euclid/) cart in another signed-out browser. Keep that link private. Check the login, licensee and invoice before completing an order.

## Check the selection before checkout

Buyfont reads current product pages for 20 DJR, 83 Lineto, 67 Pangram Pangram, 26 OH no and eight General Type Studio listings using the same optional browser. It reports a checked selection separately from a cart. The links reopen the seller’s page, where you or your agent can select the confirmed items.

- [DJR](https://djr.com/license) uses monthly unique visitors and desktop workstations for the standard website selection. We checked [Forma DJR](https://djr.com/forma#buy) at Mini and Small, including an individual cut with multiple optical sizes, plus [Forma DJR Mono](https://djr.com/forma-mono#buy). Prices are displayed as shown by the seller. Confirm the final currency, discounts, taxes and rights. Custom usage, separate script editions and special eligibility need a seller check. [Fit Devanagari](https://www.motaitalic.com/product/fit-devanagari/) has its own store.
- [Lineto](https://lineto.com/information/help/licence-user-rights/basic-licencing) asks for average monthly pageviews per domain. We checked [Circular Regular and Bold](https://lineto.com/typefaces/circular/pricing). The listed starting prices do not establish the final price of web rights. A search for Circular Std offers a possible family for verification. Buyfont keeps script-specific links separate.

- [Pangram Pangram](https://pangrampangram.com/pages/faq) uses combined monthly pageviews across covered domains, microsites and subdomains. We checked [Neue Montreal](https://pangrampangram.com/products/neue-montreal) and [Editorial New](https://pangrampangram.com/products/editorial-new). Buyfont selects Web License, clears the default Print License and verifies each chosen item’s displayed USD subtotal. A changed selection or unrecognized tier needs a seller check. Verify all rights for any additional use.

- [OH no Type Company](https://ohnotype.co/info/licenses/web) uses monthly pageviews. The test selected [Degular](https://ohnotype.co/fonts/degular) Regular and Bold for 60,000 pageviews and confirmed Web at 500,000. A package total sometimes persisted after switching styles, so Buyfont omits the displayed subtotal. Recheck the cart.
- [General Type Studio](https://www.generaltypestudio.com/licenses/web) uses average pageviews over six consecutive months for the covered site. Pilat Extended Black at 720,000 matched the one-domain 1,000,000 tier. Buyfont reports a displayed subtotal without guessing the final currency or tax.

Use `buyfont styles "Forma DJR"` or the `font_options` tool for the current names. Check any conflicting or missing edition before continuing.

## Marketplace listings

The public data includes [95 MyFonts collections](../registry/myfonts.json) with publisher names. For example, [Gotham](https://www.myfonts.com/collections/gotham-font-hoefler-and-co) is listed under Hoefler & Co. Two publishers offer [Futura](https://www.myfonts.com/collections/futura-font-linotype) in this directory, including a separate [URW edition](https://www.myfonts.com/collections/futura-font-urw). If a catalog result cannot identify the requested publisher, check the chosen collection directly.

A collection entry is a link. For `check_variant` results, `font_options` can check individual cuts online. This list can be incomplete. To proceed, the family, publisher-specific collection, public product, selected Webfonts option and traffic tier must be distinguishable. A package needs separate verification. `Avenir Next Regular` does not silently select `Avenir Next Pro Regular`. Check the license period and renewal before requesting approval.

Buyfont searches the [Shop catalog](https://shopify.dev/docs/agents/shop-mcp) in the US market. It also searches MyFonts specifically. For eligible MyFonts products, Buyfont verifies the Webfonts option, exact product, quantity, variant and smallest matching monthly pageview tier. The release checks matched **Neue Helvetica Pro 55 Roman**, **Gotham Book** and **Avenir Next Pro Regular** at 22,500 monthly pageviews to the 25,000 tier. No order was submitted.

[MyFonts requires an account](https://www.myfonts.com/pages/faq) to place an order. For a client, enter the client’s name or legal company name in **License Information** and check it on the invoice. Verify the applicable EULA, web rights, billing period, renewal and domain at checkout. A marketplace listing can default to desktop rights. Opening a Shop checkout link can replace the current cart. Buyfont does not call Shop’s payment tool. Follow [Shop’s checkout requirements](https://shopify.dev/docs/agents/carts-and-checkout) if a separate authorized client completes the order.

## Other sellers and editions

The local directory contains public names, aliases and product links. It includes entries for Fontshare, CoType, Schick Toikka, Displaay, Optimo, OH no Type Co, Blaze Type, Faire Type, HAL Typefaces, ArrowType, General Type Studio, Mark Simonson Studio, [Samuelstype](https://www.samuelstype.se/licences) and [Studio René Bieder](https://www.renebieder.com/info#licenses). These entries guide the agent to the seller. Verify the page, edition, style and current terms before purchase.

- For [Berkeley Mono](https://usgraphics.com/products/berkeley-mono), the [Developer order](https://usgraphics.com/catalog/FX-102) is personal. The [commercial table](https://usgraphics.com/catalog) uses company size. [Indie](https://usgraphics.com/catalog/FX-202), [Startup](https://usgraphics.com/catalog/FX-400) and [Standard Business](https://usgraphics.com/catalog/FX-600) have distinct web modules. Standard lists monthly billing. [Enterprise](https://usgraphics.com/catalog/FX-700) requires a quote. At 7 or 50 employees published ranges overlap. Ask the seller. Review [commercial restrictions](https://usgraphics.com/static/legal/licenses/commercial-license.90c5ad9f125a.pdf) for editable text, software and client use. These are public links and published guidance. Buyfont has no live cart for this store.
- [CoType](https://cotypefoundry.com/licensing) and [Process Type Foundry](https://processtypefoundry.com/licensing/web/) use monthly pageviews for applicable web licenses. Confirm the exact edition, including any free offer. Check [Optimo](https://optimo.ch/eula) and [Schick Toikka](https://www.schick-toikka.com/licenses) with monthly visitor figures.
- [ArrowType](https://www.arrowtype.com/licensing), [Blaze Type](https://blazetype.eu/eula), [Displaay](https://displaay.net/help/licenses) and [Faire Type](https://www.fairetype.com/licensing) use organization size. Use `companyEmployees` according to the specific seller’s definition. At Blaze Type, verify all participating organizations with the seller. Avoid reusing a wider group count by default.
- [Studio René Bieder](https://www.renebieder.com/info#licenses) refers to unique visitors and a three-month pageview average in different sections. Supply both separately and confirm the controlling tier with the seller.
- [Fontshare](https://www.fontshare.com/about) offers different agreements. Check the individual family before assuming a free download has an open license.
- [Apple developer fonts](https://developer.apple.com/fonts/) such as SF Pro, SF Compact and SF Mono are references only. Developer access cannot confirm separate web embedding rights. Do not extract or convert system files. For a native appearance, the CSS `system-ui` stack uses the visitor’s installed system interface font.
- A hosted subscription such as [Adobe Fonts](https://helpx.adobe.com/fonts/web/font-licensing/webfont-licensing.html) can have its own delivery requirements. Check whether the seller offers the self-hosting rights you need.

Paste the official seller’s public link for any missing listing. Avoid account, checkout, order and download URLs. Buyfont does not fetch arbitrary product pages on its server. A trusted agent with a browser can verify the page and prepare an [assisted purchase](agents.md).

## Limits

The purchase contract targets websites. Desktop, app embedding, web apps, broadcast, additional domains, special jurisdictions, trials, language extensions and enterprise agreements can change what you need. Verify the exact use, any necessary extensions, the end client and all limits. Buyfont cannot decide legal eligibility, infer a visitor count from pageviews, convert a desktop license into web rights, or guarantee that a storefront permits agent checkout.

[Contribute a listing or adapter →](../CONTRIBUTING.md)

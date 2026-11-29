# Raumly — Shopify theme for renting rooms

A custom **Shopify Online Store 2.0 theme** for a fictional space-rental marketplace in Berlin (meeting rooms, photo studios, event venues). Designed in Figma first, then built in Liquid on top of Shopify's [Skeleton theme](https://github.com/Shopify/skeleton-theme).

![Home page](docs/home.png)

## Highlights

| Area | What it shows |
| --- | --- |
| **Design → code** | Figma variables (colors, spacing, radii) map 1:1 to theme settings and CSS custom properties (`snippets/css-variables.liquid`). Figma components map to snippets (`button`, `badge`, `room-card`, `icon`). |
| **Sections & blocks** | Every homepage block is a section with a `{% schema %}`: hero, marquee, featured rooms, stats band, how-it-works, gallery mosaic, image banner, FAQ. Repeating items are section blocks; the image banner uses **theme blocks** (`blocks/heading`, `rich-text`, `button`) via `{% content_for 'blocks' %}`. |
| **Custom data** | Room facts are **metafields** (`custom.district`, `area`, `capacity`, `price_unit`). Amenities are **metaobjects** (`amenity`) referenced by a `list.metaobject_reference` metafield. |
| **Booking flow** | Variants = rental duration. Date, start time and guests are sent as **line item properties** and end up on the order. Optional extras (catering per guest, tech kit, cleaning) are added in **one `cart/add.js` request** with an `items` array. Live total updates in the browser. |
| **Ajax cart** | Cart drawer on a native `<dialog>`, refreshed through the **Section Rendering API**; remove items with `cart/change.js`. |
| **Discovery** | Collection page with **Storefront Filtering** (`collection.filters`, GET form → shareable URLs), sorting and pagination. **Predictive search** in the header (`/search/suggest`, debounced, abortable, keyboard navigation). **Similar rooms** via the Product Recommendations API with a server-rendered fallback. |
| **Motion & UX** | Scroll-reveal with `IntersectionObserver`, staggered grids, count-up stats, Ken Burns hero, lightbox gallery, sticky mobile booking bar. All motion respects `prefers-reduced-motion`. |
| **i18n** | German and English storefront translations (`locales/de.json`, `locales/en.default.json`), no hard-coded strings. |
| **Quality** | Theme Check runs on every push via GitHub Actions. Progressive enhancement: forms work without JavaScript. |

## Screens

| Catalog with filters | Room page with booking | Mobile |
| --- | --- | --- |
| ![Catalog](docs/catalog.png) | ![Room page](docs/product.png) | ![Mobile](docs/mobile.png) |

## Lighthouse (mobile, simulated slow 4G)

| Page | Performance | Accessibility | Best Practices | SEO |
| --- | --- | --- | --- | --- |
| Home | 72–75 | 100 | 79 | 100 |
| Room page | 88 | 100 | 79 | 100 |
| Catalog | 84–89 | 100 | 79 | 100 |

What moved the numbers:

- **Room page LCP 8.9 s → 3.7 s**: the gallery had a scroll-reveal animation that kept the main photo at `opacity: 0` until JavaScript ran. LCP elements are now never hidden; above-the-fold motion uses `transform` only.
- **Accessibility 97 → 100**: darker secondary text color (WCAG contrast), correct heading order on the catalog.
- **SEO 92 → 100**: meta description fallback from translations.
- Responsive `srcset` for the default hero photo, SVG favicon (removed a console 404).

Remaining limits are outside the theme: Best Practices is capped by Shopify's own analytics/consent scripts (third-party cookies), and most main-thread time on mobile comes from Shopify's injected `perf-kit` script.

## Project structure

```
assets/      critical.css, default hero/banner photos
blocks/      theme blocks: heading, rich-text, button (+ Skeleton's text, group)
config/      settings_schema.json — design tokens as theme settings
data/        seed script + JSON data for a dev store (not uploaded with the theme)
layout/      theme.liquid
locales/     de.json, en.default.json (+ schema translations)
sections/    header, hero, featured-rooms, product, collection, cart-drawer, …
snippets/    room-card, button, badge, icon, css-variables, scroll-animations
templates/   JSON templates (index, product, collection, …)
```

## Run it

Requirements: Node 22+, a [Shopify Partner](https://www.shopify.com/partners) account and a development store.

```bash
# 1. Preview the theme on your dev store
npx @shopify/cli@latest theme dev --store <your-store>

# 2. Seed demo data (rooms, metafields, metaobjects, extras, collections, menus)
npx @shopify/cli@latest store auth --store <your-store>.myshopify.com \
  --scopes read_products,write_products,read_publications,write_publications,read_online_store_navigation,write_online_store_navigation,read_locales,write_locales,read_markets_home,read_metaobject_definitions,write_metaobject_definitions,read_metaobjects,write_metaobjects
node data/seed.mjs <your-store>.myshopify.com

# 3. Lint
npx @shopify/cli@latest theme check
```

The seed script uses `shopify store execute` with Admin GraphQL (2026-07). It is idempotent: products are upserted by handle and existing definitions are skipped.

## Credits

- Base: [Shopify Skeleton theme](https://github.com/Shopify/skeleton-theme) (see `LICENSE.md`).
- Photos: [Unsplash](https://unsplash.com) — photographers are listed in `data/rooms.json`.
- Fonts: Fraunces and Inter from the Shopify font library.

Raumly is a portfolio project; the store, rooms and figures are fictional.

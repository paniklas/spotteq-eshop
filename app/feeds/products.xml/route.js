import { defineQuery } from "next-sanity";
import { createImageUrlBuilder } from "@sanity/image-url";
import { catalogFetch } from "@/sanity/lib/catalogFetch";
import { dataset, projectId } from "@/sanity/env";
import { SITE_NAME, SITE_URL } from "@/lib/seo";

// Product feed for Google Merchant Center and Meta Commerce Manager. Both read
// the same RSS 2.0 + g: namespace format, so one URL serves both:
// https://www.spotteq.com/feeds/products.xml
//
// Greek, linking to the /el pages: the shop sells in Greece only. Every active
// product (each flavour is its own product) and bundle, out-of-stock ones
// included with availability out_of_stock. Prices are what the page charges:
// sale price when set, regular price as g:price.
//
// Deliberately absent:
// - gtin: no barcodes in Sanity, hence identifier_exists=no.
// - item_group_id: flavours would need a variant attribute Google accepts
//   (colour/size/…); flavour isn't one, so each flavour is a standalone item.
// - shipping: set it in Merchant Center / Commerce Manager (flat rate with the
//   free-shipping threshold), which the per-item attribute can't express.
// - google_product_category: optional, Google assigns it from the title.
//
// g:id is the Sanity _id, not the SKU: it never changes, so editing a SKU in
// Studio doesn't reset the item's history in the ad platforms.

const LOCALE = "el";

const FEED_QUERY = defineQuery(`{
    "products": *[_type == "product" && status == true && defined(slugs.el.current)] | order(sortOrder asc) {
        _id,
        "title": title[language == $locale][0].value,
        "flavour": flavourName[language == $locale][0].value,
        "slug": slugs.el.current,
        "description": coalesce(
            metadata.metaDescription[language == $locale][0].value,
            pt::text(description[language == $locale][0].value),
            tagline[language == $locale][0].value
        ),
        price, salePrice, inventory,
        image, galleryImages,
        "productType": categories[0]->title[language == $locale][0].value
    },
    "bundles": *[_type == "bundle" && status == true && defined(slugs.el.current)] | order(sortOrder asc) {
        _id,
        "title": title[language == $locale][0].value,
        "slug": slugs.el.current,
        "description": coalesce(
            metadata.metaDescription[language == $locale][0].value,
            description[language == $locale][0].value
        ),
        bundlePrice, saleBundlePrice,
        image, galleryImages,
        "items": products[]{ quantity, "inventory": product->inventory }
    }
}`);

// Its own builder rather than lib's urlFor: that one adds auto=format, which
// can hand a crawler AVIF. Product renders are transparent cut-outs, so they're
// padded onto white (as in lib/jsonld.js) and served as JPEG.
const imageBuilder = createImageUrlBuilder({ projectId, dataset });
const imageUrl = (image) =>
    image?.asset
        ? imageBuilder.image(image).ignoreImageParams().width(1200).height(1200).fit("fill").bg("ffffff").format("jpg").url()
        : null;

const escapeXml = (value) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");

const money = (n) => `${Number(n).toFixed(2)} EUR`;

// Plain text, collapsed whitespace, within Google's 5000-character limit.
const plain = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function itemXml({ id, title, description, link, image, gallery, price, salePrice, inStock, productType }) {
    const tags = [
        ["g:id", id],
        ["g:title", plain(title, 150)],
        ["g:description", plain(description || title, 5000)],
        ["g:link", link],
        ["g:image_link", image],
        ...gallery.slice(0, 10).map((src) => ["g:additional_image_link", src]),
        ["g:availability", inStock ? "in_stock" : "out_of_stock"],
        ["g:price", money(price)],
        ...(salePrice != null && salePrice < price ? [["g:sale_price", money(salePrice)]] : []),
        ["g:condition", "new"],
        ["g:brand", SITE_NAME],
        ["g:identifier_exists", "no"],
        ...(productType ? [["g:product_type", productType]] : []),
    ];
    return `<item>\n${tags.map(([tag, value]) => `  <${tag}>${escapeXml(value)}</${tag}>`).join("\n")}\n</item>`;
}

export async function GET() {
    const { products, bundles } = await catalogFetch({
        query: FEED_QUERY,
        params: { locale: LOCALE },
        // Purged by the Sanity revalidate webhook on publish, like the sitemap.
        tags: ["products", "bundles", "categories"],
    });

    const items = [];

    for (const p of products) {
        const image = imageUrl(p.image);
        if (!image || !(p.price > 0)) continue; // both required by Google and Meta
        items.push(itemXml({
            id: p._id,
            title: [p.title, p.flavour].filter(Boolean).join(" – "),
            description: p.description,
            link: `${SITE_URL}/${LOCALE}/shop/product/${p.slug}`,
            image,
            gallery: (p.galleryImages ?? []).map(imageUrl).filter(Boolean),
            price: p.price,
            salePrice: p.salePrice,
            // No inventory set means unlimited (as on the product page).
            inStock: p.inventory == null || p.inventory > 0,
            productType: p.productType,
        }));
    }

    for (const b of bundles) {
        const image = imageUrl(b.image);
        if (!image || !(b.bundlePrice > 0)) continue;
        items.push(itemXml({
            id: b._id,
            title: b.title,
            description: b.description,
            link: `${SITE_URL}/${LOCALE}/shop/bundle/${b.slug}`,
            image,
            gallery: (b.galleryImages ?? []).map(imageUrl).filter(Boolean),
            price: b.bundlePrice,
            salePrice: b.saleBundlePrice,
            // In stock when every component has enough for one bundle.
            inStock: (b.items ?? []).every((i) => i.inventory == null || i.inventory >= (i.quantity ?? 1)),
            productType: "Bundles",
        }));
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${escapeXml(SITE_NAME)}</title>
<link>${SITE_URL}/${LOCALE}</link>
<description>${escapeXml(`${SITE_NAME} products`)}</description>
${items.join("\n")}
</channel>
</rss>
`;

    return new Response(xml, {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            // Crawlers fetch a few times a day; an hour at the edge is plenty.
            "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
    });
}

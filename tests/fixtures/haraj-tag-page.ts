/**
 * SYNTHETIC Haraj tag page — invented listings in the real page's shape
 * (schema.org ItemList in ld+json, plus the listing cards that carry the
 * city). No real listing content is kept in this repository (D67).
 */
const item = (position: number, body: Record<string, unknown>) => ({ "@type": "ListItem", position, item: { "@context": "https://schema.org", ...body } });

const itemList = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  mainEntity: {
    "@type": "ItemList",
    itemListElement: [
      item(0, {
        "@type": "Product",
        name: "تويوتا كامري 2021 فل كامل",
        description: "DESCRIPTION-MUST-NOT-BE-STORED للتواصل 0500000001",
        image: ["https://img.example.invalid/IMAGE-MUST-NOT-BE-STORED.jpg"],
        url: "https://haraj.com.sa/11100000001/تويوتا_كامري_2021_فل_كامل/",
        offers: {
          "@type": "Offer",
          seller: { "@type": "Person", name: "SELLER-MUST-NOT-BE-STORED" },
          availableAtOrFrom: { "@type": "City", name: "الرياض" },
          price: 58500,
          priceCurrency: "SAR",
        },
      }),
      item(1, {
        "@type": "Thing",
        name: "جنوط اصلية للبيع 0500000002 واتساب",
        description: "DESCRIPTION-MUST-NOT-BE-STORED",
        image: [],
        url: "https://haraj.com.sa/11100000002/جنوط_اصلية_للبيع_0500000002/",
      }),
      item(2, {
        "@type": "Product",
        name: "شقة للايجار حي النرجس",
        description: "DESCRIPTION-MUST-NOT-BE-STORED",
        url: "https://haraj.com.sa/11100000003/شقة_للايجار/",
        offers: { "@type": "Offer", price: "1200.50", priceCurrency: "SAR" },
      }),
      // Not a listing URL (a /post/ path) — must be ignored.
      item(3, { "@type": "Thing", name: "اعلان غير صالح", url: "https://haraj.com.sa/post/123456789/" }),
      // Another host — must be ignored.
      item(4, { "@type": "Thing", name: "رابط خارجي", url: "https://example.invalid/11100000009/x/" }),
      // Title is only a phone number — nothing usable is left.
      item(5, { "@type": "Thing", name: "٠٥٠٠٠٠٠٠٠٣", url: "https://haraj.com.sa/11100000005/x/" }),
      // Same listing id as position 0 — one entry only.
      item(6, { "@type": "Thing", name: "تويوتا كامري مكرر", url: "https://haraj.com.sa/11100000001/slug_changed/" }),
    ],
  },
};

const card = (id: string, city: string) =>
  `<div data-testid="post-item" data-test-postid="${id.slice(2)}" data-test-author="AUTHOR-MUST-NOT-BE-STORED">` +
  `<a data-testid="post-title-link" href="/${id}/slug/"><h3>title</h3></a>` +
  `<a href="/city/${city}"><span>${city}</span></a></div>`;

export const HARAJ_TAG_PAGE = `<!DOCTYPE html><html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","url":"https://haraj.com.sa"}</script>
<script type="application/ld+json">{ not json</script>
<script type="application/ld+json">${JSON.stringify(itemList)}</script>
</head><body>
${card("11100000001", "جده")}
${card("11100000002", "جده")}
${card("11100000003", "%D8%A7%D9%84%D8%AF%D9%85%D8%A7%D9%85")}
</body></html>`;

export const HARAJ_ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /prismic/*
Disallow: /chat/*
Disallow: /m/*
Disallow: /post/*
Disallow: /s.php/*
Disallow: /fav.php
`;

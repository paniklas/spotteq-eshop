import Script from "next/script";
import { CONSENT_KEY } from "@/lib/cookie-consent";

// Google Tag Manager container from the marketing team (GA4, and the Meta Pixel
// they manage inside GTM). Production deployments only, so localhost and
// preview deployments don't pollute their data.
const GTM_ID = "GTM-NJQZGKV4";

// Google Consent Mode v2. One ordered script: the consent default must be in
// the dataLayer before gtm.js loads, which two separate <Script> tags don't
// guarantee. Default is the visitor's stored banner choice (lib/cookie-consent):
// "denied" until they click Accept, so tags may only send cookieless pings;
// the banner then updates it (updateGoogleConsent). Tags inside GTM, the Meta
// Pixel especially, must have consent checks set there to honour it.
// No <noscript> iframe: it would bypass consent.
const snippet = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
var granted = false;
try { granted = localStorage.getItem(${JSON.stringify(CONSENT_KEY)}) === "accepted"; } catch (e) {}
var state = granted ? "granted" : "denied";
gtag("consent", "default", {
  ad_storage: state,
  ad_user_data: state,
  ad_personalization: state,
  analytics_storage: state
});
gtag("set", "ads_data_redaction", true);
dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
var s = document.createElement("script");
s.async = true;
s.src = "https://www.googletagmanager.com/gtm.js?id=${GTM_ID}";
document.head.appendChild(s);
`;

export default function GoogleTagManager() {
    if (process.env.VERCEL_ENV !== "production") return null;
    return <Script id="gtm-consent" strategy="afterInteractive">{snippet}</Script>;
}

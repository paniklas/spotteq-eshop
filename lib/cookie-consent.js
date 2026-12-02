// Cookie banner choice, shared by the banner, instrumentation-client.js and
// sign-out. The _v2 suffix re-asked everyone when analytics were added (choices
// made under the old "essential cookies only" wording no longer count).
export const CONSENT_KEY = "spotteq_cookie_consent_v2";

// True when the visitor clicked Accept. Storage can throw (private mode,
// blocked site data); that counts as not accepted.
export function hasAcceptedCookies() {
    try {
        return localStorage.getItem(CONSENT_KEY) === "accepted";
    } catch {
        return false;
    }
}

// Google Consent Mode v2 (GTM, components/common/google-tag-manager.jsx). The
// page sets the default from the stored choice before GTM loads; the banner
// calls this when the visitor accepts or declines. Accept grants analytics and
// advertising together, matching the banner's single Accept button.
export function updateGoogleConsent(granted) {
    if (typeof window === "undefined") return;
    window.dataLayer = window.dataLayer || [];
    const state = granted ? "granted" : "denied";
    // gtag commands must reach the dataLayer as an Arguments object, not an
    // array, or GTM ignores them; hence a function rather than an arrow.
    function gtag() { window.dataLayer.push(arguments); }
    gtag("consent", "update", {
        ad_storage: state,
        ad_user_data: state,
        ad_personalization: state,
        analytics_storage: state,
    });
}

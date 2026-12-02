"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@clerk/nextjs/server";
import { backendClient } from "@/sanity/lib/backendClient";
import { addressSchema } from "@/lib/addressSchema";

// Patches the signed-in user's default shipping address on their Sanity `userInfo`
// document. The userInfo is resolved from the Clerk session userId — never from a
// client-supplied id — so a user can only ever update their own profile.
// onlyIfEmpty: checkout's automatic first save. Writes only when the profile has
// no address yet, so it can never overwrite one the customer chose.
export async function updateUserShippingInfo(formData, { onlyIfEmpty = false } = {}) {
    const { userId } = await auth();
    if (!userId) return { ok: false, error: "Not authenticated.", code: "unauthenticated" };

    const parsed = addressSchema.safeParse(formData);
    if (!parsed.success) {
        return { ok: false, error: "Please check the address fields.", code: "invalid" };
    }

    const userInfo = await backendClient.fetch(
        `*[_type == "userInfo" && userId == $userId][0]{ _id, _rev, "hasAddress": defined(shippingInfo.address) && shippingInfo.address != "" }`,
        { userId }
    );
    if (!userInfo?._id) return { ok: false, error: "Profile not found.", code: "notFound" };

    // "Empty" means no street address, the same test the checkout page uses
    // (hasSavedAddress): a profile can hold a shippingInfo object without one.
    if (onlyIfEmpty && userInfo.hasAddress) return { ok: true };

    try {
        const patch = backendClient.patch(userInfo._id).set({ shippingInfo: parsed.data });
        // The emptiness check above must still hold when the write lands, or a
        // save from another tab in between would be overwritten.
        await (onlyIfEmpty ? patch.ifRevisionId(userInfo._rev) : patch).commit();
    } catch (err) {
        console.error("[updateUserShippingInfo]", err);
        return { ok: false, error: "Could not save your address. Please try again.", code: "saveFailed" };
    }

    revalidatePath("/account");
    return { ok: true };
}

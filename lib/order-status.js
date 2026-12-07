// Order status -> badge style, shared by the account Overview and My Orders so
// both show the same colours. Paid matches Delivered: both mean the order is fine.
export const ORDER_STATUS_STYLES = {
    delivered: "bg-teal-accent/15 text-black-custom",
    shipped: "bg-blue-100 text-blue-700",
    paid: "bg-teal-accent/15 text-black-custom",
    pending: "bg-orange-accent/15 text-orange-accent",
    refunded: "bg-gray-soft text-gray-text",
    cancelled: "bg-gray-soft text-gray-text",
};

export const DEFAULT_ORDER_STATUS_STYLE = "bg-gray-soft text-gray-text";

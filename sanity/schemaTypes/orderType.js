import { defineArrayMember, defineField, defineType } from 'sanity'

export const orderType = defineType({
  name: 'order',
  title: 'Order',
  type: 'document',
  fields: [
    defineField({
      name: 'orderNumber',
      title: 'Order Number',
      type: 'string',
      readOnly: true,
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'viewToken',
      title: 'View Token',
      description: 'Secret token required to view this order on the checkout success page. Not the order number — do not share.',
      type: 'string',
      readOnly: true,
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'stripeCheckoutSessionId',
      title: 'Stripe Checkout Session ID',
      type: 'string',
    }),
    defineField({
      name: 'stripeCustomerId',
      title: 'Stripe Customer ID',
      type: 'string',
    }),
    defineField({
      name: 'stripePaymentIntentId',
      title: 'Stripe Payment Intent ID',
      description: 'Set by the Stripe webhook when the payment succeeds, so it is empty on pending and failed orders. It is what marks the order as paid for the webhook — clearing it would let a replayed payment event process the order again.',
      type: 'string',
      readOnly: true,
      // Not required(): it is legitimately empty until payment, and orders are
      // written by the API (which Studio validation never gates) — required()
      // only put a warning on every pending and failed order.
    }),
    defineField({
      name: 'isGuestCheckout',
      title: 'Guest Checkout',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'customerName',
      title: 'Customer Name',
      type: 'string',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'email',
      title: 'Email',
      type: 'string',
      validation: Rule => Rule.required().email(),
    }),
    defineField({
      name: 'products',
      title: 'Products',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'object',
          fields: [
            defineField({ name: 'product', type: 'reference', to: [{ type: 'product' }] }),
            defineField({ name: 'quantity', type: 'number', validation: Rule => Rule.required().min(1).integer() }),
            defineField({ name: 'price', type: 'number', validation: Rule => Rule.required() }),
            defineField({ name: 'selectedFlavour', type: 'string' }),
          ],
          preview: {
            select: { titles: 'product.title', qty: 'quantity', price: 'price' },
            prepare({ titles, qty, price }) {
              const title = Array.isArray(titles) ? titles.find(t => t._key === 'el')?.value || titles[0]?.value : ''
              return { title, subtitle: `Qty: ${qty} × €${price}` }
            },
          },
        }),
      ],
    }),
    defineField({
      name: 'bundles',
      title: 'Bundles',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'object',
          fields: [
            defineField({ name: 'bundle', type: 'reference', to: [{ type: 'bundle' }] }),
            defineField({ name: 'quantity', type: 'number', validation: Rule => Rule.required().min(1).integer() }),
            defineField({ name: 'price', type: 'number', validation: Rule => Rule.required() }),
            defineField({
              name: 'selectedFlavours',
              title: 'Selected Flavours',
              description: 'The flavour variant the customer chose for each slot. Empty means the bundle defaults were used.',
              type: 'array',
              of: [
                defineArrayMember({
                  type: 'object',
                  fields: [
                    defineField({ name: 'variant', title: 'Variant', type: 'reference', to: [{ type: 'product' }] }),
                    defineField({ name: 'flavourName', title: 'Flavour', type: 'string' }),
                    defineField({ name: 'quantity', title: 'Quantity per bundle', type: 'number' }),
                  ],
                  preview: {
                    select: { flavour: 'flavourName', titles: 'variant.title', qty: 'quantity' },
                    prepare({ flavour, titles, qty }) {
                      const title = Array.isArray(titles) ? titles.find(t => t._key === 'el')?.value || titles[0]?.value : ''
                      return { title: `${title}${flavour ? ` – ${flavour}` : ''}`, subtitle: `×${qty}` }
                    },
                  },
                }),
              ],
            }),
          ],
          preview: {
            select: { titles: 'bundle.title', qty: 'quantity', price: 'price' },
            prepare({ titles, qty, price }) {
              const title = Array.isArray(titles) ? titles.find(t => t._key === 'el')?.value || titles[0]?.value : ''
              return { title: `[Bundle] ${title}`, subtitle: `Qty: ${qty} × €${price}` }
            },
          },
        }),
      ],
    }),
    defineField({
      name: 'totalPrice',
      title: 'Total Price (€)',
      type: 'number',
      validation: Rule => Rule.required().min(0),
    }),
    defineField({
      name: 'currency',
      title: 'Currency',
      type: 'string',
      initialValue: 'eur',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'amountDiscount',
      title: 'Discount Amount (€)',
      type: 'number',
      initialValue: 0,
      validation: Rule => Rule.required().min(0),
    }),
    defineField({
      name: 'shippingCost',
      title: 'Shipping Cost (€)',
      description: 'What was actually charged for shipping — 0 when the free-shipping threshold was met. Stored rather than re-derived, because the invoice needs the exact figure and the shipping method\'s price alone does not give it.',
      type: 'number',
      readOnly: true,
      initialValue: 0,
      // min(0) but deliberately NOT required(): every order predating this field
      // lacks it, and required() would light up validation errors across the whole
      // historical order list in Studio to guard against a value this code never
      // writes. The mapping treats a missing value as 0 and then refuses anything
      // that does not reconcile to the charged total, which is the real check.
      validation: Rule => Rule.min(0),
    }),
    defineField({
      name: 'appliedCoupon',
      title: 'Applied Coupon',
      type: 'object',
      fields: [
        defineField({ name: 'code', type: 'string' }),
        defineField({ name: 'sale', type: 'reference', to: [{ type: 'sale' }] }),
      ],
    }),
    defineField({
      name: 'firstOrderDiscountApplied',
      title: 'First Order Discount Applied',
      description: 'True when the discount on this order came from the automatic registered-customer first-order promo rather than a coupon code. Recorded so a discount with no coupon attached is explainable.',
      type: 'boolean',
      readOnly: true,
    }),
    defineField({
      name: 'shippingMethod',
      title: 'Shipping Method',
      type: 'reference',
      to: [{ type: 'shipping' }],
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'shippingAddress',
      title: 'Shipping Address',
      type: 'object',
      fields: [
        defineField({ name: 'firstName', type: 'string' }),
        defineField({ name: 'lastName', type: 'string' }),
        defineField({ name: 'company', type: 'string' }),
        defineField({ name: 'address', type: 'string' }),
        defineField({ name: 'apartment', type: 'string' }),
        defineField({ name: 'city', type: 'string' }),
        defineField({ name: 'postalCode', type: 'string' }),
        defineField({ name: 'country', type: 'string' }),
        defineField({ name: 'phone', type: 'string' }),
      ],
    }),
    defineField({
      name: 'billingAddress',
      title: 'Billing Address',
      type: 'object',
      description: 'Billing address for invoicing. Equals the shipping address when the customer did not enter a separate one.',
      fields: [
        defineField({ name: 'firstName', type: 'string' }),
        defineField({ name: 'lastName', type: 'string' }),
        defineField({ name: 'company', type: 'string' }),
        defineField({ name: 'address', type: 'string' }),
        defineField({ name: 'apartment', type: 'string' }),
        defineField({ name: 'city', type: 'string' }),
        defineField({ name: 'postalCode', type: 'string' }),
        defineField({ name: 'country', type: 'string' }),
        defineField({ name: 'phone', type: 'string' }),
      ],
    }),
    defineField({
      name: 'businessInvoice',
      title: 'Τιμολόγιο',
      type: 'object',
      description: 'Filled only when the customer asked for a τιμολόγιο at checkout. These orders are not sent to the Compliance Gateway (it files retail receipts only): issue the τιμολόγιο manually, to these details and the billing address.',
      readOnly: true,
      fields: [
        defineField({ name: 'companyName', title: 'Επωνυμία', type: 'string' }),
        defineField({ name: 'vatNumber', title: 'ΑΦΜ', type: 'string' }),
      ],
    }),
    defineField({
      name: 'status',
      title: 'Status',
      type: 'string',
      options: {
        list: [
          { title: 'Pending', value: 'pending' },
          { title: 'Paid', value: 'paid' },
          { title: 'Shipped', value: 'shipped' },
          { title: 'Delivered', value: 'delivered' },
          { title: 'Refunded', value: 'refunded' },
          { title: 'Cancelled', value: 'cancelled' },
        ],
        layout: 'radio',
      },
      initialValue: 'pending',
    }),
    defineField({
      name: 'orderDate',
      title: 'Order Date',
      type: 'datetime',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'userInfo',
      title: 'Customer Profile',
      type: 'reference',
      to: [{ type: 'userInfo' }],
    }),
    defineField({
      name: 'boxNowLockerId',
      title: 'BoxNow Locker ID',
      type: 'string',
    }),
    defineField({
      name: 'boxNowLockerName',
      title: 'BoxNow Locker Name',
      type: 'string',
    }),
    defineField({
      name: 'boxNowLockerAddress',
      title: 'BoxNow Locker Address',
      type: 'string',
    }),
    defineField({
      name: 'boxNowDeliveryRequestId',
      title: 'BoxNow Delivery Request ID',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'boxNowParcelId',
      title: 'BoxNow Parcel ID',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'boxNowParcelStatus',
      title: 'BoxNow Parcel Status',
      type: 'string',
      readOnly: true,
    }),
    // When BoxNow created the event behind boxNowParcelStatus (its data.time).
    // The BoxNow webhook ignores any event that is not newer, so a late or
    // repeated delivery cannot roll the status back.
    defineField({
      name: 'boxNowEventTime',
      title: 'BoxNow Event Time',
      type: 'datetime',
      readOnly: true,
    }),

    // --- Compliance Gateway (myDATA / ΑΑΔΕ via Elorus) -----------------------
    // An invoice is a legal obligation, but the Stripe webhook must still return
    // 200 for the steps that already succeeded (order paid, inventory, BoxNow).
    // So submission is non-fatal and its outcome is recorded here instead, which
    // is what makes a failure visible and retryable rather than merely logged.
    defineField({
      name: 'invoiceStatus',
      title: 'Invoice Status',
      description: 'Outcome of the myDATA submission. Retry is keyed on the order id, so a "Failed" order is genuinely re-attempted while "Submitted" and "Ambiguous" replay the recorded outcome without filing a second document. "Ambiguous" means the gateway could not confirm whether the document was filed: retrying will not resolve it — check the document in Elorus and reconcile there.',
      type: 'string',
      readOnly: true,
      options: {
        list: [
          { title: 'Not submitted', value: 'pending' },
          { title: 'Submitted', value: 'submitted' },
          { title: 'Failed', value: 'failed' },
          { title: 'Ambiguous — unconfirmed', value: 'ambiguous' },
          { title: 'Skipped (not configured)', value: 'skipped' },
          { title: 'Manual — τιμολόγιο requested', value: 'manual' },
        ],
        layout: 'radio',
      },
    }),
    defineField({
      name: 'invoiceSubmissionId',
      title: 'Gateway Submission ID',
      description: 'Compliance Gateway SubmissionLog id — the handle for GET /v1/invoices/:id.',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'invoiceExternalId',
      title: 'Provider Document ID',
      description: 'The Elorus document id. The myDATA MARK is obtained against this document; the gateway does not return it at creation time (myDATA submission is asynchronous).',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'invoiceError',
      title: 'Invoice Error',
      type: 'text',
      rows: 3,
      readOnly: true,
    }),
    defineField({
      name: 'invoiceSubmittedAt',
      title: 'Invoice Submitted At',
      type: 'datetime',
      readOnly: true,
    }),
  ],
  preview: {
    select: {
      orderNumber: 'orderNumber',
      customerName: 'customerName',
      email: 'email',
      totalPrice: 'totalPrice',
      status: 'status',
    },
    prepare({ orderNumber, customerName, email, totalPrice, status }) {
      return {
        title: `#${orderNumber} — ${customerName || email}`,
        subtitle: `€${totalPrice} | ${status}`,
      }
    },
  },
  orderings: [{ title: 'Order Date (Newest First)', name: 'orderDateDesc', by: [{ field: 'orderDate', direction: 'desc' }] }],
})

"use client";

import { useTransition, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCartStore } from "@/store/cart-store";
import { useCustomerStore } from "@/store/customer-store";
import { validateCartInventory } from "@/app/actions/cart";
import { updateUserShippingInfo } from "@/app/actions/updateUserShippingInfo";
import { createCheckoutSchema } from "@/lib/checkoutSchema";
import { isGreekMobile } from "@/utils/isGreekMobile";
import { formatPrice } from "@/utils/formatPrice";
import { effectiveShippingCost } from "@/utils/shippingCost";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form";
import { Checkbox } from "@/components/ui/checkbox";
import { PortableText } from "@portabletext/react";
import StripePaymentWrapper from "./stripe-payment-wrapper";
import BoxNowLockerPicker from "./boxnow-locker-picker";

// ---------------------------------------------------------------------------
// Design primitives — kept from original spotteq design
// ---------------------------------------------------------------------------

const FloatingInput = ({ id, label, type = "text", optional = false, optionalLabel = "Optional", className = "", ref, ...props }) => (
  <div className={`relative ${className}`}>
    <input
      ref={ref}
      id={id}
      type={type}
      placeholder=" "
      {...props}
      className="peer w-full border border-gray-mint rounded-xl px-4 py-4 font-aeonik text-[16px] md:text-[14px] text-black-custom outline-none bg-transparent focus:border-black-custom transition-colors duration-200"
    />
    <label
      htmlFor={id}
      className="absolute left-3 top-0 -translate-y-1/2 bg-white-custom px-1 font-aeonik text-[11px] text-black-custom/50 pointer-events-none transition-colors duration-200 peer-focus:text-black-custom"
    >
      {label}
    </label>
    {optional && (
      <span className="absolute right-3 top-0 -translate-y-1/2 bg-white-custom px-1 font-aeonik text-[10px] text-black-custom/40 pointer-events-none">
        {optionalLabel}
      </span>
    )}
  </div>
);

const FloatingSelect = ({ id, label, className = "", children, ref, ...props }) => (
  <div className={`relative ${className}`}>
    <select
      ref={ref}
      id={id}
      {...props}
      className="peer w-full border border-gray-mint rounded-xl px-4 py-4 font-aeonik text-[16px] md:text-[14px] text-black-custom outline-none bg-transparent focus:border-black-custom transition-colors duration-200 appearance-none"
    >
      {children}
    </select>
    <label
      htmlFor={id}
      className="absolute left-3 top-0 -translate-y-1/2 bg-white-custom px-1 font-aeonik text-[11px] text-black-custom/50 pointer-events-none transition-colors duration-200 peer-focus:text-black-custom"
    >
      {label}
    </label>
    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
      <svg width="12" height="7" viewBox="0 0 12 7" fill="none">
        <path d="M1 1L6 6L11 1" stroke="#000" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const SectionCard = ({ title, children }) => (
  <div className="bg-white-custom rounded-2xl p-6 mb-5">
    {title && (
      <h2 className="font-aeonik text-[16px] xl:text-[18px] uppercase text-black-custom mb-5">
        {title}
      </h2>
    )}
    {children}
  </div>
);

const BILLING_FIELDS = [
  "billingFirstName", "billingLastName", "billingCompany",
  "billingAddress",   "billingApartment", "billingCity",
  "billingPostalCode","billingCountry",   "billingPhone",
];

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

const CheckoutForm = ({ shippingMethods = [], accountDefaults = null, firstOrderDiscountPercent = 0 }) => {
  const locale = useLocale();
  const t = useTranslations("checkout");
  const tErrors = useTranslations("checkout.errors");
  const schema = useMemo(() => createCheckoutSchema(tErrors), [tErrors]);

  const {
    cartItems,
    appliedCoupon,
    couponDiscount,
    setCheckoutEmail,
    setSelectedShippingMethod,
    setPaymentLocked,
  } = useCartStore();

  const { savedInfo, saveCustomerInfo, clearCustomerInfo } = useCustomerStore();

  const [isPending, startTransition] = useTransition();
  const [showPayment, setShowPayment] = useState(false);
  const [paymentData, setPaymentData] = useState(null);
  const [inventoryIssues, setInventoryIssues] = useState([]);
  const [inventoryError, setInventoryError] = useState(false);
  const [useShippingAsBilling, setUseShippingAsBilling] = useState(true);
  const [selectedMethodId, setSelectedMethodId] = useState(
    shippingMethods.length === 1 ? shippingMethods[0]._id : ""
  );
  const [isBoxNow, setIsBoxNow] = useState(
    shippingMethods.length === 1 && shippingMethods[0].provider === "boxnow"
  );
  const [boxNowLockerInfo, setBoxNowLockerInfo] = useState(null);
  const [boxNowLockerError, setBoxNowLockerError] = useState(false);
  const boxNowSectionRef = useRef(null);
  const boxNowFirstRender = useRef(true);

  // Mirrors the total calculation in order-summary.jsx so the button reflects the actual charge
  const activeShippingMethod = shippingMethods.find((m) => m._id === selectedMethodId) ?? shippingMethods[0] ?? null;
  const subTotal = cartItems.reduce((sum, item) => sum + item.price * item.qty, 0);
  // Coupon replaces the automatic first-order discount — they never stack.
  const activeDiscountPercent = appliedCoupon ? couponDiscount : firstOrderDiscountPercent;
  const discountAmount = activeDiscountPercent > 0 ? (subTotal * activeDiscountPercent) / 100 : 0;
  const discountedSubTotal = subTotal - discountAmount;
  const shippingCost = effectiveShippingCost(activeShippingMethod, subTotal);
  const total = discountedSubTotal + shippingCost;

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      email: "",
      emailMarketing: false,
      firstName: "",
      lastName: "",
      company: "",
      address: "",
      apartment: "",
      city: "",
      postalCode: "",
      country: "GR",
      phone: "",
      saveInfo: false,
      useShippingAsBilling: true,
      billingFirstName: "",
      billingLastName: "",
      billingCompany: "",
      billingAddress: "",
      billingApartment: "",
      billingCity: "",
      billingPostalCode: "",
      billingCountry: "GR",
      billingPhone: "",
      invoiceRequested: false,
      vatNumber: "",
      invoiceCompanyName: "",
      shippingMethodId: shippingMethods.length === 1 ? shippingMethods[0]._id : "",
      agreeTerms: false,
    },
  });

  const watchedPostalCode = useWatch({ control: form.control, name: "postalCode" });
  const watchedCity       = useWatch({ control: form.control, name: "city" });
  const invoiceRequested  = useWatch({ control: form.control, name: "invoiceRequested" });

  const accountPrefilled = useRef(false);
  const prefilled = useRef(false);

  // Prefill from the signed-in user's saved profile (takes precedence over the
  // localStorage guest cache). Runs once on mount when accountDefaults is present.
  useEffect(() => {
    if (accountPrefilled.current || !accountDefaults) return;
    accountPrefilled.current = true;
    prefilled.current = true; // skip the guest savedInfo prefill below
    const nextEmail = accountDefaults.email ?? form.getValues("email");
    form.reset({
      ...form.getValues(),
      email: nextEmail,
      firstName: accountDefaults.firstName ?? "",
      lastName: accountDefaults.lastName ?? "",
      company: accountDefaults.company ?? "",
      address: accountDefaults.address ?? "",
      apartment: accountDefaults.apartment ?? "",
      city: accountDefaults.city ?? "",
      postalCode: accountDefaults.postalCode ?? "",
      // Not read from the profile: older profiles hold free text ("Ελλάδα"), which
      // Stripe rejects — it needs an ISO code. Greece is the only shipping country.
      country: "GR",
      phone: accountDefaults.phone ?? "",
    });
    // Sync the prefilled email into the cart store — the coupon validator reads
    // `checkoutEmail` from there, and a programmatic reset doesn't fire the input's
    // onChange, so without this a logged-in user hits "enter your email first".
    setCheckoutEmail(nextEmail ?? "");
  }, [accountDefaults, form, setCheckoutEmail]);

  // Pre-fill form with saved customer info after Zustand hydrates from localStorage
  useEffect(() => {
    if (prefilled.current || !savedInfo) return;
    prefilled.current = true;
    form.reset({
      ...form.getValues(),
      firstName: savedInfo.firstName ?? "",
      lastName: savedInfo.lastName ?? "",
      company: savedInfo.company ?? "",
      address: savedInfo.address ?? "",
      apartment: savedInfo.apartment ?? "",
      city: savedInfo.city ?? "",
      postalCode: savedInfo.postalCode ?? "",
      phone: savedInfo.phone ?? "",
      emailMarketing: savedInfo.emailMarketing ?? false,
      saveInfo: true,
    });
  }, [savedInfo, form]);

  const handleShippingSelect = (method) => {
    form.setValue("shippingMethodId", method._id, { shouldValidate: true });
    setSelectedMethodId(method._id);
    setSelectedShippingMethod(method);
    const nextIsBoxNow = method.provider === "boxnow";
    setIsBoxNow(nextIsBoxNow);
    if (!nextIsBoxNow) {
      setBoxNowLockerInfo(null);
      setBoxNowLockerError(false);
      form.setValue("boxNowLockerId", "");
    }
  };

  // Scroll the locker picker into view once it opens after the customer picks
  // BoxNow — skips the initial mount so a pre-selected BoxNow method (the only
  // shipping option) doesn't auto-scroll on page load.
  useEffect(() => {
    if (boxNowFirstRender.current) {
      boxNowFirstRender.current = false;
      return;
    }
    if (isBoxNow && boxNowSectionRef.current) {
      boxNowSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [isBoxNow]);

  const onSubmit = (data) => {
    setInventoryIssues([]);
    setInventoryError(false);

    // Checked before the locker so the customer sees the phone field first: the
    // shipping details sit above the locker picker.
    if (isBoxNow && !isGreekMobile(data.phone)) {
      form.setError("phone", { message: t("boxNowPhone") }, { shouldFocus: true });
      return;
    }

    if (isBoxNow && !boxNowLockerInfo?.lockerId) {
      setBoxNowLockerError(true);
      return;
    }
    setBoxNowLockerError(false);

    startTransition(async () => {
      // Validate inventory before proceeding to payment
      const { valid, issues, error } = await validateCartInventory(cartItems, locale);

      if (error === "validation_failed") {
        setInventoryError(true);
        return;
      }
      if (!valid) {
        setInventoryIssues(issues);
        return;
      }

      // Billing address for invoicing — mirrors shipping unless the customer
      // entered a separate one. Normalized here so the server just stores it.
      const billingInfo = data.useShippingAsBilling
        ? {
            firstName: data.firstName,
            lastName: data.lastName,
            company: data.company ?? "",
            address: data.address,
            apartment: data.apartment ?? "",
            city: data.city,
            postalCode: data.postalCode,
            country: data.country,
            phone: data.phone,
          }
        : {
            firstName: data.billingFirstName,
            lastName: data.billingLastName,
            company: data.billingCompany ?? "",
            address: data.billingAddress,
            apartment: data.billingApartment ?? "",
            city: data.billingCity,
            postalCode: data.billingPostalCode,
            country: data.billingCountry,
            phone: data.billingPhone,
          };

      // Build customerInfo for the payment intent
      const customerInfo = {
        firstName: data.firstName,
        lastName: data.lastName,
        company: data.company ?? "",
        email: data.email,
        phone: data.phone,
        address: data.address,
        apartment: data.apartment  ?? "",
        city: data.city,
        postalCode: data.postalCode,
        country: data.country,
        emailMarketing: data.emailMarketing,
        billingInfo,
        // Τιμολόγιο: re-validated and stored on the order by create-payment-intent.
        ...(data.invoiceRequested && {
          invoice: {
            vatNumber: data.vatNumber.trim(),
            companyName: data.invoiceCompanyName.trim(),
          },
        }),
      };

      // A signed-in customer with no saved address gets this one as their default
      // even without ticking "save": otherwise the profile stays empty after the
      // first order. Saved only if still empty (server-side setIfMissing), and
      // silently: the customer didn't ask, so a failure isn't worth a toast.
      const autoSaveToProfile = accountDefaults && !data.saveInfo && !accountDefaults.hasSavedAddress;

      if (accountDefaults && (data.saveInfo || autoSaveToProfile)) {
        // Logged-in users: accountDefaults (from the Sanity profile) always wins over
        // the guest localStorage cache on the next visit, so saving locally alone was
        // a no-op for them — persist to the profile instead. Non-fatal on failure —
        // checkout still proceeds, but the customer is told the address wasn't saved.
        try {
          const result = await updateUserShippingInfo({
            firstName: data.firstName,
            lastName: data.lastName,
            company: data.company ?? "",
            address: data.address,
            apartment: data.apartment ?? "",
            city: data.city,
            postalCode: data.postalCode,
            country: data.country,
            phone: data.phone,
          }, { onlyIfEmpty: autoSaveToProfile });
          if (!result?.ok) {
            console.error("[checkout] Failed to save shipping info to profile:", result?.error);
            if (!autoSaveToProfile) toast.error(t("saveInfoFailed"));
          }
        } catch (err) {
          console.error("[checkout] Failed to save shipping info to profile:", err);
          if (!autoSaveToProfile) toast.error(t("saveInfoFailed"));
        }
      } else if (data.saveInfo) {
        saveCustomerInfo({
          firstName: data.firstName,
          lastName: data.lastName,
          company: data.company ?? "",
          address: data.address,
          apartment: data.apartment ?? "",
          city: data.city,
          postalCode: data.postalCode,
          country: data.country,
          phone: data.phone,
          emailMarketing: data.emailMarketing,
        });
      } else if (!accountDefaults) {
        clearCustomerInfo();
      }

      setPaymentData({
        customerInfo,
        shippingMethodId: data.shippingMethodId,
        boxNowLockerId: boxNowLockerInfo?.lockerId ?? null,
        boxNowLockerName: boxNowLockerInfo?.lockerName ?? null,
        boxNowLockerAddress: boxNowLockerInfo?.lockerAddress ?? null,
      });
      setShowPayment(true);
      // Locks the coupon controls in OrderSummary — a sibling component, so the
      // flag travels through the cart store. The Payment Intent's amount is fixed
      // from here on; changing the coupon would show a discount that is not charged.
      setPaymentLocked(true);
    });
  };

  // Destructure setValue so the React Compiler sees a stable reference directly
  // rather than through the form object (which it can't verify as stable).
  const { setValue } = form;
  const handleLockerSelect = useCallback((info) => {
    setBoxNowLockerInfo(info.lockerId ? info : null);
    setBoxNowLockerError(false);
    setValue("boxNowLockerId", info.lockerId ?? "");
  }, [setValue, setBoxNowLockerInfo, setBoxNowLockerError]);

  // The store outlives this component, so a lock set here would survive navigating
  // away mid-payment and leave the coupon field disabled on the next visit.
  // The only dependency is a Zustand setter, whose identity is stable, so the
  // cleanup runs on unmount rather than between renders.
  useEffect(() => () => setPaymentLocked(false), [setPaymentLocked]);

  const handleBack = () => {
    setShowPayment(false);
    setPaymentData(null);
    setPaymentLocked(false);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <fieldset disabled={isPending || showPayment}>

          {/* ── Contact ─────────────────────────────────────────────────── */}
          <SectionCard title={t("contact")}>
            <div className="flex flex-col gap-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingInput
                        {...field}
                        id="email"
                        type="email"
                        label={t("email")}
                        onChange={(e) => {
                          field.onChange(e);
                          setCheckoutEmail(e.target.value);
                        }}
                      />
                    </FormControl>
                    <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="emailMarketing"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        className="border-gray-mint data-[state=checked]:bg-black-custom data-[state=checked]:border-black-custom"
                      />
                    </FormControl>
                    <span className="font-aeonik text-[12px] text-black-custom leading-tight">
                      {t("emailMarketing")}
                    </span>
                  </FormItem>
                )}
              />
            </div>
          </SectionCard>

          {/* ── Delivery ────────────────────────────────────────────────── */}
          <SectionCard title={t("delivery")}>
            <div className="flex flex-col gap-4">
              <FormField
                control={form.control}
                name="country"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingSelect {...field} id="country" label={t("country")} disabled>
                        <option value="GR">{t("greece")}</option>
                      </FloatingSelect>
                    </FormControl>
                    <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <FloatingInput {...field} id="firstName" label={t("firstName")} />
                      </FormControl>
                      <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <FloatingInput {...field} id="lastName" label={t("lastName")} />
                      </FormControl>
                      <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="company"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingInput {...field} id="company" label={t("company")} optional optionalLabel={t("optional")} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingInput {...field} id="address" label={t("address")} />
                    </FormControl>
                    <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="apartment"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingInput {...field} id="apartment" label={t("apartment")} optional optionalLabel={t("optional")} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="postalCode"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <FloatingInput {...field} id="postalCode" label={t("postalCode")} />
                      </FormControl>
                      <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="city"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <FloatingInput {...field} id="city" label={t("city")} />
                      </FormControl>
                      <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FloatingInput {...field} id="phone" type="tel" label={t("phone")} />
                    </FormControl>
                    <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="saveInfo"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked);
                          if (!checked) clearCustomerInfo();
                        }}
                        className="border-gray-mint data-[state=checked]:bg-black-custom data-[state=checked]:border-black-custom"
                      />
                    </FormControl>
                    <span className="font-aeonik text-[12px] text-black-custom">
                      {t("saveInfo")}
                    </span>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="useShippingAsBilling"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked);
                          setUseShippingAsBilling(checked);
                          if (checked) {
                            BILLING_FIELDS.forEach((f) => {
                              form.setValue(f, "");
                              form.clearErrors(f);
                            });
                          }
                        }}
                        className="border-gray-mint data-[state=checked]:bg-black-custom data-[state=checked]:border-black-custom"
                      />
                    </FormControl>
                    <span className="font-aeonik text-[12px] text-black-custom">
                      {t("useShippingAsBilling")}
                    </span>
                  </FormItem>
                )}
              />

              {/* ── Billing address (conditional) ────────────────────────── */}
              {!useShippingAsBilling && (
                <div className="flex flex-col gap-4 pt-4 border-t border-gray-mint">
                  <p className="font-aeonik text-[15px] text-black-custom">{t("billingAddress")}</p>

                  <FormField
                    control={form.control}
                    name="billingCountry"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingSelect {...field} id="billingCountry" label={t("country")} disabled>
                            <option value="GR">{t("greece")}</option>
                          </FloatingSelect>
                        </FormControl>
                        <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="billingFirstName"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <FloatingInput {...field} id="billingFirstName" label={t("firstName")} />
                          </FormControl>
                          <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="billingLastName"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <FloatingInput {...field} id="billingLastName" label={t("lastName")} />
                          </FormControl>
                          <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="billingCompany"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput {...field} id="billingCompany" label={t("company")} optional optionalLabel={t("optional")} />
                        </FormControl>
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="billingAddress"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput {...field} id="billingAddress" label={t("address")} />
                        </FormControl>
                        <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="billingApartment"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput {...field} id="billingApartment" label={t("apartment")} optional optionalLabel={t("optional")} />
                        </FormControl>
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="billingPostalCode"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <FloatingInput {...field} id="billingPostalCode" label={t("postalCode")} />
                          </FormControl>
                          <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="billingCity"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <FloatingInput {...field} id="billingCity" label={t("city")} />
                          </FormControl>
                          <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="billingPhone"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput {...field} id="billingPhone" type="tel" label={t("phone")} />
                        </FormControl>
                        <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                      </FormItem>
                    )}
                  />
                </div>
              )}

              {/* ── Τιμολόγιο (optional) ─────────────────────────────────── */}
              <FormField
                control={form.control}
                name="invoiceRequested"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked);
                          if (!checked) {
                            ["vatNumber", "invoiceCompanyName"].forEach((f) => {
                              form.setValue(f, "");
                              form.clearErrors(f);
                            });
                          }
                        }}
                        className="border-gray-mint data-[state=checked]:bg-black-custom data-[state=checked]:border-black-custom"
                      />
                    </FormControl>
                    <span className="font-aeonik text-[12px] text-black-custom">
                      {t("invoiceRequested")}
                    </span>
                  </FormItem>
                )}
              />

              {invoiceRequested && (
                <div className="flex flex-col gap-4 pt-4 border-t border-gray-mint">
                  <p className="font-aeonik text-[15px] text-black-custom">{t("invoiceDetails")}</p>

                  <FormField
                    control={form.control}
                    name="invoiceCompanyName"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput {...field} id="invoiceCompanyName" label={t("invoiceCompanyName")} autoComplete="organization" />
                        </FormControl>
                        <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="vatNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FloatingInput
                            {...field}
                            id="vatNumber"
                            label={t("vatNumber")}
                            inputMode="numeric"
                            autoComplete="off"
                            // Digits only: a pasted "EL123456789" or spaced number keeps its digits.
                            onChange={(e) => field.onChange(e.target.value.replace(/\D/g, "").slice(0, 9))}
                          />
                        </FormControl>
                        <FormMessage className="font-aeonik text-[12px] text-red-500 mt-1" />
                      </FormItem>
                    )}
                  />

                  <p className="font-aeonik text-[12px] text-gray-text">{t("invoiceNote")}</p>
                </div>
              )}
            </div>
          </SectionCard>

          {/* ── Shipping Method ─────────────────────────────────────────── */}
          <SectionCard title={t("shippingMethod")}>
            {shippingMethods.length === 0 ? (
              <p className="font-aeonik text-[14px] text-gray-text">
                {t("noShippingMethods")}
              </p>
            ) : (
              <FormField
                control={form.control}
                name="shippingMethodId"
                render={() => (
                  <FormItem>
                    <FormControl>
                      <div className="flex flex-col">
                        {shippingMethods.map((method, i) => (
                          <button
                            key={method._id}
                            type="button"
                            onClick={() => handleShippingSelect(method)}
                            className={`flex items-start justify-between py-4 text-left transition-colors duration-200 ${
                              i < shippingMethods.length - 1 ? "border-b border-gray-mint" : ""
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                                  selectedMethodId === method._id
                                    ? "border-black-custom"
                                    : "border-gray-mint"
                                }`}
                              >
                                {selectedMethodId === method._id && (
                                  <div className="w-2 h-2 rounded-full bg-black-custom" />
                                )}
                              </div>
                              <div className="space-y-1">
                                <p className="font-aeonik text-[14px] text-black-custom">
                                  {method.name}
                                </p>
                                {method.description && (
                                  <div className="font-aeonik text-[12px] text-gray-text leading-snug [&_p]:mb-0">
                                    <PortableText value={method.description} />
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="font-aeonik text-[14px] text-black-custom shrink-0 ml-4">
                              {effectiveShippingCost(method, subTotal) === 0
                                ? t("free")
                                : `${formatPrice(method.price)}€`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </FormControl>
                    <FormMessage className="font-aeonik text-[12px] text-red-500 mt-2" />
                  </FormItem>
                )}
              />
            )}
          </SectionCard>

          {/* ── BoxNow Locker Picker ────────────────────────────────────── */}
          {isBoxNow && (
            <div ref={boxNowSectionRef}>
              <SectionCard title={t("selectLocker")}>
                <BoxNowLockerPicker
                  partnerId={process.env.NEXT_PUBLIC_BOXNOW_PARTNER_ID}
                  postalCode={watchedPostalCode}
                  city={watchedCity}
                  onSelect={handleLockerSelect}
                />
                {boxNowLockerError && (
                  <p className="font-aeonik text-[12px] text-red-500 mt-2">
                    {t("lockerRequired")}
                  </p>
                )}
              </SectionCard>
            </div>
          )}

          {/* ── Terms + Submit ───────────────────────────────────────────── */}
          <SectionCard>
            <p className="font-aeonik text-[12px] text-black-custom leading-relaxed">
              {t.rich("privacyNotice", {
                privacy: (chunks) => <Link href="/privacy" className="underline">{chunks}</Link>,
              })}
            </p>

            <FormField
              control={form.control}
              name="agreeTerms"
              render={({ field }) => (
                <FormItem className="mt-5 space-y-0">
                  <div className="flex items-start gap-3">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        className="border-gray-mint data-[state=checked]:bg-black-custom data-[state=checked]:border-black-custom mt-0.5"
                      />
                    </FormControl>
                    <span className="font-aeonik text-[12px] text-black-custom leading-snug">
                      {t.rich("agreeTerms", {
                        terms: (chunks) => <Link href="/terms" className="underline">{chunks}</Link>,
                        privacy: (chunks) => <Link href="/privacy" className="underline">{chunks}</Link>,
                      })}
                    </span>
                  </div>
                  <FormMessage className="font-aeonik text-[12px] text-red-500 mt-2" />
                </FormItem>
              )}
            />

            {/* Inventory errors */}
            {inventoryError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="font-aeonik text-[13px] text-red-700 font-semibold">
                  {t("stockCheckFailed")}
                </p>
              </div>
            )}
            {inventoryIssues.length > 0 && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col gap-2">
                <p className="font-aeonik text-[13px] text-red-700 font-semibold">
                  {t("stockIssuesTitle")}
                </p>
                {inventoryIssues.map((issue) => (
                  <p key={issue.productId} className="font-aeonik text-[12px] text-red-600">
                    <span className="font-semibold">{issue.title}</span>
                    {" — "}{t("stockIssue", { requested: issue.requested, available: issue.available })}
                  </p>
                ))}
                <p className="font-aeonik text-[12px] text-red-500">
                  {t("updateCart")}
                </p>
              </div>
            )}

            {!showPayment && (
              <div className="flex justify-center mt-6">
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-11 xl:h-14 w-full bg-black-custom font-aeonik text-[16px] uppercase text-white-custom rounded-xl hover:bg-gray-text cursor-pointer transition-colors duration-300 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isPending ? t("checking") : t("continueToPayment", { total: formatPrice(total) })}
                </button>
              </div>
            )}
          </SectionCard>

        </fieldset>
      </form>

      {/* ── Payment section — shown after form validates ────────────────── */}
      {showPayment && paymentData && (
        <StripePaymentWrapper
          customerInfo={paymentData.customerInfo}
          items={cartItems}
          shippingMethodId={paymentData.shippingMethodId}
          boxNowLockerId={paymentData.boxNowLockerId}
          boxNowLockerName={paymentData.boxNowLockerName}
          boxNowLockerAddress={paymentData.boxNowLockerAddress}
          coupon={appliedCoupon}
          locale={locale}
          onBack={handleBack}
        />
      )}
    </Form>
  );
};

export default CheckoutForm;

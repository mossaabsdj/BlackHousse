"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, Store, Truck } from "lucide-react";
import Overlay from "./Overlay";
import { inputClass, primaryBtn } from "./UI";
import {
  STORAGE,
  read,
  write,
  buildOrderPayload,
  formatPrice,
  isValidPhone,
  normalizePhone,
} from "./Logic";
import { linkPushToOrder } from "@/lib/Firebase";
import { useI18n } from "@/lib/i18n/I18nContext";
import { createAttemptStore } from "./checkoutAttempt";

const FIELD_IDS = { name: "co-name", phone: "co-phone", fulfillment: "co-fulfillment", municipality: "co-municipality", address: "co-address" };

function ItemList({ items, currency }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex justify-between gap-3 text-sm">
          <span className="text-gray-900">
            <span className="font-bold">{it.quantity}×</span> {it.name}
            {it.options.length > 0 && <span className="block text-xs text-gray-600">{it.options.join(", ")}</span>}
          </span>
          <span className="font-semibold text-gray-900 whitespace-nowrap">{formatPrice(it.total, currency)}</span>
        </li>
      ))}
    </ul>
  );
}

function Field({ id, label, error, children }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-gray-900">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export default function CheckoutModal({
  t,
  resolved,
  totals,
  municipalities,
  municipalitiesLoading,
  initialCustomer,
  onClose,
  onBackToCart,
  onSubmitOrder,
  onCatalogStale,
  onPlaced,
  onTrack,
}) {
  const { locale } = useI18n();
  const c = t.checkout;
  // Restore saved checkout information from localStorage
  const [name, setName] = useState(() => {
    if (typeof window === "undefined") return initialCustomer?.name || "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.name ?? cust?.name ?? initialCustomer?.name ?? "";
  });
  const [phone, setPhone] = useState(() => {
    if (typeof window === "undefined") return initialCustomer?.phone || "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.phone ?? cust?.phone ?? initialCustomer?.phone ?? "";
  });
  const [fulfillment, setFulfillment] = useState(() => {
    if (typeof window === "undefined") return "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.fulfillment ?? cust?.fulfillment ?? initialCustomer?.fulfillment ?? "";
  });
  const [municipalityId, setMunicipalityId] = useState(() => {
    if (typeof window === "undefined") return "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.municipalityId ?? cust?.municipalityId ?? initialCustomer?.municipalityId ?? "";
  });
  const [municipalityText, setMunicipalityText] = useState(() => {
    if (typeof window === "undefined") return "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.municipalityText ?? cust?.municipalityText ?? initialCustomer?.municipalityText ?? "";
  });
  const [address, setAddress] = useState(() => {
    if (typeof window === "undefined") return "";
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);
    return draft?.address ?? cust?.address ?? initialCustomer?.address ?? "";
  });
  const [notes, setNotes] = useState(() => {
    if (typeof window === "undefined") return "";
    const draft = read(STORAGE.checkoutDraft, null);
    return draft?.notes ?? "";
  });

  const isHydratedRef = useRef(false);

  // Hydration sync: ensure values from localStorage are accurately loaded on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const draft = read(STORAGE.checkoutDraft, null);
    const cust = read(STORAGE.customer, null);

    const savedName = draft?.name ?? cust?.name ?? initialCustomer?.name ?? "";
    const savedPhone = draft?.phone ?? cust?.phone ?? initialCustomer?.phone ?? "";
    const savedFulfillment = draft?.fulfillment ?? cust?.fulfillment ?? initialCustomer?.fulfillment ?? "";
    const savedMunId = draft?.municipalityId ?? cust?.municipalityId ?? initialCustomer?.municipalityId ?? "";
    const savedMunText = draft?.municipalityText ?? cust?.municipalityText ?? initialCustomer?.municipalityText ?? "";
    const savedAddress = draft?.address ?? cust?.address ?? initialCustomer?.address ?? "";
    const savedNotes = draft?.notes ?? "";

    if (savedName && !name) setName(savedName);
    if (savedPhone && !phone) setPhone(savedPhone);
    if (savedFulfillment && !fulfillment) setFulfillment(savedFulfillment);
    if (savedMunId && !municipalityId) setMunicipalityId(savedMunId);
    if (savedMunText && !municipalityText) setMunicipalityText(savedMunText);
    if (savedAddress && !address) setAddress(savedAddress);
    if (savedNotes && !notes) setNotes(savedNotes);

    isHydratedRef.current = true;
  }, []);

  // Save to localStorage as the customer types
  useEffect(() => {
    if (!isHydratedRef.current) return;

    // 1. Persistent customer details across multiple orders
    const prevCust = read(STORAGE.customer, {}) || {};
    const updatedCustomer = {
      ...prevCust,
      name,
      phone,
      ...(fulfillment ? { fulfillment } : {}),
      ...(municipalityId ? { municipalityId } : {}),
      ...(municipalityText ? { municipalityText } : {}),
      ...(address ? { address } : {}),
    };
    write(STORAGE.customer, updatedCustomer);

    // 2. In-progress checkout draft (including temporary notes)
    write(STORAGE.checkoutDraft, {
      name,
      phone,
      fulfillment,
      municipalityId,
      municipalityText,
      address,
      notes,
    });
  }, [name, phone, fulfillment, municipalityId, municipalityText, address, notes]);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  // Synchronous guard: blocks a second submit (double click, Enter key...) before
  // React has even re-rendered the disabled button.
  const submittingRef = useRef(false);
  // One Idempotency-Key per checkout attempt, kept in sessionStorage so it also
  // survives closing/reopening this modal or reloading the page.
  const attemptsRef = useRef(null);
  if (attemptsRef.current === null) attemptsRef.current = createAttemptStore();

  const isDelivery = fulfillment === "delivery";
  const hasList = municipalities.length > 0;
  const selectedMunicipality = municipalities.find((m) => m.id === municipalityId);
  const deliveryFee = isDelivery && selectedMunicipality?.deliveryFee != null ? selectedMunicipality.deliveryFee : 0;
  const total = totals.subtotal + deliveryFee;
  const blocked = totals.blocked || resolved.length === 0;

  const summaryItems = resolved.map((r) => ({
    name: r.product?.name ?? "",
    quantity: r.line.quantity,
    options: r.optionNames,
    total: r.total,
  }));

  const validate = () => {
    const e = {};
    if (name.trim().length < 2) e.name = c.errors.name;
    if (!isValidPhone(phone)) e.phone = c.errors.phone;
    if (!fulfillment) e.fulfillment = c.errors.fulfillment;
    if (isDelivery) {
      const hasMunicipality = hasList ? !!municipalityId : municipalityText.trim().length >= 2;
      if (!hasMunicipality) e.municipality = c.errors.municipality;
      if (address.trim().length < 5) e.address = c.errors.address;
    }
    return e;
  };

  // Live countdown timer for rate limiting
  useEffect(() => {
    if (rateLimitSeconds <= 0) return;
    const timer = setInterval(() => {
      setRateLimitSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setServerError("");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitSeconds]);

  const formatRateLimitError = (seconds) => {
    const s = Math.max(1, Math.round(seconds || 1));
    const template =
      c?.errors?.rateLimited ||
      (locale === "ar"
        ? "تم تجاوز الحد المسموح من الطلبات. يرجى الانتظار {seconds} ثانية قبل إعادة المحاولة."
        : locale === "en"
        ? "Too many requests. Please wait {seconds} second(s) before trying again."
        : "Trop de tentatives. Veuillez patienter {seconds} seconde(s) avant de réessayer.");

    return template.replace(/\{seconds\}/g, String(s));
  };

  const describeError = (err) => {
    if (err?.code === "NETWORK") return c.errors.network;
    if (err?.code === "PRODUCT_UNAVAILABLE") return c.errors.unavailable;
    if (err?.code === "PRICE_CHANGED") return c.errors.priceChanged;
    if (err?.status === 429 || err?.code === "RATE_LIMITED") {
      if (err?.retryAfter) return formatRateLimitError(err.retryAfter);
      return c.errors.rateLimited || c.errors.tooMany;
    }
    return c.errors.generic;
  };

  const displayedServerError = useMemo(() => {
    if (rateLimitSeconds > 0) {
      return formatRateLimitError(rateLimitSeconds);
    }
    return serverError;
  }, [rateLimitSeconds, serverError, c.errors, locale]);

  const submit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || blocked) return;

    const found = validate();
    setErrors(found);
    const first = Object.keys(FIELD_IDS).find((k) => found[k]);
    if (first) {
      requestAnimationFrame(() => document.getElementById(FIELD_IDS[first])?.focus());
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setServerError("");
    try {
      // Proactively prompt user for notification permission if default, or retrieve token if granted
      let fcmToken = null;
      if (typeof window !== "undefined" && "Notification" in window) {
        try {
          let perm = Notification.permission;
          if (perm === "default") {
            perm = await Notification.requestPermission();
          }
          if (perm === "granted") {
            const { requestPushToken } = await import("@/lib/Firebase");
            fcmToken = await requestPushToken().catch(() => null);
          }
        } catch (permErr) {
          console.warn("[Checkout] Notification prompt error:", permErr);
        }
      }

      const payload = buildOrderPayload({
        resolved,
        customer: { name: name.trim(), phone: normalizePhone(phone) },
        fulfillment,
        delivery: {
          municipalityId: hasList ? municipalityId : null,
          municipality: hasList ? selectedMunicipality?.name : municipalityText.trim(),
          address: address.trim(),
        },
        notes: notes.trim(),
        expectedSubtotal: totals.subtotal,
      });
      // Key from the order content only (not the push token), so a retry of the
      // same order always reuses it and the server returns the existing order.
      const idempotencyKey = attemptsRef.current.keyFor(payload);
      if (fcmToken) {
        payload.fcmToken = fcmToken;
      }
      const order = await onSubmitOrder({ ...payload, clientRequestId: idempotencyKey }, idempotencyKey);
      attemptsRef.current.clear(); // the next order is a new attempt

      // Link this device's push token to the new order (verified server-side)
      if (order?.reference) {
        linkPushToOrder({ orderReference: order.reference, customerPhone: normalizePhone(phone) }).catch(() => {});
      }

      // Clear temporary order notes after successful placement, but keep persistent customer details
      setNotes("");
      write(STORAGE.checkoutDraft, {
        name: name.trim(),
        phone: normalizePhone(phone),
        fulfillment,
        municipalityId,
        municipalityText: municipalityText.trim(),
        address: address.trim(),
        notes: "",
      });

      // Keep customer details saved across multiple orders
      const finalCustomer = {
        name: name.trim(),
        phone: normalizePhone(phone),
        fulfillment,
        municipalityId,
        municipalityText: municipalityText.trim(),
        address: address.trim(),
      };
      write(STORAGE.customer, finalCustomer);

      onPlaced(order, finalCustomer);
      // Go straight to the order tracking view (live status, cancel, notifications)
      onTrack(order, normalizePhone(phone));
      return; // this modal is closing: keep the button disabled until it unmounts
    } catch (err) {
      // The cart is intentionally kept: it is only cleared after a successful order.
      if (err?.fields) {
        const fe = {};
        for (const k of Object.keys(FIELD_IDS)) if (err.fields[k]) fe[k] = c.errors[k] || c.errors.generic;
        setErrors(fe);
      }
      if (err?.code === "PRODUCT_UNAVAILABLE" || err?.code === "PRICE_CHANGED") onCatalogStale();
      // Same key already used for a different order content: start a new attempt
      if (err?.code === "IDEMPOTENCY_KEY_REUSED") attemptsRef.current.clear();
      if (err?.status === 429 || err?.code === "RATE_LIMITED") {
        const retrySec = Number(err?.retryAfter) > 0 ? Number(err.retryAfter) : 60;
        setRateLimitSeconds(retrySec);
        setServerError(formatRateLimitError(retrySec));
      } else {
        setRateLimitSeconds(0);
        setServerError(describeError(err));
      }
    }
    // Only reached on failure: re-enable the button so the customer can retry
    // (a retry of the same order reuses the same Idempotency-Key).
    submittingRef.current = false;
    setSubmitting(false);
  };

  const aria = (key) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${FIELD_IDS[key]}-error` : undefined,
  });

  return (
    <Overlay
      title={c.title}
      closeLabel={c.close}
      onClose={() => {
        // Closing mid-request used to allow re-opening checkout and sending the order again
        if (!submittingRef.current) onClose();
      }}
      footer={
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onBackToCart}
            disabled={submitting}
            className="px-6 py-3 bg-white border border-gray-300 rounded-full font-bold text-gray-600 hover:border-orange-400 hover:text-orange-600 disabled:opacity-60 transition"
          >
            {c.back}
          </button>
          <button
            type="submit"
            form="checkout-form"
            disabled={submitting || blocked || rateLimitSeconds > 0}
            className={`flex-1 flex items-center justify-center gap-2 ${primaryBtn}`}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting
              ? c.submitting
              : rateLimitSeconds > 0
              ? `${c.rateLimitWait || (locale === "ar" ? "يرجى الانتظار" : locale === "en" ? "Please wait" : "Patientez")} (${rateLimitSeconds}s)`
              : `${c.submit} · ${formatPrice(total, t.currency)}`}
          </button>
        </div>
      }
    >
      <form id="checkout-form" onSubmit={submit} noValidate className="space-y-5">
        {blocked && (
          <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-red-600">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-none" /> {c.blocked}
          </p>
        )}

        <Field id="co-name" label={c.name} error={errors.name}>
          <input id="co-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={c.namePlaceholder} maxLength={80} className={inputClass} {...aria("name")} />
        </Field>

        <Field id="co-phone" label={c.phone} error={errors.phone}>
          <input id="co-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={c.phonePlaceholder} maxLength={20} className={inputClass} {...aria("phone")} />
        </Field>

        <div className="space-y-2">
          <span id="co-fulfillment-label" className="text-sm font-semibold text-gray-900">
            {c.fulfillment}
          </span>
          <div role="radiogroup" aria-labelledby="co-fulfillment-label" className="grid grid-cols-2 gap-3">
            {[
              ["delivery", Truck, c.delivery],
              ["pickup", Store, c.pickup],
            ].map(([value, Icon, label], i) => (
              <button
                key={value}
                id={i === 0 ? "co-fulfillment" : undefined}
                type="button"
                role="radio"
                aria-checked={fulfillment === value}
                onClick={() => setFulfillment(value)}
                className={`flex flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-sm font-semibold transition ${
                  fulfillment === value ? "border-orange-500 bg-orange-50 text-orange-600" : "border-gray-200 bg-white text-gray-600 hover:border-orange-300"
                }`}
              >
                <Icon className="w-5 h-5" /> {label}
              </button>
            ))}
          </div>
          {errors.fulfillment && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              {errors.fulfillment}
            </p>
          )}
        </div>

        {isDelivery && (
          <>
            <Field id="co-municipality" label={c.municipality} error={errors.municipality}>
              {hasList || municipalitiesLoading ? (
                <select id="co-municipality" value={municipalityId} disabled={municipalitiesLoading} onChange={(e) => setMunicipalityId(e.target.value)} className={inputClass} {...aria("municipality")}>
                  <option value="">{municipalitiesLoading ? "…" : c.municipalityPlaceholder}</option>
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input id="co-municipality" type="text" value={municipalityText} onChange={(e) => setMunicipalityText(e.target.value)} placeholder={c.municipalityPlaceholder} maxLength={80} className={inputClass} {...aria("municipality")} />
              )}
            </Field>
            <Field id="co-address" label={c.address} error={errors.address}>
              <textarea id="co-address" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={c.addressPlaceholder} maxLength={300} className={`${inputClass} resize-none`} {...aria("address")} />
            </Field>
          </>
        )}

        <Field id="co-notes" label={c.notes}>
          <textarea id="co-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={c.notesPlaceholder} maxLength={300} className={`${inputClass} resize-none`} />
        </Field>

        {/* Complete summary + final price, shown before sending */}
        <section aria-label={c.summary} className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-3">
          <h3 className="font-bold text-gray-900">{c.summary}</h3>
          <ItemList items={summaryItems} currency={t.currency} />
          <div className="border-t border-gray-200 pt-3 space-y-1 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>{c.subtotal}</span>
              <span>{formatPrice(totals.subtotal, t.currency)}</span>
            </div>
            {isDelivery && selectedMunicipality?.deliveryFee != null && (
              <div className="flex justify-between text-gray-600">
                <span>{c.deliveryFee}</span>
                <span>{formatPrice(deliveryFee, t.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-extrabold text-gray-900">
              <span>{c.total}</span>
              <span>{formatPrice(total, t.currency)}</span>
            </div>
          </div>
        </section>

        {displayedServerError && (
          <div
            role="alert"
            className={`p-3.5 rounded-2xl border text-sm font-semibold flex items-start gap-2.5 animate-in fade-in duration-200 ${
              rateLimitSeconds > 0
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-red-50 border-red-200 text-red-600"
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 mt-0.5 flex-none ${
                rateLimitSeconds > 0 ? "text-amber-600" : "text-red-600"
              }`}
            />
            <div className="flex-1 leading-relaxed">
              <span>{displayedServerError}</span>
            </div>
          </div>
        )}
      </form>
    </Overlay>
  );
}
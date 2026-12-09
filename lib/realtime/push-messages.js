/**
 * Push notification texts in the 3 supported languages (fr / en / ar).
 *
 * The server sends every language inside the FCM data payload; the service
 * worker (background) and the page (foreground) pick the one matching the
 * device's chosen locale. Pure module, unit-tested.
 */

export const PUSH_LOCALES = ["fr", "en", "ar"];
export const DEFAULT_PUSH_LOCALE = "fr";

const CURRENCY = { fr: "DA", en: "DA", ar: "د.ج" };

const STATUS_LABELS = {
  PENDING: { fr: "En attente", en: "Pending", ar: "قيد الانتظار" },
  CONFIRMED: { fr: "Confirmée", en: "Confirmed", ar: "مؤكد" },
  PREPARING: { fr: "En préparation", en: "In preparation", ar: "قيد التحضير" },
  READY: { fr: "Prête", en: "Ready", ar: "جاهز" },
  OUT_FOR_DELIVERY: { fr: "En cours de livraison", en: "Out for delivery", ar: "في الطريق" },
  COMPLETED: { fr: "Terminée", en: "Completed", ar: "مكتمل" },
  CANCELLED: { fr: "Annulée", en: "Cancelled", ar: "ملغى" },
};

const FULFILLMENT = {
  DELIVERY: { fr: "Livraison", en: "Delivery", ar: "توصيل" },
  PICKUP: { fr: "À emporter", en: "Pickup", ar: "استلام" },
};

const FALLBACK = {
  title: { fr: "BlackHousse", en: "BlackHousse", ar: "BlackHousse" },
  body: {
    fr: "Nouvelle mise à jour de commande.",
    en: "New order update.",
    ar: "تحديث جديد بخصوص طلبك.",
  },
};

export function normalizePushLocale(value) {
  const v = String(value || "").toLowerCase().slice(0, 2);
  return PUSH_LOCALES.includes(v) ? v : DEFAULT_PUSH_LOCALE;
}

export function statusLabel(status, locale = DEFAULT_PUSH_LOCALE) {
  const entry = STATUS_LABELS[String(status || "").toUpperCase()];
  return entry ? entry[normalizePushLocale(locale)] : String(status || "");
}

const money = (amount, locale) => `${Number(amount) || 0} ${CURRENCY[locale]}`;
const orderNo = (order) => (order?.dailyNumber ? `#${order.dailyNumber}` : `#${order?.reference ?? ""}`);

/** Admin: a customer placed a new order. */
export function newOrderMessage(order) {
  const no = orderNo(order);
  const ful = FULFILLMENT[order?.fulfillment === "DELIVERY" ? "DELIVERY" : "PICKUP"];
  return {
    fr: {
      title: `🔔 Nouvelle commande ${no}`,
      body: `${order?.customerName || "Un client"} · ${money(order?.total, "fr")} (${ful.fr})`,
    },
    en: {
      title: `🔔 New order ${no}`,
      body: `${order?.customerName || "A customer"} · ${money(order?.total, "en")} (${ful.en})`,
    },
    ar: {
      title: `🔔 طلب جديد ${no}`,
      body: `${order?.customerName || "زبون"} · ${money(order?.total, "ar")} (${ful.ar})`,
    },
  };
}

/** Admin: the customer cancelled the order. */
export function orderCancelledMessage(order) {
  const no = orderNo(order);
  return {
    fr: {
      title: `❌ Commande annulée ${no}`,
      body: `${order?.customerName || "Le client"} a annulé sa commande (${money(order?.total, "fr")})`,
    },
    en: {
      title: `❌ Order cancelled ${no}`,
      body: `${order?.customerName || "The customer"} cancelled the order (${money(order?.total, "en")})`,
    },
    ar: {
      title: `❌ تم إلغاء الطلب ${no}`,
      body: `${order?.customerName || "الزبون"} ألغى طلبه (${money(order?.total, "ar")})`,
    },
  };
}

/** Customer: status of their order changed. */
export function customerStatusMessage(reference, status, { isDelivery = false } = {}) {
  const s = String(status || "").toUpperCase();
  const ref = `#${reference}`;

  switch (s) {
    case "CONFIRMED":
      return {
        fr: { title: "✅ Commande confirmée", body: `Votre commande ${ref} est confirmée et en attente de préparation.` },
        en: { title: "✅ Order confirmed", body: `Your order ${ref} is confirmed and awaiting preparation.` },
        ar: { title: "✅ تم تأكيد الطلب", body: `طلبك ${ref} تم تأكيده وهو في انتظار التحضير.` },
      };
    case "PREPARING":
      return {
        fr: { title: "👨‍🍳 En préparation", body: `Nos cuisiniers préparent votre commande ${ref} !` },
        en: { title: "👨‍🍳 In preparation", body: `Our kitchen is preparing your order ${ref}!` },
        ar: { title: "👨‍🍳 قيد التحضير", body: `طباخونا يقومون بتحضير طلبك ${ref} الآن!` },
      };
    case "READY":
      return isDelivery
        ? {
            fr: { title: "🛵 En attente de livraison", body: `Votre commande ${ref} est prête et attend le livreur !` },
            en: { title: "🛵 Awaiting delivery", body: `Your order ${ref} is ready and waiting for the driver!` },
            ar: { title: "🛵 في انتظار التوصيل", body: `طلبك ${ref} جاهز وفي انتظار عامل التوصيل!` },
          }
        : {
            fr: { title: "✨ Commande prête", body: `Votre commande ${ref} est prête à être récupérée !` },
            en: { title: "✨ Order ready", body: `Your order ${ref} is ready for pickup!` },
            ar: { title: "✨ الطلب جاهز", body: `طلبك ${ref} جاهز للاستلام في المطعم!` },
          };
    case "OUT_FOR_DELIVERY":
      return {
        fr: { title: "🛵 En cours de livraison", body: `Le livreur est en route avec votre commande ${ref} !` },
        en: { title: "🛵 Out for delivery", body: `The driver is on the way with your order ${ref}!` },
        ar: { title: "🛵 في الطريق إليك", body: `عامل التوصيل في طريقه إليك مع طلبك ${ref}!` },
      };
    case "COMPLETED":
      return {
        fr: { title: "🎉 Commande terminée", body: `Votre commande ${ref} a été remise. Bon appétit !` },
        en: { title: "🎉 Order completed", body: `Your order ${ref} has been completed. Enjoy your meal!` },
        ar: { title: "🎉 تم تسليم الطلب", body: `تم تسليم طلبك ${ref} بنجاح. بالهناء والشفاء!` },
      };
    case "CANCELLED":
      return {
        fr: { title: "❌ Commande annulée", body: `Votre commande ${ref} a été annulée.` },
        en: { title: "❌ Order cancelled", body: `Your order ${ref} has been cancelled.` },
        ar: { title: "❌ تم إلغاء الطلب", body: `تم إلغاء طلبك ${ref}.` },
      };
    default:
      return {
        fr: { title: "📦 Mise à jour de votre commande", body: `Statut : ${statusLabel(s, "fr")}` },
        en: { title: "📦 Order update", body: `Status: ${statusLabel(s, "en")}` },
        ar: { title: "📦 تحديث بخصوص طلبك", body: `حالة الطلب: ${statusLabel(s, "ar")}` },
      };
  }
}

/** Admin: test push from the dashboard. */
export function testMessage() {
  return {
    fr: { title: "🔔 Test BlackHousse", body: "Vos notifications push fonctionnent !" },
    en: { title: "🔔 BlackHousse test", body: "Your push notifications are working!" },
    ar: { title: "🔔 اختبار BlackHousse", body: "إشعاراتك تعمل بشكل صحيح!" },
  };
}

/** Flattens a localized message into FCM data fields (title_fr, body_fr, ...). */
export function toLocalizedData(message) {
  const data = {};
  for (const loc of PUSH_LOCALES) {
    data[`title_${loc}`] = message[loc]?.title ?? "";
    data[`body_${loc}`] = message[loc]?.body ?? "";
  }
  return data;
}

/** Picks the title/body for a locale from an FCM data payload. Used by the SW and the page. */
export function pickLocalized(data = {}, locale) {
  const loc = normalizePushLocale(locale);
  return {
    title:
      data[`title_${loc}`] || data[`title_${DEFAULT_PUSH_LOCALE}`] || data.title || FALLBACK.title[loc],
    body: data[`body_${loc}`] || data[`body_${DEFAULT_PUSH_LOCALE}`] || data.body || FALLBACK.body[loc],
  };
}

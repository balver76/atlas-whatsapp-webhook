export const graphVersion = () => process.env.WA_GRAPH_VERSION || "v25.0";

export function emailConfig() {
  return {
    from: process.env.EMAIL_FROM || "Atlas TaxiCabs <contact@atlastaxicabs.co.uk>",
    to: process.env.BOOKING_EMAIL_TO || process.env.BOOKING_MAIL_TO || process.env.EMAIL_TO ||
      "contact@atlastaxicabs.co.uk",
  };
}

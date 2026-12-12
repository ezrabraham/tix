import { sendTicketEmail } from "../lib/mail.mjs";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const result = await sendTicketEmail(body);
    res.status(200).json({ id: result.id });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || "Could not send the email." });
  }
}

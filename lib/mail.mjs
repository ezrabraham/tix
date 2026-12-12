const FROM_FALLBACK = "Tix <onboarding@resend.dev>";

export function mailStatus() {
  return {
    configured: Boolean(process.env.RESEND_API_KEY),
    from: process.env.RESEND_FROM || FROM_FALLBACK
  };
}

function inlineImages(html) {
  const attachments = [];
  let index = 0;
  const next = html.replace(/src="data:image\/([a-zA-Z0-9.+-]+);base64,([^"]+)"/g, (_match, subtype, content) => {
    const id = `img${index}`;
    const ext = subtype.includes("png") ? "png" : subtype.includes("svg") ? "svg" : "jpg";
    attachments.push({ filename: `${id}.${ext}`, content, content_id: id });
    index += 1;
    return `src="cid:${id}"`;
  });
  return { html: next, attachments };
}

export async function sendTicketEmail({ to, subject, html }) {
  const recipient = String(to || "").trim();
  const title = String(subject || "").trim();
  const body = String(html || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw Object.assign(new Error("Enter a valid recipient email."), { status: 400 });
  }
  if (!title || title.length > 200 || !body) {
    throw Object.assign(new Error("The email is missing a subject or a ticket."), { status: 400 });
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    throw Object.assign(new Error("RESEND_API_KEY is not set."), { status: 503 });
  }

  const prepared = inlineImages(body);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || FROM_FALLBACK,
      to: [recipient],
      subject: title,
      html: prepared.html,
      ...(prepared.attachments.length ? { attachments: prepared.attachments } : {})
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.message || "Resend rejected the email."), { status: response.status });
  }
  return data;
}

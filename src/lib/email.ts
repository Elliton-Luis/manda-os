export function isBrevoConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() &&
      process.env.BREVO_SENDER_EMAIL?.trim()
  );
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendMagicAccessEmail(params: {
  toEmail: string;
  shopName: string;
  actionUrl: string;
}): Promise<boolean> {
  const apiKey = (process.env.BREVO_API_KEY || "").trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || "").trim();
  const senderName = (process.env.BREVO_SENDER_NAME || "mandaOS").trim();

  if (!apiKey || !senderEmail) {
    return false;
  }

  const safeShop = escapeHtml(params.shopName || "sua loja");
  const safeUrl = escapeHtml(params.actionUrl);

  const htmlContent = `
<!DOCTYPE html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px;background:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1b191a;">
    <div style="max-width:460px;margin:0 auto;background:#f7fafe;border:1px solid #dde4ee;border-radius:14px;padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;font-weight:700;letter-spacing:-0.02em;color:#1b191a;">
        manda<span style="font-weight:800;">OS</span>
      </p>
      <h1 style="margin:0 0 10px;font-size:20px;font-weight:600;color:#1b191a;">
        Acesse sua conta ou troque sua senha
      </h1>
      <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#5c5758;">
        Recebemos um pedido de acesso para <strong>${safeShop}</strong>. Clique no botão abaixo para entrar direto no sistema ou definir uma nova senha:
      </p>
      <a href="${safeUrl}" style="display:inline-block;background:#201d1e;color:#f4f7fc;text-decoration:none;font-size:13px;font-weight:600;padding:12px 22px;border-radius:10px;">
        Entrar na minha conta
      </a>
      <p style="margin:20px 0 0;font-size:11px;line-height:1.5;color:#858081;">
        Este link é de uso único e expira em <strong>20 minutos</strong>. Se você não solicitou isso, pode ignorar este e-mail com segurança.
      </p>
    </div>
  </body>
</html>`.trim();

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: params.toEmail }],
        subject: "Seu link de acesso ao mandaOS",
        htmlContent,
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      console.error("Brevo send error:", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Brevo fetch error:", err);
    return false;
  }
}

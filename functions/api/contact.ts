export interface ContactEnv {
  BREVO_API_KEY?: string
  CONTACT_TO_EMAIL?: string
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function onRequestContactOptions(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export async function onRequestContactPost(context: {
  request: Request
  env: ContactEnv
}): Promise<Response> {
  const { request, env } = context

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  const website = String(body.website ?? '').trim()
  if (website) {
    // Honeypot triggered — silently accept to avoid tipping off bots
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  const name = String(body.name ?? '').trim().slice(0, 120)
  const email = String(body.email ?? '').trim().slice(0, 160)
  const subject = String(body.subject ?? '').trim().slice(0, 200)
  const message = String(body.message ?? '').trim().slice(0, 4000)

  if (!name || !email || !email.includes('@') || !email.split('@')[1]?.includes('.')) {
    return new Response(JSON.stringify({ error: 'Please enter a valid name and email address.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }
  if (subject.length < 3 || message.length < 10) {
    return new Response(JSON.stringify({ error: 'Please include a subject and message (at least 10 characters).' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  if (!env.BREVO_API_KEY) {
    return new Response(JSON.stringify({ error: 'Email relay is not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  const toEmail = env.CONTACT_TO_EMAIL || 'hiamitbhardwaj@gmail.com'
  const safeName = escapeHtml(name)
  const safeEmail = escapeHtml(email)
  const safeSubject = escapeHtml(subject)
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>')

  const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Amit Bhardwaj Portfolio', email: 'support@rescuematic.co.uk' },
      to: [{ email: toEmail, name: 'Amit Bhardwaj' }],
      replyTo: { email, name },
      subject: `[amitbhardwaj.co.uk] ${subject}`,
      htmlContent: `
        <div style="font-family: sans-serif; max-width: 600px; color: #18181b;">
          <h2 style="margin-bottom: 8px;">New Portfolio Inquiry</h2>
          <p style="margin: 4px 0;"><strong>From:</strong> ${safeName} (${safeEmail})</p>
          <p style="margin: 4px 0;"><strong>Subject:</strong> ${safeSubject}</p>
          <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 16px 0;" />
          <div style="line-height: 1.6;">${safeMessage}</div>
        </div>
      `,
    }),
  })

  if (!brevoRes.ok) {
    const errText = await brevoRes.text()
    return new Response(JSON.stringify({ error: `Failed to send email (${brevoRes.status})`, detail: errText }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

import { useState, type FormEvent } from 'react'
import { Send, CheckCircle2, AlertCircle } from 'lucide-react'
import { trackEvent } from './analytics'

export default function ContactForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // Honeypot

  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    trackEvent('contact_submit_start', { location: 'contact_form' })

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message, website }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send message. Please try again.')
      }
      trackEvent('contact_submit_success', { location: 'contact_form' })
      setSent(true)
      setName('')
      setEmail('')
      setSubject('')
      setMessage('')
    } catch (err) {
      trackEvent('contact_submit_error', { location: 'contact_form' })
      setError(err instanceof Error ? err.message : 'Network error. Please try LinkedIn below.')
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <div className="max-w-xl mx-auto mb-8 p-6 rounded-2xl bg-card/80 border border-emerald-500/30 text-center space-y-2 backdrop-blur-sm">
        <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
        <h3 className="font-display text-lg font-bold text-foreground">Message Sent</h3>
        <p className="text-sm text-muted-foreground">
          Thanks for reaching out — your message has been delivered to Amit&apos;s inbox.
        </p>
        <button
          type="button"
          onClick={() => setSent(false)}
          className="mt-2 inline-flex items-center px-4 py-1.5 rounded-full text-xs font-medium border border-border hover:border-primary/50 text-foreground transition-colors"
        >
          Send another message
        </button>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-xl mx-auto mb-8 p-6 rounded-2xl bg-card/70 border border-border text-left space-y-4 backdrop-blur-sm shadow-sm"
    >
      {/* Honeypot */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="pf-name" className="block text-xs font-medium text-muted-foreground mb-1">
            Name *
          </label>
          <input
            id="pf-name"
            type="text"
            required
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label htmlFor="pf-email" className="block text-xs font-medium text-muted-foreground mb-1">
            Email *
          </label>
          <input
            id="pf-email"
            type="email"
            required
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
      </div>

      <div>
        <label htmlFor="pf-subject" className="block text-xs font-medium text-muted-foreground mb-1">
          Subject *
        </label>
        <input
          id="pf-subject"
          type="text"
          required
          minLength={3}
          placeholder="Platform architecture inquiry / Advisory / Role"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>

      <div>
        <label htmlFor="pf-message" className="block text-xs font-medium text-muted-foreground mb-1">
          Message *
        </label>
        <textarea
          id="pf-message"
          required
          minLength={10}
          rows={4}
          placeholder="Tell me a bit about what you're building or looking to discuss..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-primary text-primary-foreground text-sm font-medium hover:brightness-110 active:brightness-95 transition-all disabled:opacity-60"
        >
          {submitting ? 'Sending...' : 'Send Message'}
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </form>
  )
}

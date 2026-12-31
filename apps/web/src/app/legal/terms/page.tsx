export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 space-y-4 text-sm leading-relaxed">
      <h1 className="text-3xl font-extrabold">Terms of Service</h1>
      <p className="text-[rgb(var(--fg-muted))]">
        Coins purchased on Star Call are prepaid platform credits used for 1-to-1 live video calls with verified influencers. Each influencer independently sets their calling price in coins per minute within platform-configured bounds.
      </p>
      <p className="text-[rgb(var(--fg-muted))]">
        The agreed rate is locked when a call request is created. Price changes apply exclusively to future calls. Billing starts only after video connects and uses authoritative server-side timestamps.
      </p>
    </div>
  );
}

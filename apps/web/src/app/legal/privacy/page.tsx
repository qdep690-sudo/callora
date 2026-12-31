export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 space-y-4 text-sm leading-relaxed">
      <h1 className="text-3xl font-extrabold">Privacy Policy</h1>
      <p className="text-[rgb(var(--fg-muted))]">
        Star Call respects your privacy. Live video calls are transmitted via encrypted WebRTC/LiveKit rooms and are <b>never recorded by default</b>.
      </p>
      <p className="text-[rgb(var(--fg-muted))]">
        Payment card and UPI details are processed securely by Razorpay and never stored on Star Call servers. Bank account numbers submitted for creator payouts are encrypted at rest using AES-256-GCM.
      </p>
    </div>
  );
}

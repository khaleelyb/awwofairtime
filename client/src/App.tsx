import { useEffect, useState, type FormEvent } from "react";
import {
  airtimeOrderSchema,
  networks,
  type AirtimeOrderInput,
} from "../../shared/airtime";
import "./App.css";

type OrderStatus =
  | "pending_payment"
  | "initialization_failed"
  | "vend_claimed"
  | "fulfilled"
  | "vend_failed";

type OrderStatusResponse = {
  status: OrderStatus;
  network: keyof typeof networks;
  amount_ngn: number;
};

const presets = [100, 200, 500, 1000, 2000];
const currentYear = new Date().getFullYear();

function formatNaira(amount: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}

function OrderResult({ reference }: { reference: string }) {
  const [order, setOrder] = useState<OrderStatusResponse | null>(null);
  const [message, setMessage] = useState("Checking your payment status…");

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;

    const checkStatus = async () => {
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(reference)}`);
        const result = (await response.json()) as
          | OrderStatusResponse
          | { error?: string };
        if (!response.ok || !("status" in result)) {
          throw new Error("We couldn’t find this order. Contact support with your payment reference.");
        }
        if (cancelled) return;
        setOrder(result);
        if (result.status === "pending_payment" || result.status === "vend_claimed") {
          attempts += 1;
          setMessage(
            result.status === "vend_claimed"
              ? "Payment confirmed. Airtime delivery is processing…"
              : "Waiting for Paystack to confirm your payment…",
          );
          if (attempts < 40) timer = setTimeout(checkStatus, 3000);
          else setMessage("Still waiting for confirmation. Refresh this page in a moment.");
          return;
        }
        setMessage(
          result.status === "fulfilled"
            ? "Payment confirmed and airtime delivered."
            : result.status === "vend_failed"
              ? "Payment was confirmed, but delivery needs support. Please contact us with your reference."
              : "This order could not be started. Please contact support.",
        );
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error ? error.message : "Could not check the order status.",
          );
        }
      }
    };

    void checkStatus();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reference]);

  return (
    <section className="result-card" aria-live="polite">
      <div className={`result-mark ${order?.status ?? "pending"}`}>
        {order?.status === "fulfilled" ? "✓" : order?.status === "vend_failed" ? "!" : "…"}
      </div>
      <p className="eyebrow">ORDER UPDATE</p>
      <h1>
        {order
          ? `${networks[order.network]} airtime · ${formatNaira(order.amount_ngn)}`
          : "Checking your order"}
      </h1>
      <p className="result-message">{message}</p>
      <div className="reference-box">
        <span>Payment reference</span>
        <code>{reference}</code>
      </div>
      <a className="text-link" href="/">
        Start another order
      </a>
    </section>
  );
}

function App() {
  const [form, setForm] = useState<AirtimeOrderInput>({
    network: "mtn",
    phone: "",
    amountNgn: 500,
    email: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reference = new URLSearchParams(window.location.search).get("reference");

  if (reference) {
    return (
      <div className="app-shell">
        <Header />
        <main className="main-content">
          <OrderResult reference={reference} />
        </main>
        <Footer />
      </div>
    );
  }

  const updateForm = <Key extends keyof AirtimeOrderInput>(
    key: Key,
    value: AirtimeOrderInput[Key],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const parsed = airtimeOrderSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your details and try again.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = (await response.json()) as {
        authorizationUrl?: string;
        error?: string;
      };
      if (!response.ok || !result.authorizationUrl) {
        throw new Error(result.error ?? "Could not start checkout.");
      }
      window.location.assign(result.authorizationUrl);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not start checkout. Please try again.",
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="app-shell">
      <Header />
      <main className="main-content">
        <section className="intro">
          <p className="eyebrow">AIRTIME, MADE SIMPLE</p>
          <h1>Top up in a few taps.</h1>
          <p className="intro-copy">
            Choose a network, enter the number and amount, then pay securely at
            checkout.
          </p>
        </section>

        <form className="order-card" onSubmit={submitOrder} noValidate>
          <div className="form-heading">
            <div>
              <span className="step-number">01</span>
              <h2>Choose network</h2>
            </div>
            <span className="secure-label">
              <LockIcon /> Secure checkout
            </span>
          </div>

          <div className="network-grid" role="group" aria-label="Choose a network">
            {(Object.entries(networks) as [keyof typeof networks, string][]).map(
              ([key, label]) => (
                <button
                  className={`network-option ${form.network === key ? "selected" : ""}`}
                  key={key}
                  type="button"
                  aria-pressed={form.network === key}
                  onClick={() => updateForm("network", key)}
                >
                  <span className={`network-symbol network-${key}`}>
                    {label === "9mobile" ? "9" : label.slice(0, 1)}
                  </span>
                  <span>{label}</span>
                </button>
              ),
            )}
          </div>

          <label className="field-label" htmlFor="phone">
            Phone number
          </label>
          <div className="input-wrap phone-wrap">
            <span className="country-code">NG</span>
            <input
              autoComplete="tel-national"
              id="phone"
              inputMode="numeric"
              maxLength={11}
              onChange={(event) =>
                updateForm("phone", event.target.value.replace(/\D/g, "").slice(0, 11))
              }
              placeholder="080 1234 5678"
              required
              value={form.phone}
            />
          </div>
          <p className="field-hint">Enter the 11-digit number that will receive airtime.</p>

          <label className="field-label amount-label" htmlFor="amount">
            Amount
          </label>
          <div className="amount-presets" aria-label="Suggested amounts">
            {presets.map((amount) => (
              <button
                className={`amount-chip ${form.amountNgn === amount ? "active" : ""}`}
                key={amount}
                onClick={() => updateForm("amountNgn", amount)}
                type="button"
              >
                ₦{amount.toLocaleString("en-NG")}
              </button>
            ))}
          </div>
          <div className="input-wrap amount-wrap">
            <span className="currency-symbol">₦</span>
            <input
              id="amount"
              inputMode="numeric"
              max={50000}
              min={50}
              onChange={(event) =>
                updateForm("amountNgn", Number(event.target.value))
              }
              required
              step={50}
              type="number"
              value={form.amountNgn}
            />
            <span className="amount-range">₦50 – ₦50,000</span>
          </div>

          <label className="field-label email-label" htmlFor="email">
            Email for your Paystack receipt
          </label>
          <div className="input-wrap">
            <MailIcon />
            <input
              autoComplete="email"
              id="email"
              onChange={(event) => updateForm("email", event.target.value.trim())}
              placeholder="you@example.com"
              required
              type="email"
              value={form.email}
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="order-total">
            <span>You’ll pay</span>
            <strong>{formatNaira(form.amountNgn || 0)}</strong>
          </div>
          <button className="submit-button" disabled={submitting} type="submit">
            {submitting ? "Preparing checkout…" : "Continue to payment"}
            {!submitting && <ArrowIcon />}
          </button>
          <p className="payment-note">
            Your airtime is sent only after payment is verified.
          </p>
        </form>

        <section className="trust-row" aria-label="Payment details">
          <span>
            <CheckIcon /> No airtime sent before payment
          </span>
          <span>
            <CheckIcon /> Secure Paystack checkout
          </span>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function Header() {
  return (
    <header className="site-header">
      <a className="brand" href="/" aria-label="Awoof Airtime home">
        <span className="brand-mark">a</span>
        <span>awoof<span className="brand-light">airtime</span></span>
      </a>
      <span className="header-tag">
        <span className="status-dot" /> Nigeria
      </span>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <span>© {currentYear} Awoof Airtime</span>
      <span>Questions? Contact support</span>
    </footer>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V4.8a2.5 2.5 0 0 1 5 0V7" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="4" width="15" height="12" rx="2" />
      <path d="m3.5 5.5 6.5 5 6.5-5" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 10h12m-5-5 5 5-5 5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3 8 3.2 3.2L13 4.5" />
    </svg>
  );
}

export default App;

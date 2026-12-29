import { useEffect, useState, type FormEvent } from "react";
import {
  airtimeOrderSchema,
  categories,
  categoryOf,
  services,
  type Category,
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
  network: string;
  token?: string | null;
  amount_ngn: number;
};

const presets = [100, 200, 500, 1000, 2000];
const currentYear = new Date().getFullYear();

// Storage can be unavailable (private mode), so failures are ignored.
function saved(key: string) {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}

// Bank verification can fail inside Telegram, so pay in the phone's browser there.
const telegram = () => {
  const app = (window as unknown as { Telegram?: { WebApp?: { initData?: string; openLink(url: string): void } } }).Telegram?.WebApp;
  return app?.initData ? app : undefined;
};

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
          if (attempts < 200) timer = setTimeout(checkStatus, 3000);
          else setMessage("Still waiting for confirmation. Refresh this page in a moment.");
          return;
        }
        setMessage(
          result.status === "fulfilled"
            ? "Payment confirmed and your order is delivered."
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
          ? `${services[order.network]} · ${formatNaira(order.amount_ngn)}`
          : "Checking your order"}
      </h1>
      <p className="result-message">{message}</p>
      <div className="reference-box">
        <span>Payment reference</span>
        <code>{reference}</code>
      </div>
      {order?.token && (
        <div className="reference-box">
          <span>Token</span>
          <code>{order.token}</code>
        </div>
      )}
      {order?.status === "pending_payment" && telegram() && sessionStorage.getItem("checkout") && (
        <button type="button" className="submit-button" onClick={() => telegram()?.openLink(sessionStorage.getItem("checkout")!)}>
          Open payment page
        </button>
      )}
      <a className="text-link" href="/">
        Start another order
      </a>
    </section>
  );
}

function App() {
  const [form, setForm] = useState<AirtimeOrderInput>({
    network: categoryOf(saved("network")) === "airtime" ? saved("network") : "mtn",
    phone: saved("phone"),
    amountNgn: Number(saved("amount")) || 500,
    email: saved("email"),
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [plans, setPlans] = useState<{ code: string; name: string; amount: number }[]>([]);
  const [customer, setCustomer] = useState("");
  const category = categoryOf(form.network) as Category;
  const usesPlans = category === "data" || category === "tv";

  useEffect(() => {
    setPlans([]);
    if (!usesPlans) return;
    let stale = false;
    fetch(`/api/catalog?service=${form.network}`)
      .then((r) => r.json())
      .then((r) => { if (!stale) r.plans ? setPlans(r.plans) : setError("Could not load plans."); })
      .catch(() => { if (!stale) setError("Could not load plans."); });
    return () => { stale = true; };
  }, [form.network, usesPlans]);

  const choose = (network: string) => {
    const next = categoryOf(network);
    setError("");
    setCustomer("");
    setForm((f) => ({ ...f, network, account: undefined, variation: undefined, amountNgn: next === "airtime" ? 500 : next === "electricity" ? 1000 : 0 }));
  };

  const checkName = async () => {
    setCustomer("Checking…");
    const query = new URLSearchParams({ service: form.network, account: form.account ?? "", type: form.variation ?? "" });
    const result = await fetch(`/api/catalog?${query}`).then((r) => r.json()).catch(() => ({}));
    setCustomer(result.name ?? "Number not found. Check it and try again.");
  };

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
      localStorage.setItem("email", parsed.data.email);
      localStorage.setItem("phone", parsed.data.phone);
      if (category === "airtime") {
        localStorage.setItem("network", parsed.data.network);
        localStorage.setItem("amount", String(parsed.data.amountNgn));
      }
    } catch { /* not remembered this time */ }
    try {
      const response = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = (await response.json()) as {
        authorizationUrl?: string;
        reference?: string;
        error?: string;
      };
      if (!response.ok || !result.authorizationUrl) {
        throw new Error(result.error ?? "Could not start checkout.");
      }
      const tg = telegram();
      const url = result.authorizationUrl;
      if (!tg) {
        window.location.assign(url);
        return;
      }
      // Show the order status here while the customer pays in the browser.
      try { sessionStorage.setItem("checkout", url); } catch { /* no reopen button */ }
      tg.openLink(url);
      window.history.pushState(null, "", `/?reference=${result.reference}`);
      setSubmitting(false);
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
          <p className="eyebrow">BILLS, MADE SIMPLE</p>
          <h1>Airtime, data, TV and light.</h1>
          <p className="intro-copy">
            Choose a service, enter the details, then pay securely at
            checkout.
          </p>
        </section>

        <form className="order-card" onSubmit={submitOrder} noValidate>
          <div className="form-heading">
            <div>
              <span className="step-number">01</span>
              <h2>Choose service</h2>
            </div>
            <span className="secure-label">
              <LockIcon /> Secure checkout
            </span>
          </div>

          <div className="amount-presets" role="group" aria-label="Choose a service">
            {(Object.keys(categories) as Category[]).map((c) => (
              <button key={c} type="button" aria-pressed={category === c}
                className={`amount-chip ${category === c ? "active" : ""}`}
                onClick={() => choose(Object.keys(categories[c])[0])}>
                {{ airtime: "Airtime", data: "Data", tv: "Cable TV", electricity: "Electricity" }[c]}
              </button>
            ))}
          </div>
          <div className="input-wrap">
            <select aria-label="Provider" value={form.network} onChange={(e) => choose(e.target.value)}>
              {Object.entries(categories[category]).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          {category === "electricity" && (
            <div className="input-wrap">
              <select aria-label="Meter type" value={form.variation ?? ""} onChange={(e) => { setCustomer(""); updateForm("variation", e.target.value); }}>
                <option value="">Meter type</option>
                <option value="prepaid">Prepaid</option>
                <option value="postpaid">Postpaid</option>
              </select>
            </div>
          )}
          {usesPlans && (
            <div className="input-wrap">
              <select aria-label="Plan" value={form.variation ?? ""} onChange={(e) => {
                const plan = plans.find((p) => p.code === e.target.value);
                setForm((f) => ({ ...f, variation: plan?.code, amountNgn: plan?.amount ?? 0 }));
              }}>
                <option value="">{plans.length ? "Choose a plan" : "Loading plans…"}</option>
                {plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
              </select>
            </div>
          )}
          {(category === "tv" || category === "electricity") && (
            <>
              <div className="input-wrap">
                <input aria-label="Smartcard or meter number" inputMode="numeric" maxLength={13}
                  placeholder={category === "tv" ? "Smartcard / IUC number" : "Meter number"}
                  value={form.account ?? ""}
                  onChange={(e) => { setCustomer(""); updateForm("account", e.target.value.replace(/\D/g, "")); }} />
                <button type="button" className="amount-chip" onClick={checkName}>Check name</button>
              </div>
              <p className="field-hint" aria-live="polite">{customer}</p>
            </>
          )}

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
          <p className="field-hint">Enter the 11-digit phone number for this order.</p>

          {!usesPlans && (<>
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
              max={category === "airtime" ? 50000 : 200000}
              min={50}
              onChange={(event) =>
                updateForm("amountNgn", Number(event.target.value))
              }
              required
              step={50}
              type="number"
              value={form.amountNgn}
            />
            <span className="amount-range">{category === "airtime" ? "₦50 – ₦50,000" : "From ₦500"}</span>
          </div>
          </>)}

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
            Your order is sent only after payment is verified.
          </p>
        </form>

        <section className="trust-row" aria-label="Payment details">
          <span>
            <CheckIcon /> Nothing is sent before payment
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

/**
 * The shell the sign-in and sign-up pages stand in.
 *
 * Deliberately not the dashboard shell: a sign-in page with a research
 * ledger down the side is a template, not a product.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div className="brand-name">Mono</div>
        </div>
        <div className="brand-sub">contact intelligence</div>

        <div className="auth-rule" />

        {children}

        <p className="auth-note">
          Mono reads public sources only — company pages, press, filings and search results. Every
          contact it reports carries the page it was found on.
        </p>
      </div>
    </div>
  );
}

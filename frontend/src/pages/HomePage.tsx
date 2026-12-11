import { Link } from "react-router-dom";

export default function HomePage() {
  return (
    <div className="home-page">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> Community response, connected</p>
          <h1 id="hero-title">When help is needed, <span>we bring people together.</span></h1>
          <p className="hero-description">
            QuickConnect helps communities share urgent needs with local organizations
            and volunteers, so support can reach the people who need it.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/request">Request help <span aria-hidden="true">→</span></Link>
            <Link className="button button-secondary" to="/track">Track a request</Link>
          </div>
          <p className="location-note"><span aria-hidden="true">⌖</span> Starting in Madurai, Tamil Nadu</p>
        </div>
        <div className="hero-art" aria-label="A community helping one another">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-sun" />
          <div className="art-person person-one"><span /></div>
          <div className="art-person person-two"><span /></div>
          <div className="art-person person-three"><span /></div>
          <div className="art-link link-one">✳</div>
          <div className="art-link link-two">✳</div>
          <div className="art-caption"><span className="caption-icon">✓</span><span><strong>People-powered</strong><small>Help starts here</small></span></div>
        </div>
      </section>

      <section className="pathways" aria-label="QuickConnect services">
        <div className="section-heading">
          <p className="eyebrow">A simple way to get started</p>
          <h2>Find the right next step</h2>
        </div>
        <div className="pathway-grid">
          <Link className="pathway-card" to="/request">
            <span className="pathway-icon icon-request" aria-hidden="true">＋</span>
            <span className="pathway-content"><strong>Ask for help</strong><small>Tell us what support is needed and where.</small></span>
            <span className="card-arrow" aria-hidden="true">↗</span>
          </Link>
          <Link className="pathway-card" to="/track">
            <span className="pathway-icon icon-track" aria-hidden="true">⌕</span>
            <span className="pathway-content"><strong>Track a request</strong><small>Use your request ID to check its progress.</small></span>
            <span className="card-arrow" aria-hidden="true">↗</span>
          </Link>
          <Link className="pathway-card" to="/sign-in">
            <span className="pathway-icon icon-team" aria-hidden="true">◎</span>
            <span className="pathway-content"><strong>Volunteer or coordinate</strong><small>Sign in to access your QuickConnect account.</small></span>
            <span className="card-arrow" aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>
      <section className="trust-note">
        <span className="trust-symbol" aria-hidden="true">✳</span>
        <p><strong>Every request is reviewed.</strong> Local organizations verify each need before coordinating volunteer support.</p>
      </section>
    </div>
  );
}

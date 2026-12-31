import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { Land, Logo } from "../components/CorbelUI.jsx";

// Render the registration page for creating a new TransferX account
export function RegisterPage() {
  const { register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const themeBtnRef = useRef(null);
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Submit registration details and redirect to the dashboard on success
  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register(name, email, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <button
        ref={themeBtnRef}
        type="button"
        onClick={() => toggleTheme(themeBtnRef.current)}
        className="cb-btn cb-btn-sm fixed right-4 top-4"
        aria-label="Toggle theme"
      >
        {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
      </button>

      <Land className="cb-pane w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
            <Logo className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Create TransferX account</h1>
            <p className="cb-faint text-xs">
              Start transferring, compressing &amp; sharing large files
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cb-down)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="cb-muted mb-1.5 block text-xs font-semibold">Full name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Vivek Ambariya"
              className="cb-input"
            />
          </div>

          <div>
            <label className="cb-muted mb-1.5 block text-xs font-semibold">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="cb-input"
            />
          </div>

          <div>
            <label className="cb-muted mb-1.5 block text-xs font-semibold">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="cb-input"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="cb-btn cb-btn-ink w-full"
          >
            {submitting ? "Creating account…" : "Create account"}
            <ArrowRight size={16} />
          </button>
        </form>

        <p className="cb-muted mt-6 text-center text-xs">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-[var(--cb-text)] underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </Land>
    </div>
  );
}
export default RegisterPage;

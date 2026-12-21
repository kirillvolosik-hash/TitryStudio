import React, { useState } from "react";

// Вход на сайт по коду-приглашению (коды раздаёт Кирилл). Один раз на телефоне — дальше помнит.
export const Login: React.FC<{ onOk: () => void }> = ({ onOk }) => {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) onOk();
      else setErr(j.error || "Не получилось войти");
    } catch {
      setErr("Нет связи с сервером");
    }
    setBusy(false);
  };
  return (
    <div className="login">
      <form className="loginBox" onSubmit={go}>
        <div className="logo">
          KIRXSHA <span>Титры</span>
        </div>
        <p className="muted">Текст песни появляется, когда его поют. Введи код, который тебе дали.</p>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Код входа"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="one-time-code"
          spellCheck={false}
          enterKeyHint="go"
        />
        {err && <div className="error">{err}</div>}
        <button className="primary" type="submit" disabled={busy || !code.trim()}>
          {busy ? "Проверяю…" : "Войти"}
        </button>
      </form>
    </div>
  );
};

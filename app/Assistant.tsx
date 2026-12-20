import React, { useEffect, useRef, useState } from "react";

export type ChatMsg = { role: "user" | "ai"; text: string; applied?: string[]; undoId?: number; error?: boolean };
export type AiStatus = { available: boolean; loggedIn: boolean } | null;

const IDEAS = ["Сделай этот клип чуть медленнее", "Возьми другой момент у этого клипа", "Меняй клипы почаще", "Убери воду"];

// Чат с помощником: Кирилл пишет простую правку, помощник отвечает и сам применяет её
export const Assistant: React.FC<{
  messages: ChatMsg[];
  busy: boolean;
  status: AiStatus;
  undoIds: number[];
  onSend: (text: string) => void;
  onLogin: () => void;
  onUndo: (id: number) => void;
}> = ({ messages, busy, status, undoIds, onSend, onLogin, onUndo }) => {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, busy]);

  // Сколько секунд помощник уже думает — чтобы было видно, что он не завис
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    setWaited(0);
    if (!busy) return;
    const t0 = Date.now();
    const id = setInterval(() => setWaited(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);

  // Пока помощник думает, новое сообщение ждёт в очереди и уходит само, как только он ответит
  const [queued, setQueued] = useState<string | null>(null);
  useEffect(() => {
    if (!busy && queued) {
      onSend(queued);
      setQueued(null);
    }
  }, [busy, queued]);

  const send = (t = text) => {
    const v = t.trim();
    if (!v) return;
    setText("");
    if (busy) setQueued((q) => (q ? `${q}\n${v}` : v));
    else onSend(v);
  };

  return (
    <div className="chat">
      <div className="chatTop">
        <h2>Помощник</h2>
        <span className="muted small">Пиши простые правки — я сам их сделаю</span>
      </div>

      <div className="chatLog">
        {status && !status.loggedIn && (
          <div className="aiCard">
            <b>Нужно один раз войти</b>
            <span className="muted small">
              {status.available
                ? "Нажми кнопку: откроется окно Терминала и браузер. Подтверди вход в браузере (если страница покажет код — вставь его в Терминал и нажми Enter). Это один раз."
                : "Не нашёл программу Claude на этом компьютере."}
            </span>
            {status.available && (
              <button className="primary" onClick={onLogin}>
                Войти в Claude
              </button>
            )}
          </div>
        )}

        {messages.length === 0 && (
          <div className="ideas">
            <span className="muted small">Например:</span>
            {IDEAS.map((i) => (
              <button key={i} className="idea" onClick={() => send(i)} disabled={busy || (!!status && !status.loggedIn)}>
                {i}
              </button>
            ))}
            <span className="muted small">«Этот» клип — тот, что сейчас под белым ползунком внизу.</span>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role} ${m.error ? "err" : ""}`}>
            <div className="bubble">{m.text}</div>
            {m.applied && m.applied.length > 0 && (
              <div className="applied">
                {m.applied.map((a, j) => (
                  <span key={j}>✓ {a}</span>
                ))}
                {m.undoId != null && undoIds.includes(m.undoId) && (
                  <button className="link" onClick={() => onUndo(m.undoId!)}>
                    отменить
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {queued && (
          <div className="msg user">
            <div className="bubble">{queued}</div>
            <div className="applied">
              <span className="muted small">отправлю, как только отвечу на прошлое</span>
            </div>
          </div>
        )}
        {busy && (
          <div className="msg ai">
            <div className="bubble thinking">
              <i />
              <i />
              <i />
            </div>
            {waited >= 8 && (
              <div className="applied">
                <span className="muted small">
                  {waited < 45 ? `смотрю кадры и думаю… ${waited} с` : `Claude долго не отвечает — спрашиваю ещё раз… ${waited} с`}
                </span>
              </div>
            )}
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        className="chatInput"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          rows={2}
          value={text}
          placeholder="Что поправить? Например: «клип 2 слишком быстрый»"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          disabled={!!status && !status.loggedIn}
        />
        <button className="primary" type="submit" disabled={!text.trim() || (!!status && !status.loggedIn)} aria-label="Отправить">
          ↑
        </button>
      </form>
    </div>
  );
};

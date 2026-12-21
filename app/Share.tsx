import React, { useEffect, useState } from "react";

// Готовый ролик на телефоне: «Сохранить в Фото» — через меню «Поделиться» айфона
// (там есть «Сохранить видео»). Файл скачиваем заранее: айфон открывает меню, только если
// нажатие сразу вызывает его, без ожидания загрузки.
export const ShareVideo: React.FC<{ url: string }> = ({ url }) => {
  const [file, setFile] = useState<File | null>(null);
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState("");
  const can = typeof navigator !== "undefined" && !!navigator.share && !!navigator.canShare;
  useEffect(() => {
    if (!can) return;
    let stop = false;
    setFile(null);
    (async () => {
      try {
        const r = await fetch(url);
        const total = Number(r.headers.get("content-length")) || 0;
        const reader = r.body!.getReader();
        const parts: BlobPart[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done || stop) break;
          parts.push(value);
          got += value.length;
          if (total) setPct(got / total);
        }
        if (stop) return;
        const name = decodeURIComponent(url.split("/").pop() || "titry.mp4").replace(/-[0-9a-f]{6,}(\.mp4)$/i, "$1");
        const f = new File(parts, name, { type: "video/mp4" });
        if (navigator.canShare({ files: [f] })) setFile(f);
      } catch {
        if (!stop) setErr("Не скачался — нажми «Скачать»");
      }
    })();
    return () => {
      stop = true;
    };
  }, [url, can]);
  if (!can) return null;
  return (
    <>
      <button
        className="jobBtn"
        disabled={!file}
        onClick={() => file && navigator.share({ files: [file] }).catch(() => {})}
      >
        {file ? "Сохранить в Фото" : `Готовлю… ${Math.round(pct * 100)}%`}
      </button>
      {err && <div className="muted small">{err}</div>}
    </>
  );
};

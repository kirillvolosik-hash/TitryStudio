import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Login } from "./Login";
import { env, TOUCH } from "./flavor";

if (TOUCH) document.documentElement.dataset.touch = "1";

// На сайте сначала спрашиваем код входа; в программе на компьютере — сразу окно
const Gate: React.FC = () => {
  const [st, setSt] = useState<"wait" | "login" | "app">("wait");
  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((j) => {
        env.web = !!j.web;
        if (env.web) document.documentElement.dataset.web = "1";
        setSt(j.web && !j.ok ? "login" : "app");
      })
      .catch(() => setSt("app"));
  }, []);
  if (st === "wait") return null;
  if (st === "login") return <Login onOk={() => setSt("app")} />;
  return <App />;
};

createRoot(document.getElementById("root")!).render(<Gate />);
